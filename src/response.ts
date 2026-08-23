import { ServerResponse, IncomingMessage } from 'http';

export class MokeResponse {
  public readonly raw: ServerResponse;
  private req: IncomingMessage;

  constructor(res: ServerResponse, req: IncomingMessage) {
    this.raw = res;
    this.req = req;
  }

  status(code: number): this {
    this.raw.statusCode = code;
    return this;
  }

  header(name: string, value: string | number | readonly string[]): this {
    this.raw.setHeader(name, value);
    return this;
  }

  end(): void {
    if (!this.raw.writableEnded) {
      this.raw.end();
    }
  }

  send(body: string | Buffer | Uint8Array): void {
    if (this.raw.writableEnded) return;

    let chunk: string | Buffer | Uint8Array = body;
    let length = 0;

    if (typeof body === 'string') {
      if (!this.raw.hasHeader('Content-Type')) {
        this.header('Content-Type', 'text/plain; charset=utf-8');
      }
      length = Buffer.byteLength(body, 'utf8');
    } else if (Buffer.isBuffer(body) || body instanceof Uint8Array) {
      if (!this.raw.hasHeader('Content-Type')) {
        this.header('Content-Type', 'application/octet-stream');
      }
      length = body.byteLength;
    }

    if (!this.raw.hasHeader('Content-Length')) {
      this.header('Content-Length', length);
    }

    if (this.req.method === 'HEAD') {
      this.raw.end();
    } else {
      this.raw.end(chunk);
    }
  }

  json(body: any): void {
    if (this.raw.writableEnded) return;

    if (!this.raw.hasHeader('Content-Type')) {
      this.header('Content-Type', 'application/json; charset=utf-8');
    }

    const payload = JSON.stringify(body);
    this.send(payload);
  }

  redirect(url: string, status = 302): void {
    if (this.raw.writableEnded) return;

    this.status(status).header('Location', url).end();
  }
}
