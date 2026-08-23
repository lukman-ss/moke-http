import { MokeHttpApplication } from '../app/application.js';

export interface TestResponse {
  status: number;
  headers: Headers;
  text(): Promise<string>;
  json<T = any>(): Promise<T>;
}

export class TestAgent {
  private url: string;

  constructor(private app: MokeHttpApplication) {
    const address = app.address() as any;
    if (!address) {
      throw new Error('Application is not listening. Call await app.listen(0) before using TestAgent.');
    }
    this.url = `http://localhost:${address.port}`;
  }

  async request(path: string, options?: RequestInit): Promise<TestResponse> {
    const fullUrl = new URL(path.startsWith('/') ? path : `/${path}`, this.url).toString();
    const res = await fetch(fullUrl, options);
    
    return {
      status: res.status,
      headers: res.headers,
      text: () => res.text(),
      json: () => res.json(),
    };
  }

  get(path: string, headers?: HeadersInit) {
    return this.request(path, { method: 'GET', headers });
  }

  post(path: string, body?: any, headers?: HeadersInit) {
    const init: RequestInit = { method: 'POST', headers: { ...headers } };
    if (body !== undefined) {
      if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
        (init.headers as any)['content-type'] = 'application/json';
        init.body = JSON.stringify(body);
      } else {
        init.body = body;
      }
    }
    return this.request(path, init);
  }

  put(path: string, body?: any, headers?: HeadersInit) {
    const init: RequestInit = { method: 'PUT', headers: { ...headers } };
    if (body !== undefined) {
      if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
        (init.headers as any)['content-type'] = 'application/json';
        init.body = JSON.stringify(body);
      } else {
        init.body = body;
      }
    }
    return this.request(path, init);
  }

  patch(path: string, body?: any, headers?: HeadersInit) {
    const init: RequestInit = { method: 'PATCH', headers: { ...headers } };
    if (body !== undefined) {
      if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
        (init.headers as any)['content-type'] = 'application/json';
        init.body = JSON.stringify(body);
      } else {
        init.body = body;
      }
    }
    return this.request(path, init);
  }

  delete(path: string, headers?: HeadersInit) {
    return this.request(path, { method: 'DELETE', headers });
  }
}

export function createTestAgent(app: MokeHttpApplication): TestAgent {
  return new TestAgent(app);
}
