import { expect } from 'chai';
import { Container, MokeLogger } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import { Controller, Get } from '../src/decorators/controller.js';
import { createTestAgent } from '../src/testing/index.js';
import * as net from 'net';

describe('Graceful Shutdown', () => {
  let container: Container;
  let app: MokeHttpApplication;

  @Controller('/shutdown')
  class SlowController {
    @Get('/slow')
    async slow() {
      await new Promise(r => setTimeout(r, 100)); // 100ms slow response
      return { ok: true };
    }
  }

  class MockLogger {
    log() {} info() {} warn() {} error() {} debug() {} trace() {}
  }

  beforeEach(async () => {
    container = new Container();
    container.instance('Logger', new MockLogger());
    container.transient(SlowController);
    app = new MokeHttpApplication(container);
    app.setOptions({ gracePeriodMs: 200 }); // Provide enough grace period
    await app.listen(0);
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should wait for active requests to finish during grace period', async () => {
    const agent = createTestAgent(app);
    
    // Start slow request
    const p = agent.get('/shutdown/slow');

    // Wait a tiny bit to ensure request started and connected
    await new Promise(r => setTimeout(r, 20));

    // Start shutdown
    const closePromise = app.close();

    // Verify request still completes
    const res = await p;
    expect(res.status).to.equal(200);
    const body = await res.json();
    expect(body.ok).to.be.true;

    await closePromise;
  });

  it('should forcefully terminate after grace period expires', async () => {
    app.setOptions({ gracePeriodMs: 30 }); // Super short grace period

    const agent = createTestAgent(app);
    const p = agent.get('/shutdown/slow').catch(err => err);

    await new Promise(r => setTimeout(r, 10));

    await app.close();

    const err = await p;
    // node-fetch usually throws TypeError or specific FetchError on sudden socket hangup
    expect(err).to.be.instanceOf(Error);
  });

  it('should close idle keep-alive connections immediately on close', async () => {
    const port = (app.address() as any).port;
    
    // Connect manually via net.Socket to simulate keep-alive
    const socket = new net.Socket();
    await new Promise<void>(res => socket.connect(port, '127.0.0.1', res));

    // Request to keep it alive
    socket.write('GET / HTTP/1.1\r\nHost: localhost\r\nConnection: keep-alive\r\n\r\n');

    let closed = false;
    socket.on('close', () => closed = true);

    await new Promise(r => setTimeout(r, 20)); // wait for response headers
    
    // Node.js doesn't immediately close sockets from our active request pool.
    // It's removed from active requests on `finish`. Wait slightly.
    await new Promise(r => setTimeout(r, 50)); 
    
    // Now it should be idle
    await app.close();

    // The manual keep-alive socket might take a tick to receive the destroy signal
    await new Promise(r => setTimeout(r, 50)); 

    if (!closed) socket.destroy();
    expect(closed).to.be.true;
  });
});
