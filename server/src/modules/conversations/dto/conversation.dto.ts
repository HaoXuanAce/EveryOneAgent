import {
  ListConversationsQuerySchema,
  MessageFeedbackSchema,
  UpdateConversationSchema,
} from '@everyone-agent/shared'
import { z } from 'zod'
import { createZodDto } from '../../../common'

export class UpdateConversationRequestDto extends createZodDto(UpdateConversationSchema) {}

export class ListConversationsQueryDto extends createZodDto(
  ListConversationsQuerySchema,
) {}

export const UpdateFeedbackBodySchema = z.object({
  feedback: MessageFeedbackSchema,
})

export class UpdateFeedbackRequestDto extends createZodDto(
  UpdateFeedbackBodySchema,
) {}
