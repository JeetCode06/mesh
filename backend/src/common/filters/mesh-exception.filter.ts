import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Response } from 'express';
import { MeshException } from '../exceptions/mesh.exception';
import { ErrorCode } from '../errors/error-codes.enum';

/**
 * Global exception filter for the Mesh API.
 *
 * - MeshException → returns structured { success, errorCode, message, statusCode, timestamp }
 * - NotFoundException (NestJS 404) → returns ROUTE_NOT_FOUND instead of HTML error page (0.5 fix)
 * - Other HttpException → wraps with INTERNAL_ERROR code but preserves status + message
 * - Unknown errors → 500 with INTERNAL_ERROR, message hidden in production
 */
@Catch()
export class MeshExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(MeshExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    // Already a MeshException — pass through
    if (exception instanceof MeshException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      response.status(status).json(body);
      return;
    }

    // NestJS 404 for unknown routes → JSON instead of HTML
    if (exception instanceof NotFoundException) {
      const message =
        (exception.getResponse() as any)?.message ?? 'Route not found';
      response.status(HttpStatus.NOT_FOUND).json({
        success: false,
        errorCode: ErrorCode.ROUTE_NOT_FOUND,
        message: typeof message === 'string' ? message : 'Route not found',
        statusCode: HttpStatus.NOT_FOUND,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Other NestJS HttpExceptions (ForbiddenException, BadRequestException, etc.)
    // Preserve error codes instead of wrapping all as INTERNAL_ERROR
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exResponse = exception.getResponse();
      const message =
        typeof exResponse === 'string'
          ? exResponse
          : ((exResponse as any)?.message ?? exception.message);

      // Map HTTP status to appropriate ErrorCode instead of generic INTERNAL_ERROR
      let errorCode = ErrorCode.INTERNAL_ERROR;
      if (status === HttpStatus.BAD_REQUEST) {
        errorCode = ErrorCode.VALIDATION_ERROR;
      } else if (status === HttpStatus.UNAUTHORIZED) {
        errorCode = ErrorCode.INVALID_CREDENTIALS;
      } else if (status === HttpStatus.FORBIDDEN) {
        errorCode = ErrorCode.ACCESS_DENIED;
      } else if (status === HttpStatus.NOT_FOUND) {
        errorCode = ErrorCode.ROUTE_NOT_FOUND;
      } else if (status === HttpStatus.CONFLICT) {
        errorCode = ErrorCode.CONFLICT_ERROR;
      }

      response.status(status).json({
        success: false,
        errorCode,
        message: Array.isArray(message) ? message.join('; ') : message,
        statusCode: status,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Unknown / unhandled error
    this.logger.error(
      exception instanceof Error ? exception.stack : String(exception),
      'Unhandled exception',
    );

    const isProduction = process.env.NODE_ENV === 'production';

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      success: false,
      errorCode: ErrorCode.INTERNAL_ERROR,
      message: isProduction
        ? 'An unexpected error occurred.'
        : exception instanceof Error
          ? exception.message
          : String(exception),
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      timestamp: new Date().toISOString(),
    });
  }
}
