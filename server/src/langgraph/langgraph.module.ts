import { Module } from '@nestjs/common'
import { ChatAgentGraphService } from './graphs/chat-agent/graph'
import { PostgresCheckpointerService } from './persistence/checkpointer/postgres-checkpointer.service'
import { LlmFactoryService } from './providers/llm/llm-factory.service'
import { ChatRunnerService } from './runtime/runner/chat-runner.service'

@Module({
  providers: [
    LlmFactoryService,
    PostgresCheckpointerService,
    ChatAgentGraphService,
    ChatRunnerService,
  ],
  exports: [
    LlmFactoryService,
    PostgresCheckpointerService,
    ChatAgentGraphService,
    ChatRunnerService,
  ],
})
export class LangGraphModule {}
