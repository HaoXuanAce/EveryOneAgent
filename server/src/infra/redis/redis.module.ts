import { Global, Module } from '@nestjs/common'
import { RedisService } from './redis.service'
import { ThreadLockService } from './thread-lock.service'

@Global()
@Module({
  providers: [RedisService, ThreadLockService],
  exports: [RedisService, ThreadLockService],
})
export class RedisModule {}
