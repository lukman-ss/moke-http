import { Injectable, MokeLogger } from '@lukman-ss/moke-core';
import { createServer, Server, IncomingMessage, ServerResponse } from 'http';

export type RequestHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

@Injectable()
export class MokeHttpServer {
  private server: Server;
  private handler: RequestHandler;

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

  private async handleRequest(req: IncomingMessage, res: ServerResponse) {
    try {
      await this.handler(req, res);
    } catch (err) {
      this.logger.error('Unhandled request error:', String(err));
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Internal Server Error');
      }
    }
  }

  listen(port: number, hostname?: string): Promise<void> {
    return new Promise((resolve) => {
      this.server.listen(port, hostname, () => {
        this.logger.log(`Server listening on port ${port}`);
        resolve();
      });
    });
  }

  close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.close((err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }
}
