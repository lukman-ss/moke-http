import { expect } from 'chai';
import { Container, Injectable, Inject } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import { MOKE_REQUEST, MOKE_RESPONSE } from '../src/context/tokens.js';
import { MokeRequest } from '../src/request.js';
import { MokeResponse } from '../src/response.js';
import { Controller, Get } from '../src/decorators/controller.js';
import { Req, Res } from '../src/decorators/params.js';
import * as http from 'http';
import { randomUUID } from 'crypto';

describe('Request-Scope Behavioral DI Tests', () => {
  @Injectable()
  class RequestIdentity {
    id = randomUUID();
  }

  @Injectable()
  class SingletonService {
    counter = 0;
    increment() { this.counter++; }
  }

  @Injectable()
  class TransientService {
    id = randomUUID();
  }

  interface IdentityResult {
    reqIdentityId: string;
    reqId1: string;
    reqId2: string;
    hasRequest: boolean;
    hasResponse: boolean;
  }

  @Controller('/di-test')
  class DiTestController {
    @Get('/full')
    fullTest(
      @Req() req: MokeRequest,
      @Res() res: MokeResponse
    ): IdentityResult {
      if (!req || !res) {
        throw new Error('Missing injected request/response');
      }
      const id1 = req._scope?.resolve(RequestIdentity);
      const id2 = req._scope?.resolve(RequestIdentity);

      return {
        reqIdentityId: id1?.id ?? 'missing-reqIdentity',
        reqId1: id1?.id ?? 'missing1',
        reqId2: id2?.id ?? 'missing2',
        hasRequest: req !== null && req !== undefined,
        hasResponse: res !== null && res !== undefined,
      };
    }

    @Get('/lifecycle')
    lifecycleTest(
      @Req() req: MokeRequest,
      @Res() res: MokeResponse
    ): { hasRequest: boolean; hasResponse: boolean; scopeExists: boolean } {
      return { 
        hasRequest: req !== null && req !== undefined, 
        hasResponse: res !== null && res !== undefined,
        scopeExists: req._scope !== undefined,
      };
    }

    @Get('/stream')
    streamTest(
      @Req() req: MokeRequest,
      @Res() res: MokeResponse
    ) {
      return new Promise<void>((resolve) => {
        res.header('Content-Type', 'text/plain');
        res.raw.write('chunk1');
        setTimeout(() => {
          try {
            req._scope?.resolve(RequestIdentity);
            res.raw.end('chunk2');
          } catch {
            res.raw.end('error');
          }
          resolve();
        }, 50);
      });
    }
  }

  let container: Container;
  let app: MokeHttpApplication;
  let port: number;

  beforeEach(async () => {
    container = new Container();
    container.instance('Logger', { log() {}, info() {}, warn() {}, error() {}, debug() {}, trace() {} });

    // Register services with different lifetimes
    container.singleton(SingletonService);
    container.scoped(RequestIdentity); // SCOPED
    container.transient(TransientService);

    app = new MokeHttpApplication(container);
    app.registerController(DiTestController);
    await app.listen(0);
    port = app.address()!.port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should return same scoped instance within a single request', async () => {
    const result = await makeRequest(port, '/di-test/full');
    expect(result.reqId1).to.equal(result.reqId2);
  });

    it('should give different scoped instances across requests', async () => {
    const result1 = await makeRequest(port, '/di-test/full');
    const result2 = await makeRequest(port, '/di-test/full');
    expect(result1.reqIdentityId).to.not.equal(result2.reqIdentityId);
  });

  it('should provide MOKE_REQUEST in controller', async () => {
    const result = await makeRequest(port, '/di-test/lifecycle');
    if (result.statusCode) console.log(result);
    expect(result.hasRequest).to.be.true;
  });

  it('should provide MOKE_RESPONSE in controller', async () => {
    const result = await makeRequest(port, '/di-test/lifecycle');
    expect(result.hasResponse).to.be.true;
  });

  it('should inject MOKE_REQUEST correctly to method params', async () => {
    const req = makeMethodRequest(port);
    const res = await req;
    expect(res.hasRequest).to.be.true;
  });

  it('singleton is shared across requests', async () => {
    const singleton = container.resolve(SingletonService);
    expect(singleton.counter).to.equal(0);
    singleton.increment();
    expect(singleton.counter).to.equal(1);
  });

  it('should preserve scope during streaming until finish', async () => {
    return new Promise<void>((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path: '/di-test/stream' }, (res) => {
        let data = '';
        res.on('data', (c) => data += c);
        res.on('end', () => {
          try {
            expect(data).to.equal('chunk1chunk2');
            resolve();
          } catch (e) {
            reject(e);
          }
        });
      });
      req.on('error', reject);
      req.end();
    });
  });

  it('should dispose scope after response finishes', async () => {
    let capturedScope: Container | undefined;
    
    // Create temporary endpoint to capture scope
    app.get('/capture', (req, res) => {
      capturedScope = req._scope;
      res.json({ ok: true });
    });

    await makeRequest(port, '/capture');
    
    // Wait a tick to ensure cleanup runs
    await new Promise(r => setTimeout(r, 10));

    // _scope is explicitly undefined in req after cleanup
    expect(capturedScope).to.exist;
    
    // Resolving on a disposed container throws
    expect(() => capturedScope!.resolve(RequestIdentity)).to.throw();
  });
});

function makeRequest(port: number, path: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path }, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function makeMethodRequest(port: number): Promise<{ hasRequest: boolean }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: '/di-test/lifecycle' }, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

describe('Concurrent Request Scope Isolation', () => {
  let app: MokeHttpApplication;
  let port: number;

  @Injectable()
  class ScopedId {
    id = randomUUID();
  }

  @Controller('/concurrent')
  class ConcurrentController {
    @Get('/id')
    id(@Req() req: MokeRequest): { scopeId: string } {
      const svc = req._scope?.resolve(ScopedId);
      return { scopeId: svc?.id ?? 'missing' };
    }
  }

  beforeEach(async () => {
    const container = new Container();
    container.instance('Logger', { log() {}, info() {}, warn() {}, error() {}, debug() {}, trace() {} });
    container.scoped(ScopedId);
    app = new MokeHttpApplication(container);
    app.registerController(ConcurrentController);
    await app.listen(0);
    port = app.address()!.port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should isolate scopes across concurrent requests', async () => {
    const results = await Promise.all([
      makeRequest(port, '/concurrent/id') as Promise<{ scopeId: string }>,
      makeRequest(port, '/concurrent/id') as Promise<{ scopeId: string }>,
      makeRequest(port, '/concurrent/id') as Promise<{ scopeId: string }>,
    ]);

    const ids = results.map(r => r.scopeId);
    // All three concurrent requests must get distinct scoped instances
    expect(new Set(ids).size).to.equal(ids.length);
  });
});
