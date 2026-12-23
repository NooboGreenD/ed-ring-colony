import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { bundleFile } from './helpers/bundle.mjs';
const bundle = await bundleFile({
  entrySource: `export {useVisitedSystems} from '@/hooks/useVisitedSystems'; export {state} from '@/lib/supabaseClient';`,
  external: ['react'],
  stubs: {
    '@/lib/supabaseClient': `
export const state={session:{user:{id:'A'}},callback:null,fetch:null};
export const supabase={auth:{getSession:async()=>({data:{session:state.session}}),onAuthStateChange:callback=>{state.callback=callback;return {data:{subscription:{unsubscribe(){state.callback=null}}}}}}};
export const authFetch=(...args)=>state.fetch(...args);
`,
  },
});
const mod = await import(bundle);
const point = (name) => ({
  key: name.toLowerCase(),
  name,
  x: 1,
  y: 2,
  z: 3,
  lastVisitedAt: '2025-01-01',
});
const response = (systems, next = null) => ({
  ok: true,
  status: 200,
  json: async () => ({ systems, next }),
});
test('lazy owner-only layer pages completely; logout/account change clears private data and blocks late responses', async () => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'https://example.test',
  });
  const prev = {
    window: global.window,
    document: global.document,
    IS_REACT_ACT_ENVIRONMENT: global.IS_REACT_ACT_ENVIRONMENT,
  };
  global.window = dom.window;
  global.document = dom.window.document;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById('root'));
  let layer;
  let active = false;
  const calls = [];
  let resolveLate;
  function Harness() {
    layer = mod.useVisitedSystems(active);
    return null;
  }
  const render = async () =>
    act(async () => {
      root.render(React.createElement(Harness));
    });
  const flush = async () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  try {
    mod.state.fetch = async (url) => {
      calls.push(url);
      return url.includes('?after=')
        ? response([point('Mine Last')])
        : response(
            Array.from({ length: 1000 }, (_, i) => point('Mine ' + i)),
            'cursor',
          );
    };
    await render();
    await flush();
    assert.equal(calls.length, 0, 'unopened layer does not fetch');
    active = true;
    await render();
    await flush();
    assert.equal(calls.length, 2);
    assert.equal(layer.systems.length, 1001);
    await act(async () => layer.select(layer.systems[0]));
    assert.ok(layer.selected);
    mod.state.fetch = () =>
      new Promise((resolve) => {
        resolveLate = resolve;
      });
    await act(async () => layer.refresh());
    assert.equal(layer.status, 'loading');
    await act(async () => mod.state.callback('SIGNED_OUT', null));
    assert.equal(layer.systems.length, 0);
    assert.equal(layer.selected, null);
    assert.equal(layer.focusRequest, null);
    assert.equal(layer.status, 'unauthorized');
    await act(async () => resolveLate(response([point('Old Private Data')])));
    assert.equal(layer.systems.length, 0);
    mod.state.fetch = async () => response([point('Only B')]);
    await act(async () =>
      mod.state.callback('SIGNED_IN', { user: { id: 'B' } }),
    );
    await flush();
    assert.deepEqual(
      layer.systems.map((p) => p.name),
      ['Only B'],
    );
    await act(async () =>
      mod.state.callback('TOKEN_REFRESHED', { user: { id: 'B' } }),
    );
    assert.equal(layer.systems.length, 1);
    mod.state.fetch = async () => ({ ok: false, status: 401 });
    await act(async () => layer.refresh());
    await flush();
    assert.equal(layer.status, 'unauthorized');
    assert.equal(layer.systems.length, 0);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    Object.assign(global, prev);
  }
});
