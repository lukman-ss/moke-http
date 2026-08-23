import type { AddressInfo } from 'net';

// Returns actual port if given address is a listening TCP port, else null.
export function getTcpPort(addr: unknown): number | null {
  if (typeof addr === 'object' && addr !== null && 'port' in addr) {
    return (addr as AddressInfo).port;
  }
  return null;
}

// Guard for narrowing NodeJS.ErrnoException
export function isErrnoException(err: unknown): err is NodeJS.ErrnoException {
  return err instanceof Error && typeof (err as NodeJS.ErrnoException).code === 'string';
}
