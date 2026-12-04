import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  POLITICAL_BRANCHES,
  POLITICAL_NODES,
  politicalNodePosition,
} from '../../src/lib/colonialPoliticsCatalog.ts';
import {
  PARLIAMENT,
  parliamentSection,
  parliamentSeat,
} from '../../src/lib/colonialParliamentLayout.ts';

test('all 420 reforms sit above their own section and terrace, without overlapping badges', () => {
  assert.equal(POLITICAL_BRANCHES.length, PARLIAMENT.sections);
  const positions = POLITICAL_NODES.map((n) => {
    const section = POLITICAL_BRANCHES.findIndex((b) => b.id === n.branch);
    const bounds = parliamentSection(section);
    const seat = parliamentSeat(section, n.program, n.tier);
    const pos = politicalNodePosition(n);
    assert.ok(seat.angle > bounds.start && seat.angle < bounds.end, n.id);
    assert.ok(seat.radius > PARLIAMENT.innerRadius + (n.tier - 1) * PARLIAMENT.rowDepth);
    assert.ok(seat.radius < PARLIAMENT.innerRadius + n.tier * PARLIAMENT.rowDepth);
    assert.ok(pos[1] > seat.floor + 3, n.id);
    assert.equal(pos[0], seat.x);
    assert.equal(pos[2], seat.z);
    return pos;
  });
  for (let i = 0; i < positions.length; i++)
    for (let j = i + 1; j < positions.length; j++) {
      const a = positions[i],
        b = positions[j];
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 2.1, `${i}/${j}`);
    }
});

test('twelve independent boxes form a horseshoe with aisles and an open podium approach', () => {
  for (let i = 0; i < PARLIAMENT.sections; i++) {
    const s = parliamentSection(i);
    if (i) assert.ok(s.start > parliamentSection(i - 1).end);
    assert.ok(s.end > s.start);
    const mirror = parliamentSeat(11 - i, 6, 1),
      seat = parliamentSeat(i, 0, 1);
    assert.ok(Math.abs(mirror.x + seat.x) < 1e-10);
    assert.ok(Math.abs(mirror.z - seat.z) < 1e-10);
  }
  assert.ok(PARLIAMENT.sweep < 2 * Math.PI);
});

test('parliament scenery uses shared instanced furniture, non-interactive surfaces and disposal', () => {
  const chamber = readFileSync('src/components/ColonialGame/ParliamentChamber.tsx', 'utf8');
  const scene = readFileSync('src/components/ColonialGame/PoliticsScene.tsx', 'utf8');
  assert.match(chamber, /instancedMesh/);
  assert.match(chamber, /box\.dispose\(\)/);
  assert.match(chamber, /data-parliament-section/);
  assert.match(chamber, /raycast=\{ignorePointer\}/);
  assert.doesNotMatch(chamber, /useFrame|fetch\(|onClick|onPointerOver/);
  assert.match(scene, /frameloop="demand"/);
  assert.match(scene, /maxPolarAngle=\{Math.PI \* 0.48\}/);
  assert.match(scene, /size.width \/ size.height/);
});
