import { Constructor, Logger, MokeApplicationContext, MokeFactory, Container, ModuleMetadata } from '@lukman-ss/moke-core';
import { MokeHttpServer, MokeHttpServerOptions } from '../server.js';
import { Router } from '../router/router.js';
import { Middleware } from '../router/pipeline.js';
import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';
import { DefaultHttpExceptionHandler, HttpExceptionHandler } from '../errors/handler.js';
import { MOKE_REQUEST, MOKE_RESPONSE } from '../context/tokens.js';
import { HTTP_CONTROLLER_METADATA, HTTP_ROUTING_METADATA, HTTP_PARAMS_METADATA } from '../decorators/controller.js';
import { ParamMetadata, ParamType } from '../decorators/params.js';

const MODULE_METADATA_KEY = Symbol.for('moke:module');

function getModuleMetadata(target: any): ModuleMetadata | undefined {
  return Reflect.getMetadata(MODULE_METADATA_KEY, target) || 
         (Reflect.getMetadata('moke:module', target) as ModuleMetadata | undefined);
}

/**
 * Main HTTP application class providing routing, middleware, and controller integration.
 * Sits atop MokeHttpServer and automatically discovers controllers with `@Module` metadata.
 */
export class MokeHttpApplication {
  private server: MokeHttpServer;
  private router: Router;
  private applicationContext: MokeApplicationContext;
  private initialized = false;
  private closed = false;
  private controllersRegistered = new Set<Constructor<unknown>>();

  /**
   * Create an HTTP application from an existing Container.
   * @example new MokeHttpApplication(container)
   */
  constructor(container: Container);
  /**
   * Create an HTTP application from a full MokeApplicationContext.
   * @example new MokeHttpApplication(context)
   */
  constructor(applicationContext: MokeApplicationContext);
  constructor(arg: Container | MokeApplicationContext) {
    if (arg instanceof Container) {
      this.applicationContext = new MokeApplicationContext(arg);
    } else {
      this.applicationContext = arg;
    }
    const container = this.applicationContext.container;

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
      const scope = container.createChild();
      req._scope = scope;
      
      scope.instance(MOKE_REQUEST, req);
      scope.instance(MOKE_RESPONSE, res);

      const exceptionHandler = scope.has('HttpExceptionHandler') 
        ? scope.resolve('HttpExceptionHandler') as HttpExceptionHandler 
        : scope.resolve(DefaultHttpExceptionHandler);

      let cleanupDone = false;
      
      const cleanup = () => {
        if (cleanupDone) return;
        cleanupDone = true;
        
        try {
          scope.dispose();
        } catch {
          // Ignore errors during cleanup
        } finally {
          req._scope = undefined;
        }
      };

      // Set up lifecycle event handlers for proper scope disposal
      // These events are mutually exclusive - only one will fire
      res.raw.once('finish', cleanup);
      res.raw.once('close', cleanup);
      
      // ServerResponse has error event
      res.raw.on('error', () => {
        if (!cleanupDone) cleanup();
      });

      // Also listen for client disconnect
      req.raw.once('aborted', () => {
        if (!cleanupDone && !res.raw.writableEnded) {
          cleanup();
        }
      });

      try {
        await this.router.handle(req, res);
      } catch (err) {
        try {
          await exceptionHandler.handle(err, req, res);
        } catch {
          // Ignore exceptions in exception handler
        }
      }
      
      // If response ended but cleanup didn't run (edge case), ensure it runs
      if (!cleanupDone && res.raw.writableEnded) {
        cleanup();
      }
    });
  }

  /**
   * Register a global middleware.
   * @param middleware Function receiving (req, res, next).
   */
  use(middleware: Middleware) {
    this.router.use(middleware);
  }

  /** Handle HTTP GET on the given path. */
  get(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.get(path, handler); }
  /** Handle HTTP POST on the given path. */
  post(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.post(path, handler); }
  /** Handle HTTP PUT on the given path. */
  put(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.put(path, handler); }
  /** Handle HTTP PATCH on the given path. */
  patch(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.patch(path, handler); }
  /** Handle HTTP DELETE on the given path. */
  delete(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.delete(path, handler); }
  /** Handle HTTP OPTIONS on the given path. */
  options(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.options(path, handler); }
  /** Handle HTTP HEAD on the given path. */
  head(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.router.head(path, handler); }

  /**
   * Update internal HTTP server options (timeouts, limits).
   * @param options Server configuration overrides.
   */
  setOptions(options: MokeHttpServerOptions) {
    this.server.setOptions(options);
  }

  /**
   * Get listening server address info.
   */
  address() {
    return this.server.address();
  }

  /**
   * Initialize module context and auto-register controllers.
   * Called automatically by `listen()`.
   */
  async init(): Promise<void> {
    if (this.initialized) return;
    await this.applicationContext.init();
    this.initialized = true;
    this.discoverAndRegisterControllers();
  }

  /**
   * Start accepting HTTP requests.
   * Automatically initializes the context and discovers controllers.
   * @param port Port to listen on (0 for random).
   * @param hostname Optional bind hostname.
   */
  async listen(port: number, hostname?: string): Promise<void> {
    await this.init();
    return this.server.listen(port, hostname);
  }

  /**
   * Gracefully close the HTTP server and destroy module contexts.
   */
  async close(): Promise<void> {
    if (this.closed) return;
    
    try {
      await this.server.close();
    } finally {
      await this.applicationContext.close();
      this.closed = true;
    }
  }

  private discoverAndRegisterControllers() {
    try {
      const visitedModules = new Set<Constructor<unknown>>();
      const controllerQueue: Constructor<unknown>[] = [];
      
      const rootModule = this.getRootModule();
      this.collectControllersFromModuleTree(visitedModules, controllerQueue, rootModule);
      
      // Sort controllers for deterministic registration order
      controllerQueue.sort((a, b) => {
        const aName = a.name;
        const bName = b.name;
        return aName.localeCompare(bName);
      });
      
      for (const controller of controllerQueue) {
        if (!this.controllersRegistered.has(controller)) {
          // Register controllers as transient to ensure fresh instance per request
          const container = this.applicationContext.container;
          // If not already explicitly registered, register as transient (per-request)
          if (!container.has(controller)) {
            container.transient(controller);
          }
          this.registerController(controller);
          this.controllersRegistered.add(controller);
        }
      }
    } catch {
      // No module metadata found - controllers must be manually registered or there are none
    }
  }

  private getRootModule(): Constructor<unknown> {
    const container = this.applicationContext.container;
    const instances = (container as any).getInstantiatedInstances?.() || [];
    
    for (const instance of instances as any[]) {
      const metadata = getModuleMetadata(instance.constructor);
      if (metadata) {
        return instance.constructor;
      }
    }
    
    // If no module found, check if there are any registered classes with @Controller decorator
    const registrations = (container as any).registrations;
    if (registrations) {
      for (const [key, reg] of registrations.entries()) {
        if (reg && reg.provider && reg.provider.useClass) {
          const ctor = reg.provider.useClass;
          if (Reflect.hasMetadata(HTTP_CONTROLLER_METADATA, ctor)) {
            return ctor as any;
          }
        }
      }
    }
    
    throw new Error('No module with @Module decorator found. Define your module using @Module({ controllers: [...] }).');
  }

  private collectControllersFromModuleTree(
    visited: Set<Constructor<unknown>>, 
    queue: Constructor<unknown>[], 
    module: Constructor<unknown>
  ) {
    if (visited.has(module)) return;
    visited.add(module);

    const metadata = getModuleMetadata(module);
    
    if (metadata) {
      if (metadata.imports) {
        for (const imported of metadata.imports) {
          if (!visited.has(imported)) {
            this.collectControllersFromModuleTree(visited, queue, imported);
          }
        }
      }
      
      if ((metadata as ModuleMetadata).controllers) {
        for (const controller of (metadata as ModuleMetadata).controllers!) {
          if (!this.controllersRegistered.has(controller) && !queue.includes(controller)) {
            queue.push(controller);
          }
        }
      }
    }
  }

  registerController(controllerClass: Constructor<unknown>) {
    const prefix = Reflect.getMetadata(HTTP_CONTROLLER_METADATA, controllerClass);
    if (prefix === undefined) return;

    // Ensure controller is registered in container as transient (per-request)
    const container = this.applicationContext.container;
    if (!container.has(controllerClass)) {
      container.transient(controllerClass);
    }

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
        const finalArgs: any[] = [];
        for (let i = 0; i <= maxIndex; i++) {
          const paramDef = methodParams.find((p: any) => p.index === i);
          finalArgs[i] = paramDef ? args[methodParams.indexOf(paramDef)] : undefined;
        }

        const result = await method.apply(instance, finalArgs);
        
        // Automatic response serialization based on return type:
        // - undefined / null → 204 No Content (empty body)
        // - object (not Buffer/Uint8Array) → application/json
        // - string / number / boolean → text/plain
        // - Buffer / Uint8Array → application/octet-stream
        if (result === undefined || result === null) {
          if (!res.raw.writableEnded) {
            res.status(204).end();
          }
        } else if (!res.raw.writableEnded) {
          if (typeof result === 'object' && !(result instanceof Uint8Array)) {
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

export async function createHttpApplication(module: Constructor<unknown>): Promise<MokeHttpApplication> {
  const context = await MokeFactory.createApplicationContext(module);
  return new MokeHttpApplication(context);
}