// Minimap: pre-rendered terrain + live buildings/units + camera view; click to move the camera.
import { all } from '../world/world.js';
import { PLAYER, RIVAL } from '../core/contracts.js';
import { RIVAL_COLOR } from '../rival/defs.js';
import { BUILDINGS } from '../buildings/defs.js';
import { computeSplat } from '../terrain/terrain-view.js';
import { EXPLORE_GRID, isExplored } from '../exploration/index.js';
import { CELL } from '../navigation/nav-grid.js';
import { h } from './dom.js';

const SIZE = 256; // drawn at native resolution, scaled down by CSS
const PING_MS = 6000; // how long an alert's ring stays on the minimap

export function createMinimap({ terrain, world, rts, onMoveOrder }) {
  const canvas = h('canvas.minimap-canvas', { width: SIZE, height: SIZE, 'aria-label': 'Minimap. Click to move the camera, right-click to send selected units.' });
  const base = document.createElement('canvas');
  base.width = SIZE; base.height = SIZE;
  const bctx = base.getContext('2d');
  const img = bctx.createImageData(SIZE, SIZE);
  const splat = computeSplat(terrain);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = -terrain.half + (i + 0.5) / SIZE * terrain.size, z = -terrain.half + (j + 0.5) / SIZE * terrain.size;
    const hgt = terrain.height(x, z);
    const ii = Math.round((x + terrain.half) / terrain.step), jj = Math.round((z + terrain.half) / terrain.step);
    const k = (jj * terrain.n + ii) * 4;
    let r = 96 * splat[k] + 140 * splat[k + 1] + 128 * splat[k + 2] + 120 * splat[k + 3];
    let g = 128 * splat[k] + 110 * splat[k + 1] + 126 * splat[k + 2] + 112 * splat[k + 3];
    let b = 64 * splat[k] + 80 * splat[k + 1] + 120 * splat[k + 2] + 90 * splat[k + 3];
    const shade = 0.92 + Math.min(0.25, hgt / 60);
    r *= shade; g *= shade; b *= shade;
    if (hgt < terrain.waterLevel - 0.05) { r = 40; g = 90; b = 108; }
    const o = (j * SIZE + i) * 4;
    img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
  }
  bctx.putImageData(img, 0, 0);
  const ctx = canvas.getContext('2d');
  const toPx = (x) => ((x + terrain.half) / terrain.size) * SIZE;
  const toW = (px) => (px / SIZE) * terrain.size - terrain.half;

  function pointer(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: toW(((ev.clientX - r.left) / r.width) * SIZE), z: toW(((ev.clientY - r.top) / r.height) * SIZE) };
  }
  let dragging = false;
  canvas.addEventListener('pointerdown', (ev) => {
    const p = pointer(ev);
    if (ev.button === 2) { if (onMoveOrder) onMoveOrder(p.x, p.z); return; }
    dragging = true; rts.focus(p.x, p.z);
  });
  canvas.addEventListener('pointermove', (ev) => { if (dragging) { const p = pointer(ev); rts.focus(p.x, p.z); } });
  window.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const shroudCanvas = document.createElement('canvas');
  shroudCanvas.width = shroudCanvas.height = EXPLORE_GRID;
  const shroudCtx = shroudCanvas.getContext('2d');
  { const img = shroudCtx.createImageData(EXPLORE_GRID, EXPLORE_GRID); for (let k = 0; k < img.data.length; k += 4) { img.data[k] = 30; img.data[k + 1] = 36; img.data[k + 2] = 46; } shroudCtx.putImageData(img, 0, 0); }
  let timer = 0;
  function draw() {
    const w = world();
    ctx.drawImage(base, 0, 0);
    const snow = (w.weather && w.weather.snow) || 0;
    if (snow > 0.01) { ctx.fillStyle = `rgba(226,233,242,${(snow * 0.72).toFixed(3)})`; ctx.fillRect(0, 0, SIZE, SIZE); }
    // unexplored land stays dark
    if (w.explored) {
      const img = shroudCtx.getImageData(0, 0, EXPLORE_GRID, EXPLORE_GRID);
      for (let k = 0; k < EXPLORE_GRID * EXPLORE_GRID; k++) img.data[k * 4 + 3] = (w.explored[k >>> 5] & (1 << (k & 31))) ? 0 : 190;
      shroudCtx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(shroudCanvas, 0, 0, SIZE, SIZE);
    }
    const seen = (e) => e.owner === PLAYER || isExplored(w, terrain.half, e.x, e.z);
    // stone roads: one pale square per 2 m cell
    if (w.roads && w.roads.cells.length) {
      const cw = Math.floor((terrain.half * 2) / CELL), px = Math.max(1.2, (CELL / terrain.size) * SIZE);
      ctx.fillStyle = '#cbbf9f';
      for (const k of w.roads.cells) ctx.fillRect(toPx(-terrain.half + ((k % cw) + 0.5) * CELL) - px / 2, toPx(-terrain.half + (((k / cw) | 0) + 0.5) * CELL) - px / 2, px, px);
    }
    for (const b of all(w, 'building')) {
      if (b.state === 'destroyed' || !seen(b)) continue;
      const r = Math.max(2.5, (BUILDINGS[b.type].radius / terrain.size) * SIZE * 1.3);
      ctx.fillStyle = b.owner === PLAYER ? (b.state === 'site' ? '#9fd6ec' : '#4fb0dc') : b.owner === 'p3' ? '#8fb85a' : b.owner === RIVAL ? RIVAL_COLOR : '#e0604a';
      ctx.fillRect(toPx(b.x) - r, toPx(b.z) - r, r * 2, r * 2);
    }
    for (const d of all(w, 'deposit')) {
      if (d.type === 'tree' || d.amount <= 0 || !seen(d)) continue;
      if (d.type === 'salt') { ctx.fillStyle = '#f4f4ec'; ctx.beginPath(); ctx.arc(toPx(d.x), toPx(d.z), 2.8, 0, Math.PI * 2); ctx.fill(); continue; }
      if (d.type === 'iron') { // iron: a bold rust dot with a light ring, easy to spot
        ctx.fillStyle = '#e07a3a'; ctx.beginPath(); ctx.arc(toPx(d.x), toPx(d.z), 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,230,200,0.9)'; ctx.lineWidth = 1; ctx.stroke();
        continue;
      }
      ctx.fillStyle = '#d8d6cc';
      ctx.fillRect(toPx(d.x) - 1.5, toPx(d.z) - 1.5, 3, 3);
    }
    for (const a of all(w, 'animal')) { if (!seen(a)) continue; ctx.fillStyle = '#b07a44'; ctx.fillRect(toPx(a.x) - 1, toPx(a.z) - 1, 2, 2); }
    for (const d of all(w, 'donkey')) { if (!seen(d)) continue; ctx.fillStyle = '#9a948c'; ctx.fillRect(toPx(d.x) - 1, toPx(d.z) - 1, 2, 2); }
    for (const s of all(w, 'settler')) { if (s.hidden || !seen(s)) continue; ctx.fillStyle = s.owner === RIVAL ? '#c9aef0' : '#efe6d2'; ctx.fillRect(toPx(s.x) - 0.8, toPx(s.z) - 0.8, 1.6, 1.6); }
    for (const u of all(w, 'unit')) {
      if (u.downed || !seen(u)) continue;
      ctx.fillStyle = u.hero ? '#ffd27a' : u.owner === PLAYER ? '#7fe0ff' : u.owner === 'p3' ? '#b4dc78' : u.owner === RIVAL ? '#b98cf0' : '#ff7a5a';
      const r = u.hero || u.commander ? 2.4 : 1.5;
      ctx.beginPath(); ctx.arc(toPx(u.x), toPx(u.z), r, 0, Math.PI * 2); ctx.fill();
      // hostile soldiers: a dark rim so they stand out on the terrain
      if (u.owner !== PLAYER && u.owner !== 'p3' && u.owner !== RIVAL) { ctx.strokeStyle = 'rgba(40,6,2,0.95)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(toPx(u.x), toPx(u.z), r + 1.2, 0, Math.PI * 2); ctx.stroke(); }
    }
    // alert pings: a ring that widens where the alert happened (wall-clock: the frame time is capped)
    const now = performance.now();
    for (let i = pings.length - 1; i >= 0; i--) {
      const pg = pings[i], age = (now - pg.t) / PING_MS;
      if (age >= 1) { pings.splice(i, 1); continue; }
      const still = document.documentElement.classList.contains('reduced-motion');
      const phase = still ? 0.5 : (age * 3) % 1;
      ctx.strokeStyle = pg.level === 'danger' ? `rgba(255,96,72,${(1 - phase) * 0.95})` : `rgba(255,200,90,${(1 - phase) * 0.9})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(toPx(pg.x), toPx(pg.z), 5 + phase * 16, 0, Math.PI * 2); ctx.stroke();
    }
    // camera footprint
    const st = rts.state;
    const reach = st.zoom * 0.9;
    const c = Math.cos(st.yaw), s = Math.sin(st.yaw);
    const corners = [[-reach, -reach * 0.9], [reach, -reach * 0.9], [reach * 0.55, reach * 0.35], [-reach * 0.55, reach * 0.35]].map(([dx, dz]) => [st.x + dx * c + dz * s, st.z - dx * s + dz * c]);
    ctx.strokeStyle = 'rgba(255,240,210,0.9)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    corners.forEach(([x, z], i) => { if (i === 0) ctx.moveTo(toPx(x), toPx(z)); else ctx.lineTo(toPx(x), toPx(z)); });
    ctx.closePath(); ctx.stroke();
  }

  const pings = [];
  return {
    el: canvas,
    /** Mark where an alert happened (danger red, warn amber). */
    ping(x, z, level = 'danger') {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      // only on land you have seen: a ping never shows more than the map already does
      const w = world();
      if (w.explored && !isExplored(w, terrain.half, x, z)) return;
      // one ring per place: a repeated alert renews it
      const near = pings.find((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 64);
      if (near) { near.t = performance.now(); near.level = level; return; }
      pings.push({ x, z, level, t: performance.now() });
      if (pings.length > 6) pings.shift();
    },
    update(dt) { timer += dt; if (timer > 0.25) { timer = 0; draw(); } },
    draw,
  };
}
