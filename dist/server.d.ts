import { MokeLogger } from '@lukman-ss/moke-core';
import { IncomingMessage, ServerResponse } from 'http';
export type RequestHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
export declare class MokeHttpServer {
    private logger;
    private server;
    private handler;
    constructor(logger: MokeLogger);
    setHandler(handler: RequestHandler): void;
    private handleRequest;
    listen(port: number, hostname?: string): Promise<void>;
    close(): Promise<void>;
}
//# sourceMappingURL=server.d.ts.map