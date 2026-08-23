import 'reflect-metadata';

export const HTTP_CONTROLLER_METADATA = Symbol.for('moke:http:controller');
export const HTTP_ROUTING_METADATA = Symbol.for('moke:http:routing');
export const HTTP_PARAMS_METADATA = Symbol.for('moke:http:params');

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD';

export interface RouteMetadata {
  method: HttpMethod;
  path: string;
  propertyKey: string | symbol;
}

export function Controller(prefix: string = '/'): ClassDecorator {
  return (target: any) => {
    Reflect.defineMetadata(HTTP_CONTROLLER_METADATA, prefix, target);
  };
}

const createMappingDecorator = (method: HttpMethod) => (path: string = '/'): MethodDecorator => {
  return (target: any, propertyKey: string | symbol) => {
    const routes: RouteMetadata[] = Reflect.getOwnMetadata(HTTP_ROUTING_METADATA, target) || [];
    routes.push({ method, path, propertyKey });
    Reflect.defineMetadata(HTTP_ROUTING_METADATA, routes, target);
  };
};

export const Get = createMappingDecorator('GET');
export const Post = createMappingDecorator('POST');
export const Put = createMappingDecorator('PUT');
export const Patch = createMappingDecorator('PATCH');
export const Delete = createMappingDecorator('DELETE');
export const Options = createMappingDecorator('OPTIONS');
export const Head = createMappingDecorator('HEAD');
