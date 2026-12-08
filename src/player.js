import * as THREE from 'three';

const cloth = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0.02, ...extra });

const mats = {
  skin: cloth(0xf3c9a2, { roughness: 0.62 }),
  shirt: cloth(0xd9584d, { roughness: 0.88 }),
  shirtDark: cloth(0xb4443b, { roughness: 0.88 }),
  denim: cloth(0x44709e, { roughness: 0.92 }),
  denimDark: cloth(0x345775, { roughness: 0.92 }),
  straw: cloth(0xf0cf6a, { roughness: 0.7 }),
  strawDark: cloth(0xd0ab46, { roughness: 0.72 }),
  hair: cloth(0x6b4326, { roughness: 0.85 }),
  boot: cloth(0x4a3222, { roughness: 0.72, metalness: 0.08 }),
  eye: cloth(0x2f2a28, { roughness: 0.4 }),
};

const geo = new THREE.BoxGeometry(1, 1, 1);

function part(parent, mat, w, h, d, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function createPlayer(scene) {
  const root = new THREE.Group();
  const model = new THREE.Group();
  root.add(model);

  const body = new THREE.Group();
  model.add(body);

  // torso: red shirt with denim overalls
  part(body, mats.shirt, 0.46, 0.4, 0.3, 0, 0.98, 0);
  part(body, mats.shirtDark, 0.47, 0.08, 0.31, 0, 0.8, 0);
  part(body, mats.denim, 0.34, 0.3, 0.32, 0, 0.86, 0.01);
  part(body, mats.denim, 0.1, 0.22, 0.06, -0.13, 1.08, 0.17);
  part(body, mats.denim, 0.1, 0.22, 0.06, 0.13, 1.08, 0.17);

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.18, 0);
  body.add(head);
  part(head, mats.hair, 0.34, 0.1, 0.34, 0, 0.14, -0.01);
  part(head, mats.skin, 0.32, 0.3, 0.3, 0, 0.0, 0);
  part(head, mats.eye, 0.05, 0.06, 0.02, -0.08, 0.02, 0.155);
  part(head, mats.eye, 0.05, 0.06, 0.02, 0.08, 0.02, 0.155);
  part(head, mats.skin, 0.09, 0.05, 0.06, 0, -0.06, 0.16);
  // straw hat
  part(head, mats.straw, 0.56, 0.06, 0.56, 0, 0.18, 0);
  part(head, mats.strawDark, 0.3, 0.14, 0.3, 0, 0.26, 0);
  part(head, mats.shirt, 0.31, 0.04, 0.31, 0, 0.2, 0);

  // arms
  const armL = new THREE.Group();
  armL.position.set(-0.29, 1.12, 0);
  body.add(armL);
  part(armL, mats.shirt, 0.12, 0.2, 0.14, 0, -0.08, 0);
  part(armL, mats.skin, 0.11, 0.18, 0.13, 0, -0.26, 0);

  const armR = new THREE.Group();
  armR.position.set(0.29, 1.12, 0);
  body.add(armR);
  part(armR, mats.shirt, 0.12, 0.2, 0.14, 0, -0.08, 0);
  part(armR, mats.skin, 0.11, 0.18, 0.13, 0, -0.26, 0);

  // legs
  const legL = new THREE.Group();
  legL.position.set(-0.12, 0.72, 0);
  body.add(legL);
  part(legL, mats.denimDark, 0.17, 0.5, 0.17, 0, -0.25, 0);
  part(legL, mats.boot, 0.19, 0.14, 0.23, 0, -0.53, 0.02);

  const legR = new THREE.Group();
  legR.position.set(0.12, 0.72, 0);
  body.add(legR);
  part(legR, mats.denimDark, 0.17, 0.5, 0.17, 0, -0.25, 0);
  part(legR, mats.boot, 0.19, 0.14, 0.23, 0, -0.53, 0.02);

  // soft contact shadow
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.35, 20),
    new THREE.MeshBasicMaterial({ color: 0x33502c, transparent: true, opacity: 0.22 }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.012;
  root.add(blob);

  root.position.set(0, 0.06, 0);
  model.rotation.y = Math.PI * 0.25;
  scene.add(root);

  let walkPhase = 0;
  let facing = Math.PI * 0.25;
  let bob = 0;

  return {
    group: root,
    setPosition(x, z) {
      root.position.x = x;
      root.position.z = z;
    },
    update(dt, moving, dirAngle) {
      if (moving) {
        walkPhase += dt * 11;
        bob += (Math.abs(Math.sin(walkPhase)) * 0.05 - bob) * Math.min(1, dt * 14);
      } else {
        walkPhase += dt * 2;
        bob += (0 - bob) * Math.min(1, dt * 10);
      }

      const swing = moving ? Math.sin(walkPhase) * 0.62 : Math.sin(walkPhase) * 0.05;
      legL.rotation.x = swing;
      legR.rotation.x = -swing;
      armL.rotation.x = -swing * 0.8;
      armR.rotation.x = swing * 0.8;
      armL.rotation.z = 0.06;
      armR.rotation.z = -0.06;
      body.position.y = bob;
      body.rotation.z = moving ? Math.sin(walkPhase) * 0.035 : 0;

      if (moving && dirAngle !== null) {
        let diff = ((dirAngle - facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        facing += diff * Math.min(1, dt * 12);
        model.rotation.y = facing;
      }
    },
  };
}
