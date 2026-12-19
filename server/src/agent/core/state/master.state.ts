import { UserRoleSchema } from '@everyone-agent/shared'
import {
  MessagesValue,
  StateSchema,
  UntrackedValue,
} from '@langchain/langgraph'
import { z } from 'zod'

/** 1. Input DTO Schema（三层 DTO 隔离） */
export const MasterInputSchema = new StateSchema({
  messages: MessagesValue,
})

/** 2. Output DTO Schema（剥离内部风控原因与临时字段） */
export const MasterOutputSchema = new StateSchema({
  messages: MessagesValue,
  blocked: z.boolean().default(false),
})

/** 3. Overall Internal State（字段全部名词，绝不与动词节点名重名） */
export const MasterStateSchema = new StateSchema({
  messages: MessagesValue,
  blocked: z.boolean().default(false),
  blockReason: z.string().optional(),
  // 敏感映射表放 UntrackedValue，绝不落盘 Checkpoint
  transientPiiMap: new UntrackedValue<Record<string, string>>(),
})

/** 4. Runtime Context（每次运行只读注入，不污染 Checkpoint） */
export const MasterContextSchema = z.object({
  userId: z.string(),
  userRole: UserRoleSchema,
  tenantId: z.string().default('default'),
  modelId: z.string().default('gpt-4o'),
  webSearch: z.boolean().default(false),
  deepThink: z.boolean().default(false),
  requestId: z.string(),
})

export type MasterContext = z.infer<typeof MasterContextSchema>
