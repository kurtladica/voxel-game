import * as THREE from 'three';

/**
 * Weather follows a fixed ten-day rhythm, so a sunny start stays gentle and
 * the forecast is something a player can learn. Weather is derived from the
 * day number, which means no extra save fields are needed.
 */
export const WEATHERS = {
  sunny: {
    icon: '☀️',
    label: 'Sunny',
    note: 'crops grow faster',
    growth: 1.3,
    dry: 1.4,
    sky: 0x000000,
    skyMix: 0,
    sunScale: 1.05,
  },
  overcast: {
    icon: '☁️',
    label: 'Overcast',
    note: 'crops grow slower',
    growth: 0.7,
    dry: 0.8,
    sky: 0xb2bec6,
    skyMix: 0.5,
    sunScale: 0.65,
  },
  rain: {
    icon: '🌧️',
    label: 'Rainy',
    note: 'the rain waters every plot',
    growth: 0.9,
    dry: 0,
    sky: 0x7f929e,
    skyMix: 0.7,
    sunScale: 0.4,
  },
};

const PATTERN = [
  'sunny',
  'sunny',
  'overcast',
  'rain',
  'sunny',
  'overcast',
  'sunny',
  'rain',
  'overcast',
  'sunny',
];

export function weatherForDay(day) {
  const index = ((Math.floor(day) - 1) % PATTERN.length + PATTERN.length) % PATTERN.length;
  return PATTERN[index];
}

/** Light slanted rain drifting over the island. */
export function createRain(scene) {
  const COUNT = 260;
  const geometry = new THREE.BoxGeometry(0.035, 0.55, 0.035);
  const material = new THREE.MeshBasicMaterial({
    color: 0xd6ecf8,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  const dummy = new THREE.Object3D();
  const drops = Array.from({ length: COUNT }, () => ({
    x: (Math.random() - 0.5) * 22,
    y: Math.random() * 14,
    z: (Math.random() - 0.5) * 22,
    speed: 9 + Math.random() * 5,
  }));

  function update(dt) {
    if (!mesh.visible) return;
    for (let i = 0; i < COUNT; i += 1) {
      const drop = drops[i];
      drop.y -= drop.speed * dt;
      drop.x -= dt * 1.6;
      if (drop.y < 0.05) {
        drop.y = 11 + Math.random() * 4;
        drop.x = (Math.random() - 0.5) * 22;
        drop.z = (Math.random() - 0.5) * 22;
      }
      dummy.position.set(drop.x, drop.y, drop.z);
      dummy.rotation.set(0, 0, 0.16);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  return {
    setActive(active) {
      mesh.visible = active;
    },
    update,
  };
}
