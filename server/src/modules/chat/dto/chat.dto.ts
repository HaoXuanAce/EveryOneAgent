import { SendChatMessageDtoSchema } from '@everyone-agent/shared'
import { createZodDto } from '../../../common'

export class SendChatRequestDto extends createZodDto(SendChatMessageDtoSchema) {}
