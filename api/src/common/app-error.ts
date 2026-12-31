import { HttpException } from '@nestjs/common';

export interface ErrorBody {
  error: { code: string; message: string; [extra: string]: unknown };
}

/** An error the client is told about. Always sent as { "error": { code, message } }. */
export class AppError extends HttpException {
  readonly body: ErrorBody;

  constructor(
    status: number,
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
    readonly headers: Record<string, string> = {},
  ) {
    const body = { error: { code, message, ...extra } };
    super(body, status);
    this.body = body;
  }

  /** Builds the error again from a saved response. */
  static fromBody(status: number, { error: { code, message, ...extra } }: ErrorBody): AppError {
    return new AppError(status, code, message, extra);
  }
}

export const invalidRequest = (message: string) => new AppError(400, 'INVALID_REQUEST', message);
