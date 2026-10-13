import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { AsyncLocalStorage } from 'async_hooks';
import { randomUUID } from 'crypto';

/**
 * AsyncLocalStorage instance that holds the correlation ID for the current
 * request's async context. Import getCorrelationId() wherever you need the ID
 * outside of the HTTP layer — most importantly in BullMQ job processors, so that
 * a job enqueued during a request carries the same trace ID as the HTTP log line.
 *
 * Usage in a BullMQ processor or service:
 *   import { getCorrelationId } from '../common/middleware/correlation-id.middleware';
 *   const reqId = getCorrelationId(); // string | undefined
 */
export const correlationIdStorage = new AsyncLocalStorage<string>();

export function getCorrelationId(): string | undefined {
  return correlationIdStorage.getStore();
}

/**
 * CorrelationIdMiddleware
 *
 * Runs first on every request (registered before RawBodyMiddleware and
 * bodyParser in AppModule.configure()). Responsibilities:
 *
 * 1. Honour an incoming X-Request-ID header from an upstream proxy or the
 *    Flutter client (allows end-to-end tracing across services).
 * 2. Generate a UUID v4 if no incoming ID is present.
 * 3. Set the X-Request-ID response header so clients can correlate logs.
 * 4. Wrap the remainder of the request pipeline in AsyncLocalStorage.run()
 *    so that any code deeper in the stack — services, BullMQ jobs spawned
 *    within this request — can retrieve the correlation ID without it being
 *    passed explicitly as a parameter.
 *
 * The pino-http middleware (registered by nestjs-pino's LoggerModule, which
 * runs before AppModule.configure()) picks up the X-Request-ID header via its
 * genReqId option and stamps every log line with the same ID, giving you a
 * single trace key across HTTP logs, service logs, and queue job logs.
 */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.headers['x-request-id'];
    // Headers can theoretically be string[] from HTTP/1.1 multi-value headers.
    const id: string =
      (Array.isArray(incoming) ? incoming[0] : incoming) ?? randomUUID();

    // Stamp the request so pino-http's genReqId can read it
    req.headers['x-request-id'] = id;

    // Stamp the response so callers can correlate client-side
    res.setHeader('X-Request-ID', id);

    // Run the rest of the pipeline inside this async context
    correlationIdStorage.run(id, next);
  }
}
