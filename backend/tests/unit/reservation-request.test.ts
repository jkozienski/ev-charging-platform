import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ReservationError } from '../../src/errors/reservation-error.ts';
import {
  parseAvailability,
  parseBooking,
  parseCancellation,
  parseScope,
} from '../../src/validators/reservation-request.ts';

const id = '2aee7747-8fa9-4adf-8492-db81b1276774';
const booking = { stationId: 'EV-001', start: '2027-10-31T01:30:00+01:00', duration: 1 };

test('parses explicit offsets and computes elapsed hours across the autumn clock change', () => {
  const parsed = parseBooking(booking);
  assert.equal(parsed.start, Date.parse('2027-10-31T00:30Z'));
  assert.equal(parsed.end, Date.parse('2027-10-31T01:30Z'));
  assert.deepEqual(
    parseAvailability('EV-001', {
      start: booking.start,
      end: '2027-10-31T01:30:00Z',
    }),
    { stationId: 'EV-001', start: parsed.start, end: parsed.end },
  );
});

test('rejects malformed, ambiguous and non-integer booking inputs and client ownership fields', () => {
  for (const body of [
    null,
    [],
    {},
    { ...booking, stationId: 'invalid id' },
    { ...booking, start: '2027-02-31T01:00Z' },
    { ...booking, start: '2027-10-31T01:30' },
    { ...booking, start: '2027-10-31T01:30:00.00123Z' },
    { ...booking, duration: '1' },
    { ...booking, duration: 1.5 },
    { ...booking, duration: 0 },
    { ...booking, duration: 7 },
    { ...booking, owner: 'self' },
  ])
    assert.throws(() => parseBooking(body), ReservationError);
});

test('validates availability, listing scope and cancel inputs', () => {
  assert.throws(() => parseAvailability('invalid id', {}), ReservationError);
  assert.throws(
    () => parseAvailability('EV-001', { start: booking.start, end: '2027-10-31T00:45:00Z' }),
    ReservationError,
  );
  assert.equal(parseScope({}), 'mine');
  assert.equal(parseScope({ scope: 'schedule' }), 'schedule');
  assert.equal(parseScope({ scope: 'mine' }), 'mine');
  assert.throws(() => parseScope({ scope: ['mine', 'schedule'] }), ReservationError);
  assert.equal(parseCancellation(id, { cancelled: true }), id);
  assert.throws(() => parseCancellation(id, { cancelled: false }), ReservationError);
  assert.throws(() => parseCancellation('invalid', { cancelled: true }), ReservationError);
});
