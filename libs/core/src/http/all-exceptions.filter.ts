import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

/** Uniform error shape: { statusCode, error, message, path, timestamp }. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const body = exception instanceof HttpException ? exception.getResponse() : null;
    const message =
      typeof body === 'object' && body && 'message' in body
        ? (body as { message: unknown }).message
        : exception instanceof HttpException
          ? exception.message
          : 'Internal server error';

    if (status >= 500) this.logger.error(exception);

    // Extra fields a handler adds (e.g. code: 'OTP_INVALID', attemptsLeft, retryAfterSec).
    const extra: Record<string, unknown> = {};
    if (typeof body === 'object' && body) {
      for (const [k, v] of Object.entries(body)) {
        if (!['statusCode', 'error', 'message'].includes(k)) extra[k] = v;
      }
    }

    res.status(status).json({
      statusCode: status,
      error: HttpStatus[status] ?? 'ERROR',
      message,
      ...extra,
      path: req.url,
      timestamp: new Date().toISOString(),
    });
  }
}
