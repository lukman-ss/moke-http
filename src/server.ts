import { Injectable, Inject, Logger } from '@lukman-ss/moke-core';
import { createServer, Server, IncomingMessage, ServerResponse } from 'http';
import { MokeRequest } from './request.js';
import { MokeResponse } from './response.js';

/**
 * Configuration options for MokeHttpServer.
 */
export interface MokeHttpServerOptions {
  /** How long to wait before destroying idle connections (ms). Default: 5000 */
  keepAliveTimeout?: number;
  /** How long to wait for headers before aborting (ms). Default: 60000 */
  headersTimeout?: number;
  /** Total time allowed for a single request (ms). Default: 300000 */
  requestTimeout?: number;
  /** Maximum number of headers allowed. */
  maxHeadersCount?: number;
  /** Max requests per connection. 0 = unlimited. */
  maxRequestsPerSocket?: number;
  /** Grace period to wait for active requests during shutdown (ms). Default: 5000 */
  gracePeriodMs?: number;
  /** Trust X-Forwarded-* headers from reverse proxies. Default: false */
  trustProxy?: boolean;
}

/**
 * Standard HTTP request handler.
 */
export type RequestHandler = (req: MokeRequest, res: MokeResponse) => void | Promise<void>;

/**
 * Core HTTP server infrastructure wrapping Node.js native http.Server.
 * Provides graceful shutdown, timeout management, and seamless request/response wrapping.
 */
@Injectable()
export class MokeHttpServer {
  private server: Server;
  private handler: RequestHandler;
  private state: 'idle' | 'starting' | 'listening' | 'closing' | 'closed' = 'idle';
  private connections = new Set<import('net').Socket>();
  private activeRequests = new Set<IncomingMessage>();
  private listenPromise?: Promise<void>;
  private closePromise?: Promise<void>;
  private requestedPort?: number;
  private requestedHostname?: string;
  private effectiveAddress: { port: number; address: string; family: string } | null = null;
  private options: MokeHttpServerOptions = {
    gracePeriodMs: 5000,
    keepAliveTimeout: 5000,
    headersTimeout: 60000,
    requestTimeout: 300000,
    maxRequestsPerSocket: 0,
  };

  constructor(@Inject('Logger') private logger: Logger) {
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

  /**
   * Update server-level options at runtime.
   * @param options Partial options to merge into current configuration.
   */
  setOptions(options: MokeHttpServerOptions) {
    Object.assign(this.options, options);
    if (options.keepAliveTimeout !== undefined) this.server.keepAliveTimeout = options.keepAliveTimeout;
    if (options.headersTimeout !== undefined) this.server.headersTimeout = options.headersTimeout;
    if (options.requestTimeout !== undefined) this.server.requestTimeout = options.requestTimeout;
    if (options.maxHeadersCount !== undefined) this.server.maxHeadersCount = options.maxHeadersCount;
    if (options.maxRequestsPerSocket !== undefined) this.server.maxRequestsPerSocket = options.maxRequestsPerSocket;
  }

  /**
   * Set the request handler used for every incoming request.
   * @param handler Request handler receiving wrapped MokeRequest and MokeResponse.
   */
  setHandler(handler: RequestHandler) {
    this.handler = handler;
  }

  /**
   * Get the server's effective listening address.
   * @returns Address info { port, address, family } while listening, null otherwise.
   */
  address() {
    return this.effectiveAddress;
  }

  /** Port requested at the time of listen() (may be 0 for OS-assigned). */
  get listenPort(): number | undefined {
    return this.requestedPort;
  }

  /** Hostname requested at the time of listen(). */
  get listenHostname(): string | undefined {
    return this.requestedHostname;
  }

  /** Port the server is actually bound to. For port 0, this returns the OS-assigned port. */
  get boundPort(): number | undefined {
    return this.effectiveAddress?.port;
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse) {
    // When server is shutting down, force-close keep-alive connections to drain faster.
    if (this.state === 'closing') {
      res.setHeader('Connection', 'close');
    }

    this.activeRequests.add(req);
    res.once('finish', () => this.activeRequests.delete(req));
    res.once('close', () => this.activeRequests.delete(req));

    const mokeReq = new MokeRequest(req, this.options.trustProxy);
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

  /**
   * Start listening for incoming connections.
   *
   * @example
   * await server.listen(3000, '0.0.0.0');
   *
   * @param port Port number (0 for OS-assigned).
   * @param hostname Hostname to bind to.
   * @returns A promise that resolves when the server is actively listening.
   * @throws Error if conflicting listen() is invoked, or if port is already in use.
   */
  listen(port: number, hostname?: string): Promise<void> {
    if (this.state === 'closing') throw new Error('Cannot listen while server is closing');

    if (this.state === 'listening' || this.state === 'starting') {
      // Same intent check: identical port+hostname must be idempotent.
      // When requested port is 0 (OS-assigned), the effective port is known only after listen completes,
      // so we compare the *requested* port. Identical request = idempotent.
      const sameIntent = this.requestedPort === port && this.requestedHostname === hostname;

      if (sameIntent) {
        return this.listenPromise!;
      }

      // Different port or hostname requested while already bound/starting.
      // If we already have an effective address (fully listening) and the user is asking
      // for a different port, reject immediately.
      if (this.state === 'listening') {
        throw new Error(
          `Server is already listening on ${this.effectiveAddress?.address}:${this.effectiveAddress?.port}; cannot listen on ${hostname ?? '0.0.0.0'}:${port}`
        );
      }

      // State is starting: a concurrent listen with different config is a programming error.
      throw new Error(
        `Concurrent listen() calls with different intent detected (existing: ${this.requestedHostname ?? '0.0.0.0'}:${this.requestedPort}, new: ${hostname ?? '0.0.0.0'}:${port})`
      );
    }

    this.state = 'starting';
    this.requestedPort = port;
    this.requestedHostname = hostname;
    this.listenPromise = new Promise((resolve, reject) => {
      let resolvedOrRejected = false;
      const onError = (err: Error) => {
        if (resolvedOrRejected) return;
        resolvedOrRejected = true;
        this.server.removeListener('error', onError);
        this.state = 'closed';
        this.listenPromise = undefined;
        this.requestedPort = undefined;
        this.requestedHostname = undefined;
        reject(err);
      };

      this.server.once('error', onError);

      try {
        this.server.listen(port, hostname, () => {
          if (resolvedOrRejected) return;
          resolvedOrRejected = true;
          this.server.removeListener('error', onError);

          if (this.state === 'closing' || this.state === 'closed') {
            // Very rare race: close() was called exactly during the native listen execution.
            this.listenPromise = undefined;
            this.server.close();
            resolve();
            return;
          }

          // Capture the effective bound address (resolves OS-assigned port for port 0).
          const addr = this.server.address();
          this.effectiveAddress = addr as { port: number; address: string; family: string };
          this.state = 'listening';
          this.logger.log(
            `Server listening on ${this.effectiveAddress.address}:${this.effectiveAddress.port}`
          );
          resolve();
        });
      } catch (err) {
        onError(err as Error);
      }
    });

    return this.listenPromise;
  }

  /**
   * Gracefully close the server.
   * Stops accepting new connections, severs idle keep-alive connections,
   * and waits for active requests up to `gracePeriodMs` before forceful termination.
   *
   * @returns A promise that resolves when all connections are closed.
   */
  close(): Promise<void> {
    if (this.state === 'idle' || this.state === 'closed') {
      this.state = 'closed';
      return Promise.resolve();
    }

    if (this.state === 'closing') {
      return this.closePromise!;
    }

    const previousState = this.state;
    this.state = 'closing';

    this.closePromise = this.closeOrchestration(previousState);

    return this.closePromise;
  }

  private closeOrchestration(previousState: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (previousState === 'starting' && this.listenPromise) {
        this.listenPromise
          .then(() => this.executeGracefulShutdown(resolve, reject))
          .catch(() => {
            this.state = 'closed';
            resolve();
          });
        return;
      }

      this.executeGracefulShutdown(resolve, reject);
    });
  }

  private executeGracefulShutdown(resolve: () => void, reject: (err: Error) => void): void {
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      this.state = 'closed';
      this.effectiveAddress = null;
      this.requestedPort = undefined;
      this.requestedHostname = undefined;
      this.closePromise = undefined;
    };

    try {
      this.destroyIdleConnections();
      const timeoutId = this.setupGraceTimeout();

      this.server.close((err) => {
        if (timeoutId) clearTimeout(timeoutId);
        if (err) {
          // ERR_SERVER_NOT_RUNNING is expected when close() races a not-yet-bound listen().
          // That's a valid lifecycle case (server never fully started), so treat as clean shutdown.
          if ((err as NodeJS.ErrnoException).code === 'ERR_SERVER_NOT_RUNNING') {
            cleanup();
            resolve();
            return;
          }
          reject(err);
          return;
        }
        cleanup();
        resolve();
      });
    } catch (err) {
      reject(err as Error);
    }
  }

  private destroyIdleConnections(): void {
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
  }

  private setupGraceTimeout(): NodeJS.Timeout | undefined {
    if (this.options.gracePeriodMs! <= 0) return undefined;
    return setTimeout(() => {
      this.logger.warn(`Forcing shutdown after ${this.options.gracePeriodMs}ms grace period`);
      for (const socket of this.connections) {
        socket.destroy();
      }
    }, this.options.gracePeriodMs);
  }
}

