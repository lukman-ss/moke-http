import { expect } from 'chai';
import { Module, Container } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import { Controller, Get, Post } from '../src/decorators/controller.js';
import { Req, Res, Param, Query, Body, Header } from '../src/decorators/params.js';
import { MokeRequest } from '../src/request.js';
import { MokeResponse } from '../src/response.js';
import * as http from 'http';

@Controller('/users')
class UserController {
  @Get('/')
  list() {
    return [{ id: 1, name: 'John' }];
  }

  @Get('/:id')
  getOne(@Param('id') id: string) {
    return { id };
  }

  @Post('/')
  create(@Body() body: any) {
    return body;
  }

  @Get('/auth/me')
  me(@Header('authorization') auth: string) {
    return { token: auth };
  }

  @Get('/search/q')
  search(@Query('q') query: string) {
    return { search: query };
  }

  @Get('/manual/res')
  manualRes(@Res() res: MokeResponse) {
    res.status(202).send('Manual');
  }
}

@Module({ controllers: [UserController] })
class TestModule {}

describe('Controller Routing', () => {
  let container: Container;
  let app: MokeHttpApplication;
  let port: number;

  class MockLogger {
    log() {} info() {} warn() {} error() {} debug() {} trace() {}
  }

  beforeEach(async () => {
    container = new Container();
    container.instance('Logger', new MockLogger());
    container.transient(UserController);
    app = new MokeHttpApplication(container);
    app.registerController(UserController); // Explicit registration for backward compat
    await app.listen(0);
    port = (app.address() as any).port;
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  async function request(path: string, method = 'GET', body?: any, headers: any = {}) {
    return new Promise<any>((resolve, reject) => {
      const opts: http.RequestOptions = {
        hostname: 'localhost',
        port,
        path,
        method,
        headers
      };
      
      const req = http.request(opts, (res) => {
        let data = '';
        res.on('data', c => data += c);
        res.on('end', () => {
          resolve({ status: res.statusCode, data, headers: res.headers });
        });
      });
      req.on('error', reject);
      
      if (body) {
        req.write(typeof body === 'string' ? body : JSON.stringify(body));
      }
      req.end();
    });
  }

  it('should route basic Get returning json', async () => {
    const res = await request('/users');
    expect(res.status).to.equal(200);
    expect(JSON.parse(res.data)).to.deep.equal([{ id: 1, name: 'John' }]);
  });

  it('should inject @Param', async () => {
    const res = await request('/users/456');
    expect(res.status).to.equal(200);
    expect(JSON.parse(res.data)).to.deep.equal({ id: '456' });
  });

  it('should inject @Body', async () => {
    const res = await request('/users', 'POST', { name: 'Alice' }, { 'Content-Type': 'application/json' });
    expect(res.status).to.equal(200);
    expect(JSON.parse(res.data)).to.deep.equal({ name: 'Alice' });
  });

  it('should inject @Header', async () => {
    const res = await request('/users/auth/me', 'GET', null, { authorization: 'Bearer xyz' });
    expect(res.status).to.equal(200);
    expect(JSON.parse(res.data)).to.deep.equal({ token: 'Bearer xyz' });
  });

  it('should inject @Query', async () => {
    const res = await request('/users/search/q?q=testquery');
    expect(res.status).to.equal(200);
    expect(JSON.parse(res.data)).to.deep.equal({ search: 'testquery' });
  });

  it('should inject @Res and allow manual sending', async () => {
    const res = await request('/users/manual/res');
    expect(res.status).to.equal(202);
    expect(res.data).to.equal('Manual');
  });
});
