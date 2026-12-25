import { ServerResponse, IncomingMessage } from 'http';

const NO_BODY_STATUSES = new Set([100, 101, 102, 103, 204, 304]);

/**
 * Wraps Node.js ServerResponse with a chainable, fluent API.
 */
export class MokeResponse {
  /** Underlying Node.js response object. */
  public readonly raw: ServerResponse;
  private req: IncomingMessage;

  constructor(res: ServerResponse, req: IncomingMessage) {
    this.raw = res;
    this.req = req;
  }

  /**
   * Set HTTP status code.
   * @param code HTTP status code (e.g. 200, 404).
   * @returns this response for chaining.
   */
  status(code: number): this {
    this.raw.statusCode = code;
    return this;
  }

  /**
   * Set an HTTP header.
   * @param name Header name.
   * @param value Header value.
   * @returns this response for chaining.
   */
  header(name: string, value: string | number | readonly string[]): this {
    this.raw.setHeader(name, value);
    return this;
  }

  /**
   * Immediately end the response without a body.
   */
  end(): void {
    if (!this.raw.writableEnded) {
      this.raw.end();
    }
  }

  /**
   * Send a string, buffer, number, or boolean response.
   * Automatically sets Content-Type (text/plain or application/octet-stream) if missing,
   * and calculates Content-Length. For HEAD requests, headers are still set but no body
   * payload is sent.
   * @param body Payload to send. Accepts string, Buffer, Uint8Array, number, or boolean.
   */
  send(body: string | Buffer | Uint8Array | number | boolean): void {
    if (this.raw.writableEnded) return;

    // Normalize non-string non-binary types to string.
    if (typeof body !== 'string' && !(Buffer.isBuffer(body) || body instanceof Uint8Array)) {
      body = String(body);
    }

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

    if (this.req.method === 'HEAD' || NO_BODY_STATUSES.has(this.raw.statusCode)) {
      // HEAD and no-body status codes never send the body, but headers (incl Content-Length) are preserved.
      this.raw.end();
      return;
    }

    let chunk: string | Buffer | Uint8Array = body as string | Buffer | Uint8Array;
    this.raw.end(chunk);
  }

  /**
   * Send a JSON response.
   * Automatically sets Content-Type to application/json and serializes the object.
   * @param body Data to stringify.
   * @throws Error if JSON serialization fails.
   */
  json(body: any): void {
    if (this.raw.writableEnded) return;

    if (!this.raw.hasHeader('Content-Type')) {
      this.header('Content-Type', 'application/json; charset=utf-8');
    }

    // For HEAD / no-body status codes, end with headers but no payload.
    if (this.req.method === 'HEAD' || NO_BODY_STATUSES.has(this.raw.statusCode)) {
      this.raw.end();
      return;
    }

    let payload: string;
    try {
      payload = JSON.stringify(body, (key, value) => {
        if (typeof value === 'undefined') return undefined;
        return value;
      });
    } catch (e) {
      throw new Error(`JSON serialization failed: ${e instanceof Error ? e.message : String(e)}`);
    }

    // undefined or non-serializable bodies yield an empty body.
    if (payload === undefined) {
      this.send('');
      return;
    }

    this.send(payload);
  }

  /**
   * Redirect the client to a different URL.
   * @param url Destination URL.
   * @param status HTTP redirect status code (default 302).
   */
  redirect(url: string, status = 302): void {
    if (this.raw.writableEnded) return;

    this.status(status).header('Location', url).end();
  }
}
