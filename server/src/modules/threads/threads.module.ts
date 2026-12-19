import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { MessageEntity } from './entities/message.entity'
import { ThreadEntity } from './entities/thread.entity'
import { ThreadsController } from './threads.controller'
import { ThreadsService } from './threads.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([ThreadEntity, MessageEntity]),
  ],
  controllers: [ThreadsController],
  providers: [ThreadsService],
  exports: [ThreadsService],
})
export class ThreadsModule {}
