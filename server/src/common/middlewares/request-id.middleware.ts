import type { NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'
import { randomUUID } from 'node:crypto'
import { REQUEST_ID_HEADER } from '@everyone-agent/shared'
import { Injectable } from '@nestjs/common'
import { RequestContext } from '../utils/request-context'

export interface TracedRequest extends Request {
  requestId?: string
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: TracedRequest, res: Response, next: NextFunction): void {
    const incoming = req.header(REQUEST_ID_HEADER)?.trim()
    const requestId = incoming || randomUUID()

    req.requestId = requestId
    res.setHeader(REQUEST_ID_HEADER, requestId)

    RequestContext.run({ requestId }, () => {
      next()
    })
  }
}
