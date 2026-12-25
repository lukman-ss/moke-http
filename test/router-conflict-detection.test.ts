import { expect } from 'chai';
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '../src/app/application.js';
import { InvalidRouteError, DuplicateRouteError } from '../src/errors/router-errors.js';

describe('Router Route Conflict Detection', () => {
  function createApp() {
    const container = new Container();
    container.instance('Logger', { log() {}, info() {}, warn() {}, error() {}, debug() {}, trace() {} });
    return new MokeHttpApplication(container);
  }

  it('should reject parameterized routes with same path pattern', () => {
    const app = createApp();
    app.get('/users/:id', (req, res) => res.send('ok'));
    expect(() => app.get('/users/:name', (req, res) => res.send('ok'))).to.throw(DuplicateRouteError);
  });

  it('should reject wildcard and parameterized routes at same segment', () => {
    const app = createApp();
    app.get('/files/:path', (req, res) => res.send('ok'));
    expect(() => app.get('/files/*', (req, res) => res.send('ok'))).to.throw(DuplicateRouteError);
  });

  it('should reject wildcard and parameterized routes at same segment (reversed order)', () => {
    const app = createApp();
    app.get('/files/*', (req, res) => res.send('ok'));
    expect(() => app.get('/files/:path', (req, res) => res.send('ok'))).to.throw(DuplicateRouteError);
  });

  it('should reject ambiguous multi-segment parameterized routes', () => {
    const app = createApp();
    app.get('/:a/:b', (req, res) => res.send('ok'));
    expect(() => app.get('/:x/:y', (req, res) => res.send('ok'))).to.throw(DuplicateRouteError);
  });

  it('should reject wildcard in middle of path', () => {
    const app = createApp();
    expect(() => app.get('/files/*/thumbs', (req, res) => res.send('ok'))).to.throw(InvalidRouteError);
  });

  it('should reject multiple wildcards', () => {
    const app = createApp();
    expect(() => app.get('/*/*', (req, res) => res.send('ok'))).to.throw(InvalidRouteError);
  });

  it('should accept wildcard at end of path', () => {
    const app = createApp();
    expect(() => app.get('/files/*', (req, res) => res.send('ok'))).to.not.throw();
  });

  it('should accept multiple routes with different methods', () => {
    const app = createApp();
    expect(() => app.get('/users/:id', (req, res) => res.send('get'))).to.not.throw();
    expect(() => app.post('/users/:id', (req, res) => res.send('post'))).to.not.throw();
    expect(() => app.put('/users/:id', (req, res) => res.send('put'))).to.not.throw();
    expect(() => app.delete('/users/:id', (req, res) => res.send('delete'))).to.not.throw();
  });

  it('should accept routes with different structural signatures', () => {
    const app = createApp();
    expect(() => app.get('/users', (req, res) => res.send('list'))).to.not.throw();
    expect(() => app.get('/users/:id', (req, res) => res.send('detail'))).to.not.throw();
    expect(() => app.get('/users/:id/posts', (req, res) => res.send('posts'))).to.not.throw();
  });

  it('should reject exact duplicate routes', () => {
    const app = createApp();
    app.get('/static', (req, res) => res.send('ok'));
    expect(() => app.get('/static', (req, res) => res.send('ok'))).to.throw(DuplicateRouteError);
  });

  it('should detect conflict with trailing slashes normalized', () => {
    const app = createApp();
    app.get('/users/:id/', (req, res) => res.send('ok'));
    expect(() => app.get('/users/:name', (req, res) => res.send('ok'))).to.throw(DuplicateRouteError);
  });

  it('should allow static routes alongside parameterized routes', () => {
    const app = createApp();
    expect(() => app.get('/about', (req, res) => res.send('about'))).to.not.throw();
    expect(() => app.get('/about/:section', (req, res) => res.send('detail'))).to.not.throw();
  });

  it('should reject wildcard at different positions (nested wildcards)', () => {
    const app = createApp();
    app.get('/api/*', (req, res) => res.send('ok'));
    expect(() => app.get('/api/v1/*', (req, res) => res.send('ok'))).to.throw(DuplicateRouteError);
  });

  it('should include original path in error message', () => {
    const app = createApp();
    app.get('/users/:id', (req, res) => res.send('ok'));
    try {
      app.get('/users/:name', (req, res) => res.send('ok'));
      expect.fail('Should have thrown');
    } catch (e: any) {
      expect(e.message).to.include('/users/:name');
      expect(e.message).to.include('/users/:id');
      expect(e.name).to.equal('DuplicateRouteError');
    }
  });

  it('should detect conflict in deeply nested parameterized routes', () => {
    const app = createApp();
    app.get('/api/:version/users/:id/posts/:postId', (req, res) => res.send('ok'));
    expect(() => app.get('/api/:ver/users/:uid/posts/:pid', (req, res) => res.send('ok'))).to.throw(DuplicateRouteError);
  });

  it('should reject multiple wildcards at end', () => {
    const app = createApp();
    expect(() => app.get('/files/*/*', (req, res) => res.send('ok'))).to.throw(InvalidRouteError);
  });
});
