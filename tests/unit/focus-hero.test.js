import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnUnit } from '../../src/units/sim.js';
import { newSim, units } from '../helpers/sim.js';
import { DEFAULT_BINDINGS, BINDING_LABELS, keyLabel } from '../../src/input/bindings.js';

test('hero shortcut: free key, labelled in the help, no duplicate binding', () => {
  assert.equal(DEFAULT_BINDINGS.focusHero, 'KeyM');
  assert.ok(BINDING_LABELS.focusHero);
  assert.equal(keyLabel(DEFAULT_BINDINGS.focusHero), 'M');
  const codes = Object.values(DEFAULT_BINDINGS);
  assert.equal(new Set(codes).size, codes.length, 'every default key is used once');
});

test('hero shortcut selects Maren and moves the camera only (view, no simulation change)', async () => {
  const keydown = [];
  const had = { window: globalThis.window };
  globalThis.window = { addEventListener: (t, f) => { if (t === 'keydown') keydown.push(f); }, removeEventListener() {} };
  try {
    const { createInput } = await import('../../src/input/index.js');
    const sim = newSim();
    sim.step();
    const hero = units(sim, 'p1').find((u) => u.hero);
    assert.ok(hero, 'player has a hero');
    const focused = [];
    const rc = { rts: { focus: (x, z) => focused.push([x, z]) } };
    const canvas = { addEventListener() {}, removeEventListener() {} };
    createInput({ canvas, rc, sim, terrain: sim.terrain, settings: {}, hooks: {} });
    sim.world.selection.ids = [];
    const tick = sim.world.tick;
    keydown.forEach((f) => f({ code: 'KeyM', target: null, preventDefault() {} }));
    assert.deepEqual(sim.world.selection.ids, [hero.id]);
    assert.deepEqual(focused, [[hero.x, hero.z]]);
    assert.equal(sim.world.tick, tick, 'simulation untouched');
  } finally {
    if (had.window === undefined) delete globalThis.window; else globalThis.window = had.window;
  }
});

test('hero shortcut cycles Maren -> Wren -> Maren; a single hero keeps working', async () => {
  const keydown = [];
  const had = { window: globalThis.window };
  globalThis.window = { addEventListener: (t, f) => { if (t === 'keydown') keydown.push(f); }, removeEventListener() {} };
  try {
    const { createInput } = await import('../../src/input/index.js');
    const sim = newSim();
    sim.step();
    const maren = units(sim, 'p1').find((u) => u.type === 'maren');
    const focused = [];
    const rc = { rts: { focus: (x, z) => focused.push([x, z]) } };
    const canvas = { addEventListener() {}, removeEventListener() {} };
    createInput({ canvas, rc, sim, terrain: sim.terrain, settings: {}, hooks: {} });
    const press = () => keydown.forEach((f) => f({ code: 'KeyM', target: null, preventDefault() {} }));
    const tick = sim.world.tick;
    // one hero only: M selects her every time, no error
    press(); press();
    assert.deepEqual(sim.world.selection.ids, [maren.id]);
    assert.equal(focused.length, 2);
    // Wren joins: order is Maren, Wren, Maren
    const wren = spawnUnit(sim.world, 'wren', 'p1', maren.x + 4, maren.z + 4);
    assert.ok(wren, 'Wren spawned');
    focused.length = 0;
    const seen = [];
    for (let i = 0; i < 3; i++) { press(); seen.push(sim.world.selection.ids[0]); }
    assert.deepEqual(seen, [wren.id, maren.id, wren.id].slice(0, 3).map((id, i) => (i % 2 === 0 ? wren.id : maren.id)));
    assert.deepEqual(focused[1], [maren.x, maren.z]);
    assert.deepEqual(focused[0], [wren.x, wren.z]);
    assert.equal(sim.world.tick, tick, 'simulation untouched');
  } finally {
    if (had.window === undefined) delete globalThis.window; else globalThis.window = had.window;
  }
});
