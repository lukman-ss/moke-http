import { expect } from 'chai';
import { MokeRequest } from '../src/request.js';
import * as http from 'http';

describe('Proxy Trust Semantics', () => {
  function createRequest(headers: Record<string, string>, trustProxy: boolean): MokeRequest {
    const mockReq = {
      headers,
      socket: {
        remoteAddress: '192.168.1.100',
        encrypted: false
      },
      url: '/test'
    } as any as http.IncomingMessage;
    
    return new MokeRequest(mockReq, trustProxy);
  }

  describe('When trustProxy = false (Default)', () => {
    it('should ignore X-Forwarded-For and use socket.remoteAddress', () => {
      const req = createRequest({ 'x-forwarded-for': '203.0.113.195' }, false);
      expect(req.ip).to.equal('192.168.1.100');
    });

    it('should ignore X-Forwarded-Proto and use socket properties', () => {
      const req = createRequest({ 'x-forwarded-proto': 'https', 'host': 'internal.local' }, false);
      expect(req.protocol).to.equal('http'); // Because socket.encrypted is false
    });

    it('should ignore X-Forwarded-Host and use Host header', () => {
      const req = createRequest({ 'x-forwarded-host': 'public.com', 'host': 'internal.local' }, false);
      expect(req.hostname).to.equal('internal.local');
    });
  });

  describe('When trustProxy = true', () => {
    it('should use X-Forwarded-For if present', () => {
      const req = createRequest({ 'x-forwarded-for': '203.0.113.195' }, true);
      expect(req.ip).to.equal('203.0.113.195');
    });

    it('should parse comma-separated X-Forwarded-For correctly', () => {
      const req = createRequest({ 'x-forwarded-for': '203.0.113.195, 70.41.3.18, 150.172.238.178' }, true);
      expect(req.ip).to.equal('203.0.113.195'); // Should pick leftmost
    });

    it('should use X-Forwarded-Proto if present', () => {
      const req = createRequest({ 'x-forwarded-proto': 'https' }, true);
      expect(req.protocol).to.equal('https');
    });

    it('should parse comma-separated X-Forwarded-Proto correctly', () => {
      const req = createRequest({ 'x-forwarded-proto': 'https, http' }, true);
      expect(req.protocol).to.equal('https');
    });

    it('should use X-Forwarded-Host if present', () => {
      const req = createRequest({ 'x-forwarded-host': 'public.com', 'host': 'internal.local' }, true);
      expect(req.hostname).to.equal('public.com');
    });

    it('should fallback to socket IP if X-Forwarded-For is missing', () => {
      const req = createRequest({}, true);
      expect(req.ip).to.equal('192.168.1.100');
    });
    
    it('should fallback to socket protocol if X-Forwarded-Proto is missing', () => {
      const req = createRequest({}, true);
      expect(req.protocol).to.equal('http');
    });

    it('should fallback to Host if X-Forwarded-Host is missing', () => {
      const req = createRequest({ 'host': 'internal.local' }, true);
      expect(req.hostname).to.equal('internal.local');
    });
  });
});