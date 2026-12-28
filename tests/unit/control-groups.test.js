import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnUnit } from '../../src/units/sim.js';
import { newSim, units } from '../helpers/sim.js';

async function setup() {
  const keydown = [];
  globalThis.window = { addEventListener: (t, f) => { if (t === 'keydown') keydown.push(f); }, removeEventListener() {} };
  const { createInput } = await import('../../src/input/index.js');
  const sim = newSim();
  sim.step();
  const canvas = { addEventListener() {}, removeEventListener() {} };
  const rc = { rts: { focus() {} } };
  createInput({ canvas, rc, sim, terrain: sim.terrain, settings: {}, hooks: {} });
  const press = (digit, ctrl = false) => keydown.forEach((f) => f({ code: `Digit${digit}`, ctrlKey: ctrl, target: null, preventDefault() {} }));
  return { sim, press };
}

test('control groups: assign, recall, replace, drop dead units, empty group keeps selection', async () => {
  const had = globalThis.window;
  try {
    const { sim, press } = await setup();
    const w = sim.world;
    const base = units(sim, 'p1').find((u) => u.hero);
    assert.ok(base, 'player has a unit');
    const [a, b, c] = [base.id, ...[4, 8].map((d) => spawnUnit(w, 'wren', 'p1', base.x + d, base.z + d).id)];

    // assign Ctrl+1 and recall with 1
    w.selection.ids = [a, b];
    press(1, true);
    assert.deepEqual(w.selection.groups['1'], [a, b]);
    w.selection.ids = [c];
    press(1);
    assert.deepEqual(w.selection.ids, [a, b]);

    // re-assigning replaces the group
    w.selection.ids = [c];
    press(1, true);
    assert.deepEqual(w.selection.groups['1'], [c]);
    w.selection.ids = [a];
    press(1);
    assert.deepEqual(w.selection.ids, [c]);

    // dead/removed units drop out silently
    w.selection.ids = [a, b];
    press(2, true);
    delete w.entities[a];
    w.selection.ids = [c];
    press(2);
    assert.deepEqual(w.selection.ids, [b]);

    // never-assigned or fully dead group: selection unchanged, no error
    w.selection.ids = [b];
    press(5);
    assert.deepEqual(w.selection.ids, [b]);
    w.selection.ids = [c];
    press(3, true);
    w.selection.ids = [b];
    press(3, true);
    delete w.entities[b];
    w.selection.ids = [c];
    press(3);
    assert.deepEqual(w.selection.ids, [c]);
  } finally {
    if (had === undefined) delete globalThis.window; else globalThis.window = had;
  }
});
