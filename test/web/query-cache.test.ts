import '../support/browser-global';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { queryClient } from '../../src/shared/api/query-client';

// setTimeout stores delays as a signed 32-bit int: anything longer fires at once (browsers and Node alike).
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;

// gcTime is a setTimeout delay. Past the limit, an unused query is collected immediately, and with it
// its entry in the persisted offline cache, so lists and books read earlier are gone when offline.
test('the query gcTime is a delay timers can actually wait', () => {
  const { gcTime } = queryClient.getDefaultOptions().queries!;
  assert.ok(typeof gcTime === 'number' && gcTime <= MAX_TIMER_DELAY_MS, `gcTime ${gcTime}ms exceeds ${MAX_TIMER_DELAY_MS}ms (~24.8 days)`);
});
