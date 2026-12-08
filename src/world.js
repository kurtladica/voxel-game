import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detail, contactShadow } from './textures.js';

/**
 * The farm grows in tiers: a 14 x 14 core island, plus up to two rings of new
 * land bought in the market. The whole grid is built up front so a tier is just
 * a matter of revealing — and every coordinate below the core is offset by
 * CORE_PAD so the core stays centred on the origin at every tier.
 */
export const CORE_SIZE = 14;
export const CORE_PAD = 2;
export const MAX_TIER = 3;
export const COLS = CORE_SIZE + CORE_PAD * 2;
export const ROWS = COLS;

export const CROPS = {
  wheat: { name: 'Wheat', emoji: '🌾', grow: 24, sell: 14, cost: 5 },
  carrot: { name: 'Carrot', emoji: '🥕', grow: 34, sell: 26, cost: 9 },
  pumpkin: { name: 'Pumpkin', emoji: '🎃', grow: 52, sell: 56, cost: 20 },
};

const COLORS = {
  side: 0x9c6b47,
  sideDark: 0x7f5335,
  grass: [0x8fcb6b, 0x86c162, 0x97d373, 0x7dba5a],
  wild: 0x7a9a52,
  soil: 0x74502f,
  soilWet: 0x4f3421,
  furrow: 0x5c3d25,
};

/**
 * Physical materials with a procedural detail map each. The maps are tinted by
 * the material colour, so the palette is unchanged — surfaces just have tooth,
 * grain and the odd mark for the sun to pick out.
 */
const surface = (color, map, extra = {}) =>
  new THREE.MeshStandardMaterial({
    color,
    map: detail(map),
    // The same detail map doubles as relief, so sunlit surfaces have grain.
    bumpMap: detail(map),
    bumpScale: 0.03,
    roughness: 0.88,
    metalness: 0.02,
    ...extra,
  });

const matSide = surface(COLORS.side, 'dirt', { roughness: 0.96, bumpScale: 0.06 });
const matHiddenTop = surface(COLORS.sideDark, 'dirt', { roughness: 0.96, bumpScale: 0.06 });
const matFurrow = surface(COLORS.furrow, 'soil', { roughness: 0.95, bumpScale: 0.05 });
const matWood = surface(0x8a5a34, 'wood');
const matWoodDark = surface(0x6d4526, 'wood', { roughness: 0.92 });
const matBarn = surface(0xb8483d, 'wood', { roughness: 0.78 });
const matBarnDark = surface(0x8f352d, 'wood', { roughness: 0.84 });
const matRoof = surface(0x5a3a2b, 'wood', { roughness: 0.72 });
const matCream = surface(0xf6ead0, 'grain', { roughness: 0.82 });
const matStone = surface(0xb6b0a5, 'stone', { roughness: 0.9, bumpScale: 0.045 });
const matWater = surface(0x5cc6e8, 'water', {
  roughness: 0.11,
  metalness: 0.06,
  bumpScale: 0.02,
  transparent: true,
  opacity: 0.88,
});
const matWaterDeep = surface(0x2f86a8, 'water', { roughness: 0.4, metalness: 0.04 });
const matLeaf = surface(0x5fae4a, 'grass', { roughness: 0.92 });
const matLeafDark = surface(0x4b8f3a, 'grass', { roughness: 0.92 });
const matLeafLight = surface(0x74c457, 'grass', { roughness: 0.92 });
const matStraw = surface(0xe7c45c, 'straw', { roughness: 0.95 });
const matWeed = surface(0x5d8c3f, 'grass', { roughness: 0.94 });
const matWeedDark = surface(0x466d2f, 'grass', { roughness: 0.94 });
const matMarker = new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 0.9 });

const cropMats = {
  stem: surface(0x7cc95a, 'grass', { roughness: 0.9 }),
  leaf: matLeaf,
  leafDark: matLeafDark,
  gold: surface(0xdfb64c, 'grain', { roughness: 0.78 }),
  goldDark: surface(0xc49a35, 'grain', { roughness: 0.8 }),
  orange: surface(0xe8872f, 'grain', { roughness: 0.72 }),
  orangeDark: surface(0xc96f22, 'grain', { roughness: 0.75 }),
  green: surface(0x6fb44a, 'grass', { roughness: 0.9 }),
  pumpkin: surface(0xe8892f, 'grain', { roughness: 0.7 }),
  pumpkinDark: surface(0xc96c1e, 'grain', { roughness: 0.74 }),
};

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const markerGeo = new THREE.OctahedronGeometry(0.08, 0);

function box(parent, mat, w, h, d, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(unitBox, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Builds one visual growth stage of a crop. */
function buildCropMesh(type, stage, variant) {
  const g = new THREE.Group();
  const s = 1 + variant;
  g.scale.setScalar(s);

  if (type === 'wheat') {
    const height = [0.14, 0.32, 0.52, 0.66][stage];
    const spots = [
      [-0.18, -0.18], [0.18, -0.16], [0, 0.02], [-0.16, 0.2], [0.2, 0.18],
    ];
    const count = stage === 0 ? 2 : 5;
    for (let k = 0; k < count; k++) {
      const [x, z] = spots[k];
      const stemMat = stage >= 3 ? cropMats.goldDark : cropMats.stem;
      box(g, stemMat, 0.055, height, 0.055, x, height / 2, z);
      if (stage >= 2) {
        box(g, stage >= 3 ? cropMats.gold : cropMats.leaf, 0.14, 0.05, 0.07, x + 0.06, height * 0.55, z);
      }
      if (stage >= 3) {
        box(g, cropMats.gold, 0.12, 0.15, 0.12, x, height + 0.02, z);
      }
    }
  } else if (type === 'carrot') {
    const frondH = [0.12, 0.26, 0.4, 0.46][stage];
    const spots = [[-0.1, 0], [0.1, 0], [0, -0.1], [0, 0.1]];
    for (let k = 0; k < (stage === 0 ? 2 : 4); k++) {
      const [x, z] = spots[k];
      box(g, k % 2 ? cropMats.leaf : cropMats.leafDark, 0.075, frondH, 0.075, x, frondH / 2 + 0.04, z);
    }
    if (stage >= 3) {
      box(g, cropMats.orange, 0.26, 0.22, 0.26, 0, 0.11, 0);
      box(g, cropMats.orangeDark, 0.28, 0.06, 0.28, 0, 0.04, 0);
    }
  } else if (type === 'pumpkin') {
    if (stage === 0) {
      box(g, cropMats.leaf, 0.2, 0.08, 0.2, 0, 0.05, 0);
      box(g, cropMats.stem, 0.06, 0.12, 0.06, 0.02, 0.12, 0.02);
    } else if (stage === 1) {
      box(g, cropMats.leaf, 0.5, 0.06, 0.16, 0, 0.04, 0);
      box(g, cropMats.leafDark, 0.16, 0.06, 0.5, 0, 0.04, 0);
      box(g, cropMats.leafLight, 0.18, 0.14, 0.18, 0.1, 0.12, -0.05);
    } else if (stage === 2) {
      box(g, cropMats.leaf, 0.55, 0.06, 0.2, 0, 0.04, 0.05);
      box(g, matLeafDark, 0.34, 0.24, 0.34, 0, 0.16, 0);
      box(g, matLeafLight, 0.16, 0.08, 0.16, 0.22, 0.06, -0.2);
    } else {
      box(g, cropMats.pumpkinDark, 0.46, 0.3, 0.46, 0, 0.17, 0);
      box(g, cropMats.pumpkin, 0.5, 0.24, 0.36, 0, 0.19, 0);
      box(g, cropMats.pumpkin, 0.36, 0.24, 0.5, 0, 0.19, 0);
      box(g, cropMats.stem, 0.1, 0.14, 0.1, 0, 0.36, 0);
      box(g, matLeaf, 0.2, 0.06, 0.18, 0.28, 0.06, 0.16);
    }
  }

  if (stage >= 3) {
    const marker = new THREE.Mesh(markerGeo, matMarker);
    marker.position.y = type === 'wheat' ? 1.05 : 0.9;
    g.add(marker);
    g.userData.marker = marker;
  }

  return g;
}

export function createWorld(scene) {
  const root = new THREE.Group();
  scene.add(root);

  const tiles = Array.from({ length: COLS }, () => []);
  const pickables = [];
  const blockers = [];
  const wildTiles = [];
  const growing = new Set();
  const updaters = [];
  let growthRate = 1;
  let dryRate = 1;
  let landTier = 1;
  const revealing = [];

  const baseGeo = new THREE.BoxGeometry(1, 0.7, 1);
  const plateGeo = new THREE.BoxGeometry(1.004, 0.06, 1.004);
  const furrowGeo = new THREE.BoxGeometry(0.8, 0.05, 0.1);

  /* ------------------------------- ground ------------------------------- */
  for (let i = 0; i < COLS; i++) {
    for (let j = 0; j < ROWS; j++) {
      const t = {
        i,
        j,
        x: i - (COLS - 1) / 2,
        z: j - (ROWS - 1) / 2,
        type: 'grass',
        blocked: false,
        pond: false,
        locked: true,
        water: 0,
        crop: null,
        variant: ((i * 13 + j * 7) % 5) * 0.04,
      };
      const group = new THREE.Group();
      group.position.set(t.x, 0, t.z);
      // Land beyond the current tier is built but hidden until it is bought.
      group.visible = false;

      const base = new THREE.Mesh(baseGeo, [
        matSide, matSide, matHiddenTop, matSide, matSide, matSide,
      ]);
      base.position.y = -0.35;
      base.receiveShadow = true;
      base.userData.tile = t;
      group.add(base);
      pickables.push(base);

      const grassColor = COLORS.grass[(i * 5 + j * 3) % COLORS.grass.length];
      const topMat = new THREE.MeshStandardMaterial({
        color: grassColor,
        map: detail('grass'),
        bumpMap: detail('grass'),
        bumpScale: 0.035,
        roughness: 0.94,
        metalness: 0,
      });
      const top = new THREE.Mesh(plateGeo, topMat);
      top.position.y = 0.03;
      top.receiveShadow = true;
      top.castShadow = false;
      // The visible surface is pickable too, so clicks never depend on the
      // height or visibility of the block underneath it.
      top.userData.tile = t;
      group.add(top);
      pickables.push(top);

      const furrows = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const f = new THREE.Mesh(furrowGeo, matFurrow);
        f.position.set(0, 0.06, -0.26 + k * 0.26);
        f.receiveShadow = true;
        furrows.add(f);
      }
      furrows.visible = false;
      group.add(furrows);

      t.group = group;
      t.base = base;
      t.top = top;
      t.topMat = topMat;
      t.furrows = furrows;
      t.grassColor = grassColor;

      root.add(group);
      tiles[i][j] = t;
    }
  }

  /* ------------------------------ lawn detail ---------------------------- */
  // Little instanced blade clusters give the lawn real relief for one draw call.
  const tuftGeometry = (() => {
    const blades = [];
    for (let k = 0; k < 3; k += 1) {
      const blade = new THREE.BoxGeometry(0.045, 0.085 + (k % 3) * 0.035, 0.045);
      blade.rotateY(k * 0.9);
      blade.translate(Math.cos(k * 2.1) * 0.06, 0.045, Math.sin(k * 2.1) * 0.06);
      blades.push(blade);
    }
    return mergeGeometries(blades);
  })();
  const TUFT_PER_TILE = 6;
  const tuftMesh = new THREE.InstancedMesh(
    tuftGeometry,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }),
    COLS * ROWS * TUFT_PER_TILE,
  );
  tuftMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  tuftMesh.receiveShadow = true;
  tuftMesh.frustumCulled = false;
  root.add(tuftMesh);

  const tuftDummy = new THREE.Object3D();
  const tuftTint = new THREE.Color();
  let tuftsPaused = false;
  const tuftHash = (n) => {
    const value = Math.sin(n * 12.9898) * 43758.5453;
    return value - Math.floor(value);
  };

  /** Rewrites the blade instances for whatever is lawn right now. */
  function refreshTufts() {
    if (tuftsPaused) return;
    let count = 0;
    for (const row of tiles) {
      for (const t of row) {
        if (t.locked || t.blocked || t.wild || t.type !== 'grass' || t.crop) continue;
        for (let k = 0; k < TUFT_PER_TILE; k += 1) {
          const seed = t.i * 137 + t.j * 251 + k * 19 + 1;
          const ox = (tuftHash(seed) - 0.5) * 0.68;
          const oz = (tuftHash(seed + 0.37) - 0.5) * 0.68;
          const scale = 0.6 + tuftHash(seed + 1.73) * 0.55;
          tuftDummy.position.set(t.x + ox, 0.052, t.z + oz);
          tuftDummy.rotation.set(0, tuftHash(seed + 2.11) * Math.PI, 0);
          tuftDummy.scale.set(scale, scale, scale);
          tuftDummy.updateMatrix();
          tuftMesh.setMatrixAt(count, tuftDummy.matrix);
          // Slightly different green per cluster, so the lawn is not one flat colour.
          tuftTint.setHex(0x6ea94a).offsetHSL(0, 0, (tuftHash(seed + 3.3) - 0.5) * 0.12);
          tuftMesh.setColorAt(count, tuftTint);
          count += 1;
        }
      }
    }
    tuftMesh.count = count;
    tuftMesh.instanceMatrix.needsUpdate = true;
    if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  }

  const tileAt = (i, j) => (tiles[i] ? tiles[i][j] : null) ?? null;

  function tileAtWorld(x, z) {
    const i = Math.round(x + (COLS - 1) / 2);
    const j = Math.round(z + (ROWS - 1) / 2);
    return tileAt(i, j);
  }

  function tileCenter(i, j) {
    return { x: i - (COLS - 1) / 2, z: j - (ROWS - 1) / 2 };
  }

  /* --------------------------------- land --------------------------------- */
  /** How far the island reaches from the centre, in tiles, at the current tier. */
  function landHalf() {
    return (CORE_SIZE + (landTier - 1) * 2) / 2;
  }

  /** Keeps the pointer raycast list to the land that exists right now. */
  function rebuildPickables() {
    pickables.length = 0;
    for (const row of tiles) {
      for (const t of row) {
        if (t.locked) continue;
        pickables.push(t.base, t.top);
      }
    }
  }

  /**
   * Opens the rings of land up to `tier` (1 is the starting island, 3 the
   * biggest). Returns the tiles that appeared so the caller can celebrate them.
   */
  function setTier(next, opts = {}) {
    const tier = Math.max(1, Math.min(MAX_TIER, Math.round(Number(next) || 1)));
    const reach = tier - 1;
    const lo = CORE_PAD - reach;
    const hi = CORE_PAD + CORE_SIZE - 1 + reach;
    const opened = [];
    for (const row of tiles) {
      for (const t of row) {
        const unlocked = t.i >= lo && t.i <= hi && t.j >= lo && t.j <= hi;
        if (t.locked === !unlocked) continue;
        t.locked = !unlocked;
        t.group.visible = unlocked;
        if (unlocked) opened.push(t);
      }
    }
    landTier = tier;
    rebuildPickables();
    refreshTufts();

    if (opts.animate && opened.length) {
      for (const t of opened) {
        const ring = Math.max(t.i - lo, hi - t.i, t.j - lo, hi - t.j);
        t.group.scale.set(1, 0.02, 1);
        revealing.push({ tile: t, at: 0, delay: (hi - lo) / 2 - ring });
      }
    }
    return opened;
  }

  function block(i, j, opts = {}) {
    const t = tileAt(i, j);
    if (!t) return null;
    t.blocked = true;
    if (opts.pond) t.pond = true;
    return t;
  }

  /**
   * Adds an outside decoration that occupies tiles: they become unwalkable and
   * clicks on the model resolve to them instead of the plot behind.
   */
  function addDecoration(object, coords) {
    const owned = coords.map(([i, j]) => block(i, j)).filter(Boolean);
    root.add(object);
    tagBlocker(object, owned);
    return owned;
  }

  /**
   * Registers a decoration as a pick blocker, so a click on the barn, a tree or
   * the windmill resolves to a blocked tile instead of a plot hidden behind it.
   */
  function tagBlocker(object, tileList) {
    const owner = tileList.filter(Boolean);
    if (!owner.length) return;
    object.traverse((child) => {
      if (child.isMesh) child.userData.blockerTiles = owner;
    });
    blockers.push(object);
  }

  /* ------------------------------ decoration ----------------------------- */
  // Barn (3 x 2) in the far corner.
  const barnTiles = [];
  for (let i = CORE_PAD; i <= CORE_PAD + 2; i++) for (let j = CORE_PAD; j <= CORE_PAD + 1; j++) barnTiles.push(block(i, j));
  {
    const bx = CORE_PAD + 1 - (COLS - 1) / 2;
    const bz = CORE_PAD + 0.5 - (ROWS - 1) / 2;
    const barn = new THREE.Group();
    barn.position.set(bx, 0.06, bz);
    box(barn, matBarn, 2.85, 1.7, 1.85, 0, 0.85, 0);
    box(barn, matBarnDark, 2.9, 0.16, 1.9, 0, 0.12, 0);
    // stepped voxel gable roof
    box(barn, matCream, 3.02, 0.12, 2.02, 0, 1.76, 0);
    box(barn, matRoof, 3.1, 0.26, 2.1, 0, 1.93, 0);
    box(barn, matRoof, 2.5, 0.26, 1.66, 0, 2.18, 0);
    box(barn, matRoof, 1.9, 0.24, 1.24, 0, 2.42, 0);
    box(barn, matRoof, 1.1, 0.22, 0.8, 0, 2.64, 0);
    box(barn, matBarnDark, 0.5, 0.34, 0.5, 0, 2.86, 0);
    box(barn, matCream, 0.78, 1.0, 0.08, 0, 0.55, 0.94);
    box(barn, matWoodDark, 0.08, 1.0, 0.06, 0, 0.55, 0.99);
    box(barn, matWoodDark, 0.78, 0.08, 0.05, 0, 1.03, 0.99);
    box(barn, matCream, 0.42, 0.42, 0.08, -0.95, 1.2, 0.94);
    box(barn, matWoodDark, 0.09, 0.42, 0.06, -0.95, 1.2, 0.99);
    box(barn, matCream, 0.42, 0.42, 0.08, 0.95, 1.2, 0.94);
    box(barn, matWoodDark, 0.09, 0.42, 0.06, 0.95, 1.2, 0.99);
    root.add(barn);
    tagBlocker(barn, barnTiles);
    const barnShade = contactShadow(3.9, 2.8);
    barnShade.position.x = bx;
    barnShade.position.z = bz;
    root.add(barnShade);
  }

  // Hay bales beside the barn.
  {
    const hay = new THREE.Group();
    hay.position.set(-3.1, 0.06, -5.6);
    box(hay, matStraw, 0.7, 0.55, 0.7, 0, 0.28, 0);
    box(hay, matWoodDark, 0.72, 0.06, 0.1, 0, 0.4, 0);
    box(hay, matStraw, 0.62, 0.5, 0.62, 0.75, 0.25, 0.15);
    root.add(hay);
  }

  // Pond (3 x 2) with a stone rim. The grass plate is hidden so the water shows.
  const pondTiles = [];
  for (let i = CORE_PAD + 11; i <= CORE_PAD + 13; i++) for (let j = CORE_PAD; j <= CORE_PAD + 1; j++) {
    const t = block(i, j, { pond: true });
    pondTiles.push(t);
    if (t) {
      t.top.visible = false;
      t.base.position.y = -0.4;
    }
  }
  {
    const pond = new THREE.Group();
    const px = CORE_PAD + 12 - (COLS - 1) / 2;
    const pz = CORE_PAD + 0.5 - (ROWS - 1) / 2;
    pond.position.set(px, 0, pz);
    box(pond, matWaterDeep, 2.96, 0.7, 1.96, 0, -0.3, 0);
    const surface = box(pond, matWater, 2.86, 0.12, 1.86, 0, -0.02, 0);
    surface.castShadow = false;
    box(pond, matStone, 3.16, 0.18, 0.18, 0, 0.06, -1.02);
    box(pond, matStone, 3.16, 0.18, 0.18, 0, 0.06, 1.02);
    box(pond, matStone, 0.18, 0.18, 1.95, -1.5, 0.06, 0);
    box(pond, matStone, 0.18, 0.18, 1.95, 1.5, 0.06, 0);
    // lily pads + reeds
    box(pond, matLeafDark, 0.35, 0.04, 0.35, -0.7, 0.06, -0.3);
    box(pond, matLeaf, 0.26, 0.04, 0.26, 0.55, 0.06, 0.38);
    for (let k = 0; k < 4; k++) {
      box(pond, matLeafDark, 0.05, 0.5 + k * 0.04, 0.05, -1.3 + k * 0.09, 0.28, -0.85 + (k % 2) * 0.05);
    }
    root.add(pond);
    tagBlocker(pond, pondTiles);
    updaters.push((dt, elapsed) => {
      surface.position.y = -0.02 + Math.sin(elapsed * 1.6) * 0.018;
      surface.rotation.y = Math.sin(elapsed * 0.3) * 0.01;
      // Drift the ripple map so the water keeps moving.
      if (matWater.map) {
        matWater.map.offset.y = elapsed * 0.03;
        matWater.map.offset.x = Math.sin(elapsed * 0.12) * 0.06;
      }
    });
  }

  // Windmill (2 x 2).
  const millTiles = [];
  for (let i = CORE_PAD + 12; i <= CORE_PAD + 13; i++) for (let j = CORE_PAD + 11; j <= CORE_PAD + 12; j++) millTiles.push(block(i, j));
  {
    const mill = new THREE.Group();
    mill.position.set(CORE_PAD + 12.5 - (COLS - 1) / 2, 0.06, CORE_PAD + 11.5 - (ROWS - 1) / 2);
    box(mill, matCream, 1.7, 1.3, 1.7, 0, 0.65, 0);
    box(mill, matWood, 1.78, 0.14, 1.78, 0, 0.16, 0);
    box(mill, matCream, 1.35, 1.15, 1.35, 0, 1.85, 0);
    box(mill, matWood, 1.42, 0.12, 1.42, 0, 1.33, 0);
    box(mill, matCream, 1.0, 0.95, 1.0, 0, 2.85, 0);
    box(mill, matWoodDark, 0.4, 0.55, 0.08, 0, 0.4, 0.87);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.75, 4), matRoof);
    roof.position.y = 3.7;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    mill.add(roof);

    const blades = new THREE.Group();
    blades.position.set(0, 3.0, 0.62);
    box(blades, matWoodDark, 0.24, 0.24, 0.3, 0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Mesh(unitBox, matCream);
      arm.scale.set(0.16, 1.55, 0.07);
      arm.position.set(0, 0, 0);
      const pivot = new THREE.Group();
      pivot.rotation.z = (k * Math.PI) / 2;
      arm.position.y = 0.95;
      arm.castShadow = true;
      pivot.add(arm);
      const sail = new THREE.Mesh(unitBox, matStraw);
      sail.scale.set(0.36, 0.9, 0.05);
      sail.position.set(0.16, 1.15, 0.02);
      sail.castShadow = true;
      pivot.add(sail);
      blades.add(pivot);
    }
    mill.add(blades);
    root.add(mill);
    tagBlocker(mill, millTiles);
    const millShade = contactShadow(2.4, 2.4);
    millShade.position.x = mill.position.x;
    millShade.position.z = mill.position.z;
    root.add(millShade);
    updaters.push((dt) => { blades.rotation.z += dt * 0.55; });
  }

  // Trees along the back edge.
  function tree(i, j, scale = 1) {
    const t = block(i, j);
    if (!t) return;
    const { x, z } = tileCenter(i, j);
    const g = new THREE.Group();
    g.position.set(x, 0.06, z);
    g.scale.setScalar(scale);
    box(g, matWoodDark, 0.32, 1.0, 0.32, 0, 0.5, 0);
    box(g, matLeafDark, 1.15, 0.62, 1.15, 0, 1.24, 0);
    box(g, matLeaf, 0.9, 0.55, 0.9, 0, 1.72, 0);
    box(g, matLeafLight, 0.5, 0.4, 0.5, 0.16, 2.02, -0.1);
    if (j % 2 === 0) {
      box(g, new THREE.MeshLambertMaterial({ color: 0xd9584d }), 0.12, 0.12, 0.12, 0.42, 1.5, 0.36);
      box(g, new THREE.MeshLambertMaterial({ color: 0xd9584d }), 0.12, 0.12, 0.12, -0.3, 1.08, -0.42);
    }
    root.add(g);
    tagBlocker(g, [t]);
    const trunkShade = contactShadow(1.5 * scale, 1.5 * scale);
    trunkShade.position.x = x;
    trunkShade.position.z = z;
    root.add(trunkShade);
  }
  tree(CORE_PAD + 4, CORE_PAD, 1.05);
  tree(CORE_PAD + 7, CORE_PAD, 0.92);
  tree(CORE_PAD + 9, CORE_PAD, 1.12);
  tree(CORE_PAD, CORE_PAD + 4, 1.0);

  // Fence pieces along the back row.
  function fence(i, j) {
    const tile = block(i, j);
    const { x, z } = tileCenter(i, j);
    const g = new THREE.Group();
    g.position.set(x, 0.06, z);
    box(g, matWood, 0.12, 0.62, 0.12, -0.32, 0.31, 0);
    box(g, matWood, 0.12, 0.62, 0.12, 0.32, 0.31, 0);
    box(g, matCream, 0.86, 0.1, 0.07, 0, 0.42, 0);
    box(g, matCream, 0.86, 0.1, 0.07, 0, 0.22, 0);
    root.add(g);
    tagBlocker(g, [tile]);
  }
  fence(CORE_PAD + 3, CORE_PAD);
  fence(CORE_PAD + 5, CORE_PAD);
  fence(CORE_PAD + 6, CORE_PAD);
  fence(CORE_PAD + 8, CORE_PAD);

  // Scarecrow.
  {
    const scarecrowTile = block(CORE_PAD + 2, CORE_PAD + 4);
    const { x, z } = tileCenter(CORE_PAD + 2, CORE_PAD + 4);
    const g = new THREE.Group();
    g.position.set(x, 0.06, z);
    box(g, matWoodDark, 0.12, 1.1, 0.12, 0, 0.55, 0);
    box(g, matWood, 0.95, 0.12, 0.12, 0, 0.86, 0);
    box(g, new THREE.MeshLambertMaterial({ color: 0xb8483d }), 0.52, 0.5, 0.34, 0, 0.82, 0);
    box(g, matStraw, 0.34, 0.3, 0.34, 0, 1.24, 0);
    box(g, matStraw, 0.62, 0.07, 0.62, 0, 1.4, 0);
    box(g, matStraw, 0.32, 0.14, 0.32, 0, 1.47, 0);
    box(g, matWoodDark, 0.06, 0.06, 0.06, -0.09, 1.25, 0.18);
    box(g, matWoodDark, 0.06, 0.06, 0.06, 0.09, 1.25, 0.18);
    root.add(g);
    tagBlocker(g, [scarecrowTile]);
    const scareShade = contactShadow(1.1, 0.8);
    scareShade.position.x = x;
    scareShade.position.z = z;
    root.add(scareShade);
  }

  // A little sprout patch so the farm never looks empty at first.
  for (const [i, j] of [[CORE_PAD + 6, CORE_PAD + 8], [CORE_PAD + 7, CORE_PAD + 8], [CORE_PAD + 6, CORE_PAD + 9], [CORE_PAD + 7, CORE_PAD + 9]]) {
    const t = tileAt(i, j);
    if (!t) continue;
    till(t);
    plant(t, 'wheat');
    t.crop.growth = 0.35;
    water(t);
    refreshCrop(t);
  }

  // Only the starting island exists until land is bought in the market.
  setTier(1);

  // An overgrown patch, cleared later by a market upgrade.
  for (let i = CORE_PAD + 1; i <= CORE_PAD + 3; i++) for (let j = CORE_PAD + 8; j <= CORE_PAD + 10; j++) {
    const t = tileAt(i, j);
    if (t && !t.blocked && !t.pond) {
      makeWild(t);
      wildTiles.push(t);
    }
  }

  /* ------------------------------- farming ------------------------------- */
  function till(t) {
    if (!t || t.blocked || t.wild || t.type === 'soil') return false;
    t.type = 'soil';
    t.topMat.color.setHex(COLORS.soil);
    t.furrows.visible = true;
    refreshTufts();
    return true;
  }

  function water(t) {
    if (!t || t.blocked) return false;
    if (t.type !== 'soil' && !t.crop) return false;
    t.water = 1;
    if (t.type === 'soil') t.topMat.color.setHex(COLORS.soilWet);
    return true;
  }

  function plant(t, type) {
    if (!t || t.blocked || t.wild || t.type !== 'soil' || t.crop) return false;
    t.crop = { type, growth: 0, stage: -1, mesh: null, marker: null };
    growing.add(t);
    refreshCrop(t);
    return true;
  }

  function refreshCrop(t) {
    const c = t.crop;
    if (!c) return;
    const stage = c.growth >= 1 ? 3 : Math.min(2, Math.floor(c.growth * 3));
    if (stage === c.stage && c.mesh) return;
    c.stage = stage;
    if (c.mesh) t.group.remove(c.mesh);
    c.mesh = buildCropMesh(c.type, stage, t.variant);
    c.mesh.position.y = 0.06;
    t.group.add(c.mesh);
    c.marker = c.mesh.userData.marker ?? null;
  }

  function removeCrop(t) {
    if (t.crop?.mesh) t.group.remove(t.crop.mesh);
    t.crop = null;
    growing.delete(t);
  }

  function harvest(t) {
    if (!t?.crop || t.crop.growth < 1) return null;
    const type = t.crop.type;
    removeCrop(t);
    return type;
  }

  /** Weather knobs: crop growth speed and how quickly plots dry out. */
  function setClimate(next = {}) {
    if (Number.isFinite(next.growth)) growthRate = next.growth;
    if (Number.isFinite(next.dry)) dryRate = next.dry;
  }

  /** Rain tops every open plot up, so the field never dries while it pours. */
  function rainWater(dt) {
    const gain = dt * 0.7;
    for (const row of tiles) {
      for (const t of row) {
        if (t.type !== 'soil' || t.blocked || t.wild) continue;
        if (t.water >= 1) continue;
        const wasDry = t.water <= 0.02;
        t.water = Math.min(1, t.water + gain);
        if (wasDry && t.water > 0.02) t.topMat.color.setHex(COLORS.soilWet);
      }
    }
  }

  function resetTile(t) {
    removeCrop(t);
    t.type = 'grass';
    t.water = 0;
    t.topMat.color.setHex(t.grassColor);
    t.furrows.visible = false;
    refreshTufts();
  }

  /* ------------------------------ overgrown ------------------------------- */
  function makeWild(t) {
    t.wild = true;
    t.topMat.color.setHex(COLORS.wild);
    const weeds = new THREE.Group();
    const tufts = [
      [-0.26, -0.2, 1.15],
      [0.16, -0.28, 0.9],
      [0.3, 0.14, 1.25],
      [-0.14, 0.26, 1.0],
      [0.02, 0.02, 0.7],
    ];
    for (const [x, z, scale] of tufts) {
      box(weeds, scale > 1 ? matWeed : matWeedDark, 0.1, 0.24 * scale, 0.1, x, 0.12 * scale, z);
      box(weeds, matWeed, 0.15, 0.08, 0.11, x + 0.05, 0.1, z - 0.03);
    }
    weeds.position.y = 0.06;
    t.group.add(weeds);
    t.weeds = weeds;
    refreshTufts();
  }

  /** Turns one weedy plot into workable soil. */
  function clearWildTile(t) {
    if (!t || !t.wild) return false;
    t.wild = false;
    if (t.weeds) {
      t.group.remove(t.weeds);
      t.weeds = null;
    }
    till(t);
    return true;
  }

  /** Clears the whole overgrown patch. Returns how many plots were opened. */
  function clearWild() {
    let cleared = 0;
    for (const t of wildTiles) if (clearWildTile(t)) cleared += 1;
    return cleared;
  }

  /** The quick hoe: tills the chosen plot plus its four neighbours. */
  function tillArea(t) {
    if (!t) return 0;
    const spots = [[t.i, t.j], [t.i - 1, t.j], [t.i + 1, t.j], [t.i, t.j - 1], [t.i, t.j + 1]];
    let count = 0;
    for (const [i, j] of spots) {
      const tile = tileAt(i, j);
      if (tile && !tile.blocked && !tile.wild && tile.type === 'grass' && !tile.crop && till(tile)) {
        count += 1;
      }
    }
    return count;
  }

  /* --------------------------------- loop -------------------------------- */
  let clock = 0;
  function update(dt) {
    clock += dt;
    for (const t of growing) {
      const c = t.crop;
      if (!c || c.growth >= 1) continue;
      if (t.water > 0) {
        c.growth = Math.min(1, c.growth + (dt * growthRate) / CROPS[c.type].grow);
        t.water = Math.max(0, t.water - (dt * dryRate) / 44);
        if (t.water === 0) t.topMat.color.setHex(COLORS.soil);
        refreshCrop(t);
      }
      if (c.marker) {
        c.marker.rotation.y += dt * 2.2;
        c.marker.position.y = (c.type === 'wheat' ? 1.05 : 0.9) + Math.sin(clock * 2.4 + t.i) * 0.05;
      }
    }
    // Land bought in the market rises out of the sea.
    if (revealing.length) {
      for (let k = revealing.length - 1; k >= 0; k--) {
        const item = revealing[k];
        if (item.delay > 0) {
          item.delay -= dt;
          continue;
        }
        item.at = Math.min(1, item.at + dt / 0.4);
        const ease = 1 - (1 - item.at) ** 3;
        item.tile.group.scale.y = 0.02 + 0.98 * ease;
        if (item.at >= 1) {
          item.tile.group.scale.y = 1;
          revealing.splice(k, 1);
        }
      }
    }

    for (const fn of updaters) fn(dt, clock);
  }

  /* ------------------------------ persistence ---------------------------- */
  function serialize() {
    const out = [];
    for (const row of tiles) {
      for (const t of row) {
        if (t.type !== 'soil' && !t.crop) continue;
        out.push({
          i: t.i,
          j: t.j,
          type: t.type,
          water: Number(t.water.toFixed(2)),
          crop: t.crop ? { type: t.crop.type, growth: Number(t.crop.growth.toFixed(3)) } : null,
        });
      }
    }
    return out;
  }

  /**
   * Rebuilds the field from a saved tile list. Every entry is validated and a
   * plan is built before anything is changed, so a malformed save cannot leave
   * the farm half-cleared.
   */
  function restore(list) {
    if (!Array.isArray(list)) return false;

    const plan = [];
    for (const d of list) {
      if (!d || !Number.isInteger(d.i) || !Number.isInteger(d.j)) continue;
      const t = tileAt(d.i, d.j);
      if (!t || t.blocked) continue;
      plan.push([t, d]);
    }

    // One blade refresh for the whole restore instead of one per tile.
    tuftsPaused = true;
    for (const row of tiles) for (const t of row) if (!t.blocked && !t.wild) resetTile(t);

    for (const [t, d] of plan) {
      if (t.wild) {
        if (d.type !== 'soil') continue;
        clearWildTile(t);
      } else if (d.type === 'soil') {
        till(t);
      }
      const water = Number(d.water);
      t.water = Number.isFinite(water) ? Math.max(0, Math.min(1, water)) : 0;
      if (t.water > 0 && t.type === 'soil') t.topMat.color.setHex(COLORS.soilWet);

      const crop = d.crop;
      if (crop && typeof crop.type === 'string' && CROPS[crop.type]) {
        const growth = Number(crop.growth);
        t.crop = {
          type: crop.type,
          growth: Number.isFinite(growth) ? Math.max(0, Math.min(1, growth)) : 0,
          stage: -1,
          mesh: null,
          marker: null,
        };
        growing.add(t);
        refreshCrop(t);
      }
    }

    tuftsPaused = false;
    refreshTufts();
    return true;
  }

  return {
    root,
    tiles,
    pickables,
    blockers,
    tileAt,
    tileAtWorld,
    update,
    till,
    tillArea,
    clearWild,
    water,
    plant,
    setClimate,
    rainWater,
    addDecoration,
    setTier,
    landHalf,
    getTier: () => landTier,
    harvest,
    serialize,
    restore,
  };
}
