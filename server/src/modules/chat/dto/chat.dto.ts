import { SendChatMessageSchema } from '@everyone-agent/shared'
import { createZodDto } from '../../../common'

export class SendChatRequestDto extends createZodDto(SendChatMessageSchema) {}
