import type { ErrorDetail } from '@everyone-agent/shared'
import type { ArgumentMetadata, PipeTransform } from '@nestjs/common'
import type { z } from 'zod'
import { ErrorCode } from '@everyone-agent/shared'
import {

  HttpStatus,
  Injectable,

} from '@nestjs/common'
import { BusinessException } from '../exceptions/business.exception'
import { isZodDtoClass } from './zod-dto'

/**
 * 生产级 Zod v4 校验管道（完全替代 class-validator / class-transformer）：
 * 1. 全局模式（APP_PIPE）：自动识别通过 createZodDto(schema) 声明的 DTO 类
 * 2. 局部模式：支持在 @Body(new ZodValidationPipe(MySchema)) 中直接传入共享 Zod Schema
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema?: z.ZodType) {}

  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    const targetSchema
      = this.schema
        ?? (isZodDtoClass(metadata.metatype)
          ? metadata.metatype.schema
          : undefined)

    if (!targetSchema) {
      return value
    }

    const result = targetSchema.safeParse(value)
    if (result.success) {
      return result.data
    }

    const details: ErrorDetail[] = result.error.issues.map(issue => ({
      field:
        issue.path.length > 0
          ? issue.path.map(String).join('.')
          : undefined,
      reason: issue.message,
    }))

    throw new BusinessException({
      code: ErrorCode.VALIDATION_FAILED,
      message: details[0]?.reason ?? 'Validation failed',
      httpStatus: HttpStatus.BAD_REQUEST,
      details,
    })
  }
}
