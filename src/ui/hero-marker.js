// Persistent nameplate over the player's hero (Maren), so she is easy to find in a crowd.
// View-only: projects her position every frame. Off screen, the plate sticks to the screen edge
// with an arrow; a click focuses the camera on her and selects her.
import * as THREE from 'three';
import { h } from './dom.js';
import { all } from '../world/world.js';
import { PLAYER } from '../core/contracts.js';
import { UNITS } from '../units/defs.js';

const EDGE = 28; // px kept free at the screen edge

export function createHeroMarker({ root, session, onPick }) {
  const label = h('span.hero-mark-name');
  const arrow = h('span.hero-mark-arrow', { text: '▼' });
  const el = h('button.hero-mark', { type: 'button', tabindex: -1, 'aria-label': 'Find your hero' }, [label, arrow]);
  el.hidden = true;
  root.append(el);
  const v = new THREE.Vector3();
  let heroId = null, shown = '';
  el.addEventListener('click', (ev) => { ev.stopPropagation(); if (heroId != null) onPick(heroId); });
  el.addEventListener('pointerdown', (ev) => ev.stopPropagation());

  function update() {
    const w = session.world;
    let hero = heroId != null ? w.entities[heroId] : null;
    if (!hero || hero.owner !== PLAYER || !hero.hero || hero.dead) {
      hero = all(w, 'unit').find((u) => u.owner === PLAYER && u.hero && !u.dead) || null;
      heroId = hero ? hero.id : null;
    }
    if (!hero) { el.hidden = true; return; }
    const name = (UNITS[hero.type] && UNITS[hero.type].name.split(' ')[0]) || 'Hero';
    if (name !== shown) { shown = name; label.textContent = name; }
    const rc = session.rc;
    const rect = rc.renderer.domElement.getBoundingClientRect();
    v.set(hero.x, session.sim.terrain.height(hero.x, hero.z) + 3.4, hero.z).project(rc.camera);
    const behind = v.z >= 1;
    let px = rect.left + (v.x * 0.5 + 0.5) * rect.width, py = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
    if (behind) { px = rect.left + rect.width / 2; py = rect.bottom; }
    const cx = Math.min(rect.right - EDGE, Math.max(rect.left + EDGE, px));
    const cy = Math.min(rect.bottom - EDGE, Math.max(rect.top + EDGE + 40, py));
    const off = behind || cx !== px || cy !== py;
    el.hidden = false;
    el.classList.toggle('off', off);
    el.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px) translate(-50%, ${off ? '-50%' : '-100%'})`;
  }

  return { update, dispose() { el.remove(); } };
}
