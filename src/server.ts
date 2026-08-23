import { Injectable, MokeLogger } from '@lukman-ss/moke-core';
import { createServer, Server, IncomingMessage, ServerResponse } from 'http';

export type RequestHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

@Injectable()
export class MokeHttpServer {
  private server: Server;
  private handler: RequestHandler;
  private state: 'idle' | 'listening' | 'closing' | 'closed' = 'idle';

  constructor(private logger: MokeLogger) {
    this.handler = (req, res) => {
      res.statusCode = 404;
      res.end('Not Found');
    };

    this.server = createServer((req, res) => {
      this.handleRequest(req, res);
    });
  }

  setHandler(handler: RequestHandler) {
    this.handler = handler;
  }

  address() {
    if (this.state !== 'listening') {
      return null;
    }
    return this.server.address();
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse) {
    try {
      await this.handler(req, res);
    } catch (err) {
      this.logger.error('Unhandled request error:', err instanceof Error ? err : String(err));
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Internal Server Error');
      } else if (!res.writableEnded && !res.destroyed) {
        res.destroy();
      }
    }
  }

  listen(port: number, hostname?: string): Promise<void> {
    if (this.state === 'listening' || this.state === 'closing') {
      return Promise.resolve();
    }
    
    return new Promise((resolve, reject) => {
      let resolvedOrRejected = false;
      const onError = (err: Error) => {
        if (resolvedOrRejected) return;
        resolvedOrRejected = true;
        this.server.removeListener('error', onError);
        this.state = 'closed';
        reject(err);
      };

      this.server.once('error', onError);

      try {
        this.server.listen(port, hostname, () => {
          if (resolvedOrRejected) return;
          resolvedOrRejected = true;
          this.server.removeListener('error', onError);
          this.state = 'listening';
          this.logger.log(`Server listening on port ${port}`);
          resolve();
        });
      } catch (err) {
        onError(err as Error);
      }
    });
  }

  close(): Promise<void> {
    if (this.state === 'idle' || this.state === 'closed') {
      this.state = 'closed';
      return Promise.resolve();
    }

    if (this.state === 'closing') {
      return new Promise((resolve, reject) => {
        this.server.once('close', () => resolve());
        this.server.once('error', (err) => reject(err));
      });
    }

    this.state = 'closing';
    return new Promise((resolve, reject) => {
      this.server.close((err) => {
        if (err) {
          this.state = 'closed';
          return reject(err);
        }
        this.state = 'closed';
        resolve();
      });
    });
  }
}
