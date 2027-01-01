import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from './app-error.js';

/** Turns every exception into the error format of the API. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const requestId = http.getRequest<Request>().header('x-request-id'); // set by nginx
    const error = this.toAppError(exception, requestId);
    response.status(error.getStatus()).set(error.headers).json(error.body);
  }

  private toAppError(exception: unknown, requestId: string | undefined): AppError {
    if (exception instanceof AppError) return exception;
    if (exception instanceof HttpException && exception.getStatus() < 500) {
      // Raised by Nest itself: unknown route, broken JSON.
      const status = exception.getStatus();
      const code = status === 404 ? 'NOT_FOUND' : 'INVALID_REQUEST';
      return new AppError(status, code, exception.message);
    }
    const reason = exception instanceof Error ? exception.stack : exception;
    this.logger.error({ requestId, error: reason });
    return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
  }
}
