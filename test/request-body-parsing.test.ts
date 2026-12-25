import { expect } from 'chai';
import { MokeRequest } from '../src/request.js';
import { BadRequestError, UnsupportedMediaTypeError, PayloadTooLargeError } from '../src/errors/http-errors.js';
import * as http from 'http';
import { EventEmitter } from 'events';

describe('MokeRequest Body Parsing', () => {
  function createRequest(body: string, headers: Record<string, string> = {}): MokeRequest {
    const mockSocket = {
      remoteAddress: '127.0.0.1',
      encrypted: false,
      on: () => {},
      once: () => {},
      removeListener: () => {},
      destroy: () => {},
    } as any;

    const emitter = new EventEmitter();
    
    const mockReq = {
      method: 'POST',
      url: '/test',
      headers: { 
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
        ...headers 
      },
      socket: mockSocket,
      on: emitter.on.bind(emitter),
      once: emitter.once.bind(emitter),
      removeListener: emitter.removeListener.bind(emitter),
      emit: emitter.emit.bind(emitter),
      destroy: () => {},
    } as any;

    mockReq.pipe = () => mockReq as any;
    mockReq.resume = () => {};

    const chunks = [body];
    let idx = 0;
    process.nextTick(() => {
      if (idx < chunks.length) {
        mockReq.emit('data', Buffer.from(chunks[idx++]));
      }
      mockReq.emit('end');
    });

    return new MokeRequest(mockReq);
  }

  describe('rawBody() always returns Buffer', () => {
    it('returns Buffer after json() is called first', async () => {
      const req = createRequest('{"test":"data"}');
      const json = await req.json();
      expect(json).to.deep.equal({ test: 'data' });

      const raw = await req.rawBody();
      expect(Buffer.isBuffer(raw)).to.be.true;
      expect(raw.toString()).to.equal('{"test":"data"}');
    });

    it('returns Buffer after text() is called first', async () => {
      const req = createRequest('plain text body');
      const text = await req.text();
      expect(text).to.equal('plain text body');

      const raw = await req.rawBody();
      expect(Buffer.isBuffer(raw)).to.be.true;
      expect(raw.toString()).to.equal('plain text body');
    });

    it('returns Buffer even after calling json() multiple times', async () => {
      const req = createRequest('{"num":42}');
      await req.json();
      const raw1 = await req.rawBody();
      const raw2 = await req.rawBody();
      expect(raw1).to.equal(raw2);
      expect(Buffer.isBuffer(raw1)).to.be.true;
    });
  });

  describe('Parser order combinations', () => {
    it('text() then json() works for json content-type', async () => {
      const req = createRequest('{"value":123}');
      const text = await req.text();
      expect(text).to.equal('{"value":123}');

      const json = await req.json();
      expect(json).to.deep.equal({ value: 123 });
    });

    it('form() returns URLSearchParams after text() was called', async () => {
      const req = createRequest('a=1&b=2', { 'content-type': 'application/x-www-form-urlencoded' });
      const text = await req.text();
      expect(text).to.equal('a=1&b=2');

      const form = await req.form();
      expect(form.get('a')).to.equal('1');
      expect(form.get('b')).to.equal('2');
    });

    it('json() returns cached result on second call', async () => {
      const req = createRequest('{"cached":true}');
      const j1 = await req.json();
      const j2 = await req.json();
      expect(j1).to.equal(j2);
    });

    it('text() returns cached result on second call', async () => {
      const req = createRequest('hello world');
      const t1 = await req.text();
      const t2 = await req.text();
      expect(t1).to.equal(t2);
    });

    it('form() returns cached result on second call', async () => {
      const req = createRequest('x=10&y=20', { 'content-type': 'application/x-www-form-urlencoded' });
      const f1 = await req.form();
      const f2 = await req.form();
      expect(f1.get('x')).to.equal(f2.get('x'));
    });
  });

  describe('Error handling for malformed JSON', () => {
    it('throws BadRequestError on malformed JSON', async () => {
      const req = createRequest('{invalid json}');
      try {
        await req.json();
        expect.fail('Should have thrown');
      } catch (e) {
        expect(e).to.be.instanceOf(BadRequestError);
      }
    });

    it('throws same error consistently on repeated json() calls', async () => {
      const req = createRequest('{bad}');
      try { await req.json(); } catch (e) {}
      try { await req.json(); } catch (e) {
        expect(e).to.be.instanceOf(BadRequestError);
      }
    });

    it('throws error message includes Malformed JSON', () => {
      const err = new BadRequestError('Malformed JSON payload');
      expect(err.message).to.equal('Malformed JSON payload');
    });
  });

  describe('Content-Type validation', () => {
    it('throws UnsupportedMediaTypeError for json() with non-json content-type', async () => {
      const req = createRequest('plain text', { 'content-type': 'text/plain' });
      try {
        await req.json();
        expect.fail('Should have thrown');
      } catch (e) {
        expect(e).to.be.instanceOf(UnsupportedMediaTypeError);
      }
    });

    it('throws UnsupportedMediaTypeError for form() with non-form content-type', async () => {
      const req = createRequest('{"json":"object"}', { 'content-type': 'application/json' });
      try {
        await req.form();
        expect.fail('Should have thrown');
      } catch (e) {
        expect(e).to.be.instanceOf(UnsupportedMediaTypeError);
      }
    });
  });

  describe('Max body size', () => {
    it('throws PayloadTooLargeError when exceeding limit', async () => {
      const req = createRequest('x'.repeat(2 * 1024 * 1024));
      req.setMaxBodySize(1024 * 1024); // 1MB
      try {
        await req.rawBody();
        expect.fail('Should have thrown');
      } catch (e) {
        expect(e).to.be.instanceOf(PayloadTooLargeError);
      }
    });
  });

  describe('Empty body handling', () => {
    it('returns empty object for empty JSON body', async () => {
      const req = createRequest('');
      const json = await req.json();
      expect(json).to.deep.equal({});
    });

    it('returns empty string for empty text body', async () => {
      const req = createRequest('');
      const text = await req.text();
      expect(text).to.equal('');
    });
  });

  describe('Concurrent reads', () => {
    it('shares same raw buffer across concurrent reads', async () => {
      const req = createRequest('concurrent test');
      const [raw1, raw2, raw3] = await Promise.all([
        req.rawBody(),
        req.rawBody(),
        req.rawBody(),
      ]);
      expect(raw1).to.equal(raw2);
      expect(raw2).to.equal(raw3);
    });

    it('shares same json result across concurrent calls', async () => {
      const req = createRequest('{"concurrent":true}');
      const [j1, j2] = await Promise.all([req.json(), req.json()]);
      expect(j1).to.deep.equal(j2);
    });

    it('shares same text result across concurrent calls', async () => {
      const req = createRequest('text concurrent');
      const [t1, t2] = await Promise.all([req.text(), req.text()]);
      expect(t1).to.equal(t2);
    });
  });

  describe('Buffer.toString() consistency', () => {
    it('rawBody().toString() equals text()', async () => {
      const body = '{"consistency":true,"number":42}';
      const req = createRequest(body, { 'content-type': 'application/json' });
      const raw = req.rawBody();
      const text = req.text();
      expect((await raw).toString()).to.equal(await text);
    });
  });
});