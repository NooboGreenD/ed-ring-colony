import test from 'node:test';
import assert from 'node:assert/strict';
import {
  abortableGalaxyRead,
  galaxyReadRetryDelay,
  galaxyReadDiagnostic,
  GALAXY_READ_TIMEOUT,
} from '../../src/lib/colonialGalaxyConnection.ts';
test('read retries back off and are bounded; Retry-After can postpone but not accelerate them', () => {
  assert.equal(GALAXY_READ_TIMEOUT, 20000);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 100].map((n) => galaxyReadRetryDelay(n, null)),
    [15000, 30000, 60000, 120000, 120000, 120000],
  );
  assert.equal(galaxyReadRetryDelay(1, '30'), 30000);
  assert.equal(galaxyReadRetryDelay(3, '1'), 60000);
  assert.equal(galaxyReadRetryDelay(1, '999999'), 120000);
  assert.equal(galaxyReadRetryDelay(1, '-3'), 15000);
  for (const bad of ['', 'oops', 'Infinity']) assert.equal(galaxyReadRetryDelay(1, bad), 15000);
  const now = Date.parse('2026-11-23T12:00:00Z');
  assert.equal(galaxyReadRetryDelay(1, 'Mon, 23 Nov 2026 12:01:00 GMT', now), 60000);
});
test('read diagnostics expose only internal phase and bounded error code, never raw exceptions or private IDs', () => {
  const secret = 'private-owner-token';
  assert.deepEqual(
    galaxyReadDiagnostic('clock', {
      code: 'P0001',
      message: secret,
      details: { profile: secret },
    }),
    { operation: 'galaxy-read', stage: 'clock', code: 'P0001' },
  );
  for (const error of [{ code: secret, message: secret }, Error(secret), secret, null])
    assert.ok(!JSON.stringify(galaxyReadDiagnostic('snapshot', error)).includes(secret));
  assert.equal(galaxyReadDiagnostic('snapshot', { code: 'PGRST202' }).code, 'PGRST202');
});

test('aborting a read releases the caller even if session-token resolution stalls', async () => {
  const controller = new AbortController();
  const stalled = abortableGalaxyRead(new Promise(() => {}), controller.signal);
  controller.abort();
  await assert.rejects(stalled, { name: 'AbortError' });
  await assert.rejects(abortableGalaxyRead(Promise.resolve('late'), controller.signal), {
    name: 'AbortError',
  });
  assert.equal(
    await abortableGalaxyRead(Promise.resolve('ready'), new AbortController().signal),
    'ready',
  );
  await assert.rejects(
    abortableGalaxyRead(Promise.reject(Error('unavailable')), new AbortController().signal),
    /unavailable/,
  );
});

test('profile CHECK diagnostic recognizes only fixed names and never discloses failing rows', () => {
  const secret = 'private-document-user-token';
  for (const table of ['game', 'world']) {
    assert.deepEqual(
      galaxyReadDiagnostic('clock', {
        code: '23514',
        message: `new row for relation "colonial_world_profiles" violates check constraint "colonial_${table}_profiles_document_check"`,
        details: `Failing row contains ${secret}`,
      }),
      { operation: 'galaxy-read', stage: 'clock', code: '23514', reason: 'PROFILE_DOCUMENT_CHECK' },
    );
  }
  for (const error of [
    { code: '23514', message: `violates check constraint "${secret}"`, details: secret },
    { code: 'P0001', message: 'violates check constraint "colonial_game_profiles_document_check"' },
    { code: '23514', message: secret, constraint: secret },
  ]) {
    const result = galaxyReadDiagnostic('clock', error);
    assert.equal(result.reason, undefined);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
});
