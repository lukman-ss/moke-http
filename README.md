# @lukman-ss/moke-http

HTTP module for the Moke web framework. Provides production-ready HTTP server infrastructure with full Dependency Injection integration.

## Purpose

A lightweight, unopinionated HTTP server built on Node.js native `http` module with first-class TypeScript support and seamless integration with `@lukman-ss/moke-core` DI system.

## Requirements

- Node.js >= 22.14.0 (ESM-only)
- `@lukman-ss/moke-core` >= 0.1.16

## Installation

```bash
# npm
npm install @lukman-ss/moke-http

# pnpm
pnpm add @lukman-ss/moke-http

# yarn
yarn add @lukman-ss/moke-http

# bun
bun add @lukman-ss/moke-http
```

## Basic Server

```typescript
import { Container } from '@lukman-ss/moke-core';
import { MokeHttpApplication } from '@lukman-ss/moke-http';

const container = new Container();

// A Logger is required by the HTTP server
container.instance('Logger', console);

const app = new MokeHttpApplication(container);

app.get('/', (req, res) => {
  res.json({ message: 'Hello World' });
});

app.post('/users', async (req, res) => {
  const user = await req.json();
  res.status(201).json({ id: 1, ...user });
});

app.listen(3000).then(() => {
  console.log('Server listening on port 3000');
});
```

## MokeApplicationContext Integration

```typescript
import { MokeFactory } from '@lukman-ss/moke-core';
import { createHttpApplication } from '@lukman-ss/moke-http';

// Create full application context from a root module
const app = await createHttpApplication(AppModule);

await app.listen(3000);
```

## Routing

```typescript
app.get('/users', (req, res) => {
  res.json({ users: [] });
});

app.post('/users', (req, res) => {
  res.status(201).json({ id: 1 });
});

app.put('/users/:id', (req, res) => {
  res.json({ id: req.params.id, updated: true });
});

app.patch('/users/:id', (req, res) => {
  res.json({ id: req.params.id, patched: true });
});

app.delete('/users/:id', (req, res) => {
  res.status(204).end();
});

app.options('/users', (req, res) => {
  res.header('Allow', 'GET, POST, PUT, DELETE');
  res.end();
});
```

## Controller Decorators

```typescript
import { Controller, Get, Post, Put, Delete, Param, Body, Query, Header } from '@lukman-ss/moke-http';

@Controller('/users')
class UserController {
  @Get('/')
  list(@Query() query: URLSearchParams) {
    return { users: [], query: Object.fromEntries(query) };
  }

  @Get('/:id')
  get(@Param('id') id: string) {
    return { user: { id, name: 'John' } };
  }

  @Post('/')
  create(@Body() body: any) {
    return { id: 1, ...body };
  }

  @Put('/:id')
  update(@Param('id') id: string, @Body() body: any) {
    return { id, ...body };
  }

  @Delete('/:id')
  remove(@Param('id') id: string) {
    return { deleted: true };
  }
}
```

## Middleware

```typescript
import { MokeRequest, MokeResponse } from '@lukman-ss/moke-http';

// Logging middleware
app.use(async (req: MokeRequest, res: MokeResponse, next) => {
  console.log(`${req.method} ${req.path}`);
  await next();
  console.log(`Response ${res.raw.statusCode}`);
});

// Authentication middleware
app.use(async (req: MokeRequest, res: MokeResponse, next) => {
  if (req.path.startsWith('/admin')) {
    const token = req.header('Admin-Token');
    if (!token) {
      return res.status(403).json({ error: 'Forbidden' });
    }
  }
  await next();
});
```

## Request & Response API

### MokeRequest
```typescript
req.method        // 'GET', 'POST', etc.
req.url           // '/users/1?active=true'
req.path          // '/users/1'
req.headers       // Record<string, string | string[]>
req.query         // URLSearchParams
req.params        // Record<string, string> (from route :id)
req.hostname      // 'example.com'
req.protocol      // 'http' or 'https'
req.ip            // '127.0.0.1'

// Header access (case-insensitive)
req.header('content-type')

// Body parsing
const json = await req.json()       // Parse JSON body
const text = await req.text()       // Parse text body
const form = await req.form()       // Parse form-urlencoded
const raw = await req.rawBody()     // Raw Buffer
```

### MokeResponse
```typescript
// Chainable methods
res.status(200).json({ ok: true })

// Send various data types
res.send('Hello World')            // text/plain
res.send(Buffer.from('...'))       // application/octet-stream
res.json({ data: 1 })              // application/json

// Headers
res.header('X-Custom', 'value')
res.header('Cache-Control', 'max-age=3600')

// Redirect
res.redirect('/new-location')
res.redirect('https://example.com')

// End response
res.end()

// Access raw Node.js response
res.raw.writeHead(200, { 'Content-Type': 'text/html' })
```

## Error Handling

```typescript
import { 
  BadRequestError, 
  UnauthorizedError, 
  NotFoundError, 
  InternalServerError 
} from '@lukman-ss/moke-http';

// Throw structured HTTP errors
app.get('/users/:id', async (req, res) => {
  const user = await findUser(req.params.id);
  if (!user) {
    throw new NotFoundError('User not found');
  }
  return user;
});

// Custom exception handler
class CustomExceptionHandler {
  handle(err: unknown, req: MokeRequest, res: MokeResponse) {
    if (err instanceof NotFoundError) {
      res.status(404).json({ error: err.message });
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
}

// Register custom handler
container.singleton('HttpExceptionHandler', CustomExceptionHandler);
```

## Dependency Injection & Request Scopes

```typescript
import { Injectable, Inject } from '@lukman-ss/moke-core';
import { MOKE_REQUEST, MOKE_RESPONSE } from '@lukman-ss/moke-http';

@Injectable()
class UserService {
  async findUser(id: string) {
    return { id, name: 'John' };
  }
}

@Controller('/api')
class ApiController {
  constructor(
    private userService: UserService,
    @Inject(MOKE_REQUEST) private req: MokeRequest,
    @Inject(MOKE_RESPONSE) private res: MokeResponse
  ) {}

  @Get('/profile')
  async profile() {
    const user = await this.userService.findUser('1');
    return { user, ip: this.req.ip };
  }
}
```

Each request gets its own child container scope:
- **Singletons**: Shared across requests
- **Scoped**: Same instance within a request, different across requests
- **Transient**: New instance each time

## Shutdown

```typescript
// Graceful shutdown with configurable timeout
app.setOptions({
  gracePeriodMs: 5000,    // Wait for active requests to complete
  keepAliveTimeout: 5000,
  headersTimeout: 60000,
  requestTimeout: 300000,
});

// Close server
await app.close();

// Signal handling (opt-in)
process.on('SIGTERM', () => app.close());
process.on('SIGINT', () => app.close());
```

## Testing

```typescript
import { createTestAgent } from '@lukman-ss/moke-http';
import { expect } from 'chai';

const agent = createTestAgent(app);

// Make test requests
const res = await agent.get('/users/1');
expect(res.status).to.equal(200);

const postRes = await agent.post('/users', { name: 'John' });
expect(postRes.status).to.equal(201);

const json = await postRes.json();
expect(json).to.have.property('id');
```

## Proxy Trust (Reverse Proxies)

By default, Moke HTTP ignores `X-Forwarded-*` headers to prevent IP and protocol spoofing.
If you deploy your app behind a reverse proxy like **Nginx, Cloudflare, or AWS ALB**, you **must** enable `trustProxy`.

```typescript
app.setOptions({
  trustProxy: true // Trusts X-Forwarded-For, X-Forwarded-Proto, X-Forwarded-Host
});
```

> **Security Warning**: Only enable `trustProxy: true` if your server is completely isolated from the internet and exclusively receives traffic from a trusted reverse proxy. Otherwise, clients can spoof their IP address.

## Server Options

```typescript
app.setOptions({
  keepAliveTimeout: 5000,
  headersTimeout: 60000,
  requestTimeout: 300000,
  maxHeadersCount: 2000,
  maxRequestsPerSocket: 0, // Unlimited
  gracePeriodMs: 5000,
  trustProxy: false,
});
```

## ESM Policy

This package is **ESM-only**. Use with:

- Node.js >= 22.14.0
- `"type": "module"` in package.json
- `.js` extensions in imports (even for TypeScript files)
- `--loader=ts-node/esm` for TypeScript execution

## Compatibility

| @lukman-ss/moke-http | @lukman-ss/moke-core | Node.js |
|----------------------|----------------------|---------|
| 0.1.5                | >= 0.1.16            | >= 22.14.0 |

## Stability Notice

**Version 0.x**: This package is in early development. API may change between minor versions until 1.0.0. Production use requires careful version pinning.

## License

MIT