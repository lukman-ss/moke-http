import { expect } from 'chai';
import { Container, MokeLogger } from '@lukman-ss/moke-core';
import { 
  HttpError, BadRequestError, UnauthorizedError, ForbiddenError, 
  NotFoundError, MethodNotAllowedError, ConflictError, 
  PayloadTooLargeError, UnsupportedMediaTypeError, InternalServerError 
} from '../src/errors/http-errors.js';
import { DefaultHttpExceptionHandler } from '../src/errors/handler.js';
import { MokeRequest } from '../src/request.js';
import { MokeResponse } from '../src/response.js';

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

  beforeEach(() => {
    container = new Container();
    container.instance(MokeLogger, new MokeLogger());
    handler = container.resolve(DefaultHttpExceptionHandler);
  });

  function createMockContext() {
    let statusCode = 200;
    let payload = null;
    let headers: any = {};
    let destroyed = false;
    
    const resRaw = {
      headersSent: false,
      writableEnded: false,
      destroyed: false,
      destroy() { this.destroyed = true; destroyed = true; }
    };
    
    const res = {
      raw: resRaw,
      status(code: number) { statusCode = code; return this; },
      json(body: any) { payload = body; }
    } as any;
    
    return { req: {} as MokeRequest, res, getStatusCode: () => statusCode, getPayload: () => payload, getDestroyed: () => destroyed };
  }

  it('should handle known HttpError', () => {
    const { req, res, getStatusCode, getPayload } = createMockContext();
    const err = new NotFoundError('User not found');
    
    handler.handle(err, req, res);
    
    expect(getStatusCode()).to.equal(404);
    expect(getPayload()).to.deep.equal({
      statusCode: 404,
      error: 'NOT_FOUND',
      message: 'User not found'
    });
  });

  it('should convert unknown error to 500 InternalServerError', () => {
    const { req, res, getStatusCode, getPayload } = createMockContext();
    const err = new Error('Something broke badly');
    
    handler.handle(err, req, res);
    
    expect(getStatusCode()).to.equal(500);
    expect(getPayload()).to.deep.equal({
      statusCode: 500,
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Internal Server Error'
    });
  });

  it('should destroy connection if headers are already sent', () => {
    const { req, res, getDestroyed } = createMockContext();
    res.raw.headersSent = true;
    
    const err = new Error('Broken pipe');
    handler.handle(err, req, res);
    
    expect(getDestroyed()).to.be.true;
  });
});
