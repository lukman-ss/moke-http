import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import * as http from 'http';

describe('Router 404 vs 405 Semantics', () => {
  let app: MokeHttpApplication;
  let port: number;

  beforeEach(async () => {
    const container = new Container();
    container.instance('Logger', { log() {}, info() {}, warn() {}, error() {}, debug() {}, trace() {} });
    app = new MokeHttpApplication(container);
    
    app.get('/users', (req, res) => res.json({ action: 'list' }));
    app.post('/users', (req, res) => res.json({ action: 'create' }));
    app.put('/users/:id', (req, res) => res.json({ action: 'update' }));
    app.delete('/users/:id', (req, res) => res.json({ action: 'delete' }));
    
    await app.listen(0);
    port = (app.address() as any).port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should return 404 for non-existent path', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/nonexistent',
        method: 'GET'
      }, (res) => {
        expect(res.statusCode).to.equal(404);
        resolve();
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should return 405 for path with no handler for method', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/users',
        method: 'PATCH'
      }, (res) => {
          expect(res.statusCode).to.equal(405);
          expect(res.headers['allow']).to.contain('GET');
          expect(res.headers['allow']).to.contain('POST');
          expect(res.headers['allow']).to.contain('HEAD');
          resolve();
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should include Allow header with all supported methods', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/users',
        method: 'OPTIONS'
      }, (res) => {
        expect(res.statusCode).to.equal(204);
        expect(res.headers['allow']).to.contain('GET');
        expect(res.headers['allow']).to.contain('POST');
        expect(res.headers['allow']).to.contain('HEAD');
        resolve();
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should return 405 with Allow header for parameterized route', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/users/123',
        method: 'PATCH'
      }, (res) => {
          expect(res.statusCode).to.equal(405);
          expect(res.headers['allow']).to.contain('PUT');
          expect(res.headers['allow']).to.contain('DELETE');
          resolve();
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should support HEAD fallback for GET routes', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/users',
        method: 'HEAD'
      }, (res) => {
          expect(res.statusCode).to.equal(200);
          expect(res.headers['content-type']).to.equal('application/json; charset=utf-8');
          resolve();
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should support OPTIONS on parameterized route', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/users/123',
        method: 'OPTIONS'
      }, (res) => {
          expect(res.statusCode).to.equal(204);
          expect(res.headers['allow']).to.contain('PUT');
          expect(res.headers['allow']).to.contain('DELETE');
          resolve();
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should return 404 for path with no routes at all', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/api/unknown',
        method: 'GET'
      }, (res) => {
          expect(res.statusCode).to.equal(404);
          resolve();
      });
      req.on('error', reject);
      req.end();
    });
  });
});