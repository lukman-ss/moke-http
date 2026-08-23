import { Container } from '@lukman-ss/moke-core';
import { MokeHttpServer, MokeHttpServerOptions } from '../server.js';
import { Router } from '../router/router.js';
import { Middleware } from '../router/pipeline.js';
import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';
import { DefaultHttpExceptionHandler, HttpExceptionHandler } from '../errors/handler.js';
import { MOKE_REQUEST, MOKE_RESPONSE } from '../context/tokens.js';

export class MokeHttpApplication {
  private server: MokeHttpServer;
  private router: Router;

  constructor(private container: Container) {
    if (!this.container.has(MokeHttpServer)) {
      this.container.singleton(MokeHttpServer);
    }
    this.server = this.container.resolve(MokeHttpServer);

    if (!this.container.has(Router)) {
      this.container.singleton(Router);
    }
    this.router = this.container.resolve(Router);

    if (!this.container.has(DefaultHttpExceptionHandler)) {
      this.container.singleton(DefaultHttpExceptionHandler);
    }
    
    // Wire handler
    this.server.setHandler(async (req, res) => {
      const scope = this.container.createChild();
      
      // Provide scoped objects
      scope.instance(MOKE_REQUEST, req);
      scope.instance(MOKE_RESPONSE, res);

      // We explicitly resolve router from scope so that downstream scoped dependencies resolve properly 
      // if router starts depending on them, but right now Router is singleton and stateless.
      // Better to resolve ExceptionHandler per request so it can log with request context if needed.
      const exceptionHandler = scope.has('HttpExceptionHandler') 
        ? scope.resolve('HttpExceptionHandler') as HttpExceptionHandler 
        : scope.resolve(DefaultHttpExceptionHandler);

      try {
        await this.router.handle(req, res);
      } catch (err) {
        await exceptionHandler.handle(err, req, res);
      } finally {
        scope.dispose();
      }
    });
  }

  use(middleware: Middleware) {
    this.router.use(middleware);
  }

  get(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.get(path, handler); }
  post(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.post(path, handler); }
  put(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.put(path, handler); }
  patch(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.patch(path, handler); }
  delete(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.delete(path, handler); }

  setOptions(options: MokeHttpServerOptions) {
    this.server.setOptions(options);
  }

  address() {
    return this.server.address();
  }

  listen(port: number, hostname?: string): Promise<void> {
    // In future this can await container lifecycle hooks if any exist (e.g. onModuleInit)
    return this.server.listen(port, hostname);
  }

  async close(): Promise<void> {
    await this.server.close();
    this.container.dispose();
  }
}
