import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FLOOR_1F_Y = -11.5;

// Exact Real-World Alignment & Scale (calibrated to user's satellite + 3D overlay):
// - +Z = North (客廳往電梯 -> 光輝五街 / 古華花園飯店)
// - -Z = South (光輝二街 / 元化路二段 / A22 老街溪站)
// - +X = West  (往社區中庭 -> 民權路 / 光明公園)
// - -X = East  (往老街溪 / 遠東 SOGO 中壢店)
// WORLD_SCALE = 1.15 aligns OSM Building #67 (~19.4m x 31m) so:
//   - South half (z: -3.5..11.5) = Our 10F Home
//   - Middle (z: 11.5..14.5) = Elevator Lobby
//   - North half (z: 14.5..27.5) = Neighbor's Unit
//   - West (+X, x: 14.5..26) = Community Courtyard (中庭)
//   - East (-X, x: -27..-7.5) = Back Neighbor Tower (same 民權經典 community)
const WORLD_SCALE = 1.15;
const OFFSET_X = 35.0;
const OFFSET_Z = 13.2;

function toWorldPt(pt) {
  return [pt[1] * WORLD_SCALE + OFFSET_X, -pt[0] * WORLD_SCALE + OFFSET_Z];
}

function toOldCoord(xNew, zNew) {
  return [-(zNew - OFFSET_Z) / WORLD_SCALE, (xNew - OFFSET_X) / WORLD_SCALE];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function polyStats(pts) {
  let area = 0;
  let cx = 0;
  let cz = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % n];
    const cross = x0 * z1 - x1 * z0;
    area += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-4) {
    let sx = 0, sz = 0;
    for (const [x, z] of pts) { sx += x; sz += z; }
    return { area: 0, cx: sx / n, cz: sz / n };
  }
  return { area, cx: cx / (6 * area), cz: cz / (6 * area) };
}

function pointSegDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function clipPolylineToBounds(pts, bounds, margin = 16) {
  const x0 = bounds.xMin - margin;
  const x1 = bounds.xMax + margin;
  const z0 = bounds.zMin - margin;
  const z1 = bounds.zMax + margin;
  const inBox = (p) => p[0] >= x0 && p[0] <= x1 && p[1] >= z0 && p[1] <= z1;
  const segments = [];
  let cur = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (inBox(p)) {
      cur.push(p);
    } else {
      if (cur.length >= 2) segments.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 2) segments.push(cur);
  return segments;
}

function prepForMerge(geo, keepUV = false) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && !(keepUV && key === 'uv')) {
      g.deleteAttribute(key);
    }
  }
  return g;
}

// Build a finely subdivided 3D curbed ribbon along a 2D polyline so roads NEVER sink into terrain!
function buildCurbedRibbonGeo(pts, width, yOffset, skirtDepth, getGroundY, stepLen = 6) {
  if (pts.length < 2) return null;
  const dense = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(dist / stepLen));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      dense.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }

  const halfW = width * 0.5;
  const positions = [];
  const leftTop = [];
  const rightTop = [];
  const leftBot = [];
  const rightBot = [];

  for (let i = 0; i < dense.length; i++) {
    const prev = dense[Math.max(0, i - 1)];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;
    const [px, pz] = dense[i];
    const lx = px + nx * halfW;
    const lz = pz + nz * halfW;
    const rx = px - nx * halfW;
    const rz = pz - nz * halfW;
    const cy = getGroundY(px, pz);
    const lyRaw = getGroundY(lx, lz);
    const ryRaw = getGroundY(rx, rz);
    const topY = Math.max(cy, lyRaw, ryRaw) + yOffset;
    const botY = Math.min(cy, lyRaw, ryRaw) - skirtDepth;
    leftTop.push([lx, topY, lz]);
    rightTop.push([rx, topY, rz]);
    leftBot.push([lx, botY, lz]);
    rightBot.push([rx, botY, rz]);
  }

  for (let i = 0; i < dense.length - 1; i++) {
    const a = leftTop[i];
    const b = rightTop[i];
    const c = leftTop[i + 1];
    const d = rightTop[i + 1];
    positions.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    positions.push(b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);

    if (skirtDepth > 0) {
      const ab = leftBot[i];
      const cb = leftBot[i + 1];
      const bb = rightBot[i];
      const db = rightBot[i + 1];
      positions.push(a[0], a[1], a[2], ab[0], ab[1], ab[2], c[0], c[1], c[2]);
      positions.push(c[0], c[1], c[2], ab[0], ab[1], ab[2], cb[0], cb[1], cb[2]);
      positions.push(b[0], b[1], b[2], d[0], d[1], d[2], bb[0], bb[1], bb[2]);
      positions.push(bb[0], bb[1], bb[2], d[0], d[1], d[2], db[0], db[1], db[2]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

// Build dashed road center lane markings
function buildLaneDashGeo(pts, dashW, yOffset, getGroundY) {
  const positions = [];
  const dashLen = 4.0;
  const gapLen = 4.5;
  let accum = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const segLen = Math.hypot(bx - ax, bz - az);
    if (segLen < 1) continue;
    const ux = (bx - ax) / segLen;
    const uz = (bz - az) / segLen;
    const nx = -uz * (dashW * 0.5);
    const nz = ux * (dashW * 0.5);

    let d = 0;
    while (d < segLen) {
      const cyclePos = (accum + d) % (dashLen + gapLen);
      if (cyclePos < dashLen) {
        const take = Math.min(dashLen - cyclePos, segLen - d);
        if (take > 0.6) {
          const x0 = ax + ux * d, z0 = az + uz * d;
          const x1 = ax + ux * (d + take), z1 = az + uz * (d + take);
          const y0 = getGroundY(x0, z0) + yOffset;
          const y1 = getGroundY(x1, z1) + yOffset;
          positions.push(
            x0 + nx, y0, z0 + nz, x1 + nx, y1, z1 + nz, x0 - nx, y0, z0 - nz,
            x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz, x1 - nx, y1, z1 - nz
          );
        }
        d += take;
      } else {
        d += (dashLen + gapLen) - cyclePos;
      }
    }
    accum += segLen;
  }
  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

// Procedural 民權經典 二丁掛 facade texture (warm champagne-beige / taupe tile with clean dark-framed windows & balcony bands)
function createMinquanFacadeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  // Base warm champagne-beige 二丁掛 ceramic tile
  ctx.fillStyle = '#d4c3ad';
  ctx.fillRect(0, 0, 256, 512);
  // Subtle horizontal tile courses
  ctx.fillStyle = 'rgba(90, 72, 54, 0.08)';
  for (let y = 0; y < 512; y += 8) ctx.fillRect(0, y, 256, 1.5);
  // Vertical warm taupe structural pilasters
  ctx.fillStyle = '#b9a38b';
  ctx.fillRect(0, 0, 18, 512);
  ctx.fillRect(120, 0, 16, 512);
  ctx.fillRect(238, 0, 18, 512);

  // 8 repeating stories in tile
  const floorH = 64;
  for (let f = 0; f < 8; f++) {
    const fy = f * floorH;
    // Horizontal floor slab cornice trim
    ctx.fillStyle = '#e5d8c6';
    ctx.fillRect(0, fy, 256, 7);
    ctx.fillStyle = '#8b7968';
    ctx.fillRect(0, fy + 7, 256, 3);
    // Windows + recessed balcony railing per bay
    for (const wx of [26, 74, 144, 192]) {
      // Dark bronze window frame
      ctx.fillStyle = '#332d29';
      ctx.fillRect(wx, fy + 15, 38, 34);
      // Warm tinted reflective glass
      const lit = ((f * 13 + wx) % 5) === 0;
      ctx.fillStyle = lit ? '#f6e1ad' : '#586d7d';
      ctx.fillRect(wx + 3, fy + 18, 32, 26);
      // Glass mullion
      ctx.fillStyle = '#332d29';
      ctx.fillRect(wx + 18, fy + 18, 2, 26);
      // Balcony iron railing
      ctx.fillStyle = '#524b45';
      ctx.fillRect(wx - 2, fy + 40, 42, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.06, 0.055);
  return tex;
}

function createLandmarkSprite(text, bgColor = '#1e293b', accentColor = '#f5c542') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(14, 16, 484, 84, 28);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(240, 100);
  ctx.lineTo(272, 100);
  ctx.lineTo(256, 122);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 40px "PingFang TC", "Noto Sans TC", -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(34, 8.5, 1);
  return sprite;
}

function makeSkyDomeTexture(mode) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);

  if (mode === 1) {
    grad.addColorStop(0.0, '#3b82c4');
    grad.addColorStop(0.32, '#78b4e6');
    grad.addColorStop(0.50, '#c8dff5');
    grad.addColorStop(0.62, '#dce8f4');
    grad.addColorStop(1.0, '#b8c9d9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    const clouds = [
      [75, 150, 72, 16], [190, 130, 88, 18], [340, 160, 80, 15],
      [445, 135, 65, 14], [125, 200, 95, 16], [300, 210, 110, 18], [430, 195, 70, 14]
    ];
    for (const [cx, cy, rx, ry] of clouds) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 2) {
    grad.addColorStop(0.0, '#02040a');
    grad.addColorStop(0.45, '#070c18');
    grad.addColorStop(0.58, '#0c1322');
    grad.addColorStop(1.0, '#05070b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 160; i++) {
      const sx = (i * 197) % 512;
      const sy = (i * 89) % 230;
      const a = 0.25 + ((i * 37) % 60) / 100;
      ctx.fillStyle = `rgba(226, 238, 255, ${a})`;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  } else {
    grad.addColorStop(0.0, '#070d1d');
    grad.addColorStop(0.38, '#101d38');
    grad.addColorStop(0.52, '#1c2b48');
    grad.addColorStop(0.62, '#131a29');
    grad.addColorStop(1.0, '#0b0e14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 180; i++) {
      const sx = (i * 211) % 512;
      const sy = (i * 73) % 235;
      const r = (i % 7 === 0) ? 1.8 : 1.1;
      const a = 0.35 + ((i * 53) % 60) / 100;
      ctx.fillStyle = `rgba(241, 245, 255, ${a})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Low-poly stylized car factory
function makeCarMesh(colorHex) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.18 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.85 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.75 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.72, 3.7), bodyMat);
  body.position.y = 0.58;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.62, 1.9), cabinMat);
  cabin.position.set(0, 1.18, -0.15);
  const hl = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.18, 0.08), headMat);
  hl.position.set(0, 0.62, 1.86);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.18, 0.08), tailMat);
  tl.position.set(0, 0.62, -1.86);
  g.add(body, cabin, hl, tl);
  for (const [wx, wz] of [[-0.86, 1.1], [0.86, 1.1], [-0.86, -1.1], [0.86, -1.1]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 8), wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.32, wz);
    g.add(w);
  }
  return g;
}

// Low-poly stylized scooter (摩托車) + rider factory
function makeScooterMesh(colorHex) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.8 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 1.55), bodyMat);
  deck.position.y = 0.48;
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.75, 0.32), bodyMat);
  front.position.set(0, 0.78, 0.62);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.62, 8), jacketMat);
  torso.position.set(0, 1.12, -0.12);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.20, 10, 8), helmetMat);
  helmet.position.set(0, 1.58, -0.06);
  g.add(deck, front, torso, helmet);
  for (const wz of [0.58, -0.58]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 8), darkMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(0, 0.22, wz);
    g.add(w);
  }
  return g;
}

// Low-poly stylized pedestrian / park visitor factory
function makePersonMesh(shirtHex, pantsHex = 0x334155) {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf5cfa8, roughness: 0.75 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.82 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.88 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.9 });

  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.68, 6), pantsMat);
  legL.position.set(-0.11, 0.34, 0);
  const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.68, 6), pantsMat);
  legR.position.set(0.11, 0.34, 0);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.58, 8), shirtMat);
  torso.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), skinMat);
  head.position.y = 1.42;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hair.position.y = 1.44;
  g.add(legL, legR, torso, head, hair);
  g.userData.legL = legL;
  g.userData.legR = legR;
  return g;
}

// Traffic Light Pole factory
function makeTrafficLightMesh() {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.3 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 8), poleMat);
  pole.position.y = 2.6;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 8), poleMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(1.5, 4.9, 0);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.52, 0.42), boxMat);
  housing.position.set(2.3, 4.85, 0);
  const rMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 });
  const yMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.08 });
  const gMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.08 });
  const rLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), rMat);
  rLamp.position.set(1.88, 4.85, 0.21);
  const yLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), yMat);
  yLamp.position.set(2.30, 4.85, 0.21);
  const gLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), gMat);
  gLamp.position.set(2.72, 4.85, 0.21);
  g.add(pole, arm, housing, rLamp, yLamp, gLamp);
  g.userData.mats = { rMat, yMat, gMat };
  return g;
}

export function createZhongliNeighborhood(scene, register) {
  const group = new THREE.Group();
  group.name = 'zhongli_neighborhood';
  scene.add(group);

  // Layer sub-groups for independent toggling from Display Layers Card!
  const worldGroup = new THREE.Group();
  const labelsGroup = new THREE.Group();
  const npcGroup = new THREE.Group();
  const fxGroup = new THREE.Group();
  group.add(worldGroup, labelsGroup, npcGroup, fxGroup);

  // ── Shared World Sky Dome ──────────────────────────────────────────────
  const skyTextures = [makeSkyDomeTexture(0), makeSkyDomeTexture(1), makeSkyDomeTexture(2)];
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTextures[0],
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 20), skyMat);
  skyDome.renderOrder = -100;
  scene.add(skyDome);

  let loadedData = null;
  let visible = true;
  let dynamicEffectsEnabled = true;
  let worldBounds = null;
  let terrainQuery = () => FLOOR_1F_Y - 0.16;

  // Animated entities
  const movingVehicles = []; // { mesh, path, segLens, totalLen, dist, speed }
  const movingPeople = [];   // { mesh, cx, cz, rx, rz, angle, speed, phase, isWalker, path, dist }
  const trafficLights = [];  // { mats, phaseOffset }
  let waterMaterial = null;

  let seed = 20261209;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  function buildFromData(data) {
    loadedData = data;
    const oldB = data.meta.bounds;
    const { rows, cols, relElevs } = data.terrain;

    const bounds = {
      xMin: oldB.zMin * WORLD_SCALE + OFFSET_X,
      xMax: oldB.zMax * WORLD_SCALE + OFFSET_X,
      zMin: -oldB.xMax * WORLD_SCALE + OFFSET_Z,
      zMax: -oldB.xMin * WORLD_SCALE + OFFSET_Z
    };
    worldBounds = bounds;

    // Collect clipped river polylines FIRST so we can carve real riverbed depth into terrain!
    const riverSegs = [];
    for (const w of data.waters || []) {
      const wPts = w.p.map(toWorldPt);
      const segs = clipPolylineToBounds(wPts, bounds, 24);
      for (const seg of segs) {
        if (seg.length >= 2) riverSegs.push(seg);
      }
    }

    const distToRiver = (x, z) => {
      let best = Infinity;
      for (const seg of riverSegs) {
        for (let i = 1; i < seg.length; i++) {
          const d = pointSegDist(x, z, seg[i - 1][0], seg[i - 1][1], seg[i][0], seg[i][1]);
          if (d < best) best = d;
        }
      }
      return best;
    };

    const getRawRelElev = (xNew, zNew) => {
      const [xOld, zOld] = toOldCoord(xNew, zNew);
      const uRow = Math.max(0, Math.min(1, (oldB.xMax - xOld) / (oldB.xMax - oldB.xMin)));
      const uCol = Math.max(0, Math.min(1, (oldB.zMax - zOld) / (oldB.zMax - oldB.zMin)));
      const rf = uRow * (rows - 1);
      const cf = uCol * (cols - 1);
      const r0 = Math.floor(rf);
      const c0 = Math.floor(cf);
      const r1 = Math.min(rows - 1, r0 + 1);
      const c1 = Math.min(cols - 1, c0 + 1);
      const fr = rf - r0;
      const fc = cf - c0;

      const v00 = relElevs[r0 * cols + c0] ?? 0;
      const v01 = relElevs[r0 * cols + c1] ?? 0;
      const v10 = relElevs[r1 * cols + c0] ?? 0;
      const v11 = relElevs[r1 * cols + c1] ?? 0;

      const v0 = v00 + (v01 - v00) * fc;
      const v1 = v10 + (v11 - v10) * fc;
      return v0 + (v1 - v0) * fr;
    };

    // Bank/street terrain height (WITHOUT riverbed carve, used for bridges & water surface reference)
    const getBankY = (x, z) => {
      const raw = getRawRelElev(x, z);
      const distHome = Math.hypot(x - 14, z - 8);
      const blend = smoothstep(26, 62, distHome);
      return FLOOR_1F_Y - 0.16 + raw * 1.15 * blend;
    };

    // Actual terrain mesh height WITH carved 老街溪 riverbed depth (-3.6m deep!)
    const getGroundY = (x, z) => {
      const bankY = getBankY(x, z);
      const dr = distToRiver(x, z);
      if (dr < 17.5) {
        // Smooth concrete embankment slope into deep riverbed
        const carve = (1 - smoothstep(7.5, 17.5, dr)) * 3.6;
        return bankY - carve;
      }
      return bankY;
    };
    terrainQuery = getGroundY;

    // ── 1. Real Undulating 3D Terrain Mesh (with Carved 老街溪 Channel) ──
    const widthX = bounds.xMax - bounds.xMin;
    const widthZ = bounds.zMax - bounds.zMin;
    const segX = 128;
    const segZ = 104;
    const terrainGeo = new THREE.PlaneGeometry(widthX, widthZ, segX, segZ);
    terrainGeo.rotateX(-Math.PI / 2);
    const centerX = (bounds.xMin + bounds.xMax) * 0.5;
    const centerZ = (bounds.zMin + bounds.zMax) * 0.5;
    terrainGeo.translate(centerX, 0, centerZ);

    const posAttr = terrainGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const cBed = new THREE.Color(0x3a5260);   // deep river bed slate
    const cLow = new THREE.Color(0xb7c9a8);
    const cMid = new THREE.Color(0xd5ccb9);
    const cHigh = new THREE.Color(0xe3d9c6);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const vy = getGroundY(vx, vz);
      posAttr.setY(i, vy);

      const dr = distToRiver(vx, vz);
      if (dr < 14) {
        const bt = smoothstep(7, 14, dr);
        tmpCol.copy(cBed).lerp(cLow, bt);
      } else {
        const rel = getRawRelElev(vx, vz);
        if (rel < 0) {
          tmpCol.copy(cLow).lerp(cMid, Math.max(0, Math.min(1, (rel + 9) / 9)));
        } else {
          tmpCol.copy(cMid).lerp(cHigh, Math.max(0, Math.min(1, rel / 11)));
        }
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    worldGroup.add(terrainMesh);

    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(widthX + 4, 22, widthZ + 4),
      new THREE.MeshStandardMaterial({ color: 0x3b352e, roughness: 0.96 })
    );
    skirt.position.set(centerX, FLOOR_1F_Y - 26, centerZ);
    worldGroup.add(skirt);

    // ── 2. Parks (光明公園 + Low-Poly Trees + Park Visitors NPCs) ────────
    const parkGeos = [];
    const treeTrunkGeos = [];
    const treeCrownGeos = [];
    const trunkProto = new THREE.CylinderGeometry(0.32, 0.45, 2.6, 6);
    trunkProto.translate(0, 1.3, 0);
    const crownProto = new THREE.DodecahedronGeometry(2.1, 0);
    crownProto.scale(1.0, 0.88, 1.0);
    crownProto.translate(0, 3.6, 0);

    const addTreeAt = (tx, tz, scale = 1.0) => {
      const ty = getGroundY(tx, tz) + 0.24;
      const tg = trunkProto.clone();
      tg.scale(scale, scale, scale);
      tg.translate(tx, ty, tz);
      treeTrunkGeos.push(prepForMerge(tg));

      const cg = crownProto.clone();
      cg.scale(scale, scale * (0.88 + rand() * 0.28), scale);
      cg.rotateY(rand() * Math.PI * 2);
      cg.translate(tx, ty, tz);
      treeCrownGeos.push(prepForMerge(cg));
    };

    const parkCenters = [];
    for (const park of data.parks || []) {
      if (!park.p || park.p.length < 3) continue;
      const pts = park.p.map(toWorldPt);
      const st = polyStats(pts);
      if (st.cx < bounds.xMin - 40 || st.cx > bounds.xMax + 40 || st.cz < bounds.zMin - 40 || st.cz > bounds.zMax + 40) continue;
      if (Math.abs(st.area) > 3500) parkCenters.push(st);

      const shape = new THREE.Shape();
      shape.moveTo(pts[0][0], -pts[0][1]);
      for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
      shape.closePath();

      const pGeo = new THREE.ShapeGeometry(shape, 1);
      pGeo.rotateX(-Math.PI / 2);
      const pPos = pGeo.attributes.position;
      for (let i = 0; i < pPos.count; i++) {
        const vx = pPos.getX(i);
        const vz = pPos.getZ(i);
        pPos.setY(i, getGroundY(vx, vz) + 0.28);
      }
      pGeo.computeVertexNormals();
      parkGeos.push(prepForMerge(pGeo));

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of pts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      const areaAbs = Math.abs(st.area);
      const treeTarget = Math.min(105, Math.max(4, Math.floor(areaAbs / 460)));
      let placed = 0;
      for (let attempt = 0; attempt < treeTarget * 4 && placed < treeTarget; attempt++) {
        const tx = minX + rand() * (maxX - minX);
        const tz = minZ + rand() * (maxZ - minZ);
        if (tx > -12 && tx < 38 && tz > -18 && tz < 36) continue;
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const xi = pts[i][0], zi = pts[i][1];
          const xj = pts[j][0], zj = pts[j][1];
          const intersect = ((zi > tz) !== (zj > tz)) && (tx < ((xj - xi) * (tz - zi)) / ((zj - zi) || 1e-6) + xi);
          if (intersect) inside = !inside;
        }
        if (inside) {
          addTreeAt(tx, tz, 0.85 + rand() * 0.65);
          placed++;
        }
      }
    }

    if (parkGeos.length > 0) {
      const parkMesh = new THREE.Mesh(
        mergeGeometries(parkGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x7cb369, roughness: 0.92 })
      );
      parkMesh.receiveShadow = true;
      worldGroup.add(parkMesh);
    }
    if (treeTrunkGeos.length > 0 && treeCrownGeos.length > 0) {
      worldGroup.add(
        new THREE.Mesh(mergeGeometries(treeTrunkGeos, false), new THREE.MeshStandardMaterial({ color: 0x7c5a43, roughness: 0.92 })),
        new THREE.Mesh(mergeGeometries(treeCrownGeos, false), new THREE.MeshStandardMaterial({ color: 0x5c9a55, roughness: 0.86 }))
      );
    }

    // ── 3. 老街溪 (Recessed Translucent Deep Water Channel!) ────────────
    const waterGeos = [];
    for (const seg of riverSegs) {
      // Water surface sits -1.25m below surrounding bank height inside the -3.6m carved channel -> 2.35m real water depth!
      const rGeo = buildCurbedRibbonGeo(seg, 18.5, -1.25, 0, getBankY, 8);
      if (rGeo) waterGeos.push(prepForMerge(rGeo));
    }
    if (waterGeos.length > 0) {
      waterMaterial = new THREE.MeshStandardMaterial({
        color: 0x3b9ec9,
        roughness: 0.16,
        metalness: 0.22,
        transparent: true,
        opacity: 0.82,
        emissive: 0x0b344d,
        emissiveIntensity: 0.24
      });
      const waterMesh = new THREE.Mesh(mergeGeometries(waterGeos, false), waterMaterial);
      worldGroup.add(waterMesh);
    }

    // ── 4. Roads + Lane Markings + Bridges with Guardrails over 老街溪 ──
    const majorRoadGeos = [];
    const minorRoadGeos = [];
    const laneMarkGeos = [];
    const bridgeRailGeos = [];
    const driveablePaths = [];
    const walkPaths = [];

    for (const r of data.roads || []) {
      const rPts = r.p.map(toWorldPt);
      const segs = clipPolylineToBounds(rPts, bounds, 10);
      const isMajor = r.w >= 8.5;
      const roadW = isMajor
        ? Math.min(10.2, Math.max(5.8, r.w * 0.68))
        : Math.min(4.8, Math.max(2.6, r.w * 0.64));

      // Roads use getBankY so whenever a road crosses the carved 老街溪 riverbed, it naturally forms an elevated BRIDGE!
      for (const seg of segs) {
        const g = buildCurbedRibbonGeo(seg, roadW, isMajor ? 0.64 : 0.50, 0.85, getBankY, 6);
        if (!g) continue;
        if (isMajor) {
          majorRoadGeos.push(prepForMerge(g));
          const lm = buildLaneDashGeo(seg, 0.28, 0.70, getBankY);
          if (lm) laneMarkGeos.push(prepForMerge(lm));
          if (seg.length >= 3) driveablePaths.push({ pts: seg, name: r.n || '' });
        } else {
          minorRoadGeos.push(prepForMerge(g));
          if (seg.length >= 3 && walkPaths.length < 18) walkPaths.push(seg);
        }

        // Detect bridge segments crossing 老街溪 (distToRiver < 16m) and add concrete guardrails (護欄)!
        for (let i = 1; i < seg.length; i++) {
          const [ax, az] = seg[i - 1];
          const [bx, bz] = seg[i];
          const mx = (ax + bx) * 0.5;
          const mz = (az + bz) * 0.5;
          if (distToRiver(mx, mz) < 15.5) {
            const dx = bx - ax, dz = bz - az;
            const len = Math.hypot(dx, dz);
            if (len < 1.5) continue;
            const ux = dx / len, uz = dz / len;
            const nx = -uz, nz = ux;
            const halfW = roadW * 0.5 + 0.35;
            const baseY = Math.max(getBankY(ax, az), getBankY(bx, bz)) + 0.66;
            const yaw = Math.atan2(dx, dz);
            for (const side of [-1, 1]) {
              const rx = mx + nx * halfW * side;
              const rz = mz + nz * halfW * side;
              // Top rail beam
              const rail = new THREE.BoxGeometry(0.32, 1.05, len + 0.4);
              rail.rotateY(yaw);
              rail.translate(rx, baseY + 0.52, rz);
              bridgeRailGeos.push(prepForMerge(rail));
            }
          }
        }
      }
    }

    if (majorRoadGeos.length > 0) {
      const majorMesh = new THREE.Mesh(
        mergeGeometries(majorRoadGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x5c6573, roughness: 0.88 })
      );
      majorMesh.receiveShadow = true;
      worldGroup.add(majorMesh);
    }
    if (minorRoadGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(minorRoadGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x868d96, roughness: 0.9 })
      ));
    }
    if (laneMarkGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(laneMarkGeos, false),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 })
      ));
    }
    if (bridgeRailGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(bridgeRailGeos, false),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 })
      ));
    }

    // ── 5. Real OSM Buildings (Restored Community + Real 民權經典 15F Style!) ──
    const minquanFacadeTex = createMinquanFacadeTexture();
    const minquanStoneMat = new THREE.MeshStandardMaterial({ color: 0x6b6660, roughness: 0.84 }); // 1F-2F granite stone podium
    const minquanFacadeMat = new THREE.MeshStandardMaterial({ map: minquanFacadeTex, roughness: 0.76 }); // 3F-15F 二丁掛
    const minquanCrownMat = new THREE.MeshStandardMaterial({ color: 0xcabaa5, roughness: 0.72 }); // 15F-16F windowless decorative parapet
    const minquanRoofMat = new THREE.MeshStandardMaterial({ color: 0x9c9286, roughness: 0.85 });

    const paletteHex = [0xe7dfd1, 0xdccbb4, 0xd9b39b, 0xc7ccd1, 0xcfd6c9];
    const buckets = paletteHex.map(() => []);
    const sogoGeos = [];
    const hotelGeos = [];
    const civicGeos = [];

    const mqBaseGeos = [];
    const mqMidGeos = [];
    const mqCrownGeos = [];
    const mqRoofGeos = [];

    // Helper: add a full 15F 民權經典 tower (1F-2F stone, 3F-15F 二丁掛, 15F-16F windowless decorative crown, rooftop water tower)
    const addMinquanTower = (shape, st, baseGround, capHeight = null) => {
      const embed = 4.0;
      const baseH = 6.4; // 1F-2F stone podium
      const g1 = new THREE.ExtrudeGeometry(shape, { depth: baseH + embed, bevelEnabled: false, curveSegments: 1 });
      g1.rotateX(-Math.PI / 2);
      g1.translate(0, baseGround - embed, 0);
      mqBaseGeos.push(prepForMerge(g1));

      if (capHeight !== null && capHeight <= baseH) return;

      const midTop = capHeight !== null ? capHeight : 45.5; // up to 15F
      const midH = Math.max(2.0, midTop - baseH);
      const g2 = new THREE.ExtrudeGeometry(shape, { depth: midH, bevelEnabled: false, curveSegments: 1 });
      g2.rotateX(-Math.PI / 2);
      g2.translate(0, baseGround + baseH, 0);
      mqMidGeos.push(prepForMerge(g2, true));

      if (capHeight === null) {
        // 15F-16F decorative windowless parapet / cornice band (~3.2m tall, zero windows!)
        const crownH = 3.2;
        const g3 = new THREE.ExtrudeGeometry(shape, { depth: crownH, bevelEnabled: false, curveSegments: 1 });
        g3.rotateX(-Math.PI / 2);
        g3.translate(0, baseGround + 45.5, 0);
        mqCrownGeos.push(prepForMerge(g3));

        // Rooftop mechanical room + cylindrical water tower
        const mech = new THREE.BoxGeometry(5.2, 3.2, 5.2);
        mech.translate(st.cx, baseGround + 48.7 + 1.6, st.cz);
        mqRoofGeos.push(prepForMerge(mech));
        const tank = new THREE.CylinderGeometry(1.3, 1.3, 2.4, 10);
        tank.translate(st.cx + 2.2, baseGround + 48.7 + 4.0, st.cz - 1.2);
        mqRoofGeos.push(prepForMerge(tank));
      }
    };

    for (let bi = 0; bi < (data.buildings || []).length; bi++) {
      const b = data.buildings[bi];
      if (!b.p || b.p.length < 3) continue;
      const rawPts = b.p.map(toWorldPt);
      const st = polyStats(rawPts);
      if (st.cx < bounds.xMin - 30 || st.cx > bounds.xMax + 30 || st.cz < bounds.zMin - 30 || st.cz > bounds.zMax + 30) continue;

      // Identify 民權經典 community towers (around our block x: -35..75, z: -48..45)
      const isOurTower = (bi === 67) || (st.cx > -6 && st.cx < 16 && st.cz > -4 && st.cz < 28);
      const isMinquanCommunity = !isOurTower && (
        bi === 64 || bi === 66 || bi === 68 || bi === 59 || bi === 60 ||
        (st.cx > -34 && st.cx < 72 && st.cz > -48 && st.cz < 42)
      );

      if (isOurTower) {
        // OUR TOWER (#67):
        // 1) South half (our home footprint, z: -3.5..11.2): build 1F-9F underneath our 10F room (open top at 10F so God View sees inside!)
        const baseGround = FLOOR_1F_Y - 0.16;
        const southShape = new THREE.Shape();
        southShape.moveTo(-2.6, 3.2);
        southShape.lineTo(12.6, 3.2);
        southShape.lineTo(12.6, -10.8);
        southShape.lineTo(-2.6, -10.8);
        southShape.closePath();
        // Cap right below 10F floor (y = -0.35 -> height = 11.15m above FLOOR_1F_Y)
        addMinquanTower(southShape, { cx: 5, cz: 4 }, baseGround, 11.15);

        // 2) North half (neighbor's unit across elevator lobby, z: 14.5..27.5): full 15F + 15F-16F windowless crown + water tower!
        const northShape = new THREE.Shape();
        northShape.moveTo(-2.6, -14.6);
        northShape.lineTo(12.6, -14.6);
        northShape.lineTo(12.6, -27.2);
        northShape.lineTo(-2.6, -27.2);
        northShape.closePath();
        addMinquanTower(northShape, { cx: 5, cz: 21 }, baseGround, null);
        continue;
      }

      if (isMinquanCommunity) {
        // Skip only if a small polygon overlaps directly inside our modeled courtyard fountain plaza
        if (st.cx > 13.5 && st.cx < 24.0 && st.cz > -8.5 && st.cz < 23.5) continue;
        // For Building #64 (large U-wing wrapping west of courtyard), keep it cleanly outside our courtyard plaza!
        const shape = new THREE.Shape();
        shape.moveTo(rawPts[0][0], -rawPts[0][1]);
        for (let i = 1; i < rawPts.length; i++) shape.lineTo(rawPts[i][0], -rawPts[i][1]);
        shape.closePath();
        addMinquanTower(shape, st, getBankY(st.cx, st.cz), null);
        continue;
      }

      // Normal neighborhood buildings with 騎樓 / sidewalk setback spacing
      const insetFactor = (b.k === 'sogo' || b.k === 'hotel') ? 0.97 : 0.91;
      const pts = rawPts.map(([px, pz]) => [
        st.cx + (px - st.cx) * insetFactor,
        st.cz + (pz - st.cz) * insetFactor
      ]);

      const shape = new THREE.Shape();
      shape.moveTo(pts[0][0], -pts[0][1]);
      for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
      shape.closePath();

      const baseGround = getBankY(st.cx, st.cz);
      const embedDepth = 6.0;
      const totalH = (b.h || 11.5) + embedDepth;

      let geo;
      try {
        geo = new THREE.ExtrudeGeometry(shape, { depth: totalH, bevelEnabled: false, curveSegments: 1 });
      } catch {
        continue;
      }
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, baseGround - embedDepth, 0);
      const clean = prepForMerge(geo);

      if (b.k === 'sogo') sogoGeos.push(clean);
      else if (b.k === 'hotel') hotelGeos.push(clean);
      else if (b.n && /運動中心|老街溪站|區公所/.test(b.n)) civicGeos.push(clean);
      else {
        const idx = Math.abs(Math.floor(st.cx * 13 + st.cz * 7)) % buckets.length;
        buckets[idx].push(clean);
      }
    }

    // Add unified 民權經典 15F community layers!
    if (mqBaseGeos.length > 0) worldGroup.add(new THREE.Mesh(mergeGeometries(mqBaseGeos, false), minquanStoneMat));
    if (mqMidGeos.length > 0) worldGroup.add(new THREE.Mesh(mergeGeometries(mqMidGeos, false), minquanFacadeMat));
    if (mqCrownGeos.length > 0) worldGroup.add(new THREE.Mesh(mergeGeometries(mqCrownGeos, false), minquanCrownMat));
    if (mqRoofGeos.length > 0) worldGroup.add(new THREE.Mesh(mergeGeometries(mqRoofGeos, false), minquanRoofMat));

    buckets.forEach((arr, idx) => {
      if (arr.length === 0) return;
      const mesh = new THREE.Mesh(
        mergeGeometries(arr, false),
        new THREE.MeshStandardMaterial({ color: paletteHex[idx], roughness: 0.86, metalness: 0.04 })
      );
      mesh.receiveShadow = true;
      worldGroup.add(mesh);
    });

    if (sogoGeos.length > 0) {
      const sogoMesh = new THREE.Mesh(
        mergeGeometries(sogoGeos, false),
        new THREE.MeshStandardMaterial({ color: 0xf4e4c9, roughness: 0.62, metalness: 0.12, emissive: 0x3b2410, emissiveIntensity: 0.18 })
      );
      worldGroup.add(sogoMesh);
      register?.(sogoMesh, 'landmark_sogo', '遠東 SOGO 中壢店', '位於元化路與新生路口的遠東 SOGO 中壢店，從民權經典往東跨越老街溪就能看到！');
    }
    if (hotelGeos.length > 0) {
      const hotelMesh = new THREE.Mesh(
        mergeGeometries(hotelGeos, false),
        new THREE.MeshStandardMaterial({ color: 0xe8d5bf, roughness: 0.72, metalness: 0.08, emissive: 0x2c1b0e, emissiveIntensity: 0.14 })
      );
      worldGroup.add(hotelMesh);
      register?.(hotelMesh, 'landmark_kuva', '古華花園飯店', '緊鄰光明公園北側的古華花園飯店，就在民權路住家往北不遠處。');
    }
    if (civicGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(mergeGeometries(civicGeos, false), new THREE.MeshStandardMaterial({ color: 0xc8dde6, roughness: 0.68, metalness: 0.14 })));
    }

    // ── 6. Traffic Lights at Key Intersections ──────────────────────────
    const intersections = [
      [82, -138, 0],     // 民權路 × 元化路二段
      [88, 15, Math.PI / 2], // 民權路 × 光輝二街/光明公園口
      [142, 230, 0],     // 民權路 × 環北路
      [-235, -125, Math.PI / 2], // 元化路二段 × 河濱/中豐路
      [-515, -95, 0]     // 元化路二段 × 新生路 (SOGO 口)
    ];
    intersections.forEach(([ix, iz, ry], idx) => {
      const tl = makeTrafficLightMesh();
      tl.position.set(ix, getBankY(ix, iz) + 0.5, iz);
      tl.rotation.y = ry;
      fxGroup.add(tl);
      trafficLights.push({ mats: tl.userData.mats, phaseOffset: idx * 3.1 });
    });

    // ── 7. Animated Cars, Scooters & Pedestrians + 光明公園 Visitors ────
    // Sort driveable paths by length and pick longest avenues
    const validPaths = driveablePaths
      .map((item) => {
        const segLens = [];
        let totalLen = 0;
        for (let i = 1; i < item.pts.length; i++) {
          const l = Math.hypot(item.pts[i][0] - item.pts[i - 1][0], item.pts[i][1] - item.pts[i - 1][1]);
          segLens.push(l);
          totalLen += l;
        }
        return { pts: item.pts, segLens, totalLen };
      })
      .filter((p) => p.totalLen > 85)
      .sort((a, b) => b.totalLen - a.totalLen)
      .slice(0, 14);

    const carColors = [0xe11d48, 0xf8fafc, 0x2563eb, 0xf59e0b, 0x10b981, 0x64748b, 0x0ea5e9, 0xd97706];
    for (let i = 0; i < 10 && validPaths.length > 0; i++) {
      const path = validPaths[i % validPaths.length];
      const car = makeCarMesh(carColors[i % carColors.length]);
      npcGroup.add(car);
      movingVehicles.push({
        mesh: car,
        path,
        dist: rand() * path.totalLen,
        speed: 7.5 + rand() * 5.0,
        dir: i % 2 === 0 ? 1 : -1,
        laneOffset: i % 2 === 0 ? 1.8 : -1.8
      });
    }
    const scooterColors = [0xef4444, 0xfacc15, 0x38bdf8, 0xf8fafc, 0xa855f7, 0x22c55e];
    for (let i = 0; i < 8 && validPaths.length > 0; i++) {
      const path = validPaths[(i + 2) % validPaths.length];
      const sc = makeScooterMesh(scooterColors[i % scooterColors.length]);
      npcGroup.add(sc);
      movingVehicles.push({
        mesh: sc,
        path,
        dist: rand() * path.totalLen,
        speed: 9.0 + rand() * 4.5,
        dir: i % 2 === 0 ? 1 : -1,
        laneOffset: i % 2 === 0 ? 3.0 : -3.0
      });
    }

    // Sidewalk pedestrians & 光明公園 visitors playing/walking!
    const shirtPalette = [0xf43f5e, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0xf8fafc, 0x14b8a6];
    // 12 visitors inside 光明公園 (centered around x ≈ 160, z ≈ 10)
    for (let i = 0; i < 12; i++) {
      const person = makePersonMesh(shirtPalette[i % shirtPalette.length]);
      npcGroup.add(person);
      const cx = 115 + rand() * 115;
      const cz = -55 + rand() * 125;
      movingPeople.push({
        mesh: person,
        cx,
        cz,
        rx: 5 + rand() * 14,
        rz: 5 + rand() * 14,
        angle: rand() * Math.PI * 2,
        speed: 0.25 + rand() * 0.35,
        phase: rand() * 10
      });
    }
    // 10 strolling pedestrians near 民權路 & 老街溪河濱步道
    const strollSpots = [
      [82, -20], [84, 35], [78, -80], [-88, 15], [-92, -45],
      [-85, 65], [45, 42], [-20, -42], [110, 80], [-145, -140]
    ];
    strollSpots.forEach(([sx, sz], i) => {
      const person = makePersonMesh(shirtPalette[(i + 3) % shirtPalette.length], 0x475569);
      npcGroup.add(person);
      movingPeople.push({
        mesh: person,
        cx: sx,
        cz: sz,
        rx: 2 + rand() * 4,
        rz: 12 + rand() * 16,
        angle: rand() * Math.PI * 2,
        speed: 0.22 + rand() * 0.22,
        phase: rand() * 10
      });
    });

    // ── 8. Floating Landmark Labels (Toggleable in Display Layers Card!) ─
    const pins = [
      { label: '民權經典（住家）', x: 10, z: 10, h: 58, bg: '#1e293b', ac: '#f5c542' },
      { label: '光明公園', x: 175, z: 5, h: 18, bg: '#14532d', ac: '#86efac' },
      { label: '老街溪', x: -118, z: 10, h: 16, bg: '#0c4a6e', ac: '#7dd3fc' },
      { label: '古華花園飯店', x: 92, z: 202, h: 52, bg: '#451a03', ac: '#fbbf24' },
      { label: 'A22 老街溪站', x: -130, z: -268, h: 26, bg: '#3b0764', ac: '#d8b4fe' },
      { label: '遠東 SOGO 中壢店', x: -646, z: -92, h: 60, bg: '#7f1d1d', ac: '#fca5a5' },
      { label: '中壢國民運動中心', x: 295, z: 82, h: 24, bg: '#134e4a', ac: '#5eead4' }
    ];
    for (const pin of pins) {
      const spr = createLandmarkSprite(pin.label, pin.bg, pin.ac);
      spr.position.set(pin.x, getBankY(pin.x, pin.z) + pin.h, pin.z);
      labelsGroup.add(spr);
    }
  }

  function samplePath(path, dist) {
    let d = ((dist % path.totalLen) + path.totalLen) % path.totalLen;
    for (let i = 0; i < path.segLens.length; i++) {
      const sl = path.segLens[i];
      if (d <= sl || i === path.segLens.length - 1) {
        const t = sl > 1e-4 ? d / sl : 0;
        const a = path.pts[i];
        const b = path.pts[i + 1];
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len = Math.hypot(dx, dz) || 1;
        return { x, z, ux: dx / len, uz: dz / len };
      }
      d -= sl;
    }
    return { x: path.pts[0][0], z: path.pts[0][1], ux: 1, uz: 0 };
  }

  fetch('./assets/zhongli_neighborhood.json?v=64')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      buildFromData(data);
    })
    .catch((err) => {
      console.warn('[ZhongliNeighborhood] Failed to load map data:', err);
    });

  return {
    group,
    setVisible(v) {
      visible = Boolean(v);
      worldGroup.visible = visible;
    },
    isVisible() {
      return visible;
    },
    setLabelsVisible(v) {
      labelsGroup.visible = Boolean(v);
    },
    setNpcVisible(v) {
      npcGroup.visible = Boolean(v);
    },
    setDynamicEffects(v) {
      dynamicEffectsEnabled = Boolean(v);
      fxGroup.visible = dynamicEffectsEnabled;
    },
    setLightMode(mode) {
      const idx = ((Number(mode) || 0) % 3 + 3) % 3;
      skyMat.map = skyTextures[idx];
      skyMat.needsUpdate = true;
    },
    isInsideBounds(x, z) {
      if (!worldBounds || !visible) return false;
      return x >= worldBounds.xMin && x <= worldBounds.xMax && z >= worldBounds.zMin && z <= worldBounds.zMax;
    },
    getGroundY(x, z) {
      return terrainQuery(x, z);
    },
    update(dt, elapsed) {
      if (!loadedData || !dynamicEffectsEnabled) return;
      // 1. Vehicles along real OSM avenues
      if (npcGroup.visible) {
        for (const v of movingVehicles) {
          v.dist += v.speed * v.dir * dt;
          const s = samplePath(v.path, v.dist);
          const nx = -s.uz * v.laneOffset;
          const nz = s.ux * v.laneOffset;
          const vx = s.x + nx;
          const vz = s.z + nz;
          const vy = Math.max(terrainQuery(vx, vz), FLOOR_1F_Y - 0.16) + 0.65;
          v.mesh.position.set(vx, vy, vz);
          v.mesh.rotation.y = Math.atan2(s.ux * v.dir, s.uz * v.dir);
        }
        // 2. Pedestrians & 光明公園 visitors
        for (const p of movingPeople) {
          p.angle += p.speed * dt;
          const px = p.cx + Math.cos(p.angle) * p.rx;
          const pz = p.cz + Math.sin(p.angle) * p.rz;
          const vx = -Math.sin(p.angle) * p.rx;
          const vz = Math.cos(p.angle) * p.rz;
          const py = terrainQuery(px, pz) + 0.30;
          p.mesh.position.set(px, py, pz);
          p.mesh.rotation.y = Math.atan2(vx, vz);
          const sw = Math.sin(elapsed * 6.5 + p.phase) * 0.42;
          if (p.mesh.userData.legL) {
            p.mesh.userData.legL.rotation.x = sw;
            p.mesh.userData.legR.rotation.x = -sw;
          }
        }
      }
      // 3. Cycling Traffic Lights (Red 6s -> Green 6s -> Yellow 1.5s)
      for (const tl of trafficLights) {
        const c = (elapsed + tl.phaseOffset) % 13.5;
        tl.mats.rMat.emissiveIntensity = c < 6.0 ? 1.8 : 0.06;
        tl.mats.gMat.emissiveIntensity = (c >= 6.0 && c < 12.0) ? 1.8 : 0.06;
        tl.mats.yMat.emissiveIntensity = c >= 12.0 ? 1.8 : 0.06;
      }
      // 4. Subtle water shimmer
      if (waterMaterial) {
        waterMaterial.emissiveIntensity = 0.20 + Math.sin(elapsed * 1.8) * 0.06;
      }
    }
  };
}
