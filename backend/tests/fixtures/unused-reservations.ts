import assert from 'node:assert/strict';

export const unusedReservations = {
  list: async () => assert.fail('Unexpected reservation query'),
  availability: async () => assert.fail('Unexpected availability query'),
  create: async () => assert.fail('Unexpected booking write'),
  cancel: async () => assert.fail('Unexpected cancellation write'),
};
