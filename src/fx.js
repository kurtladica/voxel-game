import * as THREE from 'three';

/**
 * Light-weight feedback: a pooled set of tiny voxel crumbs for dirt / water /
 * crop bursts, plus floating HUD numbers projected from world positions.
 *
 * The crumbs are an InstancedMesh of little cubes — opaque, so they stay
 * readable against bright grass — and each one shrinks away as it dies.
 */

const MAX_PARTICLES = 220;

export function createEffects(scene, camera, layer) {
  const geometry = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  const material = new THREE.MeshBasicMaterial({ toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, MAX_PARTICLES);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const pool = Array.from({ length: MAX_PARTICLES }, () => ({
    life: 0,
    max: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    gravity: 4,
    spin: 0,
    tilt: 0,
    color: new THREE.Color(),
  }));

  for (let i = 0; i < MAX_PARTICLES; i += 1) {
    dummy.position.set(0, -999, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.setHex(0xffffff));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  let cursor = 0;

  /** Pops a handful of crumbs out of a world position. */
  function burst(origin, options = {}) {
    const {
      color: tint = 0xffffff,
      count = 12,
      speed = 1.1,
      up = 1.9,
      spread = 0.34,
      life = 0.62,
      gravity = 3.4,
    } = options;
    color.setHex(tint);

    for (let n = 0; n < count; n += 1) {
      const particle = pool[cursor];
      const index = cursor;
      cursor = (cursor + 1) % MAX_PARTICLES;

      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * spread;
      particle.life = particle.max = life * (0.7 + Math.random() * 0.6);
      particle.x = origin.x + Math.cos(angle) * radius;
      particle.z = origin.z + Math.sin(angle) * radius;
      particle.y = (origin.y || 0.1) + Math.random() * 0.12;
      particle.vx = Math.cos(angle) * speed * (0.35 + Math.random() * 0.9);
      particle.vz = Math.sin(angle) * speed * (0.35 + Math.random() * 0.9);
      particle.vy = up * (0.45 + Math.random() * 0.8);
      particle.gravity = gravity;
      particle.spin = (Math.random() - 0.5) * 9;
      particle.tilt = Math.random() * Math.PI;

      particle.color.copy(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.14);
      mesh.setColorAt(index, particle.color);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function hide(index) {
    dummy.position.set(0, -999, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }

  function update(dt) {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const particle = pool[i];
      if (particle.life <= 0) {
        hide(i);
        continue;
      }

      particle.life -= dt;
      particle.vy -= particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.z += particle.vz * dt;
      particle.tilt += particle.spin * dt;

      if (particle.y < 0.03) {
        particle.y = 0.03;
        particle.vy *= -0.24;
        particle.vx *= 0.7;
        particle.vz *= 0.7;
      }

      // Shrink instead of fading: an opaque crumb that vanishes reads better
      // than an additive sparkle on a sunlit field.
      const k = Math.max(0.001, particle.life / particle.max);
      dummy.position.set(particle.x, particle.y, particle.z);
      dummy.rotation.set(particle.tilt, particle.tilt * 0.6, 0);
      dummy.scale.setScalar(k);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** Floating HUD label at viewport coordinates, e.g. "+14c". */
  function float(x, y, text, kind = 'coin') {
    if (!layer) return;
    const node = document.createElement('span');
    node.className = `float-text float-${kind}`;
    node.textContent = text;
    node.style.left = `${Math.round(x)}px`;
    node.style.top = `${Math.round(y)}px`;
    layer.appendChild(node);
    setTimeout(() => node.remove(), 1600);
  }

  const projected = new THREE.Vector3();

  /** Floating label anchored to a world position (a tile, a crop…). */
  function floatAt(position, text, kind = 'coin') {
    projected.copy(position).project(camera);
    float(
      (projected.x * 0.5 + 0.5) * window.innerWidth,
      (-projected.y * 0.5 + 0.5) * window.innerHeight,
      text,
      kind,
    );
  }

  return { burst, update, float, floatAt };
}
