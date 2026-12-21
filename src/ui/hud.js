// In-game HUD (semantic HTML over the canvas): resources, population, stability,
// clock, objectives + tutorial hints, dialogue, alerts, selection panel, command grid,
// minimap, tooltips, placement banner, toasts.
import { h, icon, portrait, osricAvatar, clear, setText, fmtTime } from './dom.js';
import { portraitKey } from './portraits.js';
import { seasonAt } from '../weather/index.js';
import { paydayForecast, TAX_LEVELS, HIRE_COST, RATIONS, FEAST, censusOf, HAND, handsOf, handsCap, motivationParts, unemployedOf, commuteOf, COMMUTE, asleepCount, BREAD_PORTIONS, mealsInStock } from '../population/index.js';
import { POI_INFO, TRADES, poiName, priceOf } from '../pois/index.js';
import { createMinimap } from './minimap.js';
import { createFloaters } from './floaters.js';
import { createHeroMarker } from './hero-marker.js';
import { all } from '../world/world.js';
import { PLAYER, EV, RESOURCES, RIVAL } from '../core/contracts.js';
import { rivalOf } from '../rival/defs.js';
import { BUILDINGS, UPGRADES, nextUpgrade, levelOf, displayName, upgradeBonus, slotsOf, attackOf } from '../buildings/defs.js';
import { UNITS, RECRUITABLE, COUNTERS } from '../units/defs.js';
import { TECHS, TECH_ORDER } from '../technology/defs.js';
import { researchBlocker } from '../technology/index.js';
import { buildCost, upgradeBlocker, canMove, canPrioritise, priorityCap } from '../construction/index.js';
import { canAfford } from '../economy/stock.js';
import { autoGatherRules } from '../economy/index.js';
import { ABILITIES, heroAbilities } from '../heroes/index.js';
import { STALL_TEXT, WORK, missingInputs } from '../production/index.js';
import { scenarioOf } from '../missions/index.js';
import { aiSettings } from '../ai/index.js';
import { RANKS, rankOf } from '../combat/index.js';
import { BRIGANDS, relation, stance, TRUCE, GIFT, PEACE, WAR_AT, ALLY_AT } from '../diplomacy/index.js';
import { keyLabel, DEFAULT_BINDINGS, BINDING_LABELS } from '../input/bindings.js';
import { enemyFaction } from '../ai/factions.js';
import { BUILD_TABS, buildTabOf } from './build-tabs.js';
import { economyOverview } from '../economy/overview.js';
import { nextTip } from './tips.js';
import { saveSettings } from '../app/settings.js';
import { ROADS, roadCellCost, donkeysFor, donkeyFodder, donkeyWage } from '../transport/defs.js';

const RES_NAMES = { timber: 'Timber', stone: 'Stone', iron: 'Iron', provisions: 'Provisions', taler: 'Taler', flour: 'Flour', bread: 'Bread', tools: 'Tools' };
const RES_TIPS = {
  flour: 'Flour in the Keep store, ground by a Windmill. The Bakery bakes it into bread.',
  bread: 'Bread in the Keep store, from a Bakery. Eaten after hot meals and before plain provisions: one loaf feeds two, and bread lifts motivation.',
  tools: 'Tools in the Keep store, forged at a Smithy. Needed for the third level of every workshop.',
};
// goods of the longer chains show in the ribbon only once the settlement has them
const CHAIN_GOODS = { flour: 'mill', bread: 'bakery', tools: 'smithy' };
const CLS_NAMES = { melee: 'Melee', ranged: 'Ranged', defensive: 'Defensive', hero: 'Hero', commander: 'Commander', siege: 'Siege engine' };
const JOB_NAMES = { forester: 'Forester', quarrier: 'Quarrier', farmer: 'Farmer', miner: 'Miner', hunter: 'Hunter', fisher: 'Fisher', salter: 'Salter', cook: 'Cook', miller: 'Miller', baker: 'Baker', smith: 'Smith' };

/**
 * Bring `target` in line with freshly rendered `fresh` children, replacing only the nodes that
 * changed: a button whose state flips does not rebuild (and flicker) the whole panel, and the
 * one under the pointer keeps its hover. `full` swaps everything (new selection: new handlers).
 */
function patchChildren(target, fresh, full) {
  const next = [...fresh.children];
  if (full || target.children.length !== next.length) { clear(target); target.append(...next); return; }
  for (let i = 0; i < next.length; i++) {
    const cur = target.children[i];
    if (!cur.isEqualNode(next[i])) target.replaceChild(next[i], cur);
  }
}

/** A cost as icons and numbers; with `have` (the store), what is missing shows in red. */
function costRow(cost, have = null) {
  const row = h('span.cost');
  for (const r of RESOURCES) if (cost[r]) row.append(h(`span.cost-item${have && (have[r] || 0) < cost[r] ? '.lack' : ''}`, {}, [icon(r, 'icon icon-xs'), String(cost[r])]));
  return row;
}


export function createHud({ root, session, input, settings, actions, tips = true }) {
  const sim = session.sim;
  const world = () => sim.world;
  const bus = sim.bus;
  const unsub = [];
  const bindings = () => ({ ...DEFAULT_BINDINGS, ...(settings.bindings || {}) });

  const hud = h('div.hud', { role: 'region', 'aria-label': 'Game interface' });
  root.append(hud);
  // "+4 timber" rising from workplaces as batches are finished
  const floaters = createFloaters({ root: hud, session });
  // a permanent nameplate over the hero; a click jumps the camera to her and selects her
  const heroMark = createHeroMarker({ root: hud, session, onPick: (id) => { const u = world().entities[id]; if (u) { session.rc.rts.focus(u.x, u.z); input.setSelection([id]); } } });

  // --- top-left: resource ribbon -------------------------------------------------
  const resEls = {};
  const ribbon = h('div.ribbon.panel', { role: 'group', 'aria-label': 'Stores' });
  // flour, bread and tools sit in a second row under the stores (the top row is full at 1280 px)
  const goodsRibbon = h('div.ribbon.goods-ribbon.panel', { role: 'group', 'aria-label': 'Workshop goods' });
  goodsRibbon.hidden = true;
  for (const r of RESOURCES) {
    const val = h('span.res-val', { text: '0' });
    const rate = h('span.res-rate', { text: '' });
    const el = h('div.res', { 'data-tip': `${RES_TIPS[r] || `${RES_NAMES[r]} in the Keep store.`} Small number: change over the last minute.`, tabindex: 0 }, [icon(r), h('div.res-text', {}, [val, rate])]);
    if (CHAIN_GOODS[r]) el.hidden = true;
    resEls[r] = { val, rate, el };
    el.addEventListener('click', () => toggleEconomy(true));
    (CHAIN_GOODS[r] ? goodsRibbon : ribbon).append(el);
  }
  const popVal = h('span.res-val', { text: '0/0' });
  const idleVal = h('span.res-rate', { text: '' });
  const popEl = h('div.res', { 'data-tip-title': 'Your people', 'data-tip': 'People / housing. Build Cottages for more housing. Idle = labourers free to haul and build.', tabindex: 0 }, [icon('pop'), h('div.res-text', {}, [popVal, idleVal])]);
  const stabBar = h('div.meter-fill');
  const stabEl = h('div.res.stab', { 'data-tip-title': 'Motivation', 'data-tip': 'Motivated townsfolk work faster. Below 30 no newcomers arrive; below 15 settlers start to leave.', tabindex: 0 }, [icon('stability'), h('div.res-text', {}, [h('span.res-rate.res-label', { text: 'Motivation' }), h('div.meter', {}, [stabBar])])]);
  let motTip = '';
  ribbon.append(popEl, stabEl);
  hud.append(ribbon, goodsRibbon);

  // --- people: census panel (click the population) --------------------------------------
  const peopleBody = h('div.people-body');
  const peoplePanel = h('section.people-panel.panel', { 'aria-label': 'Your people' }, [
    h('div.people-head', {}, [h('h2', { text: 'Your people' }), h('button.btn-ghost.people-close', { type: 'button', 'aria-label': 'Close', text: '×' })]),
    peopleBody,
  ]);
  peoplePanel.hidden = true;
  peoplePanel.querySelector('.people-close').addEventListener('click', () => { peoplePanel.hidden = true; });
  popEl.setAttribute('role', 'button');
  popEl.addEventListener('click', () => { peoplePanel.hidden = !peoplePanel.hidden; renderPeople(); });
  hud.append(peoplePanel);
  const CENSUS_ROWS = [
    ['building', 'hammer', 'Building'], ['carrying', 'provisions', 'Carrying goods'], ['repairing', 'hammer', 'Repairing'], ['gathering', 'tree', 'Gathering by hand'],
    ['idle', 'idle', 'Idle'], ['asleep', 'moon', 'Asleep'], ['arriving', 'settler', 'Arriving'], ['training', 'barracks', 'Going to train'], ['fleeing', 'alertDanger', 'Fleeing'],
  ];
  const JOB_ICONS = { forester: 'lodge', quarrier: 'quarry', farmer: 'farm', miner: 'mine', hunter: 'hunter', fisher: 'fisher', salter: 'saltworks', cook: 'canteen', miller: 'mill', baker: 'bakery', smith: 'smithy' };
  function censusLines(c) {
    const lines = [];
    for (const [k, , label] of CENSUS_ROWS) if (c[k]) lines.push(`${c[k]} ${label.toLowerCase()}`);
    for (const j in c.jobs) lines.push(`${c.jobs[j]} ${JOB_NAMES[j].toLowerCase()}${c.jobs[j] > 1 ? 's' : ''}`);
    if (c.soldierCount) lines.push(`${c.soldierCount} soldier${c.soldierCount > 1 ? 's' : ''}`);
    return lines;
  }
  function renderPeople() {
    if (peoplePanel.hidden) return;
    const c = censusOf(world(), PLAYER);
    const total = Math.max(1, c.people + c.soldierCount);
    const row = (ic, label, n) => h('div.people-row', {}, [icon(ic, 'icon icon-sm'), h('span.people-label', { text: label }), h('span.people-n', { text: String(n) }), h('div.people-bar', {}, [h('div', { style: { width: `${Math.round((n / total) * 100)}%` } })])]);
    clear(peopleBody);
    peopleBody.append(h('h3', { text: `Labourers (${c.labourers})` }));
    for (const [k, ic, label] of CENSUS_ROWS) if (c[k]) peopleBody.append(row(ic, label, c[k]));
    peopleBody.append(h('h3', { text: 'Workers' }));
    const jobs = Object.keys(c.jobs);
    if (!jobs.length) peopleBody.append(h('p.muted', { text: 'No workplaces staffed yet.' }));
    for (const j of jobs) peopleBody.append(row(JOB_ICONS[j] || 'settler', `${JOB_NAMES[j]}s`, c.jobs[j]));
    peopleBody.append(h('h3', { text: `Soldiers (${c.soldierCount})` }));
    if (!c.soldierCount) peopleBody.append(h('p.muted', { text: 'No soldiers yet — build a Barracks.' }));
    for (const t in c.soldiers) peopleBody.append(row(t, `${UNITS[t].name}s`, c.soldiers[t]));
  }
  const GLOSSARY = [
    ['Townsfolk', 'Everyone who lives in your Cottages. They come when there is a free bed, food and a burning hearth.'],
    ['Workers', 'Townsfolk with a workplace (forester, farmer, miner …). A free settler takes a job by itself.'],
    ['Labourers', 'Everyone without a workplace. They are your carriers: they bring goods to the store and materials to building sites, and they build.'],
    ['Hearthhands', 'Labourers you hire at the Keep for Taler. They sleep in the Keep, need no house and are paid each payday, but never take a workplace or become soldiers.'],
    ['Soldiers', 'Trained at the Barracks, each from one free settler, who leaves the workforce for good.'],
    ['Pack donkeys', 'Kept at a Donkey Stable: they carry goods like labourers, twice the load, but eat and want a wage.'],
  ];
  // who is who: the words the game uses for its people (built once: the list above it refreshes)
  peoplePanel.append(h('details.people-gloss', {}, [h('summary', { text: 'Who is who?' }), h('dl', {}, GLOSSARY.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]))]));

  // --- advisor: Osric reports the mood of the people and what is needed -------------------
  // Osric is a character, not a status line: an animated bust (breathes, blinks, talks while his
  // words appear), a speech bubble, a clear role, a badge when the advice is urgent, and a
  // "next advice" affordance.
  // the typed text is decoration (aria-hidden); screen readers get the whole sentence once
  const advisorText = h('p.advisor-text', { text: '', 'aria-hidden': 'true' });
  const advisorSpoken = h('span.sr-only', { 'aria-live': 'polite', text: '' });
  const advisorMood = h('span.advisor-mood', { text: '' });
  const advisorCount = h('span.advisor-count', { text: '' });
  const advisorBadge = h('span.advisor-badge', { text: '!', 'aria-hidden': 'true' });
  const advisorPic = h('div.advisor-frame', {}, [osricAvatar(), advisorBadge]);
  const advisor = h('section.advisor.panel', { 'aria-label': 'Osric, your advisor', role: 'button', tabindex: 0, 'data-tip-title': 'Osric Tallow — Reeve of Kindlehold', 'data-tip': 'Your advisor. He watches the stores, the people and the roads and tells you what needs doing. A red badge means something urgent. Click for his next piece of advice.' }, [
    advisorPic,
    h('div.advisor-body', {}, [
      h('div.advisor-head', {}, [h('strong', { text: 'Osric' }), h('span.advisor-role', { text: 'Reeve · advisor' })]),
      h('div.advisor-bubble', {}, [advisorText, advisorSpoken]),
      h('div.advisor-foot', {}, [advisorMood, advisorCount, h('span.advisor-next', { text: 'Next advice ›' })]),
    ]),
  ]);
  advisor.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); advisor.click(); } });
  hud.append(advisor);
  // his words appear letter by letter while he talks (instant with reduced motion)
  let typeText = '', typePos = 0, typeRaf = 0, typeLast = 0, blinkTick = 0;
  function typeStep(now) {
    // at most ~20 updates a second: cheap even on slow machines
    if (typeLast && now - typeLast < 48) { typeRaf = requestAnimationFrame(typeStep); return; }
    const dt = typeLast ? Math.min(0.15, (now - typeLast) / 1000) : 0;
    typeLast = now;
    typePos = Math.min(typeText.length, typePos + dt * 55);
    setText(advisorText, typeText.slice(0, Math.ceil(typePos)));
    advisor.classList.toggle('mouth', Math.floor(now / 110) % 2 === 0);
    if (typePos < typeText.length) typeRaf = requestAnimationFrame(typeStep);
    else { typeRaf = 0; advisor.classList.remove('talking', 'mouth'); }
  }
  function sayAdvice(text) {
    typeText = text;
    setText(advisorSpoken, text);
    if (typeRaf) cancelAnimationFrame(typeRaf);
    if (document.documentElement.classList.contains('reduced-motion') || typeof requestAnimationFrame !== 'function') { setText(advisorText, text); advisor.classList.remove('talking', 'mouth'); return; }
    typePos = 0; typeLast = 0; advisor.classList.add('talking');
    typeRaf = requestAnimationFrame(typeStep);
  }
  let adviceIdx = 0, adviceTimer = 0, lastAdvice = '';
  advisor.addEventListener('click', () => { adviceIdx++; adviceTimer = 0; updateAdvisor(true); });
  function adviceList() {
    const w = world(), p = w.players[PLAYER];
    const c = censusOf(w, PLAYER);
    const out = [];
    const danger = (text) => out.push({ text, level: 'danger' });
    const warn = (text) => out.push({ text, level: 'warn' });
    const has = (t) => all(w, 'building').some((b) => b.owner === PLAYER && b.type === t && b.state !== 'destroyed');
    if (w.ai.state === 'gather' || w.ai.state === 'raid') danger(`The ${enemyFaction(w).short} are on the march! Gather the soldiers near what they are after, Warden.`);
    if (w.brigands && w.brigands.raidIds.length) danger('Greyfen brigands are raiding us! Soldiers to the outskirts — or buy peace in the Diplomacy window.');
    else if (w.players[BRIGANDS] && stance(w, PLAYER, BRIGANDS) === 'neutral' && relation(w, PLAYER, BRIGANDS) < -10) warn('Morwen\'s patience wears thin, Warden. A gift to the Greyfen would soothe her.');
    if (w.ai.harass) danger('Plunderers are raiding our outlying workshops. A few soldiers there would send them running.');
    if (p.lastMealFed < 1 || p.res.provisions + 2 < p.pop * 0.5) danger('Our stores are nearly bare, Warden. We need farms, a hunter or a fisher, or smaller rations.');
    if (p.res.timber < 15) warn(has('lodge') ? 'Timber runs short, Warden. Another Woodcutter\'s Lodge, or send idle labourers to fell trees by hand.' : 'We have no woodcutters! Build a Woodcutter\'s Lodge near the forest.');
    if (p.res.stone < 10 && w.tick > 3 * 1200) warn(has('quarry') ? 'Stone is running low. A second quarry would help.' : 'We will need stone soon — build a Quarry by the rock outcrops.');
    if ((p.housed ?? p.pop) >= p.popCap) warn('Every bed is taken. Build Cottages, or upgrade them to Stone Houses, so more folk can settle.');
    if (c.labourers - c.asleep <= 1 && c.people > 4 && !(w.time.hour >= 22 || w.time.hour < 5)) warn('No hands are free to carry goods or build. Hire Hearthhands at the Keep, pause a workplace or house more people.');
    if (p.stability < 40) warn('The people grumble, Warden. Lower the taxes, serve hot meals, give more rations or hold a feast.');
    if (p.tax === 2 && p.stability < 60) warn('High taxes weigh on the people.');
    if (unemployedOf(w, PLAYER) > 0) warn('Some townsfolk have no work and grumble. Build a workshop for them, or house fewer newcomers.');
    if (commuteOf(w, PLAYER) > COMMUTE.free + COMMUTE.per) warn('Our workers walk a long way from their Cottages to the workshops. Build houses closer to the work.');
    const ss = seasonAt(w.tick);
    if (!ss.winter && ss.untilNext < 90 * 20) warn('Winter is close. Fill the stores — the fields will grow slowly under the snow.');
    if (has('barracks') && !c.soldierCount && w.tick > 8 * 1200) warn(`A Barracks and no soldiers? Train a few before the ${enemyFaction(w).short} come.`);
    if (w.mission.flags.raidWarned && c.soldierCount < 6) danger('A raid is announced and our guard is thin. More soldiers, Warden!');
    // what the story asks for right now: Osric reminds you of the task and how to do it
    const task = (w.mission.objectives || []).map((o) => ({ o, d: (scenarioOf(w).objectives || []).find((x) => x.id === o.id) })).find(({ o, d }) => o.state === 'active' && d && !d.optional);
    if (task && task.d.hint) out.push({ text: `${task.d.title}: ${task.d.hint}`, level: 'task' });
    if (out.length <= (task && task.d.hint ? 1 : 0)) {
      const calm = [
        'All is well in Kindlehold. The hearth burns bright.',
        p.res.taler > 150 ? 'The treasury is full. Upgrades, a feast or the trader at the crossroads could use it.' : 'The treasury grows with every payday.',
        c.idle > 3 ? 'Some labourers stand idle. They could fell trees by hand — select them and right-click a tree.' : 'The people are busy and content.',
        // the longer chains, once the basics stand
        !has('mill') && p.res.provisions > p.pop * 3 + 20 ? 'Our granary overflows. A Windmill and a Bakery would turn that grain into bread — one loaf feeds two.'
          : !has('smithy') && has('mine') && p.res.iron > 30 ? 'Iron piles up in the store. A Smithy could forge tools for the third level of our workshops.'
            : 'The hearth warms every hall tonight.',
      ];
      out.push({ text: calm[Math.floor(w.tick / 400) % calm.length], level: 'calm' });
    }
    return out;
  }
  function updateAdvisor(force = false) {
    const w = world(), p = w.players[PLAYER];
    const st = p.stability;
    const mood = st >= 70 ? ['Content', 'good'] : st >= 45 ? ['Calm', 'mid'] : st >= 25 ? ['Uneasy', 'warn'] : ['Angry', 'bad'];
    setText(advisorMood, `${mood[0]} · ${Math.round(st)}`);
    advisor.dataset.mood = mood[1];
    // keep the current advice until it rotates (every 12 s or on click) or no longer applies
    const list = adviceList();
    const cur = list.find((a) => a.text === lastAdvice);
    if (!force && cur && adviceTimer > 0) return;
    const i = force || !cur ? adviceIdx % list.length : list.indexOf(cur);
    const pick = list[i];
    setText(advisorCount, list.length > 1 ? `${i + 1}/${list.length}` : '');
    advisor.dataset.level = pick.level;
    if (pick.text !== lastAdvice) { lastAdvice = pick.text; sayAdvice(pick.text); advisor.classList.remove('flash'); void advisor.offsetWidth; advisor.classList.add('flash'); }
  }

  // --- top-centre: clock + speed + menu ---------------------------------------------
  const clockIcon = h('span.clock-icon');
  const clockText = h('span.clock-text', { text: '' });
  const speedBtn = h('button.btn-ghost', { type: 'button', 'aria-label': 'Game speed', 'aria-haspopup': 'menu', 'data-tip': 'Game speed: click to choose ([ and ] step through)' }, ['1×']);
  const pauseBtn = h('button.btn-ghost', { type: 'button', 'aria-label': 'Pause menu', 'data-tip': 'Menu (Esc)' }, [icon('menu')]);
  // speed: a small drop-down with every speed
  const speedMenu = h('div.speed-menu.panel', { role: 'menu', 'aria-label': 'Game speed' });
  speedMenu.hidden = true;
  for (const sp of [0.5, 1, 2, 4, 8]) {
    const b = h('button.speed-opt', { type: 'button', role: 'menuitemradio', 'data-speed': String(sp) }, [`${sp}×`, h('span', { text: sp === 0.5 ? ' slow' : sp === 1 ? ' normal' : sp >= 4 ? ' fast' : '' })]);
    b.addEventListener('click', () => { session.loop.setSpeed(sp); speedMenu.hidden = true; });
    speedMenu.append(b);
  }
  speedBtn.addEventListener('click', (ev) => { ev.stopPropagation(); speedMenu.hidden = !speedMenu.hidden; for (const b of speedMenu.children) b.classList.toggle('active', Number(b.dataset.speed) === session.loop.getSpeed()); });
  document.addEventListener('pointerdown', (ev) => { if (!speedMenu.hidden && !speedMenu.contains(ev.target) && ev.target !== speedBtn) speedMenu.hidden = true; });
  pauseBtn.addEventListener('click', () => actions.pause());
  // skip the night: race to dawn at 8x, then return to the previous speed
  const nightBtn = h('button.night-skip.panel', { type: 'button', 'aria-label': 'Skip the night', 'data-tip': 'Skip the night: time runs at 8× until dawn' }, [icon('moon', 'icon icon-sm'), h('span', { text: ' Skip night' })]);
  nightBtn.hidden = true;
  let skipping = null;
  nightBtn.addEventListener('click', () => { if (skipping == null) { skipping = session.loop.getSpeed(); session.loop.setSpeed(8); } });
  const diploBtn = h('button.btn-ghost', { type: 'button', 'aria-label': 'Diplomacy', 'data-tip': 'Diplomacy: relations with the other powers of the valley' }, [icon('banner', 'icon icon-sm')]);
  const econBtn = h('button.btn-ghost', { type: 'button', 'aria-label': 'Economy overview', 'data-tip-title': `Economy (${keyLabel(bindings().economy)})`, 'data-tip': 'What holds the town back right now, who carries, and how the stores change.' }, [icon('ledger', 'icon icon-sm')]);
  const helpBtn = h('button.btn-ghost.help-btn', { type: 'button', 'aria-label': 'Controls overview', 'data-tip-title': `Controls (${keyLabel(bindings().help)})`, 'data-tip': 'Mouse and keys at a glance.', text: '?' });
  const topbar = h('div.topbar.panel', {}, [clockIcon, clockText, speedBtn, econBtn, diploBtn, helpBtn, pauseBtn]);
  hud.append(topbar, nightBtn, speedMenu);

  // --- first-time tips: the tutorial's second part, one card at a time ---------------------------
  // own classes (styled like the tutorial card): '.tutorial' and '.tut-title' mean the tutorial alone
  const tipTitle = h('h3.tip-title'), tipText = h('p.tip-text');
  const tipAction = h('button.btn', { type: 'button' });
  const tipOk = h('button.btn.btn-primary', { type: 'button' }, ['Got it']);
  const tipCard = h('section.tip-card.panel', { role: 'dialog', 'aria-label': 'Tip', 'aria-live': 'polite' }, [
    h('div.tut-head', {}, [h('span.tut-badge', { text: 'Tip' })]), tipTitle, tipText, h('div.tut-actions', {}, [tipAction, tipOk]),
  ]);
  tipCard.hidden = true;
  hud.append(tipCard);
  let tipNow = null, tipCheck = 0, tipQuiet = 30, tipShown = 0;
  function closeTip() {
    if (tipNow && !settings.seenTips.includes(tipNow.id)) { settings.seenTips.push(tipNow.id); saveSettings(settings); }
    tipNow = null; tipCard.hidden = true; tipQuiet = 40; root.classList.remove('tip-on');
  }
  tipOk.addEventListener('click', closeTip);
  tipAction.addEventListener('click', () => {
    const a = tipNow && tipNow.action && tipNow.action[0];
    if (a === 'economy') toggleEconomy(true);
    else if (a && a.startsWith('build:')) { pickedTab = a.slice(6); cmdMode = 'build'; dirtySel = true; }
    else if (a === 'keep') { const k = all(world(), 'building').find((b) => b.type === 'keep' && b.owner === PLAYER); if (k) { session.rc.rts.focus(k.x, k.z); input.setSelection([k.id]); } }
    closeTip();
  });
  let tipClock = null;
  function updateTips() {
    // wall-clock seconds: the frame time is capped, and slow machines draw few frames
    const now = performance.now() / 1000, dt = tipClock == null ? 0 : Math.min(5, now - tipClock);
    tipClock = now;
    if (tipNow) { tipShown += dt; if (tipShown > 60) closeTip(); return; } // a tip left alone fades after a minute
    if (!tips || !settings.firstTips || !Array.isArray(settings.seenTips)) return;
    tipQuiet -= dt; tipCheck += dt;
    if (tipQuiet > 0 || tipCheck < 1) return;
    tipCheck = 0;
    if (root.classList.contains('tutorial-on') || world().mission.result) return; // the tutorial speaks first
    const t = nextTip(world(), PLAYER, settings.seenTips);
    if (!t) return;
    tipNow = t; tipShown = 0;
    setText(tipTitle, t.title); setText(tipText, t.text);
    tipAction.hidden = !t.action;
    if (t.action) setText(tipAction, t.action[1]);
    tipCard.hidden = false;
    root.classList.add('tip-on'); // Osric steps aside, as for the tutorial
  }

  // --- controls at a glance (F1) ---------------------------------------------------------------
  const helpBody = h('div.help-body');
  const helpPanel = h('section.help-panel.panel', { 'aria-label': 'Controls overview' }, [
    h('div.people-head', {}, [h('h2', { text: 'Controls' }), h('button.btn-ghost.help-close', { type: 'button', 'aria-label': 'Close', text: '×' })]),
    helpBody,
  ]);
  helpPanel.hidden = true;
  hud.append(helpPanel);
  const MOUSE_HELP = [
    ['Left-click', 'Select a building, settler or soldier'], ['Left-drag', 'Select soldiers in a box (labourers if there are none)'],
    ['Right-click', 'Command: move, attack, gather, set the rally point'], ['Right-drag', 'Grab and pull the map'],
    ['Mouse wheel', 'Zoom towards the cursor'], ['Middle-drag', 'Rotate the view'],
    ['Right-click while placing', 'Cancel (on a road: end it, twice: stop)'], ['Shift + left-click', 'Add to the selection; keep placing the same building'],
    ['Ctrl + 1–9 / 1–9', 'Store / recall a control group'],
    ['Ctrl + Z', 'Undo the building or road just placed (a few seconds, before work starts)'],
  ];
  function toggleHelp(open = helpPanel.hidden) {
    helpPanel.hidden = !open;
    if (!open) return;
    econPanel.hidden = true; diploPanel.hidden = true;
    clear(helpBody);
    const b = bindings();
    const table = (rows) => h('dl.help-list', {}, rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]));
    helpBody.append(h('h3', { text: 'Mouse' }), table(MOUSE_HELP));
    helpBody.append(h('h3', { text: 'Keys' }), table(Object.keys(DEFAULT_BINDINGS).map((a) => [keyLabel(b[a]), BINDING_LABELS[a] || a])));
    helpBody.append(h('p.small.muted', { text: 'Keys can be changed in Settings → Controls.' }));
  }
  helpBtn.addEventListener('click', () => toggleHelp());
  helpPanel.querySelector('.help-close').addEventListener('click', () => toggleHelp(false));

  // --- economy: the town at a glance — bottlenecks first, then carriers and the stores ----------
  const econBody = h('div.econ-body');
  const econPanel = h('section.econ-panel.panel', { 'aria-label': 'Economy overview' }, [
    h('div.people-head', {}, [h('h2', { text: 'Economy' }), h('button.btn-ghost.econ-close', { type: 'button', 'aria-label': 'Close', text: '×' })]),
    econBody,
  ]);
  econPanel.hidden = true;
  econPanel.querySelector('.econ-close').addEventListener('click', () => { econPanel.hidden = true; });
  let lastEcon = '', lastRates = {};
  const showCycle = new Map(); // bottleneck text -> next building to show
  function toggleEconomy(open = econPanel.hidden) {
    econPanel.hidden = !open;
    if (open) { diploPanel.hidden = true; lastEcon = ''; renderEconomy(); }
  }
  econBtn.addEventListener('click', () => toggleEconomy());
  hud.append(econPanel);
  function renderEconomy() {
    if (econPanel.hidden) return;
    const w = world(), p = w.players[PLAYER];
    const o = economyOverview(w, PLAYER, lastRates);
    const shown = RESOURCES.filter((r) => !CHAIN_GOODS[r] || p.res[r] > 0 || all(w, 'building').some((b) => b.owner === PLAYER && b.type === CHAIN_GOODS[r]));
    // rebuild only when something shown changed (a rebuild under the pointer could swallow a click)
    const key = JSON.stringify([o, shown.map((r) => [Math.floor(p.res[r]), Math.round(lastRates[r] || 0)])]);
    if (key === lastEcon) return;
    lastEcon = key;
    clear(econBody);
    econBody.append(h('h3', { text: 'What holds the town back' }));
    if (!o.bottlenecks.length) econBody.append(h('p.econ-ok', { text: 'Nothing right now — the town runs smoothly.' }));
    for (const bn of o.bottlenecks) {
      const row = h(`div.econ-issue.econ-${bn.level}`, {}, [icon(bn.level === 'danger' ? 'alertDanger' : bn.level === 'warn' ? 'alertWarn' : 'alertInfo', 'icon icon-sm'), h('span.econ-text', { text: bn.text })]);
      if (bn.ids.length) {
        const go = h('button.btn-ghost.econ-show', { type: 'button', 'aria-label': 'Show', 'data-tip': bn.ids.length > 1 ? 'Show them one by one' : 'Show it', text: 'Show' });
        go.addEventListener('click', () => {
          const i = (showCycle.get(bn.text) || 0) % bn.ids.length;
          showCycle.set(bn.text, i + 1);
          const b = world().entities[bn.ids[i]];
          if (b) { session.rc.rts.focus(b.x, b.z); input.setSelection([b.id]); }
        });
        row.append(go);
      }
      econBody.append(row);
    }
    const c = o.carriers;
    econBody.append(h('h3', { text: 'Carriers' }));
    const pct = c.awake ? Math.round((c.busy / c.awake) * 100) : 0;
    econBody.append(h('div.people-row', { 'data-tip': 'Labourers without a workplace carry goods and build. When nearly all are busy, goods wait at the workshops.' }, [icon('settler', 'icon icon-sm'), h('span.people-label', { text: `${c.busy} of ${c.awake} awake labourers busy` }), h('span.people-n', { text: `${pct}%` }), h('div.people-bar', {}, [h('div', { style: { width: `${pct}%` } })])]));
    econBody.append(h('p.small.muted', { text: `${c.labourers} labourers in all${c.hands ? `, ${c.hands} of them Hearthhands` : ''}${c.donkeys ? ` · ${c.donkeys} pack donkey${c.donkeys > 1 ? 's' : ''}` : ''} · ${o.waiting.pickup.length} workshop${o.waiting.pickup.length === 1 ? '' : 's'} waiting for pickup` }));
    econBody.append(h('h3', { text: 'Stores (change over the last minute)' }));
    const table = h('div.econ-goods');
    for (const r of shown) {
      const rt = Math.round(lastRates[r] || 0);
      table.append(h('div.econ-good', { 'data-tip': RES_TIPS[r] || RES_NAMES[r] }, [icon(r, 'icon icon-sm'), h('span', { text: RES_NAMES[r] }), h('span.econ-n', { text: String(Math.floor(p.res[r])) }), h(`span.econ-rate${rt < 0 ? '.neg' : rt > 0 ? '.pos' : ''}`, { text: rt ? `${rt > 0 ? '+' : ''}${rt}/min` : '±0' })]));
    }
    econBody.append(table);
  }

  // --- diplomacy: the factions of the valley, their mood and what can be offered -------------
  const diploBody = h('div.diplo-body');
  const diploPanel = h('section.diplo-panel.panel', { 'aria-label': 'Diplomacy' }, [
    h('div.people-head', {}, [h('h2', { text: 'Diplomacy' }), h('button.btn-ghost.diplo-close', { type: 'button', 'aria-label': 'Close', text: '×' })]),
    diploBody,
  ]);
  diploPanel.hidden = true;
  diploPanel.querySelector('.diplo-close').addEventListener('click', () => { diploPanel.hidden = true; });
  diploBtn.addEventListener('click', () => { diploPanel.hidden = !diploPanel.hidden; if (!diploPanel.hidden) econPanel.hidden = true; lastDiplo = ''; renderDiplomacy(); });
  // an objective about the Greyfen points at the banner
  function pulseDiplomacy(on) { diploBtn.classList.toggle('pulse', !!on); }
  hud.append(diploPanel);
  const STANCE_TEXT = { war: 'At war', neutral: 'Neutral', allied: 'Allied', truce: 'Truce' };
  let lastDiplo = '';
  function diploButton(label, ic, cost, tip, cmd, enabled) {
    const b = h('button.cmd-btn.diplo-btn', { type: 'button', 'data-tip': tip, 'aria-label': label }, [icon(ic, 'icon icon-sm'), h('span', { text: label }), cost ? costRow(cost) : null].filter(Boolean));
    if (!enabled) b.classList.add('disabled');
    b.addEventListener('click', () => { if (!b.classList.contains('disabled')) { input.issue(cmd); lastDiplo = ''; } });
    return b;
  }
  function renderDiplomacy() {
    if (diploPanel.hidden) return;
    const w = world(), p = w.players[PLAYER];
    const d = w.diplomacy;
    const rows = [];
    const giftLeft = d ? Math.max(0, GIFT.cooldown - (w.tick - (d.giftTick[`${PLAYER}|${BRIGANDS}`] ?? -1e9))) : 0;
    const truceSec = d ? Math.max(0, Math.ceil(((d.truceUntil['p1|p2'] || 0) - w.tick) / 20)) : 0;
    // rebuild only when something shown changed (a rebuild under the pointer could swallow a click)
    const key = JSON.stringify([d && d.rel, truceSec, Math.ceil(giftLeft / 20), p.res.taler >= GIFT.cost.taler, p.res.taler >= PEACE.cost.taler, p.res.taler >= TRUCE.cost.taler, w.ai.state, w.mission.flags.millbrookAllied, all(w, 'building').some((b) => b.type === 'brigandhall' && b.state !== 'destroyed')]);
    if (key === lastDiplo) return;
    lastDiplo = key;
    // Rustfang: war, truces for a toll
    const rs = stance(w, PLAYER, 'p2');
    const fac = enemyFaction(w);
    const truceLeft = d ? Math.max(0, ((d.truceUntil['p1|p2'] || 0) - w.tick) / 20) : 0;
    const marching = w.ai.state === 'raid' || w.ai.state === 'gather';
    const rv = rivalOf(w);
    if (rv && w.players[RIVAL]) {
      // free play against a rival town: no lord's seat, no tolls
      rows.push({ id: RIVAL, name: rv.town, portrait: null, who: `Warden ${rv.lord}`, st: stance(w, PLAYER, RIVAL), rel: relation(w, PLAYER, RIVAL), note: 'A rival town across the valley. They take no gifts and pay no tolls: only one Keep will stand.', btns: [] });
    } else rows.push({
      id: 'p2', name: w.players.p2 ? w.players.p2.name : fac.name, portrait: fac.portrait, who: fac.leader, st: rs, rel: relation(w, PLAYER, 'p2'),
      note: rs === 'truce' ? `The toll is paid. No attacks for ${fmtTime(truceLeft)}.` : fac.truceNote,
      btns: [diploButton('Pay toll', 'taler', TRUCE.cost, `A truce of ${Math.round(TRUCE.duration / 1200)} minutes: no raids, no plunderers. Not while his warband is on the march.`, { type: 'truce', to: 'p2' }, rs !== 'truce' && !marching && p.res.taler >= TRUCE.cost.taler)],
    });
    // Greyfen brigands
    if (w.players[BRIGANDS]) {
      const bs = stance(w, PLAYER, BRIGANDS), rel = relation(w, PLAYER, BRIGANDS);
      const cool = giftLeft;
      const hallUp = all(w, 'building').some((b) => b.type === 'brigandhall' && b.state !== 'destroyed');
      const btns = [];
      if (hallUp) {
        if (bs === 'war') btns.push(diploButton('Offer peace', 'handshake', PEACE.cost, 'Pay blood money to end the feud. They will be neutral again.', { type: 'peace', to: BRIGANDS }, p.res.taler >= PEACE.cost.taler));
        else {
          btns.push(diploButton(cool > 0 ? `Gift (${Math.ceil(cool / 20)}s)` : 'Send a gift', 'gift', GIFT.cost, `Improves the relation by ${GIFT.gain}. At ${ALLY_AT} they become allies: they help against enemy raids and share game and timber every payday.`, { type: 'gift', to: BRIGANDS }, cool <= 0 && p.res.taler >= GIFT.cost.taler));
          btns.push(diploButton('Declare war', 'sword', null, 'Break with the Greyfen. They will raid Kindlehold; their hold is full of plunder.', { type: 'declareWar', to: BRIGANDS }, true));
        }
      }
      rows.push({
        id: BRIGANDS, name: w.players[BRIGANDS].name, portrait: 'morwen', who: 'Morwen Greyfen', st: hallUp ? bs : 'gone', rel,
        note: !hallUp ? 'The Greyfen Hold has fallen.' : bs === 'war' ? 'They raid Kindlehold every few minutes.' : bs === 'allied' ? 'Allies: they ride out against enemy raids and send game and timber every payday.' : 'They guard the northern fens. Do not build near their hold. Gifts win their friendship.',
        btns,
      });
    }
    clear(diploBody);
    for (const r of rows) {
      const pct = Math.round(((r.rel + 100) / 200) * 100);
      const bar = h('div.diplo-rel', { 'data-tip': `Relation ${r.rel} (war at ${WAR_AT} or less, allies at ${ALLY_AT} or more)` }, [h('div.diplo-rel-fill', { style: { width: `${pct}%` } }), h('div.diplo-mark', { style: { left: `${((WAR_AT + 100) / 2)}%` } }), h('div.diplo-mark', { style: { left: `${((ALLY_AT + 100) / 2)}%` } })]);
      diploBody.append(h('div.diplo-row', { 'data-faction': r.id }, [
        portrait(r.portrait, 'diplo-portrait'),
        h('div.diplo-info', {}, [
          h('div.diplo-name', {}, [h('strong', { text: r.name }), h('span.diplo-stance', { 'data-stance': r.st, text: r.st === 'gone' ? 'Defeated' : STANCE_TEXT[r.st] })]),
          h('div.muted.diplo-who', { text: r.who }),
          bar,
          h('p.diplo-note', { text: r.note }),
          h('div.diplo-btns', {}, r.btns),
        ]),
      ]));
    }
    const hamlet = w.mission.flags.millbrookAllied;
    diploBody.append(h('p.muted.diplo-foot', { text: hamlet ? 'Millbrook: allied — a tithe of food and Taler every payday.' : 'Millbrook: not yet visited. Maren could win the river folk over.' }));
  }

  // --- top-right: objectives ----------------------------------------------------------
  const objList = h('ol.obj-list');
  const raidTimer = h('div.raid-timer', { role: 'status' });
  const objPanel = h('section.objectives.panel', { 'aria-label': 'Objectives' }, [h('h2', {}, [icon('objective', 'icon icon-sm'), 'Objectives']), raidTimer, objList]);
  hud.append(objPanel);

  // --- dialogue -----------------------------------------------------------------------
  const dialogue = h('div.dialogue', { role: 'log', 'aria-live': 'polite', 'aria-label': 'Messages' });
  hud.append(dialogue);

  // --- alerts -------------------------------------------------------------------------
  const alerts = h('ul.alerts', { 'aria-live': 'assertive', 'aria-label': 'Alerts' });
  hud.append(alerts);

  // --- bottom: minimap, selection, commands ----------------------------------------------
  const minimap = createMinimap({ terrain: sim.terrain, world, rts: session.rc.rts, onMoveOrder: (x, z) => {
    const ids = world().selection.ids.filter((id) => { const e = world().entities[id]; return e && e.kind === 'unit' && e.owner === PLAYER; });
    if (ids.length) input.issue({ type: 'move', ids, x, z });
  } });
  const mapPanel = h('div.minimap.panel', {}, [minimap.el]);
  const selPanel = h('section.selection.panel', { 'aria-label': 'Selection' });
  const cmdGrid = h('div.cmd-grid');
  const cmdTitle = h('div.cmd-title');
  const cmdPanel = h('section.commands.panel', { 'aria-label': 'Commands' }, [cmdTitle, cmdGrid]);
  const groupBar = h('div.group-bar', { 'aria-label': 'Control groups' });
  hud.append(h('div.bottom-bar', {}, [mapPanel, h('div.sel-col', {}, [groupBar, selPanel]), cmdPanel]));
  let groupSig = '';
  function renderGroups() {
    const w = world();
    const entries = [];
    for (let g = 1; g <= 9; g++) {
      const ids = (w.selection.groups[g] || []).filter((id) => w.entities[id]);
      if (ids.length) entries.push([g, ids]);
    }
    const sig = entries.map(([g, ids]) => `${g}:${ids.length}`).join(',');
    if (sig === groupSig) return;
    groupSig = sig;
    clear(groupBar);
    for (const [g, ids] of entries) {
      const b = h('button.group-chip', { type: 'button', 'data-tip': `Group ${g} (press ${g}; Ctrl+${g} to reassign)` }, [h('strong', { text: String(g) }), h('span', { text: `×${ids.length}` })]);
      b.addEventListener('click', () => input.setSelection(ids));
      groupBar.append(b);
    }
  }

  // --- placement / targeting banner, toasts, tooltip ----------------------------------------
  const banner = h('div.banner', { role: 'status', hidden: true });
  const toasts = h('div.toasts', { 'aria-live': 'polite' });
  const tooltip = h('div.tooltip', { role: 'tooltip', hidden: true });
  const boxEl = h('div.drag-box', { hidden: true });
  // undo right after placing: a misclick costs nothing while the site is untouched or the road fresh
  const undoText = h('span');
  const undoBtn = h('button.undo-btn', { type: 'button', text: 'Undo', 'aria-keyshortcuts': 'Control+Z' });
  const undoBar = h('div.undo-bar', { role: 'status', hidden: true }, [undoText, undoBtn, h('kbd', { text: 'Ctrl+Z' })]);
  let undoable = null; // { kind: 'site'|'road', id?, tick }
  function undoValid() {
    if (!undoable) return false;
    const w = world();
    if (w.tick - undoable.tick > ROADS.undoTicks) return false;
    if (undoable.kind === 'road') return !!(w.roads && w.roads.last && w.roads.last.tick === undoable.tick);
    const b = w.entities[undoable.id];
    return !!(b && b.state === 'site' && !(b.build.progress > 0));
  }
  function updateUndo() {
    const ok = undoValid();
    if (!ok) undoable = null;
    if (undoBar.hidden === ok) undoBar.hidden = !ok;
  }
  function undo() {
    if (!undoValid()) { undoable = null; updateUndo(); return false; }
    if (undoable.kind === 'road') input.issue({ type: 'undoRoad' });
    else { input.issue({ type: 'cancel', id: undoable.id }); if (world().selection.ids.includes(undoable.id)) input.setSelection([]); }
    toast(undoable.kind === 'road' ? 'Road taken back' : 'Building site taken back');
    undoable = null;
    updateUndo();
    return true;
  }
  undoBtn.addEventListener('click', () => undo());
  unsub.push(bus.on(EV.BUILDING_PLACED, (d) => {
    if (d.owner !== PLAYER) return;
    undoable = { kind: 'site', id: d.id, tick: world().tick };
    setText(undoText, `${BUILDINGS[d.type].name} placed`);
    updateUndo();
  }));
  unsub.push(bus.on('road:built', (d) => {
    if (d.owner !== PLAYER) return;
    undoable = { kind: 'road', tick: world().tick };
    setText(undoText, 'Road laid');
    updateUndo();
  }));
  hud.append(banner, toasts, undoBar, tooltip, boxEl);

  // tooltips for any [data-tip]
  let tipTarget = null;
  function showTip(el, x, y) {
    const tip = el.getAttribute('data-tip');
    if (!tip) return;
    clear(tooltip);
    const title = el.getAttribute('data-tip-title');
    if (title) tooltip.append(h('strong', { text: title }));
    tooltip.append(h('span', { text: tip }));
    tooltip.hidden = false;
    const r = tooltip.getBoundingClientRect();
    tooltip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + 'px';
    tooltip.style.top = Math.max(8, y - r.height - 14) + 'px';
  }
  hud.addEventListener('pointerover', (ev) => { const el = ev.target.closest && ev.target.closest('[data-tip]'); if (el) { tipTarget = el; showTip(el, ev.clientX, el.getBoundingClientRect().top); } });
  hud.addEventListener('pointerout', (ev) => { if (tipTarget && !tipTarget.contains(ev.relatedTarget)) { tooltip.hidden = true; tipTarget = null; } });
  hud.addEventListener('focusin', (ev) => { const el = ev.target.closest && ev.target.closest('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); showTip(el, r.left + r.width / 2, r.top); } });
  hud.addEventListener('focusout', () => { tooltip.hidden = true; });
  // A tooltip must not outlive its element: a click (placing a building, picking a tab) often
  // re-renders the panel, so no pointerout ever arrives and the card would stay stuck.
  const dropTip = () => { tooltip.hidden = true; tipTarget = null; };
  window.addEventListener('pointerdown', dropTip, true);
  window.addEventListener('keydown', dropTip, true);
  hud.addEventListener('pointermove', () => { if (tipTarget && !tipTarget.isConnected) dropTip(); });

  // `key` makes a toast replace its predecessor (e.g. rapid hero switching) instead of stacking.
  const keyed = new Map();
  function toast(text, kind = 'info', key = null, ms = 2600) {
    const t = h(`div.toast.toast-${kind}`, { text });
    if (key) { const old = keyed.get(key); if (old) { old.el.remove(); clearTimeout(old.timer); } }
    toasts.append(t);
    while (toasts.children.length > 4) toasts.firstChild.remove();
    const timer = setTimeout(() => { t.remove(); if (key && keyed.get(key)?.el === t) keyed.delete(key); }, ms);
    if (key) keyed.set(key, { el: t, timer });
  }

  // --- event feeds ---------------------------------------------------------------------------
  const resHistory = [];
  unsub.push(bus.on(EV.RESOURCE_CHANGED, (d) => { if (d.owner === PLAYER) resHistory.push({ tick: world().tick, res: d.res, delta: d.delta }); }));
  unsub.push(bus.on(EV.COMMAND_REJECTED, (d) => { if (!sim.commandOwner || sim.commandOwner === PLAYER) toast(d.reason, 'warn'); }));
  /** Jump the camera to an event and ring the spot on the ground (red for danger, gold otherwise). */
  function lookAt(x, z, level) {
    session.rc.rts.focus(x, z);
    if (session.marker) { session.marker(level === 'danger' ? 'attack' : 'rally', x, z); setTimeout(() => session.marker && session.marker(level === 'danger' ? 'attack' : 'rally', x, z), 450); }
  }
  unsub.push(bus.on(EV.ALERT, (d) => {
    if (d.owner && d.owner !== PLAYER) return;
    const kind = d.level === 'danger' ? 'alertDanger' : d.level === 'warn' ? 'alertWarn' : d.level === 'success' ? 'alertSuccess' : 'alertInfo';
    const li = h(`li.alert.alert-${d.level}`, {}, [icon(kind, 'icon icon-sm'), h('span', { text: d.text })]);
    if (d.x !== undefined) {
      li.tabIndex = 0; li.setAttribute('role', 'button'); li.setAttribute('data-tip', 'Click to look');
      const go = () => lookAt(d.x, d.z, d.level);
      li.addEventListener('click', go);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      if (d.level === 'danger' || d.level === 'warn') minimap.ping(d.x, d.z, d.level);
    }
    alerts.prepend(li);
    while (alerts.children.length > 5) alerts.lastChild.remove();
    setTimeout(() => li.classList.add('fade'), 9000);
    setTimeout(() => li.remove(), 10000);
  }));
  // losses: one alert per fight, counting up while it lasts ("3 soldiers have fallen"), click to look
  let loss = null;
  unsub.push(bus.on(EV.UNIT_DIED, (d) => {
    if (d.owner !== PLAYER || (d.kind !== 'unit' && d.kind !== 'settler')) return;
    const now = performance.now();
    const soldier = d.kind === 'unit';
    if (loss && loss.soldier === soldier && now - loss.t < 6000 && Math.hypot(d.x - loss.x, d.z - loss.z) < 35 && loss.li.isConnected) {
      loss.n++; loss.t = now; loss.x = d.x; loss.z = d.z;
      setText(loss.span, soldier ? `${loss.n} soldiers have fallen` : `${loss.n} townsfolk were killed`);
      loss.li.classList.remove('fade');
      clearTimeout(loss.fade); clearTimeout(loss.drop);
    } else {
      const name = soldier ? (UNITS[d.type] ? UNITS[d.type].name : 'soldier') : 'settler';
      const span = h('span', { text: soldier ? `A ${name} has fallen` : `A ${name} was killed` });
      const li = h('li.alert.alert-danger', { tabIndex: 0, role: 'button', 'data-tip': 'Click to look' }, [icon('alertDanger', 'icon icon-sm'), span]);
      loss = { li, span, n: 1, t: now, x: d.x, z: d.z, soldier };
      const at = loss;
      const go = () => lookAt(at.x, at.z, 'danger');
      li.addEventListener('click', go);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      alerts.prepend(li);
      while (alerts.children.length > 5) alerts.lastChild.remove();
    }
    const cur = loss;
    cur.fade = setTimeout(() => cur.li.classList.add('fade'), 9000);
    cur.drop = setTimeout(() => cur.li.remove(), 10000);
  }));
  unsub.push(bus.on(EV.MISSION_MESSAGE, (m) => showMessage(m)));
  unsub.push(bus.on(EV.MISSION_OBJECTIVE, (d) => { dirtyObjectives = true; if (d.state === 'done') toast(`Objective complete`, 'success'); }));
  unsub.push(bus.on(EV.TECH_COMPLETED, (d) => { if (d.owner === PLAYER) toast(`${TECHS[d.techId].name} researched`, 'success'); dirtySel = true; }));
  unsub.push(bus.on(EV.BUILDING_COMPLETED, (d) => { if (d.owner === PLAYER) toast(`${BUILDINGS[d.type].name} finished`, 'success'); dirtySel = true; }));

  const msgQueue = [];
  let msgShowing = null, msgTimer = 0;
  function showMessage(m) { msgQueue.push(m); }
  function pumpMessages(dt) {
    if (msgShowing) {
      msgTimer -= dt;
      if (msgTimer <= 0) { msgShowing.classList.add('fade'); const el = msgShowing; setTimeout(() => el.remove(), 400); msgShowing = null; }
    }
    if (!msgShowing && msgQueue.length) {
      const m = msgQueue.shift();
      const pk = portraitKey(m);
      const pic = pk ? portrait(pk) : null;
      msgShowing = h(`div.msg${pic ? '.with-portrait' : ''}`, {}, [pic, h('div.msg-body', {}, [h('div.msg-speaker', {}, [h('strong', { text: m.speaker }), h('span', { text: m.role ? ` — ${m.role}` : '' })]), h('p', { text: m.text })])]);
      clear(dialogue).append(msgShowing);
      msgTimer = Math.max(5, Math.min(11, m.text.length / 14));
    }
  }

  /** Replace {bindingName} placeholders with the player's current key labels. */
  function withKeys(text) { const b = bindings(); return text.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(b, k) ? keyLabel(b[k]) : m)); }

  // --- objectives -----------------------------------------------------------------------------
  let dirtyObjectives = true;
  function renderObjectives() {
    const w = world();
    const sc = scenarioOf(w);
    clear(objList);
    pulseDiplomacy(settings.tutorialHints && sc.objectives.some((d) => d.highlight === 'diplomacy' && (w.mission.objectives.find((o) => o.id === d.id) || {}).state === 'active'));
    for (const def of sc.objectives) {
      const st = w.mission.objectives.find((o) => o.id === def.id);
      if (!st || st.state === 'pending') continue;
      if (st.state === 'done' && w.tick - (st.doneTick || 0) > 20 * 25) continue;
      const li = h(`li.obj${st.state === 'done' ? '.done' : ''}${def.optional ? '.optional' : ''}`, {}, [
        h('div.obj-title', {}, [st.state === 'done' ? icon('check', 'icon icon-xs') : h('span.obj-dot'), h('span', { text: def.title })]),
        h('div.obj-text', { text: def.text }),
      ]);
      // the main task's hint stays open; an optional goal keeps its hint in a tooltip, so two or
      // three side goals do not push the list halfway down the screen
      if (st.state === 'active' && settings.tutorialHints && def.hint) {
        if (def.optional) { li.setAttribute('data-tip', withKeys(def.hint)); li.classList.add('has-tip'); }
        else li.append(h('div.obj-hint', { text: withKeys(def.hint) }));
      }
      objList.append(li);
    }
  }

  // --- selection panel ---------------------------------------------------------------------------
  let dirtySel = true;
  let forceCmd = true;
  let lastSelKey = '';
  const sel = () => world().selection.ids.map((id) => world().entities[id]).filter(Boolean);

  function hpBar(frac, label) {
    return h('div.hp', { role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(frac * 100), 'aria-label': label }, [h('div.hp-fill', { style: { width: `${Math.max(0, Math.min(1, frac)) * 100}%` } })]);
  }

  function renderSelection(selPanel) {
    const items = sel();
    if (!items.length) {
      const w = world();
      const p = w.players[PLAYER];
      const idle = all(w, 'settler').filter((s) => s.owner === PLAYER && !s.job).length;
      const donkeys = all(w, 'donkey').filter((d) => d.owner === PLAYER).length;
      const waiting = all(w, 'building').filter((b) => b.owner === PLAYER && b.state === 'active' && b.stall === 'storageFull').length;
      selPanel.append(h('div.sel-empty', {}, [
        h('h3', { text: 'Kindlehold' }),
        h('p', { text: `${p.housed ?? p.pop} townsfolk${p.hands ? ` and ${p.hands} Hearthhands` : ''} · ${idle} labourers${donkeys ? ` · ${donkeys} donkey${donkeys > 1 ? 's' : ''}` : ''} · motivation ${Math.round(p.stability)}` }),
        waiting ? h('p.small', { text: `${waiting} workshop${waiting > 1 ? 's wait' : ' waits'} for carriers to pick up goods.` }) : null,
        h('p.muted', { text: 'Left-click to select, drag to select soldiers (or labourers), right-click to command.' }),
      ]));
      return;
    }
    if (items.length > 1) {
      const groups = {};
      for (const e of items) { const k = e.kind === 'settler' ? 'settler' : e.type; (groups[k] ||= []).push(e); }
      selPanel.append(h('h3', { text: `${items.length} selected` }));
      const grid = h('div.sel-group');
      for (const k in groups) {
        const hp = groups[k].reduce((s, e) => s + e.hp / e.maxHp, 0) / groups[k].length;
        const b = h('button.sel-chip', { type: 'button', 'data-tip': `Select only ${UNITS[k] ? UNITS[k].name : 'settlers'}` }, [icon(k), h('span', { text: `×${groups[k].length}` }), hpBar(hp, 'health')]);
        b.addEventListener('click', () => input.setSelection(groups[k].map((e) => e.id)));
        grid.append(b);
      }
      selPanel.append(grid);
      if (groups.settler && groups.settler.length === items.length) selPanel.append(h('div.sel-row.small.muted', { text: 'Right-click a tree or rock outcrop: these labourers fell timber or cut stone by hand and carry it to the Keep.' }));
      return;
    }
    const e = items[0];
    const w = world();
    const head = (ic, title, sub) => h('div.sel-head', {}, [icon(ic, 'icon icon-lg'), h('div', {}, [h('h3', { text: title }), h('div.sel-sub', { text: sub })])]);
    if (e.kind === 'building') {
      const def = BUILDINGS[e.type];
      const lvl = levelOf(e);
      selPanel.append(head(e.type, `${displayName(e)}${UPGRADES[e.type] ? ` · Level ${lvl}` : ''}`, e.owner === PLAYER ? (e.state === 'site' ? 'Under construction' : e.state === 'destroyed' ? 'Ruins' : def.desc) : def.desc));
      if (e.priority && e.owner === PLAYER) selPanel.append(h('div.sel-row.small', { text: 'Priority: served first by workers and carriers' }));
      if (e.upgrade) selPanel.append(h('div.sel-row', {}, [h('span', { text: `Upgrading ${Math.round(e.upgrade.progress * 100)}%` }), hpBar(e.upgrade.progress, 'upgrade progress')]));
      if (e.state === 'site') {
        const need = [];
        for (const r in e.build.required) need.push(`${RES_NAMES[r]} ${Math.min(e.build.required[r], e.build.supplied[r] || 0)}/${e.build.required[r]}`);
        selPanel.append(h('div.sel-row', {}, [h('span', { text: `Progress ${Math.round(e.build.progress * 100)}%` }), hpBar(e.build.progress, 'construction progress')]));
        selPanel.append(h('div.sel-row.small', { text: `Materials delivered: ${need.join(' · ')}` }));
        selPanel.append(h('div.sel-row.small', { text: `Builders: ${e.build.builders.length}/3` }));
      } else if (e.state === 'active') {
        selPanel.append(h('div.sel-row', {}, [h('span', { text: `Health ${Math.ceil(e.hp)}/${e.maxHp}` }), hpBar(e.hp / e.maxHp, 'health')]));
        if (def.slots) selPanel.append(h('div.sel-row.small', { text: `${JOB_NAMES[def.job]}s: ${e.workers.length}/${slotsOf(e)}` }));
        let out = 0; for (const r in e.stock.out) out += e.stock.out[r];
        if (def.outCap) selPanel.append(h('div.sel-row.small', { text: `Waiting for pickup: ${out}/${def.outCap} ${RES_NAMES[WORK[def.job].res].toLowerCase()}` }));
        if (def.inputs) selPanel.append(h('div.sel-row.small', { text: `In store: ${Object.keys(def.inputs).map((r) => `${RES_NAMES[r].toLowerCase()} ${Math.floor(e.stock.in[r] || 0)}/${def.inputs[r]}`).join(' · ')}` }));
        if (e.type === 'donkeystable') {
          const herd = all(w, 'donkey').filter((d) => d.stable === e.id);
          const busy = herd.filter((d) => d.task && d.task.type !== 'idle' && d.task.type !== 'rest').length;
          const wage = donkeyWage(w);
          selPanel.append(h('div.sel-row.small', { text: `Donkeys: ${herd.length}/${donkeysFor(w, e)} · ${busy} carrying · ${donkeyFodder(w)} provisions each per meal${wage ? ` · ${wage} Taler each payday` : ''}` }));
          if (e.hungry) selPanel.append(h('div.sel-warn', { text: 'No fodder at the last meal: the donkeys stay in the stable until the next one.' }));
          if (e.unpaid) selPanel.append(h('div.sel-warn', { text: 'The drovers were not paid: the donkeys stay in the stable until the next payday.' }));
        }
        if (e.type === 'canteen') selPanel.append(h('div.sel-row.small', { text: `Hot meals ready: ${Math.floor(e.meals || 0)}/${def.mealCap} — served first at every mealtime` }));
        if (def.housing) selPanel.append(h('div.sel-row.small', { text: `Houses ${def.housing + upgradeBonus(e, 'housing') + (e.type === 'keep' && w.players[PLAYER].techs.charter ? 6 : 0)} people` }));
        if (def.attack && e.owner === PLAYER) { const a = attackOf(e); selPanel.append(h('div.sel-row.small', { text: `Shoots ${a.damage} damage every ${a.cooldown.toFixed(1)} s within ${a.range} m` })); }
        if (e.type === 'farm' && e.plots) selPanel.append(h('div.sel-row.small', { text: `Fields: ${e.plots.filter((p) => p.state === 'ripe').length} ripe, ${e.plots.filter((p) => p.state === 'growing').length} growing` }));
        if (e.type === 'keep') {
          const p = w.players[PLAYER];
          if (!e.lit) selPanel.append(h('div.sel-warn', { text: 'The hearth is dark. Rekindle it so settlers come home.' }));
          if (p.research) selPanel.append(h('div.sel-row', {}, [h('span', { text: `Studying ${TECHS[p.research.techId].name}` }), hpBar(p.research.progress, 'research')]));
          const studied = TECH_ORDER.filter((id) => p.techs[id]).map((id) => TECHS[id].name);
          if (studied.length) selPanel.append(h('div.sel-row.small.muted', { text: `Studied: ${studied.join(', ')}` }));
          // treasury: tax level and the next payday
          const f = paydayForecast(w, PLAYER);
          // taxes, rations and idle hands are folded away at the start (the defaults are fine);
          // they open by themselves after five minutes, or whenever the player opens them
          const policy = h('details.keep-policy', {}, [h('summary', { text: 'Town policy: taxes, rations, idle hands' })]);
          policy.open = policyOpen == null ? w.tick >= 5 * 1200 : policyOpen;
          policy.addEventListener('toggle', () => { policyOpen = policy.open; });
          selPanel.append(policy);
          const taxRow = h('div.tax-row', { role: 'group', 'aria-label': 'Tax level' }, [h('span', { text: 'Taxes' })]);
          TAX_LEVELS.forEach((lvl, i) => {
            // what the level means for this town, not only per head
            const taxes = Math.round(f.settlers * lvl.perSettler * (1 + upgradeBonus(e, 'tax')));
            const b = h(`button.tax-btn${(p.tax ?? 1) === i ? '.active' : ''}`, { type: 'button', 'aria-pressed': (p.tax ?? 1) === i ? 'true' : 'false', 'data-tip': `${lvl.perSettler} Taler per settler each payday: ${taxes} Taler from your ${f.settlers} settlers · motivation ${lvl.stability > 0 ? '+' : ''}${lvl.stability}`, text: lvl.name });
            b.addEventListener('click', () => { input.issue({ type: 'setTax', level: i }); setTimeout(() => { dirtySel = true; }, 120); });
            taxRow.append(b);
          });
          policy.append(taxRow);
          const rationRow = h('div.tax-row', { role: 'group', 'aria-label': 'Rations' }, [h('span', { text: 'Rations' })]);
          const eaters = Math.max(0, p.pop - asleepCount(w, PLAYER));
          const food = Math.floor(p.res.provisions) + Math.floor(p.res.bread || 0) * BREAD_PORTIONS + mealsInStock(w, PLAYER);
          RATIONS.forEach((r, i) => {
            const cur = (p.rations ?? 1) === i;
            const need = Math.ceil(eaters * r.portion);
            const meals = need ? Math.floor(food / need) : 0;
            const b = h(`button.tax-btn${cur ? '.active' : ''}`, { type: 'button', 'aria-pressed': cur ? 'true' : 'false', 'data-tip': `${r.portion}× food per person at mealtime: ${need} portions for ${eaters} people, the store lasts ${meals} meal${meals === 1 ? '' : 's'} · motivation ${r.stability > 0 ? '+' : ''}${r.stability}`, text: r.name });
            b.addEventListener('click', () => { input.issue({ type: 'setRations', level: i }); setTimeout(() => { dirtySel = true; }, 120); });
            rationRow.append(b);
          });
          policy.append(rationRow);
          // idle labourers fell trees and cut stone on their own while the store runs short
          const rules = autoGatherRules(w);
          const auto = !!rules && p.autoGather !== false;
          const gatherRow = h('div.tax-row', { role: 'group', 'aria-label': 'Idle labourers' }, [h('span', { text: 'Idle hands' })]);
          const gatherTip = rules ? `Idle labourers fell trees and cut stone near a store while timber is below ${rules.timber} or stone below ${rules.stone}.` : 'Not on Hard: idle labourers only wait for work.';
          [['Wait', false, 'Idle labourers wait at the Keep for work.'], ['Gather', true, gatherTip]].forEach(([name, on, tip]) => {
            const cur = auto === on;
            const off = on && !rules;
            const b = h(`button.tax-btn${cur ? '.active' : ''}${off ? '.disabled' : ''}`, { type: 'button', 'aria-pressed': cur ? 'true' : 'false', 'aria-disabled': off ? 'true' : 'false', 'data-tip': tip, text: name });
            b.addEventListener('click', () => { if (off) { toast(tip, 'warn'); return; } input.issue({ type: 'setAutoGather', on }); setTimeout(() => { dirtySel = true; }, 120); });
            gatherRow.append(b);
          });
          policy.append(gatherRow);
          if ((p.feastUntil || 0) > w.tick) selPanel.append(h('div.sel-row.small', { text: `Feast in the hall: ${fmtTime((p.feastUntil - w.tick) / 20)} left (motivation +${FEAST.stability})` }));
          selPanel.append(h('div.sel-row.small', { text: `Payday in ${fmtTime(Math.max(0, (p.nextPayTick ?? 0) - w.tick) / 20)}: +${f.taxes} taxes from ${f.settlers} settlers${f.pay ? `, −${f.pay} pay for ${f.soldiers} soldiers` : ''}` }));
        }
        if (e.type === 'barracks' && e.queue.length) {
          const q = h('div.queue');
          e.queue.forEach((it, i) => {
            const b = h('button.queue-item', { type: 'button', 'data-tip': it.training ? 'Training' : 'Waiting for a settler — click to cancel' }, [icon(it.unitType, 'icon icon-sm'), i === 0 && it.training ? hpBar(it.progress, 'training') : null]);
            b.addEventListener('click', () => input.issue({ type: 'cancelRecruit', building: e.id, index: i }));
            q.append(b);
          });
          selPanel.append(q);
        }
        if (e.stall && STALL_TEXT[e.stall]) {
          const lack = e.stall === 'noInput' ? missingInputs(e) : [];
          selPanel.append(h('div.sel-warn', { role: 'status', text: lack.length ? `Waiting for ${lack.join(' and ')} from the Keep` : STALL_TEXT[e.stall] }));
        }
      }
      return;
    }
    if (e.kind === 'unit') {
      const def = UNITS[e.type];
      const counters = Object.keys((COUNTERS[def.cls] || {})).map((c) => CLS_NAMES[c]).join(', ');
      const side = e.owner !== PLAYER && w.players[e.owner] ? ` · ${w.players[e.owner].name}` : '';
      const rank = rankOf(e);
      selPanel.append(head(e.type, def.name, def.title ? `${def.title} · ${CLS_NAMES[def.cls]}` : `${rank ? `${RANKS[rank].name} ` : ''}${CLS_NAMES[def.cls]}${side}`));
      if (!e.hero && !e.commander && e.owner === PLAYER) {
        const next = RANKS[rank + 1];
        selPanel.append(h('div.sel-row.small', { 'data-tip': 'Soldiers who win fights become Veterans (+10% damage and health) and then Elite (+20%).' }, [h('span', { text: `${'★'.repeat(rank) || '☆'} ${RANKS[rank].name}` }), h('span.muted', { text: next ? ` · ${e.xp || 0}/${next.kills} victories to ${next.name}` : ` · ${e.xp || 0} victories` })]));
      }
      selPanel.append(h('div.sel-row', {}, [h('span', { text: e.downed ? 'Recovering…' : `Health ${Math.ceil(e.hp)}/${e.maxHp}` }), hpBar(e.hp / e.maxHp, 'health')]));
      const dmg = def.damage * (e.owner === PLAYER && !e.hero && w.players[PLAYER].techs.blades ? 1.25 : 1) * RANKS[rank].damage;
      selPanel.append(h('div.stats', {}, [
        h('span', { 'data-tip': 'Damage per hit' }, [icon('sword', 'icon icon-xs'), String(Math.round(dmg))]),
        h('span', { 'data-tip': 'Armour (subtracted from each hit)' }, [icon('hold', 'icon icon-xs'), String(def.armor)]),
        h('span', { 'data-tip': 'Attack range (m)' }, [icon('attackMove', 'icon icon-xs'), `${def.range} m`]),
      ]));
      if (counters) selPanel.append(h('div.sel-row.small', { text: `Strong against ${counters}` }));
      if (def.engine) {
        // siege engines: what they can and cannot do, and what an enemy one is shelling
        selPanel.append(h('div.sel-row.small', { text: `Siege engine: fires every ${def.cooldown.toFixed(1)} s, ${def.range} m reach, but not within ${def.minRange} m` }));
        const t = e.target != null ? w.entities[e.target] : null;
        if (t && t.kind === 'building') selPanel.append(h(e.owner === PLAYER ? 'div.sel-row.small' : 'div.sel-warn', { text: `${e.owner === PLAYER ? 'Shelling' : 'Shelling your'} ${BUILDINGS[t.type].name} (${Math.ceil(t.hp)}/${t.maxHp})` }));
        if (e.owner !== PLAYER) selPanel.append(h('div.sel-row.small', { text: 'Helpless up close: send Bladesmen past its guard.' }));
      }
      selPanel.append(h('div.sel-row.small.muted', { text: def.desc }));
      if (e.hero) selPanel.append(h('div.sel-row.small', { text: def.passive === 'hearthlight' ? 'Hearthlight: allies within 10 m regenerate and take 10% less damage.' : 'Eagle Eye: sees much further than anyone else, and shoots from 16 m.' }));
      return;
    }
    if (e.kind === 'settler') {
      const what = e.job ? JOB_NAMES[e.job] : 'Labourer';
      let doing = 'Idle';
      if (e.fleeing) doing = 'Fleeing to the Keep!';
      else if (e.sleep) doing = e.sleep.in ? 'Asleep at home' : 'Heading home for the night';
      else if (e.arriving) doing = 'Arriving in Kindlehold';
      else if (e.enlisting) doing = 'Going to the Barracks to train';
      else if (e.order) { const why = e.order.auto ? 'on their own: the store runs short' : 'your order'; doing = e.carry ? `Carrying ${e.carry.amt} ${RES_NAMES[e.carry.res].toLowerCase()} to the store (${why})` : `${e.order.kind === 'tree' ? 'Felling trees' : 'Cutting stone'} by hand (${why})`; }
      else if (e.job) doing = e.carry ? `Carrying ${e.carry.amt} ${RES_NAMES[e.carry.res].toLowerCase()}` : `Working at the ${BUILDINGS[w.entities[e.workplace] ? w.entities[e.workplace].type : 'keep'].name}`;
      else if (e.task) doing = { supply: 'Carrying building materials', build: 'Building', haul: 'Hauling goods to the Keep', deliver: 'Delivering provisions', repair: 'Repairing', idle: 'Idle at the hearth' }[e.task.type] || 'Busy';
      selPanel.append(head('settler', what, doing));
      selPanel.append(h('div.sel-row', {}, [h('span', { text: `Health ${Math.ceil(e.hp)}/${e.maxHp}` }), hpBar(e.hp / e.maxHp, 'health')]));
      if (e.owner === PLAYER && !e.order) selPanel.append(h('div.sel-row.small.muted', { text: 'Right-click a tree or rock outcrop to gather there by hand.' }));
      return;
    }
    if (e.kind === 'poi') {
      const info = POI_INFO[e.type];
      const status = { found: e.type === 'hamlet' ? 'Send Maren here to win the hamlet over.' : e.type === 'trader' ? 'Open for trade: see the buttons on the right.' : 'Send anyone here to see what it holds.', done: { cairn: 'Climbed — the view is mapped.', ruin: 'The cache has been recovered.', hamlet: 'Allied: families joined Kindlehold; a tithe comes every payday.', trader: '' }[e.type] }[e.state] || '';
      selPanel.append(head(e.type === 'trader' ? 'taler' : e.type === 'hamlet' ? 'cottage' : e.type === 'ruin' ? 'stone' : 'objective', poiName(session.sim.terrain.map, e), info.desc));
      if (status) selPanel.append(h('div.sel-row.small', { text: status }));
      return;
    }
    if (e.kind === 'deposit') {
      const name = { tree: 'Tree', rock: 'Rock outcrop', iron: 'Iron vein', salt: 'Salt pan' }[e.type];
      const note = e.type === 'iron' ? 'Build an Iron Mine within 10 m.' : e.type === 'salt' ? 'Build a Salt Works within 12 m. Salt pans never run dry.' : `${e.amount} ${e.type === 'tree' ? 'timber' : 'stone'} left`;
      selPanel.append(head(e.type === 'iron' ? 'vein' : e.type, name, note));
    }
  }

  // --- command grid ------------------------------------------------------------------------------
  let cmdMode = 'auto'; // 'auto' | 'build'
  let policyOpen = null; // Keep panel: null = open by itself after five minutes
  let keepMore = false; // Keep buttons: upgrades, hands, research and feast stay folded at the start
  let buildTab = 'goods', lastTabHint = null, pickedTab = null, buildShown = false; // the open group of the build menu
  let confirmDemolish = 0;
  const SHORT = { 'Hold a feast': 'Feast', "Hunter's Hut": 'Hunter', 'Keen Axes': 'Axes', 'Braced Timber': 'Bracing', 'Tempered Blades': 'Blades', 'March Charter': 'Charter', 'Hire labourer': 'Hire', 'Back to work': 'Release', 'Upgrading…': 'Upgrading', 'Steel Mail': 'Mail', 'Veteran Drill': 'Drill', 'Kindle the Line': 'Kindle', 'Beacon Flare': 'Flare', 'Rekindle the Hearth': 'Rekindle', 'Hold position': 'Hold', 'Cancel construction': 'Cancel', 'Set rally point': 'Rally', 'Resume work': 'Resume', 'Pause work': 'Pause', 'Priority on': 'Priority', 'Click again to demolish': 'Confirm', "Woodcutter's Lodge": 'Lodge', 'Iron Mine': 'Mine' };
  function shortLabel(l) { if (SHORT[l]) return SHORT[l]; return l.replace(/^Train /, '').split(' ')[0]; }
  const FORMATION_BUTTONS = [
    ['block', 'fmBlock', 'Block', 'A few deep rows: shields in front, archers behind. Every later march keeps this shape.'],
    ['line', 'fmLine', 'Line', 'One wide rank: everyone fights at once, but the line is thin. Every later march keeps this shape.'],
    ['wedge', 'fmWedge', 'Wedge', 'A spearhead with the toughest at the tip: breaks into a crowd. Every later march keeps this shape.'],
    ['ring', 'fmRing', 'Ring', 'A circle facing out, archers and heroes inside: nobody is caught from behind. Every later march keeps this shape.'],
  ];
  function cmdButton({ ic, label, key, tip, tipTitle, onClick, disabled = false, cost = null, progress = null, cooldown = null, active = false, highlight = false, fullName = false }) {
    const b = h(`button.cmd${active ? '.active' : ''}${highlight ? '.pulse' : ''}`, { type: 'button', 'aria-label': label, 'data-tip': tip || label, 'data-tip-title': tipTitle || label, 'aria-disabled': disabled ? 'true' : 'false' }, [icon(ic, 'icon icon-md'), cost ? null : h('span.cmd-label', { text: shortLabel(label) })]);
    if (key) b.append(h('span.cmd-key', { text: keyLabel(key) }));
    if (cost) { b.append(h('span.cmd-name', { text: /^(Buy|Sell) /.test(label) ? label.replace(/\d+ /, '') : (fullName ? label : shortLabel(label)) })); b.append(costRow(cost, world().players[PLAYER].res)); }
    if (progress !== null) b.append(h('div.cmd-progress', { style: { height: `${Math.round(progress * 100)}%` } }));
    if (cooldown) b.append(h('div.cmd-cooldown', { text: String(Math.ceil(cooldown)) }));
    if (disabled) b.classList.add('disabled');
    b.addEventListener('click', () => { if (!disabled) onClick(); else if (tip) toast(tip.split('.')[0], 'warn'); });
    return b;
  }

  function renderCommands(cmdGrid, cmdTitle) {
    const wasShown = buildShown;
    buildShown = false;
    const w = world();
    const p = w.players[PLAYER];
    const items = sel();
    const bb = bindings();
    const one = items.length === 1 ? items[0] : null;
    const units = items.filter((e) => e.kind === 'unit' && e.owner === PLAYER && !e.downed);
    const activeObj = scenarioOf(w).objectives.find((o) => { const st = w.mission.objectives.find((x) => x.id === o.id); return st && st.state === 'active' && !o.optional; });
    const hl = settings.tutorialHints && activeObj ? activeObj.highlight : null;
    const serfs = items.filter((e) => e.kind === 'settler' && e.owner === PLAYER);
    if (cmdMode !== 'build' && serfs.length && serfs.length === items.length && serfs.some((e) => e.order)) {
      setText(cmdTitle, 'Labourers');
      cmdGrid.append(cmdButton({ ic: 'stop', label: 'Back to work', tip: 'Stop gathering by hand; they return to hauling and building on their own.', onClick: () => input.issue({ type: 'release', ids: serfs.map((e) => e.id) }) }));
      cmdGrid.append(cmdButton({ ic: 'build', label: 'Build…', key: bb.buildMenu, tip: 'Open the construction menu.', onClick: () => { cmdMode = 'build'; dirtySel = true; } }));
      return;
    }
    if (one && one.kind === 'poi' && one.type === 'trader' && one.state !== 'hidden' && cmdMode !== 'build') {
      setText(cmdTitle, 'Trade');
      for (const base of TRADES) {
        const d = priceOf(w, session.sim.terrain.map, one, base);
        const afford = canAfford(w, PLAYER, d.give);
        const got = Object.entries(d.get).map(([r, n]) => `${n} ${RES_NAMES[r].toLowerCase()}`).join(', ');
        const m = (w.market && w.market[base.good]) || 1;
        const trend = m > 1.05 ? ' Prices are high right now.' : m < 0.95 ? ' Prices are low right now.' : '';
        cmdGrid.append(cmdButton({ ic: base.give.taler ? Object.keys(d.get)[0] : 'taler', label: base.label, tipTitle: base.label, tip: (afford ? `You receive ${got}.` : `Not enough to trade. You would receive ${got}.`) + trend, cost: d.give, disabled: !afford, onClick: () => input.issue({ type: 'trade', id: one.id, deal: base.id }) }));
      }
      return;
    }
    if (cmdMode === 'build' || (!items.length) || (serfs.length && serfs.length === items.length)) {
      const hasSalt = all(w, 'deposit').some((d) => d.type === 'salt');
      // the tab with the building the current objective asks for opens by itself (once per objective),
      // but only as the menu opens: a new objective while the player browses only makes its tab pulse
      buildShown = true;
      const want = hl && hl.startsWith('build:') ? hl.slice(6) : hl === 'build' ? 'lodge' : null;
      if (want && BUILDINGS[want] && lastTabHint !== hl && !wasShown) { lastTabHint = hl; buildTab = buildTabOf(want); }
      // a tab the player (or a tip) picked wins over the objective's
      if (pickedTab) { buildTab = pickedTab; pickedTab = null; lastTabHint = hl; }
      const tab = BUILD_TABS.find((t) => t.id === buildTab) || BUILD_TABS[1];
      setText(cmdTitle, `Build · ${tab.label}`);
      const tabRow = h('div.build-tabs', { role: 'tablist', 'aria-label': 'Building groups' });
      for (const t of BUILD_TABS) {
        const lit = t.id !== tab.id && (hl === 'build' ? ['lodge', 'farm'] : want ? [want] : []).some((x) => t.types.includes(x));
        const tb = h(`button.build-tab${t.id === tab.id ? '.active' : ''}${lit ? '.pulse' : ''}`, { type: 'button', role: 'tab', 'aria-selected': t.id === tab.id ? 'true' : 'false', 'aria-label': `${t.label} buildings`, 'data-tip': t.tip, 'data-tip-title': t.label }, [icon(t.ic, 'icon icon-sm'), h('span', { text: t.label })]);
        tb.addEventListener('click', () => { pickedTab = t.id; dirtySel = true; });
        tabRow.append(tb);
      }
      cmdGrid.append(tabRow);
      for (const type of tab.types) {
        if (type === 'road') {
          // stone roads: paid per 2 m stretch as they are laid
          const perCell = roadCellCost(w);
          const perText = Object.entries(perCell).map(([r, n]) => `${n} ${r === 'taler' ? 'Taler' : RES_NAMES[r].toLowerCase()}`).join(' + ');
          cmdGrid.append(cmdButton({
            ic: 'road', label: 'Road', tipTitle: `Stone road (${perText} per 2 m)`,
            tip: `Click where the road starts, then every bend. Everyone walks ${Math.round((ROADS.speed - 1) * 100)}% faster on it — raiders too — and routes keep to it. Only inside your territory; lifting a road gives nothing back.`,
            cost: perCell, disabled: !canAfford(w, PLAYER, perCell), active: input.state.mode === 'road' && !input.state.roadRemove,
            onClick: () => { input.startRoad(); cmdMode = 'auto'; },
          }));
          if (w.roads && w.roads.cells.length) cmdGrid.append(cmdButton({ ic: 'roadRemove', label: 'Lift road', tip: 'Click two points: the road between them is taken up. The stone is not returned.', active: input.state.mode === 'road' && !!input.state.roadRemove, onClick: () => { input.startRoad({ remove: true }); cmdMode = 'auto'; } }));
          continue;
        }
        const def = BUILDINGS[type];
        if (type === 'saltworks' && !hasSalt) continue; // only where the map has salt pans
        const cost = buildCost(w, PLAYER, type);
        const locked = def.requiresTech && !p.techs[def.requiresTech];
        const afford = canAfford(w, PLAYER, cost);
        const short = Object.keys(cost).filter((r) => (p.res[r] || 0) < cost[r]).map((r) => `${cost[r] - Math.floor(p.res[r] || 0)} ${r === 'taler' ? 'Taler' : RES_NAMES[r].toLowerCase()}`);
        cmdGrid.append(cmdButton({
          ic: type, label: def.name, tipTitle: def.name, fullName: true,
          tip: locked ? `Requires the March Charter (research at the Keep). ${def.desc}` : afford ? def.desc : `Still missing: ${short.join(', ')}. ${def.desc}`,
          disabled: locked || !afford, cost, highlight: hl === `build:${type}` || (hl === 'build' && (type === 'lodge' || type === 'farm')),
          onClick: () => { input.startPlacement(type); cmdMode = 'auto'; },
        }));
      }
      if (cmdMode === 'build' && items.length) cmdGrid.append(cmdButton({ ic: 'cancel', label: 'Back', tip: 'Back to commands', onClick: () => { cmdMode = 'auto'; dirtySel = true; } }));
      return;
    }
    if (units.length) {
      const hero = units.find((u) => u.hero);
      setText(cmdTitle, hero && units.length === 1 ? UNITS[hero.type].name : 'Orders');
      cmdGrid.append(cmdButton({ ic: 'move', label: 'Move', tip: 'Then left-click a destination (or simply right-click the ground). Groups keep formation.', onClick: () => input.beginTarget('move'), active: input.state.targetKind === 'move' }));
      cmdGrid.append(cmdButton({ ic: 'attackMove', label: 'Attack-move', key: bb.attackMove, tip: 'Move and fight anything met on the way. Then left-click a target point.', onClick: () => input.beginTarget('attackMove'), active: input.state.targetKind === 'attackMove' }));
      cmdGrid.append(cmdButton({ ic: 'patrol', label: 'Patrol', key: bb.patrol, tip: 'Walk back and forth, engaging enemies.', onClick: () => input.beginTarget('patrol'), active: input.state.targetKind === 'patrol' }));
      cmdGrid.append(cmdButton({ ic: 'stop', label: 'Stop', key: bb.stop, tip: 'Stop and guard the current spot.', onClick: () => input.issue({ type: 'stop', ids: units.map((u) => u.id) }) }));
      cmdGrid.append(cmdButton({ ic: 'hold', label: 'Hold position', key: bb.hold, tip: 'Never move; only strike enemies in reach.', onClick: () => input.issue({ type: 'hold', ids: units.map((u) => u.id) }) }));
      // formations: the shape the group takes on every walk; choosing one re-forms the group where it stands
      if (units.length > 1) {
        const ids = units.map((u) => u.id);
        for (const [shape, ic, label, tip] of FORMATION_BUTTONS) {
          cmdGrid.append(cmdButton({ ic, label, tipTitle: `Formation: ${label}`, tip, active: input.state.formation === shape, onClick: () => {
            input.state.formation = shape; dirtySel = true;
            let cx = 0, cz = 0, sx = 0, sz = 0;
            for (const u of units) { cx += u.x; cz += u.z; sx += Math.sin(u.heading || 0); sz += Math.cos(u.heading || 0); }
            input.issue({ type: 'move', ids, x: cx / units.length, z: cz / units.length, formation: shape, facing: Math.atan2(sx, sz) });
          } }));
        }
      }
      if (hero) {
        heroAbilities(hero).forEach((ab, i) => {
          const cd = Math.max(0, ((hero.abilityCd && hero.abilityCd[ab.id]) || 0) - w.tick) / 20;
          const key = i === 0 ? bb.abilityFlare : bb.abilityKindle;
          cmdGrid.append(cmdButton({ ic: ab.id, label: ab.name, key, tipTitle: `${ab.name} (${ab.cooldown}s cooldown)`, tip: ab.desc, cooldown: cd > 0 ? cd : null, disabled: cd > 0 || hero.downed, active: input.state.targetKind === ab.id, onClick: () => input.beginTarget(ab.id), highlight: hl === 'army' && cd <= 0 }));
        });
      }
      return;
    }
    if (one && one.kind === 'building' && one.owner === PLAYER) {
      const def = BUILDINGS[one.type];
      setText(cmdTitle, def.name);
      // priority: served first by workers and carriers (a few buildings at a time)
      const prioButton = () => {
        if (!canPrioritise(one)) return;
        const n = all(w, 'building').filter((x) => x.owner === PLAYER && x.priority && x.state !== 'destroyed').length;
        const cap = priorityCap(w);
        const full = !one.priority && n >= cap;
        cmdGrid.append(cmdButton({ ic: 'priority', label: one.priority ? 'Priority on' : 'Priority', tipTitle: `Priority (${n}/${cap} in use)`,
          tip: one.priority ? 'Served first by workers and carriers. Click to take the priority away.' : full ? `At most ${cap} buildings can have priority at once. Take it away from another first.` : one.state === 'site' ? 'Carriers bring this site its materials first and builders come here first. Adds no hands: other work waits.' : 'Workers fill this workshop first, and carriers pick up and deliver here first. Adds no hands: other work waits.',
          active: !!one.priority, disabled: full, onClick: () => { input.issue({ type: 'setPriority', id: one.id, on: !one.priority }); setTimeout(() => { dirtySel = true; }, 120); } }));
      };
      if (one.state === 'site') {
        prioButton();
        cmdGrid.append(cmdButton({ ic: 'cancel', label: 'Cancel construction', tip: 'Refunds undelivered materials in full, delivered ones by half once work has begun.', onClick: () => { input.issue({ type: 'cancel', id: one.id }); input.setSelection([]); } }));
        return;
      }
      if (one.state !== 'active') return;
      // at the start of a game the Keep offers only the essentials; the rest unlocks after five
      // minutes, with the first study or when the current goal points at it ("More…" opens it earlier)
      const fold = one.type === 'keep' && one.owner === PLAYER && !keepMore && w.tick < 5 * 1200 && !hl && !p.research && !TECH_ORDER.some((id) => p.techs[id]);
      // upgrade to the next level (or its progress)
      const up = fold ? null : nextUpgrade(one);
      if (up || one.upgrade) {
        if (one.upgrade) cmdGrid.append(cmdButton({ ic: 'bracing', label: 'Upgrading…', tipTitle: `Upgrading to ${up ? up.name : ''}`, tip: up ? up.desc : '', progress: one.upgrade.progress, disabled: true, onClick: () => {} }));
        else {
          const why = upgradeBlocker(w, PLAYER, one);
          const afford = canAfford(w, PLAYER, up.cost);
          const short = up.cost.tools && (p.res.tools || 0) < up.cost.tools ? 'Needs tools: build a Smithy and keep it supplied with iron and timber.' : 'Not enough resources.';
          cmdGrid.append(cmdButton({ ic: 'bracing', label: `Upgrade to ${up.name}`, tipTitle: `Upgrade to ${up.name} (level ${levelOf(one) + 1})`, tip: why ? `${why}. ${up.desc}` : afford ? `${up.desc} Takes ${up.time}s; the building keeps working.` : `${short} ${up.desc}`, cost: up.cost, disabled: !!why || !afford, onClick: () => input.issue({ type: 'upgrade', id: one.id }) }));
        }
      }
      if (one.type === 'keep') {
        if (!one.lit) cmdGrid.append(cmdButton({ ic: 'rekindle', label: 'Rekindle the Hearth', tip: 'Light the keep fire. Settlers will return to Kindlehold.', highlight: hl === 'keep', onClick: () => input.issue({ type: 'rekindle' }) }));
        else {
          const full = (p.housed ?? p.pop) >= p.popCap;
          cmdGrid.append(cmdButton({ ic: 'settler', label: 'Hire labourer', tipTitle: `Hire a labourer (${HIRE_COST} Taler)`, tip: full ? 'No free housing — build Cottages first.' : p.res.taler < HIRE_COST ? `Not enough Taler. Taxes come in every payday.` : 'A labourer joins at once, straight from the Keep.', cost: { taler: HIRE_COST }, disabled: full || p.res.taler < HIRE_COST, onClick: () => input.issue({ type: 'hireSettler' }) }));
          // Hearthhands: bunk in the Keep (no house), build, carry and gather by hand; fed and paid
          const nh = handsOf(w, PLAYER), capH = handsCap(w, PLAYER), cantH = nh >= capH || !canAfford(w, PLAYER, HAND.cost);
          if (!fold) cmdGrid.append(cmdButton({ ic: 'hearthhand', label: `Hire Hearthhand (${nh}/${capH})`, tipTitle: `Hire a Hearthhand (${HAND.cost.taler} Taler, ${HAND.wage} Taler wage each payday)`,
            tip: nh >= capH ? 'Every bunk in the Keep is taken — upgrade the Keep for more.' : !canAfford(w, PLAYER, HAND.cost) ? 'Not enough Taler. Taxes come in every payday.' : 'A Hearthhand sleeps in the Keep, needs no house and eats with everyone. Builds, carries and fells trees or cuts stone by hand; never takes a workplace or joins the army.',
            cost: HAND.cost, disabled: cantH, onClick: () => input.issue({ type: 'hireHand' }) }));
        }
        for (const id of fold ? [] : TECH_ORDER) {
          const t = TECHS[id];
          const done = p.techs[id];
          if (done) continue; // finished studies are listed in the Keep panel, not as buttons
          const why = researchBlocker(w, PLAYER, id);
          const running = p.research && p.research.techId === id;
          cmdGrid.append(cmdButton({
            ic: id, label: t.name, tipTitle: `${t.name} · ${t.branch}${done ? ' (done)' : ''}`,
            tip: done ? t.desc : running ? `Researching… ${t.desc}` : why ? `${why}. ${t.desc}` : `${t.desc} (${t.time}s)`,
            disabled: !!why && !running, cost: done ? null : t.cost, progress: running ? p.research.progress : null, active: done,
            highlight: hl === 'research' && !why,
            onClick: () => input.issue({ type: 'research', techId: id }),
          }));
        }
        if (one.lit && !fold) {
          const feasting = (p.feastUntil || 0) > w.tick;
          const rest = p.feastUntil ? p.feastUntil + FEAST.cooldown - w.tick : 0;
          const canFeast = canAfford(w, PLAYER, FEAST.cost);
          const tip = feasting ? 'The feast is under way.' : rest > 0 ? `The hall is still recovering from the last feast: ready in ${fmtTime(rest / 20)}.`
            : canFeast ? `Everyone celebrates in the great hall: motivation +${FEAST.stability} for three minutes. The next feast can follow five minutes after it.` : 'Not enough Taler or provisions for a feast.';
          cmdGrid.append(cmdButton({ ic: 'feast', label: 'Hold a feast', tipTitle: 'Hold a feast', tip, cost: FEAST.cost, disabled: feasting || rest > 0 || !canFeast, onClick: () => input.issue({ type: 'feast' }) }));
        }
        cmdGrid.append(cmdButton({ ic: 'build', label: 'Build…', key: bb.buildMenu, tip: 'Open the construction menu.', highlight: hl && hl.startsWith('build'), onClick: () => { cmdMode = 'build'; dirtySel = true; } }));
        if (fold) cmdGrid.append(cmdButton({ ic: 'bracing', label: 'More…', tip: 'Keep upgrades, Hearthhands, research and feasts. They open by themselves after five minutes.', onClick: () => { keepMore = true; dirtySel = true; forceCmd = true; } }));
        return;
      }
      if (one.type === 'barracks') {
        for (const type of RECRUITABLE) {
          const u = UNITS[type];
          const afford = canAfford(w, PLAYER, u.cost);
          const locked = (u.requiresLevel || 1) > levelOf(one);
          cmdGrid.append(cmdButton({ ic: type, label: `Train ${u.name}`, tipTitle: u.name, tip: locked ? `${u.requiresLevel >= 3 ? 'Needs the Siege Yard: upgrade this Barracks to level 3' : 'Needs the Drill Yard: upgrade this Barracks'}. ${u.desc}` : afford ? `${u.desc} Uses one idle settler.` : `Not enough resources. ${u.desc}`, cost: u.cost, disabled: locked || !afford || one.queue.length >= 5, highlight: hl === 'build:barracks' && !locked, onClick: () => input.issue({ type: 'recruit', building: one.id, unitType: type }) }));
        }
        cmdGrid.append(cmdButton({ ic: 'patrol', label: 'Set rally point', tip: 'Right-click the ground while the Barracks is selected.', onClick: () => toast('Right-click the ground to set the rally point', 'info') }));
      }
      if (def.slots) {
        prioButton();
        cmdGrid.append(cmdButton({ ic: one.paused ? 'play' : 'pause', label: one.paused ? 'Resume work' : 'Pause work', tip: one.paused ? 'Let workers return to this building.' : 'Frees its workers for other work: hauling, building, other workplaces or soldier training. Useful when goods pile up or people are short.', active: !!one.paused, onClick: () => input.issue({ type: 'toggleWork', id: one.id }) }));
      }
      if (canMove(one)) {
        cmdGrid.append(cmdButton({ ic: 'move', label: 'Move', tipTitle: 'Move this building', tip: one.upgrade ? 'Wait until the upgrade is finished.' : 'Choose a new place: the building is taken down and put up again there. The materials come along and its level is kept; only the building time is spent again.', disabled: !!one.upgrade, active: input.state.moveId === one.id, onClick: () => input.startPlacement(one.type, { moveId: one.id }) }));
      }
      const demoArmed = performance.now() - confirmDemolish < 3000;
      cmdGrid.append(cmdButton({ ic: 'demolish', label: demoArmed ? 'Click again to demolish' : 'Demolish', tip: 'Tear down this building (30% refund). Click twice to confirm.', active: demoArmed, onClick: () => {
        if (performance.now() - confirmDemolish < 3000) { input.issue({ type: 'demolish', id: one.id }); input.setSelection([]); confirmDemolish = 0; }
        else { confirmDemolish = performance.now(); dirtySel = true; toast('Click Demolish again to confirm', 'warn'); }
      } }));
      return;
    }
    setText(cmdTitle, '');
  }

  // --- periodic refresh ------------------------------------------------------------------------
  let t = 0, slow = 0;
  function update(dt) {
    const w = world();
    const p = w.players[PLAYER];
    t += dt; slow += dt;
    pumpMessages(dt);
    floaters.update(dt);
    heroMark.update();
    minimap.update(dt);
    // drag box
    const st = input.state;
    if (st.box) {
      boxEl.hidden = false;
      Object.assign(boxEl.style, { left: `${Math.min(st.box.x0, st.box.x1)}px`, top: `${Math.min(st.box.y0, st.box.y1)}px`, width: `${Math.abs(st.box.x1 - st.box.x0)}px`, height: `${Math.abs(st.box.y1 - st.box.y0)}px` });
    } else boxEl.hidden = true;
    // banner
    if (st.mode === 'place') {
      banner.hidden = false;
      const reason = session.overlay ? session.overlay.placementReason : '';
      setText(banner, `${st.moveId != null ? 'Moving' : 'Placing'} ${BUILDINGS[st.placeType].name} — left-click to ${st.moveId != null ? 'choose the new place (materials come along, only building time is spent)' : 'build'}, ${keyLabel(bindings().rotateLeft)}/${keyLabel(bindings().rotateRight)} to rotate, right-click to cancel${reason ? ' · ' + reason : ''}`);
      banner.classList.toggle('bad', !!reason);
    } else if (st.mode === 'road') {
      banner.hidden = false;
      const info = session.overlay ? session.overlay.roadInfo : null;
      const reason = info && !info.ok ? info.reason : '';
      const verb = st.roadRemove ? 'Lifting a road' : 'Laying a stone road';
      const what = !st.roadStart ? 'left-click where it starts' : st.roadRemove ? 'left-click where the stretch ends' : `left-click the next bend${info && info.cost && info.cost.stone ? ` (${Object.entries(info.cost).map(([r, n]) => `${n} ${r === 'taler' ? 'Taler' : RES_NAMES[r].toLowerCase()}`).join(' + ')})` : ''}`;
      setText(banner, `${verb} — ${what}, right-click to ${st.roadStart ? 'end the road' : 'stop'}${reason ? ' · ' + reason : ''}`);
      banner.classList.toggle('bad', !!reason);
    } else if (st.mode === 'target') {
      banner.hidden = false; banner.classList.remove('bad');
      const AB_HINT = { flare: 'Beacon Flare — left-click where the lantern should burst', volley: 'Arrow Storm — left-click where the arrows should fall', mark: 'Hunter\'s Mark — left-click the enemies to mark' };
      setText(banner, AB_HINT[st.targetKind] ? `${AB_HINT[st.targetKind]} (right-click to cancel)` : `${{ patrol: 'Patrol', move: 'Move', attackMove: 'Attack-move' }[st.targetKind] || 'Order'} — left-click a destination (right-click to cancel)`);
    } else banner.hidden = true;
    if (t < 0.2 && dt !== 0) return; // dt 0 = explicit redraw (e.g. frozen frame): refresh now
    t = 0;
    // resources + rates over the last minute
    while (resHistory.length && w.tick - resHistory[0].tick > 1200) resHistory.shift();
    const rates = {};
    for (const r of RESOURCES) rates[r] = 0;
    for (const r of resHistory) if (r.res in rates) rates[r.res] += r.delta;
    let goods = false;
    for (const r of RESOURCES) {
      if (CHAIN_GOODS[r]) {
        const show = p.res[r] > 0 || all(w, 'building').some((b) => b.owner === PLAYER && b.type === CHAIN_GOODS[r]);
        if (resEls[r].el.hidden === show) resEls[r].el.hidden = !show;
        if (!show) continue;
        goods = true;
      }
      setText(resEls[r].val, Math.floor(p.res[r]));
      const rt = Math.round(rates[r]);
      setText(resEls[r].rate, rt ? `${rt > 0 ? '+' : ''}${rt}/min` : '');
      const rc = `res-rate ${rt < 0 ? 'neg' : 'pos'}`;
      if (resEls[r].rate.className !== rc) resEls[r].rate.className = rc; // untouched DOM is not repainted
    }
    if (goodsRibbon.hidden === goods) { goodsRibbon.hidden = !goods; hud.classList.toggle('has-goods', goods); }
    setText(popVal, `${p.housed ?? p.pop}/${p.popCap} homes`);
    { const c = censusOf(w, PLAYER); const tip = `${censusLines(c).join('\n')}\nClick for the full list.`; if (popEl.getAttribute('data-tip') !== tip) popEl.setAttribute('data-tip', tip); }
    renderPeople();
    renderDiplomacy();
    lastRates = rates;
    renderEconomy();
    updateTips();
    updateUndo();
    adviceTimer += 0.25;
    // Osric blinks now and then (one quarter-second tick every few seconds)
    blinkTick = (blinkTick + 1) % 19;
    advisor.classList.toggle('blink', blinkTick === 0 && !document.documentElement.classList.contains('reduced-motion'));
    if (adviceTimer >= 12) { adviceTimer = 0; adviceIdx++; updateAdvisor(true); } else updateAdvisor();
    const idle = all(w, 'settler').filter((s) => s.owner === PLAYER && !s.job).length;
    setText(idleVal, `${idle} labourers${p.hands ? ` (${p.hands} hearthhands)` : ''}`);
    popEl.classList.toggle('warn', (p.housed ?? p.pop) >= p.popCap);
    stabBar.style.width = `${Math.round(p.stability)}%`;
    stabBar.className = `meter-fill ${p.stability < 30 ? 'bad' : p.stability < 55 ? 'mid' : 'good'}`;
    stabEl.setAttribute('aria-label', `Motivation ${Math.round(p.stability)} of 100`);
    // what lifts and lowers it, refreshed once a second (the tooltip reads it when shown)
    if (w.tick % 20 === 0) {
      const parts = motivationParts(w, PLAYER).map(([k, v]) => { const r = Math.round(v); return `${k} ${r > 0 ? '+' : ''}${r}`; }).join(' · ');
      const tip = `${Math.round(p.stability)} of 100, heading for ${Math.round(p.stabilityTarget ?? p.stability)}. ${parts}. Motivated townsfolk work faster; below 30 nobody new comes, below 15 settlers leave. Feasts, hot meals, bread, low taxes and Wells lift it; townsfolk without work and long walks from the Cottages to the workshops lower it.`;
      if (tip !== motTip) { motTip = tip; stabEl.setAttribute('data-tip', tip); }
    }
    // clock
    const hour = w.time.hour;
    const hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60);
    clear(clockIcon).append(icon(hour > 6 && hour < 19 ? 'sun' : 'moon', 'icon icon-sm'));
    const ss = seasonAt(w.tick);
    // season: compact (the top bar must stay clear of the ribbon at 1280 px); details in the tooltip
    const season = ss.winter ? ` · ❄ ${fmtTime(ss.untilEnd / 20)}` : ss.untilNext <= 60 * 20 ? ` · ❄ in ${fmtTime(ss.untilNext / 20)}` : '';
    // time of day first and unmistakable; the elapsed match time lives in the tooltip
    const day = w.time.day || 1;
    setText(clockText, `Day ${day} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}${season}`);
    clockText.setAttribute('data-tip', `Time of day ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} (a day lasts about ${Math.round(w.time.dayLengthTicks / 1200 * 0.78)} minutes; nights pass quickly). Played ${fmtTime(w.tick / 20)}. ${ss.winter ? `Winter: crops grow slowly, the river is frozen. Thaw in ${fmtTime(ss.untilEnd / 20)}.` : `Summer. Next winter in ${fmtTime(ss.untilNext / 20)}.`}`);
    const nightNow = hour >= 20 || hour < 5.5;
    if (skipping != null && !nightNow) { session.loop.setSpeed(skipping); skipping = null; }
    nightBtn.hidden = !nightNow || skipping != null;
    setText(speedBtn, session.loop.isPaused() ? 'II' : `${session.loop.getSpeed()}×`);
    // raid countdown
    if (w.ai.raidTick != null && w.ai.state === 'build' && w.mission.flags.raidWarned) {
      raidTimer.hidden = false; setText(raidTimer, `${enemyFaction(w).short} attack in ${fmtTime((w.ai.raidTick - w.tick) / 20)}`);
    } else if (w.ai.state === 'raid') { raidTimer.hidden = false; setText(raidTimer, 'Raid in progress!'); }
    else if (w.ai.wave >= 1) {
      const cfg = aiSettings(w);
      const left = Math.max(0, cfg.reserves - (w.ai.spawned || 0));
      raidTimer.hidden = false;
      setText(raidTimer, left > 0 ? `Scouts: the ${enemyFaction(w).short} can still muster about ${left} more warriors` : `Scouts: the ${enemyFaction(w).short} reserves are exhausted — strike now!`);
    } else raidTimer.hidden = true;
    // selection/commands refresh when content changes or twice per second
    const key = `${w.selection.ids.join(',')}|${cmdMode}|${st.mode}|${st.targetKind}`;
    if (key !== lastSelKey) { lastSelKey = key; dirtySel = true; forceCmd = true; }
    if (dirtySel || slow > 0.5) {
      slow = 0; dirtySel = false;
      // build off-DOM and swap only when the markup changed, so clicks are never lost
      const s2 = h('div'); renderSelection(s2);
      patchChildren(selPanel, s2, false);
      const g2 = h('div'), t2 = h('div'); renderCommands(g2, t2);
      patchChildren(cmdGrid, g2, forceCmd); forceCmd = false;
      setText(cmdTitle, t2.textContent);
    }
    if (dirtyObjectives || w.tick % 100 < 5) { renderObjectives(); dirtyObjectives = false; }
    renderGroups();
  }

  return {
    el: hud,
    update,
    toast,
    openBuildMenu() { cmdMode = cmdMode === 'build' ? 'auto' : 'build'; dirtySel = true; },
    toggleEconomy: () => toggleEconomy(),
    toggleHelp: () => toggleHelp(),
    undo: () => undo(),
    selectionChanged() { cmdMode = 'auto'; dirtySel = true; },
    dispose() { unsub.forEach((u) => u()); floaters.dispose(); heroMark.dispose(); hud.remove(); root.classList.remove('tip-on'); },
  };
}
