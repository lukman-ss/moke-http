import { expect } from 'chai';
import { Container, MokeLogger } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import { createTestAgent } from '../src/testing/index.js';

describe('TestAgent', () => {
  let container: Container;
  let app: MokeHttpApplication;

  class MockLogger {
    log() {} info() {} warn() {} error() {} debug() {} trace() {}
  }

  beforeEach(async () => {
    container = new Container();
    container.instance('Logger', new MockLogger());
    app = new MokeHttpApplication(container);
    await app.listen(0);
  });

  afterEach(async () => {
    await app.close().catch(() => {});
  });

  it('should throw if app not listening', () => {
    const c = new Container();
    c.instance('Logger', new MockLogger());
    const unstartedApp = new MokeHttpApplication(c);
    expect(() => createTestAgent(unstartedApp)).to.throw(/listening/);
  });

  it('should support basic GET text', async () => {
    app.get('/text', (req, res) => res.send('ok'));
    const agent = createTestAgent(app);
    const res = await agent.get('/text');
    expect(res.status).to.equal(200);
    expect(await res.text()).to.equal('ok');
  });

  it('should support POST JSON', async () => {
    app.post('/echo', async (req, res) => {
      res.json(await req.json());
    });
    const agent = createTestAgent(app);
    const res = await agent.post('/echo', { foo: 'bar' });
    expect(res.status).to.equal(200);
    expect(await res.json()).to.deep.equal({ foo: 'bar' });
  });

  it('should support custom headers', async () => {
    app.get('/headers', (req, res) => {
      res.send(req.header('x-test') as string);
    });
    const agent = createTestAgent(app);
    const res = await agent.get('/headers', { 'X-Test': 'works' });
    expect(await res.text()).to.equal('works');
  });

  it('should support other methods', async () => {
    app.put('/put', (req, res) => res.status(201).send('put'));
    app.patch('/patch', (req, res) => res.status(204).end());
    app.delete('/delete', (req, res) => res.status(200).send('del'));

    const agent = createTestAgent(app);
    
    expect((await agent.put('/put')).status).to.equal(201);
    expect((await agent.patch('/patch')).status).to.equal(204);
    expect((await agent.delete('/delete')).status).to.equal(200);
  });
});
