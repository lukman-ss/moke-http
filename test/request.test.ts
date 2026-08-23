import { expect } from 'chai';
import { MokeRequest } from '../src/request.js';
import { IncomingMessage } from 'http';

describe('MokeRequest', () => {
  function createMockReq(opts: Partial<IncomingMessage>): IncomingMessage {
    return {
      headers: {},
      socket: {},
      ...opts
    } as any;
  }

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

    const req = new MokeRequest(raw);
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
      url: 'http://[::1]/malformed%path', // Note: Invalid URI encoding might be parseable by WHATWG URL but edge cases exist
      headers: {}
    });

    expect(() => new MokeRequest(raw)).to.not.throw();
  });
});
