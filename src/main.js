import * as THREE from 'three';
import './style.css';
import { createWorld, CROPS } from './world.js';
import { createPlayer } from './player.js';
import { createAudio } from './audio.js';
import { createEffects } from './fx.js';
import { createChickens } from './chickens.js';
import { WEATHERS, weatherForDay, createRain } from './weather.js';
import {
  TAB_ID,
  readSave,
  readBackup,
  readLegacy,
  readRawMain,
  writeSave,
  clearSaves,
  preserveUnreadable,
} from './save.js';

/* ------------------------------- renderer ------------------------------- */
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Filmic highlight roll-off without the washed-out saturation ACES brings.
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();

// A vertical gradient sky, repainted as the day turns; a touch of fog gives the
// far corner of the island some depth without hiding it.
const skyCanvas = document.createElement('canvas');
skyCanvas.width = 4;
skyCanvas.height = 256;
const skyContext = skyCanvas.getContext('2d');
const skyTexture = new THREE.CanvasTexture(skyCanvas);
skyTexture.colorSpace = THREE.SRGBColorSpace;
scene.background = skyTexture;
scene.fog = new THREE.Fog(0xbfe9f7, 52, 165);

/* Fit the whole island on any aspect ratio, portrait included. */
let baseViewHeight = 17;
// The island gets bigger with each land tier, so the camera pulls back a little.
const LAND_VIEW = [1, 1.12, 1.26];
let viewScale = 1;
let viewTarget = 1;
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 140);
camera.position.set(24, 27, 24);
camera.lookAt(0, 1, 0);

/* -------------------------------- lights -------------------------------- */
const hemi = new THREE.HemisphereLight(0xdff1ff, 0x77855a, 0.55);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff3d6, 2.6);
sun.position.set(12, 22, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 2;
sun.shadow.camera.left = -16;
sun.shadow.camera.right = 16;
sun.shadow.camera.top = 16;
sun.shadow.camera.bottom = -16;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 80;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
// The sun creeps across the sky, so a half-rate shadow pass is invisible and
// saves a full depth render every other frame.
sun.shadow.autoUpdate = false;
sun.shadow.needsUpdate = true;
scene.add(sun);
scene.add(sun.target);

// Cool bounce from the sky on the shadow side, so shadows read as blue-ish
// rather than black.
const fill = new THREE.DirectionalLight(0xc4dcff, 0.22);
fill.position.set(-14, 9, -11);
scene.add(fill);

/* --------------------------------- world -------------------------------- */
const world = createWorld(scene);
const player = createPlayer(scene);
const chickens = createChickens(scene, world, {
  canStand(x, z) {
    const tile = world.tileAtWorld(x, z);
    return Boolean(tile) && !tile.locked && tile.type === 'grass' && !tile.blocked && !tile.wild;
  },
});

/* ------------------------------ highlight ------------------------------- */
const highlight = new THREE.Group();
const highlightPlate = new THREE.Mesh(
  new THREE.PlaneGeometry(0.94, 0.94),
  new THREE.MeshBasicMaterial({
    color: 0xfff1a8,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  }),
);
highlightPlate.rotation.x = -Math.PI / 2;
highlightPlate.position.y = 0.081;
const highlightEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(0.97, 0.02, 0.97)),
  new THREE.LineBasicMaterial({ color: 0xfff6c9, transparent: true, opacity: 0.9 }),
);
highlightEdges.position.y = 0.081;
highlight.add(highlightPlate, highlightEdges);
highlight.visible = false;
scene.add(highlight);

/* ------------------------------- feedback -------------------------------- */
const audio = createAudio();
const fx = createEffects(scene, camera, document.getElementById('floatLayer'));
const rain = createRain(scene);

const soundBtn = document.getElementById('soundBtn');

function syncSoundButton() {
  const muted = audio.isMuted();
  soundBtn.textContent = muted ? '🔇' : '🔊';
  soundBtn.classList.toggle('muted', muted);
  soundBtn.setAttribute('aria-pressed', String(muted));
  soundBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
}

soundBtn.addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(!audio.isMuted());
  syncSoundButton();
});

syncSoundButton();

// Browsers only allow audio after a gesture; the first tap or key starts it.
const unlockAudio = () => audio.unlock();
window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
window.addEventListener('keydown', unlockAudio, { once: true, capture: true });

/* --------------------------------- state -------------------------------- */
const state = {
  coins: 60,
  seeds: { wheat: 6, carrot: 2, pumpkin: 0 },
  produce: { wheat: 0, carrot: 0, pumpkin: 0, egg: 0 },
  tool: 'hoe',
  seed: 'wheat',
  water: 1,
  day: 1,
  timeOfDay: 8 * 3600,
  upgrades: { can: false, hoe: false, plots: false, growth: false, land2: false, land3: false },
  landTier: 1,
  stats: { harvested: 0, planted: 0, watered: 0, earned: 0, upgrades: 0 },
  goalIndex: 0,
  zoom: 1,
};

/* ------------------------------ progression ----------------------------- */
const GOALS = [
  { label: 'Harvest 3 crops', stat: 'harvested', target: 3, reward: 40 },
  { label: 'Water 6 plots', stat: 'watered', target: 6, reward: 50 },
  { label: 'Sell 200c of produce', stat: 'earned', target: 200, reward: 80 },
  { label: 'Harvest 12 crops', stat: 'harvested', target: 12, reward: 120 },
  { label: 'Buy any upgrade', stat: 'upgrades', target: 1, reward: 100 },
  { label: 'Harvest 25 crops', stat: 'harvested', target: 25, reward: 250 },
  { label: 'Sell 1000c of produce', stat: 'earned', target: 1000, reward: 400 },
];

const UPGRADES = {
  can: { name: 'Bigger watering can', cost: 120, msg: 'Bigger can — 10 plots per refill 💧' },
  hoe: { name: 'Quick hoe', cost: 180, msg: 'Quick hoe — one swing tills a 5-plot patch ⛏️' },
  growth: { name: 'Rich compost', cost: 220, msg: 'Rich compost — crops grow 25% faster 🌱' },
  plots: { name: 'Clear the overgrown patch', cost: 260, msg: 'Cleared the overgrown patch — 9 new plots 🌿' },
  land2: {
    name: 'Farm land (tier 2)',
    cost: 300,
    tier: 2,
    msg: 'Tier 2 farmland — 60 new plots rise around the island 🏞️',
  },
  land3: {
    name: 'Farm land (tier 3)',
    cost: 600,
    tier: 3,
    msg: 'Tier 3 farmland — 68 more plots, the whole island is yours 🏞️',
  },
};

/** What each purchased upgrade does, for the HUD strip. */
const PERKS = [
  { key: 'can', icon: '🪣', label: 'Bigger can', title: 'Bigger watering can — 10 plots per refill' },
  { key: 'growth', icon: '🌱', label: '+25% growth', title: 'Rich compost — crops grow 25% faster' },
  { key: 'hoe', icon: '⛏️', label: 'Quick hoe', title: 'Quick hoe — one swing tills a 5-plot patch' },
  { key: 'plots', icon: '🌿', label: '+9 plots', title: 'Overgrown patch cleared — 9 extra plots' },
  { key: 'land2', tier: 2, icon: '🏞️', label: 'Tier 2 land', title: 'Farm expanded to tier 2 — 60 new plots' },
  { key: 'land3', tier: 3, icon: '🏞️', label: 'Tier 3 land', title: 'Farm expanded to tier 3 — 68 more plots' },
];

const COMPOST_BONUS = 1.25;
const EGG_PRICE = 18;

const spawn = { x: 0.5, z: 3.5 };
player.setPosition(spawn.x, spawn.z);

/* --------------------------------- HUD ---------------------------------- */
const el = {
  coins: document.getElementById('coins'),
  clock: document.getElementById('clock'),
  dayLabel: document.getElementById('dayLabel'),
  basket: document.getElementById('basket'),
  waterFill: document.getElementById('waterFill'),
  weatherPill: document.getElementById('weatherPill'),
  weatherIcon: document.getElementById('weatherIcon'),
  weatherLabel: document.getElementById('weatherLabel'),
  seedCount: document.getElementById('seedCount'),
  seedChips: document.getElementById('seedChips'),
  hotbar: document.getElementById('hotbar'),
  market: document.getElementById('market'),
  marketBtn: document.getElementById('marketBtn'),
  closeMarket: document.getElementById('closeMarket'),
  sellAll: document.getElementById('sellAll'),
  resetFarm: document.getElementById('resetFarm'),
  toast: document.getElementById('toast'),
  goalCard: document.getElementById('goalCard'),
  perks: document.getElementById('perks'),
  goalLabel: document.getElementById('goalLabel'),
  goalStep: document.getElementById('goalStep'),
  goalFill: document.getElementById('goalFill'),
  goalProgress: document.getElementById('goalProgress'),
  goalReward: document.getElementById('goalReward'),
};

for (const key of Object.keys(CROPS)) {
  const chip = document.createElement('button');
  chip.className = 'seed-chip';
  chip.dataset.seed = key;
  chip.innerHTML = `<span>${CROPS[key].emoji}</span><span>${CROPS[key].name}</span><b data-count>0</b>`;
  chip.addEventListener('click', () => {
    state.seed = key;
    selectTool('seed');
  });
  el.seedChips.appendChild(chip);
}

for (const btn of el.hotbar.querySelectorAll('.slot')) {
  btn.addEventListener('click', () => selectTool(btn.dataset.tool));
}

let toastTimer = null;
function toast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2400);
}

function syncHUD() {
  el.coins.textContent = Math.floor(state.coins);
  el.basket.textContent = Object.values(state.produce).reduce((a, b) => a + b, 0);
  el.waterFill.style.width = `${Math.round(state.water * 100)}%`;
  el.seedCount.textContent = state.seeds[state.seed] ?? 0;

  for (const chip of el.seedChips.querySelectorAll('.seed-chip')) {
    const key = chip.dataset.seed;
    chip.classList.toggle('active', key === state.seed);
    chip.classList.toggle('empty', (state.seeds[key] ?? 0) <= 0);
    chip.querySelector('[data-count]').textContent = state.seeds[key] ?? 0;
  }

  for (const btn of el.hotbar.querySelectorAll('.slot')) {
    btn.classList.toggle('active', btn.dataset.tool === state.tool);
  }

  for (const key of [...Object.keys(CROPS), 'egg']) {
    const qty = document.getElementById(`qty-${key}`);
    if (qty) qty.textContent = state.produce[key] ?? 0;
    const row = el.market.querySelector(`[data-seed="${key}"]`);
    if (row) row.dataset.have = state.seeds[key] ?? 0;
  }

  for (const btn of document.querySelectorAll('[data-buy-upgrade]')) {
    const key = btn.dataset.buyUpgrade;
    const upgrade = UPGRADES[key];
    if (!upgrade) continue;
    if (upgrade.tier) {
      const owned = state.landTier >= upgrade.tier;
      const next = state.landTier === upgrade.tier - 1;
      btn.textContent = owned ? 'Owned' : next ? `${upgrade.cost}c` : `Tier ${upgrade.tier - 1} first`;
      btn.classList.toggle('owned', owned);
      btn.disabled = !next;
      continue;
    }
    const owned = Boolean(state.upgrades[key]);
    btn.textContent = owned ? 'Owned' : `${upgrade.cost}c`;
    btn.classList.toggle('owned', owned);
    btn.disabled = owned;
  }

  const landLabel = document.getElementById('landTier');
  if (landLabel) landLabel.textContent = `tier ${state.landTier} of 3`;

  updateGoalCard();
  renderPerks();
}

function updateGoalCard() {
  const goal = GOALS[state.goalIndex];
  const total = GOALS.length;
  el.goalStep.textContent = `${Math.min(state.goalIndex + (goal ? 1 : 0), total)}/${total}`;

  if (!goal) {
    el.goalCard.classList.add('done');
    el.goalLabel.textContent = 'All goals complete — enjoy the farm';
    el.goalFill.style.width = '100%';
    el.goalProgress.textContent = 'Done';
    el.goalReward.textContent = '🎉';
    return;
  }

  el.goalCard.classList.remove('done');
  const have = Math.min(state.stats[goal.stat] || 0, goal.target);
  el.goalLabel.textContent = goal.label;
  el.goalFill.style.width = `${Math.round((have / goal.target) * 100)}%`;
  el.goalProgress.textContent = `${have} / ${goal.target}`;
  el.goalReward.textContent = `+${goal.reward}c`;
}

let lastPerkSignature = 'none';

/** Shows the upgrades the farm owns as a small strip under the goal card. */
function renderPerks() {
  const owned = PERKS.filter((perk) => (perk.tier ? state.landTier >= perk.tier : state.upgrades[perk.key]));
  const signature = owned.map((perk) => perk.key).join(',');
  if (signature === lastPerkSignature) {
    positionPerks();
    return;
  }
  lastPerkSignature = signature;

  el.perks.textContent = '';
  el.perks.hidden = owned.length === 0;
  for (const perk of owned) {
    const node = document.createElement('span');
    node.className = 'perk';
    node.title = perk.title;
    node.innerHTML = `<span>${perk.icon}</span>${perk.label}`;
    el.perks.appendChild(node);
  }
  positionPerks();
}

/** Keeps the strip tucked under the goal card, whatever its height. */
function positionPerks() {
  if (!el.perks || el.perks.hidden) return;
  el.perks.style.top = `${Math.round(el.goalCard.getBoundingClientRect().bottom + 8)}px`;
}

/** Hands out every goal the farm has now earned and moves the chain along. */
function checkGoals() {
  let finished = 0;
  while (state.goalIndex < GOALS.length) {
    const goal = GOALS[state.goalIndex];
    if ((state.stats[goal.stat] || 0) < goal.target) break;
    state.coins += goal.reward;
    state.goalIndex += 1;
    finished += 1;
  }
  if (!finished) return;

  const last = GOALS[state.goalIndex - 1];
  markDirty();
  syncHUD();
  audio.play('goal');
  toast(`Goal complete — ${last.label} · +${last.reward}c 🎉`);
}

/* -------------------------------- weather ------------------------------- */
let weather = WEATHERS.sunny;

/** Reads today's weather from the day number and applies it everywhere. */
function applyWeather() {
  const key = weatherForDay(state.day);
  weather = WEATHERS[key];
  el.weatherIcon.textContent = weather.icon;
  el.weatherLabel.textContent = weather.label;
  el.weatherPill.dataset.weather = key;
  el.weatherPill.title = `${weather.label} — ${weather.note}`;
  const compost = state.upgrades.growth ? COMPOST_BONUS : 1;
  world.setClimate({ growth: weather.growth * compost, dry: weather.dry });
  rain.setActive(key === 'rain');
  audio.setWeather(key);
}

function waterCost() {
  return state.upgrades.can ? 0.085 : 0.16;
}

function selectTool(tool) {
  state.tool = tool;
  syncHUD();
}

function updateClockLabel() {
  const hours = state.timeOfDay / 3600;
  const hh = Math.floor(hours);
  const mm = Math.floor((hours - hh) * 60);
  el.clock.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  el.dayLabel.textContent = `Day ${state.day}`;
}

/* -------------------------------- tools --------------------------------- */
function refillWater() {
  if (state.water > 0.97) {
    toast('The watering can is already full');
    return;
  }
  state.water = 1;
  audio.play('water');
  toast('Refilled the watering can at the pond 💧');
  syncHUD();
}

/** Takes an egg from a chicken, if she has one ready. */
function collectEgg(chicken) {
  if (!chickens.collect(chicken)) {
    toast('No egg yet — she is busy pecking 🐔');
    return;
  }
  state.produce.egg = (state.produce.egg || 0) + 1;
  markDirty();
  audio.play('cluck');
  const spot = chickens.position(chicken);
  fx.burst(
    { x: spot.x, y: 0.35, z: spot.z },
    { color: 0xfff1d0, count: 10, speed: 0.7, up: 1.5, spread: 0.2, life: 0.5 },
  );
  fx.floatAt({ x: spot.x, y: 0.95, z: spot.z }, '+1 🥚', 'crop');
  toast('Collected an egg 🥚 — sell it at the market');
  syncHUD();
}

function collect(tile) {
  const type = world.harvest(tile);
  if (!type) return;
  state.produce[type] += 1;
  state.stats.harvested += 1;
  markDirty();
  audio.play('harvest');
  fx.burst(
    { x: tile.x, y: 0.5, z: tile.z },
    { color: 0xffe08a, count: 18, speed: 1.2, up: 2.4, spread: 0.32, life: 0.7 },
  );
  fx.floatAt(
    { x: tile.x, y: 0.95, z: tile.z },
    `${CROPS[type].emoji} +${CROPS[type].sell}c`,
    'coin',
  );
  toast(`${CROPS[type].emoji} Harvested ${CROPS[type].name.toLowerCase()}!`);
  syncHUD();
  checkGoals();
}

function useTool(tile) {
  if (!tile) return;

  if (tile.pond) {
    refillWater();
    return;
  }
  if (tile.blocked) {
    toast('The barn, trees and fences are in the way');
    return;
  }
  if (tile.wild) {
    toast('This patch is overgrown — clear it in the market 🌿');
    return;
  }
  if (tile.crop && tile.crop.growth >= 1) {
    collect(tile);
    return;
  }

  switch (state.tool) {
    case 'hoe':
      if (tile.type === 'grass') {
        const tilled = state.upgrades.hoe ? world.tillArea(tile) : Number(world.till(tile));
        if (tilled > 0) {
          markDirty();
          audio.play('hoe');
          fx.burst(
            { x: tile.x, y: 0.12, z: tile.z },
            { color: 0xe3bb84, count: 16, speed: 1.15, up: 2.1, spread: 0.4 },
          );
          toast(tilled > 1 ? `Quick hoe — ${tilled} plots tilled in one swing ⛏️` : 'Tilled the ground into a plot');
        } else {
          toast('Nothing left to till around here');
        }
      } else if (tile.crop) {
        toast('Something is already growing here');
      } else {
        toast('Already tilled — plant a seed');
      }
      break;

    case 'seed': {
      const seed = state.seed;
      if ((state.seeds[seed] ?? 0) <= 0) {
        toast(`No ${CROPS[seed].name.toLowerCase()} seeds — check the market`);
        break;
      }
      if (tile.type !== 'soil') {
        toast('Till the grass first with the hoe');
        break;
      }
      if (tile.crop) {
        toast('Something is already growing here');
        break;
      }
      world.plant(tile, seed);
      state.seeds[seed] -= 1;
      state.stats.planted += 1;
      markDirty();
      audio.play('plant');
      fx.burst(
        { x: tile.x, y: 0.16, z: tile.z },
        { color: 0xb6ef82, count: 9, speed: 0.6, up: 1.3, spread: 0.22, life: 0.5 },
      );
      toast(`Planted ${CROPS[seed].name.toLowerCase()} — give it water`);
      syncHUD();
      break;
    }

    case 'water':
      if (state.water <= 0.02) {
        toast('The can is empty — click the pond to refill');
        break;
      }
      if (tile.type !== 'soil') {
        toast('Only tilled soil needs water');
        break;
      }
      world.water(tile);
      state.water = Math.max(0, state.water - waterCost());
      state.stats.watered += 1;
      markDirty();
      audio.play('water');
      fx.burst(
        { x: tile.x, y: 0.28, z: tile.z },
        { color: 0xaee9ff, count: 14, speed: 0.8, up: 2, spread: 0.3, gravity: 5.5, life: 0.55 },
      );
      toast('Watered the plot 💧');
      syncHUD();
      checkGoals();
      break;

    case 'harvest':
      toast(tile.crop ? 'Still growing… water it to keep it happy' : 'Nothing ripe here yet');
      break;
  }
}

/* -------------------------------- pointer -------------------------------- */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let acting = false;
let lastActAt = 0;
let lastHoverAt = 0;

function aimAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  return true;
}

/** The chicken under the pointer, if any. */
function pickChicken(clientX, clientY) {
  if (!aimAt(clientX, clientY)) return null;
  const hit = raycaster.intersectObjects(chickens.pickables, true)[0];
  return hit?.object?.userData?.chicken ?? null;
}

function pickTile(clientX, clientY) {
  if (!aimAt(clientX, clientY)) return null;

  const tileHit = raycaster.intersectObjects(world.pickables, false)[0];

  // A decoration in front of the ground must win: clicking the barn should
  // never till a plot hidden behind it.
  const decorHit = raycaster.intersectObjects(world.blockers, true)[0];
  if (decorHit && (!tileHit || decorHit.distance < tileHit.distance)) {
    const owners = decorHit.object.userData.blockerTiles;
    if (owners && owners.length) {
      let best = owners[0];
      let bestDistance = Infinity;
      for (const tile of owners) {
        const dx = tile.x - decorHit.point.x;
        const dz = tile.z - decorHit.point.z;
        const distance = dx * dx + dz * dz;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = tile;
        }
      }
      return best;
    }
    return null;
  }

  return tileHit?.object?.userData?.tile ?? null;
}

/** Picks the tile under the pointer at the moment of the event, then acts on it. */
function actAt(clientX, clientY) {
  const chicken = pickChicken(clientX, clientY);
  if (chicken) {
    collectEgg(chicken);
    lastActAt = performance.now();
    return;
  }
  const tile = pickTile(clientX, clientY);
  setHover(tile);
  useTool(tile);
  lastActAt = performance.now();
}

/* ------------------------------ touch stick ------------------------------ */
// Drag the stick to walk. Tools are used by tapping or dragging on the farm
// itself, so the two never compete for the same gesture.
const STICK_RADIUS = 32;
const STICK_DEADZONE = 4;
const touchStick = { x: 0, y: 0 };
const touchPad = document.getElementById('touchPad');
const touchKnob = document.getElementById('touchKnob');
let stickPointer = null;
let stickOrigin = { x: 0, y: 0 };

function moveStick(event) {
  const dx = event.clientX - stickOrigin.x;
  const dy = event.clientY - stickOrigin.y;
  const distance = Math.hypot(dx, dy);
  if (distance < STICK_DEADZONE) {
    touchStick.x = 0;
    touchStick.y = 0;
    if (touchKnob) touchKnob.style.transform = 'translate(0px, 0px)';
    return;
  }
  const limit = distance > STICK_RADIUS ? STICK_RADIUS / distance : 1;
  const kx = dx * limit;
  const ky = dy * limit;
  touchStick.x = kx / STICK_RADIUS;
  touchStick.y = ky / STICK_RADIUS;
  if (touchKnob) touchKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
}

function releaseStick() {
  stickPointer = null;
  touchStick.x = 0;
  touchStick.y = 0;
  if (touchKnob) touchKnob.style.transform = 'translate(0px, 0px)';
}

if (touchPad) {
  touchPad.addEventListener('pointerdown', (event) => {
    if (stickPointer !== null) return;
    event.preventDefault();
    stickPointer = event.pointerId;
    try {
      touchPad.setPointerCapture?.(event.pointerId);
    } catch {
      /* capture is best effort */
    }
    const rect = touchPad.getBoundingClientRect();
    stickOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    moveStick(event);
  });

  touchPad.addEventListener('pointermove', (event) => {
    if (event.pointerId !== stickPointer) return;
    event.preventDefault();
    moveStick(event);
  });

  const stopStick = (event) => {
    if (event.pointerId !== stickPointer) return;
    releaseStick();
  };
  touchPad.addEventListener('pointerup', stopStick);
  touchPad.addEventListener('pointercancel', stopStick);
  touchPad.addEventListener('lostpointercapture', stopStick);
}

function setHover(tile) {
  if (!tile) {
    highlight.visible = false;
    canvas.style.cursor = 'grab';
    return;
  }
  highlight.visible = true;
  highlight.position.set(tile.x, 0, tile.z);
  const bad = tile.blocked && !tile.pond;
  highlightPlate.material.color.setHex(bad ? 0xff8a7a : tile.pond ? 0x9fe6ff : 0xfff1a8);
  highlightEdges.material.color.setHex(bad ? 0xffb3a6 : 0xfff8d4);
  canvas.style.cursor = 'pointer';
}

canvas.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  acting = true;
  if (canvas.setPointerCapture) {
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* capture is best effort */
    }
  }
  actAt(event.clientX, event.clientY);
});

canvas.addEventListener('pointermove', (event) => {
  if (!acting) {
    // Hover only needs to keep up with the eye, not with every mouse event.
    const now = performance.now();
    if (now - lastHoverAt > 60) {
      lastHoverAt = now;
      setHover(pickTile(event.clientX, event.clientY));
    }
    return;
  }
  if (!event.isPrimary) return;
  if (performance.now() - lastActAt < 120) return;
  actAt(event.clientX, event.clientY);
});

function endAction(event) {
  if (!acting) return;
  acting = false;
  if (canvas.hasPointerCapture?.(event.pointerId)) {
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
  }
}

canvas.addEventListener('pointerup', endAction);
canvas.addEventListener('pointercancel', endAction);
window.addEventListener('blur', () => { acting = false; });
canvas.addEventListener('pointerleave', () => { if (!acting) setHover(null); });

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    state.zoom = THREE.MathUtils.clamp(state.zoom - event.deltaY * 0.0012, 0.8, 2.2);
    resize();
  },
  { passive: false },
);

/* -------------------------------- keyboard ------------------------------- */
const keys = new Set();
const moveKeys = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (moveKeys.has(key)) {
    keys.add(key);
    event.preventDefault();
  }
  if (key === '1') selectTool('hoe');
  if (key === '2') selectTool('seed');
  if (key === '3') selectTool('water');
  if (key === '4') selectTool('harvest');
  if (key === 'm') setMarket(el.market.hidden);
  if (key === 'escape') setMarket(false);
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
});

window.addEventListener('blur', () => {
  keys.clear();
  releaseStick();
});

// Long-press on the farm should farm, not open a context menu.
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

/* -------------------------------- market -------------------------------- */
function setMarket(open) {
  el.market.hidden = !open;
  el.marketBtn.innerHTML = open ? '✕<span>Close</span>' : '🛒<span>Market</span>';
  if (open) syncHUD();
}

el.marketBtn.addEventListener('click', () => setMarket(el.market.hidden));
el.closeMarket.addEventListener('click', () => setMarket(false));

for (const btn of document.querySelectorAll('[data-buy]')) {
  btn.addEventListener('click', () => {
    const key = btn.dataset.buy;
    const cost = CROPS[key].cost;
    if (state.coins < cost) {
      toast('Not enough coins for that seed');
      return;
    }
    state.coins -= cost;
    state.seeds[key] += 1;
    markDirty();
    syncHUD();
    audio.play('coin');
    toast(`Bought a ${CROPS[key].name.toLowerCase()} seed`);
  });
}

/** Buys a ring of new land, if it is the next tier and affordable. */
function buyLand(tier) {
  const upgrade = Object.values(UPGRADES).find((entry) => entry.tier === tier);
  if (!upgrade || state.landTier >= tier) return;
  if (state.landTier !== tier - 1) {
    toast(`Expand to tier ${tier - 1} first 🏞️`);
    return;
  }
  if (state.coins < upgrade.cost) {
    toast('Not enough coins yet — keep harvesting 🌱');
    return;
  }

  state.coins -= upgrade.cost;
  state.landTier = tier;
  state.upgrades[`land${tier}`] = true;
  state.stats.upgrades += 1;
  world.setTier(tier, { animate: true });
  viewTarget = LAND_VIEW[tier - 1];
  markDirty();
  syncHUD();
  audio.play('goal');
  toast(upgrade.msg);
  checkGoals();
}

for (const btn of document.querySelectorAll('[data-buy-upgrade]')) {
  btn.addEventListener('click', () => {
    const key = btn.dataset.buyUpgrade;
    const upgrade = UPGRADES[key];
    if (!upgrade) return;
    if (upgrade.tier) {
      buyLand(upgrade.tier);
      return;
    }
    if (state.upgrades[key]) return;
    if (state.coins < upgrade.cost) {
      toast('Not enough coins yet — keep harvesting 🌱');
      return;
    }
    state.coins -= upgrade.cost;
    state.upgrades[key] = true;
    state.stats.upgrades += 1;
    applyWeather();
    if (key === 'plots') world.clearWild();
    markDirty();
    syncHUD();
    audio.play('coin');
    toast(upgrade.msg);
    checkGoals();
  });
}

el.sellAll.addEventListener('click', () => {
  let total = 0;
  for (const [key, count] of Object.entries(state.produce)) {
    const price = key === 'egg' ? EGG_PRICE : CROPS[key]?.sell ?? 0;
    total += count * price;
  }
  if (total === 0) {
    toast('The basket is empty — go harvest something');
    return;
  }
  state.coins += total;
  state.stats.earned += total;
  for (const key of Object.keys(state.produce)) state.produce[key] = 0;
  markDirty();
  syncHUD();
  audio.play('sale');
  const coinPill = el.coins.closest('.pill') || el.coins;
  const coinRect = coinPill.getBoundingClientRect();
  fx.float(coinRect.left + coinRect.width / 2, coinRect.bottom + 6, `+${total}c`, 'coin');
  toast(`Sold the basket for ${total} coins 🪙`);
  checkGoals();
});

el.resetFarm.addEventListener('click', () => {
  if (!window.confirm('Start a brand new farm? Your current field will be cleared.')) return;
  // Stop every pending write first, or beforeunload would save the old farm
  // straight back over the freshly cleared storage.
  resetting = true;
  canPersist = false;
  farmDirty = false;
  clearSaves();
  window.location.reload();
});

/* ------------------------------- movement ------------------------------- */
const SPEED = 2.9;
const RADIUS = 0.3;
const samples = [[0, 0], [RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS]];

function walkable(x, z) {
  // The island edge moves outwards as land is bought.
  const half = world.landHalf() - RADIUS - 0.06;
  if (Math.abs(x) > half || Math.abs(z) > half) return false;
  for (const [dx, dz] of samples) {
    const tile = world.tileAtWorld(x + dx, z + dz);
    if (!tile || tile.locked || tile.blocked) return false;
  }
  return true;
}

function updatePlayer(dt) {
  let forward = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  let right = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  let analog = 1;

  // Stick up walks away from the camera, matching the WASD mapping.
  if (!forward && !right && (touchStick.x || touchStick.y)) {
    forward = -touchStick.y;
    right = touchStick.x;
    analog = Math.min(1, Math.hypot(touchStick.x, touchStick.y));
  }

  let vx = (-forward + right) / Math.SQRT2;
  let vz = (-forward - right) / Math.SQRT2;
  const len = Math.hypot(vx, vz);

  if (len > 0.001) {
    const step = (analog * SPEED * dt) / len;
    vx *= step;
    vz *= step;
    const pos = player.group.position;
    if (walkable(pos.x + vx, pos.z)) pos.x += vx;
    if (walkable(pos.x, pos.z + vz)) pos.z += vz;
  }

  player.update(dt, len > 0.001, len > 0.001 ? Math.atan2(vx, vz) : null);
}

/* -------------------------------- day cycle ----------------------------- */
const DAY_SECONDS = 420;
const nightSky = new THREE.Color(0x1b2742);
const dawnSky = new THREE.Color(0xf6c39c);
const daySky = new THREE.Color(0xaee6f8);
const sunWarm = new THREE.Color(0xffb27a);
const sunWhite = new THREE.Color(0xfff4dc);
const skyColor = new THREE.Color();
const weatherSky = new THREE.Color();

function updateSky(dt) {
  state.timeOfDay += (dt * 86400) / DAY_SECONDS;
  if (state.timeOfDay >= 86400) {
    state.timeOfDay -= 86400;
    state.day += 1;
    applyWeather();
    audio.play('day');
    toast(`Day ${state.day} — ${weather.icon} ${weather.label.toLowerCase()}, ${weather.note}`);
  }

  const cycle = state.timeOfDay / 86400;
  const elevation = Math.sin((cycle - 0.25) * Math.PI * 2);
  const light = THREE.MathUtils.clamp((elevation + 0.2) / 0.55, 0, 1);
  const toDawn = Math.min(1, light * 2);
  const toDay = Math.max(0, light * 2 - 1);

  skyColor.copy(nightSky).lerp(dawnSky, toDawn).lerp(daySky, toDay);

  sun.intensity = 0.3 + light * 2.3;
  hemi.intensity = 0.3 + light * 0.42;
  fill.intensity = 0.06 + light * 0.22;
  sun.color.copy(sunWarm).lerp(sunWhite, toDay);

  const angle = (cycle - 0.25) * Math.PI * 2;
  sun.position.set(Math.cos(angle) * 15, Math.max(2.5, Math.sin(angle) * 22), 9 + Math.sin(angle) * 4);
  sun.target.position.set(0, 0, 0);

  // Weather mood on top of the time of day.
  if (weather.skyMix) {
    skyColor.lerp(weatherSky.setHex(weather.sky), weather.skyMix);
  }
  sun.intensity *= weather.sunScale;
  paintSky(light);
}

let paintedSky = '';

/** Paints the background gradient: deep sky above, warm haze at the horizon. */
function paintSky(light) {
  const stepped = (Math.round(light * 20) / 20).toFixed(2);
  const key = `${skyColor.getHexString()}·${stepped}`;
  if (key === paintedSky) return;
  paintedSky = key;

  const top = skyColor.clone().multiplyScalar(0.92);
  const horizon = skyColor.clone().lerp(new THREE.Color(0xfff1d2), 0.16 + light * 0.5);
  const gradient = skyContext.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, `#${top.getHexString()}`);
  gradient.addColorStop(0.58, `#${skyColor.clone().lerp(horizon, 0.45).getHexString()}`);
  gradient.addColorStop(1, `#${horizon.getHexString()}`);
  skyContext.fillStyle = gradient;
  skyContext.fillRect(0, 0, 4, 256);
  skyTexture.needsUpdate = true;
  if (scene.fog) scene.fog.color.copy(horizon);
}

/* ------------------------------ persistence ----------------------------- */
/*
 * The farm can be open in more than one document at once — a normal tab plus a
 * preview iframe — and they all share one stored save. Snapshots therefore
 * carry a revision and the id of the document that wrote them:
 *
 *  - a document only writes when its own farm changed since its last write, so
 *    an idle second document can never overwrite work done elsewhere;
 *  - a document never replaces a snapshot with a higher revision than it knows
 *    about; it adopts that newer farm instead;
 *  - loading validates the whole payload before touching any tile, falls back
 *    to the backup snapshot, and refuses to persist a farm it failed to read.
 */
let saveRev = 0;
let farmDirty = false;
let canPersist = false;
let resetting = false;

const zeroCounts = () => ({
  ...Object.fromEntries(Object.keys(CROPS).map((key) => [key, 0])),
  egg: 0,
});

/** Marks the farm as changed, so the save loop knows there is something to write. */
function markDirty() {
  farmDirty = true;
}

function snapshot(rev) {
  const pos = player.group.position;
  return {
    v: 2,
    rev,
    tab: TAB_ID,
    updatedAt: Date.now(),
    coins: state.coins,
    seeds: state.seeds,
    produce: state.produce,
    tool: state.tool,
    seed: state.seed,
    water: state.water,
    day: state.day,
    timeOfDay: state.timeOfDay,
    player: [Number(pos.x.toFixed(2)), Number(pos.z.toFixed(2))],
    upgrades: { ...state.upgrades },
    stats: { ...state.stats },
    goalIndex: state.goalIndex,
    landTier: state.landTier,
    tiles: world.serialize(),
  };
}

/** The part of a snapshot that means "a different farm": not position, clock or tool. */
function farmSignature(data) {
  return JSON.stringify({
    coins: data.coins,
    seeds: data.seeds,
    produce: data.produce,
    day: data.day,
    upgrades: data.upgrades,
    stats: data.stats,
    goalIndex: data.goalIndex,
    landTier: data.landTier,
    tiles: data.tiles,
  });
}

function applySnapshot(data) {
  // Land has to be opened before its tiles are restored.
  state.landTier = Math.max(1, Math.min(3, Math.round(Number(data.landTier) || 1)));
  world.setTier(state.landTier);
  viewTarget = LAND_VIEW[state.landTier - 1];
  if (!world.restore(data.tiles)) throw new Error('snapshot has no usable tile list');
  state.coins = data.coins;
  state.seeds = { ...zeroCounts(), ...data.seeds };
  state.produce = { ...zeroCounts(), ...data.produce };
  state.tool = data.tool;
  state.seed = CROPS[data.seed] ? data.seed : 'wheat';
  state.water = data.water;
  state.day = data.day;
  state.timeOfDay = data.timeOfDay;
  state.upgrades = { can: false, hoe: false, plots: false, growth: false, ...data.upgrades };
  state.upgrades.land2 = state.landTier >= 2;
  state.upgrades.land3 = state.landTier >= 3;
  state.stats = {
    harvested: 0,
    planted: 0,
    watered: 0,
    earned: 0,
    upgrades: 0,
    ...data.stats,
  };
  state.goalIndex = Math.min(Math.max(0, data.goalIndex || 0), GOALS.length);
  if (state.upgrades.plots) world.clearWild();
  if (data.player && walkable(data.player[0], data.player[1])) {
    player.setPosition(data.player[0], data.player[1]);
  }
}

function refreshAfterSync() {
  selectTool(state.tool);
  applyWeather();
  syncHUD();
  updateClockLabel();
}

/** Takes on a newer farm written by another document instead of overwriting it. */
function adopt(data) {
  try {
    applySnapshot(data);
    saveRev = data.rev || 0;
    farmDirty = false;
    refreshAfterSync();
    if (!document.hidden) toast('Synced newer progress from another tab');
    return true;
  } catch (err) {
    console.error('Sunny Acres: could not adopt the newer save', err);
    return false;
  }
}

function save() {
  if (!canPersist || resetting) return;

  let stored = null;
  try {
    stored = readSave();
  } catch {
    stored = null;
  }

  // Another document has taken this farm further: follow it, never replace it.
  if (stored && stored.tab !== TAB_ID && (stored.rev || 0) > saveRev) {
    adopt(stored);
    return;
  }

  if (!farmDirty) {
    if (stored) saveRev = Math.max(saveRev, stored.rev || 0);
    return;
  }

  const payload = snapshot(Math.max(saveRev, stored?.rev || 0) + 1);

  // Identical farm already stored: no need to bump the revision.
  if (stored && farmSignature(stored) === farmSignature(payload)) {
    saveRev = Math.max(saveRev, stored.rev || 0);
    farmDirty = false;
    return;
  }

  if (writeSave(payload)) {
    saveRev = payload.rev;
    farmDirty = false;
  }
}

function load() {
  const rawMain = readRawMain();
  let data = readSave();
  let source = 'save';

  if (!data && rawMain) preserveUnreadable(rawMain);
  if (!data) {
    data = readBackup();
    source = 'backup';
  }
  if (!data) {
    data = readLegacy();
    source = 'legacy';
  }

  if (!data) {
    canPersist = true;
    return false;
  }

  try {
    applySnapshot(data);
    saveRev = data.rev || 0;
    farmDirty = false;
    canPersist = true;
    return source;
  } catch (err) {
    // The unreadable snapshot was preserved above, so it is safe to let this
    // session save a fresh farm instead of silently refusing to save at all.
    console.error('Sunny Acres: could not restore the saved farm', err);
    canPersist = true;
    return 'failed';
  }
}

/* --------------------------------- loop --------------------------------- */
function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  const aspect = width / height;
  baseViewHeight = Math.max(17, 21.5 / aspect) * viewScale;
  const viewHeight = baseViewHeight / state.zoom;
  camera.left = (-viewHeight * aspect) / 2;
  camera.right = (viewHeight * aspect) / 2;
  camera.top = viewHeight / 2;
  camera.bottom = -viewHeight / 2;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);
window.addEventListener('resize', () => positionPerks());

resize();
const loadedFrom = load();
viewScale = viewTarget = LAND_VIEW[state.landTier - 1];
resize();
if (!loadedFrom || loadedFrom === 'failed') {
  player.setPosition(spawn.x, spawn.z);
}
selectTool(state.tool);
syncHUD();
applyWeather();
updateClockLabel();
if (loadedFrom === 'backup') {
  toast('Recovered the farm from a backup save');
} else if (loadedFrom === 'failed') {
  toast('That save could not be read — starting a fresh farm');
} else if (loadedFrom) {
  toast('Welcome back to Sunny Acres');
} else if (matchMedia('(pointer: coarse)').matches) {
  toast('Tap or drag the farm to farm — the stick walks');
} else {
  toast('Welcome to Sunny Acres — hoe, plant, water, harvest!');
}

const clock = new THREE.Clock();
let hudTimer = 0;
let saveTimer = 0;

let frame = 0;

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  frame += 1;
  if ((frame & 1) === 0) sun.shadow.needsUpdate = true;

  updatePlayer(dt);
  world.update(dt);
  chickens.update(dt);
  if (viewScale !== viewTarget) {
    viewScale += (viewTarget - viewScale) * Math.min(1, dt * 5);
    if (Math.abs(viewTarget - viewScale) < 0.002) viewScale = viewTarget;
    resize();
  }
  updateSky(dt);
  fx.update(dt);
  rain.update(dt);
  if (weather === WEATHERS.rain) world.rainWater(dt);

  const pulse = 1 + Math.sin(clock.elapsedTime * 3) * 0.03;
  highlightPlate.scale.setScalar(pulse);

  renderer.render(scene, camera);

  hudTimer += dt;
  if (hudTimer > 0.25) {
    hudTimer = 0;
    updateClockLabel();
    checkGoals();
    audio.setNight(state.timeOfDay < 5.5 * 3600 || state.timeOfDay > 20 * 3600);
  }

  saveTimer += dt;
  if (saveTimer > 4) {
    saveTimer = 0;
    if (!document.hidden) save();
  }
}

renderer.setAnimationLoop(tick);
window.addEventListener('beforeunload', save);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
});
