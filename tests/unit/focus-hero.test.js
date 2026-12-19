import { test } from 'node:test';
import assert from 'node:assert/strict';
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
