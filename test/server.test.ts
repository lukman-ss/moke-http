import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpServer } from '../src/server.js';
import * as http from 'http';
import type { AddressInfo } from 'net';
import { getTcpPort, isErrnoException } from './helpers.js';

function getMockLogger() {
  return {
    log() {},
    info() {},
    warn() {},
    error() {},
    debug() {},
    trace() {}
  };
}

describe('MokeHttpServer Lifecycle', () => {
  let container: Container;
  let server: MokeHttpServer;

  beforeEach(() => {
    container = new Container();
    container.instance('Logger', getMockLogger());
    server = container.resolve(MokeHttpServer);
  });

  afterEach(async () => {
    await server.close().catch(() => {});
  });

  it('should address be null before listen', () => {
    expect(server.address()).to.be.null;
  });

  it('should successfully listen and expose address', async () => {
    await server.listen(0);
    const addr = server.address();
    expect(addr).to.not.be.null;
    const port = getTcpPort(addr);
    expect(port).to.be.greaterThan(0);
  });

  it('should reject listen on invalid port', async () => {
    try {
      await server.listen(-1);
      expect.fail('Should have thrown');
    } catch (err) {
      expect(isErrnoException(err)).to.be.true;
      expect((err as NodeJS.ErrnoException).code).to.equal('ERR_SOCKET_BAD_PORT');
    }
  });

  it('should reject listen on occupied port', async () => {
    const net = await import('net');
    const dummyServer = net.createServer();
    await new Promise<void>(res => dummyServer.listen(0, '127.0.0.1', res));
    const addr = dummyServer.address();
    const port = getTcpPort(addr);
    if (port === null) throw new Error('Could not get port from dummy server');

    try {
      await server.listen(port, '127.0.0.1');
      expect.fail('Should have thrown');
    } catch (err) {
      if (err instanceof Error && err.name === 'AssertionError') throw err;
      expect(isErrnoException(err)).to.be.true;
      expect((err as NodeJS.ErrnoException).code).to.equal('EADDRINUSE');
    } finally {
      await new Promise(res => dummyServer.close(res));
    }
  });

  it('should handle repeated listen safely', async () => {
    await server.listen(0);
    await server.listen(0); // Should resolve immediately without error
  });

  it('should handle close before listen safely', async () => {
    await server.close();
  });

  it('should handle double close safely', async () => {
    await server.listen(0);
    await server.close();
    await server.close(); // Should resolve immediately
  });
});

describe('MokeHttpServer Request Handling', () => {
  let container: Container;
  let server: MokeHttpServer;
  let port: number;

  beforeEach(async () => {
    container = new Container();
    container.instance('Logger', getMockLogger());
    server = container.resolve(MokeHttpServer);
    await server.listen(0);
    const addr = server.address();
    const p = getTcpPort(addr);
    if (p === null) throw new Error('Could not get port');
    port = p;
  });

  afterEach(async () => {
    await server.close().catch(() => {});
  });

  it('should return 404 by default', () => {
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

  it('should return 500 when handler throws synchronously before headers', () => {
    server.setHandler(() => {
      throw new Error('Sync error');
    });

    return new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}`, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            expect(res.statusCode).to.equal(500);
            expect(res.headers['content-type']).to.equal('text/plain; charset=utf-8');
            expect(data).to.equal('Internal Server Error');
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      });
    });
  });

  it('should return 500 when handler rejects asynchronously before headers', () => {
    server.setHandler(async () => {
      throw new Error('Async error');
    });

    return new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}`, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            expect(res.statusCode).to.equal(500);
            expect(data).to.equal('Internal Server Error');
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      });
    });
  });

  it('should destroy connection when handler throws after headers sent', () => {
    server.setHandler((req, res) => {
      res.status(200);
      res.raw.write('Partial data');
      throw new Error('Late error');
    });

    return new Promise<void>((resolve, reject) => {
      const req = http.get(`http://localhost:${port}`, (res) => {
        res.on('data', () => {});
        res.on('error', (err) => {
          // Depending on Node version, might get ECONNRESET or aborted
          try {
            expect(isErrnoException(err)).to.be.true;
            expect((err as NodeJS.ErrnoException).code).to.be.oneOf(['ECONNRESET', 'ABORT_ERR']);
            resolve();
          } catch(e) {
            reject(e);
          }
        });
        res.on('aborted', () => {
          resolve();
        });
        res.on('end', () => {
           reject(new Error('Connection should have been destroyed, not cleanly ended'));
        });
      });
      req.on('error', (err) => {
          if (isErrnoException(err) && (err as NodeJS.ErrnoException).code === 'ECONNRESET') resolve();
      });
    });
  });

  it('should handle errors thrown after response already ended', () => {
    server.setHandler((req, res) => {
      res.send('Done');
      throw new Error('After end error');
    });

    return new Promise<void>((resolve, reject) => {
      http.get(`http://localhost:${port}`, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            expect(res.statusCode).to.equal(200);
            expect(data).to.equal('Done');
            // Give time for the throw to be caught (it's handled in a promise chain)
            setTimeout(resolve, 50);
          } catch (err) {
            reject(err);
          }
        });
      });
    });
  });
});
