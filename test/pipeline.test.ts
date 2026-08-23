import { expect } from 'chai';
import { Pipeline } from '../src/router/pipeline.js';
import { MokeRequest } from '../src/request.js';
import { MokeResponse } from '../src/response.js';

describe('Pipeline', () => {
  it('should execute middleware in order', async () => {
    const pipeline = new Pipeline();
    const order: number[] = [];

    pipeline.use(async (req, res, next) => {
      order.push(1);
      await next();
      order.push(4);
    });

    pipeline.use((req, res, next) => {
      order.push(2);
      return next().then(() => {
        order.push(3);
      });
    });

    await pipeline.execute({} as MokeRequest, {} as MokeResponse);
    expect(order).to.deep.equal([1, 2, 3, 4]);
  });

  it('should short circuit if next is not called', async () => {
    const pipeline = new Pipeline();
    const order: number[] = [];

    pipeline.use(async (req, res, next) => {
      order.push(1);
      // short circuit
    });

    pipeline.use(async (req, res, next) => {
      order.push(2);
      await next();
    });

    await pipeline.execute({} as MokeRequest, {} as MokeResponse);
    expect(order).to.deep.equal([1]);
  });

  it('should throw if next is called twice', async () => {
    const pipeline = new Pipeline();

    pipeline.use(async (req, res, next) => {
      await next();
      await next();
    });

    try {
      await pipeline.execute({} as MokeRequest, {} as MokeResponse);
      expect.fail('Should have thrown');
    } catch (err: any) {
      expect(err.message).to.equal('next() called multiple times');
    }
  });

  it('should propagate errors', async () => {
    const pipeline = new Pipeline();

    pipeline.use(async (req, res, next) => {
      await next();
    });

    pipeline.use(async () => {
      throw new Error('Mid failure');
    });

    try {
      await pipeline.execute({} as MokeRequest, {} as MokeResponse);
      expect.fail('Should have thrown');
    } catch (err: any) {
      expect(err.message).to.equal('Mid failure');
    }
  });

  it('should execute finalHandler', async () => {
    const pipeline = new Pipeline();
    let finalHit = false;

    pipeline.use(async (req, res, next) => await next());
    
    await pipeline.execute({} as MokeRequest, {} as MokeResponse, () => {
      finalHit = true;
    });

    expect(finalHit).to.be.true;
  });
});
