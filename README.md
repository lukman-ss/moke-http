# @lukman-ss/moke-http

HTTP module for the Moke web framework.

## Features
- Thin wrapper around Node.js native `http` module.
- Fully integrated with `@lukman-ss/moke-core` Dependency Injection.

## Usage
```typescript
import { Container, MokeLogger } from '@lukman-ss/moke-core';
import { MokeHttpServer } from '@lukman-ss/moke-http';

const container = new Container();
container.instance(MokeLogger, new MokeLogger());
const server = container.resolve(MokeHttpServer);

server.setHandler((req, res) => {
  res.statusCode = 200;
  res.end('Hello from MokeHttpServer');
});

server.listen(3000).then(() => {
  console.log('Server is running');
});
```
