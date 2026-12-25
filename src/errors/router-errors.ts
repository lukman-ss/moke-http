export class InvalidRouteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidRouteError';
    Object.setPrototypeOf(this, InvalidRouteError.prototype);
  }
}

export class DuplicateRouteError extends Error {
  constructor(method: string, path: string, existingPath: string) {
    super(`Ambiguous route definition: ${method} ${path} conflicts with existing route ${existingPath}`);
    this.name = 'DuplicateRouteError';
    Object.setPrototypeOf(this, DuplicateRouteError.prototype);
  }
}
