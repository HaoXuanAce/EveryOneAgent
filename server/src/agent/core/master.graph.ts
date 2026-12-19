import { END, START, StateGraph } from '@langchain/langgraph'
import { Injectable } from '@nestjs/common'
import {
  CheckpointerProvider,
  LlmFactoryService,
  SecurityGuardService,
} from '../../infra/ai'
import { createGeneralAgentNode } from './nodes/general-agent.node'
import { createIngressGuardrailNode } from './nodes/ingress-guardrail.node'
import {
  MasterContextSchema,
  MasterInputSchema,
  MasterOutputSchema,
  MasterStateSchema,
} from './state/master.state'

export const MASTER_GRAPH_NODES = {
  INGRESS_GUARDRAIL: 'guardInput',
  GENERAL_AGENT: 'callModel',
} as const

@Injectable()
export class MasterGraphService {
  public readonly graph

  constructor(
    private readonly llmFactory: LlmFactoryService,
    private readonly checkpointer: CheckpointerProvider,
    private readonly securityGuard: SecurityGuardService,
  ) {
    this.graph = this.buildAndCompile()
  }

  private buildAndCompile() {
    const workflow = new StateGraph({
      state: MasterStateSchema,
      input: MasterInputSchema,
      output: MasterOutputSchema,
      context: MasterContextSchema,
    })
      .addNode(
        MASTER_GRAPH_NODES.INGRESS_GUARDRAIL,
        createIngressGuardrailNode(this.securityGuard),
      )
      .addNode(
        MASTER_GRAPH_NODES.GENERAL_AGENT,
        createGeneralAgentNode(this.llmFactory),
      )
      .addEdge(START, MASTER_GRAPH_NODES.INGRESS_GUARDRAIL)
      .addConditionalEdges(
        MASTER_GRAPH_NODES.INGRESS_GUARDRAIL,
        state => (state.blocked ? END : MASTER_GRAPH_NODES.GENERAL_AGENT),
        [MASTER_GRAPH_NODES.GENERAL_AGENT, END],
      )
      .addEdge(MASTER_GRAPH_NODES.GENERAL_AGENT, END)
      .setNodeDefaults({
        retryPolicy: {
          maxAttempts: 2,
          initialInterval: 500,
          backoffFactor: 2,
        },
        timeout: 90_000,
      })

    return workflow.compile({
      checkpointer: this.checkpointer.saver,
    })
  }
}
