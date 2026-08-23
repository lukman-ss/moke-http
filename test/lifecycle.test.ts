import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpServer } from '../src/server.js';
import * as net from 'net';

describe('MokeHttpServer Lifecycle Machine', () => {
  let container: Container;
  let server: MokeHttpServer;

  // Stub Logger since MokeLogger got deprecated/we use interface
  class MockLogger {
    log() {} info() {} warn() {} error() {} debug() {} trace() {}
  }

  beforeEach(() => {
    container = new Container();
    container.instance('Logger', new MockLogger());
    server = container.resolve(MokeHttpServer);
  });

  afterEach(async () => {
    await server.close().catch(() => {});
  });

  it('close immediately after listen without awaiting listen', async () => {
    const listenP = server.listen(0);
    const closeP = server.close();

    await listenP;
    await closeP;

    expect(server.address()).to.be.null;
  });

  it('two concurrent identical listen calls', async () => {
    const p1 = server.listen(0);
    const p2 = server.listen(0);

    expect(p1).to.equal(p2); // Should share promise
    await p1;
    expect(server.address()).to.not.be.null;
  });

  it('listen while closing throws', async () => {
    await server.listen(0);
    const closeP = server.close();
    
    try {
      await server.listen(0);
      expect.fail('Should have thrown');
    } catch (e: any) {
      expect(e.message).to.equal('Cannot listen while server is closing');
    }

    await closeP;
  });

  it('close while starting', async () => {
    const listenP = server.listen(0);
    const closeP = server.close();
    
    await listenP;
    await closeP;
    
    expect(server.address()).to.be.null;
  });

  it('multiple concurrent close calls share promise', async () => {
    await server.listen(0);
    const p1 = server.close();
    const p2 = server.close();
    
    expect(p1).to.equal(p2);
    await p1;
  });

  it('retry after failed listen (EADDRINUSE)', async () => {
    const dummy = net.createServer();
    await new Promise<void>(res => dummy.listen(0, '127.0.0.1', res));
    const port = (dummy.address() as net.AddressInfo).port;

    try {
      await server.listen(port, '127.0.0.1');
      expect.fail();
    } catch (e: any) {
      expect(e.code).to.equal('EADDRINUSE');
    }

    // Try again on valid port 0
    await server.listen(0);
    expect(server.address()).to.not.be.null;

    await new Promise(res => dummy.close(res));
  });

  it('listen after normal close', async () => {
    await server.listen(0);
    await server.close();
    
    await server.listen(0);
    expect(server.address()).to.not.be.null;
  });

  it('address during starting should be null', () => {
    server.listen(0); // sync fire
    expect(server.address()).to.be.null; 
  });
});
