import { IncomingMessage } from 'http';
import { URL } from 'url';
import { PayloadTooLargeError, BadRequestError, UnsupportedMediaTypeError } from './errors/http-errors.js';
import { Container } from '@lukman-ss/moke-core';

export class MokeRequest {
  public readonly raw: IncomingMessage;
  public params: Record<string, string> = {};
  private parsedUrl: URL;
  
  // Body parsing state
  private bodyParsed = false;
  private parsedBody: any;
  private maxBodySize = 1048576; // 1MB default
  
  // Request scope
  public _scope?: Container;

  constructor(req: IncomingMessage) {
    this.raw = req;
    const protocol = ('encrypted' in req.socket && (req.socket as any).encrypted) ? 'https' : 'http';
    const host = req.headers.host || 'localhost';
    
    try {
      this.parsedUrl = new URL(req.url || '/', `${protocol}://${host}`);
    } catch {
      this.parsedUrl = new URL('/', `http://localhost`);
    }
  }

  get method(): string { return this.raw.method || 'GET'; }
  get url(): string { return this.raw.url || '/'; }
  get path(): string { return decodeURIComponent(this.parsedUrl.pathname); }
  get headers() { return this.raw.headers; }
  get query(): URLSearchParams { return this.parsedUrl.searchParams; }
  get hostname(): string { return this.parsedUrl.hostname; }
  get protocol(): string { return this.parsedUrl.protocol.replace(':', ''); }
  get ip(): string {
    const fwd = this.raw.headers['x-forwarded-for'];
    if (typeof fwd === 'string') {
      return fwd.split(',')[0].trim();
    }
    return this.raw.socket.remoteAddress || '';
  }

  header(name: string): string | string[] | undefined {
    return this.raw.headers[name.toLowerCase()];
  }

  setMaxBodySize(bytes: number) {
    this.maxBodySize = bytes;
  }

  private async readStream(): Promise<Buffer> {
    if (this.bodyParsed) {
      throw new Error('Body already parsed');
    }

    return new Promise((resolve, reject) => {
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
          this.raw.destroy();
          reject(new PayloadTooLargeError(`Payload exceeds limit of ${this.maxBodySize} bytes`));
          return;
        }
        chunks.push(chunk);
      };

      const onEnd = () => {
        cleanup();
        resolve(Buffer.concat(chunks));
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
  }

  async rawBody(): Promise<Buffer> {
    if (this.bodyParsed) return this.parsedBody;
    const buf = await this.readStream();
    this.parsedBody = buf;
    this.bodyParsed = true;
    return buf;
  }

  async text(): Promise<string> {
    if (this.bodyParsed) {
      if (typeof this.parsedBody === 'string') return this.parsedBody;
      if (Buffer.isBuffer(this.parsedBody)) return this.parsedBody.toString('utf8');
      throw new Error('Body was already parsed as a different type');
    }

    const contentType = this.header('content-type') as string || '';
    if (contentType && !contentType.includes('text/plain') && !contentType.includes('application/json') && !contentType.includes('application/x-www-form-urlencoded')) {
       // Optional loose strictness, but let's allow it as text if requested explicitly.
    }

    const buf = await this.readStream();
    const str = buf.toString('utf8');
    this.parsedBody = str;
    this.bodyParsed = true;
    return str;
  }

  async json<T = any>(): Promise<T> {
    if (this.bodyParsed) {
      if (typeof this.parsedBody === 'object' && !Buffer.isBuffer(this.parsedBody)) return this.parsedBody;
      throw new Error('Body was already parsed as a different type');
    }

    const contentType = this.header('content-type') as string || '';
    if (!contentType.includes('application/json')) {
      throw new UnsupportedMediaTypeError('Expected application/json');
    }

    const str = await this.text();
    if (!str.trim()) {
      this.parsedBody = {};
      return this.parsedBody;
    }

    try {
      this.parsedBody = JSON.parse(str);
      if (this.parsedBody === null || typeof this.parsedBody !== 'object') {
        // Prevent prototype pollution or primitive non-object returns if strictly expecting object, 
        // though JSON.parse('true') is valid JSON. We will just return it.
      }
      return this.parsedBody;
    } catch {
      throw new BadRequestError('Malformed JSON payload');
    }
  }

  async form(): Promise<URLSearchParams> {
    if (this.bodyParsed) {
      if (this.parsedBody instanceof URLSearchParams) return this.parsedBody;
      throw new Error('Body was already parsed as a different type');
    }

    const contentType = this.header('content-type') as string || '';
    if (!contentType.includes('application/x-www-form-urlencoded')) {
      throw new UnsupportedMediaTypeError('Expected application/x-www-form-urlencoded');
    }

    const str = await this.text();
    this.parsedBody = new URLSearchParams(str);
    return this.parsedBody;
  }
}
