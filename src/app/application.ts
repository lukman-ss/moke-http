import { Container, Constructor, Logger, MokeApplicationContext } from '@lukman-ss/moke-core';
import { MokeHttpServer, MokeHttpServerOptions } from '../server.js';
import { Router } from '../router/router.js';
import { Middleware } from '../router/pipeline.js';
import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';
import { DefaultHttpExceptionHandler, HttpExceptionHandler } from '../errors/handler.js';
import { MOKE_REQUEST, MOKE_RESPONSE } from '../context/tokens.js';
import { HTTP_CONTROLLER_METADATA, HTTP_ROUTING_METADATA, HTTP_PARAMS_METADATA, RouteMetadata } from '../decorators/controller.js';
import { ParamMetadata, ParamType } from '../decorators/params.js';

export class MokeHttpApplication {
  private server: MokeHttpServer;
  private router: Router;
  private container: Container;

  constructor(container: Container) {
    this.container = container;

    if (!container.has(MokeHttpServer)) {
      container.singleton(MokeHttpServer);
    }
    this.server = container.resolve(MokeHttpServer);

    if (!container.has(Router)) {
      container.singleton(Router);
    }
    this.router = container.resolve(Router);

    if (!container.has(DefaultHttpExceptionHandler)) {
      container.singleton(DefaultHttpExceptionHandler);
    }
    
    const logger = container.resolve<Logger>('Logger');
    this.server.setHandler(async (req, res) => {
      const scope = this.container.createChild();
      req._scope = scope;
      
      scope.instance(MOKE_REQUEST, req);
      scope.instance(MOKE_RESPONSE, res);

      const exceptionHandler = scope.has('HttpExceptionHandler') 
        ? scope.resolve('HttpExceptionHandler') as HttpExceptionHandler 
        : scope.resolve(DefaultHttpExceptionHandler);

      try {
        await this.router.handle(req, res);
      } catch (err) {
        await exceptionHandler.handle(err, req, res);
      } finally {
        scope.dispose();
        req._scope = undefined;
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

  async init(): Promise<void> {
    // Note: MokeApplicationContext.init() is idempotent
    // Called from MokeFactory.createApplicationContext integration
    const state = (this.container as any)._state || 'created';
    if (state === 'ready' || state === 'initializing') return;
    
    // Call onModuleInit and onApplicationBootstrap from existing instances
    const instances = (this.container as any).getInstantiatedInstances?.() || [];
    for (const instance of instances as any[]) {
      if (typeof instance.onModuleInit === 'function') {
        try { await instance.onModuleInit(); } catch {}
      }
    }
    for (const instance of instances as any[]) {
      if (typeof instance.onApplicationBootstrap === 'function') {
        try { await instance.onApplicationBootstrap(); } catch {}
      }
    }
  }

  async listen(port: number, hostname?: string): Promise<void> {
    this.bootstrapControllers();
    return this.server.listen(port, hostname);
  }

  async close(): Promise<void> {
    await this.server.close();
    // Dispose child scopes and clean up
    const instances = this.container.getInstantiatedInstances?.() || [];
    for (const instance of instances as any[]) {
      if (typeof instance.onApplicationShutdown === 'function') {
        try { await instance.onApplicationShutdown(); } catch {}
      }
    }
    this.container.dispose();
  }

  private bootstrapControllers() {
    const container = this.container;
    const registrations = (container as any).registrations;
    const resolvedTypes = new Set<Constructor<unknown>>();
    
    if (registrations) {
      for (const [key, reg] of registrations.entries()) {
        if (reg && reg.provider && reg.provider.useClass) {
          const ctor = reg.provider.useClass;
          if (!resolvedTypes.has(ctor)) {
            this.registerController(ctor);
            resolvedTypes.add(ctor);
          }
        }
      }
    }
  }

  registerController(controllerClass: Constructor<unknown>) {
    const prefix = Reflect.getMetadata(HTTP_CONTROLLER_METADATA, controllerClass);
    if (prefix === undefined) return;

    const routes = Reflect.getOwnMetadata(HTTP_ROUTING_METADATA, controllerClass.prototype) || [];
    const paramsMetadata = Reflect.getOwnMetadata(HTTP_PARAMS_METADATA, controllerClass.prototype) || {};

    for (const route of routes) {
      const fullPath = this.joinPaths(prefix, route.path);
      const methodParams = paramsMetadata[route.propertyKey.toString()] || [];
      
      methodParams.sort((a: any, b: any) => a.index - b.index);

      const handler = async (req: MokeRequest, res: MokeResponse) => {
        const scope = req._scope;
        if (!scope) throw new Error('No scope available for request');
        
        const instance = await scope.resolveAsync(controllerClass) as any;
        const method = instance[route.propertyKey];
        
        const args = await Promise.all(methodParams.map(async (param: ParamMetadata) => {
          switch (param.type) {
            case ParamType.REQ: return req;
            case ParamType.RES: return res;
            case ParamType.PARAM: return param.data ? req.params[param.data] : req.params;
            case ParamType.QUERY: return param.data ? req.query.get(param.data) : req.query;
            case ParamType.HEADER: return param.data ? req.header(param.data) : req.headers;
            case ParamType.BODY: {
              const b = await req.json();
              return param.data ? b[param.data] : b;
            }
            default: return undefined;
          }
        }));

        const maxIndex = methodParams.length > 0 ? Math.max(...methodParams.map((p: any) => p.index)) : -1;
        const finalArgs = [];
        for (let i = 0; i <= maxIndex; i++) {
          const paramDef = methodParams.find((p: any) => p.index === i);
          finalArgs[i] = paramDef ? args[methodParams.indexOf(paramDef)] : undefined;
        }

        const result = await method.apply(instance, finalArgs);
        
        if (result !== undefined && !res.raw.writableEnded) {
          if (typeof result === 'object' && result !== null && !Buffer.isBuffer(result)) {
            res.json(result);
          } else {
            res.send(result);
          }
        }
      };

      const methodLower = route.method.toLowerCase() as keyof Router;
      const routerMethod = this.router[methodLower] as Function;
      
      if (typeof routerMethod === 'function') {
        routerMethod.call(this.router, fullPath, handler);
      }
    }
  }

  private joinPaths(prefix: string, path: string): string {
    const p1 = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
    const p2 = path.startsWith('/') ? path : `/${path}`;
    return p1 + p2;
  }
}