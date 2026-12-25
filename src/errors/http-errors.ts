/**
 * Base HTTP error carrying an HTTP status code and an internal code.
 */
export class HttpError extends Error {
  constructor(
    /** HTTP status code to return to the client. */
    public statusCode: number,
    message: string,
    /** Stable, machine-readable internal code. */
    public code: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = this.constructor.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * 400 Bad Request — malformed client input.
 */
export class BadRequestError extends HttpError {
  constructor(message = 'Bad Request', options?: ErrorOptions) {
    super(400, message, 'BAD_REQUEST', options);
  }
}

/**
 * 401 Unauthorized — authentication required.
 */
export class UnauthorizedError extends HttpError {
  constructor(message = 'Unauthorized', options?: ErrorOptions) {
    super(401, message, 'UNAUTHORIZED', options);
  }
}

/**
 * 403 Forbidden — request forbidden.
 */
export class ForbiddenError extends HttpError {
  constructor(message = 'Forbidden', options?: ErrorOptions) {
    super(403, message, 'FORBIDDEN', options);
  }
}

/**
 * 404 Not Found — resource does not exist.
 */
export class NotFoundError extends HttpError {
  constructor(message = 'Not Found', options?: ErrorOptions) {
    super(404, message, 'NOT_FOUND', options);
  }
}

/**
 * 405 Method Not Allowed.
 */
export class MethodNotAllowedError extends HttpError {
  public allowedMethods: string[];
  
  constructor(message = 'Method Not Allowed', allowedMethods: string[] = [], options?: ErrorOptions) {
    super(405, message, 'METHOD_NOT_ALLOWED', options);
    this.allowedMethods = allowedMethods;
  }
}

/**
 * 409 Conflict — request conflicts with current state.
 */
export class ConflictError extends HttpError {
  constructor(message = 'Conflict', options?: ErrorOptions) {
    super(409, message, 'CONFLICT', options);
  }
}

/**
 * 413 Payload Too Large — body exceeds configured maximum.
 */
export class PayloadTooLargeError extends HttpError {
  constructor(message = 'Payload Too Large', options?: ErrorOptions) {
    super(413, message, 'PAYLOAD_TOO_LARGE', options);
  }
}

/**
 * 415 Unsupported Media Type.
 */
export class UnsupportedMediaTypeError extends HttpError {
  constructor(message = 'Unsupported Media Type', options?: ErrorOptions) {
    super(415, message, 'UNSUPPORTED_MEDIA_TYPE', options);
  }
}

/**
 * 500 Internal Server Error — unexpected server-side failure.
 */
export class InternalServerError extends HttpError {
  constructor(message = 'Internal Server Error', options?: ErrorOptions) {
    super(500, message, 'INTERNAL_SERVER_ERROR', options);
  }
}

