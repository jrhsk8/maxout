/** Turns a failed database call into an error. */

export interface DbError {
  message: string;
  code?: string;
}

const RLS_DENIED_CODE = '42501';

/** They sent too much too fast. The limits are in schema.sql. */
export class RateLimitedError extends Error {
  constructor(label: string, message: string) {
    super(`${label} failed: ${message}`);
    this.name = 'RateLimitedError';
  }
}

export class PermissionDeniedError extends Error {
  constructor(label: string, message: string) {
    super(`${label} failed: ${message}`);
    this.name = 'PermissionDeniedError';
  }
}

function classify(label: string, error: DbError): Error {
  if (error.code === RLS_DENIED_CODE) return new PermissionDeniedError(label, error.message);
  if (/insert rate exceeded|byte budget exceeded/.test(error.message)) {
    return new RateLimitedError(label, error.message);
  }
  return new Error(`${label} failed: ${error.message}`);
}

export function throwIfDbError(label: string, error: DbError | null): void {
  if (error) throw classify(label, error);
}

/** The `client.rpc` error-wrap plus `data?.[0]` unwrap every single-row RPC call repeats. */
export function rpcRow<T>(
  label: string,
  result: { data: unknown; error: DbError | null },
): T | null {
  throwIfDbError(label, result.error);
  const rows = result.data as T[] | null;
  return rows?.[0] ?? null;
}

export function rpcRows<T>(label: string, result: { data: unknown; error: DbError | null }): T[] {
  throwIfDbError(label, result.error);
  return (result.data ?? []) as T[];
}
