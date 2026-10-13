import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, AbstractLogger, LogLevel, LogMessage } from 'typeorm';
import { Logger } from '@nestjs/common';
import { getCorrelationId } from '../middleware/correlation-id.middleware';

const SLOW_QUERY_THRESHOLD_MS = 200;

/**
 * SlowQueryLogger
 *
 * Custom TypeORM logger that captures queries exceeding 200ms and emits
 * structured Pino warn lines with executionTime + requestId for CloudWatch
 * Insights / Grafana correlation.
 *
 * Extends AbstractLogger so all other TypeORM logging (errors, schema) is
 * still handled by the default. Only logSlowQuery() is overridden here.
 *
 * Note: `override` keyword is omitted — TypeORM's AbstractLogger type
 * definitions don't declare logSlowQuery as a method signature TypeScript
 * can verify the override against, causing TS4117.
 */
export class SlowQueryLogger extends AbstractLogger {
  private readonly logger = new Logger('TypeORM:SlowQuery');

  protected writeLog(
    _level: LogLevel,
    _logMessage: LogMessage | LogMessage[],
  ): void {
    // Suppress all non-slow-query TypeORM logs from this logger instance.
    // The default TypeORM console logger handles the rest.
  }

  // No `override` keyword — TypeORM's AbstractLogger TS types don't declare
  // logSlowQuery as an overridable method signature (TS4117 would fire).
  logSlowQuery(time: number, query: string, parameters?: unknown[]): void {
    const requestId = getCorrelationId() ?? 'no-request-id';

    // Truncate parameters to avoid multi-MB log lines on bulk inserts.
    const safeParams =
      parameters && parameters.length > 0
        ? JSON.stringify(parameters).slice(0, 500)
        : undefined;

    this.logger.warn({
      message: `Slow query detected (${time}ms)`,
      executionTime: time,
      threshold: SLOW_QUERY_THRESHOLD_MS,
      requestId,
      query: query.slice(0, 1000), // cap at 1000 chars
      ...(safeParams ? { parameters: safeParams } : {}),
    });
  }
}

/**
 * SlowQuerySubscriber
 *
 * NestJS injectable that registers SlowQueryLogger on the TypeORM DataSource
 * at startup. app.module.ts sets maxQueryExecutionTime: 200 on the TypeORM
 * config to activate the slow query callback, and adds SlowQuerySubscriber
 * to the providers array.
 */
@Injectable()
export class SlowQuerySubscriber {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {
    this.dataSource.setOptions({ logger: new SlowQueryLogger() });
  }
}
