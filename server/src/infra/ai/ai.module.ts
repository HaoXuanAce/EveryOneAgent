import { Global, Module } from '@nestjs/common'
import { CheckpointerProvider } from './checkpointer.provider'
import { LlmFactoryService } from './llm-factory.service'
import { SecurityGuardService } from './security-guard.service'

@Global()
@Module({
  providers: [
    LlmFactoryService,
    CheckpointerProvider,
    SecurityGuardService,
  ],
  exports: [
    LlmFactoryService,
    CheckpointerProvider,
    SecurityGuardService,
  ],
})
export class AiInfraModule {}
