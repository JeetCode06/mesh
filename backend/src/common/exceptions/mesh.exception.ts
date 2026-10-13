import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../errors/error-codes.enum';

/**
 * Structured exception for the Mesh API.
 * Every throw site should use this instead of raw NestJS exceptions
 * so the Flutter app gets a consistent { errorCode, message } shape.
 *
 * Usage:
 *   throw new MeshException(ErrorCode.EVENT_FULL, 'This event is sold out.', HttpStatus.BAD_REQUEST);
 */
export class MeshException extends HttpException {
  public readonly errorCode: ErrorCode;

  constructor(
    errorCode: ErrorCode,
    message: string,
    statusCode: HttpStatus = HttpStatus.BAD_REQUEST,
  ) {
    super(
      {
        success: false,
        errorCode,
        message,
        statusCode,
        timestamp: new Date().toISOString(),
      },
      statusCode,
    );
    this.errorCode = errorCode;
  }
}
