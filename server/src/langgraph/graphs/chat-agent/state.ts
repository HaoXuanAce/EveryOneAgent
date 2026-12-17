import { UserRoleSchema } from '@everyone-agent/shared'
import {
  MessagesValue,
  StateSchema,
  UntrackedValue,
} from '@langchain/langgraph'
import { z } from 'zod'

/**
 * 1. 输入 DTO Schema（红线 #3：三层 DTO 隔离 - 仅允许受控输入）
 */
export const ChatInputSchema = new StateSchema({
  messages: MessagesValue,
})

/**
 * 2. 输出 DTO Schema（红线 #3：剥离内部风控细节与临时状态）
 */
export const ChatOutputSchema = new StateSchema({
  messages: MessagesValue,
  blocked: z.boolean().default(false),
})

/**
 * 3. 完整图内部 State（红线 #2：字段一律名词，绝不与动词节点名重名）
 */
export const ChatStateSchema = new StateSchema({
  messages: MessagesValue,
  blocked: z.boolean().default(false),
  blockReason: z.string().optional(),
  // 红线 #13：敏感/临时映射表放 UntrackedValue，绝不落盘 Checkpoint
  transientPiiMap: new UntrackedValue<Record<string, string>>(),
})

/**
 * 4. 运行时只读上下文（每轮通过 runtime.context 注入，不污染 Checkpoint）
 */
export const ChatContextSchema = z.object({
  userId: z.string(),
  userRole: UserRoleSchema,
  tenantId: z.string().default('default'),
  modelId: z.string().default('gpt-4o'),
  webSearch: z.boolean().default(false),
  deepThink: z.boolean().default(false),
  requestId: z.string().optional(),
})

export type ChatContext = z.infer<typeof ChatContextSchema>
