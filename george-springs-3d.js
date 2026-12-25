/* George Springs: a real 3D compression spring for the hero and the story.
   Three.js (vendored). One fixed-size mesh whose vertices are rewritten
   when the spring's length, turns, coil radius or wire size change, so
   scrolling compresses it with real pitch behaviour: the closed, ground
   end coils stay put and only the active coils close up. */
import * as THREE from './vendor/three/three.module.min.js';

const STEEL = new THREE.Color().setRGB(0.80, 0.82, 0.86, THREE.SRGBColorSpace);
const TEMPER = ['#d9b46a', '#b9783e', '#6a4fb3', '#3f6fd8'].map(function (c) { return new THREE.Color(c); });
const tmpA = new THREE.Color();

function temperAt(t, out) {
  const x = Math.min(0.9999, Math.max(0, t)) * (TEMPER.length - 1);
  const i = Math.floor(x);
  return out.copy(TEMPER[i]).lerp(TEMPER[i + 1], x - i);
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/* A dark studio with a few soft boxes, baked into an environment map so
   the steel has something real to reflect. */
function studioEnvironment(renderer) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(10, 10, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.035, 0.038, 0.045), side: THREE.BackSide })
  );
  scene.add(room);
  function panel(w, h, color, strength, pos, look) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.lookAt(look[0], look[1], look[2]);
    scene.add(m);
  }
  panel(7, 1.6, '#ffffff', 6, [0, 4.6, 0.6], [0, 0, 0]);       /* long strip overhead */
  panel(2.2, 5, '#fff1dc', 3.2, [-4.6, 0.6, 1.4], [0, 0, 0]);  /* warm key, left */
  panel(1.4, 5, '#cfe0ff', 4.5, [4.6, 0.2, -1.6], [0, 0, 0]);  /* cool rim, right back */
  panel(5, 1.2, '#ffffff', 1.4, [0, -2.4, 4.6], [0, 0, 0]);    /* low fill, front */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.035).texture;
  pmrem.dispose();
  scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return tex;
}

/* Rebuild the centreline and the tube around it. Units are CSS pixels. */
export function fillSpring(S, turns, R, L, wr) {
const N = S.N, M = S.M, ring = M + 1, capStart = (N + 1) * ring;
const pos = S.pos, nor = S.nor, cx = S.cx, cy = S.cy, cz = S.cz;
  const dead = Math.min(0.9, turns * 0.1);          /* closed coils each end */
  const ramp = Math.min(0.45, turns * 0.05);        /* pitch blend into the active coils */
  const solidPitch = wr * 2.02;
  const active = Math.max(0.2, turns - 2 * dead);
  const pActive = Math.max(solidPitch, (L - 2 * dead * solidPitch) / active);
  const du = turns / N;
  let x = 0;
  for (let i = 0; i <= N; i++) {
    const u = i * du;
    const s = smoothstep(dead - ramp * 0.5, dead + ramp * 0.5, u) * (1 - smoothstep(turns - dead - ramp * 0.5, turns - dead + ramp * 0.5, u));
    if (i > 0) x += (solidPitch + (pActive - solidPitch) * s) * du;
    const th = u * Math.PI * 2;
    cx[i] = x; cy[i] = R * Math.cos(th); cz[i] = R * Math.sin(th);
  }
  const half = x / 2;
  const flat = half - wr;                           /* ground ends: the end coil lies flat */
  for (let i = 0; i <= N; i++) {
    let v = cx[i] - half;
    if (v < -flat) v = -flat; else if (v > flat) v = flat;
    cx[i] = v;
  }
  let tx, ty, tz;
  for (let i = 0; i <= N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(N, i + 1);
    tx = cx[b] - cx[a]; ty = cy[b] - cy[a]; tz = cz[b] - cz[a];
    let tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const th = i * du * Math.PI * 2;
    let rx = 0, ry = Math.cos(th), rz = Math.sin(th);
    const dot = rx * tx + ry * ty + rz * tz;
    rx -= dot * tx; ry -= dot * ty; rz -= dot * tz;
    const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
    const bx = ty * rz - tz * ry, by = tz * rx - tx * rz, bz = tx * ry - ty * rx;
    for (let j = 0; j <= M; j++) {
      const ph = j / M * Math.PI * 2, c = Math.cos(ph), s = Math.sin(ph);
      const nx = c * rx + s * bx, ny = c * ry + s * by, nz = c * rz + s * bz;
      const v = (i * ring + j) * 3;
      nor[v] = nx; nor[v + 1] = ny; nor[v + 2] = nz;
      pos[v] = cx[i] + nx * wr; pos[v + 1] = cy[i] + ny * wr; pos[v + 2] = cz[i] + nz * wr;
    }
    if (i === 0 || i === N) {
      const c = i === 0 ? 0 : 1, center = capStart + c * (ring + 1), sign = i === 0 ? -1 : 1;
      pos[center * 3] = cx[i]; pos[center * 3 + 1] = cy[i]; pos[center * 3 + 2] = cz[i];
      nor[center * 3] = tx * sign; nor[center * 3 + 1] = ty * sign; nor[center * 3 + 2] = tz * sign;
      for (let j = 0; j <= M; j++) {
        const src = (i * ring + j) * 3, dst = (center + 1 + j) * 3;
        pos[dst] = pos[src]; pos[dst + 1] = pos[src + 1]; pos[dst + 2] = pos[src + 2];
        nor[dst] = tx * sign; nor[dst + 1] = ty * sign; nor[dst + 2] = tz * sign;
      }
    }
  }
}


export function createSpring3D(oldCanvas, opts) {
  const phone = !!(opts && opts.phone);
  const canvas = document.createElement('canvas');
  canvas.className = oldCanvas.className;
  canvas.setAttribute('aria-hidden', 'true');
  for (const k in oldCanvas.dataset) canvas.dataset[k] = oldCanvas.dataset[k];

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    return null;
  }
  if (!renderer.getContext()) return null;
  oldCanvas.replaceWith(canvas);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.6 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-1, 2.2, 2.4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9db8ff, 1.1);
  rim.position.set(2.5, -0.5, -2);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(26, 1, 1, 10000);

  /* fixed resolution: N steps along the wire, M around it, plus end caps */
  const N = phone ? 820 : 1500;
  const M = phone ? 12 : 18;
  const ring = M + 1;
  const bodyVerts = (N + 1) * ring;
  const capVerts = 2 * (ring + 1);
  const vCount = bodyVerts + capVerts;
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const idx = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      const a = i * ring + j, b = a + ring;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const capStart = bodyVerts;
  for (let c = 0; c < 2; c++) {
    const center = capStart + c * (ring + 1);
    for (let j = 0; j < M; j++) {
      const a = center + 1 + j;
      if (c === 0) idx.push(center, a + 1, a); else idx.push(center, a, a + 1);
    }
  }
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= M; j++) {
      const v = i * ring + j;
      uv[v * 2] = i / N * 40;
      uv[v * 2 + 1] = j / M;
    }
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const norAttr = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(col, 3);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('normal', norAttr);
  geo.setAttribute('color', colAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);

  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 1,
    roughness: 0.3,
    anisotropy: 0.65,
    clearcoat: 0.35,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.15,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.order = 'ZYX';
  mesh.frustumCulled = false;
  scene.add(mesh);

  const cx = new Float32Array(N + 1), cy = new Float32Array(N + 1), cz = new Float32Array(N + 1);
  let w = 1, h = 1, lastShape = '', lastTemper = -1;

  function resize() {
    const r = canvas.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const d = (h / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, 0, d);
    camera.near = d / 20; camera.far = d * 20;
    camera.updateProjectionMatrix();
    lastShape = '';
  }

  const S = { N: N, M: M, pos: pos, nor: nor, cx: cx, cy: cy, cz: cz };
  function build(turns, R, L, wr) {
    fillSpring(S, turns, R, L, wr);
    posAttr.needsUpdate = true;
    norAttr.needsUpdate = true;
  }

  function paint(temper) {
    for (let i = 0; i <= N; i++) {
      temperAt(i / N, tmpA);
      const r = STEEL.r + (tmpA.r - STEEL.r) * temper;
      const g = STEEL.g + (tmpA.g - STEEL.g) * temper;
      const b = STEEL.b + (tmpA.b - STEEL.b) * temper;
      for (let j = 0; j <= M; j++) {
        const v = (i * ring + j) * 3;
        col[v] = r; col[v + 1] = g; col[v + 2] = b;
      }
      if (i === 0 || i === N) {
        const center = capStart + (i === 0 ? 0 : 1) * (ring + 1);
        for (let j = 0; j <= ring; j++) {
          const v = (center + j) * 3;
          col[v] = r; col[v + 1] = g; col[v + 2] = b;
        }
      }
    }
    colAttr.needsUpdate = true;
  }

  /* Same parameters as the 2D fallback, so the page logic stays the same. */
  function draw(p) {
    const unit = Math.min(w, h * 1.35);
    const R = p.radius * unit;
    const wr = Math.max(0.6, p.wire * R * 0.5);
    const turns = p.turns;
    const L = Math.max(turns * wr * 2.05, p.length * w);
    const shape = turns.toFixed(3) + '|' + R.toFixed(1) + '|' + L.toFixed(1) + '|' + wr.toFixed(2);
    if (shape !== lastShape) { build(turns, R, L, wr); lastShape = shape; }
    if (Math.abs(p.temper - lastTemper) > 0.004) { paint(p.temper); lastTemper = p.temper; }
    mesh.position.set((p.cx - 0.5) * w, (0.5 - p.cy) * h, 0);
    mesh.rotation.set(p.spin, p.yaw, -p.roll);
    renderer.render(scene, camera);
  }

  resize();
  return { canvas: canvas, draw: draw, resize: resize };
}
