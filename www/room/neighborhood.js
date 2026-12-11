import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FLOOR_1F_Y = -27.8;

// Exact Real-World Alignment, Rotation & Scale (mathematically calibrated to OSM Building #67!):
// - Building #67 real OSM footprint is tilted by -14.59° relative to true North.
// - Rotating the entire outdoor world by +14.59° (THETA) + scaling by 1.21x aligns:
//   * Building #67 -> EXACTLY x: [-2.12, +11.12] (width 13.24m), z: [-2.35, +27.98] (length 30.33m)
//     -> South half (z: -2.35..10.68) = Our 10F Apartment (x: -2.08..+11.08, z: -2.32..+10.68)!
//     -> Middle (z: 10.68..14.42)     = Elevator Lobby!
//     -> North half (z: 14.42..27.98) = Neighbor's Unit!
//   * Building #68 (back east neighbor) -> EXACTLY x: [-24.76, -11.56], right outside our -X bedroom window!
//   * Building #64 (U-shaped courtyard wing) -> EXACTLY wraps around our +X courtyard!
//   * Building #66 (south wing) -> closes the south side of the community block!
const THETA = Math.atan2(6.3, 24.2); // +14.59°
const COS_T = Math.cos(THETA);
const SIN_T = Math.sin(THETA);
const WORLD_SCALE = 1.21;
const OFFSET_X = 34.80;
const OFFSET_Z = 22.01;

function toWorldPt(pt) {
  const x0 = pt[1];
  const z0 = -pt[0];
  const xr = (x0 * COS_T - z0 * SIN_T) * WORLD_SCALE;
  const zr = (x0 * SIN_T + z0 * COS_T) * WORLD_SCALE;
  return [xr + OFFSET_X, zr + OFFSET_Z];
}

function toOldCoord(xNew, zNew) {
  const xr = (xNew - OFFSET_X) / WORLD_SCALE;
  const zr = (zNew - OFFSET_Z) / WORLD_SCALE;
  const x0 = xr * COS_T + zr * SIN_T;
  const z0 = -xr * SIN_T + zr * COS_T;
  return [-z0, x0];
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

function pointInPoly(px, pz, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1];
    const xj = pts[j][0], zj = pts[j][1];
    const intersect = ((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / ((zj - zi) || 1e-6) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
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

// Compute consistent road crown height at (px, pz) across its full width so road & lane markings NEVER z-fight!
function sampleRoadTopY(px, pz, nx, nz, halfW, getBankY) {
  const cy = getBankY(px, pz);
  const ly = getBankY(px + nx * halfW, pz + nz * halfW);
  const ry = getBankY(px - nx * halfW, pz - nz * halfW);
  return Math.max(cy, ly, ry);
}

// Finely subdivided 3D curbed ribbon along a 2D polyline
function buildCurbedRibbonGeo(pts, width, yOffset, skirtDepth, getBankY, stepLen = 6) {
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
    const maxY = sampleRoadTopY(px, pz, nx, nz, halfW, getBankY);
    const minY = Math.min(getBankY(px, pz), getBankY(lx, lz), getBankY(rx, rz));
    const topY = maxY + yOffset;
    const botY = minY - skirtDepth;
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

// Dashed or solid road lane markings at any lateral offset using IDENTICAL road crown sampling -> ZERO z-fighting!
function buildLaneDashGeo(pts, roadW, dashW, roadYOffset, getBankY, lateralOffset = 0, solid = false) {
  const positions = [];
  const dashLen = solid ? 1000 : 4.2;
  const gapLen = solid ? 0 : 4.8;
  const halfRoadW = roadW * 0.5;
  const lift = roadYOffset + 0.16;
  let accum = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const segLen = Math.hypot(bx - ax, bz - az);
    if (segLen < 0.8) continue;
    const ux = (bx - ax) / segLen;
    const uz = (bz - az) / segLen;
    const nxUnit = -uz;
    const nzUnit = ux;
    const ox = nxUnit * lateralOffset;
    const oz = nzUnit * lateralOffset;
    const nx = nxUnit * (dashW * 0.5);
    const nz = nzUnit * (dashW * 0.5);

    if (solid) {
      const steps = Math.max(1, Math.ceil(segLen / 6));
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps, t1 = (s + 1) / steps;
        const cx0 = ax + (bx - ax) * t0, cz0 = az + (bz - az) * t0;
        const cx1 = ax + (bx - ax) * t1, cz1 = az + (bz - az) * t1;
        const y0 = sampleRoadTopY(cx0, cz0, nxUnit, nzUnit, halfRoadW, getBankY) + lift;
        const y1 = sampleRoadTopY(cx1, cz1, nxUnit, nzUnit, halfRoadW, getBankY) + lift;
        const x0 = cx0 + ox, z0 = cz0 + oz;
        const x1 = cx1 + ox, z1 = cz1 + oz;
        positions.push(
          x0 + nx, y0, z0 + nz, x1 + nx, y1, z1 + nz, x0 - nx, y0, z0 - nz,
          x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz, x1 - nx, y1, z1 - nz
        );
      }
      continue;
    }

    const period = dashLen + gapLen;
    let phase = accum % period;
    let d = phase < dashLen ? 0 : (period - phase);
    while (d < segLen) {
      const remDash = phase < dashLen ? (dashLen - phase) : dashLen;
      const take = Math.min(remDash, segLen - d);
      if (take > 0.5) {
        const cx0 = ax + ux * d, cz0 = az + uz * d;
        const cx1 = ax + ux * (d + take), cz1 = az + uz * (d + take);
        const y0 = sampleRoadTopY(cx0, cz0, nxUnit, nzUnit, halfRoadW, getBankY) + lift;
        const y1 = sampleRoadTopY(cx1, cz1, nxUnit, nzUnit, halfRoadW, getBankY) + lift;
        const x0 = cx0 + ox, z0 = cz0 + oz;
        const x1 = cx1 + ox, z1 = cz1 + oz;
        positions.push(
          x0 + nx, y0, z0 + nz, x1 + nx, y1, z1 + nz, x0 - nx, y0, z0 - nz,
          x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz, x1 - nx, y1, z1 - nz
        );
      }
      d += take + gapLen;
      phase = 0;
    }
    accum += segLen;
  }
  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

// Raised sidewalk ribbon offset to the left (+1) or right (-1) edge of a road
function buildSidewalkGeo(pts, roadW, swW, roadYOffset, getBankY, side = 1) {
  if (pts.length < 2) return null;
  const offset = (roadW * 0.5 + swW * 0.5) * side;
  const shifted = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const nx = -dz, nz = dx;
    shifted.push([pts[i][0] + nx * offset, pts[i][1] + nz * offset]);
  }
  return buildCurbedRibbonGeo(shifted, swW, roadYOffset + 0.16, 0.95, getBankY, 7);
}

// Procedural 民權經典 二丁掛 facade texture (warm champagne-beige / taupe tile + dark-framed windows & balcony bands)
function createMinquanFacadeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d4c3ad';
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = 'rgba(90, 72, 54, 0.08)';
  for (let y = 0; y < 512; y += 8) ctx.fillRect(0, y, 256, 1.5);
  ctx.fillStyle = '#b9a38b';
  ctx.fillRect(0, 0, 18, 512);
  ctx.fillRect(120, 0, 16, 512);
  ctx.fillRect(238, 0, 18, 512);

  const floorH = 64;
  for (let f = 0; f < 8; f++) {
    const fy = f * floorH;
    ctx.fillStyle = '#e5d8c6';
    ctx.fillRect(0, fy, 256, 7);
    ctx.fillStyle = '#8b7968';
    ctx.fillRect(0, fy + 7, 256, 3);
    for (const wx of [26, 74, 144, 192]) {
      ctx.fillStyle = '#332d29';
      ctx.fillRect(wx, fy + 15, 38, 34);
      const lit = ((f * 13 + wx) % 5) === 0;
      ctx.fillStyle = lit ? '#f6e1ad' : '#586d7d';
      ctx.fillRect(wx + 3, fy + 18, 32, 26);
      ctx.fillStyle = '#332d29';
      ctx.fillRect(wx + 18, fy + 18, 2, 26);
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
    // Clear deep-blue starry night (never pitch black!)
    grad.addColorStop(0.0, '#16284c');
    grad.addColorStop(0.42, '#223d6e');
    grad.addColorStop(0.58, '#2f528a');
    grad.addColorStop(1.0, '#1e3257');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 160; i++) {
      const sx = (i * 197) % 512;
      const sy = (i * 89) % 230;
      const a = 0.35 + ((i * 37) % 60) / 100;
      ctx.fillStyle = `rgba(226, 238, 255, ${a})`;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  } else {
    // Default shared sky (mode 0): clear soft sky-blue afternoon/daylight gradient with soft clouds (NEVER dark/black!)
    grad.addColorStop(0.0, '#3a7bc4');
    grad.addColorStop(0.32, '#74b0e6');
    grad.addColorStop(0.50, '#bddaf5');
    grad.addColorStop(0.64, '#d6e7f7');
    grad.addColorStop(1.0, '#b5cae0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
    const clouds = [
      [85, 145, 76, 16], [210, 128, 92, 18], [355, 155, 82, 15],
      [455, 138, 66, 14], [140, 198, 96, 16], [315, 206, 108, 18]
    ];
    for (const [cx, cy, rx, ry] of clouds) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

export function createZhongliNeighborhood(scene, register, walkableFloors) {
  const group = new THREE.Group();
  group.name = 'zhongli_neighborhood';
  scene.add(group);

  const worldGroup = new THREE.Group();
  const labelsGroup = new THREE.Group();
  const npcGroup = new THREE.Group();
  const fxGroup = new THREE.Group();
  group.add(worldGroup, labelsGroup, npcGroup, fxGroup);

  const skyTextures = [makeSkyDomeTexture(0), makeSkyDomeTexture(1), makeSkyDomeTexture(2)];
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTextures[0],
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false
  });
function createLobbyTileTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7dfd3';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(130, 118, 102, 0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  return tex;
}

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(4500, 32, 20), skyMat);
  skyDome.renderOrder = -1000;
  skyDome.frustumCulled = false;
  skyDome.userData.isSkyDome = true;
  scene.add(skyDome);

  let loadedData = null;
  let visible = true;
  let dynamicEffectsEnabled = true;
  let worldBounds = null;
  let terrainQuery = () => FLOOR_1F_Y - 0.16;
  let mainLobbyGatePivotL = null;
  let mainLobbyGatePivotR = null;
  let mainLobbyGateOpen = false;
  let mainLobbyGateAngle = 0;
  window._mainLobbyGateOpen = false;
  let lobbyAuntie = null;
  let auntieTargetX = 33.6, auntieTargetZ = -14.2;
  let auntieChatting = false;
  let auntieChatTimer = 0;
  let auntieLineIdx = 0;
  const AUNTIE_LINES_BY_CTX = {
    general: [
      '哎呀！吃飽沒？剛看你那隻阿鵝胖嘟嘟的超可愛捏！',
      '這幾天中壢風有點大，出門記得多穿一件外套喔，不要著涼了！',
      '我們社區這個新大廳裝潢完真的很氣派對不對？坐這邊吹冷氣聊天最舒服了～',
      '對了，剛剛管家說樓下信箱有你的包裹，記得去拿喔！',
      '樓上張太太說老街溪旁邊最近多了好多可愛的小狗小貓，散步都會遇到呢！'
    ],
    from_upstairs: [
      '喔～你剛從樓上下來喔！在家裡待整天也要下來走動走動啦！',
      '哎呀！剛搭電梯下來啊？十樓視野是不是很好？要出門買東西還是騎車兜風？',
      '聽管家說你剛剛在樓上彈吉他又打電動，年輕人真是精力充沛捏！'
    ],
    from_outside: [
      '哎呀回來啦！外面太陽大不大？快坐沙發吹個冷氣休息一下！',
      '剛剛看你從大門外面走進來，是不是去光輝二街騎車兜風啦？',
      '剛從外面回來喔？中壢馬路車子多，出門騎車走路都要小心捏！'
    ],
    from_sogo: [
      '哎呦！你剛剛是不是去遠東 SOGO 逛街啦？小小世界鐘整點表演超好看對不對！',
      '從 SOGO 那邊回來喔？週年慶人擠人，腿一定很痠吧，快坐下來歇歇腳！',
      '去完 SOGO 有沒有順便買個甜點回來？阿姨最愛他們地下街的麵包了～'
    ],
    from_park: [
      '剛去光明公園散步回來喔？那邊的 YouBike 2.0 借還車是不是很方便？',
      '老街溪河岸走起來超舒服對不對！剛剛在公園有沒有看到可愛的柴犬跟橘貓？'
    ],
    sitting: [
      '哎呀，坐沙發上休息喔？來來來，阿姨陪你聊兩句，這沙發坐起來軟硬剛剛好對吧！',
      '你坐著吹冷氣最內行了！等一下要不要去騎停在巷口那台消光紫的 JET SL 兜風？'
    ]
  };
  const AUNTIE_RPG_SCENARIOS = [
    {
      prompt: '哎呀年輕人，看你氣色不錯捏！等一下有什麼打算啊？',
      choices: [
        { label: '去騎巷口的紫色 JET SL 兜風', reply: '喔～那台消光紫的 JET SL 真的很帥耶！記得先調好適合的速度檔位，路口看紅綠燈安全第一喔！', mood: 'excited' },
        { label: '去光明公園借 YouBike 2.0 運動', reply: '讚啦！記得上車前先按車機按鈕刷手機感應，騎完推進停車柱聽到嗶一聲就還車成功了！', mood: 'warm' },
        { label: '想回十樓房間陪阿鵝休息', reply: '也是啦，阿鵝一個人在家會想你！搭電梯上去記得看樓層箭頭喔，晚上再下來散步！', mood: 'warm' }
      ]
    },
    {
      prompt: '對了，阿姨剛從遠東 SOGO 回來，聽說那邊的小小世界鐘整點超熱鬧，你有去看了嗎？',
      choices: [
        { label: '剛去過，十二個城堡塔跟人偶超精緻', reply: '對吧對吧！從小看到大都不會膩，每次去元化路一定要抬頭看它報時！', mood: 'excited' },
        { label: '還沒，等一下騎車過去看看', reply: '快去快去！就在元化路騎樓大門正上方，點一下時鐘還會馬上開始表演喔！', mood: 'warm' },
        { label: '我今天只想在社區大廳放空', reply: '哈哈也好啦！這個仿古大廳冷氣涼又舒服，想聊天隨時叫阿姨！', mood: 'curious' }
      ]
    },
    {
      prompt: '你有沒有發現最近光輝二街跟公園附近，多了好多可愛的狗狗貓貓在散步？',
      choices: [
        { label: '有！柴犬跟橘貓超可愛', reply: '我就說嘛！牠們都很親人，你靠過去點牠們還會汪汪叫或喵喵叫撒嬌捏！', mood: 'excited' },
        { label: '待會出去找牠們玩', reply: '好喔！就在社區外面巷子跟光明公園草地附近，小心不要嚇到小貓咪喔！', mood: 'warm' }
      ]
    }
  ];
  let auntieRpgIdx = 0;

  const movingVehicles = [];
  const movingPeople = [];
  const movingPets = [];
  const trafficLights = [];
  const rideables = new Map();
  const youbikeDocks = [];
  const bldgBoxes = [];
  let sogoClockRefs = null;
  let sogoClockShowTimer = 0;
  let waterMaterial = null;
  let waterFlowTex = null;
  let getBankYRef = () => FLOOR_1F_Y - 0.16;

  let seed = 20261209;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  function buildFromData(data) {
    loadedData = data;
    const oldB = data.meta.bounds;
    const { rows, cols, relElevs } = data.terrain;

    // Compute exact rotated world bounding box from the 4 corners of oldB
    const corners = [
      toWorldPt([oldB.xMin, oldB.zMin]),
      toWorldPt([oldB.xMin, oldB.zMax]),
      toWorldPt([oldB.xMax, oldB.zMin]),
      toWorldPt([oldB.xMax, oldB.zMax])
    ];
    const bounds = {
      xMin: Math.min(...corners.map((c) => c[0])),
      xMax: Math.max(...corners.map((c) => c[0])),
      zMin: Math.min(...corners.map((c) => c[1])),
      zMax: Math.max(...corners.map((c) => c[1]))
    };
    worldBounds = bounds;

    // Pre-transform park polygons so we can paint lush park turf DIRECTLY onto terrainMesh vertices (ZERO z-fighting!)
    const parkPolys = [];
    for (const park of data.parks || []) {
      if (!park.p || park.p.length < 3) continue;
      const pts = park.p.map(toWorldPt);
      const st = polyStats(pts);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of pts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      parkPolys.push({ pts, st, minX, maxX, minZ, maxZ });
    }

    const isInsideAnyPark = (vx, vz) => {
      for (const p of parkPolys) {
        if (vx < p.minX || vx > p.maxX || vz < p.minZ || vz > p.maxZ) continue;
        if (pointInPoly(vx, vz, p.pts)) return true;
      }
      return false;
    };

    // Pre-transform school polygons (新明國小 etc.) for zero-flicker vertex-painted campus ground
    const schoolPolys = [];
    for (const sc of data.schools || []) {
      if (!sc.p || sc.p.length < 3) continue;
      const pts = sc.p.map(toWorldPt);
      const st = polyStats(pts);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of pts) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      schoolPolys.push({ pts, st, minX, maxX, minZ, maxZ, name: sc.n || '' });
    }

    const isInsideAnySchool = (vx, vz) => {
      for (const s of schoolPolys) {
        if (vx < s.minX || vx > s.maxX || vz < s.minZ || vz > s.maxZ) continue;
        if (pointInPoly(vx, vz, s.pts)) return true;
      }
      return false;
    };

    // Collect ONLY the single main 老街溪 river channel (drop stray tiny ponds/polygons!) + O(1) bbox cull
    const riverSegs = [];
    let rMinX = Infinity, rMaxX = -Infinity, rMinZ = Infinity, rMaxZ = -Infinity;
    for (const w of data.waters || []) {
      if (w.wType !== 'river' && !(w.n && w.n.includes('老街溪'))) continue;
      const wPts = w.p.map(toWorldPt);
      const segs = clipPolylineToBounds(wPts, bounds, 30);
      for (const seg of segs) {
        if (seg.length < 2) continue;
        // Simplify river polyline (keep points >= 10m apart) so terrain carving is ultra-fast (< 30ms)
        const simp = [seg[0]];
        for (let i = 1; i < seg.length - 1; i++) {
          const prev = simp[simp.length - 1];
          if (Math.hypot(seg[i][0] - prev[0], seg[i][1] - prev[1]) >= 10) simp.push(seg[i]);
        }
        simp.push(seg[seg.length - 1]);
        riverSegs.push(simp);
        for (const [rx, rz] of simp) {
          if (rx < rMinX) rMinX = rx;
          if (rx > rMaxX) rMaxX = rx;
          if (rz < rMinZ) rMinZ = rz;
          if (rz > rMaxZ) rMaxZ = rz;
        }
      }
    }

    const distToRiver = (x, z) => {
      if (x < rMinX - 24 || x > rMaxX + 24 || z < rMinZ - 24 || z > rMaxZ + 24) return 999;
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

    const getBankY = (x, z) => {
      const raw = getRawRelElev(x, z);
      // Keep our entire community, Main Lobby canopy exit, 光輝二街 alley & junctions to 民權路/博愛路 completely flat & flush!
      const dxFlat = Math.max(-52 - x, 0, x - 120);
      const dzFlat = Math.max(-76 - z, 0, z - 58);
      const flatDist = Math.hypot(dxFlat, dzFlat);
      const blend = smoothstep(0, 56, flatDist);
      return FLOOR_1F_Y - 0.16 + raw * 1.15 * blend;
    };
    getBankYRef = getBankY;

    const getGroundY = (x, z) => {
      const bankY = getBankY(x, z);
      const dr = distToRiver(x, z);
      if (dr < 17.5) {
        const carve = (1 - smoothstep(7.5, 17.5, dr)) * 3.6;
        return bankY - carve;
      }
      return bankY;
    };
    terrainQuery = getGroundY;

    // ── 1. Fast Undulating 3D Terrain Mesh (Park Turf & School Campus Vertex-Painted -> ZERO Flicker!) ──
    const widthX = bounds.xMax - bounds.xMin;
    const widthZ = bounds.zMax - bounds.zMin;
    const segX = 96;
    const segZ = 80;
    const terrainGeo = new THREE.PlaneGeometry(widthX, widthZ, segX, segZ);
    terrainGeo.rotateX(-Math.PI / 2);
    const centerX = (bounds.xMin + bounds.xMax) * 0.5;
    const centerZ = (bounds.zMin + bounds.zMax) * 0.5;
    terrainGeo.translate(centerX, 0, centerZ);

    const posAttr = terrainGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const cBed = new THREE.Color(0x3a5260);
    const cPark = new THREE.Color(0x73ac62);
    const cSchool = new THREE.Color(0xe5d7ba);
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
        tmpCol.copy(cBed).lerp(cLow, smoothstep(7, 14, dr));
      } else if (isInsideAnyPark(vx, vz)) {
        tmpCol.copy(cPark);
      } else if (isInsideAnySchool(vx, vz)) {
        tmpCol.copy(cSchool);
      } else {
        const rel = getRawRelElev(vx, vz);
        if (rel < 0) tmpCol.copy(cLow).lerp(cMid, Math.max(0, Math.min(1, (rel + 9) / 9)));
        else tmpCol.copy(cMid).lerp(cHigh, Math.max(0, Math.min(1, rel / 11)));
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
      polygonOffsetFactor: 5,
      polygonOffsetUnits: 5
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

    // ── 2. Stylized Low-Poly Park Trees inside 光明公園 & Parks ──────────
    const treeTrunkGeos = [];
    const treeCrownGeos = [];
    const trunkProto = new THREE.CylinderGeometry(0.32, 0.45, 2.6, 6);
    trunkProto.translate(0, 1.3, 0);
    const crownProto = new THREE.DodecahedronGeometry(2.1, 0);
    crownProto.scale(1.0, 0.88, 1.0);
    crownProto.translate(0, 3.6, 0);

    for (const p of parkPolys) {
      const areaAbs = Math.abs(p.st.area);
      const treeTarget = Math.min(105, Math.max(4, Math.floor(areaAbs / 480)));
      let placed = 0;
      for (let attempt = 0; attempt < treeTarget * 4 && placed < treeTarget; attempt++) {
        const tx = p.minX + rand() * (p.maxX - p.minX);
        const tz = p.minZ + rand() * (p.maxZ - p.minZ);
        if (tx > -12 && tx < 38 && tz > -18 && tz < 36) continue;
        if (pointInPoly(tx, tz, p.pts)) {
          const ty = getGroundY(tx, tz) - 0.1;
          const sc = 0.85 + rand() * 0.65;
          const tg = trunkProto.clone();
          tg.scale(sc, sc, sc);
          tg.translate(tx, ty, tz);
          treeTrunkGeos.push(prepForMerge(tg));

          const cg = crownProto.clone();
          cg.scale(sc, sc * (0.88 + rand() * 0.28), sc);
          cg.rotateY(rand() * Math.PI * 2);
          cg.translate(tx, ty, tz);
          treeCrownGeos.push(prepForMerge(cg));
          placed++;
        }
      }
    }
    if (treeTrunkGeos.length > 0 && treeCrownGeos.length > 0) {
      worldGroup.add(
        new THREE.Mesh(mergeGeometries(treeTrunkGeos, false), new THREE.MeshStandardMaterial({ color: 0x7c5a43, roughness: 0.92 })),
        new THREE.Mesh(mergeGeometries(treeCrownGeos, false), new THREE.MeshStandardMaterial({ color: 0x5c9a55, roughness: 0.86 }))
      );
    }

    // ── 3. 老街溪 (Single Clean Deep River Channel + Lush Grassy Riverside Banks + Translucent Water) ──
    const waterGeos = [];
    const riverBankGrassGeos = [];
    for (const seg of riverSegs) {
      const rGeo = buildCurbedRibbonGeo(seg, 18.5, -1.25, 0, getBankY, 10);
      if (rGeo) waterGeos.push(prepForMerge(rGeo));
      // Lush green grassy riverside embankments flanking BOTH sides of 老街溪!
      const bankL = buildSidewalkGeo(seg, 19.2, 11.5, -0.10, getBankY, 1);
      const bankR = buildSidewalkGeo(seg, 19.2, 11.5, -0.10, getBankY, -1);
      if (bankL) riverBankGrassGeos.push(prepForMerge(bankL));
      if (bankR) riverBankGrassGeos.push(prepForMerge(bankR));
    }
    if (riverBankGrassGeos.length > 0) {
      const grassBankMesh = new THREE.Mesh(
        mergeGeometries(riverBankGrassGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x4f8a4b, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
      );
      grassBankMesh.receiveShadow = true;
      worldGroup.add(grassBankMesh);
    }
    if (waterGeos.length > 0) {
      const wc = document.createElement('canvas');
      wc.width = 256; wc.height = 256;
      const wctx = wc.getContext('2d');
      const wGrad = wctx.createLinearGradient(0, 0, 256, 256);
      wGrad.addColorStop(0, '#2c8cb8');
      wGrad.addColorStop(0.5, '#43a9d4');
      wGrad.addColorStop(1, '#257da6');
      wctx.fillStyle = wGrad;
      wctx.fillRect(0, 0, 256, 256);
      // Soft flowing current streaks & sun ripples
      for (let i = 0; i < 42; i++) {
        const rx = (i * 53) % 256;
        const ry = (i * 37) % 256;
        const rw = 28 + (i % 4) * 16;
        wctx.fillStyle = i % 3 === 0 ? 'rgba(224,247,255,0.28)' : 'rgba(125,211,252,0.20)';
        wctx.beginPath();
        wctx.ellipse(rx, ry, rw, 3.2, 0.08, 0, Math.PI * 2);
        wctx.fill();
      }
      waterFlowTex = new THREE.CanvasTexture(wc);
      waterFlowTex.colorSpace = THREE.SRGBColorSpace;
      waterFlowTex.wrapS = THREE.RepeatWrapping;
      waterFlowTex.wrapT = THREE.RepeatWrapping;
      waterFlowTex.repeat.set(1, 1);
      // Generate world-space UVs for merged water geometry so the river visibly flows downstream
      const mergedWater = mergeGeometries(waterGeos, false);
      const wPos = mergedWater.attributes.position;
      const wUv = new Float32Array(wPos.count * 2);
      for (let i = 0; i < wPos.count; i++) {
        wUv[i * 2] = wPos.getX(i) * 0.045;
        wUv[i * 2 + 1] = wPos.getZ(i) * 0.045;
      }
      mergedWater.setAttribute('uv', new THREE.BufferAttribute(wUv, 2));
      waterMaterial = new THREE.MeshStandardMaterial({
        map: waterFlowTex,
        color: 0x7dd3fc,
        roughness: 0.16,
        metalness: 0.20,
        transparent: true,
        opacity: 0.86,
        emissive: 0x0b344d,
        emissiveIntensity: 0.22
      });
      worldGroup.add(new THREE.Mesh(mergedWater, waterMaterial));
    }

    // ── 3B. 新明國小 操場紅土跑道與草地 (Open field at x: 355, z: -280) ──
    {
      const tx = 355, tz = -280;
      const ty = getBankY(tx, tz) + 0.35;
      const trackShape = new THREE.Shape();
      trackShape.absellipse(0, 0, 44, 27, 0, Math.PI * 2, false, 0);
      const trackGeo = new THREE.ShapeGeometry(trackShape, 28);
      trackGeo.rotateX(-Math.PI / 2);
      trackGeo.translate(tx, ty, tz);
      worldGroup.add(new THREE.Mesh(trackGeo, new THREE.MeshStandardMaterial({
        color: 0xc2543e, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
      })));

      const fieldShape = new THREE.Shape();
      fieldShape.absellipse(0, 0, 34, 17, 0, Math.PI * 2, false, 0);
      const fieldGeo = new THREE.ShapeGeometry(fieldShape, 24);
      fieldGeo.rotateX(-Math.PI / 2);
      fieldGeo.translate(tx, ty + 0.06, tz);
      worldGroup.add(new THREE.Mesh(fieldGeo, new THREE.MeshStandardMaterial({
        color: 0x629e52, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      })));
    }

    // ── 4. Roads (元化路 4 Lanes + Sidewalks, 光輝二街 Alley Sidewalks, ONLY ONE Bridge over 老街溪!) ──
    const majorRoadGeos = [];
    const minorRoadGeos = [];
    const sidewalkGeos = [];
    const laneMarkGeos = [];
    const yellowLineGeos = [];
    const bridgeRailGeos = [];
    const driveablePaths = [];
    const roadSegmentsForIntersections = [];

    for (const r of data.roads || []) {
      const rPts = r.p.map(toWorldPt);
      const segs = clipPolylineToBounds(rPts, bounds, 12);
      const rName = r.n || '';
      const isBridge = rName.includes('新明橋');
      const isYuanhua = isBridge || (/^元化路/.test(rName) && !rName.includes('巷'));
      const isGuanghui2 = rName.includes('光輝二街') && !rName.includes('巷');
      const isMajor = isYuanhua || r.w >= 8.5 || (rName.includes('新明路') && !rName.includes('巷'));
      const roadW = isYuanhua
        ? 14.4 // 4 full lanes (3.6m × 4)
        : isMajor
          ? Math.min(10.2, Math.max(6.4, r.w * 0.72))
          : Math.min(4.8, Math.max(2.6, r.w * 0.64));
      const roadYOff = isYuanhua ? 0.74 : isMajor ? 0.66 : isGuanghui2 ? 0.64 : 0.56;

      for (const seg of segs) {
        // Prevent stray minor footways / parallel service roads from creating duplicate bridges over 老街溪
        if (!isBridge && !isYuanhua) {
          let crossesRiver = false;
          for (const [px, pz] of seg) {
            if (distToRiver(px, pz) < 14.5) { crossesRiver = true; break; }
          }
          if (crossesRiver && !isMajor) continue;
        }

        const g = buildCurbedRibbonGeo(seg, roadW, roadYOff, 0.95, getBankY, 7);
        if (!g) continue;

        if (isYuanhua) {
          majorRoadGeos.push(prepForMerge(g));
          // Double-yellow solid centerline
          const yl1 = buildLaneDashGeo(seg, roadW, 0.16, roadYOff, getBankY, 0.22, true);
          const yl2 = buildLaneDashGeo(seg, roadW, 0.16, roadYOff, getBankY, -0.22, true);
          if (yl1) yellowLineGeos.push(prepForMerge(yl1));
          if (yl2) yellowLineGeos.push(prepForMerge(yl2));
          // 2 dashed white lane dividers -> 4 lanes!
          const wl1 = buildLaneDashGeo(seg, roadW, 0.24, roadYOff, getBankY, 3.6, false);
          const wl2 = buildLaneDashGeo(seg, roadW, 0.24, roadYOff, getBankY, -3.6, false);
          if (wl1) laneMarkGeos.push(prepForMerge(wl1));
          if (wl2) laneMarkGeos.push(prepForMerge(wl2));
          // Sidewalks (人行道) on BOTH sides of 元化路 & 新明橋
          const swW = 2.2;
          const swL = buildSidewalkGeo(seg, roadW, swW, roadYOff, getBankY, 1);
          const swR = buildSidewalkGeo(seg, roadW, swW, roadYOff, getBankY, -1);
          if (swL) sidewalkGeos.push(prepForMerge(swL));
          if (swR) sidewalkGeos.push(prepForMerge(swR));
          if (seg.length >= 2) {
            driveablePaths.push({ pts: seg, name: rName, roadW, roadYOff });
            roadSegmentsForIntersections.push({ pts: seg, name: rName || '元化路', roadW, roadYOff, isMajor: true });
          }

          // ONLY ONE bridge with white concrete guardrails + solid concrete bridge piers (新明橋 over 老街溪)
          if (isBridge) {
            const pierMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
            for (let i = 1; i < seg.length; i++) {
              const [ax, az] = seg[i - 1];
              const [bx, bz] = seg[i];
              const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
              const dx = bx - ax, dz = bz - az;
              const len = Math.hypot(dx, dz);
              if (len < 1.5) continue;
              const ux = dx / len, uz = dz / len;
              const nx = -uz, nz = ux;
              const halfW = roadW * 0.5 + swW + 0.22;
              // Exact bridge deck top surface at segment endpoints & midpoint
              const deckA = sampleRoadTopY(ax, az, nx, nz, roadW * 0.5, getBankY) + roadYOff;
              const deckB = sampleRoadTopY(bx, bz, nx, nz, roadW * 0.5, getBankY) + roadYOff;
              const deckM = sampleRoadTopY(mx, mz, nx, nz, roadW * 0.5, getBankY) + roadYOff;
              const deckTopY = Math.min(deckM, (deckA + deckB) * 0.5);
              const railBaseY = Math.max(deckM, (deckA + deckB) * 0.5) + 0.14;
              const yaw = Math.atan2(dx, dz);
              for (const side of [-1, 1]) {
                const rx = mx + nx * halfW * side;
                const rz = mz + nz * halfW * side;
                const rail = new THREE.BoxGeometry(0.36, 1.12, len + 0.5);
                rail.rotateY(yaw);
                rail.translate(rx, railBaseY + 0.56, rz);
                bridgeRailGeos.push(prepForMerge(rail));
              }
              // Solid concrete bridge piers (橋墩) strictly BELOW deck soffit (never poking above bridge deck!)
              const soffitY = deckTopY - 0.95; // below road skirt bottom
              const pierCapH = 0.85;
              const pierCapY = soffitY - pierCapH * 0.5;
              const pierH = 7.5;
              const pierCap = new THREE.Mesh(new THREE.BoxGeometry(roadW + swW * 1.8, pierCapH, 1.75), pierMat);
              pierCap.rotation.y = yaw;
              pierCap.position.set(mx, pierCapY, mz);
              worldGroup.add(pierCap);
              for (const pSide of [-4.6, 0, 4.6]) {
                const col = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.98, pierH, 10), pierMat);
                col.position.set(mx + nx * pSide, pierCapY - pierCapH * 0.5 - pierH * 0.5, mz + nz * pSide);
                worldGroup.add(col);
              }
            }
          }
        } else if (isMajor) {
          majorRoadGeos.push(prepForMerge(g));
          const lm = buildLaneDashGeo(seg, roadW, 0.28, roadYOff, getBankY, 0, false);
          if (lm) laneMarkGeos.push(prepForMerge(lm));
          if (seg.length >= 3) driveablePaths.push({ pts: seg, name: rName, roadW, roadYOff });
          if (seg.length >= 2) roadSegmentsForIntersections.push({ pts: seg, name: rName || 'major', roadW, roadYOff, isMajor: true });
        } else {
          minorRoadGeos.push(prepForMerge(g));
          if (seg.length >= 2 && roadW >= 3.2) {
            roadSegmentsForIntersections.push({ pts: seg, name: rName || 'minor', roadW, roadYOff, isMajor: false });
          }
          // (v77) Skip duplicate north sidewalk on 光輝二街 where frontageSidewalk already sits -> ZERO Z-fighting!
          if (isGuanghui2) {
            const swSouth = buildSidewalkGeo(seg, roadW, 1.35, roadYOff, getBankY, -1);
            if (swSouth) sidewalkGeos.push(prepForMerge(swSouth));
          }
        }
      }
    }

    if (majorRoadGeos.length > 0) {
      const majorMesh = new THREE.Mesh(
        mergeGeometries(majorRoadGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x565f6d, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
      );
      majorMesh.receiveShadow = true;
      worldGroup.add(majorMesh);
    }
    if (minorRoadGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(minorRoadGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x737b86, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
      ));
    }
    if (sidewalkGeos.length > 0) {
      // Procedural refined stone-brick paver texture (石磚人行道紋路) for 元化路 & community sidewalks!
      const swC = document.createElement('canvas');
      swC.width = 256; swC.height = 256;
      const swCtx = swC.getContext('2d');
      swCtx.fillStyle = '#c9bfb3';
      swCtx.fillRect(0, 0, 256, 256);
      const brickPalette = ['#cfc5b8', '#c3b8aa', '#d7cec2', '#b8aca0'];
      const bw = 64, bh = 32;
      for (let row = 0; row < 8; row++) {
        const xOff = (row % 2) * (bw / 2);
        for (let col = -1; col < 5; col++) {
          swCtx.fillStyle = brickPalette[(row * 3 + col + 8) % brickPalette.length];
          swCtx.fillRect(col * bw + xOff + 2, row * bh + 2, bw - 4, bh - 4);
        }
      }
      swCtx.strokeStyle = 'rgba(72,64,56,0.35)';
      swCtx.lineWidth = 2;
      for (let row = 0; row <= 8; row++) {
        swCtx.beginPath(); swCtx.moveTo(0, row * bh); swCtx.lineTo(256, row * bh); swCtx.stroke();
      }
      const swTex = new THREE.CanvasTexture(swC);
      swTex.colorSpace = THREE.SRGBColorSpace;
      swTex.wrapS = THREE.RepeatWrapping;
      swTex.wrapT = THREE.RepeatWrapping;
      swTex.repeat.set(28, 28);
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(sidewalkGeos, false),
        new THREE.MeshStandardMaterial({ map: swTex, roughness: 0.84, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
      ));
    }
    if (laneMarkGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(laneMarkGeos, false),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
      ));
    }
    if (yellowLineGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(yellowLineGeos, false),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
      ));
    }
    if (bridgeRailGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(bridgeRailGeos, false),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 })
      ));
    }

    // ── 5. Real OSM Buildings (EXACT Original Polygons Preserved! Our Home Embedded Inside Building #67!) ──
    const minquanFacadeTex = createMinquanFacadeTexture();
    const minquanStoneMat = new THREE.MeshStandardMaterial({ color: 0x6b6660, roughness: 0.84 }); // 1F-2F stone base
    const minquanFacadeMat = new THREE.MeshStandardMaterial({ map: minquanFacadeTex, roughness: 0.76 }); // 3F-15F 二丁掛
    const minquanCrownMat = new THREE.MeshStandardMaterial({ color: 0xcabaa5, roughness: 0.72 }); // 15F-16F windowless crown
    const minquanRoofMat = new THREE.MeshStandardMaterial({ color: 0x9c9286, roughness: 0.85 });

    const paletteHex = [0xe7dfd1, 0xdccbb4, 0xd9b39b, 0xc7ccd1, 0xcfd6c9];
    const buckets = paletteHex.map(() => []);
    const sogoGeos = [];
    const hotelGeos = [];
    const civicGeos = [];
    const schoolBldgGeos = [];

    const mqBaseGeos = [];
    const mqMidGeos = [];
    const mqCrownGeos = [];
    const mqRoofGeos = [];
    const arcadeFloorGeos = [];

    const addMinquanTower = (shape, st, baseGround, capHeight = null, arcadeOpts = null) => {
      const embed = 4.0;
      const baseH = 6.4; // 1F-2F stone podium
      if (arcadeOpts && arcadeOpts.recessedShape) {
        // 1F (0..3.6m): recessed inward by 3.2m on park-facing West side (+X) -> TRUE 3D 騎樓!
        const arcadeH = 3.6;
        const g1a = new THREE.ExtrudeGeometry(arcadeOpts.recessedShape, { depth: arcadeH + embed, bevelEnabled: false, curveSegments: 1 });
        g1a.rotateX(-Math.PI / 2);
        g1a.translate(0, baseGround - embed, 0);
        mqBaseGeos.push(prepForMerge(g1a));

        // 2F (3.6..6.4m): overhangs back out to full West facade!
        const g1b = new THREE.ExtrudeGeometry(shape, { depth: baseH - arcadeH, bevelEnabled: false, curveSegments: 1 });
        g1b.rotateX(-Math.PI / 2);
        g1b.translate(0, baseGround + arcadeH, 0);
        mqBaseGeos.push(prepForMerge(g1b));

        // Colonnade stone pillars along park-facing West edge (x = arcadeOpts.westX - 0.36)
        const px = arcadeOpts.westX - 0.36;
        const zStart = arcadeOpts.zMin + 1.2;
        const zEnd = arcadeOpts.zMax - 1.2;
        const span = Math.max(1, zEnd - zStart);
        const count = Math.max(2, Math.round(span / 5.5));
        for (let k = 0; k <= count; k++) {
          const pz = zStart + (k / count) * span;
          const col = new THREE.BoxGeometry(0.68, arcadeH + 0.4, 0.68);
          col.translate(px, baseGround + arcadeH * 0.5, pz);
          mqBaseGeos.push(prepForMerge(col));
        }
        // Light-gray arcade tile paving beneath the 騎樓
        const fl = new THREE.BoxGeometry(3.6, 0.36, span + 2.4);
        fl.translate(arcadeOpts.westX - 1.7, baseGround + 0.32, (zStart + zEnd) * 0.5);
        arcadeFloorGeos.push(prepForMerge(fl));
      } else {
        const g1 = new THREE.ExtrudeGeometry(shape, { depth: baseH + embed, bevelEnabled: false, curveSegments: 1 });
        g1.rotateX(-Math.PI / 2);
        g1.translate(0, baseGround - embed, 0);
        mqBaseGeos.push(prepForMerge(g1));
      }

      if (capHeight !== null && capHeight <= baseH) return;

      const midTop = capHeight !== null ? capHeight : 45.5; // up to 15F
      const midH = Math.max(2.0, midTop - baseH);
      const g2 = new THREE.ExtrudeGeometry(shape, { depth: midH, bevelEnabled: false, curveSegments: 1 });
      g2.rotateX(-Math.PI / 2);
      g2.translate(0, baseGround + baseH, 0);
      mqMidGeos.push(prepForMerge(g2, true));

      if (capHeight === null) {
        // 15F-16F windowless decorative parapet / cornice band (~3.2m)
        const crownH = 3.2;
        const g3 = new THREE.ExtrudeGeometry(shape, { depth: crownH, bevelEnabled: false, curveSegments: 1 });
        g3.rotateX(-Math.PI / 2);
        g3.translate(0, baseGround + 45.5, 0);
        mqCrownGeos.push(prepForMerge(g3));

        // Rooftop mechanical room + cylindrical water tower
        const mech = new THREE.BoxGeometry(5.0, 3.2, 5.0);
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

      // Identify Our Tower spatially (cx: 4.5, cz: 12.8)
      // Align tower FLUSH with our 10F main exterior walls: x: [-1.91, 9.73] (so our front balcony x: 9.73..11.12 genuinely cantilevers OUTSIDE the building cube!)
      const isOurTower = (st.cx > 0 && st.cx < 9 && st.cz > 5 && st.cz < 20);
      if (isOurTower) {
        const baseGround = FLOOR_1F_Y - 0.16;
        const embed = 4.0;
        const lobbyOpenH = 3.6;
        // 1F (0..3.6m): leave z: 9.4..14.42 COMPLETELY OPEN so our 1F elevator lobby & concierge (x: 5.5..12.9, z: 9.9..17.1) are never walled in!
        const south1FShape = new THREE.Shape();
        south1FShape.moveTo(-1.91, 2.35);
        south1FShape.lineTo(9.73, 2.35);
        south1FShape.lineTo(9.73, -9.40);
        south1FShape.lineTo(-1.91, -9.40);
        south1FShape.closePath();
        const gS1 = new THREE.ExtrudeGeometry(south1FShape, { depth: lobbyOpenH + embed, bevelEnabled: false, curveSegments: 1 });
        gS1.rotateX(-Math.PI / 2);
        gS1.translate(0, baseGround - embed, 0);
        mqBaseGeos.push(prepForMerge(gS1));

        // 2F-9F (3.6..27.6m): full south half beneath our 10F apartment + elevator lobby, flush with main walls x: -1.91..9.73
        const southShape = new THREE.Shape();
        southShape.moveTo(-1.91, 2.35);
        southShape.lineTo(9.73, 2.35);
        southShape.lineTo(9.73, -14.42);
        southShape.lineTo(-1.91, -14.42);
        southShape.closePath();
        const gS2Base = new THREE.ExtrudeGeometry(southShape, { depth: 6.4 - lobbyOpenH, bevelEnabled: false, curveSegments: 1 });
        gS2Base.rotateX(-Math.PI / 2);
        gS2Base.translate(0, baseGround + lobbyOpenH, 0);
        mqBaseGeos.push(prepForMerge(gS2Base));
        const gS2Mid = new THREE.ExtrudeGeometry(southShape, { depth: 27.60 - 6.4, bevelEnabled: false, curveSegments: 1 });
        gS2Mid.rotateX(-Math.PI / 2);
        gS2Mid.translate(0, baseGround + 6.4, 0);
        mqMidGeos.push(prepForMerge(gS2Mid, true));

        // Exact north half (neighbor's unit, z: 14.45..27.98, same flush width x: -1.91..9.73):
        // Leave 1F (0..3.6m) recessed past z = 17.4 so our 1F elevator lobby & concierge (z: 9.9..17.1) are completely clear!
        const north1FShape = new THREE.Shape();
        north1FShape.moveTo(-1.91, -17.40);
        north1FShape.lineTo(9.73, -17.40);
        north1FShape.lineTo(9.73, -27.98);
        north1FShape.lineTo(-1.91, -27.91);
        north1FShape.closePath();
        const gN1 = new THREE.ExtrudeGeometry(north1FShape, { depth: lobbyOpenH + embed, bevelEnabled: false, curveSegments: 1 });
        gN1.rotateX(-Math.PI / 2);
        gN1.translate(0, baseGround - embed, 0);
        mqBaseGeos.push(prepForMerge(gN1));

        const northShape = new THREE.Shape();
        northShape.moveTo(-1.91, -14.45);
        northShape.lineTo(9.73, -14.45);
        northShape.lineTo(9.73, -27.98);
        northShape.lineTo(-1.91, -27.91);
        northShape.closePath();
        const gN2Base = new THREE.ExtrudeGeometry(northShape, { depth: 6.4 - lobbyOpenH, bevelEnabled: false, curveSegments: 1 });
        gN2Base.rotateX(-Math.PI / 2);
        gN2Base.translate(0, baseGround + lobbyOpenH, 0);
        mqBaseGeos.push(prepForMerge(gN2Base));
        const gN2Mid = new THREE.ExtrudeGeometry(northShape, { depth: 45.5 - 6.4, bevelEnabled: false, curveSegments: 1 });
        gN2Mid.rotateX(-Math.PI / 2);
        gN2Mid.translate(0, baseGround + 6.4, 0);
        mqMidGeos.push(prepForMerge(gN2Mid, true));
        const gN3 = new THREE.ExtrudeGeometry(northShape, { depth: 3.2, bevelEnabled: false, curveSegments: 1 });
        gN3.rotateX(-Math.PI / 2);
        gN3.translate(0, baseGround + 45.5, 0);
        mqCrownGeos.push(prepForMerge(gN3));
        const nMech = new THREE.BoxGeometry(5.0, 3.2, 5.0);
        nMech.translate(3.9, baseGround + 48.7 + 1.6, 21.2);
        mqRoofGeos.push(prepForMerge(nMech));
        const nTank = new THREE.CylinderGeometry(1.3, 1.3, 2.4, 10);
        nTank.translate(6.1, baseGround + 48.7 + 4.0, 20.0);
        mqRoofGeos.push(prepForMerge(nTank));
        continue;
      }

      // BOTH 民權經典 AND South Block (民權極景, between 光輝二街 & 元化路二段, east of 民權路):
      // Unified 15F 麗源建設 community towers! Plus true 1F 騎樓 on park-facing West wings (maxX > 72.5)!
      const isMinquanCommunity = (st.cx > -42 && st.cx < 78 && st.cz > -128 && st.cz < 58);
      if (isMinquanCommunity) {
        const shape = new THREE.Shape();
        shape.moveTo(rawPts[0][0], -rawPts[0][1]);
        for (let i = 1; i < rawPts.length; i++) shape.lineTo(rawPts[i][0], -rawPts[i][1]);
        shape.closePath();

        // Building #132 (South Wing between 光輝二街 and 民權經典中庭):
        // Carve a 2-story-tall (6.4m) Main Lobby through-opening + ceramic tiles + wrought-iron gate + square rain canopy arch!
        const isMainLobbyBuilding = (st.cx > 15 && st.cx < 28 && st.cz > -24 && st.cz < -10);
        if (isMainLobbyBuilding) {
          const baseGround = FLOOR_1F_Y - 0.16;
          const embed = 4.0;
          const lobbyH = 6.4; // 2 full stories tall!

          // Split 1F-2F stone podium into East wing (x: -11..27.2) & West wing (x: 38.4..55.4), leaving open 2-story lobby hall (x: 27.2..38.4)!
          const eastPodium = new THREE.Shape();
          eastPodium.moveTo(-10.97, 6.29);
          eastPodium.lineTo(27.2, 6.20);
          eastPodium.lineTo(27.2, 26.0);
          eastPodium.lineTo(23.5, 26.0);
          eastPodium.lineTo(23.5, 19.8);
          eastPodium.lineTo(-10.9, 20.02);
          eastPodium.closePath();
          const gEast = new THREE.ExtrudeGeometry(eastPodium, { depth: lobbyH + embed, bevelEnabled: false, curveSegments: 1 });
          gEast.rotateX(-Math.PI / 2);
          gEast.translate(0, baseGround - embed, 0);
          mqBaseGeos.push(prepForMerge(gEast));

          const westPodium = new THREE.Shape();
          westPodium.moveTo(38.4, 6.17);
          westPodium.lineTo(55.38, 6.14);
          westPodium.lineTo(55.31, 19.79);
          westPodium.lineTo(42.84, 19.91);
          westPodium.lineTo(42.98, 25.75);
          westPodium.lineTo(38.4, 25.75);
          westPodium.closePath();
          const gWest = new THREE.ExtrudeGeometry(westPodium, { depth: lobbyH + embed, bevelEnabled: false, curveSegments: 1 });
          gWest.rotateX(-Math.PI / 2);
          gWest.translate(0, baseGround - embed, 0);
          mqBaseGeos.push(prepForMerge(gWest));

          // 3F-15F + 15F-16F windowless crown + rooftop water tower bridge cleanly overhead!
          const midH = 45.5 - lobbyH;
          const gMid = new THREE.ExtrudeGeometry(shape, { depth: midH, bevelEnabled: false, curveSegments: 1 });
          gMid.rotateX(-Math.PI / 2);
          gMid.translate(0, baseGround + lobbyH, 0);
          mqMidGeos.push(prepForMerge(gMid, true));

          const gCrown = new THREE.ExtrudeGeometry(shape, { depth: 3.2, bevelEnabled: false, curveSegments: 1 });
          gCrown.rotateX(-Math.PI / 2);
          gCrown.translate(0, baseGround + 45.5, 0);
          mqCrownGeos.push(prepForMerge(gCrown));

          const mech = new THREE.BoxGeometry(5.0, 3.2, 5.0);
          mech.translate(st.cx, baseGround + 48.7 + 1.6, st.cz);
          mqRoofGeos.push(prepForMerge(mech));
          const tank = new THREE.CylinderGeometry(1.3, 1.3, 2.4, 10);
          tank.translate(st.cx + 2.2, baseGround + 48.7 + 4.0, st.cz - 1.2);
          mqRoofGeos.push(prepForMerge(tank));

          // ── Inside the 2-Story Antique Main Lobby (x: 27.2..38.4, z: -29.3..-6.1) ──
          // COMPASS: East = -X (Reception Counter at x ≈ 28.4), West = +X (Vintage Sofa Lounge at x ≈ 36.4)
          const lobbyGrp = new THREE.Group();

          // Procedural antique veined marble floor texture (warm ivory travertine + dark emperador border inlay)
          const makeAntiqueMarbleTex = (isWall = false) => {
            const c = document.createElement('canvas');
            c.width = 512; c.height = 512;
            const ctx = c.getContext('2d');
            ctx.fillStyle = isWall ? '#dfd3be' : '#e6dac6';
            ctx.fillRect(0, 0, 512, 512);
            // Subtle warm marble veining
            ctx.strokeStyle = isWall ? 'rgba(138,116,88,0.22)' : 'rgba(122,99,70,0.26)';
            ctx.lineWidth = 2;
            for (let v = 0; v < 26; v++) {
              ctx.beginPath();
              let vx = (v * 73) % 512, vy = (v * 41) % 512;
              ctx.moveTo(vx, vy);
              for (let s = 0; s < 5; s++) {
                vx += ((v * 31 + s * 47) % 90) - 35;
                vy += ((v * 19 + s * 53) % 80) - 25;
                ctx.lineTo(vx, vy);
              }
              ctx.stroke();
            }
            // Tile / stone block grid + antique bronze corner diamonds
            ctx.strokeStyle = isWall ? 'rgba(110,88,62,0.34)' : 'rgba(98,78,54,0.38)';
            ctx.lineWidth = 3;
            const step = isWall ? 128 : 128;
            for (let i = 0; i <= 512; i += step) {
              ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
            }
            if (!isWall) {
              ctx.fillStyle = '#5c4632';
              for (let x = step; x < 512; x += step) {
                for (let y = step; y < 512; y += step) {
                  ctx.beginPath();
                  ctx.moveTo(x, y - 9); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 9); ctx.lineTo(x - 9, y);
                  ctx.closePath(); ctx.fill();
                }
              }
            } else {
              // Dark antique walnut wainscoting band along lower wall
              ctx.fillStyle = '#4a3324';
              ctx.fillRect(0, 390, 512, 122);
              ctx.fillStyle = '#c59b57';
              ctx.fillRect(0, 384, 512, 8);
              ctx.strokeStyle = '#332116';
              ctx.lineWidth = 4;
              for (let px = 16; px < 500; px += 128) {
                ctx.strokeRect(px, 404, 96, 94);
              }
            }
            const tex = new THREE.CanvasTexture(c);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(isWall ? 5 : 3, isWall ? 1 : 6);
            return tex;
          };

          const antiqueFloorMat = new THREE.MeshStandardMaterial({ map: makeAntiqueMarbleTex(false), roughness: 0.28, metalness: 0.08 });
          const antiqueWallMat = new THREE.MeshStandardMaterial({ map: makeAntiqueMarbleTex(true), roughness: 0.48, metalness: 0.05 });
          const walnutMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1e, roughness: 0.45, metalness: 0.08 });
          const darkMarbleMat = new THREE.MeshStandardMaterial({ color: 0x3b2d23, roughness: 0.24, metalness: 0.12 });
          const vintageLeatherMat = new THREE.MeshStandardMaterial({ color: 0x7c3f23, roughness: 0.55, metalness: 0.05 });
          const cushionMat = new THREE.MeshStandardMaterial({ color: 0x9c5533, roughness: 0.65 });
          const rugMat = new THREE.MeshStandardMaterial({ color: 0x6b2626, roughness: 0.92 });
          const rugTrimMat = new THREE.MeshStandardMaterial({ color: 0xc8a464, roughness: 0.85 });
          const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.42, metalness: 0.78 });
          const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.26, metalness: 0.85 });
          const archStoneMat = new THREE.MeshStandardMaterial({ color: 0x4b4642, roughness: 0.72, metalness: 0.12 });
          const warmGlowMat = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffd27d, emissiveIntensity: 1.45 });

          // Polished antique marble floor from 光輝二街 sidewalk straight into courtyard
          const lobbyFloor = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.32, 28.6), antiqueFloorMat);
          lobbyFloor.position.set(32.8, baseGround + 0.30, -19.8);
          lobbyFloor.receiveShadow = true;
          lobbyGrp.add(lobbyFloor);

          // Interior antique travertine + walnut wainscoted 2-story walls + coffered antique ceiling
          const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.18, lobbyH, 23.2), antiqueWallMat);
          wallL.position.set(27.32, baseGround + lobbyH * 0.5, -17.7);
          const wallR = new THREE.Mesh(new THREE.BoxGeometry(0.18, lobbyH, 23.2), antiqueWallMat);
          wallR.position.set(38.28, baseGround + lobbyH * 0.5, -17.7);
          const ceiling = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.24, 23.4), new THREE.MeshStandardMaterial({ color: 0xece3d2, roughness: 0.62 }));
          ceiling.position.set(32.8, baseGround + lobbyH - 0.12, -17.7);
          lobbyGrp.add(wallL, wallR, ceiling);

          // Ornate coffered ceiling wood beams + brass cornice molding
          for (const bz of [-26.0, -21.0, -16.0, -11.0, -7.2]) {
            const beam = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.24, 0.32), walnutMat);
            beam.position.set(32.8, baseGround + lobbyH - 0.32, bz);
            lobbyGrp.add(beam);
          }

          // 3 Ornate Antique Brass & Frosted-Glass Chandeliers (頭上仿古吊燈) + REAL Warm PointLights (真實打光)!
          for (const lz of [-23.5, -17.5, -11.5]) {
            const chan = new THREE.Group();
            chan.position.set(32.8, baseGround + lobbyH - 0.28, lz);
            const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 8), brassMat);
            rod.position.y = -0.52;
            const ringOuter = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 8, 24), brassMat);
            ringOuter.rotation.x = Math.PI / 2;
            ringOuter.position.y = -1.05;
            const ringInner = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.04, 8, 18), brassMat);
            ringInner.rotation.x = Math.PI / 2;
            ringInner.position.y = -1.22;
            chan.add(rod, ringOuter, ringInner);
            for (let k = 0; k < 6; k++) {
              const ang = (k / 6) * Math.PI * 2;
              const globe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), warmGlowMat);
              globe.position.set(Math.cos(ang) * 0.95, -0.96, Math.sin(ang) * 0.95);
              chan.add(globe);
            }
            const centerLamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), warmGlowMat);
            centerLamp.position.y = -1.25;
            chan.add(centerLamp);
            lobbyGrp.add(chan);
          }
          // Real golden-white PointLights illuminating the antique lobby interior!
          const lobbyLight1 = new THREE.PointLight(0xffdca8, 22, 26, 1.4);
          lobbyLight1.position.set(32.8, baseGround + lobbyH - 1.6, -21.5);
          const lobbyLight2 = new THREE.PointLight(0xffdca8, 22, 26, 1.4);
          lobbyLight2.position.set(32.8, baseGround + lobbyH - 1.6, -13.0);
          lobbyGrp.add(lobbyLight1, lobbyLight2);

          // ── EAST SIDE (-X, x ≈ 28.4, z ≈ -17.5): Antique Reception Counter (東邊仿古接待櫃檯，合理高度 0.96m) ──
          const deskGrp = new THREE.Group();
          deskGrp.position.set(28.5, baseGround + 0.14, -17.5);
          // Carved walnut counter body (0.90m) + dark emperador marble countertop (0.94m total — ergonomic!) + brass inlay strips
          const counterBody = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.90, 4.8), walnutMat);
          counterBody.position.set(0.35, 0.45, 0);
          const counterTop = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.07, 5.0), darkMarbleMat);
          counterTop.position.set(0.35, 0.935, 0);
          const brassTrimTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 4.82), brassMat);
          brassTrimTop.position.set(0.90, 0.84, 0);
          const brassTrimBot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 4.82), brassMat);
          brassTrimBot.position.set(0.90, 0.08, 0);
          // Decorative fluted walnut feature back-wall behind counter (against east wall x = 27.4)
          const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.8, 5.6), walnutMat);
          backPanel.position.set(-0.98, 1.9, 0);
          const backFrame = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.2, 2.8), brassMat);
          backFrame.position.set(-0.92, 2.55, 0);
          const backPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.20, 1.05, 2.65), darkMarbleMat);
          backPlaque.position.set(-0.91, 2.55, 0);
          // Warm banker desk lamp + small desktop monitor + floral vase resting cleanly on 0.97m marble top
          const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 0.34, 8), brassMat);
          lampStem.position.set(0.25, 1.14, -1.6);
          const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.16, 12), warmGlowMat);
          lampShade.position.set(0.25, 1.33, -1.6);
          const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.52), ironMat);
          monitor.position.set(0.12, 1.16, 0.3);
          const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.08, 0.28, 10), brassMat);
          vase.position.set(0.38, 1.11, 1.65);
          const bouquet = new THREE.Mesh(new THREE.DodecahedronGeometry(0.20, 1), new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.7 }));
          bouquet.position.set(0.38, 1.36, 1.65);
          deskGrp.add(counterBody, counterTop, brassTrimTop, brassTrimBot, backPanel, backFrame, backPlaque, lampStem, lampShade, monitor, vase, bouquet);
          lobbyGrp.add(deskGrp);

          // ── WEST SIDE (+X, x ≈ 36.3, z ≈ -17.5): Sittable Antique Sofa Lounge Area (西邊仿古沙發區，點擊可坐下！) ──
          const loungeGrp = new THREE.Group();
          loungeGrp.position.set(36.3, baseGround + 0.14, -17.5);
          // Antique Persian-style woven rug with gold border
          const rugBase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.025, 6.2), rugTrimMat);
          rugBase.position.set(0.15, 0.014, 0);
          const rugInner = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.028, 5.85), rugMat);
          rugInner.position.set(0.15, 0.016, 0);
          loungeGrp.add(rugBase, rugInner);
          // Helper to build an antique tufted leather sofa
          const buildAntiqueSofa = (w, sx, sz, ry) => {
            const sf = new THREE.Group();
            sf.position.set(sx, 0, sz);
            sf.rotation.y = ry;
            const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.34, 0.88), vintageLeatherMat);
            base.position.set(0, 0.25, 0);
            const seatCush = new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, 0.14, 0.72), cushionMat);
            seatCush.position.set(0, 0.46, 0.04);
            const back = new THREE.Mesh(new THREE.BoxGeometry(w, 0.62, 0.20), vintageLeatherMat);
            back.position.set(0, 0.66, -0.34);
            const armL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.46, 0.88), vintageLeatherMat);
            armL.position.set(-w * 0.5 + 0.08, 0.44, 0);
            const armR = armL.clone();
            armR.position.x = w * 0.5 - 0.08;
            for (const lx of [-w * 0.42, w * 0.42]) {
              for (const lz of [-0.34, 0.34]) {
                const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.12, 8), walnutMat);
                leg.position.set(lx, 0.06, lz);
                sf.add(leg);
              }
            }
            sf.add(base, seatCush, back, armL, armR);
            return sf;
          };
          // Main 3-seat vintage sofa along West wall (facing East toward reception) + 2 side armchairs (ALL CLICKABLE TO SIT!)
          const mainSofa3 = buildAntiqueSofa(2.8, 1.15, 0, -Math.PI / 2);
          const sideSofaN = buildAntiqueSofa(1.15, 0.15, -2.25, 0);
          const sideSofaS = buildAntiqueSofa(1.15, 0.15, 2.25, Math.PI);
          loungeGrp.add(mainSofa3, sideSofaN, sideSofaS);
          register?.(mainSofa3, 'main_lobby_sofa_0', '社區大廳仿古三人沙發', '點擊即可坐到社區大廳沙發休息，社區熱心大媽還會過來找你聊天喔！');
          register?.(sideSofaN, 'main_lobby_sofa_1', '社區大廳仿古單人沙發（南側）', '點擊即可坐到社區大廳沙發休息，社區熱心大媽還會過來找你聊天喔！');
          register?.(sideSofaS, 'main_lobby_sofa_2', '社區大廳仿古單人沙發（北側）', '點擊即可坐到社區大廳沙發休息，社區熱心大媽還會過來找你聊天喔！');

          // ── Friendly Chatting Community Auntie (社區熱心大媽・林阿姨) in the Main Lobby ──
          const auntieGrp = new THREE.Group();
          auntieGrp.position.set(33.6, baseGround + 0.14, -14.2);
          const aSkin = new THREE.MeshStandardMaterial({ color: 0xf4cfb4, roughness: 0.7 });
          const aCardigan = new THREE.MeshStandardMaterial({ color: 0xdb2777, roughness: 0.72 }); // Rose-pink floral cardigan
          const aPants = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
          const aHair = new THREE.MeshStandardMaterial({ color: 0x2d2420, roughness: 0.85 });
          const aBag = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75 });
          const aLegL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.64, 0.12), aPants);
          aLegL.position.set(-0.08, 0.32, 0);
          const aLegR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.64, 0.12), aPants);
          aLegR.position.set(0.08, 0.32, 0);
          const aTorso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.52, 0.24), aCardigan);
          aTorso.position.set(0, 0.90, 0);
          const aHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), aSkin);
          aHead.position.set(0, 1.32, 0);
          const aPermHair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), aHair);
          aPermHair.position.set(0, 1.36, -0.03);
          const aHairBun = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), aHair);
          aHairBun.position.set(0, 1.44, -0.13);
          const aArmL = new THREE.Group();
          aArmL.position.set(-0.22, 1.12, 0);
          const aArmLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.09), aCardigan);
          aArmLMesh.position.y = -0.20;
          const aTote = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.24, 0.26), aBag);
          aTote.position.set(-0.04, -0.46, 0.04);
          aArmL.add(aArmLMesh, aTote);
          const aArmR = new THREE.Group();
          aArmR.position.set(0.22, 1.12, 0);
          const aArmRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.09), aCardigan);
          aArmRMesh.position.y = -0.20;
          const aHandR = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), aSkin);
          aHandR.position.y = -0.43;
          aArmR.add(aArmRMesh, aHandR);
          auntieGrp.add(aLegL, aLegR, aTorso, aHead, aPermHair, aHairBun, aArmL, aArmR);
          auntieGrp.userData = { legL: aLegL, legR: aLegR, armR: aArmR };
          lobbyGrp.add(auntieGrp);
          lobbyAuntie = auntieGrp;
          register?.(auntieGrp, 'main_lobby_auntie', '社區熱心大媽（林阿姨）', '熱心的社區鄰居林阿姨，坐在大廳沙發上她就會走過來找你閒話家常喔！');
          // Antique marble-top & brass coffee table in the center of the sofa group
          const tableTop = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 1.75), darkMarbleMat);
          tableTop.position.set(-0.15, 0.46, 0);
          const tableFrame = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.05, 1.68), brassMat);
          tableFrame.position.set(-0.15, 0.41, 0);
          loungeGrp.add(tableTop, tableFrame);
          for (const [tx, tz] of [[-0.54, -0.78], [0.24, -0.78], [-0.54, 0.78], [0.24, 0.78]]) {
            const tLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.42, 8), brassMat);
            tLeg.position.set(tx, 0.21, tz);
            loungeGrp.add(tLeg);
          }
          // Warm vintage floor lamp beside the sofa
          const flPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.65, 8), brassMat);
          flPole.position.set(1.25, 0.85, -1.95);
          const flBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.06, 12), brassMat);
          flBase.position.set(1.25, 0.03, -1.95);
          const flShade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.30, 12), warmGlowMat);
          flShade.position.set(1.25, 1.72, -1.95);
          loungeGrp.add(flPole, flBase, flShade);
          lobbyGrp.add(loungeGrp);

          // Normal-sized Clickable Double Wrought-Iron Gate (鐵製大門: 3.2m wide × 2.6m tall) at z = -28.6
          // Flanked by dark-framed architectural glass & stone sidelights + upper transom window!
          const gateZ = -28.6;
          const gateH = 2.65;
          const gateLeafW = 1.56;
          const glassMat = new THREE.MeshStandardMaterial({ color: 0x9ec5dc, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.42 });

          // Fixed stone/glass sidelights left (x: 27.3..31.2) and right (x: 34.4..38.3) + transom above 2.65..6.4m
          for (const [sx0, sx1] of [[27.35, 31.18], [34.42, 38.25]]) {
            const sw = sx1 - sx0;
            const scx = (sx0 + sx1) * 0.5;
            const lowWall = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.95, 0.26), archStoneMat);
            lowWall.position.set(scx, baseGround + 0.475, gateZ);
            const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(sw - 0.14, lobbyH - 1.15, 0.08), glassMat);
            sideGlass.position.set(scx, baseGround + 0.95 + (lobbyH - 1.15) * 0.5, gateZ);
            const sidePost = new THREE.Mesh(new THREE.BoxGeometry(0.14, lobbyH, 0.22), ironMat);
            sidePost.position.set(sx0 < 32 ? sx1 : sx0, baseGround + lobbyH * 0.5, gateZ);
            lobbyGrp.add(lowWall, sideGlass, sidePost);
          }
          // Upper transom beam & glass above the 2.65m doorway (x: 31.18..34.42)
          const transomBeam = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.20, 0.24), ironMat);
          transomBeam.position.set(32.8, baseGround + gateH + 0.10, gateZ);
          const transomGlass = new THREE.Mesh(new THREE.BoxGeometry(3.24, lobbyH - gateH - 0.25, 0.08), glassMat);
          transomGlass.position.set(32.8, baseGround + gateH + 0.20 + (lobbyH - gateH - 0.25) * 0.5, gateZ);
          lobbyGrp.add(transomBeam, transomGlass);

          // Interactive Double Wrought-Iron Gate Leaves (hinged at x=31.22 & x=34.38, swings open 90° on click!)
          const gateInteractRoot = new THREE.Group();
          const buildGateLeaf = (isLeft) => {
            const pivot = new THREE.Group();
            const dir = isLeft ? 1 : -1;
            pivot.position.set(isLeft ? 31.22 : 34.38, baseGround + 0.16, gateZ);
            const topBar = new THREE.Mesh(new THREE.BoxGeometry(gateLeafW, 0.10, 0.09), ironMat);
            topBar.position.set(dir * gateLeafW * 0.5, gateH - 0.18, 0);
            const midBar = new THREE.Mesh(new THREE.BoxGeometry(gateLeafW, 0.08, 0.08), ironMat);
            midBar.position.set(dir * gateLeafW * 0.5, gateH * 0.48, 0);
            const botBar = new THREE.Mesh(new THREE.BoxGeometry(gateLeafW, 0.12, 0.09), ironMat);
            botBar.position.set(dir * gateLeafW * 0.5, 0.10, 0);
            const outerStile = new THREE.Mesh(new THREE.BoxGeometry(0.08, gateH - 0.16, 0.09), ironMat);
            outerStile.position.set(dir * 0.04, (gateH - 0.16) * 0.5, 0);
            const innerStile = new THREE.Mesh(new THREE.BoxGeometry(0.08, gateH - 0.16, 0.09), ironMat);
            innerStile.position.set(dir * (gateLeafW - 0.04), (gateH - 0.16) * 0.5, 0);
            pivot.add(topBar, midBar, botBar, outerStile, innerStile);
            for (let k = 1; k <= 6; k++) {
              const bx = dir * (k * (gateLeafW / 7));
              const picket = new THREE.Mesh(new THREE.BoxGeometry(0.045, gateH - 0.24, 0.05), ironMat);
              picket.position.set(bx, (gateH - 0.16) * 0.5, 0);
              pivot.add(picket);
            }
            const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8), brassMat);
            handle.position.set(dir * (gateLeafW - 0.18), 1.08, -0.07);
            const handleBack = handle.clone();
            handleBack.position.z = 0.07;
            pivot.add(handle, handleBack);
            // Invisible click hitbox covering the entire door leaf for effortless clicking
            const hitMesh = new THREE.Mesh(
              new THREE.BoxGeometry(gateLeafW, gateH, 0.26),
              new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
            );
            hitMesh.position.set(dir * gateLeafW * 0.5, gateH * 0.5, 0);
            pivot.add(hitMesh);
            return pivot;
          };
          mainLobbyGatePivotL = buildGateLeaf(true);
          mainLobbyGatePivotR = buildGateLeaf(false);
          gateInteractRoot.add(mainLobbyGatePivotL, mainLobbyGatePivotR);
          lobbyGrp.add(gateInteractRoot);
          if (typeof register === 'function') {
            register(
              gateInteractRoot,
              'main_lobby_iron_gate',
              '社區大廳鐵製大門',
              '點擊可開啟或關閉社區大廳雙開鐵閘門，開啟後可直接走到光輝二街人行道！'
            );
          }

          // ── Compact Square Rain Canopy Arch (方形頂拱，遮雨用) strictly over sidewalk (z: -31.8..-29.2, NOT onto road!) ──
          const archH = 4.05;
          const colL = new THREE.Mesh(new THREE.BoxGeometry(0.56, archH, 0.56), archStoneMat);
          colL.position.set(29.85, baseGround + archH * 0.5, -31.55);
          const colR = new THREE.Mesh(new THREE.BoxGeometry(0.56, archH, 0.56), archStoneMat);
          colR.position.set(35.75, baseGround + archH * 0.5, -31.55);
          const archRoof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.58, 2.75), archStoneMat);
          archRoof.position.set(32.8, baseGround + archH + 0.18, -30.52);
          const archTrim = new THREE.Mesh(new THREE.BoxGeometry(6.85, 0.14, 2.95), ironMat);
          archTrim.position.set(32.8, baseGround + archH + 0.52, -30.52);
          const archLight = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 1.35), warmGlowMat);
          archLight.position.set(32.8, baseGround + archH - 0.12, -30.52);
          lobbyGrp.add(colL, colR, archRoof, archTrim, archLight);

          // ── Raised Ground Sidewalk (地面人行道) along community south frontage (x: -11..75.4, z: -32.2..-29.0) ──
          const sidewalkMat = new THREE.MeshStandardMaterial({
            color: 0xc8c3ba, roughness: 0.85, metalness: 0.03,
            polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
          });
          const curbMat = new THREE.MeshStandardMaterial({
            color: 0x9e9a92, roughness: 0.88,
            polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
          });
          const frontageSidewalk = new THREE.Mesh(new THREE.BoxGeometry(86.4, 0.36, 3.2), sidewalkMat);
          frontageSidewalk.position.set(32.2, baseGround + 0.60, -30.6);
          const frontageCurb = new THREE.Mesh(new THREE.BoxGeometry(86.4, 0.36, 0.22), curbMat);
          frontageCurb.position.set(32.2, baseGround + 0.60, -32.22);
          // Smooth flush stone access ramp directly under the canopy arch onto flat 光輝二街 (road top = baseGround + 0.64)!
          const canopyRamp = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.10, 1.55), sidewalkMat);
          canopyRamp.position.set(32.8, baseGround + 0.67, -32.92);
          canopyRamp.rotation.x = 0.075;
          lobbyGrp.add(frontageSidewalk, frontageCurb, canopyRamp);

          // ── Lush Greenery around the Square Rain Canopy Arch (頂拱附近植物) & along Sidewalk (人行道旁邊植物) ──
          const plantPotMat = new THREE.MeshStandardMaterial({ color: 0x6b6259, roughness: 0.78 });
          const shrubMat = new THREE.MeshStandardMaterial({ color: 0x22683a, roughness: 0.86 });
          const leafBrightMat = new THREE.MeshStandardMaterial({ color: 0x3b8c4e, roughness: 0.82 });
          const barkMat = new THREE.MeshStandardMaterial({ color: 0x5a3e2b, roughness: 0.92 });
          const blossomMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.72 });

          // Ornate stone urn planters + trimmed evergreen topiaries flanking the Canopy Arch pillars & entrance
          for (const [px, pz] of [[28.9, -31.55], [36.7, -31.55], [29.4, -29.3], [36.2, -29.3]]) {
            const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.56, 10), plantPotMat);
            pot.position.set(px, baseGround + 0.64, pz);
            const bush1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), shrubMat);
            bush1.position.set(px, baseGround + 1.18, pz);
            const bush2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), leafBrightMat);
            bush2.position.set(px, baseGround + 1.66, pz);
            const flw = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), blossomMat);
            flw.position.set(px + 0.16, baseGround + 1.24, pz - 0.16);
            lobbyGrp.add(pot, bush1, bush2, flw);
          }

          // Street trees in stone tree pits & trimmed boxwood shrubs lining the south frontage sidewalk
          for (let sx = -7.0; sx <= 71.0; sx += 7.5) {
            if (sx > 27.5 && sx < 38.2) continue; // Keep canopy arch entrance completely clear
            const pit = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 1.35), plantPotMat);
            pit.position.set(sx, baseGround + 0.42, -31.55);
            const hedge = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.42, 1.05), shrubMat);
            hedge.position.set(sx, baseGround + 0.66, -31.55);
            lobbyGrp.add(pit, hedge);
            // Alternate tall street trees along the sidewalk curb
            if (Math.round((sx + 7) / 7.5) % 2 === 0) {
              const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 2.7, 8), barkMat);
              trunk.position.set(sx, baseGround + 1.85, -31.55);
              const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.25, 1), leafBrightMat);
              crown.position.set(sx, baseGround + 3.55, -31.55);
              lobbyGrp.add(trunk, crown);
            }
          }

          if (Array.isArray(walkableFloors)) {
            walkableFloors.push(lobbyFloor, frontageSidewalk);
          }

          worldGroup.add(lobbyGrp);
          continue;
        }

        let maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const [px, pz] of rawPts) {
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }

        let arcadeOpts = null;
        if (maxX > 72.5) {
          // Carve 3.2m recessed 1F 騎樓 along the park-facing West edge (+X, facing 民權路 & 光明公園)
          const cutX = maxX - 3.2;
          const rShape = new THREE.Shape();
          rShape.moveTo(Math.min(rawPts[0][0], cutX), -rawPts[0][1]);
          for (let i = 1; i < rawPts.length; i++) rShape.lineTo(Math.min(rawPts[i][0], cutX), -rawPts[i][1]);
          rShape.closePath();
          arcadeOpts = { recessedShape: rShape, westX: maxX, zMin: minZ, zMax: maxZ };
        }

        addMinquanTower(shape, st, getBankY(st.cx, st.cz), null, arcadeOpts);
        continue;
      }

      // Normal neighborhood buildings with 騎樓 / sidewalk setback
      const insetFactor = (b.k === 'sogo' || b.k === 'hotel' || b.k === 'school') ? 0.97 : 0.91;
      const pts = rawPts.map(([px, pz]) => [
        st.cx + (px - st.cx) * insetFactor,
        st.cz + (pz - st.cz) * insetFactor
      ]);

      let bMinX = Infinity, bMaxX = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity;
      for (const [px, pz] of pts) {
        if (px < bMinX) bMinX = px;
        if (px > bMaxX) bMaxX = px;
        if (pz < bMinZ) bMinZ = pz;
        if (pz > bMaxZ) bMaxZ = pz;
      }
      bldgBoxes.push({ minX: bMinX - 0.7, maxX: bMaxX + 0.7, minZ: bMinZ - 0.7, maxZ: bMaxZ + 0.7 });

      const shape = new THREE.Shape();
      shape.moveTo(pts[0][0], -pts[0][1]);
      for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
      shape.closePath();

      const baseGround = getBankY(st.cx, st.cz);
      const embedDepth = 6.0;
      const totalH = (b.h || 11.5) + embedDepth;

      if (b.k === 'sogo') {
        sogoGeos.push({ pts, st, baseGround, h: b.h || 42 });
        continue;
      }

      let geo;
      try {
        geo = new THREE.ExtrudeGeometry(shape, { depth: totalH, bevelEnabled: false, curveSegments: 1 });
      } catch {
        continue;
      }
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, baseGround - embedDepth, 0);
      const clean = prepForMerge(geo);

      if (b.k === 'hotel') hotelGeos.push(clean);
      else if (b.k === 'school' || isInsideAnySchool(st.cx, st.cz)) schoolBldgGeos.push(clean);
      else if (b.n && /運動中心|老街溪站|區公所/.test(b.n)) civicGeos.push(clean);
      else {
        const idx = Math.abs(Math.floor(st.cx * 13 + st.cz * 7)) % buckets.length;
        buckets[idx].push(clean);
      }
    }

    if (mqBaseGeos.length > 0) worldGroup.add(new THREE.Mesh(mergeGeometries(mqBaseGeos, false), minquanStoneMat));
    if (mqMidGeos.length > 0) worldGroup.add(new THREE.Mesh(mergeGeometries(mqMidGeos, false), minquanFacadeMat));
    if (mqCrownGeos.length > 0) worldGroup.add(new THREE.Mesh(mergeGeometries(mqCrownGeos, false), minquanCrownMat));
    if (mqRoofGeos.length > 0) worldGroup.add(new THREE.Mesh(mergeGeometries(mqRoofGeos, false), minquanRoofMat));
    if (arcadeFloorGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(mergeGeometries(arcadeFloorGeos, false), new THREE.MeshStandardMaterial({ color: 0xd4d1cb, roughness: 0.85 })));
    }
    if (schoolBldgGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(mergeGeometries(schoolBldgGeos, false), new THREE.MeshStandardMaterial({ color: 0xf0dfc4, roughness: 0.78 })));
    }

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
      // ══════════════════════════════════════════════════════════════════════
      // v76 REBUILT 遠東 SOGO 中壢店 + 中壢 SOGO 小小世界鐘 (No Galaxy Plaza)
      // ══════════════════════════════════════════════════════════════════════
      const sogoData = sogoGeos[0];
      const { pts: sPts, st: sSt, baseGround: sBaseY, h: sH } = sogoData;
      const sogoGrp = new THREE.Group();

      const makeScaledSogoShape = (scale) => {
        const sh = new THREE.Shape();
        const p0x = sSt.cx + (sPts[0][0] - sSt.cx) * scale;
        const p0z = sSt.cz + (sPts[0][1] - sSt.cz) * scale;
        sh.moveTo(p0x, -p0z);
        for (let i = 1; i < sPts.length; i++) {
          const px = sSt.cx + (sPts[i][0] - sSt.cx) * scale;
          const pz = sSt.cz + (sPts[i][1] - sSt.cz) * scale;
          sh.lineTo(px, -pz);
        }
        sh.closePath();
        return sh;
      };

      // Procedural daytime white horizontal aluminum cladding + dark blue-green ribbon windows
      const sogoTexC = document.createElement('canvas');
      sogoTexC.width = 512; sogoTexC.height = 512;
      const sCtx = sogoTexC.getContext('2d');
      sCtx.fillStyle = '#edf1f5';
      sCtx.fillRect(0, 0, 512, 512);
      for (let fy = 14; fy < 504; fy += 44) {
        // Dark blue-green glass ribbon window
        sCtx.fillStyle = '#1b3a4b';
        sCtx.fillRect(0, fy, 512, 18);
        // Subtle vertical mullions & sky reflections
        for (let fx = 0; fx < 512; fx += 24) {
          sCtx.fillStyle = (fx % 48 === 0) ? 'rgba(186,230,253,0.22)' : 'rgba(15,23,42,0.32)';
          sCtx.fillRect(fx, fy, 20, 18);
        }
        // Horizontal white aluminum panel seam
        sCtx.fillStyle = '#cbd5e1';
        sCtx.fillRect(0, fy + 28, 512, 2);
      }
      const sogoFacadeTex = new THREE.CanvasTexture(sogoTexC);
      sogoFacadeTex.colorSpace = THREE.SRGBColorSpace;
      sogoFacadeTex.wrapS = THREE.RepeatWrapping;
      sogoFacadeTex.wrapT = THREE.RepeatWrapping;
      sogoFacadeTex.repeat.set(0.055, 0.036);

      const sogoWhiteAluMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.16 });
      const sogoFacadeMat = new THREE.MeshStandardMaterial({ map: sogoFacadeTex, roughness: 0.38, metalness: 0.22 });
      const sogoTerracottaMat = new THREE.MeshStandardMaterial({ color: 0x8e4b35, roughness: 0.68, metalness: 0.06 });
      const sogoBrickMat = new THREE.MeshStandardMaterial({ color: 0xa44d3c, roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const sogoGoldMat = new THREE.MeshStandardMaterial({ color: 0xe5b84b, roughness: 0.26, metalness: 0.78, emissive: 0x78500b, emissiveIntensity: 0.22 });
      const sogoRedEmblemMat = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.32, metalness: 0.18, emissive: 0x6b0818, emissiveIntensity: 0.28 });
      const sogoGlassMat = new THREE.MeshStandardMaterial({ color: 0x1e3a4c, roughness: 0.15, metalness: 0.65, transparent: true, opacity: 0.84 });
      const sogoDarkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.65 });
      const sogoGreenSkylightMat = new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.2, metalness: 0.25, transparent: true, opacity: 0.72 });

      const makeSogoSignTex = (text, bg, fg, subText = '') => {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 160;
        const ctx = c.getContext('2d');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 512, 160);
        ctx.fillStyle = fg;
        ctx.font = subText ? 'bold 58px sans-serif' : 'bold 74px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 256, subText ? 64 : 84);
        if (subText) {
          ctx.font = 'bold 28px sans-serif';
          ctx.fillText(subText, 256, 122);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      };

      // 1) Main Podium (1F-2F) + White Horizontal Cladding Mid-Tower
      const podiumH = 8.4;
      const towerH = Math.max(26, (sH || 40) - podiumH);
      const podiumGeo = new THREE.ExtrudeGeometry(makeScaledSogoShape(0.99), { depth: podiumH + 4, bevelEnabled: false, curveSegments: 2 });
      podiumGeo.rotateX(-Math.PI / 2);
      podiumGeo.translate(0, sBaseY - 4, 0);
      sogoGrp.add(new THREE.Mesh(podiumGeo, sogoWhiteAluMat));

      const towerGeo = new THREE.ExtrudeGeometry(makeScaledSogoShape(0.955), { depth: towerH, bevelEnabled: false, curveSegments: 2 });
      towerGeo.rotateX(-Math.PI / 2);
      towerGeo.translate(0, sBaseY + podiumH, 0);
      sogoGrp.add(new THREE.Mesh(towerGeo, sogoFacadeMat));

      // White horizontal parapet cornice band
      const corniceGeo = new THREE.ExtrudeGeometry(makeScaledSogoShape(0.985), { depth: 1.8, bevelEnabled: false, curveSegments: 2 });
      corniceGeo.rotateX(-Math.PI / 2);
      corniceGeo.translate(0, sBaseY + podiumH + towerH - 0.2, 0);
      sogoGrp.add(new THREE.Mesh(corniceGeo, sogoWhiteAluMat));

      // Front orientation along 元化路
      const fdx = -645.1 - (-604.9), fdz = -298.8 - (-312.2);
      const flen = Math.hypot(fdx, fdz);
      const fnx = -fdz / flen, fnz = fdx / flen; // Outward normal toward 元化路
      const sogoYaw = Math.atan2(fnx, fnz);
      const frontMidX = -625.0, frontMidZ = -305.5;
      const roofY = sBaseY + podiumH + towerH + 1.6;

      // 2) Rooftop features (matching aerial photos, simplified rooftop MEP)
      const sogoRoofGrp = new THREE.Group();
      sogoRoofGrp.position.set(sSt.cx, roofY, sSt.cz);
      sogoRoofGrp.rotation.y = sogoYaw;

      // Rear stepped terraced upper tower rising behind the front podium
      const rearTier1 = new THREE.Mesh(new THREE.BoxGeometry(32, 8.5, 18), sogoFacadeMat);
      rearTier1.position.set(0, 4.25, -13);
      const rearTier2 = new THREE.Mesh(new THREE.BoxGeometry(24, 5.2, 13), sogoWhiteAluMat);
      rearTier2.position.set(0, 11.1, -14.5);
      const simpleMechBox = new THREE.Mesh(new THREE.BoxGeometry(10, 3.2, 6.5), sogoWhiteAluMat);
      simpleMechBox.position.set(-5, 15.2, -15);
      // Curved white cylindrical corner drum tower on front-left roof corner
      const cornerDrum = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 5.5, 20), sogoWhiteAluMat);
      cornerDrum.position.set(-15.5, 2.75, 8.5);
      // Front podium rooftop red basketball court + white markings + green translucent skylight
      const courtBase = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.22, 9.6), sogoBrickMat);
      courtBase.position.set(2.5, 0.14, 7.5);
      const courtLineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
      const midLine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.25, 9.2), courtLineMat);
      midLine.position.set(2.5, 0.16, 7.5);
      const centerRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.08, 6, 20), courtLineMat);
      centerRing.rotation.x = Math.PI / 2;
      centerRing.position.set(2.5, 0.27, 7.5);
      for (const hSide of [-1, 1]) {
        const hPole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.8, 6), sogoDarkMetalMat);
        hPole.position.set(2.5 + hSide * 7.2, 1.4, 7.5);
        const hBoard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 1.5), courtLineMat);
        hBoard.position.set(2.5 + hSide * 6.9, 2.55, 7.5);
        sogoRoofGrp.add(hPole, hBoard);
      }
      const skylight = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 11.0, 14, 1, false, 0, Math.PI), sogoGreenSkylightMat);
      skylight.rotation.z = Math.PI / 2;
      skylight.position.set(14.0, 0.4, 2.5);
      sogoRoofGrp.add(rearTier1, rearTier2, simpleMechBox, cornerDrum, courtBase, midLine, centerRing, skylight);
      sogoGrp.add(sogoRoofGrp);

      // 3) Front Plaza, Curved Facade Accent, Giant Gold "遠東SOGO", Flanking Red Emblems, Terracotta Pillars, Street Lamps & Trees
      const sogoFrontGrp = new THREE.Group();
      sogoFrontGrp.position.set(frontMidX + fnx * 1.4, sBaseY, frontMidZ + fnz * 1.4);
      sogoFrontGrp.rotation.y = sogoYaw;

      // Brick-red pedestrian plaza (紅磚人行廣場)
      const plazaMat = new THREE.MeshStandardMaterial({ color: 0xa6503e, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const plazaSlab = new THREE.Mesh(new THREE.BoxGeometry(50, 0.36, 13.5), plazaMat);
      plazaSlab.position.set(0, 0.44, 5.2);
      sogoFrontGrp.add(plazaSlab);

      // Curved white aluminum upper facade belly + ribbon windows on front
      const curvedBelly = new THREE.Mesh(
        new THREE.CylinderGeometry(28, 28, towerH - 2, 24, 1, true, -0.34, 0.68),
        sogoFacadeMat
      );
      curvedBelly.position.set(0, podiumH + towerH * 0.5, -24.5);
      sogoFrontGrp.add(curvedBelly);

      // Slatted metal colonnade ceiling (二樓騎樓金屬格柵天花板) + White fascia header
      const canopySlab = new THREE.Mesh(new THREE.BoxGeometry(44, 1.15, 6.2), sogoWhiteAluMat);
      canopySlab.position.set(0, podiumH + 0.15, 2.6);
      sogoFrontGrp.add(canopySlab);
      const slatMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.45, metalness: 0.4 });
      for (let sx = -19; sx <= 19; sx += 2.2) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 5.8), slatMat);
        slat.position.set(sx, podiumH - 0.45, 2.6);
        sogoFrontGrp.add(slat);
      }

      // Warm terracotta/brown cylindrical 1F colonnade pillars (紅褐圓形騎樓大柱)
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue; // Keep main glass entrance & Small World Clock wide open!
        const px = i * 6.4;
        const colBase = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.88, 0.75, 16), sogoDarkMetalMat);
        colBase.position.set(px, 0.88, 4.9);
        const colShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, podiumH - 1.1, 18), sogoTerracottaMat);
        colShaft.position.set(px, podiumH * 0.5 + 0.2, 4.9);
        const colCap = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.70, 0.42, 16), sogoWhiteAluMat);
        colCap.position.set(px, podiumH - 0.55, 4.9);
        sogoFrontGrp.add(colBase, colShaft, colCap);
      }

      // 1F Main Glass Entrance Doors (直接位於小小世界鐘下方)
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 0.32), sogoDarkMetalMat);
      doorFrame.position.set(0, 2.4, 0.42);
      const doorGlassL = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.25, 0.12), sogoGlassMat);
      doorGlassL.position.set(-1.65, 2.35, 0.48);
      const doorGlassR = doorGlassL.clone();
      doorGlassR.position.x = 1.65;
      const warmEntryLight = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.12, 1.4), new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 1.1 }));
      warmEntryLight.position.set(0, 4.18, 1.1);
      sogoFrontGrp.add(doorFrame, doorGlassL, doorGlassR, warmEntryLight);

      // Giant Gold "遠東SOGO" Main Upper Facade Sign + Flanking Red Circular SOGO Emblems
      const goldSignTex = makeSogoSignTex('遠東 SOGO', '#1b3a4b', '#f4c855', 'FAR EASTERN SOGO');
      const goldSignMat = new THREE.MeshStandardMaterial({ map: goldSignTex, roughness: 0.28, metalness: 0.55, emissive: 0x5c3d06, emissiveIntensity: 0.35 });
      const mainUpperSign = new THREE.Mesh(new THREE.BoxGeometry(16.5, 4.6, 0.55), goldSignMat);
      mainUpperSign.position.set(0, podiumH + towerH - 5.2, 3.3);
      const goldBorder = new THREE.Mesh(new THREE.BoxGeometry(17.1, 5.1, 0.35), sogoGoldMat);
      goldBorder.position.set(0, podiumH + towerH - 5.2, 3.05);
      sogoFrontGrp.add(goldBorder, mainUpperSign);

      // Flanking Red Circular SOGO Emblems (左右紅色圓形 SOGO 徽章)
      const makeRedEmblem = (xPos, yPos, zPos, rad) => {
        const eg = new THREE.Group();
        eg.position.set(xPos, yPos, zPos);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.32, 24), sogoRedEmblemMat);
        disc.rotation.x = Math.PI / 2;
        const innerRing = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.62, rad * 0.13, 8, 24), sogoWhiteAluMat);
        innerRing.position.z = 0.18;
        const slash = new THREE.Mesh(new THREE.BoxGeometry(rad * 1.1, rad * 0.22, 0.14), sogoWhiteAluMat);
        slash.rotation.z = 0.42;
        slash.position.z = 0.20;
        eg.add(disc, innerRing, slash);
        return eg;
      };
      sogoFrontGrp.add(
        makeRedEmblem(-11.8, podiumH + towerH - 5.2, 3.2, 2.35),
        makeRedEmblem(11.8, podiumH + towerH - 5.2, 3.2, 2.35),
        makeRedEmblem(-13.5, podiumH + 0.15, 5.85, 1.05),
        makeRedEmblem(13.5, podiumH + 0.15, 5.85, 1.05)
      );

      // Multi-globe plaza street lamps (多球造型路燈) & lush street trees along 元化路
      const globeMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfef08a, emissiveIntensity: 0.95 });
      const sTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
      const sLeafMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.82 });
      for (const lx of [-18.5, -9.8, 9.8, 18.5]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 5.2, 8), sogoDarkMetalMat);
        pole.position.set(lx, 3.1, 9.8);
        sogoFrontGrp.add(pole);
        for (const [gx, gy, gz] of [[0, 5.85, 0], [-0.48, 5.45, 0], [0.48, 5.45, 0], [0, 5.45, 0.48]]) {
          const gl = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), globeMat);
          gl.position.set(lx + gx, gy, 9.8 + gz);
          sogoFrontGrp.add(gl);
        }
      }
      for (const tx of [-21.5, -14.2, 14.2, 21.5]) {
        const planter = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 2.1), sogoTerracottaMat);
        planter.position.set(tx, 0.85, 10.6);
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.1, 8), sTrunkMat);
        tr.position.set(tx, 2.55, 10.6);
        const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 1), sLeafMat);
        cr.position.set(tx, 4.7, 10.6);
        sogoFrontGrp.add(planter, tr, cr);
      }

      // ══════════════════════════════════════════════════════════════════════
      // 中壢 SOGO 小小世界鐘 (Mounted directly above 1F main glass entrance!)
      // ══════════════════════════════════════════════════════════════════════
      const clockGrp = new THREE.Group();
      clockGrp.position.set(0, 5.95, 1.35);

      const cPastelWhite = new THREE.MeshStandardMaterial({ color: 0xfdfbf7, roughness: 0.38 });
      const cMint = new THREE.MeshStandardMaterial({ color: 0x99f6e4, roughness: 0.42 });
      const cPink = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.42 });
      const cBlue = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.40 });
      const cLav = new THREE.MeshStandardMaterial({ color: 0xc4b5fd, roughness: 0.42 });
      const cGold = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.72, emissive: 0x78350f, emissiveIntensity: 0.22 });
      const cYellow = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.36 });

      // Main Mary Blair pastel geometric facade backing
      const clockBack = new THREE.Mesh(new THREE.BoxGeometry(9.2, 3.0, 0.52), cPastelWhite);
      clockGrp.add(clockBack);
      // Pastel geometric side panels framing the alcoves
      const panelDefs = [
        [-3.9, 0.8, 0.9, 0.9, cMint], [-3.9, -0.7, 0.9, 0.9, cPink],
        [3.9, 0.8, 0.9, 0.9, cLav],   [3.9, -0.7, 0.9, 0.9, cYellow],
        [0, -1.32, 9.3, 0.26, cGold], [0, 1.48, 9.3, 0.22, cGold]
      ];
      for (const [px, py, pw, ph, pm] of panelDefs) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.58), pm);
        p.position.set(px, py, 0.03);
        clockGrp.add(p);
      }

      // 12 Colorful Castle Towers / Spires crowning the top (Eiffel Tower, Chevron Blue Roof, Windmill, Onion Domes, Leaning Tower)
      const spireColors = [cPink, cBlue, cMint, cYellow, cLav, cGold, cGold, cPink, cMint, cBlue, cYellow, cLav];
      for (let i = 0; i < 12; i++) {
        const sx = -4.05 + i * 0.735;
        const tH = (i === 5 || i === 6) ? 1.05 : 0.62 + (i % 3) * 0.22;
        const spire = new THREE.Group();
        spire.position.set(sx, 1.56, 0.08);
        if (i === 1) {
          // Eiffel Tower lattice spire
          const eif = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.25, 4), cGold);
          eif.position.y = 0.62;
          spire.add(eif);
        } else if (i === 3) {
          // Dutch Windmill with rotating cross blades
          const mill = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.82, 8), cPink);
          mill.position.y = 0.41;
          const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.04), cGold);
          b1.position.set(0, 0.62, 0.18); b1.rotation.z = 0.4;
          const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.68, 0.04), cGold);
          b2.position.set(0, 0.62, 0.18); b2.rotation.z = 0.4;
          spire.add(mill, b1, b2);
        } else if (i === 5 || i === 6) {
          // Center royal blue chevron gable roof above pink "12"
          const gable = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 4), cBlue);
          gable.rotation.y = Math.PI / 4;
          gable.position.y = 0.48;
          spire.add(gable);
        } else if (i === 9) {
          // Leaning Tower of Pisa
          const pisa = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.95, 10), cPastelWhite);
          pisa.position.y = 0.47;
          pisa.rotation.z = -0.14;
          spire.add(pisa);
        } else {
          // Whimsical castle turret + onion dome / pointed finial
          const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.20, tH, 8), spireColors[i]);
          base.position.y = tH * 0.5;
          const dome = (i % 2 === 0)
            ? new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 10), cGold)
            : new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.46, 8), spireColors[(i + 3) % 12]);
          dome.position.y = tH + 0.18;
          spire.add(base, dome);
        }
        clockGrp.add(spire);
      }

      // Large Square Floral Sunburst Clock Face + Pink "12" (top) & Pink "6" (bottom)
      const faceTexC = document.createElement('canvas');
      faceTexC.width = 256; faceTexC.height = 256;
      const fctx = faceTexC.getContext('2d');
      fctx.fillStyle = '#fffbeb';
      fctx.fillRect(0, 0, 256, 256);
      // Gold sunburst petals around clock face
      fctx.strokeStyle = '#f59e0b';
      fctx.lineWidth = 8;
      fctx.strokeRect(10, 10, 236, 236);
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        fctx.fillStyle = k % 2 === 0 ? '#f59e0b' : '#ec4899';
        fctx.beginPath();
        fctx.arc(128 + Math.cos(ang) * 92, 128 + Math.sin(ang) * 92, k % 3 === 0 ? 11 : 6, 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.fillStyle = '#ec4899';
      fctx.font = 'bold 34px sans-serif';
      fctx.textAlign = 'center';
      fctx.textBaseline = 'middle';
      fctx.fillText('12', 128, 42);
      fctx.fillText('6', 128, 218);
      const faceTex = new THREE.CanvasTexture(faceTexC);
      faceTex.colorSpace = THREE.SRGBColorSpace;
      const clockFace = new THREE.Mesh(
        new THREE.BoxGeometry(2.15, 2.15, 0.24),
        new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.3, emissive: 0x451a03, emissiveIntensity: 0.18 })
      );
      clockFace.position.set(0, 0.02, 0.26);
      clockGrp.add(clockFace);

      // Golden animated clock hands (hour, minute, second)
      const handHourPivot = new THREE.Group();
      handHourPivot.position.set(0, 0.02, 0.42);
      const hMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.62, 0.04), cGold);
      hMesh.position.y = 0.26;
      handHourPivot.add(hMesh);

      const handMinPivot = new THREE.Group();
      handMinPivot.position.set(0, 0.02, 0.45);
      const mMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.86, 0.04), cGold);
      mMesh.position.y = 0.38;
      handMinPivot.add(mMesh);

      const handSecPivot = new THREE.Group();
      handSecPivot.position.set(0, 0.02, 0.48);
      const sMesh = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.92, 0.03), sogoRedEmblemMat);
      sMesh.position.y = 0.40;
      handSecPivot.add(sMesh);

      const centerPin = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.12, 12), cGold);
      centerPin.rotation.x = Math.PI / 2;
      centerPin.position.set(0, 0.02, 0.46);
      clockGrp.add(handHourPivot, handMinPivot, handSecPivot, centerPin);

      // 3×2 Recessed Golden Doll Alcoves on EACH side (12 Animated Multicultural Dolls!)
      const dollColors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0xa855f7, 0xec4899];
      const alcoveBackMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.5, emissive: 0x92400e, emissiveIntensity: 0.35 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xfde0c0, roughness: 0.7 });
      const clockDolls = [];
      let dollIdx = 0;
      for (const side of [-1, 1]) {
        for (let row = 0; row < 2; row++) {
          for (let col = 0; col < 3; col++) {
            const ax = side * (1.72 + col * 0.72);
            const ay = row === 0 ? 0.55 : -0.58;
            const alcove = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.88, 0.18), alcoveBackMat);
            alcove.position.set(ax, ay, 0.22);
            const frame = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.94, 0.08), cGold);
            frame.position.set(ax, ay, 0.18);
            clockGrp.add(frame, alcove);

            const dGrp = new THREE.Group();
            const baseY = ay - 0.16;
            dGrp.position.set(ax, baseY, 0.36);
            const dress = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 8), new THREE.MeshStandardMaterial({ color: dollColors[dollIdx % dollColors.length], roughness: 0.5 }));
            dress.position.y = 0.21;
            const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), skinMat);
            dHead.position.y = 0.52;
            const hat = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.16, 6), cGold);
            hat.position.y = 0.68;
            dGrp.add(dress, dHead, hat);
            clockGrp.add(dGrp);
            clockDolls.push({ grp: dGrp, baseY, phase: dollIdx * 0.55 });
            dollIdx++;
          }
        }
      }
      sogoClockRefs = { handHourPivot, handMinPivot, handSecPivot, clockDolls };
      sogoFrontGrp.add(clockGrp);
      register?.(clockGrp, 'sogo_small_world_clock', '遠東 SOGO 小小世界鐘', '中壢 SOGO 一樓騎樓正上方的經典「小小世界鐘」，包含 12 座童話城堡塔樓、太陽花鐘面與 12 位會唱歌跳舞的人偶！點擊立即啟動整點報時秀！');

      sogoGrp.add(sogoFrontGrp);
      worldGroup.add(sogoGrp);
      register?.(sogoGrp, 'landmark_sogo', '遠東 SOGO 中壢店', '元化路 357 號遠東 SOGO 中壢店，依實拍重建白色水平金屬帷幕、金色遠東 SOGO 大字、紅褐圓形騎樓柱、頂樓紅土籃球場與小小世界鐘！');

      // ══════════════════════════════════════════════════════════════════════
      // RIDEABLE VEHICLES v76:
      // 1) YouBike 2.0 (光明公園站 & 銀河廣場站 — 完整刷卡解鎖與自動還車柱！)
      // 2) 第一代 SYM JET SL 125（消光紫／煙燻紫 — 2.5~3倍車速＋三段調速！）
      // ══════════════════════════════════════════════════════════════════════
      const ybWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.14 });
      const ybYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.30, metalness: 0.12 });
      const ybOrangeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.16 });
      const ybBlackMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
      const ybChromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.86 });
      const ybBasketMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55, metalness: 0.35 });

      // Large yellow wrap-around rear mudguard texture with green "Ubike" smile graphic
      const makeYbFenderTex = () => {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, 256, 128);
        ctx.fillStyle = '#15803d';
        ctx.font = 'bold 44px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Ubike', 128, 62);
        // Iconic smile arc under Ubike
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(128, 54, 48, 0.22 * Math.PI, 0.78 * Math.PI);
        ctx.stroke();
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      };
      const ybFenderLogoMat = new THREE.MeshStandardMaterial({ map: makeYbFenderTex(), roughness: 0.32 });

      // Yellow solar on-board computer texture (solar strip, LCD, Sensor Zone, Red QR & Green IC buttons)
      const makeYouBikeUnitTex = () => {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 384;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, 256, 384);
        // Dark solar panel strip at top
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(20, 14, 216, 56);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        for (let sx = 44; sx < 230; sx += 24) { ctx.beginPath(); ctx.moveTo(sx, 14); ctx.lineTo(sx, 70); ctx.stroke(); }
        // Monochrome LCD display
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(26, 86, 204, 62);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 26px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('YouBike 2.0', 128, 124);
        // Red QR button & Green IC button
        ctx.fillStyle = '#dc2626'; ctx.fillRect(26, 162, 94, 48);
        ctx.fillStyle = '#16a34a'; ctx.fillRect(136, 162, 94, 48);
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 22px sans-serif';
        ctx.fillText('QR', 73, 194);
        ctx.fillText('IC 卡', 183, 194);
        // Sensor Zone box
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(26, 224, 204, 138);
        ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
        ctx.strokeRect(26, 224, 204, 138);
        ctx.fillStyle = '#1e293b'; ctx.font = 'bold 24px sans-serif';
        ctx.fillText('感應區', 128, 274);
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText('Sensor Zone', 128, 306);
        ctx.fillStyle = '#ea580c';
        ctx.fillText('按鍵後刷手機/悠遊卡', 128, 340);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      };
      const ybUnitMat = new THREE.MeshStandardMaterial({ map: makeYouBikeUnitTex(), roughness: 0.34, metalness: 0.14 });
      const ybBasketBadgeMat = new THREE.MeshStandardMaterial({ map: makeSogoSignTex('YouBike 2.0', '#facc15', '#1e293b', 'SMILE BIKE'), roughness: 0.34 });

      const buildYouBikeMesh = () => {
        const g = new THREE.Group();
        const wheelGeo = new THREE.TorusGeometry(0.32, 0.036, 10, 24);
        const rimGeo = new THREE.TorusGeometry(0.285, 0.014, 8, 24);
        const buildSpokedWheel = (zPos) => {
          const w = new THREE.Group();
          w.position.set(0, 0.35, zPos);
          const tire = new THREE.Mesh(wheelGeo, ybBlackMat);
          tire.rotation.y = Math.PI / 2;
          const rim = new THREE.Mesh(rimGeo, ybChromeMat);
          rim.rotation.y = Math.PI / 2;
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.085, 10), ybChromeMat);
          hub.rotation.z = Math.PI / 2;
          w.add(tire, rim, hub);
          for (let s = 0; s < 8; s++) {
            const spk = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.56, 4), ybChromeMat);
            spk.rotation.x = (s / 8) * Math.PI;
            w.add(spk);
          }
          return w;
        };
        const frontWheel = buildSpokedWheel(0.58);
        const rearWheel = buildSpokedWheel(-0.58);

        // Large bright-yellow wrap-around rear mudguard + green "Ubike" smile side panels
        const rearFender = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.032, 8, 20, Math.PI * 0.96), ybYellowMat);
        rearFender.rotation.y = Math.PI / 2;
        rearFender.position.set(0, 0.36, -0.58);
        const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.24, 0.44), ybFenderLogoMat);
        skirtL.position.set(-0.072, 0.44, -0.62);
        const skirtR = skirtL.clone();
        skirtR.position.x = 0.072;
        const frontFender = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.022, 6, 16, Math.PI * 0.72), ybWhiteMat);
        frontFender.rotation.y = Math.PI / 2;
        frontFender.rotation.z = -0.25;
        frontFender.position.set(0, 0.35, 0.58);

        // Pearl-white U-tube step-through frame
        const headTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.030, 0.42, 10), ybWhiteMat);
        headTube.position.set(0, 0.76, 0.42);
        headTube.rotation.x = -0.28;
        const downTube = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.034, 0.72, 10), ybWhiteMat);
        downTube.position.set(0, 0.48, 0.14);
        downTube.rotation.x = 1.15;
        const seatTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.62, 10), ybWhiteMat);
        seatTube.position.set(0, 0.64, -0.18);
        seatTube.rotation.x = -0.22;
        const stayL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.56, 6), ybWhiteMat);
        stayL.position.set(-0.06, 0.56, -0.40); stayL.rotation.x = 0.95;
        const stayR = stayL.clone(); stayR.position.x = 0.06;

        // Orange-gold chainguard (橘金色鏈條護蓋) + pedals
        const chainGuard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.56), ybOrangeMat);
        chainGuard.position.set(0.065, 0.34, -0.34);
        const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10), ybBlackMat);
        crank.rotation.z = Math.PI / 2; crank.position.set(0, 0.33, -0.12);
        const pedL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.08), ybBlackMat);
        pedL.position.set(-0.15, 0.24, -0.12);
        const pedR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.08), ybBlackMat);
        pedR.position.set(0.15, 0.42, -0.12);

        // Saddle
        const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 8), ybChromeMat);
        seatPost.position.set(0, 0.96, -0.24);
        const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.065, 0.26), ybBlackMat);
        saddle.position.set(0, 1.07, -0.24);

        // Steering group: forks, handlebars, grey slatted basket, yellow solar on-board computer + status LED!
        const steerGrp = new THREE.Group();
        steerGrp.position.set(0, 0.88, 0.38);
        const forkL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.013, 0.58, 6), ybWhiteMat);
        forkL.position.set(-0.062, -0.26, 0.12); forkL.rotation.x = -0.28;
        const forkR = forkL.clone(); forkR.position.x = 0.062;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8), ybChromeMat);
        stem.position.set(0, 0.10, -0.02);
        const hbar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.56, 8), ybChromeMat);
        hbar.rotation.z = Math.PI / 2; hbar.position.set(0, 0.20, -0.04);
        const gripL = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.13, 8), ybBlackMat);
        gripL.rotation.z = Math.PI / 2; gripL.position.set(-0.24, 0.20, -0.04);
        const gripR = gripL.clone(); gripR.position.x = 0.24;

        // Grey slatted front basket
        const basket = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 0.27), ybBasketMat);
        basket.position.set(0, 0.02, 0.22);
        const bBadge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.02), ybBasketBadgeMat);
        bBadge.position.set(0, 0.02, 0.36);

        // Yellow solar on-board computer (車機) + dynamic status LED (amber=locked, green=unlocked)
        const obc = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.21, 0.055), ybUnitMat);
        obc.position.set(0, 0.18, 0.07);
        obc.rotation.x = -0.35;
        const ledMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.4 });
        const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), ledMat);
        statusLed.position.set(0.055, 0.26, 0.095);

        steerGrp.add(forkL, forkR, stem, hbar, gripL, gripR, basket, bBadge, obc, statusLed);
        g.add(frontWheel, rearWheel, rearFender, skirtL, skirtR, frontFender, headTube, downTube, seatTube, stayL, stayR, chainGuard, crank, pedL, pedR, seatPost, saddle, steerGrp);
        g.userData.vehParts = { frontWheel, rearWheel, steerGrp, statusLedMat: ledMat };
        return g;
      };

      const buildYouBikeStation = (stationId, stationTitle, sx, sz, yaw) => {
        const baseY = getBankY(sx, sz) + 0.50;
        const stGrp = new THREE.Group();
        stGrp.position.set(sx, baseY, sz);
        stGrp.rotation.y = yaw;

        // 5 slanted white & orange-yellow YouBike 2.0 parking pillars (3 parked bikes + 2 empty docks for return!)
        for (let i = 0; i < 5; i++) {
          const lx = (i - 2) * 1.18;
          const dockGrp = new THREE.Group();
          dockGrp.position.set(lx, 0, 0);
          const dBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.36), ybBlackMat);
          dBase.position.y = 0.04;
          const dPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.86, 0.15), ybWhiteMat);
          dPost.position.set(0, 0.45, -0.06);
          dPost.rotation.x = 0.18;
          const dStripe = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.26, 0.16), ybOrangeMat);
          dStripe.position.set(0, 0.72, -0.02);
          dStripe.rotation.x = 0.18;
          const dSlot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.24), ybYellowMat);
          dSlot.position.set(0, 0.50, 0.09);
          dockGrp.add(dBase, dPost, dStripe, dSlot);
          stGrp.add(dockGrp);

          // Compute exact world coordinates of this parking dock for auto-return detection
          const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
          const dockWorldX = sx + lx * cosY + 0.78 * sinY;
          const dockWorldZ = sz - lx * sinY + 0.78 * cosY;
          const dockId = `dock_${stationId}_${i}`;
          const dockRec = {
            id: dockId,
            stationId,
            stationTitle,
            x: dockWorldX,
            z: dockWorldZ,
            y: baseY,
            yaw: yaw + Math.PI,
            occupiedBy: null
          };
          youbikeDocks.push(dockRec);

          // Park YouBike 2.0 on slots 0, 1, 2 (leave slots 3, 4 empty for convenient returning!)
          if (i < 3) {
            const bike = buildYouBikeMesh();
            bike.position.set(dockWorldX, baseY, dockWorldZ);
            bike.rotation.y = yaw + Math.PI;
            worldGroup.add(bike);
            const bid = `youbike_${stationId}_${i + 1}`;
            dockRec.occupiedBy = bid;
            rideables.set(bid, {
              id: bid,
              type: 'youbike',
              title: `YouBike 2.0（${stationTitle} #${i + 1}）`,
              mesh: bike,
              maxSpeed: 8.5,
              accel: 9.5,
              turnRate: 2.4,
              seatYOff: 1.05,
              eyeYOff: 1.62,
              speed: 0,
              locked: true,
              dockId,
              borrowing: false
            });
            register?.(bike, bid, `YouBike 2.0（${stationTitle} #${i + 1}）`, '點擊即可先跨坐上車！按下車機按鈕並用手機刷卡感應 1.5 秒即可解鎖騎乘，騎回任一空停車柱旁就會自動卡入還車！');
          }
        }

        // Station totem sign
        const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.35, 0.16), ybWhiteMat);
        signPost.position.set(-3.3, 1.18, -0.15);
        const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.56, 0.12), new THREE.MeshStandardMaterial({ map: makeSogoSignTex(stationTitle, '#facc15', '#1e293b', 'YouBike 2.0'), roughness: 0.35 }));
        signBoard.position.set(-3.3, 2.15, -0.12);
        stGrp.add(signPost, signBoard);
        worldGroup.add(stGrp);
      };

      // Station 1: 光明公園 YouBike 2.0 站
      buildYouBikeStation('guangming', '光明公園站', 97.5, -28.0, -Math.PI / 2);
      // Station 2: 銀河廣場 YouBike 2.0 站 (opposite SOGO across 元化路; no Galaxy Plaza building per user)
      buildYouBikeStation('galaxy', '銀河廣場站', frontMidX + fnx * 42.0, frontMidZ + fnz * 42.0, sogoYaw + Math.PI);

      // ══════════════════════════════════════════════════════════════════════
      // v77 SCULPTED 第一代 SYM JET SL 125（原廠消光煙燻紫）
      // 實車流線側身折線＋銳利雙鷹眼外露魚眼頭燈＋原廠左中右三區光感應全彩儀錶板！
      // ══════════════════════════════════════════════════════════════════════
      const makeJet1stGenDashTex = () => {
        // Authentic 1st-Gen SYM JET SL 125 3-Zone Instrument Cluster (Left indicators | Center circular full-color LCD | Right coolant temp bar)
        const c = document.createElement('canvas');
        c.width = 512; c.height = 224;
        const ctx = c.getContext('2d');
        // Smoked dark cluster bezel background
        ctx.fillStyle = '#070a12';
        ctx.fillRect(0, 0, 512, 224);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, 504, 216);

        // ── LEFT ZONE: Status Indicator Lights (方向燈 / 遠光 / ABS / EFI / 機油) ──
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(16, 22, 108, 180);
        // Left green turn arrow
        ctx.fillStyle = '#22c55e';
        ctx.beginPath(); ctx.moveTo(42, 48); ctx.lineTo(62, 36); ctx.lineTo(62, 60); ctx.closePath(); ctx.fill();
        // Blue high beam icon
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('HI-BEAM', 70, 86);
        // Amber ABS badge
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2;
        ctx.strokeRect(36, 100, 68, 24);
        ctx.font = 'bold 15px monospace';
        ctx.fillText('ABS', 70, 117);
        // EFI & OIL indicators
        ctx.fillStyle = '#64748b'; ctx.font = 'bold 13px monospace';
        ctx.fillText('EFI   OIL', 70, 154);
        ctx.fillStyle = '#38bdf8'; ctx.font = 'bold 13px sans-serif';
        ctx.fillText('Z.R.S.G', 70, 184);

        // ── CENTER ZONE: Circular High-Contrast Full-Color LCD Dial ──
        const cx = 256, cy = 112;
        ctx.fillStyle = '#0b1324';
        ctx.beginPath(); ctx.arc(cx, cy, 96, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(cx, cy, 96, 0, Math.PI * 2); ctx.stroke();
        // Sweeping colorful arc RPM tachometer (1k..11k RPM)
        for (let t = 0; t < 20; t++) {
          const ang = Math.PI * 0.80 + (t / 19) * Math.PI * 1.40;
          ctx.strokeStyle = t >= 16 ? '#ef4444' : t >= 12 ? '#facc15' : t >= 7 ? '#22d3ee' : '#38bdf8';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * 73, cy + Math.sin(ang) * 73);
          ctx.lineTo(cx + Math.cos(ang) * 89, cy + Math.sin(ang) * 89);
          ctx.stroke();
        }
        // Big crisp digital speed
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 54px monospace'; ctx.textAlign = 'center';
        ctx.fillText('00', cx, cy + 12);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText('km/h', cx, cy + 34);
        // Digital fuel bars & ODO / voltage at bottom of dial
        ctx.fillStyle = '#facc15'; ctx.font = 'bold 12px monospace';
        ctx.fillText('F █████ E', cx, cy + 58);
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 12px monospace';
        ctx.fillText('ODO 01288  12.8V', cx, cy + 78);

        // ── RIGHT ZONE: Vertical Coolant Temperature Gauge (水溫錶 C-H) + Light Sensor ──
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(388, 22, 108, 180);
        // Right green turn arrow
        ctx.fillStyle = '#22c55e';
        ctx.beginPath(); ctx.moveTo(470, 48); ctx.lineTo(450, 36); ctx.lineTo(450, 60); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ef4444'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center';
        ctx.fillText('H', 426, 46);
        // Segmented temperature bars
        for (let b = 0; b < 6; b++) {
          ctx.fillStyle = b >= 5 ? '#ef4444' : b >= 3 ? '#38bdf8' : '#22d3ee';
          ctx.fillRect(410, 152 - b * 18, 32, 12);
        }
        ctx.fillStyle = '#38bdf8'; ctx.fillText('C', 426, 184);
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 11px sans-serif';
        ctx.fillText('TEMP', 464, 118);

        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      };

      const jetPurpleMat = new THREE.MeshStandardMaterial({ color: 0x5c4478, roughness: 0.48, metalness: 0.28 }); // 原廠消光煙燻紫
      const jetPurpleDarkMat = new THREE.MeshStandardMaterial({ color: 0x3f2d57, roughness: 0.52, metalness: 0.26 });
      const jetGlossBlkMat = new THREE.MeshStandardMaterial({ color: 0x0d1016, roughness: 0.16, metalness: 0.52 });
      const jetMatteBlkMat = new THREE.MeshStandardMaterial({ color: 0x1c212a, roughness: 0.80, metalness: 0.14 });
      const jetCarbonMat = new THREE.MeshStandardMaterial({ color: 0x242a34, roughness: 0.38, metalness: 0.36 });
      const jetGoldMat = new THREE.MeshStandardMaterial({ color: 0xd9a83c, roughness: 0.24, metalness: 0.84 });
      const jetChromeMat = new THREE.MeshStandardMaterial({ color: 0xe5ecf4, roughness: 0.15, metalness: 0.92 });
      const jetProjectorGlassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdbf4ff, emissiveIntensity: 2.8, roughness: 0.05, metalness: 0.2 });
      const jetDrlMat = new THREE.MeshStandardMaterial({ color: 0xf0f9ff, emissive: 0xbae6fd, emissiveIntensity: 2.0 });
      const jetAmberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 1.5 });
      const jetTailRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.0 });
      const jetUsbBlueMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 2.2 });
      const jetSeatMat = new THREE.MeshStandardMaterial({ color: 0x181b22, roughness: 0.72 });
      const jetSeatStitchMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
      const jetDashMat = new THREE.MeshStandardMaterial({ map: makeJet1stGenDashTex(), roughness: 0.2, emissive: 0x0d2b45, emissiveIntensity: 0.55 });

      const buildJetSLMesh = () => {
        const g = new THREE.Group();

        // ── 1) 12-inch Sport Alloy Wheels (Split 5-spoke Y-rims, 260mm Front Wave Disc / 220mm Rear Disc) ──
        const buildScooterWheel = (zPos, isFront) => {
          const w = new THREE.Group();
          w.position.set(0, 0.27, zPos);
          const tire = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.058, 14, 28), jetMatteBlkMat);
          tire.rotation.y = Math.PI / 2;
          const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 10, 26), jetGlossBlkMat);
          rimOuter.rotation.y = Math.PI / 2;
          const rimStripe = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.005, 6, 26), jetPurpleMat);
          rimStripe.rotation.y = Math.PI / 2;
          const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.115, 14), jetGlossBlkMat);
          hub.rotation.z = Math.PI / 2;
          for (let s = 0; s < 5; s++) {
            const baseAng = (s / 5) * Math.PI * 2;
            for (const spread of [-0.14, 0.14]) {
              const spk = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.155, 0.016), jetGlossBlkMat);
              spk.rotation.x = baseAng + spread;
              spk.position.set(0, Math.cos(baseAng + spread) * 0.08, Math.sin(baseAng + spread) * 0.08);
              w.add(spk);
            }
          }
          const discR = isFront ? 0.132 : 0.112;
          const disc = new THREE.Mesh(new THREE.CylinderGeometry(discR, discR, 0.012, 20), jetChromeMat);
          disc.rotation.z = Math.PI / 2;
          disc.position.x = isFront ? 0.068 : -0.068;
          const discCarrier = new THREE.Mesh(new THREE.CylinderGeometry(discR * 0.56, discR * 0.56, 0.016, 12), jetGlossBlkMat);
          discCarrier.rotation.z = Math.PI / 2;
          discCarrier.position.x = isFront ? 0.068 : -0.068;
          w.add(tire, rimOuter, rimStripe, hub, disc, discCarrier);
          return w;
        };
        const frontWheel = buildScooterWheel(0.65, true);
        const rearWheel = buildScooterWheel(-0.63, false);

        // Front & Rear Brake Calipers + Telescopic Forks with Black Rubber Gaiters + Sleek Front Fender
        const fCaliper = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.095, 0.082), jetGoldMat);
        fCaliper.position.set(0.092, 0.28, 0.56);
        const rCaliper = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.075, 0.072), jetGoldMat);
        rCaliper.position.set(-0.088, 0.30, -0.57);
        const forkGrp = new THREE.Group();
        for (const fx of [-0.096, 0.096]) {
          const lowerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.32, 10), jetGlossBlkMat);
          lowerTube.position.set(fx, 0.36, 0.61); lowerTube.rotation.x = -0.34;
          const gaiter = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.033, 0.19, 10), jetMatteBlkMat);
          gaiter.position.set(fx, 0.55, 0.54); gaiter.rotation.x = -0.34;
          const refl = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.014, 10), jetAmberMat);
          refl.rotation.z = Math.PI / 2; refl.position.set(fx * 1.32, 0.35, 0.62);
          forkGrp.add(lowerTube, gaiter, refl);
        }
        // Sculpted curved aerodynamic front fender
        const frontFender = new THREE.Mesh(new THREE.TorusGeometry(0.258, 0.048, 10, 20, Math.PI * 0.58), jetGlossBlkMat);
        frontFender.rotation.y = Math.PI / 2; frontFender.rotation.z = -0.22;
        frontFender.scale.set(1.0, 1.0, 1.35);
        frontFender.position.set(0, 0.27, 0.65);

        // ── 2) Sculpted Aerodynamic Front Fairing + Aggressive V-Beak + BIG Twin Fish-Eye LED Headlights ──
        // Side-profile extruded swept front shield (sharp sports scooter silhouette, NOT a box!)
        const frontShape = new THREE.Shape();
        frontShape.moveTo(0.26, 0.32);   // bottom inner
        frontShape.lineTo(0.68, 0.44);   // lower chin spoiler
        frontShape.lineTo(0.84, 0.60);   // aggressive pointed V-beak tip
        frontShape.lineTo(0.66, 0.90);   // upper shield brow
        frontShape.lineTo(0.46, 0.94);   // top collar near steering stem
        frontShape.lineTo(0.32, 0.46);   // inner leg-shield curve
        frontShape.closePath();
        const frontExtrude = new THREE.ExtrudeGeometry(frontShape, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.038, bevelSegments: 3 });
        frontExtrude.rotateY(-Math.PI / 2);
        frontExtrude.translate(0.18, 0, 0);
        const noseSculpt = new THREE.Mesh(frontExtrude, jetPurpleMat);

        // Sleek angled side cheek fairings (車頭兩側空力折線翼板)
        for (const side of [-1, 1]) {
          const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 0.34), jetPurpleDarkMat);
          cheek.position.set(side * 0.225, 0.67, 0.56);
          cheek.rotation.set(-0.34, side * 0.24, side * 0.14);
          const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.26, 0.028), jetGoldMat);
          goldTrim.position.set(side * 0.21, 0.72, 0.72);
          goldTrim.rotation.set(-0.34, side * 0.28, side * 0.22);
          // Boomerang amber turn signals on upper front cheeks
          const turnSig = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.024, 0.042), jetAmberMat);
          turnSig.position.set(side * 0.195, 0.84, 0.67);
          turnSig.rotation.set(-0.2, side * 0.32, -side * 0.28);
          g.add(cheek, goldTrim, turnSig);
        }

        // Sharp Matte-Black V-Beak Center Mask + Recessed Twin Eagle-Eye Headlight Socket
        const vMask = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.16), jetGlossBlkMat);
        vMask.position.set(0, 0.62, 0.72);
        vMask.rotation.x = -0.32;
        const centerVDivider = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.34, 4), jetGlossBlkMat);
        centerVDivider.rotation.set(-Math.PI / 2 + 0.35, Math.PI / 4, 0);
        centerVDivider.position.set(0, 0.67, 0.79);
        g.add(vMask, centerVDivider);

        // BIG Iconic Twin Exposed Fish-Eye Projector LED Headlights ("雙魚眼鷹眼頭燈"!)
        for (const side of [-1, 1]) {
          const eyeGrp = new THREE.Group();
          eyeGrp.position.set(side * 0.112, 0.61, 0.765);
          eyeGrp.rotation.set(-0.14, side * 0.16, 0);
          // Deep dark bezel housing
          const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.076, 0.085, 18), jetGlossBlkMat);
          housing.rotation.x = Math.PI / 2;
          // Bright chrome projector shroud ring
          const chromeRing = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.009, 10, 22), jetChromeMat);
          chromeRing.position.z = 0.036;
          // Large bright convex fish-eye crystal projector lens!
          const fishEyeLens = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 16), jetProjectorGlassMat);
          fishEyeLens.scale.set(1, 1, 0.68);
          fishEyeLens.position.z = 0.034;
          // Sharp slanted LED eyebrow DRL above each fish-eye!
          const eyebrow = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.016, 0.022), jetDrlMat);
          eyebrow.position.set(side * 0.015, 0.068, 0.030);
          eyebrow.rotation.z = -side * 0.24;
          eyeGrp.add(housing, chromeRing, fishEyeLens, eyebrow);
          g.add(eyeGrp);
        }

        // Inner Leg Shield + Glove Pocket + Magnetic Ignition Lock (KEY INSERTED) + Glowing Blue USB QC 3.0 Port
        const innerShield = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.56, 0.10), jetMatteBlkMat);
        innerShield.position.set(0, 0.63, 0.35); innerShield.rotation.x = -0.22;
        const keyCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.032, 12), jetChromeMat);
        keyCylinder.rotation.x = Math.PI / 2; keyCylinder.position.set(0.115, 0.74, 0.29);
        const keyBlade = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.045), jetChromeMat);
        keyBlade.position.set(0.115, 0.74, 0.26);
        const keyHead = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 0.014), jetGlossBlkMat);
        keyHead.position.set(0.115, 0.74, 0.235);
        const keyRing = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.003, 6, 12), jetGoldMat);
        keyRing.position.set(0.115, 0.715, 0.23);
        const usbPort = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 10), jetUsbBlueMat);
        usbPort.rotation.x = Math.PI / 2; usbPort.position.set(0.052, 0.74, 0.29);

        // ── 3) Sculpted Tapered Side Body Silhouette (ExtrudeGeometry) + Flat Footboard + Belly Pan ──
        const footboard = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.072, 0.48), jetMatteBlkMat);
        footboard.position.set(0, 0.30, 0.10);
        const bellyPan = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 0.74), jetGlossBlkMat);
        bellyPan.position.set(0, 0.23, -0.02);

        // Sleek upswept sports scooter rear side fairing silhouette
        const bodyShape = new THREE.Shape();
        bodyShape.moveTo(-0.08, 0.34);  // front floorboard transition
        bodyShape.lineTo(-0.14, 0.68);  // under-seat front
        bodyShape.lineTo(-0.78, 0.80);  // upswept sporty tail top
        bodyShape.lineTo(-0.90, 0.68);  // sharp tail tip
        bodyShape.lineTo(-0.62, 0.46);  // rear wheel arch cutout
        bodyShape.lineTo(-0.24, 0.34);  // mid lower edge
        bodyShape.closePath();
        const bodyExtrude = new THREE.ExtrudeGeometry(bodyShape, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.042, bevelSize: 0.032, bevelSegments: 3 });
        bodyExtrude.rotateY(-Math.PI / 2);
        bodyExtrude.translate(0.18, 0, 0);
        const bodySculpt = new THREE.Mesh(bodyExtrude, jetPurpleMat);

        // Side water-cooled radiator shroud (right) + CVT case & airbox (left) + Upswept sporty muffler
        const radShroud = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.21, 0.25), jetGlossBlkMat);
        radShroud.position.set(0.22, 0.43, -0.22);
        const cvtCase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.17, 0.56), jetMatteBlkMat);
        cvtCase.position.set(-0.18, 0.32, -0.44);
        const exBody = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.072, 0.56, 14), jetGlossBlkMat);
        exBody.rotation.x = Math.PI / 2 + 0.32; exBody.position.set(0.225, 0.39, -0.58);
        const exHeatShield = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.42), jetCarbonMat);
        exHeatShield.rotation.x = 0.32; exHeatShield.position.set(0.275, 0.40, -0.58);
        const exTip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.054, 0.08, 12), jetChromeMat);
        exTip.rotation.x = Math.PI / 2 + 0.32; exTip.position.set(0.225, 0.48, -0.85);
        for (const sx of [-0.145, 0.145]) {
          const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.30, 10), jetGoldMat);
          shock.position.set(sx, 0.45, -0.57); shock.rotation.x = 0.26;
          g.add(shock);
        }

        // ── 4) Contoured Stepped Two-Tone Seat + Split Rear Grab Rails + Iconic J-Shaped LED Taillight ──
        const seatFront = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.42), jetSeatMat);
        seatFront.position.set(0, 0.77, -0.22); seatFront.rotation.x = 0.08;
        const seatRear = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.38), jetSeatMat);
        seatRear.position.set(0, 0.84, -0.58); seatRear.rotation.x = 0.10;
        const seatStitch = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.016, 0.40), jetSeatStitchMat);
        seatStitch.position.set(0, 0.82, -0.22);
        for (const side of [-1, 1]) {
          const grab = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, 0.32), jetGlossBlkMat);
          grab.position.set(side * 0.18, 0.85, -0.74);
          grab.rotation.set(0.14, -side * 0.16, 0);
          g.add(grab);
        }
        const tailCenter = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.06), jetCarbonMat);
        tailCenter.position.set(0, 0.72, -0.89);
        for (const tx of [-0.12, 0.12]) {
          const jBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 0.05), jetTailRedMat);
          jBar.position.set(tx, 0.72, -0.90);
          const jHook = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.030, 0.05), jetTailRedMat);
          jHook.position.set(tx * 0.70, 0.66, -0.90);
          g.add(jBar, jHook);
        }
        const licensePlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.02), ybWhiteMat);
        licensePlate.position.set(0, 0.48, -0.93); licensePlate.rotation.x = 0.30;
        const centerStand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.04), jetMatteBlkMat);
        centerStand.position.set(0, 0.12, -0.22);

        // ── 5) Sculpted Handlebar Cowl + V-DRL + Authentic 1st-Gen 3-Zone Wide LCD Dashboard + Sport Mirrors ──
        const steerGrp = new THREE.Group();
        steerGrp.position.set(0, 0.96, 0.43);
        // Sleek swept handlebar cowl (angled sports visor, NOT a square block!)
        const cowlFront = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.22), jetPurpleMat);
        cowlFront.position.set(0, 0.05, 0.07); cowlFront.rotation.x = -0.32;
        const cowlVisor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.14), jetGlossBlkMat);
        cowlVisor.position.set(0, 0.12, 0.11); cowlVisor.rotation.x = -0.58;
        // V-shaped dotted LED DRL on handlebar cowl
        for (const side of [-1, 1]) {
          const drlArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.024), jetDrlMat);
          drlArm.position.set(side * 0.068, 0.08, 0.19);
          drlArm.rotation.set(-0.28, side * 0.22, side * 0.24);
          steerGrp.add(drlArm);
        }
        // Authentic wide 1st-Gen JET SL 125 3-Zone Dashboard Housing & Screen (facing rider!)
        const dashBezel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.115, 0.036), jetGlossBlkMat);
        dashBezel.position.set(0, 0.125, -0.02);
        dashBezel.rotation.x = -0.62;
        const dashScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.102), jetDashMat);
        dashScreen.position.set(0, 0.134, -0.035);
        dashScreen.rotation.set(-0.62 + Math.PI, 0, Math.PI); // Facing backward toward rider's eyes!
        const hbar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.68, 10), jetMatteBlkMat);
        hbar.rotation.z = Math.PI / 2; hbar.position.set(0, 0.05, -0.02);
        for (const side of [-1, 1]) {
          const swPod = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.062, 0.062), jetGlossBlkMat);
          swPod.position.set(side * 0.205, 0.05, -0.02);
          const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 10), jetMatteBlkMat);
          grip.rotation.z = Math.PI / 2; grip.position.set(side * 0.30, 0.05, -0.02);
          const lever = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.014, 0.022), jetChromeMat);
          lever.position.set(side * 0.28, 0.04, 0.042);
          const mStem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.24, 6), jetMatteBlkMat);
          mStem.position.set(side * 0.21, 0.19, 0.0); mStem.rotation.z = -side * 0.38;
          const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.065, 0.022), jetGlossBlkMat);
          mirror.position.set(side * 0.29, 0.29, 0.0); mirror.rotation.z = side * 0.12;
          steerGrp.add(swPod, grip, lever, mStem, mirror);
        }
        steerGrp.add(cowlFront, cowlVisor, dashBezel, dashScreen, hbar);

        g.add(
          frontWheel, rearWheel, fCaliper, rCaliper, forkGrp, frontFender,
          noseSculpt, innerShield, keyCylinder, keyBlade, keyHead, keyRing, usbPort,
          footboard, bellyPan, bodySculpt, radShroud, cvtCase, exBody, exHeatShield, exTip,
          seatFront, seatRear, seatStitch, tailCenter, licensePlate, centerStand, steerGrp
        );
        g.userData.vehParts = { frontWheel, rearWheel, steerGrp };
        return g;
      };

      const jetX = 37.5, jetZ = -33.2;
      const jetY = getBankY(jetX, jetZ) + 0.65;
      const jetSLMesh = buildJetSLMesh();
      jetSLMesh.position.set(jetX, jetY, jetZ);
      jetSLMesh.rotation.y = -Math.PI / 2;
      worldGroup.add(jetSLMesh);
      const jetInfo = {
        id: 'jet_sl_purple',
        type: 'scooter',
        title: 'SYM JET SL 第一代（消光紫）',
        mesh: jetSLMesh,
        gears: [
          { name: '1檔 市區', maxSpeed: 17.0, accel: 14.0 },
          { name: '2檔 巡航', maxSpeed: 23.0, accel: 18.0 },
          { name: '3檔 全速', maxSpeed: 25.5, accel: 22.0 }
        ],
        gearIndex: 1,
        maxSpeed: 23.0,
        accel: 18.0,
        turnRate: 2.15,
        seatYOff: 0.88,
        eyeYOff: 1.48,
        speed: 0
      };
      rideables.set('jet_sl_purple', jetInfo);
      register?.(jetSLMesh, 'jet_sl_purple', 'SYM JET SL 第一代（消光紫）', '停在光輝二街的消光煙燻紫第一代 SYM JET SL 125（雙魚眼 LED 頭燈＋三區全彩儀錶板）！上車可按 1/2/3 調速、空白鍵按喇叭！');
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

    // ── 6. Intersections: True Geometric Road-to-Road Intersection Solver (NEVER inside parks or river!) ──
    const segIntersect2D = (ax, az, bx, bz, cx, cz, dx, dz) => {
      const rX = bx - ax, rZ = bz - az;
      const sX = dx - cx, sZ = dz - cz;
      const denom = rX * sZ - rZ * sX;
      const lenR = Math.hypot(rX, rZ), lenS = Math.hypot(sX, sZ);
      if (lenR < 2 || lenS < 2) return null;
      // Require crossing angle >= ~28 degrees so parallel lanes don't falsely intersect
      if (Math.abs(denom) / (lenR * lenS) < 0.46) return null;
      const qpX = cx - ax, qpZ = cz - az;
      const t = (qpX * sZ - qpZ * sX) / denom;
      const u = (qpX * rZ - qpZ * rX) / denom;
      if (t < -0.02 || t > 1.02 || u < -0.02 || u > 1.02) return null;
      return {
        x: ax + t * rX,
        z: az + t * rZ,
        yaw: Math.atan2(rX, rZ)
      };
    };

    const rawCrossings = [];
    const majorSegs = roadSegmentsForIntersections.filter((r) => r.isMajor);
    const allCrossSegs = roadSegmentsForIntersections;
    for (let i = 0; i < majorSegs.length; i++) {
      const rA = majorSegs[i];
      for (let j = 0; j < allCrossSegs.length; j++) {
        const rB = allCrossSegs[j];
        if (rA === rB) continue;
        if (rA.name && rB.name && rA.name === rB.name) continue;
        for (let ia = 1; ia < rA.pts.length; ia++) {
          const [ax, az] = rA.pts[ia - 1], [bx, bz] = rA.pts[ia];
          for (let ib = 1; ib < rB.pts.length; ib++) {
            const [cx, cz] = rB.pts[ib - 1], [dx, dz] = rB.pts[ib];
            const hit = segIntersect2D(ax, az, bx, bz, cx, cz, dx, dz);
            if (!hit) continue;
            // Strictly reject any point inside parks, river, or community courtyard
            if (isInsideAnyPark(hit.x, hit.z)) continue;
            if (distToRiver(hit.x, hit.z) < 22) continue;
            if (hit.x > -20 && hit.x < 80 && hit.z > -28 && hit.z < 30) continue;
            // Keep within playable map core
            if (Math.abs(hit.x) > 950 || Math.abs(hit.z) > 950) continue;
            rawCrossings.push({
              x: hit.x,
              z: hit.z,
              yaw: hit.yaw,
              roadW: Math.max(rA.roadW, rB.roadW),
              roadYOff: Math.max(rA.roadYOff, rB.roadYOff),
              score: (rA.isMajor ? 2 : 1) + (rB.isMajor ? 2 : 1) + (rA.roadW + rB.roadW) * 0.1
            });
          }
        }
      }
    }
    rawCrossings.sort((a, b) => b.score - a.score);
    const intersections = [];
    for (const c of rawCrossings) {
      if (intersections.some((e) => Math.hypot(e.x - c.x, e.z - c.z) < 42)) continue;
      intersections.push(c);
      if (intersections.length >= 14) break;
    }
    const interAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0x414854,
      roughness: 0.90,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5
    });
    const interWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.72,
      emissive: 0x1e293b,
      emissiveIntensity: 0.10,
      polygonOffset: true,
      polygonOffsetFactor: -7,
      polygonOffsetUnits: -7
    });
    const rampStoneMat = new THREE.MeshStandardMaterial({
      color: 0xbcb6aa,
      roughness: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    const tactileMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6
    });

    intersections.forEach((inter, idx) => {
      const { x: ix, z: iz, yaw: iYaw, roadW: iRW, roadYOff: iYOff } = inter;
      const padHalf = Math.max(6.2, Math.min(8.6, iRW * 0.56));
      const baseY = sampleRoadTopY(ix, iz, Math.cos(iYaw), -Math.sin(iYaw), padHalf, getBankY) + iYOff - 0.14;
      const interGrp = new THREE.Group();
      interGrp.position.set(ix, baseY, iz);
      interGrp.rotation.y = iYaw;

      // 1) Clean empty asphalt intersection box (masks overlapping road lane lines in the center)
      const centerPad = new THREE.Mesh(new THREE.BoxGeometry(padHalf * 2, 0.10, padHalf * 2), interAsphaltMat);
      centerPad.position.set(0, 0.14, 0);
      interGrp.add(centerPad);

      // 2) Zebra crosswalks (斑馬線) + Stop lines (停止線) aligned with the real road axes!
      const cwDist = padHalf + 1.85;
      const approaches = [
        { x: 0, z: cwDist, rot: 0, stopSign: 1 },
        { x: 0, z: -cwDist, rot: Math.PI, stopSign: 1 },
        { x: cwDist, z: 0, rot: Math.PI / 2, stopSign: 1 },
        { x: -cwDist, z: 0, rot: -Math.PI / 2, stopSign: 1 }
      ];
      for (const ap of approaches) {
        // Double-check each crosswalk center doesn't poke into a park
        const wx = ix + ap.x * Math.cos(iYaw) + ap.z * Math.sin(iYaw);
        const wz = iz - ap.x * Math.sin(iYaw) + ap.z * Math.cos(iYaw);
        if (isInsideAnyPark(wx, wz)) continue;
        const apGrp = new THREE.Group();
        apGrp.position.set(ap.x, 0.21, ap.z);
        apGrp.rotation.y = ap.rot;
        const stripeCount = padHalf > 7.4 ? 3 : 2;
        for (let s = -stripeCount; s <= stripeCount; s++) {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 2.8), interWhiteMat);
          stripe.position.set(s * 1.42, 0, 0);
          apGrp.add(stripe);
        }
        const stopLine = new THREE.Mesh(new THREE.BoxGeometry(Math.min(5.4, padHalf * 0.65), 0.03, 0.46), interWhiteMat);
        stopLine.position.set(padHalf * 0.34, 0, 2.45 * ap.stopSign);
        apGrp.add(stopLine);
        interGrp.add(apGrp);
      }

      // 3) Recessed sloped pedestrian curb ramps (凹進去斜坡 + 導盲磚) at sidewalk corners
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const rampZ = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 1.8), rampStoneMat);
          rampZ.position.set(sx * (padHalf + 0.9), 0.23, sz * (cwDist + 0.8));
          rampZ.rotation.x = sz * 0.09;
          const tactZ = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 0.32), tactileMat);
          tactZ.position.set(sx * (padHalf + 0.9), 0.21, sz * (cwDist + 0.05));
          interGrp.add(rampZ, tactZ);
        }
      }

      // 4) Dual diagonal Traffic Lights (號誌桿) cleanly placed on opposite sidewalk corners!
      const tlOff = padHalf + 2.1;
      for (const [csx, csz, extraRot] of [[1, 1, Math.PI], [-1, -1, 0]]) {
        const tl = makeTrafficLightMesh();
        tl.position.set(csx * tlOff, 0.16, csz * tlOff);
        tl.rotation.y = extraRot + (idx % 2) * (Math.PI / 2);
        interGrp.add(tl);
        trafficLights.push({ mats: tl.userData.mats, phaseOffset: idx * 3.2 });
      }
      worldGroup.add(interGrp);
    });

    // ── 7. Animated Cars, Scooters, Pedestrians & 光明公園 Visitors ─────
    const validPaths = driveablePaths
      .map((item) => {
        const segLens = [];
        let totalLen = 0;
        for (let i = 1; i < item.pts.length; i++) {
          const l = Math.hypot(item.pts[i][0] - item.pts[i - 1][0], item.pts[i][1] - item.pts[i - 1][1]);
          segLens.push(l);
          totalLen += l;
        }
        return { pts: item.pts, segLens, totalLen, roadW: item.roadW || 8.0, roadYOff: item.roadYOff || 0.66 };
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

    const shirtPalette = [0xf43f5e, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0xf8fafc, 0x14b8a6];
    const [parkCX, parkCZ] = toWorldPt([20, 130]);
    for (let i = 0; i < 12; i++) {
      const person = makePersonMesh(shirtPalette[i % shirtPalette.length]);
      npcGroup.add(person);
      movingPeople.push({
        mesh: person,
        cx: parkCX + (rand() - 0.5) * 110,
        cz: parkCZ + (rand() - 0.5) * 110,
        rx: 5 + rand() * 14,
        rz: 5 + rand() * 14,
        angle: rand() * Math.PI * 2,
        speed: 0.25 + rand() * 0.35,
        phase: rand() * 10
      });
    }
    const strollOld = [
      [15, 42], [-30, 46], [70, 36], [10, -90], [60, -95],
      [-55, -85], [-40, 10], [45, -15], [-90, 55], [140, -135]
    ];
    const isPointBlockedByBldg = (x, z) => {
      // Community buildings (north & south)
      if (x > -14 && x < 78 && z > -29.5 && z < 32) return true;
      for (const b of bldgBoxes) {
        if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true;
      }
      return false;
    };

    strollOld.forEach((pt, i) => {
      const [sx, sz] = toWorldPt(pt);
      if (isPointBlockedByBldg(sx, sz)) return;
      const person = makePersonMesh(shirtPalette[(i + 3) % shirtPalette.length], 0x475569);
      npcGroup.add(person);
      movingPeople.push({
        mesh: person,
        cx: sx,
        cz: sz,
        rx: 2 + rand() * 3.5,
        rz: 7 + rand() * 9,
        angle: rand() * Math.PI * 2,
        speed: 0.22 + rand() * 0.22,
        phase: rand() * 10,
        lastSafeX: sx,
        lastSafeZ: sz
      });
    });

    // ── 7B. Cute Roaming Dogs & Cats (柴犬 / 紅貴賓 / 米克斯 / 橘貓 / 三花 / 黑貓) ──
    const makeCuteDogMesh = (breed) => {
      const g = new THREE.Group();
      const palettes = {
        shiba:  { fur: 0xd98a3c, belly: 0xf7e7ce, ear: 0xc27029, collar: 0xdc2626 },
        poodle: { fur: 0xa65b33, belly: 0xb86c43, ear: 0x8a4724, collar: 0x38bdf8 },
        mix:    { fur: 0x4a3f35, belly: 0xd6c7b2, ear: 0x2c251f, collar: 0x22c55e }
      };
      const pal = palettes[breed] || palettes.shiba;
      const furMat = new THREE.MeshStandardMaterial({ color: pal.fur, roughness: 0.85 });
      const bellyMat = new THREE.MeshStandardMaterial({ color: pal.belly, roughness: 0.88 });
      const earMat = new THREE.MeshStandardMaterial({ color: pal.ear, roughness: 0.85 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3 });
      const collarMat = new THREE.MeshStandardMaterial({ color: pal.collar, roughness: 0.5 });

      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.34, 6, 10), furMat);
      torso.rotation.x = Math.PI / 2;
      torso.position.set(0, 0.32, 0);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.145, 8, 8), bellyMat);
      belly.scale.set(0.95, 0.72, 1.55);
      belly.position.set(0, 0.26, 0.02);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.024, 6, 12), collarMat);
      collar.rotation.x = Math.PI / 2.4;
      collar.position.set(0, 0.42, 0.22);

      const head = new THREE.Group();
      head.position.set(0, 0.48, 0.30);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 10), furMat);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, 0.13), bellyMat);
      snout.position.set(0, -0.03, 0.12);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), darkMat);
      nose.position.set(0, -0.01, 0.19);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), darkMat);
      eyeL.position.set(-0.055, 0.03, 0.12);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.055;
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.12, 5), earMat);
      earL.position.set(-0.085, 0.13, -0.02);
      earL.rotation.z = 0.25;
      const earR = earL.clone(); earR.position.x = 0.085; earR.rotation.z = -0.25;
      head.add(skull, snout, nose, eyeL, eyeR, earL, earR);

      const tail = new THREE.Group();
      tail.position.set(0, 0.40, -0.26);
      const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.16, 4, 8), furMat);
      tailMesh.position.set(0, 0.09, -0.04);
      tailMesh.rotation.x = -0.55;
      tail.add(tailMesh);

      const legGeo = new THREE.CylinderGeometry(0.036, 0.030, 0.24, 6);
      const legFL = new THREE.Mesh(legGeo, bellyMat); legFL.position.set(-0.09, 0.13, 0.18);
      const legFR = new THREE.Mesh(legGeo, bellyMat); legFR.position.set(0.09, 0.13, 0.18);
      const legBL = new THREE.Mesh(legGeo, furMat); legBL.position.set(-0.09, 0.13, -0.18);
      const legBR = new THREE.Mesh(legGeo, furMat); legBR.position.set(0.09, 0.13, -0.18);

      g.add(torso, belly, collar, head, tail, legFL, legFR, legBL, legBR);
      g.userData = { legFL, legFR, legBL, legBR, tail, head };
      return g;
    };

    const makeCuteCatMesh = (coat) => {
      const g = new THREE.Group();
      const coats = {
        orange: { fur: 0xea8b38, patch: 0xfff3e0, ear: 0xf4a261 },
        calico: { fur: 0xf8fafc, patch: 0xe67e22, ear: 0x1e293b },
        black:  { fur: 0x1e222b, patch: 0x334155, ear: 0x0f172a }
      };
      const pal = coats[coat] || coats.orange;
      const furMat = new THREE.MeshStandardMaterial({ color: pal.fur, roughness: 0.86 });
      const patchMat = new THREE.MeshStandardMaterial({ color: pal.patch, roughness: 0.88 });
      const earMat = new THREE.MeshStandardMaterial({ color: pal.ear, roughness: 0.86 });
      const eyeMat = new THREE.MeshStandardMaterial({ color: coat === 'black' ? 0xfacc15 : 0x22c55e, emissive: 0x14532d, emissiveIntensity: 0.25 });
      const noseMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.5 });

      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.28, 6, 10), furMat);
      torso.rotation.x = Math.PI / 2;
      torso.position.set(0, 0.24, 0);
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), patchMat);
      patch.position.set(0.03, 0.27, -0.02);

      const head = new THREE.Group();
      head.position.set(0, 0.36, 0.23);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), furMat);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), eyeMat);
      eyeL.position.set(-0.044, 0.02, 0.098);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.044;
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), noseMat);
      nose.position.set(0, -0.015, 0.112);
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.10, 4), earMat);
      earL.position.set(-0.068, 0.105, -0.01);
      earL.rotation.z = 0.18;
      const earR = earL.clone(); earR.position.x = 0.068; earR.rotation.z = -0.18;
      head.add(skull, eyeL, eyeR, nose, earL, earR);

      const tail = new THREE.Group();
      tail.position.set(0, 0.28, -0.21);
      const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.24, 4, 8), earMat);
      tailMesh.position.set(0, 0.14, -0.05);
      tailMesh.rotation.x = -0.32;
      tail.add(tailMesh);

      const legGeo = new THREE.CylinderGeometry(0.026, 0.022, 0.19, 6);
      const legFL = new THREE.Mesh(legGeo, patchMat); legFL.position.set(-0.065, 0.10, 0.14);
      const legFR = new THREE.Mesh(legGeo, patchMat); legFR.position.set(0.065, 0.10, 0.14);
      const legBL = new THREE.Mesh(legGeo, furMat); legBL.position.set(-0.065, 0.10, -0.14);
      const legBR = new THREE.Mesh(legGeo, furMat); legBR.position.set(0.065, 0.10, -0.14);

      g.add(torso, patch, head, tail, legFL, legFR, legBL, legBR);
      g.userData = { legFL, legFR, legBL, legBR, tail, head };
      return g;
    };

    const petDefs = [
      { kind: 'dog', style: 'shiba',  name: '散步柴犬（阿柴）',   cx: 26.0, cz: -34.5, rx: 10, rz: 1.6 },
      { kind: 'cat', style: 'orange', name: '巷口橘貓（阿橘）',   cx: 48.0, cz: -34.2, rx: 8,  rz: 1.4 },
      { kind: 'dog', style: 'poodle', name: '紅貴賓（奶茶）',     cx: parkCX - 18, cz: parkCZ + 12, rx: 9, rz: 7 },
      { kind: 'dog', style: 'mix',    name: '公園米克斯（小黑）', cx: parkCX + 22, cz: parkCZ - 16, rx: 11, rz: 8 },
      { kind: 'cat', style: 'calico', name: '三花貓（花花）',     cx: 92.0, cz: -26.0, rx: 5,  rz: 6 },
      { kind: 'cat', style: 'black',  name: '酷酷黑貓（煤球）',   cx: parkCX + 5, cz: parkCZ + 28, rx: 7, rz: 6 }
    ];
    petDefs.forEach((pd, idx) => {
      const petMesh = pd.kind === 'dog' ? makeCuteDogMesh(pd.style) : makeCuteCatMesh(pd.style);
      npcGroup.add(petMesh);
      const petId = `pet_${pd.kind}_${idx}`;
      register?.(petMesh, petId, pd.name, pd.kind === 'dog' ? '在中壢街區悠閒散步的可愛小狗，點牠會汪汪叫向你打招呼喔！' : '在路邊曬太陽散步的小貓咪，點牠會喵喵叫撒嬌喔！');
      movingPets.push({
        mesh: petMesh,
        kind: pd.kind,
        cx: pd.cx,
        cz: pd.cz,
        rx: pd.rx,
        rz: pd.rz,
        angle: rand() * Math.PI * 2,
        speed: pd.kind === 'dog' ? 0.34 + rand() * 0.22 : 0.22 + rand() * 0.16,
        phase: rand() * 10,
        lastSafeX: pd.cx,
        lastSafeZ: pd.cz
      });
    });

    // ── 8. Floating Landmark Labels (Transformed via toWorldPt!) ────────
    const pinDefs = [
      { label: '民權經典（住家）', pos: [4.5, 12], h: 58, bg: '#1e293b', ac: '#f5c542', raw: true },
      { label: '民權極景（南側社區）', pos: [42, -82], h: 58, bg: '#1e293b', ac: '#e2e8f0', raw: true },
      { label: '光明公園', pos: [15, 130], h: 18, bg: '#14532d', ac: '#86efac' },
      { label: '新明國小', pos: [355, -280], h: 24, bg: '#7c2d12', ac: '#fdba74', raw: true },
      { label: '老街溪', pos: [10, -135], h: 16, bg: '#0c4a6e', ac: '#7dd3fc' },
      { label: '古華花園飯店', pos: [-165, 50], h: 52, bg: '#451a03', ac: '#fbbf24' },
      { label: 'A22 老街溪站', pos: [245, -145], h: 26, bg: '#3b0764', ac: '#d8b4fe' },
      { label: '遠東 SOGO 中壢店', pos: [92, -595], h: 60, bg: '#7f1d1d', ac: '#fca5a5' },
      { label: '元化路267巷', pos: [-960, -420], h: 24, bg: '#1e3a8a', ac: '#93c5fd', raw: true },
      { label: '中壢國民運動中心', pos: [-55, 225], h: 24, bg: '#134e4a', ac: '#5eead4' }
    ];
    for (const pin of pinDefs) {
      const [px, pz] = pin.raw ? pin.pos : toWorldPt(pin.pos);
      const spr = createLandmarkSprite(pin.label, pin.bg, pin.ac);
      spr.position.set(px, getBankY(px, pz) + pin.h, pz);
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

  fetch('./assets/zhongli_neighborhood.json?v=66')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      setTimeout(() => {
        try {
          buildFromData(data);
        } catch (err) {
          console.error('[ZhongliNeighborhood] Failed to build scene:', err);
        }
      }, 80);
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
    toggleMainLobbyGate() {
      mainLobbyGateOpen = !mainLobbyGateOpen;
      window._mainLobbyGateOpen = mainLobbyGateOpen;
      return mainLobbyGateOpen;
    },
    isMainLobbyGateOpen() {
      return mainLobbyGateOpen;
    },
    notifyPlayerSatInLobby(seatX, seatZ, ctx = 'sitting') {
      // Auntie walks right over near the player's sofa (offset toward the lobby center so she doesn't clip!)
      auntieTargetX = Math.min(34.9, Math.max(32.2, seatX - 1.45));
      auntieTargetZ = seatZ + (seatZ < -17.5 ? 1.15 : -1.15);
      auntieChatting = true;
      auntieChatTimer = 14.0;
      const pool = AUNTIE_LINES_BY_CTX[ctx] || AUNTIE_LINES_BY_CTX.sitting;
      const line = pool[auntieLineIdx % pool.length];
      auntieLineIdx++;
      return line;
    },
    getNextAuntieLine(ctx = 'general') {
      const pool = AUNTIE_LINES_BY_CTX[ctx] || AUNTIE_LINES_BY_CTX.general;
      const line = pool[auntieLineIdx % pool.length];
      auntieLineIdx++;
      auntieChatting = true;
      auntieChatTimer = 10.0;
      return line;
    },
    getAuntieRpgScenario() {
      const sc = AUNTIE_RPG_SCENARIOS[auntieRpgIdx % AUNTIE_RPG_SCENARIOS.length];
      auntieRpgIdx++;
      auntieChatting = true;
      auntieChatTimer = 18.0;
      return sc;
    },
    getRideableById(id) {
      return rideables.get(id) || null;
    },
    getYouBikeDocks() {
      return youbikeDocks;
    },
    getNearestFreeDock(x, z, maxDist = 2.6) {
      let best = null, bestD = maxDist;
      for (const d of youbikeDocks) {
        if (d.occupiedBy) continue;
        const dist = Math.hypot(d.x - x, d.z - z);
        if (dist < bestD) { bestD = dist; best = d; }
      }
      return best;
    },
    isBlockedByBuilding(x, z) {
      if (x > -14 && x < 78 && z > -29.5 && z < 32) return true;
      for (const b of bldgBoxes) {
        if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true;
      }
      return false;
    },
    triggerSogoClockShow() {
      sogoClockShowTimer = 15.0;
    },
    update(dt, elapsed, cam) {
      if (cam) {
        skyDome.position.copy(cam.position);
      }
      if (sogoClockRefs) {
        const now = new Date();
        const secs = now.getSeconds() + now.getMilliseconds() * 0.001;
        const mins = now.getMinutes() + secs / 60;
        const hrs = (now.getHours() % 12) + mins / 60;
        sogoClockRefs.handHourPivot.rotation.z = -(hrs / 12) * Math.PI * 2;
        sogoClockRefs.handMinPivot.rotation.z = -(mins / 60) * Math.PI * 2;
        sogoClockRefs.handSecPivot.rotation.z = -(secs / 60) * Math.PI * 2;
        const celebrating = sogoClockShowTimer > 0;
        if (celebrating) sogoClockShowTimer = Math.max(0, sogoClockShowTimer - dt);
        for (const d of sogoClockRefs.clockDolls) {
          if (celebrating) {
            d.grp.position.y = d.baseY + Math.abs(Math.sin(elapsed * 6.5 + d.phase)) * 0.42;
            d.grp.rotation.y = Math.sin(elapsed * 4.5 + d.phase) * 0.85;
            d.grp.rotation.z = Math.sin(elapsed * 5.2 + d.phase) * 0.16;
          } else {
            d.grp.position.y = d.baseY + Math.sin(elapsed * 2.0 + d.phase) * 0.06;
            d.grp.rotation.y = Math.sin(elapsed * 1.4 + d.phase) * 0.25;
            d.grp.rotation.z = Math.sin(elapsed * 1.6 + d.phase) * 0.05;
          }
        }
      }
      if (lobbyAuntie) {
        if (auntieChatTimer > 0) {
          auntieChatTimer = Math.max(0, auntieChatTimer - dt);
          if (auntieChatTimer === 0) auntieChatting = false;
        }
        const tx = auntieChatting ? auntieTargetX : 33.4 + Math.sin(elapsed * 0.25) * 1.4;
        const tz = auntieChatting ? auntieTargetZ : -14.0 + Math.cos(elapsed * 0.20) * 1.6;
        const dx = tx - lobbyAuntie.position.x;
        const dz = tz - lobbyAuntie.position.z;
        const dist = Math.hypot(dx, dz);
        const { legL, legR, armR } = lobbyAuntie.userData || {};
        if (dist > 0.14) {
          const step = Math.min(dist, dt * 1.65);
          lobbyAuntie.position.x += (dx / dist) * step;
          lobbyAuntie.position.z += (dz / dist) * step;
          lobbyAuntie.rotation.y = Math.atan2(dx, dz);
          if (legL && legR) {
            const swing = Math.sin(elapsed * 7.5) * 0.35;
            legL.rotation.x = swing;
            legR.rotation.x = -swing;
          }
          if (armR) armR.rotation.x = -Math.sin(elapsed * 7.5) * 0.25;
        } else {
          if (legL && legR) { legL.rotation.x *= 0.85; legR.rotation.x *= 0.85; }
          if (auntieChatting) {
            // Turn toward the sofa lounge (+X) and wave warmly while chatting!
            lobbyAuntie.rotation.y = Math.atan2(36.8 - lobbyAuntie.position.x, -17.5 - lobbyAuntie.position.z);
            if (armR) {
              armR.rotation.x = -1.25;
              armR.rotation.z = Math.sin(elapsed * 8.0) * 0.32;
            }
          } else if (armR) {
            armR.rotation.x *= 0.85;
            armR.rotation.z *= 0.85;
          }
        }
      }
      if (mainLobbyGatePivotL && mainLobbyGatePivotR) {
        const targetAngle = mainLobbyGateOpen ? Math.PI * 0.5 : 0;
        mainLobbyGateAngle = THREE.MathUtils.lerp(mainLobbyGateAngle, targetAngle, Math.min(1, dt * 8));
        // Swing outward toward lobby interior (+Z) cleanly 90 degrees
        mainLobbyGatePivotL.rotation.y = -mainLobbyGateAngle;
        mainLobbyGatePivotR.rotation.y = mainLobbyGateAngle;
      }
      if (!loadedData || !dynamicEffectsEnabled) return;
      if (npcGroup.visible) {
        const isWallBlocked = (x, z) => {
          if (x > -14 && x < 78 && z > -29.5 && z < 32) return true;
          for (const b of bldgBoxes) {
            if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true;
          }
          return false;
        };
        for (const v of movingVehicles) {
          v.dist += v.speed * v.dir * dt;
          const s = samplePath(v.path, v.dist);
          const nx = -s.uz * v.laneOffset;
          const nz = s.ux * v.laneOffset;
          const vx = s.x + nx;
          const vz = s.z + nz;
          // Exact road surface top Y (never floats above or sinks into sloped roads!)
          const roadTopY = sampleRoadTopY(s.x, s.z, -s.uz, s.ux, (v.path.roadW || 8.0) * 0.5, getBankYRef) + (v.path.roadYOff || 0.66);
          v.mesh.position.set(vx, roadTopY + 0.02, vz);
          v.mesh.rotation.y = Math.atan2(s.ux * v.dir, s.uz * v.dir);
        }
        for (const p of movingPeople) {
          p.angle += p.speed * dt;
          let px = p.cx + Math.cos(p.angle) * p.rx;
          let pz = p.cz + Math.sin(p.angle) * p.rz;
          if (isWallBlocked(px, pz)) {
            p.speed = -p.speed;
            px = p.lastSafeX ?? p.cx;
            pz = p.lastSafeZ ?? p.cz;
          } else {
            p.lastSafeX = px;
            p.lastSafeZ = pz;
          }
          const vx = -Math.sin(p.angle) * p.rx * Math.sign(p.speed || 1);
          const vz = Math.cos(p.angle) * p.rz * Math.sign(p.speed || 1);
          const py = terrainQuery(px, pz) + 0.22;
          p.mesh.position.set(px, py, pz);
          p.mesh.rotation.y = Math.atan2(vx, vz);
          const sw = Math.sin(elapsed * 6.5 + p.phase) * 0.42;
          if (p.mesh.userData.legL) {
            p.mesh.userData.legL.rotation.x = sw;
            p.mesh.userData.legR.rotation.x = -sw;
          }
        }
        for (const pet of movingPets) {
          pet.angle += pet.speed * dt;
          let px = pet.cx + Math.cos(pet.angle) * pet.rx;
          let pz = pet.cz + Math.sin(pet.angle) * pet.rz;
          if (isWallBlocked(px, pz)) {
            pet.speed = -pet.speed;
            px = pet.lastSafeX ?? pet.cx;
            pz = pet.lastSafeZ ?? pet.cz;
          } else {
            pet.lastSafeX = px;
            pet.lastSafeZ = pz;
          }
          const vx = -Math.sin(pet.angle) * pet.rx * Math.sign(pet.speed || 1);
          const vz = Math.cos(pet.angle) * pet.rz * Math.sign(pet.speed || 1);
          const py = getBankYRef(px, pz) + (Math.abs(pz + 34.3) < 3.0 ? 0.50 : 0.14);
          pet.mesh.position.set(px, py, pz);
          pet.mesh.rotation.y = Math.atan2(vx, vz);
          const ud = pet.mesh.userData || {};
          const gait = Math.sin(elapsed * (pet.kind === 'dog' ? 9.5 : 7.0) + pet.phase);
          if (ud.legFL) {
            ud.legFL.rotation.x = gait * 0.45;
            ud.legBR.rotation.x = gait * 0.45;
            ud.legFR.rotation.x = -gait * 0.45;
            ud.legBL.rotation.x = -gait * 0.45;
          }
          if (ud.tail) ud.tail.rotation.z = Math.sin(elapsed * (pet.kind === 'dog' ? 11.0 : 3.5) + pet.phase) * 0.45;
          if (ud.head) ud.head.rotation.x = Math.sin(elapsed * 3.0 + pet.phase) * 0.08;
        }
      }
      for (const tl of trafficLights) {
        const c = (elapsed + tl.phaseOffset) % 13.5;
        tl.mats.rMat.emissiveIntensity = c < 6.0 ? 1.8 : 0.06;
        tl.mats.gMat.emissiveIntensity = (c >= 6.0 && c < 12.0) ? 1.8 : 0.06;
        tl.mats.yMat.emissiveIntensity = c >= 12.0 ? 1.8 : 0.06;
      }
      if (waterMaterial) {
        waterMaterial.emissiveIntensity = 0.20 + Math.sin(elapsed * 1.8) * 0.06;
      }
      if (waterFlowTex) {
        waterFlowTex.offset.y -= dt * 0.24;
        waterFlowTex.offset.x += dt * 0.05;
      }
    }
  };
}
