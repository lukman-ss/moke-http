import { expect } from 'chai';
import { Router } from '../src/router/router.js';
import { MokeRequest } from '../src/request.js';
import { MokeResponse } from '../src/response.js';

describe('Router', () => {
  it('should match static routes', () => {
    const router = new Router();
    const handler = () => {};
    router.get('/users', handler);

    const match = router.match('GET', '/users');
    expect(match).to.not.be.null;
    expect(match!.handler).to.equal(handler);
  });

  it('should distinguish methods', () => {
    const router = new Router();
    router.get('/users', () => {});
    
    expect(router.match('POST', '/users')).to.be.null;
  });

  it('should fallback HEAD to GET', () => {
    const router = new Router();
    const handler = () => {};
    router.get('/users', handler);
    
    const match = router.match('HEAD', '/users');
    expect(match).to.not.be.null;
    expect(match!.handler).to.equal(handler);
  });

  it('should prefer specific HEAD over GET fallback', () => {
    const router = new Router();
    const getHandler = () => {};
    const headHandler = () => {};
    
    router.get('/users', getHandler);
    router.head('/users', headHandler);
    
    const match = router.match('HEAD', '/users');
    expect(match!.handler).to.equal(headHandler);
  });

  it('should extract named params', () => {
    const router = new Router();
    router.get('/users/:id', () => {});

    const match = router.match('GET', '/users/123');
    expect(match!.params).to.deep.equal({ id: '123' });
  });

  it('should extract multiple named params', () => {
    const router = new Router();
    router.get('/users/:id/posts/:postId', () => {});

    const match = router.match('GET', '/users/123/posts/456');
    expect(match!.params).to.deep.equal({ id: '123', postId: '456' });
  });

  it('should give static routes precedence over param routes', () => {
    const router = new Router();
    const staticHandler = () => {};
    const paramHandler = () => {};
    
    // Reverse order intentionally to test sorting
    router.get('/users/:id', paramHandler);
    router.get('/users/me', staticHandler);

    const match1 = router.match('GET', '/users/me');
    expect(match1!.handler).to.equal(staticHandler);

    const match2 = router.match('GET', '/users/123');
    expect(match2!.handler).to.equal(paramHandler);
  });

  it('should handle catch-all wildcard', () => {
    const router = new Router();
    const handler = () => {};
    router.get('/static/*', handler);

    const match = router.match('GET', '/static/css/style.css');
    expect(match!.handler).to.equal(handler);
    expect(match!.params).to.deep.equal({ '0': 'css/style.css' });
  });

  it('should handle global catch-all', () => {
    const router = new Router();
    const handler = () => {};
    router.get('/*', handler);

    const match = router.match('GET', '/anything/goes');
    expect(match!.handler).to.equal(handler);
    expect(match!.params).to.deep.equal({ '0': 'anything/goes' });
  });

  it('should ignore trailing slashes', () => {
    const router = new Router();
    router.get('/users/', () => {});

    expect(router.match('GET', '/users')).to.not.be.null;
    expect(router.match('GET', '/users/')).to.not.be.null;
  });

  it('should reject duplicate routes', () => {
    const router = new Router();
    router.get('/users', () => {});
    
    expect(() => router.get('/users/', () => {})).to.throw('Ambiguous route definition: GET /users/ conflicts with existing route /users');
  });

  it('should correctly execute pipeline and route handler', async () => {
    const router = new Router();
    let hitMiddleware = false;
    let hitHandler = false;

    router.use(async (req, res, next) => {
      hitMiddleware = true;
      await next();
    });

    router.get('/hello', (req, res) => {
      hitHandler = true;
    });

    await router.handle({ method: 'GET', pathSegments: ['hello'], path: '/hello' } as any as MokeRequest, {} as MokeResponse);
    
    expect(hitMiddleware).to.be.true;
    expect(hitHandler).to.be.true;
  });

  it('should throw NotFoundError if no route matches', async () => {
    const router = new Router();
    
    try {
      await router.handle({ method: 'GET', pathSegments: ['nowhere'], path: '/nowhere' } as any as MokeRequest, {} as MokeResponse);
      expect.fail('Should have thrown');
    } catch (err: any) {
      expect(err.name).to.equal('NotFoundError');
    }
  });
});
