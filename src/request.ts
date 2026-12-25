import { IncomingMessage } from 'http';
import { URL } from 'url';
import { PayloadTooLargeError, BadRequestError, UnsupportedMediaTypeError } from './errors/http-errors.js';
import { Container } from '@lukman-ss/moke-core';

/**
 * Wraps Node.js IncomingMessage with convenient accessors and body parsing.
 */
export class MokeRequest {
  /** Underlying Node.js request object. */
  public readonly raw: IncomingMessage;
  /** Route path parameters captured by the router (e.g. `:id`). */
  public params: Record<string, string> = {};
  private parsedUrl: URL;
  private _trustProxy: boolean;
  
  // Body parsing state
  private rawBodyBuffer?: Buffer;
  private rawBodyPromise?: Promise<Buffer>;
  private jsonCache?: unknown;
  private jsonError?: Error;
  private textCache?: string;
  private formCache?: URLSearchParams;
  private maxBodySize = 1048576; // 1MB default
  
  // Request scope
  public _scope?: Container;

  constructor(req: IncomingMessage, trustProxy: boolean = false) {
    this.raw = req;
    this._trustProxy = trustProxy;
    
    const protocol = this.getProxyHeader('x-forwarded-proto') || 
      (('encrypted' in req.socket && (req.socket as any).encrypted) ? 'https' : 'http');
    const host = this.getProxyHeader('x-forwarded-host') || 
      req.headers.host || 'localhost';
    
    try {
      this.parsedUrl = new URL(req.url || '/', `${protocol}://${host}`);
    } catch {
      this.parsedUrl = new URL('/', `http://localhost`);
    }
  }

  private getProxyHeader(name: string): string | undefined {
    if (!this._trustProxy) return undefined;
    const val = this.raw.headers[name];
    if (typeof val === 'string') {
      return val.split(',')[0].trim();
    }
    return undefined;
  }

  /**
   * Safely decode the raw pathname into segments, preserving slash boundaries.
   * @throws BadRequestError if percent-encoding is malformed.
   */
  private decodePathSegments(pathname: string): string[] {
    // Do NOT call decodeURIComponent on the entire string; preserve segment boundaries.
    return pathname.split('/').filter(Boolean).map((seg) => {
      try {
        // decodeURIComponent handles %2F and %5C as literal characters, not as path separators,
        // which is the correct secure behavior.
        return decodeURIComponent(seg);
      } catch {
        throw new BadRequestError('Malformed URL path encoding');
      }
    });
  }

  /** HTTP method (GET, POST, ...). Defaults to 'GET' if missing. */
  get method(): string { return this.raw.method || 'GET'; }
  /** Raw request URL including query string. */
  get url(): string { return this.raw.url || '/'; }
  /** URL pathname, URI-decoded with safe per-segment decoding. Throws BadRequestError for malformed encoding. */
  get path(): string { return '/' + this.pathSegments.join('/'); }
  /** Decoded path segments array (each segment safely URI-decoded). */
  get pathSegments(): string[] {
    return this.decodePathSegments(this.parsedUrl.pathname);
  }
  /** Raw headers object. */
  get headers() { return this.raw.headers; }
  /** Parsed query string as URLSearchParams. */
  get query(): URLSearchParams { return this.parsedUrl.searchParams; }
  /** Request hostname from URL. */
  get hostname(): string { return this.parsedUrl.hostname; }
  /** Protocol without colon: 'http' or 'https'. */
  get protocol(): string { return this.parsedUrl.protocol.replace(':', ''); }
  /** Client IP. When trustProxy is true, reads X-Forwarded-For header; otherwise uses socket remoteAddress. */
  get ip(): string {
    if (this._trustProxy) {
      const fwd = this.raw.headers['x-forwarded-for'];
      if (typeof fwd === 'string') {
        return fwd.split(',')[0].trim();
      }
    }
    return this.raw.socket.remoteAddress || '';
  }

  /**
   * Get a request header (case-insensitive).
   * @param name Header name.
   * @returns Header value, or undefined if absent.
   */
  header(name: string): string | string[] | undefined {
    return this.raw.headers[name.toLowerCase()];
  }

  /**
   * Override the maximum allowed body size.
   * @param bytes Maximum body size in bytes (default 1MB).
   */
  setMaxBodySize(bytes: number) {
    this.maxBodySize = bytes;
  }

  private async readStream(): Promise<Buffer> {
    if (this.rawBodyBuffer) return this.rawBodyBuffer;
    if (this.rawBodyPromise) return this.rawBodyPromise;

    this.rawBodyPromise = new Promise<Buffer>((resolve, reject) => {
      // Early rejection based on Content-Length header
      const cl = this.raw.headers['content-length'];
      if (cl) {
        const contentLength = parseInt(cl, 10);
        if (!isNaN(contentLength) && contentLength > this.maxBodySize) {
          this.raw.resume(); // Safely drain incoming data to prevent TCP backpressure
          reject(new PayloadTooLargeError(`Payload exceeds limit of ${this.maxBodySize} bytes`));
          return;
        }
      }

      let length = 0;
      const chunks: Buffer[] = [];

      const cleanup = () => {
        this.raw.removeListener('data', onData);
        this.raw.removeListener('end', onEnd);
        this.raw.removeListener('error', onError);
        this.raw.removeListener('aborted', onAborted);
      };

      const onData = (chunk: Buffer) => {
        length += chunk.length;
        if (length > this.maxBodySize) {
          cleanup();
          this.raw.resume(); // Discard remaining data
          reject(new PayloadTooLargeError(`Payload exceeds limit of ${this.maxBodySize} bytes`));
          return;
        }
        chunks.push(chunk);
      };

      const onEnd = () => {
        cleanup();
        this.rawBodyBuffer = Buffer.concat(chunks);
        resolve(this.rawBodyBuffer);
      };

      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };

      const onAborted = () => {
        cleanup();
        reject(new Error('Request aborted by client'));
      };

      this.raw.on('data', onData);
      this.raw.on('end', onEnd);
      this.raw.on('error', onError);
      this.raw.on('aborted', onAborted);
    });

    return this.rawBodyPromise;
  }

  /**
   * Read the raw request body as a Buffer.
   * @example const buf = await req.rawBody();
   * @returns The raw body bytes. Cached after first read.
   */
  async rawBody(): Promise<Buffer> {
    return this.readStream();
  }

  /**
   * Read the request body as a UTF-8 string.
   * @example const text = await req.text();
   * @returns The request body as a string.
   */
  async text(): Promise<string> {
    if (this.textCache !== undefined) return this.textCache;

    const buf = await this.readStream();
    this.textCache = buf.toString('utf8');
    return this.textCache;
  }

  /**
   * Parse the request body as JSON.
   * @example const data = await req.json<MyPayload>();
   * @throws UnsupportedMediaTypeError if Content-Type is not application/json.
   * @throws BadRequestError if the JSON is malformed.
   * @returns Parsed object of type T.
   */
  async json<T = any>(): Promise<T> {
    if (this.jsonError) throw this.jsonError;
    if (this.jsonCache !== undefined) return this.jsonCache as T;

    const contentType = this.header('content-type') as string || '';
    if (!contentType.includes('application/json')) {
      const err = new UnsupportedMediaTypeError('Expected application/json');
      this.jsonError = err;
      throw err;
    }

    const str = await this.text();
    if (!str.trim()) {
      this.jsonCache = {};
      return this.jsonCache as T;
    }

    try {
      this.jsonCache = JSON.parse(str);
      return this.jsonCache as T;
    } catch {
      const err = new BadRequestError('Malformed JSON payload');
      this.jsonError = err;
      throw err;
    }
  }

  /**
   * Parse the request body as URL-encoded form data.
   * @example const form = await req.form();
   * @throws UnsupportedMediaTypeError if Content-Type is not application/x-www-form-urlencoded.
   * @returns Parsed form parameters.
   */
  async form(): Promise<URLSearchParams> {
    if (this.formCache !== undefined) return this.formCache;

    const contentType = this.header('content-type') as string || '';
    if (!contentType.includes('application/x-www-form-urlencoded')) {
      throw new UnsupportedMediaTypeError('Expected application/x-www-form-urlencoded');
    }

    const str = await this.text();
    this.formCache = new URLSearchParams(str);
    return this.formCache;
  }
}
