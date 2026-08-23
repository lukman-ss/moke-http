import { expect } from 'chai';
import { MokeResponse } from '../src/response.js';
import { ServerResponse, IncomingMessage } from 'http';

describe('MokeResponse', () => {
  function createMockRes(): ServerResponse {
    const headers: Record<string, any> = {};
    let status = 200;
    let ended = false;
    let payload: any = null;

    return {
      get statusCode() { return status; },
      set statusCode(val) { status = val; },
      setHeader(name: string, value: any) { headers[name.toLowerCase()] = value; },
      hasHeader(name: string) { return name.toLowerCase() in headers; },
      get headers() { return headers; },
      get writableEnded() { return ended; },
      end(chunk?: any) {
        if (!ended) {
          ended = true;
          payload = chunk;
        }
      },
      __getPayload() { return payload; }
    } as any;
  }

  function createMockReq(method = 'GET'): IncomingMessage {
    return { method } as any;
  }

  it('should set status', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq();
    const res = new MokeResponse(rawRes, rawReq);

    res.status(201);
    expect(rawRes.statusCode).to.equal(201);
  });

  it('should set headers', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq();
    const res = new MokeResponse(rawRes, rawReq);

    res.header('x-custom', '123').header('X-Another', 456);
    expect((rawRes as any).headers['x-custom']).to.equal('123');
    expect((rawRes as any).headers['x-another']).to.equal(456);
  });

  it('should send string with correct content-type and length', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq();
    const res = new MokeResponse(rawRes, rawReq);

    res.send('hello ♥'); // 6 chars, 8 bytes

    expect((rawRes as any).headers['content-type']).to.equal('text/plain; charset=utf-8');
    expect((rawRes as any).headers['content-length']).to.equal(9); // "hello ♥" is 9 bytes in UTF-8 (5 + 1 + 3)
    expect(rawRes.writableEnded).to.be.true;
    expect((rawRes as any).__getPayload()).to.equal('hello ♥');
  });

  it('should send Buffer with correct content-type and length', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq();
    const res = new MokeResponse(rawRes, rawReq);

    const buf = Buffer.from('hello');
    res.send(buf);

    expect((rawRes as any).headers['content-type']).to.equal('application/octet-stream');
    expect((rawRes as any).headers['content-length']).to.equal(5);
    expect(rawRes.writableEnded).to.be.true;
    expect((rawRes as any).__getPayload()).to.equal(buf);
  });

  it('should not override existing content-type during send', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq();
    const res = new MokeResponse(rawRes, rawReq);

    res.header('Content-Type', 'text/html').send('<h1>hello</h1>');
    expect((rawRes as any).headers['content-type']).to.equal('text/html');
  });

  it('should format json correctly', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq();
    const res = new MokeResponse(rawRes, rawReq);

    res.json({ a: 1 });

    expect((rawRes as any).headers['content-type']).to.equal('application/json; charset=utf-8');
    expect((rawRes as any).__getPayload()).to.equal('{"a":1}');
  });

  it('should redirect', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq();
    const res = new MokeResponse(rawRes, rawReq);

    res.redirect('/login');

    expect(rawRes.statusCode).to.equal(302);
    expect((rawRes as any).headers['location']).to.equal('/login');
    expect(rawRes.writableEnded).to.be.true;
  });

  it('should skip body for HEAD requests', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq('HEAD');
    const res = new MokeResponse(rawRes, rawReq);

    res.send('body data');
    
    // Header should still be calculated
    expect((rawRes as any).headers['content-length']).to.equal(9);
    
    // But payload is empty
    expect((rawRes as any).__getPayload()).to.be.undefined;
  });

  it('should ignore duplicate end calls', () => {
    const rawRes = createMockRes();
    const rawReq = createMockReq();
    const res = new MokeResponse(rawRes, rawReq);

    res.send('one');
    res.send('two'); // should be a no-op

    expect((rawRes as any).__getPayload()).to.equal('one');
  });
});
