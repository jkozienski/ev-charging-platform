import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseUnavailableError, rethrowDatabaseError } from '../../src/errors/database-error.ts';

test('database connection errors and timeouts carry a typed availability error', () => {
  for (const error of [
    Object.assign(new Error('connection lost'), { code: '08006' }),
    Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' }),
    Object.assign(new Error('statement cancelled'), { code: '57014' }),
    new Error('Query read timeout'),
  ]) {
    assert.throws(
      () => rethrowDatabaseError(error),
      (wrapped: unknown) => wrapped instanceof DatabaseUnavailableError && wrapped.cause === error,
    );
  }
});

test('unexpected query errors retain their identity', () => {
  const missingTable = Object.assign(new Error('missing relation'), { code: '42P01' });
  assert.throws(
    () => rethrowDatabaseError(missingTable),
    (error) => error === missingTable,
  );
});
