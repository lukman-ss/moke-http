import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import { Controller, Get } from '../src/decorators/controller.js';
import * as http from 'http';

describe('Controller Automatic Response Serialization', () => {
  let app: MokeHttpApplication;
  let port: number;

  beforeEach(async () => {
    const container = new Container();
    container.instance('Logger', { log() {}, info() {}, warn() {}, error() {}, debug() {}, trace() {} });
    app = new MokeHttpApplication(container);
    app.registerController(UserController);
    await app.listen(0);
    port = (app.address() as any).port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  @Controller('/serialization')
  class UserController {
    @Get('/string')
    getString() {
      return 'hello world';
    }

    @Get('/number')
    getNumber() {
      return 42;
    }

    @Get('/boolean')
    getBoolean() {
      return true;
    }

    @Get('/null')
    getNull() {
      return null;
    }

    @Get('/undefined')
    getUndefined() {
      return undefined;
    }

    @Get('/object')
    getObject() {
      return { name: 'John', age: 30 };
    }

    @Get('/array')
    getArray() {
      return [1, 2, 3];
    }

    @Get('/buffer')
    getBuffer() {
      return Buffer.from('binary-data');
    }

    @Get('/uint8array')
    getUint8Array() {
      return new Uint8Array([1, 2, 3]);
    }
  }

  function makeRequest(path: string): Promise<{ status: number; headers: any; body: string }> {
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path, method: 'GET' }, (res) => {
        let data = '';
        res.on('data', (c) => data += c);
        res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: data }));
      });
      req.on('error', reject);
      req.end();
    });
  }

  it('should serialize string as text', async () => {
    const res = await makeRequest('/serialization/string');
    expect(res.status).to.equal(200);
    expect(res.headers['content-type']).to.include('text/plain');
    expect(res.body).to.equal('hello world');
  });

  it('should serialize number as text', async () => {
    const res = await makeRequest('/serialization/number');
    expect(res.status).to.equal(200);
    expect(res.headers['content-type']).to.include('text/plain');
    expect(res.body).to.equal('42');
  });

  it('should serialize boolean as text', async () => {
    const res = await makeRequest('/serialization/boolean');
    expect(res.status).to.equal(200);
    expect(res.headers['content-type']).to.include('text/plain');
    expect(res.body).to.equal('true');
  });

  it('should return 204 for null', async () => {
    const res = await makeRequest('/serialization/null');
    expect(res.status).to.equal(204);
    expect(res.body).to.equal('');
  });

  it('should return 204 for undefined', async () => {
    const res = await makeRequest('/serialization/undefined');
    expect(res.status).to.equal(204);
    expect(res.body).to.equal('');
  });

  it('should serialize object as JSON', async () => {
    const res = await makeRequest('/serialization/object');
    expect(res.status).to.equal(200);
    expect(res.headers['content-type']).to.include('application/json');
    expect(res.body).to.equal('{"name":"John","age":30}');
  });

  it('should serialize array as JSON', async () => {
    const res = await makeRequest('/serialization/array');
    expect(res.status).to.equal(200);
    expect(res.headers['content-type']).to.include('application/json');
    expect(res.body).to.equal('[1,2,3]');
  });

  it('should send Buffer as binary', async () => {
    const res = await makeRequest('/serialization/buffer');
    expect(res.status).to.equal(200);
    expect(res.headers['content-type']).to.include('application/octet-stream');
    expect(res.body).to.equal('binary-data');
  });

  it('should NOT JSON-serialize Buffer', async () => {
    const res = await makeRequest('/serialization/buffer');
    expect(res.headers['content-type']).to.not.include('application/json');
  });

  it('should send Uint8Array as binary', async () => {
    const res = await makeRequest('/serialization/uint8array');
    expect(res.status).to.equal(200);
    expect(res.headers['content-type']).to.include('application/octet-stream');
  });
});