import { expect } from 'chai';
import { MokeRequest } from '../src/request.js';
import { IncomingMessage } from 'http';
import { EventEmitter } from 'events';

describe('MokeRequest', () => {
  function createMockReq(opts: Partial<IncomingMessage>, trustProxy?: boolean): IncomingMessage {
    const emitter = new EventEmitter();
    const req = {
      headers: {},
      socket: {},
      ...opts,
      on: emitter.on.bind(emitter),
      removeListener: emitter.removeListener.bind(emitter),
      destroy: () => {},
      resume: () => {}
    } as any;
    req._emitter = emitter;
    return req;
  }

  // ... (previous tests remain)

  it('should parse basic properties', () => {
    const raw = createMockReq({
      method: 'POST',
      url: '/api/users?sort=desc',
      headers: { host: 'api.example.com', 'x-custom': 'val' }
    });

    const req = new MokeRequest(raw);
    
    expect(req.method).to.equal('POST');
    expect(req.url).to.equal('/api/users?sort=desc');
    expect(req.path).to.equal('/api/users');
    expect(req.hostname).to.equal('api.example.com');
    expect(req.protocol).to.equal('http');
    expect(req.query.get('sort')).to.equal('desc');
    expect(req.header('x-custom')).to.equal('val');
    expect(req.raw).to.equal(raw);
    expect(req.params).to.deep.equal({});
  });

  it('should handle duplicate query parameters', () => {
    const raw = createMockReq({
      url: '/search?tag=a&tag=b',
      headers: { host: 'localhost' }
    });

    const req = new MokeRequest(raw);
    expect(req.query.getAll('tag')).to.deep.equal(['a', 'b']);
  });

  it('should decode URL correctly', () => {
    const raw = createMockReq({
      url: '/hello%20world?q=%E2%9C%93',
      headers: { host: 'localhost' }
    });

    const req = new MokeRequest(raw);
    expect(req.path).to.equal('/hello world');
    expect(req.query.get('q')).to.equal('✓');
  });

  it('should safely fallback when host header is missing', () => {
    const raw = createMockReq({
      url: '/test',
      headers: {}
    });

    const req = new MokeRequest(raw);
    expect(req.hostname).to.equal('localhost');
  });

  it('should detect https from socket', () => {
    const raw = createMockReq({
      url: '/',
      headers: { host: 'localhost' },
      socket: { encrypted: true } as any
    });

    const req = new MokeRequest(raw);
    expect(req.protocol).to.equal('https');
  });

  it('should extract ip from x-forwarded-for', () => {
    const raw = createMockReq({
      headers: { 'x-forwarded-for': '203.0.113.195, 198.51.100.1' },
      socket: { remoteAddress: '10.0.0.1' } as any
    });

    const req = new MokeRequest(raw, true); // Enable trustProxy
    expect(req.ip).to.equal('203.0.113.195');
  });

  it('should extract ip from socket if no x-forwarded-for', () => {
    const raw = createMockReq({
      headers: {},
      socket: { remoteAddress: '10.0.0.1' } as any
    });

    const req = new MokeRequest(raw);
    expect(req.ip).to.equal('10.0.0.1');
  });

  it('should handle completely malformed URLs gracefully without throwing', () => {
    const raw = createMockReq({
      url: 'http://[::1]/malformed%path',
      headers: {}
    });

    expect(() => new MokeRequest(raw)).to.not.throw();
  });

  describe('Body Parsing', () => {
    it('should parse JSON body', async () => {
      const raw = createMockReq({
        headers: { 'content-type': 'application/json' }
      });
      const req = new MokeRequest(raw);

      const p = req.json();
      (raw as any)._emitter.emit('data', Buffer.from('{"ok": true}'));
      (raw as any)._emitter.emit('end');

      const body = await p;
      expect(body).to.deep.equal({ ok: true });
    });

    it('should throw UnsupportedMediaType if not application/json', async () => {
      const raw = createMockReq({
        headers: { 'content-type': 'text/plain' }
      });
      const req = new MokeRequest(raw);

      try {
        await req.json();
        expect.fail();
      } catch (e: any) {
        expect(e.name).to.equal('UnsupportedMediaTypeError');
      }
    });

    it('should throw BadRequestError on malformed JSON', async () => {
      const raw = createMockReq({
        headers: { 'content-type': 'application/json' }
      });
      const req = new MokeRequest(raw);

      const p = req.json();
      (raw as any)._emitter.emit('data', Buffer.from('{"ok": '));
      (raw as any)._emitter.emit('end');

      try {
        await p;
        expect.fail();
      } catch (e: any) {
        expect(e.name).to.equal('BadRequestError');
      }
    });

    it('should abort immediately and throw PayloadTooLarge when limit exceeded', async () => {
      const raw = createMockReq({
        headers: { 'content-type': 'text/plain' }
      });
      const req = new MokeRequest(raw);
      req.setMaxBodySize(5);

      const p = req.text();
      (raw as any)._emitter.emit('data', Buffer.from('hello world'));
      
      try {
        await p;
        expect.fail();
      } catch (e: any) {
        expect(e.name).to.equal('PayloadTooLargeError');
      }
    });

    it('should return empty object for empty JSON payload', async () => {
      const raw = createMockReq({
        headers: { 'content-type': 'application/json' }
      });
      const req = new MokeRequest(raw);

      const p = req.json();
      (raw as any)._emitter.emit('data', Buffer.from('   '));
      (raw as any)._emitter.emit('end');

      const body = await p;
      expect(body).to.deep.equal({});
    });

    it('should parse URL-encoded form', async () => {
      const raw = createMockReq({
        headers: { 'content-type': 'application/x-www-form-urlencoded' }
      });
      const req = new MokeRequest(raw);

      const p = req.form();
      (raw as any)._emitter.emit('data', Buffer.from('key1=val1&key2=val2'));
      (raw as any)._emitter.emit('end');

      const form = await p;
      expect(form.get('key1')).to.equal('val1');
      expect(form.get('key2')).to.equal('val2');
    });

    it('should cache parsed body and not read stream twice', async () => {
      const raw = createMockReq({
        headers: { 'content-type': 'application/json' }
      });
      const req = new MokeRequest(raw);

      const p1 = req.json();
      (raw as any)._emitter.emit('data', Buffer.from('{"ok": true}'));
      (raw as any)._emitter.emit('end');

      await p1;
      const b2 = await req.json(); // should use cache
      expect(b2).to.deep.equal({ ok: true });
    });
  });
});

