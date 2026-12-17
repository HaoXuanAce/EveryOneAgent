import type { z } from 'zod'

export interface ZodDtoStatic<TSchema extends z.ZodType = z.ZodType> {
  new (): z.infer<TSchema>
  readonly isZodDto: true
  readonly schema: TSchema
}

/**
 * 将 @everyone-agent/shared 中的 Zod v4 Schema 转为 NestJS 可识别的 DTO 类，
 * 配合全局 ZodValidationPipe 自动完成请求体/查询参数校验与类型推断。
 *
 * @example
 * export class SendChatDto extends createZodDto(SendChatMessageDtoSchema) {}
 */
export function createZodDto<TSchema extends z.ZodType>(
  schema: TSchema,
): ZodDtoStatic<TSchema> {
  class AugmentedZodDto {
    static readonly isZodDto = true as const
    static readonly schema = schema
  }

  return AugmentedZodDto as unknown as ZodDtoStatic<TSchema>
}

export function isZodDtoClass(metatype: unknown): metatype is ZodDtoStatic {
  return (
    typeof metatype === 'function'
    && 'isZodDto' in metatype
    && (metatype as { isZodDto?: unknown }).isZodDto === true
    && 'schema' in metatype
  )
}
