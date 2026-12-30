import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { AppError } from './app-error.js';

/** Turns every exception into the error format of the API. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const error = this.toAppError(exception);
    response.status(error.getStatus()).set(error.headers).json(error.body);
  }

  private toAppError(exception: unknown): AppError {
    if (exception instanceof AppError) return exception;
    if (exception instanceof HttpException && exception.getStatus() < 500) {
      // Raised by Nest itself: unknown route, broken JSON.
      const status = exception.getStatus();
      const code = status === 404 ? 'NOT_FOUND' : 'INVALID_REQUEST';
      return new AppError(status, code, exception.message);
    }
    this.logger.error(exception instanceof Error ? exception.stack : exception);
    return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
  }
}
