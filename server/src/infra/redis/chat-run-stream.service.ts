import type { ActiveChatRun, SseEvent } from '@everyone-agent/shared'
import { Injectable, Logger } from '@nestjs/common'
import { RedisService } from './redis.service'

/** 运行中任务的 Redis 键 TTL（秒） */
const ACTIVE_RUN_TTL_SECONDS = 900
/** 已结束任务的事件流保留 TTL（秒），便于断线重连或 F5 刷新补齐尾帧 */
const FINISHED_RUN_TTL_SECONDS = 300
/** 单次 XREAD 阻塞等待时间（毫秒），超时后发送心跳并检查运行态 */
const XREAD_BLOCK_MS = 15_000
/** 单次 XREAD 最大拉取条数 */
const XREAD_BATCH_COUNT = 100
/** 单条事件流最大保留帧数 */
const STREAM_MAX_LEN = '5000'

const CLEAR_ACTIVE_RUN_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`

export interface StoredChatRunMeta extends ActiveChatRun {
  userId: string
}

export type RunStreamChunk
  = | { kind: 'event', event: SseEvent }
    | { kind: 'keepalive' }

type XReadEntries = Array<[string, string[]]>
type XReadResponse = Array<[string, XReadEntries]> | null

/**
 * 基于 Redis Streams 的对话运行态与事件日志服务：
 * - 生产者持续将 SSE 事件写入 Stream，并维护运行元信息与活跃指针
 * - 消费者通过独立连接按 Last-Event-ID 回放历史帧并实时阻塞追尾，实现断线补帧与刷新续传
 */
@Injectable()
export class ChatRunStreamService {
  private readonly logger = new Logger(ChatRunStreamService.name)

  constructor(private readonly redisService: RedisService) {}

  private streamKey(runId: string): string {
    return `chat:run:stream:${runId}`
  }

  private metaKey(runId: string): string {
    return `chat:run:meta:${runId}`
  }

  private activeRunKey(conversationId: string): string {
    return `chat:conversation:active-run:${conversationId}`
  }

  /** 注册一条新的活跃运行任务 */
  async createRun(meta: StoredChatRunMeta): Promise<void> {
    const pipeline = this.redisService.client.pipeline()
    pipeline.set(this.metaKey(meta.runId), JSON.stringify(meta), 'EX', ACTIVE_RUN_TTL_SECONDS)
    pipeline.set(this.activeRunKey(meta.conversationId), meta.runId, 'EX', ACTIVE_RUN_TTL_SECONDS)
    await pipeline.exec()
  }

  /** 追加一帧 SSE 事件到 Redis Stream，返回权威的 Stream Entry ID */
  async appendEvent(runId: string, event: SseEvent): Promise<string> {
    const key = this.streamKey(runId)
    const entryId = await this.redisService.client.xadd(
      key,
      'MAXLEN',
      '~',
      STREAM_MAX_LEN,
      '*',
      'payload',
      JSON.stringify(event),
    )

    if (!entryId) {
      throw new Error(`写入对话事件流失败: runId=${runId}`)
    }

    await this.redisService.client.expire(key, ACTIVE_RUN_TTL_SECONDS)
    return entryId
  }

  /** 标记运行任务结束：保留短时回放窗口，同时原子清除会话活跃指针 */
  async finishRun(
    runId: string,
    conversationId: string,
    status: 'completed' | 'failed' | 'stopped',
  ): Promise<void> {
    const meta = await this.getRunMeta(runId)
    const pipeline = this.redisService.client.pipeline()

    if (meta) {
      const updated: StoredChatRunMeta = { ...meta, status }
      pipeline.set(this.metaKey(runId), JSON.stringify(updated), 'EX', FINISHED_RUN_TTL_SECONDS)
    }
    pipeline.expire(this.streamKey(runId), FINISHED_RUN_TTL_SECONDS)
    await pipeline.exec()

    await this.redisService.client.eval(
      CLEAR_ACTIVE_RUN_LUA,
      1,
      this.activeRunKey(conversationId),
      runId,
    )
  }

  /** 查询指定运行任务元信息 */
  async getRunMeta(runId: string): Promise<StoredChatRunMeta | null> {
    const raw = await this.redisService.client.get(this.metaKey(runId))
    if (!raw) {
      return null
    }
    return JSON.parse(raw) as StoredChatRunMeta
  }

  /** 查询会话当前是否仍有运行中的任务 */
  async getActiveRunByConversation(conversationId: string): Promise<StoredChatRunMeta | null> {
    const runId = await this.redisService.client.get(this.activeRunKey(conversationId))
    if (!runId) {
      return null
    }
    const meta = await this.getRunMeta(runId)
    if (!meta || meta.status !== 'running') {
      return null
    }
    return meta
  }

  /**
   * 订阅指定运行任务的事件流：
   * 1. 先非阻塞拉取 lastEventId 之后的全部积压帧（断线补帧 / F5 刷新回放）
   * 2. 若任务仍在运行，则通过独立连接 XREAD BLOCK 持续追尾直至收到 done/error 或客户端断开
   */
  async* subscribeRun(params: {
    runId: string
    lastEventId?: string
    signal: AbortSignal
  }): AsyncGenerator<RunStreamChunk> {
    const { runId, signal } = params
    const key = this.streamKey(runId)
    let cursor = params.lastEventId || '0-0'

    // 1. 快速非阻塞回放已写入的帧，若任务已结束则零等待直接收尾
    while (!signal.aborted) {
      const batch = (await this.redisService.client.xread(
        'COUNT',
        XREAD_BATCH_COUNT,
        'STREAMS',
        key,
        cursor,
      )) as XReadResponse

      if (!batch || batch.length === 0) {
        break
      }

      const entries = batch[0]![1]
      if (entries.length === 0) {
        break
      }

      for (const [entryId, fields] of entries) {
        cursor = entryId
        const event = this.parseEntryEvent(entryId, fields)
        if (!event) {
          continue
        }
        yield { kind: 'event', event }
        if (event.type === 'done' || event.type === 'error') {
          return
        }
      }

      if (entries.length < XREAD_BATCH_COUNT) {
        break
      }
    }

    if (signal.aborted) {
      return
    }

    const initialMeta = await this.getRunMeta(runId)
    if (!initialMeta || initialMeta.status !== 'running') {
      return
    }

    // 2. 使用独立 Redis 连接执行 XREAD BLOCK 实时追尾，避免阻塞全局共享连接
    const blockingClient = this.redisService.client.duplicate()
    blockingClient.on('error', (err) => {
      if (!signal.aborted) {
        this.logger.warn(`事件流订阅连接异常 (runId=${runId}): ${err.message}`)
      }
    })

    const handleAbort = () => {
      blockingClient.disconnect()
    }
    signal.addEventListener('abort', handleAbort, { once: true })

    try {
      while (!signal.aborted) {
        const result = (await blockingClient.xread(
          'COUNT',
          XREAD_BATCH_COUNT,
          'BLOCK',
          XREAD_BLOCK_MS,
          'STREAMS',
          key,
          cursor,
        )) as XReadResponse

        if (signal.aborted) {
          return
        }

        if (result && result.length > 0) {
          const entries = result[0]![1]
          for (const [entryId, fields] of entries) {
            cursor = entryId
            const event = this.parseEntryEvent(entryId, fields)
            if (!event) {
              continue
            }
            yield { kind: 'event', event }
            if (event.type === 'done' || event.type === 'error') {
              return
            }
          }
          continue
        }

        // 阻塞超时：检查任务是否已结束，若已结束则补读最后一批帧并退出
        const meta = await this.getRunMeta(runId)
        if (!meta || meta.status !== 'running') {
          const tail = (await this.redisService.client.xread(
            'COUNT',
            XREAD_BATCH_COUNT,
            'STREAMS',
            key,
            cursor,
          )) as XReadResponse

          if (tail && tail.length > 0) {
            for (const [entryId, fields] of tail[0]![1]) {
              cursor = entryId
              const event = this.parseEntryEvent(entryId, fields)
              if (event) {
                yield { kind: 'event', event }
              }
            }
          }
          return
        }

        yield { kind: 'keepalive' }
      }
    }
    catch (err) {
      if (signal.aborted) {
        return
      }
      this.logger.error(
        `订阅对话事件流异常 (runId=${runId}): ${err instanceof Error
          ? err.message
          : String(err)}`,
      )
      throw err
    }
    finally {
      signal.removeEventListener('abort', handleAbort)
      blockingClient.disconnect()
    }
  }

  private parseEntryEvent(entryId: string, fields: string[]): SseEvent | null {
    for (let i = 0; i < fields.length; i += 2) {
      if (fields[i] === 'payload') {
        const raw = fields[i + 1]
        if (!raw) {
          return null
        }
        const parsed = JSON.parse(raw) as SseEvent
        // 以 Redis Stream Entry ID 作为权威 SSE 事件 ID，供 Last-Event-ID 精准续传
        return {
          ...parsed,
          id: entryId,
        }
      }
    }
    return null
  }
}
