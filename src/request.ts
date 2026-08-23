import { IncomingMessage } from 'http';
import { URL } from 'url';

export class MokeRequest {
  public readonly raw: IncomingMessage;
  public params: Record<string, string> = {};
  private parsedUrl: URL;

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
}
