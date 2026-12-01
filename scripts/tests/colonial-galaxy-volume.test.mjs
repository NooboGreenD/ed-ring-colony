import test from 'node:test';
import assert from 'node:assert/strict';
import { GALAXY } from '../../src/lib/colonialGalaxyMap.ts';
import {
  FOG_HALF_SIZE, FOG_HALF_HEIGHT, GALAXY_HALF_HEIGHT, DUST_VOLUMES,
  FOG_STEPS, DUST_STEPS, galaxyStarSprite, galaxyVolumeNoise,
  NOISE_WIDTH, NOISE_HEIGHT, NOISE_TILE, volumeRaySegment,
} from '../../src/lib/colonialGalaxyVolume.ts';

test('fog spans the complete star disk and core bulge; dust has real vertical extent', () => {
  assert.ok(FOG_HALF_HEIGHT > GALAXY_HALF_HEIGHT);
  assert.ok(FOG_HALF_SIZE[1] >= 12);
  assert.ok(GALAXY.every((s) => Math.abs(s.height) < FOG_HALF_HEIGHT));
  assert.equal(DUST_VOLUMES.length, 22);
  assert.ok(new Set(DUST_VOLUMES.map((v) => v.center[1].toFixed(3))).size > 10);
  for (const cloud of DUST_VOLUMES) {
    assert.ok(cloud.halfSize.every((v) => v > 0));
    assert.ok(cloud.halfSize[1] >= 3, 'not a planar billboard or point');
    assert.ok(Math.abs(cloud.center[1]) + cloud.halfSize[1] < FOG_HALF_HEIGHT);
  }
  assert.equal(FOG_STEPS, 32);
  assert.equal(DUST_STEPS, 16);
});
test('star sprite is radial with transparent corners/border and a luminous core', () => {
  const size = 64, pixels = galaxyStarSprite(size);
  const alpha = (x,y) => pixels[(y*size+x)*4+3];
  assert.equal(pixels.length, size*size*4);
  assert.equal(alpha(31,31), 255);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    assert.equal(alpha(x,y),alpha(size-1-x,y));
    assert.equal(alpha(x,y),alpha(y,x));
    const r=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1);
    if(r>=1 || x===0 || y===0 || x===size-1 || y===size-1) assert.equal(alpha(x,y),0);
  }
  assert.ok(alpha(44,31)>alpha(56,31));
  assert.ok(alpha(56,31)>0);
  assert.deepEqual(pixels,galaxyStarSprite(size));
});
test('3D density noise is deterministic, nonuniform and wraps across every slice gutter', () => {
  const pixels=galaxyVolumeNoise();
  assert.equal(pixels.length,NOISE_WIDTH*NOISE_HEIGHT*4);
  assert.deepEqual(pixels,galaxyVolumeNoise());
  assert.ok(new Set(pixels.filter((_,i)=>i%4===0)).size>200);
  const value=(z,x,y)=>pixels[((Math.floor(z/8)*NOISE_TILE+y)*NOISE_WIDTH+z%8*NOISE_TILE+x)*4];
  for(let z=0;z<32;z++) for(let i=0;i<NOISE_TILE;i++) {
    assert.equal(value(z,0,i),value(z,32,i));
    assert.equal(value(z,1,i),value(z,33,i));
    assert.equal(value(z,i,0),value(z,i,32));
    assert.equal(value(z,i,1),value(z,i,33));
  }
});
test('volume rays integrate entry to exit from above, edge-on and inside, never the back-facing empty ray', () => {
  assert.deepEqual(volumeRaySegment([0,3,0],[0,-1,0]),[2,4]);
  assert.deepEqual(volumeRaySegment([3,0,0],[-1,0,0]),[2,4]);
  assert.deepEqual(volumeRaySegment([0,0,0],[1,0,0]),[0,1]);
  assert.deepEqual(volumeRaySegment([0,.5,0],[0,-1,0]),[0,1.5]);
  assert.equal(volumeRaySegment([0,3,0],[0,1,0]),null);
  assert.equal(volumeRaySegment([3,3,0],[-1,0,0]),null);
  assert.equal(volumeRaySegment([0,0,0],[0,0,0]),null);
});
