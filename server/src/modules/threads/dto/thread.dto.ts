import {
  ListConversationsQuerySchema,
  MessageFeedbackSchema,
  UpdateConversationDtoSchema,
} from '@everyone-agent/shared'
import { z } from 'zod'
import { createZodDto } from '../../../common'

export class UpdateThreadRequestDto extends createZodDto(
  UpdateConversationDtoSchema,
) {}

export class ListThreadsQueryDto extends createZodDto(
  ListConversationsQuerySchema,
) {}

export const UpdateFeedbackBodySchema = z.object({
  feedback: MessageFeedbackSchema,
})

export class UpdateFeedbackRequestDto extends createZodDto(
  UpdateFeedbackBodySchema,
) {}
