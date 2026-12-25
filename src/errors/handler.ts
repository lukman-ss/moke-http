import { Injectable, Inject, Logger } from '@lukman-ss/moke-core';
import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';
import { HttpError, InternalServerError, MethodNotAllowedError } from './http-errors.js';

export function sanitizeErrorMessage(message: string | null | undefined): string {
  if (!message || typeof message !== 'string') return '';
  let sanitized = message;
  sanitized = sanitized.replace(/(password|secret|token|key|credential|private|cert)["'\s:=]+[^&\s;'"\\]+/gi, '$1=***');
  sanitized = sanitized.replace(/(https?:\/\/|postgres:\/\/|mysql:\/\/)([^:]+):([^@]+)@/gi, '$1$2:***@');
  return sanitized;
}

/**
 * Base interface for custom HTTP error handlers.
 */
export interface HttpExceptionHandler {
  /**
   * Handle an uncaught error from the request pipeline.
   * @param err The thrown exception.
   * @param req The active request.
   * @param res The active response.
   */
  handle(err: unknown, req: MokeRequest, res: MokeResponse): void | Promise<void>;
}

/**
 * Default global exception handler.
 * Safely sanitizes output, logging raw errors and sending HttpErrors as JSON.
 * Destroys the connection if headers have already been sent.
 */
@Injectable()
export class DefaultHttpExceptionHandler implements HttpExceptionHandler {
  constructor(@Inject('Logger') private logger: Logger) {}

  handle(err: unknown, req: MokeRequest, res: MokeResponse): void {
    if (res.raw.headersSent) {
      const errorMsg = sanitizeErrorMessage(err instanceof Error ? err.stack || err.message : String(err));
      this.logger.error('Error after headers sent:', errorMsg);
      if (!res.raw.writableEnded && !res.raw.destroyed) {
        res.raw.destroy();
      }
      return;
    }

    let httpError: HttpError;

    if (err instanceof HttpError) {
      httpError = err;
    } else {
      const errorMsg = sanitizeErrorMessage(err instanceof Error ? err.stack || err.message : String(err));
      this.logger.error('Unhandled request error:', errorMsg);
      httpError = new InternalServerError();
    }

    const payload = {
      statusCode: httpError.statusCode,
      error: httpError.code,
      message: sanitizeErrorMessage(httpError.message)
    };

    if (httpError instanceof MethodNotAllowedError && httpError.allowedMethods.length > 0) {
      res.header('Allow', httpError.allowedMethods.join(', '));
    }

    res.status(httpError.statusCode).json(payload);
  }
}

