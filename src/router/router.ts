import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';
import { Pipeline, Middleware } from './pipeline.js';
import { NotFoundError } from '../errors/http-errors.js';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD';

interface RouteMatch {
  handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void;
  params: Record<string, string>;
}

interface Route {
  method: HttpMethod;
  path: string;
  parts: string[];
  handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void;
}

export class Router {
  private routes: Route[] = [];
  private pipeline = new Pipeline();

  use(middleware: Middleware) {
    this.pipeline.use(middleware);
  }

  private add(method: HttpMethod, path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) {
    // Normalize path
    const normalizedPath = path.endsWith('/') && path.length > 1 ? path.slice(0, -1) : path;
    
    // Check duplicates
    if (this.routes.some(r => r.method === method && r.path === normalizedPath)) {
      throw new Error(`Duplicate route detected: ${method} ${normalizedPath}`);
    }

    const parts = normalizedPath.split('/').filter(Boolean);
    
    this.routes.push({
      method,
      path: normalizedPath,
      parts,
      handler
    });

    // Sort to ensure static routes beat parameterized ones
    this.routes.sort((a, b) => {
      const lenA = a.parts.length;
      const lenB = b.parts.length;
      
      const maxLen = Math.max(lenA, lenB);
      for (let i = 0; i < maxLen; i++) {
        const partA = a.parts[i];
        const partB = b.parts[i];
        
        if (!partA && partB) return -1;
        if (partA && !partB) return 1;
        
        const isParamA = partA.startsWith(':') || partA === '*';
        const isParamB = partB.startsWith(':') || partB === '*';
        
        if (!isParamA && isParamB) return -1;
        if (isParamA && !isParamB) return 1;
      }
      return 0;
    });
  }

  get(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('GET', path, handler); }
  post(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('POST', path, handler); }
  put(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('PUT', path, handler); }
  patch(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('PATCH', path, handler); }
  delete(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('DELETE', path, handler); }
  options(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('OPTIONS', path, handler); }
  head(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('HEAD', path, handler); }

  match(method: string, path: string): RouteMatch | null {
    const normalizedPath = path.endsWith('/') && path.length > 1 ? path.slice(0, -1) : path;
    const reqParts = normalizedPath.split('/').filter(Boolean);
    
    // HEAD fallback to GET if no strict HEAD route
    const methodsToTry = method === 'HEAD' ? ['HEAD', 'GET'] : [method];

    for (const tryMethod of methodsToTry) {
      for (const route of this.routes) {
        if (route.method !== tryMethod) continue;

        let match = true;
        const params: Record<string, string> = {};
        
        // Handle catch-all at root
        if (route.parts.length === 1 && route.parts[0] === '*') {
          params['0'] = reqParts.join('/');
          return { handler: route.handler, params };
        }

        if (route.parts.length !== reqParts.length && !route.parts.includes('*')) continue;

        for (let i = 0; i < route.parts.length; i++) {
          const routePart = route.parts[i];
          const reqPart = reqParts[i];

          if (routePart === '*') {
            params['0'] = reqParts.slice(i).join('/');
            match = true;
            break; // Wildcard consumes the rest
          }

          if (routePart.startsWith(':')) {
            if (reqPart === undefined) {
              match = false;
              break;
            }
            params[routePart.slice(1)] = reqPart;
          } else if (routePart !== reqPart) {
            match = false;
            break;
          }
        }

        if (match) {
          return { handler: route.handler, params };
        }
      }
    }

    return null;
  }

  async handle(req: MokeRequest, res: MokeResponse): Promise<void> {
    await this.pipeline.execute(req, res, async () => {
      const match = this.match(req.method, req.path);
      if (!match) {
        throw new NotFoundError();
      }

      req.params = match.params;
      await match.handler(req, res);
    });
  }
}
