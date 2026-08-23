import { expect } from 'chai';
import { Container, MokeLogger } from '@lukman-ss/moke-core';
import { MokeHttpServer } from '../src/server.js';
import * as http from 'http';

describe('MokeHttpServer', () => {
  let container: Container;
  let server: MokeHttpServer;

  beforeEach(() => {
    container = new Container();
    container.instance(MokeLogger, new MokeLogger());
    server = container.resolve(MokeHttpServer);
  });

  afterEach(async () => {
    await server.close().catch(() => {});
  });

  it('should be resolvable via DI', () => {
    expect(server).to.be.instanceOf(MokeHttpServer);
  });

  it('should return 404 by default', async () => {
    await server.listen(0); // Listen on random port
    const port = (server['server'].address() as any).port;

    return new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}`, (res) => {
        try {
          expect(res.statusCode).to.equal(404);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });
  });

  it('should handle custom requests', async () => {
    server.setHandler((req, res) => {
      res.statusCode = 200;
      res.end('Hello Moke');
    });

    await server.listen(0);
    const port = (server['server'].address() as any).port;

    return new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}`, (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          try {
            expect(res.statusCode).to.equal(200);
            expect(data).to.equal('Hello Moke');
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      });
    });
  });
});
