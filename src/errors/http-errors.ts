export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code: string,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = this.constructor.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BadRequestError extends HttpError {
  constructor(message = 'Bad Request', options?: ErrorOptions) {
    super(400, message, 'BAD_REQUEST', options);
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message = 'Unauthorized', options?: ErrorOptions) {
    super(401, message, 'UNAUTHORIZED', options);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = 'Forbidden', options?: ErrorOptions) {
    super(403, message, 'FORBIDDEN', options);
  }
}

export class NotFoundError extends HttpError {
  constructor(message = 'Not Found', options?: ErrorOptions) {
    super(404, message, 'NOT_FOUND', options);
  }
}

export class MethodNotAllowedError extends HttpError {
  constructor(message = 'Method Not Allowed', options?: ErrorOptions) {
    super(405, message, 'METHOD_NOT_ALLOWED', options);
  }
}

export class ConflictError extends HttpError {
  constructor(message = 'Conflict', options?: ErrorOptions) {
    super(409, message, 'CONFLICT', options);
  }
}

export class PayloadTooLargeError extends HttpError {
  constructor(message = 'Payload Too Large', options?: ErrorOptions) {
    super(413, message, 'PAYLOAD_TOO_LARGE', options);
  }
}

export class UnsupportedMediaTypeError extends HttpError {
  constructor(message = 'Unsupported Media Type', options?: ErrorOptions) {
    super(415, message, 'UNSUPPORTED_MEDIA_TYPE', options);
  }
}

export class InternalServerError extends HttpError {
  constructor(message = 'Internal Server Error', options?: ErrorOptions) {
    super(500, message, 'INTERNAL_SERVER_ERROR', options);
  }
}
