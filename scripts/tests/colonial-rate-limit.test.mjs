import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRateLimit, checkSyncRateLimit } from '../../src/lib/rateLimit.ts';

test('continuous fifteen-second galaxy polling stays under its per-minute quota indefinitely', (t) => {
  let now = 1000000;
  t.mock.method(Date, 'now', () => now);
  for (let i=0;i<1000;i++) {
    assert.equal(checkRateLimit('test:galaxy:poll',120),true,`poll ${i}`);
    now+=15000;
  }
});
test('allowed traffic and rejected bursts do not move the first-request reset boundary', (t) => {
  let now=2000000;
  t.mock.method(Date,'now',()=>now);
  assert.equal(checkRateLimit('test:fixed',2),true);
  now+=59000;
  assert.equal(checkRateLimit('test:fixed',2),true);
  assert.equal(checkRateLimit('test:fixed',2),false);
  now+=999;
  assert.equal(checkRateLimit('test:fixed',2),false);
  now++;
  assert.equal(checkRateLimit('test:fixed',2),true);
  assert.equal(checkRateLimit('test:fixed',2),true);
  assert.equal(checkRateLimit('test:fixed',2),false);
});
test('identities/namespaces are independent and sync limiter preserves its fixed-window quota', (t) => {
  let now=3000000;
  t.mock.method(Date,'now',()=>now);
  for(let i=0;i<5;i++) assert.equal(checkRateLimit('test:default'),true);
  assert.equal(checkRateLimit('test:default'),false);
  assert.equal(checkRateLimit('test:other'),true);
  for(let i=0;i<300;i++) assert.equal(checkSyncRateLimit('test:sync'),true);
  assert.equal(checkSyncRateLimit('test:sync'),false);
  now+=60000;
  assert.equal(checkRateLimit('test:default'),true);
  assert.equal(checkSyncRateLimit('test:sync'),true);
});
