import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';

export type Next = () => Promise<void>;

/**
 * Standard HTTP middleware function.
 * Must call `next()` to continue execution down the pipeline.
 */
export type Middleware = (
  req: MokeRequest,
  res: MokeResponse,
  next: Next
) => void | Promise<void>;

/**
 * Executes a sequence of middleware asynchronously.
 */
export class Pipeline {
  private middlewares: Middleware[] = [];

  use(middleware: Middleware): this {
    this.middlewares.push(middleware);
    return this;
  }

  async execute(req: MokeRequest, res: MokeResponse, finalHandler?: () => Promise<void> | void): Promise<void> {
    let index = -1;

    const dispatch = async (i: number): Promise<void> => {
      if (i <= index) {
        throw new Error('next() called multiple times');
      }
      index = i;

      if (i === this.middlewares.length) {
        if (finalHandler) {
          await finalHandler();
        }
        return;
      }

      const middleware = this.middlewares[i];
      await middleware(req, res, () => dispatch(i + 1));
    };

    await dispatch(0);
  }
}
