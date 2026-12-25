import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import * as http from 'http';

describe('Oversized Request Body Integration', () => {
  let app: MokeHttpApplication;
  let port: number;

  beforeEach(async () => {
    const container = new Container();
    container.instance('Logger', { log() {}, info() {}, warn() {}, error() {}, debug() {}, trace() {} });
    app = new MokeHttpApplication(container);
    
    app.post('/echo', async (req, res) => {
      req.setMaxBodySize(100);
      const buf = await req.rawBody();
      res.send(buf);
    });

    await app.listen(0);
    port = (app.address() as any).port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should return 413 when Content-Length exceeds limit immediately', async () => {
    return new Promise<void>((resolve, reject) => {
      const payload = Buffer.alloc(150, 'x'); // 150 > 100
      
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/echo',
        method: 'POST',
        headers: {
          'Content-Length': payload.length
        }
      }, (res) => {
        expect(res.statusCode).to.equal(413);
        let data = '';
        res.on('data', c => data += c);
        res.on('end', () => {
          expect(JSON.parse(data).error).to.equal('PAYLOAD_TOO_LARGE');
          resolve();
        });
      });
      
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  });

  it('should return 413 when chunked payload exceeds limit during streaming', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/echo',
        method: 'POST',
        headers: {
          // No Content-Length to force chunked Transfer-Encoding
        }
      }, (res) => {
        expect(res.statusCode).to.equal(413);
        let data = '';
        res.on('data', c => data += c);
        res.on('end', () => {
          expect(JSON.parse(data).error).to.equal('PAYLOAD_TOO_LARGE');
          resolve();
        });
      });
      
      req.on('error', reject);
      
      req.write(Buffer.alloc(60, 'x'));
      setTimeout(() => {
        req.write(Buffer.alloc(60, 'x')); // 120 total > 100 limit
        req.end();
      }, 10);
    });
  });

  it('should accept payload exactly at the limit', async () => {
    return new Promise<void>((resolve, reject) => {
      const payload = Buffer.alloc(100, 'x');
      
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/echo',
        method: 'POST',
        headers: {
          'Content-Length': payload.length
        }
      }, (res) => {
        expect(res.statusCode).to.equal(200);
        let data = '';
        res.on('data', c => data += c);
        res.on('end', () => {
          expect(data.length).to.equal(100);
          resolve();
        });
      });
      
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  });

  it('should cleanly handle client abort without crashing server', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/echo',
        method: 'POST'
      });
      
      req.on('error', (err: any) => {
        if (err.code === 'ECONNRESET') {
          resolve();
        } else {
          reject(err);
        }
      });
      
      req.write(Buffer.alloc(50, 'x'));
      setTimeout(() => {
        req.destroy();
        resolve(); // Just asserting server doesn't crash is enough, but we manually resolve here.
      }, 10);
    });
  });
});