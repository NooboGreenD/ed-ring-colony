import test from 'node:test';
import assert from 'node:assert/strict';
import {bundleFile} from './helpers/bundle.mjs';
test('retired mission endpoint cannot recreate old ranked accounts or bypass the galaxy world CAS',async()=>{
 const api=await import(await bundleFile({entry:'src/app/api/colonial-game/route.ts',stubs:{'next/server':`export const NextResponse={json:(body,init={})=>({body,status:init.status??200})};`}}));
 assert.equal(api.GET().status,410);assert.equal(api.POST().status,410);
});
