import { Injectable, Inject, Logger } from '@lukman-ss/moke-core';
import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';
import { HttpError, InternalServerError } from './http-errors.js';

export interface HttpExceptionHandler {
  handle(err: unknown, req: MokeRequest, res: MokeResponse): void | Promise<void>;
}

@Injectable()
export class DefaultHttpExceptionHandler implements HttpExceptionHandler {
  constructor(@Inject('Logger') private logger: Logger) {}

  handle(err: unknown, req: MokeRequest, res: MokeResponse): void {
    if (res.raw.headersSent) {
      this.logger.error('Error after headers sent:', err instanceof Error ? err.stack || err.message : String(err));
      if (!res.raw.writableEnded && !res.raw.destroyed) {
        res.raw.destroy();
      }
      return;
    }

    let httpError: HttpError;

    if (err instanceof HttpError) {
      httpError = err;
    } else {
      this.logger.error('Unhandled request error:', err instanceof Error ? err.stack || err.message : String(err));
      httpError = new InternalServerError();
    }

    const payload = {
      statusCode: httpError.statusCode,
      error: httpError.code,
      message: httpError.message
    };

    res.status(httpError.statusCode).json(payload);
  }
}

