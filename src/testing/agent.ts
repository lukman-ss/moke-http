import { MokeHttpApplication } from '../app/application.js';
import type { AddressInfo } from 'net';

/**
 * HTTP response wrapper for test assertions.
 */
export interface TestResponse {
  /** HTTP status code. */
  status: number;
  /** Response headers. */
  headers: Headers;
  /** Read response body as text. */
  text(): Promise<string>;
  /** Parse response body as JSON. */
  json<T = unknown>(): Promise<T>;
}

/**
 * Test agent for making HTTP requests to a running Moke application.
 */
export class TestAgent {
  private baseURL: string;

  /**
   * Create a test agent for the given application.
   * @param app A started MokeHttpApplication.
   * @throws Error if the application is not listening.
   */
  constructor(private app: MokeHttpApplication) {
    const address = app.address();
    if (!address) {
      throw new Error('Application is not listening. Call await app.listen(0) before using TestAgent.');
    }
    this.baseURL = this.buildBaseURL(address);
  }

  /** The resolved base URL of the running application (e.g. http://127.0.0.1:3000). */
  get url(): string {
    return this.baseURL;
  }

  private buildBaseURL(address: AddressInfo): string {
    const { address: addr, family, port } = address;
    const host = family === 'IPv6' ? `[${addr}]` : addr;
    return `http://${host}:${port}`;
  }

  private normalizeHeaders(headers?: HeadersInit): Headers {
    if (!headers) return new Headers();
    if (headers instanceof Headers) return new Headers(headers);
    if (Array.isArray(headers)) return new Headers(headers);
    return new Headers(headers as Record<string, string>);
  }

  async request(path: string, options?: RequestInit): Promise<TestResponse> {
    const fullUrl = new URL(path.startsWith('/') ? path : `/${path}`, this.baseURL).toString();
    const res = await fetch(fullUrl, options);

    return {
      status: res.status,
      headers: res.headers,
      text: () => res.text(),
      json: () => res.json(),
    };
  }

  get(path: string, headers?: HeadersInit) {
    return this.request(path, { method: 'GET', headers: this.normalizeHeaders(headers) });
  }

  post(path: string, body?: unknown, headers?: HeadersInit) {
    const init: RequestInit = { method: 'POST', headers: this.normalizeHeaders(headers) };
    if (body !== undefined) {
      if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
        const h = init.headers as Headers;
        if (!h.has('Content-Type')) {
          h.set('Content-Type', 'application/json');
        }
        init.body = JSON.stringify(body);
      } else {
        init.body = body as BodyInit;
      }
    }
    return this.request(path, init);
  }

  put(path: string, body?: unknown, headers?: HeadersInit) {
    const init: RequestInit = { method: 'PUT', headers: this.normalizeHeaders(headers) };
    if (body !== undefined) {
      if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
        const h = init.headers as Headers;
        if (!h.has('Content-Type')) {
          h.set('Content-Type', 'application/json');
        }
        init.body = JSON.stringify(body);
      } else {
        init.body = body as BodyInit;
      }
    }
    return this.request(path, init);
  }

  patch(path: string, body?: unknown, headers?: HeadersInit) {
    const init: RequestInit = { method: 'PATCH', headers: this.normalizeHeaders(headers) };
    if (body !== undefined) {
      if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
        const h = init.headers as Headers;
        if (!h.has('Content-Type')) {
          h.set('Content-Type', 'application/json');
        }
        init.body = JSON.stringify(body);
      } else {
        init.body = body as BodyInit;
      }
    }
    return this.request(path, init);
  }

  delete(path: string, headers?: HeadersInit) {
    return this.request(path, { method: 'DELETE', headers: this.normalizeHeaders(headers) });
  }
}

/**
 * Create a new test agent instance.
 * @param app A running MokeHttpApplication instance.
 * @returns A TestAgent for integration testing.
 */
export function createTestAgent(app: MokeHttpApplication): TestAgent {
  return new TestAgent(app);
}
