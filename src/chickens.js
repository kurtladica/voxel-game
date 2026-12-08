import * as THREE from 'three';
import { COLS, ROWS, CORE_PAD } from './world.js';
import { detail, contactShadow } from './textures.js';

/**
 * A little coop with three chickens. They potter about on the grass around it,
 * and every so often one lays an egg you can click to collect.
 *
 * Chickens are decoration with one interaction, so nothing about them is
 * persisted: they respawn by the coop and lay again, while the eggs you collect
 * live in the farm's produce counts like any other crop.
 */

const COOP_TILES = [
  [4, 11],
  [5, 11],
  [4, 12],
  [5, 12],
].map(([i, j]) => [i + CORE_PAD, j + CORE_PAD]);

const surface = (color, map, extra = {}) =>
  new THREE.MeshStandardMaterial({
    color,
    map: detail(map),
    roughness: 0.86,
    metalness: 0.02,
    ...extra,
  });

const materials = {
  cream: surface(0xfff3dc, 'wood', { roughness: 0.8 }),
  creamShade: surface(0xe9d6b2, 'wood', { roughness: 0.84 }),
  wood: surface(0xb97a46, 'wood'),
  woodDark: surface(0x8a5a33, 'wood', { roughness: 0.9 }),
  roof: surface(0xc9514a, 'wood', { roughness: 0.74 }),
  door: surface(0x3f2a1a, 'wood', { roughness: 0.92 }),
  straw: surface(0xe8c979, 'straw', { roughness: 0.95 }),
  comb: surface(0xd8433a, 'grain', { roughness: 0.6 }),
  beak: surface(0xf2a33c, 'grain', { roughness: 0.55 }),
  leg: surface(0xd98b2b, 'grain', { roughness: 0.6 }),
  egg: surface(0xfffaf0, 'grain', { roughness: 0.32 }),
  white: surface(0xfdf7ea, 'grain', { roughness: 0.72 }),
  buff: surface(0xf2e0bd, 'grain', { roughness: 0.74 }),
};

const unit = new THREE.BoxGeometry(1, 1, 1);

function voxel(parent, material, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(unit, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildCoop() {
  const coop = new THREE.Group();

  // Base and walls.
  voxel(coop, materials.woodDark, 2.02, 0.12, 1.92, 0, 0.06, 0);
  voxel(coop, materials.wood, 1.78, 0.14, 1.68, 0, 0.17, 0);
  voxel(coop, materials.cream, 1.6, 0.76, 1.5, 0, 0.62, 0);
  for (const [x, z] of [[-0.79, -0.74], [0.79, -0.74], [-0.79, 0.74], [0.79, 0.74]]) {
    voxel(coop, materials.wood, 0.1, 0.92, 0.1, x, 0.62, z);
  }

  // Stepped voxel roof.
  voxel(coop, materials.wood, 1.86, 0.1, 1.74, 0, 1.02, 0);
  voxel(coop, materials.roof, 1.68, 0.22, 1.56, 0, 1.16, 0);
  voxel(coop, materials.roof, 1.12, 0.2, 1.06, 0, 1.36, 0);
  voxel(coop, materials.creamShade, 0.48, 0.16, 0.46, 0, 1.52, 0);

  // Door and its frame on the front face.
  voxel(coop, materials.door, 0.46, 0.5, 0.08, 0, 0.5, 0.77);
  voxel(coop, materials.creamShade, 0.56, 0.06, 0.06, 0, 0.78, 0.79);
  voxel(coop, materials.creamShade, 0.06, 0.06, 0.06, -0.26, 0.5, 0.79);

  // Little ramp down to the grass.
  const ramp = voxel(coop, materials.wood, 0.5, 0.06, 0.62, 0, 0.24, 1.04);
  ramp.rotation.x = -0.42;

  // Nesting box with straw sticking out of the side.
  voxel(coop, materials.wood, 0.52, 0.36, 0.46, 0.92, 0.38, 0.14);
  voxel(coop, materials.straw, 0.46, 0.1, 0.4, 0.92, 0.58, 0.14);
  voxel(coop, materials.woodDark, 0.52, 0.06, 0.46, 0.92, 0.6, 0.14);

  // A few loose straws on the ground by the door.
  for (let k = 0; k < 4; k++) {
    voxel(coop, materials.straw, 0.05, 0.03, 0.22, -0.5 + k * 0.32, 0.14, 1.1 + (k % 2) * 0.16);
  }

  // Grounds the little house against the grass.
  const shade = contactShadow(2.8, 2.7);
  shade.position.y = 0.002;
  coop.add(shade);

  return coop;
}

function buildChicken(variant) {
  const bodyMat = variant % 2 === 0 ? materials.white : materials.buff;
  const group = new THREE.Group();

  const body = new THREE.Group();
  group.add(body);

  voxel(body, bodyMat, 0.36, 0.3, 0.44, 0, 0.32, 0);
  voxel(body, materials.creamShade, 0.3, 0.1, 0.36, 0, 0.16, 0.02);
  // Tail feathers.
  voxel(body, bodyMat, 0.08, 0.14, 0.12, 0, 0.42, -0.26);
  voxel(body, bodyMat, 0.08, 0.1, 0.1, 0.09, 0.4, -0.24);
  voxel(body, bodyMat, 0.08, 0.1, 0.1, -0.09, 0.4, -0.24);
  // Wings.
  voxel(body, materials.creamShade, 0.06, 0.16, 0.26, 0.19, 0.3, -0.02);
  voxel(body, materials.creamShade, 0.06, 0.16, 0.26, -0.19, 0.3, -0.02);

  const head = new THREE.Group();
  head.position.set(0, 0.46, 0.16);
  body.add(head);
  voxel(head, bodyMat, 0.2, 0.22, 0.2, 0, 0.04, 0.02);
  voxel(head, materials.comb, 0.07, 0.09, 0.09, 0, 0.19, 0);
  voxel(head, materials.comb, 0.05, 0.07, 0.06, 0, 0.06, 0.14);
  voxel(head, materials.beak, 0.08, 0.06, 0.1, 0, 0.03, 0.16);
  voxel(head, materials.door, 0.03, 0.03, 0.02, 0.055, 0.09, 0.13);
  voxel(head, materials.door, 0.03, 0.03, 0.02, -0.055, 0.09, 0.13);

  // Legs.
  const legL = voxel(body, materials.leg, 0.05, 0.14, 0.05, -0.09, 0.09, 0.04);
  const legR = voxel(body, materials.leg, 0.05, 0.14, 0.05, 0.09, 0.09, 0.04);
  voxel(body, materials.leg, 0.1, 0.03, 0.12, -0.09, 0.015, 0.09);
  voxel(body, materials.leg, 0.1, 0.03, 0.12, 0.09, 0.015, 0.09);

  // The egg sits beside her once she has one, so it is easy to spot.
  const egg = new THREE.Group();
  voxel(egg, materials.egg, 0.14, 0.17, 0.14, 0.26, 0.09, 0.05);
  voxel(egg, materials.egg, 0.11, 0.05, 0.11, 0.26, 0.19, 0.05);
  egg.visible = false;
  body.add(egg);

  // A soft blob so she sits on the grass instead of floating over it.
  const shade = contactShadow(0.8, 0.8);
  shade.position.y = 0.045;
  group.add(shade);

  // A generous invisible hit box: the bird is small on a phone screen.
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.85, 1.05),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  hitbox.position.set(0, 0.32, 0);
  group.add(hitbox);

  return { group, body, head, legL, legR, egg, hitbox };
}

export function createChickens(scene, world, options = {}) {
  const { canStand = () => true } = options;

  const coop = buildCoop();
  const cx = (COOP_TILES[0][0] + COOP_TILES[1][0]) / 2 - (COLS - 1) / 2;
  const cz = (COOP_TILES[0][1] + COOP_TILES[2][1]) / 2 - (ROWS - 1) / 2;
  coop.position.set(cx, 0.06, cz);
  world.addDecoration(coop, COOP_TILES);

  const picks = [];
  const chickens = [];
  const homes = [
    { x: cx - 1.1, z: cz + 1.2 },
    { x: cx + 0.9, z: cz + 1.3 },
    { x: cx - 0.2, z: cz + 2.0 },
  ];

  homes.forEach((home, index) => {
    const model = buildChicken(index);
    const chicken = {
      ...model,
      home,
      x: home.x,
      z: home.z,
      target: { ...home },
      facing: Math.random() * Math.PI * 2,
      idleFor: 0.6 + Math.random() * 2,
      walkPhase: Math.random() * 10,
      eggTimer: 6 + index * 5 + Math.random() * 8,
      hasEgg: false,
      peckFor: 0,
      peckTimer: 2 + Math.random() * 5,
    };
    chicken.group.position.set(chicken.x, 0, chicken.z);
    chicken.group.traverse((child) => {
      if (child.isMesh) child.userData.chicken = chicken;
    });
    scene.add(chicken.group);
    picks.push(chicken.group);
    chickens.push(chicken);
  });

  function pickTarget(chicken) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 0.7 + Math.random() * 2.4;
    const x = chicken.home.x + Math.cos(angle) * distance;
    const z = chicken.home.z + Math.sin(angle) * distance;
    chicken.target = canStand(x, z) ? { x, z } : { ...chicken.home };
  }

  function update(dt) {
    for (const chicken of chickens) {
      // Egg timer.
      if (!chicken.hasEgg) {
        chicken.eggTimer -= dt;
        if (chicken.eggTimer <= 0) {
          chicken.hasEgg = true;
          chicken.egg.visible = true;
          chicken.idleFor = Math.max(chicken.idleFor, 0.8);
        }
      }

      const dx = chicken.target.x - chicken.x;
      const dz = chicken.target.z - chicken.z;
      const distance = Math.hypot(dx, dz);
      let walking = false;

      if (distance > 0.08) {
        walking = true;
        const step = Math.min(distance, dt * 0.55);
        chicken.x += (dx / distance) * step;
        chicken.z += (dz / distance) * step;
        chicken.facing = Math.atan2(dx, dz);
        chicken.walkPhase += dt * 9;
      } else {
        chicken.idleFor -= dt;
        if (chicken.idleFor <= 0) {
          pickTarget(chicken);
          chicken.idleFor = 1 + Math.random() * 3;
        }
      }

      // Pecking: a slow dip of the head while she stands about.
      chicken.peckTimer -= dt;
      if (chicken.peckTimer <= 0 && !walking) {
        chicken.peckFor = 0.45;
        chicken.peckTimer = 2.5 + Math.random() * 6;
      }
      let peck = 0;
      if (chicken.peckFor > 0) {
        chicken.peckFor -= dt;
        peck = Math.sin((1 - Math.max(0, chicken.peckFor) / 0.45) * Math.PI) * 0.8;
      }
      chicken.head.rotation.x = peck;

      // Waddle.
      const bob = walking ? Math.abs(Math.sin(chicken.walkPhase)) * 0.035 : Math.sin(chicken.walkPhase * 0.2) * 0.008;
      const sway = walking ? Math.sin(chicken.walkPhase) * 0.07 : 0;
      chicken.group.position.set(chicken.x, bob, chicken.z);
      chicken.group.rotation.y = chicken.facing;
      chicken.body.rotation.z = sway;
      chicken.legL.rotation.x = walking ? Math.sin(chicken.walkPhase) * 0.5 : 0;
      chicken.legR.rotation.x = walking ? -Math.sin(chicken.walkPhase) * 0.5 : 0;
    }
  }

  /** Takes the egg if she has one. Returns false when there is nothing to take. */
  function collect(chicken) {
    if (!chicken || !chicken.hasEgg) return false;
    chicken.hasEgg = false;
    chicken.egg.visible = false;
    chicken.eggTimer = 18 + Math.random() * 18;
    return true;
  }

  return {
    update,
    collect,
    pickables: picks,
    chickens,
    coopTiles: COOP_TILES,
    coopCenter: { x: cx, z: cz },
    position: (chicken) => ({ x: chicken.x, y: 0.5, z: chicken.z }),
  };
}
