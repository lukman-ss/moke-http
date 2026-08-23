import { Injectable, MokeLogger } from '@lukman-ss/moke-core';
import { createServer, Server, IncomingMessage, ServerResponse } from 'http';
import { MokeRequest } from './request.js';
import { MokeResponse } from './response.js';

export interface MokeHttpServerOptions {
  keepAliveTimeout?: number;
  headersTimeout?: number;
  requestTimeout?: number;
  maxHeadersCount?: number;
  maxRequestsPerSocket?: number;
  gracePeriodMs?: number;
}

export type RequestHandler = (req: MokeRequest, res: MokeResponse) => void | Promise<void>;

@Injectable()
export class MokeHttpServer {
  private server: Server;
  private handler: RequestHandler;
  private state: 'idle' | 'listening' | 'closing' | 'closed' = 'idle';
  private connections = new Set<import('net').Socket>();
  private activeRequests = new Set<IncomingMessage>();
  private options: MokeHttpServerOptions = {
    gracePeriodMs: 5000,
    keepAliveTimeout: 5000,
    headersTimeout: 60000,
    requestTimeout: 300000,
    maxRequestsPerSocket: 0,
  };

  constructor(private logger: MokeLogger) {
    this.handler = (req, res) => {
      res.status(404).send('Not Found');
    };

    this.server = createServer({
      IncomingMessage: IncomingMessage,
      ServerResponse: ServerResponse,
      keepAliveTimeout: this.options.keepAliveTimeout,
      headersTimeout: this.options.headersTimeout,
      requestTimeout: this.options.requestTimeout,
    }, (req, res) => {
      this.handleRequest(req, res);
    });

    this.server.on('connection', (socket) => {
      this.connections.add(socket);
      socket.once('close', () => this.connections.delete(socket));
    });
  }

  setOptions(options: MokeHttpServerOptions) {
    Object.assign(this.options, options);
    if (options.keepAliveTimeout !== undefined) this.server.keepAliveTimeout = options.keepAliveTimeout;
    if (options.headersTimeout !== undefined) this.server.headersTimeout = options.headersTimeout;
    if (options.requestTimeout !== undefined) this.server.requestTimeout = options.requestTimeout;
    if (options.maxHeadersCount !== undefined) this.server.maxHeadersCount = options.maxHeadersCount;
    if (options.maxRequestsPerSocket !== undefined) this.server.maxRequestsPerSocket = options.maxRequestsPerSocket;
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
    this.activeRequests.add(req);
    res.once('finish', () => this.activeRequests.delete(req));
    res.once('close', () => this.activeRequests.delete(req));

    const mokeReq = new MokeRequest(req);
    const mokeRes = new MokeResponse(res, req);

    try {
      await this.handler(mokeReq, mokeRes);
    } catch (err) {
      const errorStr = err instanceof Error ? err.stack || err.message : String(err);
      this.logger.error('Unhandled request error:', errorStr);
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
      // Node.js server.close() prevents new connections.
      // But we must manually sever idle keep-alive connections immediately.
      for (const socket of this.connections) {
        let active = false;
        for (const req of this.activeRequests) {
          if (req.socket === socket) {
            active = true;
            break;
          }
        }
        if (!active) {
          socket.destroy();
        }
      }

      let timeoutId: NodeJS.Timeout | undefined;
      if (this.options.gracePeriodMs! > 0) {
        timeoutId = setTimeout(() => {
          this.logger.error(`Forcing shutdown after ${this.options.gracePeriodMs}ms grace period`);
          for (const socket of this.connections) {
            socket.destroy();
          }
        }, this.options.gracePeriodMs);
        timeoutId.unref(); // Ensure timeout doesn't block Node exit if server closes cleanly first
      }

      this.server.close((err) => {
        if (timeoutId) clearTimeout(timeoutId);
        if (err) {
          this.state = 'closed';
          return reject(err);
        }
        this.state = 'closed';
        resolve();
      });
      
      // Node.js server.close() doesn't aggressively sever keep-alive connections that just finished.
      // We listen to the request finish event to destroy the underlying keep-alive socket 
      // if we are in the 'closing' state.
      this.server.on('request', (req, res) => {
        if (this.state === 'closing') {
          res.setHeader('Connection', 'close');
        }
      });
    });
  }
}

