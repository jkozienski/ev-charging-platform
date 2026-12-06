import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retryRolledBackWrite } from '../../src/repositories/reservations.ts';

test('retries once when PostgreSQL confirms the write was rolled back', async () => {
  for (const code of ['40P01', '40001']) {
    const failure = Object.assign(new Error('Write rolled back'), { code });
    const write = async (result: () => string) => {
      let attempts = 0;
      return retryRolledBackWrite(async () => {
        attempts += 1;
        if (attempts === 1) throw failure;
        assert.equal(attempts, 2);
        return result();
      });
    };
    assert.equal(await write(() => 'saved'), 'saved');
    let attempts = 0;
    await assert.rejects(
      retryRolledBackWrite(async () => {
        attempts += 1;
        throw failure;
      }),
      (error) => error === failure,
    );
    assert.equal(attempts, 2);
  }
});

test('does not replay a conflicting write or a write with an unknown outcome', async () => {
  for (const code of ['23P01', 'ECONNRESET']) {
    const failure = Object.assign(new Error('Write failed'), { code });
    let attempts = 0;
    await assert.rejects(
      retryRolledBackWrite(async () => {
        attempts += 1;
        throw failure;
      }),
      (error) => error === failure,
    );
    assert.equal(attempts, 1);
  }
});
