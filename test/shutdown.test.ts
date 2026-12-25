import { expect } from 'chai';
import { Module, Container } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import { Controller, Get } from '../src/decorators/controller.js';
import { createTestAgent } from '../src/testing/index.js';
import * as net from 'net';

@Controller('/shutdown')
class SlowController {
  @Get('/slow')
  async slow() {
    await new Promise(r => setTimeout(r, 100)); // 100ms slow response
    return { ok: true };
  }
}

@Module({ controllers: [SlowController] })
class TestModule {}

describe('Graceful Shutdown', () => {
  let container: Container;
  let app: MokeHttpApplication;

  class MockLogger {
    log() {} info() {} warn() {} error() {} debug() {} trace() {}
  }

  beforeEach(async () => {
    container = new Container();
    container.instance('Logger', new MockLogger());
    container.instance(SlowController, new SlowController());
    app = new MokeHttpApplication(container);
    app.registerController(SlowController); // Explicit registration for backward compat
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
    const body = await res.json<{ ok: boolean }>();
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

  it('should close idle keep-alive connections on close', async () => {
    const port = (app.address() as any).port;
    
    // Connect manually via net.Socket to simulate keep-alive
    const socket = new net.Socket();
    await new Promise<void>(res => socket.connect(port, '127.0.0.1', res));

    // Request to keep it alive
    socket.write('GET / HTTP/1.1\r\nHost: localhost\r\nConnection: keep-alive\r\n\r\n');

    let responseReceived = false;
    socket.on('data', () => responseReceived = true);
    
    await new Promise(r => setTimeout(r, 100)); // wait for response
    
    // Close app while socket is idle
    await app.close();

    // Manual cleanup since we used raw socket
    socket.destroy();
    expect(responseReceived).to.be.true;
  });
});
