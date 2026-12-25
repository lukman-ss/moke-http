import { expect } from 'chai';
import { MokeRequest } from '../src/request.js';
import * as http from 'http';

describe('MokeRequest URL Path Decoding Hardening', () => {
  function createRequest(url: string, headers: Record<string, string> = {}): MokeRequest {
    const mockReq = {
      headers,
      socket: { remoteAddress: '127.0.0.1', encrypted: false },
      url
    } as any as http.IncomingMessage;
    
    return new MokeRequest(mockReq);
  }

  it('should treat %2F (encoded slash) as part of the segment, not path separator', () => {
    const req = createRequest('/users/john%2Fdoe');
    expect(req.pathSegments).to.deep.equal(['users', 'john/doe']);
  });

  it('should treat %5C (encoded backslash) as part of the segment', () => {
    const req = createRequest('/files/path%5Cto%5Cfile');
    expect(req.pathSegments).to.deep.equal(['files', 'path\\to\\file']);
  });

  it('should preserve slash boundaries from raw path', () => {
    const req = createRequest('/api/v1/users');
    expect(req.pathSegments).to.deep.equal(['api', 'v1', 'users']);
  });

  it('should throw BadRequestError on malformed percent encoding', () => {
    const req = createRequest('/users/malformed%path');
    expect(() => req.pathSegments).to.throw(/Malformed URL path encoding/);
  });

  it('should throw BadRequestError on lone % at end', () => {
    const req = createRequest('/users/test%');
    expect(() => req.pathSegments).to.throw(/Malformed URL path encoding/);
  });

  it('should handle double encoding (literal %25 keeps percent)', () => {
    const req = createRequest('/files/%2520');
    // %25 decodes to '%', so result is '%20' (still encoded, not decoded again)
    expect(req.pathSegments).to.deep.equal(['files', '%20']);
  });

  it('should decode valid UTF-8 percent sequences in segments', () => {
    const req = createRequest('/users/%E2%9C%93');
    expect(req.pathSegments).to.deep.equal(['users', '✓']);
  });

  it('should throw BadRequestError for invalid UTF-8 percent sequences', () => {
    const req = createRequest('/users/%FF%FE');
    expect(() => req.pathSegments).to.throw();
  });

  it('should preserve dot segments (no additional normalization)', () => {
    // Note: The URL constructor already normalizes dot segments per WHATWG spec.
    // This test documents that behavior — we do not introduce further normalization.
    const req = createRequest('/a/./b/../c');
    expect(req.pathSegments).to.deep.equal(['a', 'c']);
  });

  it('should keep empty path returning empty segments array', () => {
    const req = createRequest('/');
    expect(req.pathSegments).to.deep.equal([]);
  });
});