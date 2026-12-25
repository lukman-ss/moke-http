import { MokeRequest } from '../request.js';
import { MokeResponse } from '../response.js';
import { Pipeline, Middleware } from './pipeline.js';
import { NotFoundError, MethodNotAllowedError } from '../errors/http-errors.js';
import { DuplicateRouteError, InvalidRouteError } from '../errors/router-errors.js';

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

/**
 * Application router responsible for matching paths to handlers
 * and managing the global middleware pipeline.
 */
export class Router {
  private routes: Route[] = [];
  private pipeline = new Pipeline();

  /**
   * Register a global middleware in the router pipeline.
   * @param middleware Middleware function (req, res, next).
   */
  use(middleware: Middleware) {
    this.pipeline.use(middleware);
  }

  private isConflict(partsA: string[], partsB: string[]): boolean {
    // If one is shorter and doesn't end with wildcard, they only conflict if they are same length
    if (partsA.length !== partsB.length && !partsA.includes('*') && !partsB.includes('*')) {
      return false;
    }

    const minLen = Math.min(partsA.length, partsB.length);
    for (let i = 0; i < minLen; i++) {
      const a = partsA[i];
      const b = partsB[i];

      // If one is wildcard, they conflict from here on
      if (a === '*' || b === '*') return true;

      const isParamA = a.startsWith(':');
      const isParamB = b.startsWith(':');

      // If both are static but different, they don't conflict
      if (!isParamA && !isParamB && a !== b) return false;
      
      // If one is static and the other is param, they DO NOT conflict structurally 
      // (static routes take precedence in match logic). 
      // Wait, the prompt says "These routes must be considered structurally equivalent: /users/:id and /users/:name".
      // It doesn't say /users/new and /users/:id conflict. In fact, static vs param is a common pattern!
      if (isParamA !== isParamB) return false; 
    }

    // If we reached here without returning false, and they are same length, they conflict.
    // E.g. /a/:b and /a/:c
    if (partsA.length === partsB.length) return true;

    // If one ends in * and we matched up to here, they conflict
    if (partsA[partsA.length - 1] === '*' || partsB[partsB.length - 1] === '*') return true;

    return false;
  }

  private add(method: HttpMethod, path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) {
    // Normalize path
    const normalizedPath = path.endsWith('/') && path.length > 1 ? path.slice(0, -1) : path;
    const parts = normalizedPath.split('/').filter(Boolean);
    
    // Validate wildcard usage
    const wildcardIndex = parts.indexOf('*');
    if (wildcardIndex !== -1 && wildcardIndex !== parts.length - 1) {
      throw new InvalidRouteError(`Wildcard '*' must only be at the end of the route: ${path}`);
    }

    // Check structural conflicts
    const conflict = this.routes.find(r => r.method === method && this.isConflict(r.parts, parts));
    if (conflict) {
      throw new DuplicateRouteError(method, path, conflict.path);
    }
    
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

  /** Register a GET route handler. */
  get(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('GET', path, handler); }
  /** Register a POST route handler. */
  post(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('POST', path, handler); }
  /** Register a PUT route handler. */
  put(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('PUT', path, handler); }
  /** Register a PATCH route handler. */
  patch(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('PATCH', path, handler); }
  /** Register a DELETE route handler. */
  delete(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('DELETE', path, handler); }
  /** Register an OPTIONS route handler. */
  options(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('OPTIONS', path, handler); }
  /** Register a HEAD route handler. */
  head(path: string, handler: (req: MokeRequest, res: MokeResponse) => Promise<void> | void) { this.add('HEAD', path, handler); }

  /**
   * Match route for a given HTTP method and path.
   * HEAD requests fall back to matching GET routes if no strict HEAD route exists.
   * @returns Match result or null if unmatched.
   */
  match(method: string, path: string): RouteMatch | null {
    const normalizedPath = path.endsWith('/') && path.length > 1 ? path.slice(0, -1) : path;
    const reqParts = normalizedPath.split('/').filter(Boolean);
    let match = this.getMatch(method, reqParts);
    if (!match && method === 'HEAD') {
      match = this.getMatch('GET', reqParts);
    }
    return match;
  }

  private getMatch(method: string, reqParts: string[]): RouteMatch | null {
    for (const route of this.routes) {
      if (route.method !== method) continue;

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
    return null;
  }

  /**
   * Process an incoming request through the middleware pipeline, then route to handler.
   * @throws NotFoundError if no route matches.
   * @throws MethodNotAllowedError if path matches but method is unsupported.
   */
  async handle(req: MokeRequest, res: MokeResponse): Promise<void> {
    await this.pipeline.execute(req, res, async () => {
      // Use pre-split pathSegments to preserve %2F (encoded slash) within parameters
      const reqParts = req.pathSegments;
      
      const method = req.method;
      let match = this.getMatch(method, reqParts);

      // HEAD fallback to GET
      if (!match && method === 'HEAD') {
        match = this.getMatch('GET', reqParts);
      }

      if (match) {
        req.params = match.params;
        await match.handler(req, res);
        return;
      }

      // Check for 405 Method Not Allowed (does path match any other methods?)
      const allowedMethods = new Set<string>();
      const allMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];
      
      for (const m of allMethods) {
        if (m === method) continue;
        if (this.getMatch(m, reqParts)) {
          allowedMethods.add(m);
          if (m === 'GET') {
            allowedMethods.add('HEAD'); // GET implies HEAD
          }
        }
      }

      if (allowedMethods.size > 0) {
        if (method === 'OPTIONS') {
          // Automatic OPTIONS response
          res.status(204).header('Allow', Array.from(allowedMethods).join(', ')).end();
          return;
        }
        
        throw new MethodNotAllowedError('Method Not Allowed', Array.from(allowedMethods));
      }

      throw new NotFoundError();
    });
  }
}
