import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';

describe('Malformed URL Path Encoding Integration', () => {
  let app: MokeHttpApplication;
  let port: number;

  beforeEach(async () => {
    const container = new Container();
    container.instance('Logger', { log() {}, info() {}, warn() {}, error() {}, debug() {}, trace() {} });
    app = new MokeHttpApplication(container);
    app.get('/users/:id', (req, res) => res.json({ id: req.params.id }));
    await app.listen(0);
    port = (app.address() as any).port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should return 400 for malformed percent encoding in path', async () => {
    const http = await import('http');
    return new Promise<void>((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path: '/users/%ZZ', method: 'GET' }, (res) => {
        expect(res.statusCode).to.equal(400);
        res.resume();
        res.on('end', () => resolve());
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should return 400 for lone percent in path', async () => {
    const http = await import('http');
    return new Promise<void>((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path: '/users/test%', method: 'GET' }, (res) => {
        expect(res.statusCode).to.equal(400);
        res.resume();
        res.on('end', () => resolve());
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should reject %2F as path separator (treat as literal within segment)', async () => {
    const http = await import('http');
    // %2F inside a segment does NOT create a new segment, so /users/a%2Fb is one param: "a%2Fb"
    return new Promise<void>((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path: '/users/a%2Fb', method: 'GET' }, (res) => {
        expect(res.statusCode).to.equal(200);
        let data = '';
        res.on('data', (c) => data += c);
        res.on('end', () => {
          const json = JSON.parse(data);
          expect(json.id).to.equal('a/b');
          resolve();
        });
      });
      req.on('error', reject);
      req.end();
    });
  });
});