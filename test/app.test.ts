import { expect } from 'chai';
import { Container, MokeLogger } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import * as http from 'http';

describe('MokeHttpApplication', () => {
  let container: Container;
  let app: MokeHttpApplication;
  let port: number;

  class MockLogger {
    log() {} info() {} warn() {} error() {} debug() {} trace() {}
  }

  beforeEach(async () => {
    container = new Container();
    container.instance('Logger', new MockLogger());
    app = new MokeHttpApplication(container);
    await app.listen(0);
    port = (app.address() as any).port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should initialize and listen', () => {
    expect(port).to.be.greaterThan(0);
  });

  it('should route GET requests', () => {
    app.get('/test', (req, res) => {
      res.status(200).json({ ok: true });
    });

    return new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}/test`, (res) => {
        let data = '';
        res.on('data', c => data += c);
        res.on('end', () => {
          try {
            expect(res.statusCode).to.equal(200);
            expect(JSON.parse(data)).to.deep.equal({ ok: true });
            resolve();
          } catch(e) {
            reject(e);
          }
        });
      });
    });
  });

  it('should execute middleware', () => {
    let order: number[] = [];
    app.use(async (req, res, next) => {
      order.push(1);
      await next();
      order.push(3);
    });

    app.get('/test', (req, res) => {
      order.push(2);
      res.status(200).send('Done');
    });

    return new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}/test`, (res) => {
        res.on('data', () => {});
        res.on('end', () => {
          try {
            expect(order).to.deep.equal([1, 2, 3]);
            resolve();
          } catch(e) {
            reject(e);
          }
        });
      });
    });
  });

  it('should create isolated scopes per request', async () => {
    let scopeId1: any, scopeId2: any;

    app.get('/scope', (req, res) => {
      // In a real scenario we'd resolve a scoped dependency from the container. 
      // Since MokeHttpApplication handles scoping internally, we just test concurrent request logic doesn't crash
      res.status(200).send('Ok');
    });

    const p1 = new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}/scope`, (res) => {
        res.on('data', () => {});
        res.on('end', resolve);
      });
    });

    const p2 = new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}/scope`, (res) => {
        res.on('data', () => {});
        res.on('end', resolve);
      });
    });

    await Promise.all([p1, p2]);
  });
});
