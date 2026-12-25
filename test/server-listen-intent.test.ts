import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpServer } from '../src/server.js';

describe('MokeHttpServer listen intent tracking', () => {
  let container: Container;
  let server: MokeHttpServer;
  let logCalls: string[];

  beforeEach(() => {
    logCalls = [];
    const logger = {
      log: (msg: string) => logCalls.push(msg),
      info: () => {},
      warn: () => {},
      error: () => {},
      debug: () => {},
      trace: () => {},
    };
    container = new Container();
    container.instance('Logger', logger);
    server = container.resolve(MokeHttpServer);
  });

  afterEach(async () => {
    await server.close().catch(() => {});
  });

  it('should resolve with effective OS-assigned port for port 0', async () => {
    await server.listen(0, '127.0.0.1');
    const addr = server.address();
    expect(addr).to.not.be.null;
    expect(addr!.port).to.be.a('number');
    expect(addr!.port).to.be.greaterThan(0);
    // request intent was 0, effective is assigned
    expect(server.listenPort).to.equal(0);
    expect(server.boundPort).to.equal(addr!.port);
  });

  it('should store requested port and hostname', async () => {
    await server.listen(0, '127.0.0.1');
    expect(server.listenHostname).to.equal('127.0.0.1');
    expect(server.listenPort).to.equal(0);
  });

  it('should log the actual port not 0', async () => {
    await server.listen(0, '127.0.0.1');
    const logged = logCalls.join('\n');
    expect(logged).to.include(server.boundPort!.toString());
    expect(logged).to.not.include('on port 0');
  });

  it('repeated identical listen should be idempotent', async () => {
    await server.listen(0, '127.0.0.1');
    const port1 = server.boundPort;
    const p = server.listen(0, '127.0.0.1');
    expect(p).to.equal(server['listenPromise']);
    await p;
    expect(server.boundPort).to.equal(port1);
  });

  it('conflicting listen on a different port after listening must throw', async () => {
    await server.listen(0, '127.0.0.1');
    // Force a different requested port
    let threw = false;
    try {
      await server.listen(4123, '127.0.0.1');
    } catch {
      threw = true;
    }
    expect(threw).to.be.true;
  });

  it('concurrent different hostname must throw', async () => {
    server.listen(0, '127.0.0.1');
    let threw = false;
    try {
      await server.listen(0, '0.0.0.0');
    } catch {
      threw = true;
    }
    expect(threw).to.be.true;
  });

  it('concurrent different port must throw', async () => {
    server.listen(0, '127.0.0.1');
    let threw = false;
    try {
      await server.listen(5000, '127.0.0.1');
    } catch {
      threw = true;
    }
    expect(threw).to.be.true;
  });

  it('listen 3000 then 4000 must throw', async () => {
    await server.listen(3000, '127.0.0.1');
    let threw = false;
    try {
      await server.listen(4000, '127.0.0.1');
    } catch {
      threw = true;
    }
    expect(threw).to.be.true;
    expect(server.listenPort).to.equal(3000);
  });

  it('different hostnames on same port after listening must throw', async () => {
    await server.listen(0, '127.0.0.1');
    let threw = false;
    try {
      await server.listen(server.boundPort!, '0.0.0.0');
    } catch {
      threw = true;
    }
    expect(threw).to.be.true;
  });
});
