export const ErrorCode = {
  OK: 0,

  // 4xxxx: Client / Request errors
  BAD_REQUEST: 40000,
  VALIDATION_FAILED: 40001,
  UNAUTHORIZED: 40100,
  FORBIDDEN: 40300,
  NOT_FOUND: 40400,
  CONFLICT: 40900,
  CONVERSATION_LOCKED: 40901,
  TOO_MANY_REQUESTS: 42900,

  // 5xxxx: Server / Infrastructure / Agent errors
  INTERNAL_ERROR: 50000,
  LLM_PROVIDER_ERROR: 50201,
  AGENT_EXECUTION_ERROR: 50202,
  AGENT_ABORTED: 50203,
} as const

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode]
