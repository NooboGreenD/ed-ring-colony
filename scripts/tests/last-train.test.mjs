import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SAVE_KEY,
  CASE_ID,
  rooms,
  suspects,
  deductions,
  allClues,
  newGame,
  inspect,
  interview,
  connect,
  accuse,
  restore,
  evidence,
} from '../../src/lib/last-train/case.ts';

const started = () => ({ ...newGame(), started: true });
const complete = () => {
  let state = started();
  for (const clue of allClues) state = inspect(state, clue.id);
  for (const person of suspects) {
    state = interview(state, person.statement);
    state = interview(state, person.followup.id);
  }
  for (const d of deductions) state = connect(state, d.id, [...d.pair]);
  return state;
};

test('case has twelve unique discoverable clues, three suspects and three attainable deductions', () => {
  assert.equal(rooms.length, 4);
  assert.equal(allClues.length, 12);
  assert.equal(new Set(allClues.map((c) => c.id)).size, 12);
  const state = complete();
  assert.equal(state.clues.length, 12);
  assert.equal(state.statements.length, 6);
  assert.equal(state.deductions.length, 3);
  assert.equal(evidence(state).length, 18);
  assert.match(SAVE_KEY, /last-train/);
});

test('new game creates independent arrays and no timed/resource mechanics', () => {
  const a = newGame(),
    b = newGame();
  a.clues.push('tea');
  assert.deepEqual(b.clues, []);
  assert.equal(b.started, false);
  assert.equal(b.solved, false);
  assert.deepEqual(
    Object.keys(b).sort(),
    [
      'version',
      'caseId',
      'started',
      'room',
      'clues',
      'statements',
      'deductions',
      'notes',
      'solved',
    ].sort(),
  );
});

test('inspection is immutable, validates IDs, requires start and is idempotent', () => {
  const initial = newGame();
  assert.equal(inspect(initial, 'tea'), initial);
  const state = started();
  assert.equal(inspect(state, 'unknown'), state);
  const next = inspect(state, 'tea');
  assert.deepEqual(state.clues, []);
  assert.deepEqual(next.clues, ['tea']);
  assert.equal(inspect(next, 'tea'), next);
});

test('conditional questions require the initial interview and relevant discovery', () => {
  for (const p of suspects) {
    const state = started();
    assert.equal(interview(state, p.followup.id), state);
    const heard = interview(state, p.statement);
    assert.equal(interview(heard, p.followup.id), heard);
    const found = inspect(state, p.followup.requires);
    assert.equal(interview(found, p.followup.id), found);
    const next = interview(inspect(heard, p.followup.requires), p.followup.id);
    assert.deepEqual(next.statements, [p.statement, p.followup.id]);
    assert.equal(interview(next, p.followup.id), next);
  }
  const state = started();
  assert.equal(interview(state, 'nonexistent'), state);
  const initial = newGame();
  assert.equal(interview(initial, suspects[0].statement), initial);
});

for (const d of deductions) {
  test(`deduction ${d.id} requires exactly its two owned facts, in either order`, () => {
    const state = started();
    assert.equal(connect(state, d.id, [...d.pair]), state);
    let owned = state;
    for (const clue of allClues) owned = inspect(owned, clue.id);
    for (const p of suspects) owned = interview(owned, p.statement);
    for (const pair of [
      [],
      [d.pair[0]],
      [d.pair[0], d.pair[0]],
      [...d.pair, 'folder'],
      ['window', 'folder'],
    ])
      assert.equal(connect(owned, d.id, pair), owned);
    const next = connect(owned, d.id, [...d.pair].reverse());
    assert.ok(next.deductions.includes(d.id));
    assert.equal(connect(next, d.id, [...d.pair]), next);
    assert.deepEqual(owned.deductions, []);
  });
}

test('accusation is gated by proven deductions, not simply finding all clues', () => {
  let state = started();
  for (const clue of allClues) state = inspect(state, clue.id);
  const result = accuse(state, 'kramer', 'silence', ['folder', 'tea', 'ledger']);
  assert.equal(result.ok, false);
  assert.equal(result.state, state);
});

test('wrong suspect, theory and redundant/unowned exhibits never end or erase the case', () => {
  const state = complete();
  for (const [suspect, theory, proof] of [
    ['anna', 'silence', ['folder', 'tea', 'ledger']],
    ['levin', 'revenge', ['folder', 'tea', 'ledger']],
    ['kramer', 'escape', ['folder', 'tea', 'ledger']],
    ['kramer', 'unknown', ['folder', 'tea', 'ledger']],
    ['kramer', 'silence', ['folder', 'carbon', 'tea']],
    ['kramer', 'silence', ['folder', 'tea', 'unknown']],
    ['kramer', 'silence', ['folder', 'tea', 'tea']],
    ['kramer', 'silence', ['folder', 'tea']],
    ['kramer', 'silence', ['folder', 'tea', 'ledger', 'button']],
  ]) {
    const result = accuse(state, suspect, theory, proof);
    assert.equal(result.ok, false);
    assert.equal(result.state, state);
    assert.ok(result.message);
  }
});

test('all eight valid motive/method/access exhibit combinations can solve the case', () => {
  const state = complete();
  for (const motive of ['folder', 'carbon'])
    for (const method of ['tea', 'cabinet'])
      for (const access of ['ledger', 'button']) {
        const result = accuse(state, 'kramer', 'silence', [motive, method, access]);
        assert.equal(result.ok, true);
        assert.equal(result.state.solved, true);
        assert.equal(state.solved, false);
        assert.equal(inspect(result.state, 'window'), result.state);
        assert.equal(interview(result.state, 'anna-copy'), result.state);
        assert.equal(connect(result.state, 'lie', [...deductions[0].pair]), result.state);
        assert.equal(accuse(result.state, 'anna', 'revenge', []).state, result.state);
      }
});

test('browser save round-trips partial and solved states without automatic replay or reset', () => {
  for (const initial of [
    newGame(),
    inspect(started(), 'tea'),
    complete(),
    accuse(complete(), 'kramer', 'silence', ['folder', 'tea', 'ledger']).state,
  ]) {
    initial.notes = 'Проверить время. <script>not executable</script>';
    initial.room = 'service';
    const saved = restore(JSON.stringify(initial));
    assert.equal(saved.invalid, false);
    assert.deepEqual(saved.state, initial);
  }
});

test('missing save is a fresh game; malformed or future save is reported for preservation', () => {
  assert.equal(restore(null).invalid, false);
  for (const raw of [
    '',
    '{',
    'null',
    '[]',
    'false',
    JSON.stringify({ ...newGame(), version: 2 }),
    JSON.stringify({ ...newGame(), caseId: 'other' }),
    JSON.stringify({ ...newGame(), clues: null }),
    JSON.stringify({ ...newGame(), notes: 12 }),
    JSON.stringify({ ...newGame(), started: 'true' }),
    JSON.stringify({ ...newGame(), room: '__proto__' }),
    JSON.stringify({ ...newGame(), statements: [12] }),
    JSON.stringify({ ...newGame(), clues: Array(51).fill('tea') }),
  ]) {
    const saved = restore(raw);
    assert.equal(saved.invalid, true, raw);
    assert.deepEqual(saved.state, newGame());
  }
});

test('restore discards forged unknown facts, unsupported deductions and false solved flags', () => {
  const forged = {
    ...started(),
    clues: ['tea', 'tea', '__proto__'],
    statements: ['kramer-tea', 'unknown'],
    deductions: ['lie', 'method', 'access'],
    solved: true,
    notes: 'x'.repeat(5000),
  };
  const { state, invalid } = restore(JSON.stringify(forged));
  assert.equal(invalid, false);
  assert.deepEqual(state.clues, ['tea']);
  assert.deepEqual(state.statements, []);
  assert.deepEqual(state.deductions, []);
  assert.equal(state.solved, false);
  assert.equal(state.notes.length, 3000);
  assert.equal(state.caseId, CASE_ID);
});

test('restore handles follow-up statements saved out of order', () => {
  const state = complete();
  const restored = restore(
    JSON.stringify({ ...state, statements: [...state.statements].reverse() }),
  ).state;
  assert.deepEqual([...restored.statements].sort(), [...state.statements].sort());
  assert.deepEqual(restored.deductions, state.deductions);
});

test('game imports no galaxy/account/network engine and catalogue does not import the game renderer', () => {
  for (const file of ['src/lib/last-train/case.ts', 'src/components/LastTrain/LastTrain.tsx']) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /supabase|GalaxyGame|fetch\(|setInterval\(|Math\.random\(/);
  }
  const page = readFileSync('src/app/mini-games/page.tsx', 'utf8');
  assert.doesNotMatch(page, /import .*LastTrain/);
  assert.match(page, /href="\/LastTrain" prefetch=\{false\}/);
});
