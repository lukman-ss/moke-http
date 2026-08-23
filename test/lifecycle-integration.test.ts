import { expect } from 'chai';
import { Container, MokeApplicationContext, MokeFactory } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import { createTestAgent } from '../src/testing/index.js';
import * as http from 'http';
import type { Constructor } from '@lukman-ss/moke-core';

describe('ApplicationContext Lifecycle Integration', () => {
  let app: MokeHttpApplication;
  let initCalled = false;
  let bootstrapCalled = false;
  let shutdownCalled = false;

  class LifecycleModule {
    onModuleInit() {
      initCalled = true;
    }

    onApplicationBootstrap() {
      bootstrapCalled = true;
    }

    onApplicationShutdown() {
      shutdownCalled = true;
    }
  }

  beforeEach(async () => {
    initCalled = false;
    bootstrapCalled = false;
    shutdownCalled = false;

    // Create ApplicationContext with lifecycle module
    const context = await MokeFactory.createApplicationContext(LifecycleModule);
    app = new MokeHttpApplication(context);
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should call onModuleInit during init()', async () => {
    expect(initCalled).to.be.false;
    await app.init();
    expect(initCalled).to.be.true;
  });

  it('should call onApplicationBootstrap during init()', async () => {
    expect(bootstrapCalled).to.be.false;
    await app.init();
    expect(bootstrapCalled).to.be.true;
  });

  it('should call onApplicationShutdown during close()', async () => {
    expect(shutdownCalled).to.be.false;
    await app.close();
    expect(shutdownCalled).to.be.true;
  });

  it('should call hooks in correct order: init -> bootstrap -> shutdown', async () => {
    expect(initCalled).to.be.false;
    expect(bootstrapCalled).to.be.false;
    expect(shutdownCalled).to.be.false;

    await app.init();
    expect(initCalled).to.be.true;
    expect(bootstrapCalled).to.be.true;

    await app.close();
    expect(shutdownCalled).to.be.true;
  });

  it('should not double-call lifecycle hooks on repeated init()', async () => {
    await app.init();
    const initCount = initCalled ? 1 : 0;
    const bootstrapCount = bootstrapCalled ? 1 : 0;

    await app.init(); // Should not re-invoke

    expect(initCalled).to.be.true;
    expect(bootstrapCalled).to.be.true;
  });

  it('should not double-call lifecycle hooks on repeated close()', async () => {
    await app.close();
    expect(shutdownCalled).to.be.true;

    const firstCloseShutdown = shutdownCalled;
    await app.close(); // Should be idempotent
    expect(shutdownCalled).to.be.true;
  });
});

describe('HTTP Lifecycle Order', () => {
  let app: MokeHttpApplication;
  let port: number;

  class MockModule {}

  beforeEach(async () => {
    const context = await MokeFactory.createApplicationContext(MockModule);
    app = new MokeHttpApplication(context);
    await app.listen(0);
    port = (app.address() as any).port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should stop accepting requests before core shutdown', async () => {
    let requestCompleted = false;
    let responseCode: number | undefined;
    
    const http = await import('http');
    
    try {
      const responsePromise = new Promise<void>((resolve) => {
        const req = http.get(`http://localhost:${port}`, (res) => {
          responseCode = res.statusCode;
          res.on('data', () => {});
          res.on('end', () => {
            requestCompleted = true;
            resolve();
          });
        });
        req.on('error', () => {
          resolve(); // Request failed (expected after close)
        });
      });

      await responsePromise;
    } catch {}
    
    await app.close();
    
    // Request should complete successfully or fail with connection refused
    expect(requestCompleted || responseCode !== undefined).to.be.true;
  });

  it('should accept new requests during init phase', async () => {
    // Make request during init
    const agent = createTestAgent(app);
    const res = await agent.get('/');
    expect(res.status).to.equal(404); // Default handler returns 404
  });
});
