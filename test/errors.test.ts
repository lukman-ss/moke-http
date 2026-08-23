import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { 
  HttpError, BadRequestError, UnauthorizedError, ForbiddenError, 
  NotFoundError, MethodNotAllowedError, ConflictError, 
  PayloadTooLargeError, UnsupportedMediaTypeError, InternalServerError 
} from '../src/errors/http-errors.js';
import { DefaultHttpExceptionHandler } from '../src/errors/handler.js';
import type { HttpExceptionHandler } from '../src/errors/handler.js';
import type { MokeRequest } from '../src/request.js';
import type { MokeResponse } from '../src/response.js';

describe('HttpErrors', () => {
  it('should instantiate correctly and preserve prototype', () => {
    const err = new BadRequestError('Bad input');
    expect(err).to.be.instanceOf(BadRequestError);
    expect(err).to.be.instanceOf(HttpError);
    expect(err).to.be.instanceOf(Error);
    expect(err.statusCode).to.equal(400);
    expect(err.message).to.equal('Bad input');
    expect(err.code).to.equal('BAD_REQUEST');
    expect(err.name).to.equal('BadRequestError');
  });

  it('should support Error cause', () => {
    const cause = new Error('Database timeout');
    const err = new InternalServerError('DB Failed', { cause });
    expect(err.cause).to.equal(cause);
  });
});

describe('DefaultHttpExceptionHandler', () => {
  let container: Container;
  let handler: DefaultHttpExceptionHandler;

  interface MockRawResponse {
    headersSent: boolean;
    writableEnded: boolean;
    destroyed: boolean;
    statusCode: number;
    destroy(): void;
  }

  interface MockMokeResponse {
    raw: MockRawResponse;
    statusCode: number;
    headers: Record<string, string>;
    status(code: number): this;
    json(body: unknown): void;
  }

  let mockRes: MockMokeResponse;
  let statusCode: number;
  let responsePayload: unknown;

  beforeEach(() => {
    container = new Container();
    container.instance('Logger', {
      debug() {},
      log() {},
      warn() {},
      error() {}
    });
    handler = container.resolve(DefaultHttpExceptionHandler);

    statusCode = 200;
    responsePayload = null;
    mockRes = {
      raw: {
        headersSent: false,
        writableEnded: false,
        destroyed: false,
        statusCode: 200,
        destroy() { this.destroyed = true; }
      },
      statusCode: 200,
      headers: {},
      status(code: number) { statusCode = code; this.statusCode = code; return this; },
      json(body: unknown) { responsePayload = body; this.statusCode = statusCode; }
    };
  });

  it('should handle known HttpError', () => {
    const err = new NotFoundError('User not found');
    const req = {} as MokeRequest;
    
    handler.handle(err, req, mockRes as unknown as MokeResponse);
    
    expect(statusCode).to.equal(404);
    expect(responsePayload).to.deep.equal({ statusCode: 404, error: 'NOT_FOUND', message: 'User not found' });
  });

  it('should convert unknown error to 500 InternalServerError', () => {
    const err = new Error('Something broke badly');
    const req = {} as MokeRequest;
    
    handler.handle(err, req, mockRes as unknown as MokeResponse);
    
    expect(statusCode).to.equal(500);
    expect(responsePayload).to.deep.equal({ statusCode: 500, error: 'INTERNAL_SERVER_ERROR', message: 'Internal Server Error' });
  });

  it('should destroy connection if headers are already sent', () => {
    mockRes.raw.headersSent = true;
    
    const err = new Error('Broken pipe');
    const req = {} as MokeRequest;
    
    handler.handle(err, req, mockRes as unknown as MokeResponse);
    
    expect(mockRes.raw.destroyed).to.be.true;
  });
});