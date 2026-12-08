import * as THREE from 'three';

/**
 * Procedural surface detail.
 *
 * Every map is painted once into a small canvas and drawn in near-white tones,
 * so a material's own colour still decides the hue: grass stays the same greens
 * as before, it just picks up grain, clods and speckles. That keeps the voxel
 * palette intact while giving each surface something for the light to catch.
 */

const textures = new Map();
const rand = (min, max) => min + Math.random() * (max - min);

function paint(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function speckle(ctx, size, count, alpha) {
  for (let k = 0; k < count; k += 1) {
    const light = Math.random() > 0.45;
    const v = light ? 255 : 30;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * Math.random()})`;
    const w = rand(0.8, 2.4);
    ctx.fillRect(rand(0, size), rand(0, size), w, w);
  }
}

function bloom(ctx, size, count, tint) {
  for (let k = 0; k < count; k += 1) {
    const x = rand(0, size);
    const y = rand(0, size);
    const r = rand(6, 22);
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, `rgba(${tint},0.13)`);
    gradient.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

const painters = {
  // Lawn: soft mottling, a few blades and warm/cool specks.
  grass: (ctx, size) => {
    ctx.fillStyle = '#f1f4ec';
    ctx.fillRect(0, 0, size, size);
    bloom(ctx, size, 60, '236,244,226');
    bloom(ctx, size, 45, '255,255,240');
    for (let k = 0; k < 380; k += 1) {
      ctx.strokeStyle = `rgba(112,134,92,${rand(0.09, 0.22)})`;
      ctx.lineWidth = 1;
      const x = rand(0, size);
      const y = rand(0, size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rand(-2, 2), y - rand(3, 8));
      ctx.stroke();
    }
    speckle(ctx, size, 1000, 0.07);
  },

  // Tilled earth: clods, crumbs and the odd pebble.
  soil: (ctx, size) => {
    ctx.fillStyle = '#efe7db';
    ctx.fillRect(0, 0, size, size);
    bloom(ctx, size, 55, '226,212,192');
    for (let k = 0; k < 260; k += 1) {
      ctx.fillStyle = `rgba(90,64,42,${rand(0.06, 0.16)})`;
      const w = rand(2, 7);
      ctx.beginPath();
      ctx.ellipse(rand(0, size), rand(0, size), w, w * rand(0.5, 1), rand(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    speckle(ctx, size, 900, 0.07);
  },

  // Painted timber: vertical grain with a few knots.
  wood: (ctx, size) => {
    ctx.fillStyle = '#f6f1e8';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += rand(2, 5)) {
      ctx.fillStyle = `rgba(110,80,52,${rand(0.03, 0.1)})`;
      ctx.fillRect(x, 0, rand(0.6, 1.6), size);
    }
    for (let k = 0; k < 7; k += 1) {
      const x = rand(0, size);
      const y = rand(0, size);
      ctx.strokeStyle = `rgba(96,68,44,${rand(0.08, 0.16)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y, rand(2, 4), rand(3, 6), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    speckle(ctx, size, 500, 0.05);
  },

  // Sacking / plaster: almost flat, just fine tooth.
  grain: (ctx, size) => {
    ctx.fillStyle = '#f7f4ee';
    ctx.fillRect(0, 0, size, size);
    bloom(ctx, size, 40, '255,255,255');
    bloom(ctx, size, 30, '214,206,192');
    speckle(ctx, size, 1100, 0.05);
  },

  // Thatch and hay: short horizontal straws.
  straw: (ctx, size) => {
    ctx.fillStyle = '#f8f2df';
    ctx.fillRect(0, 0, size, size);
    for (let k = 0; k < 260; k += 1) {
      ctx.strokeStyle = `rgba(150,118,60,${rand(0.06, 0.16)})`;
      ctx.lineWidth = rand(0.7, 1.6);
      const x = rand(0, size);
      const y = rand(0, size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rand(6, 20), y + rand(-1.5, 1.5));
      ctx.stroke();
    }
    speckle(ctx, size, 400, 0.05);
  },

  // Stone: mottled with hairline cracks.
  stone: (ctx, size) => {
    ctx.fillStyle = '#f0eeea';
    ctx.fillRect(0, 0, size, size);
    bloom(ctx, size, 70, '210,208,200');
    bloom(ctx, size, 45, '255,255,255');
    for (let k = 0; k < 18; k += 1) {
      ctx.strokeStyle = `rgba(90,90,86,${rand(0.08, 0.18)})`;
      ctx.lineWidth = rand(0.6, 1.4);
      ctx.beginPath();
      const x = rand(0, size);
      const y = rand(0, size);
      ctx.moveTo(x, y);
      ctx.lineTo(x + rand(-14, 14), y + rand(-14, 14));
      ctx.stroke();
    }
    speckle(ctx, size, 800, 0.06);
  },

  // Water: pale ripple bands, animated by scrolling the map offset.
  water: (ctx, size) => {
    ctx.fillStyle = '#fbfdff';
    ctx.fillRect(0, 0, size, size);
    for (let k = 0; k < 26; k += 1) {
      ctx.strokeStyle = `rgba(255,255,255,${rand(0.12, 0.3)})`;
      ctx.lineWidth = rand(0.8, 2.4);
      ctx.beginPath();
      const y = rand(0, size);
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 8) {
        ctx.lineTo(x, y + Math.sin((x / size) * Math.PI * 2 + k) * rand(0.6, 2.2));
      }
      ctx.stroke();
    }
    for (let k = 0; k < 18; k += 1) {
      ctx.strokeStyle = `rgba(150,190,210,${rand(0.05, 0.12)})`;
      ctx.lineWidth = rand(1, 3);
      ctx.beginPath();
      ctx.ellipse(rand(0, size), rand(0, size), rand(8, 26), rand(4, 10), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  },

  // The island's cut earth sides: strata and small stones.
  dirt: (ctx, size) => {
    ctx.fillStyle = '#eee5d6';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += rand(9, 18)) {
      ctx.fillStyle = `rgba(120,88,58,${rand(0.07, 0.15)})`;
      ctx.fillRect(0, y, size, rand(2, 5));
    }
    for (let k = 0; k < 150; k += 1) {
      ctx.fillStyle = `rgba(70,52,34,${rand(0.05, 0.13)})`;
      ctx.beginPath();
      ctx.ellipse(rand(0, size), rand(0, size), rand(1.5, 4), rand(1, 2.6), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    speckle(ctx, size, 700, 0.06);
  },
};

export function detail(name) {
  const cached = textures.get(name);
  if (cached) return cached;
  const texture = paint(128, painters[name] ?? painters.grain);
  textures.set(name, texture);
  return texture;
}

/* ------------------------------ shadow blobs ------------------------------ */

let contactTexture = null;
let contactMaterial = null;
let contactGeometry = null;

/** Soft dark blob that grounds objects without another shadow pass. */
export function contactShadow(width, depth) {
  if (!contactTexture) {
    contactTexture = paint(128, (ctx, size) => {
      const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      gradient.addColorStop(0, 'rgba(0,0,0,0.55)');
      gradient.addColorStop(0.5, 'rgba(0,0,0,0.3)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
    });
    contactTexture.wrapS = contactTexture.wrapT = THREE.ClampToEdgeWrapping;
    contactMaterial = new THREE.MeshBasicMaterial({
      map: contactTexture,
      color: 0x2b3a22,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      toneMapped: false,
    });
    contactGeometry = new THREE.PlaneGeometry(1, 1);
  }

  const mesh = new THREE.Mesh(contactGeometry, contactMaterial);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(width, depth, 1);
  mesh.position.y = 0.062;
  mesh.renderOrder = 2;
  return mesh;
}
