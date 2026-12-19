import type { OnApplicationShutdown } from '@nestjs/common'
import { awaitAllCallbacks } from '@langchain/core/callbacks/promises'
import { Module } from '@nestjs/common'
import { MasterGraphService } from './core/master.graph'

@Module({
  providers: [MasterGraphService],
  exports: [MasterGraphService],
})
export class AgentModule implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await awaitAllCallbacks()
  }
}
