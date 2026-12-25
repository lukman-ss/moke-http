import { expect } from 'chai';
import { MokeResponse } from '../src/response.js';
import { ServerResponse, IncomingMessage } from 'http';

describe('MokeResponse HTTP Semantics Hardening', () => {
  function createMockRes(statusCode = 200): { res: MokeResponse; rawRes: any; rawReq: any } {
    const headers: Record<string, any> = {};
    let status = statusCode;
    let ended = false;
    const payloads: any[] = [];

    const rawRes = {
      endCalls: 0,
      payloads,
      statusCode: status,
      headers,
      writableEnded: false,
      setHeader(name: string, value: any) { headers[name.toLowerCase()] = value; },
      hasHeader(name: string) { return name.toLowerCase() in headers; },
      getHeader(name: string) { return headers[name.toLowerCase()]; },
      end(chunk?: any) {
        ended = true;
        (this as any).endCalls++;
        (this as any).payloads.push(chunk);
      },
    } as any;

    Object.defineProperty(rawRes, 'statusCode', {
      get: () => status,
      set: (v: number) => { status = v; },
    });

    const rawReq = { method: 'GET' } as any as IncomingMessage;
    const res = new MokeResponse(rawRes as ServerResponse, rawReq);

    return { res, rawRes, rawReq: rawReq as any };
  }

  describe('No body for specific status codes', () => {
    it('should not send body for 1xx status', () => {
      const { res, rawRes } = createMockRes(100);
      res.send('data');
      expect(rawRes.endCalls).to.equal(1);
      expect(rawRes.payloads[0]).to.be.undefined;
    });

    it('should not send body for 204 No Content', () => {
      const { res, rawRes } = createMockRes(204);
      res.send('data');
      expect(rawRes.payloads[0]).to.be.undefined;
    });

    it('should not send body for 304 Not Modified', () => {
      const { res, rawRes } = createMockRes(304);
      res.send('data');
      expect(rawRes.payloads[0]).to.be.undefined;
    });

    it('should not send body for HTTP HEAD requests', () => {
      const { res, rawRes, rawReq } = createMockRes(200);
      rawReq.method = 'HEAD';
      res.send('body content that should not be sent');
      expect(rawRes.payloads[0]).to.be.undefined;
    });
  });

  describe('send() accepted types', () => {
    it('should accept string', () => {
      const { res, rawRes } = createMockRes();
      res.send('hello');
      expect(rawRes.payloads[0]).to.equal('hello');
    });

    it('should accept Buffer', () => {
      const { res, rawRes } = createMockRes();
      const buf = Buffer.from('binary');
      res.send(buf);
      expect(Buffer.isBuffer(rawRes.payloads[0])).to.be.true;
    });

    it('should accept Uint8Array', () => {
      const { res, rawRes } = createMockRes();
      const arr = new Uint8Array([1, 2, 3]);
      res.send(arr);
      expect(rawRes.payloads[0]).to.be.instanceOf(Uint8Array);
    });
  });

  describe('json() serialization', () => {
    it('should serialize numbers', () => {
      const { res, rawRes } = createMockRes();
      res.json(42);
      expect(rawRes.payloads[0]).to.equal('42');
    });

    it('should serialize booleans', () => {
      const { res, rawRes } = createMockRes();
      res.json(true);
      expect(rawRes.payloads[0]).to.equal('true');
    });

    it('should serialize null', () => {
      const { res, rawRes } = createMockRes();
      res.json(null);
      expect(rawRes.payloads[0]).to.equal('null');
    });

    it('should serialize plain objects', () => {
      const { res, rawRes } = createMockRes();
      res.json({ a: 1 });
      expect(rawRes.payloads[0]).to.equal('{"a":1}');
    });

    it('should serialize arrays', () => {
      const { res, rawRes } = createMockRes();
      res.json([1, 2, 3]);
      expect(rawRes.payloads[0]).to.equal('[1,2,3]');
    });

    it('should NOT JSON-serialize Buffer', () => {
      const { res, rawRes } = createMockRes();
      res.json(Buffer.from('test'));
      expect(rawRes.payloads[0]).to.not.be.instanceOf(Buffer);
      expect(rawRes.payloads[0]).to.be.a('string');
    });

    it('should NOT JSON-serialize Uint8Array', () => {
      const { res, rawRes } = createMockRes();
      res.json(new Uint8Array([1, 2, 3]));
      expect(rawRes.payloads[0]).to.not.be.instanceOf(Uint8Array);
      expect(rawRes.payloads[0]).to.be.a('string');
    });

    it('should handle json(undefined) as empty body', () => {
      const { res, rawRes } = createMockRes();
      res.json(undefined);
      expect(rawRes.payloads[0]).to.equal('');
    });

    it('should not send body for json on HEAD request', () => {
      const { res, rawRes, rawReq } = createMockRes();
      rawReq.method = 'HEAD';
      res.json({ data: 'test' });
      expect(rawRes.payloads[0]).to.be.undefined;
    });

    it('should not send body for json with 204 status', () => {
      const { res, rawRes } = createMockRes(204);
      res.json({ data: 'test' });
      expect(rawRes.payloads[0]).to.be.undefined;
    });
  });

  describe('JSON serialization failure handling', () => {
    it('should throw a descriptive error when JSON.stringify fails', () => {
      const { res } = createMockRes();
      const circular: any = {};
      circular.self = circular;
      expect(() => res.json(circular)).to.throw('JSON serialization failed');
    });
  });

  describe('redirect', () => {
    it('should not send body even for redirect with body-producing status', () => {
      const { res, rawRes } = createMockRes(302);
      res.redirect('https://example.com/new');
      expect(rawRes.payloads[0]).to.be.undefined;
    });
  });

  describe('Status code validation', () => {
    it('should allow standard range status codes', () => {
      const { res, rawRes } = createMockRes();
      res.status(201);
      expect(rawRes.statusCode).to.equal(201);
      res.send('created');
      expect(rawRes.payloads[0]).to.equal('created');
    });
  });
});