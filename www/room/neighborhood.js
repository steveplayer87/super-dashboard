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
  const AUNTIE_LINES = [
    '哎呀！回來啦～吃飽沒？剛看你那隻阿鵝胖嘟嘟的超可愛捏！',
    '你知不知道對面 SOGO 週年慶人超多，剛剛我去逛一圈腿都要斷了～',
    '這幾天中壢風有點大，出門記得多穿一件外套喔，不要著涼了！',
    '我們社區這個新大廳裝潢完真的很氣派對不對？坐這邊吹冷氣聊天最舒服了～',
    '等一下要不要去光明公園走走？老街溪旁邊傍晚散步很舒服喔！',
    '對了，剛剛管家說樓下信箱有你的包裹，記得去拿喔！'
  ];

  const movingVehicles = [];
  const movingPeople = [];
  const trafficLights = [];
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
      const distHome = Math.hypot(x - 14, z - 10);
      const blend = smoothstep(28, 65, distHome);
      return FLOOR_1F_Y - 0.16 + raw * 1.15 * blend;
    };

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
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3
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
      waterMaterial = new THREE.MeshStandardMaterial({
        color: 0x3b9ec9,
        roughness: 0.16,
        metalness: 0.22,
        transparent: true,
        opacity: 0.84,
        emissive: 0x0b344d,
        emissiveIntensity: 0.24
      });
      worldGroup.add(new THREE.Mesh(mergeGeometries(waterGeos, false), waterMaterial));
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
      const roadYOff = isYuanhua ? 0.74 : isMajor ? 0.66 : 0.50;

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
          if (seg.length >= 2) driveablePaths.push({ pts: seg, name: rName });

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
              const baseY = Math.max(getBankY(ax, az), getBankY(bx, bz)) + roadYOff + 0.16;
              const yaw = Math.atan2(dx, dz);
              for (const side of [-1, 1]) {
                const rx = mx + nx * halfW * side;
                const rz = mz + nz * halfW * side;
                const rail = new THREE.BoxGeometry(0.36, 1.12, len + 0.5);
                rail.rotateY(yaw);
                rail.translate(rx, baseY + 0.56, rz);
                bridgeRailGeos.push(prepForMerge(rail));
              }
              // Solid concrete bridge piers (橋墩) descending into 老街溪 riverbed!
              const pierH = 7.5;
              const pierCap = new THREE.Mesh(new THREE.BoxGeometry(roadW + swW * 2, 0.9, 1.8), pierMat);
              pierCap.rotation.y = yaw;
              pierCap.position.set(mx, baseY - 0.85, mz);
              worldGroup.add(pierCap);
              for (const pSide of [-4.6, 0, 4.6]) {
                const col = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.02, pierH, 10), pierMat);
                col.position.set(mx + nx * pSide, baseY - 0.85 - pierH * 0.5, mz + nz * pSide);
                worldGroup.add(col);
              }
            }
          }
        } else if (isMajor) {
          majorRoadGeos.push(prepForMerge(g));
          const lm = buildLaneDashGeo(seg, roadW, 0.28, roadYOff, getBankY, 0, false);
          if (lm) laneMarkGeos.push(prepForMerge(lm));
          if (seg.length >= 3) driveablePaths.push({ pts: seg, name: rName });
        } else {
          minorRoadGeos.push(prepForMerge(g));
          // Alley sidewalks (人行道) along 光輝二街 between our two community blocks!
          if (isGuanghui2) {
            const swL = buildSidewalkGeo(seg, roadW, 1.5, roadYOff, getBankY, 1);
            const swR = buildSidewalkGeo(seg, roadW, 1.5, roadYOff, getBankY, -1);
            if (swL) sidewalkGeos.push(prepForMerge(swL));
            if (swR) sidewalkGeos.push(prepForMerge(swR));
          }
        }
      }
    }

    if (majorRoadGeos.length > 0) {
      const majorMesh = new THREE.Mesh(
        mergeGeometries(majorRoadGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x565f6d, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
      );
      majorMesh.receiveShadow = true;
      worldGroup.add(majorMesh);
    }
    if (minorRoadGeos.length > 0) {
      worldGroup.add(new THREE.Mesh(
        mergeGeometries(minorRoadGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x868d96, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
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
          const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc8c3ba, roughness: 0.85, metalness: 0.03 });
          const curbMat = new THREE.MeshStandardMaterial({ color: 0x9e9a92, roughness: 0.88 });
          const frontageSidewalk = new THREE.Mesh(new THREE.BoxGeometry(86.4, 0.28, 3.2), sidewalkMat);
          frontageSidewalk.position.set(32.2, baseGround + 0.22, -30.6);
          const frontageCurb = new THREE.Mesh(new THREE.BoxGeometry(86.4, 0.30, 0.22), curbMat);
          frontageCurb.position.set(32.2, baseGround + 0.23, -32.22);
          lobbyGrp.add(frontageSidewalk, frontageCurb);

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
      // Detailed Far Eastern SOGO Zhongli Store (遠東 SOGO 中壢店):
      // Champagne stone + glass bands, 1F-2F colonnade arcade (騎樓柱子), entrance signage,
      // famous 「小小世界時鐘」 (It's a Small World Clock) with colorful dolls, street trees & lamps!
      const sogoGrp = new THREE.Group();
      const sogoTexC = document.createElement('canvas');
      sogoTexC.width = 256; sogoTexC.height = 512;
      const sCtx = sogoTexC.getContext('2d');
      sCtx.fillStyle = '#e6d8c3';
      sCtx.fillRect(0, 0, 256, 512);
      for (let fy = 24; fy < 490; fy += 42) {
        sCtx.fillStyle = '#53687e';
        sCtx.fillRect(10, fy, 236, 18);
        sCtx.fillStyle = '#c5b092';
        sCtx.fillRect(0, fy + 22, 256, 6);
      }
      const sogoFacadeTex = new THREE.CanvasTexture(sogoTexC);
      sogoFacadeTex.colorSpace = THREE.SRGBColorSpace;
      sogoFacadeTex.wrapS = THREE.RepeatWrapping;
      sogoFacadeTex.wrapT = THREE.RepeatWrapping;
      sogoFacadeTex.repeat.set(3, 1);

      const sogoMesh = new THREE.Mesh(
        mergeGeometries(sogoGeos, false),
        new THREE.MeshStandardMaterial({ map: sogoFacadeTex, roughness: 0.42, metalness: 0.22 })
      );
      sogoGrp.add(sogoMesh);

      // Architectural storefront & plaza facing 元化路二段 (South-East edge of SOGO B#0: x ≈ -635, z ≈ -313.. -318)
      const sogoBaseY = getBankY(-635, -315) + 0.55;
      const sogoStoneMat = new THREE.MeshStandardMaterial({ color: 0xdfd1bc, roughness: 0.65 });
      const sogoDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b2f2a, roughness: 0.55, metalness: 0.25 });
      const sogoGoldMat = new THREE.MeshStandardMaterial({ color: 0xd9a74a, roughness: 0.3, metalness: 0.78 });
      const sogoGlowMat = new THREE.MeshStandardMaterial({ color: 0xfff7dd, emissive: 0xffd67a, emissiveIntensity: 1.2 });

      // 1) Front Arcade Colonnade Pillars (騎樓柱子) + Overhang Canopy along 元化路 frontage (x: -678..-594, z = -316.5)
      const arcadeRoof = new THREE.Mesh(new THREE.BoxGeometry(86, 1.1, 6.4), sogoStoneMat);
      arcadeRoof.position.set(-636, sogoBaseY + 6.4, -315.2);
      sogoGrp.add(arcadeRoof);
      for (let px = -676; px <= -596; px += 10) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 6.4, 1.15), sogoStoneMat);
        pillar.position.set(px, sogoBaseY + 3.2, -317.8);
        const pBase = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.75, 1.42), sogoDarkMat);
        pBase.position.set(px, sogoBaseY + 0.38, -317.8);
        sogoGrp.add(pillar, pBase);
      }

      // 2) Main Entrance Glass Doors + Hanging Luminous "遠東 SOGO" Signboard (大門門口標誌)
      const makeSogoSignTex = (text, bg = '#8b1e2d', fg = '#fff7e6') => {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 128);
        ctx.strokeStyle = '#e6c27a'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, 500, 116);
        ctx.fillStyle = fg; ctx.font = 'bold 58px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text, 256, 66);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      };
      const entranceSign = new THREE.Mesh(
        new THREE.BoxGeometry(14.5, 2.8, 0.55),
        new THREE.MeshStandardMaterial({ map: makeSogoSignTex('遠東 SOGO 中壢店'), emissive: 0x3a0c12, emissiveIntensity: 0.45 })
      );
      entranceSign.position.set(-636, sogoBaseY + 8.3, -318.2);
      const roofSign = new THREE.Mesh(
        new THREE.BoxGeometry(22.0, 4.6, 0.8),
        new THREE.MeshStandardMaterial({ map: makeSogoSignTex('遠東 SOGO', '#991b1b', '#ffffff'), emissive: 0x551111, emissiveIntensity: 0.6 })
      );
      roofSign.position.set(-636, sogoBaseY + 43.2, -313.6);
      sogoGrp.add(entranceSign, roofSign);

      // 3) Famous 「小小世界時鐘」 (It's a Small World Clock) mounted prominently above the SOGO Main Entrance!
      const clockGrp = new THREE.Group();
      clockGrp.position.set(-636, sogoBaseY + 14.8, -315.4);
      const clockBack = new THREE.Mesh(new THREE.BoxGeometry(11.6, 5.4, 0.85), new THREE.MeshStandardMaterial({ color: 0xf7e8c8, roughness: 0.45 }));
      const clockTrim = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.55, 1.05), sogoGoldMat);
      clockTrim.position.y = 2.85;
      const clockBaseLedge = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.65, 1.55), new THREE.MeshStandardMaterial({ color: 0x2b6cb0, roughness: 0.5 }));
      clockBaseLedge.position.set(0, -2.75, -0.35);
      const dialRing = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.35, 24), sogoGoldMat);
      dialRing.rotation.x = Math.PI / 2;
      dialRing.position.set(0, 0.55, -0.52);
      const dialFace = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.48, 0.38, 24), sogoGlowMat);
      dialFace.rotation.x = Math.PI / 2;
      dialFace.position.set(0, 0.55, -0.55);
      const handH = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.1), sogoDarkMat);
      handH.position.set(0.25, 0.78, -0.78); handH.rotation.z = -0.6;
      const handM = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.25, 0.1), sogoDarkMat);
      handM.position.set(-0.18, 0.98, -0.80); handM.rotation.z = 0.35;
      clockGrp.add(clockBack, clockTrim, clockBaseLedge, dialRing, dialFace, handH, handM);
      const dollColors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0xec4899, 0x8b5cf6, 0x06b6d4, 0xf97316];
      for (let d = 0; d < 8; d++) {
        const dx = -4.55 + d * 1.3;
        const body = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 8), new THREE.MeshStandardMaterial({ color: dollColors[d], roughness: 0.55 }));
        body.position.set(dx, -1.85, -0.75);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshStandardMaterial({ color: 0xfde2c4, roughness: 0.6 }));
        head.position.set(dx, -1.22, -0.75);
        clockGrp.add(body, head);
      }
      sogoGrp.add(clockGrp);

      // 4) SOGO Storefront Street Trees (行道樹) & Ornate Street Lamps (路燈) along 元化路 plaza
      const sTreeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
      const sTreeLeafMat = new THREE.MeshStandardMaterial({ color: 0x3c8b4e, roughness: 0.85 });
      const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x2d3748, roughness: 0.5, metalness: 0.7 });
      for (let sx = -676; sx <= -596; sx += 13) {
        if (Math.abs(sx + 636) < 9) continue;
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 3.2, 8), sTreeTrunkMat);
        tr.position.set(sx, sogoBaseY + 1.6, -321.5);
        const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 1), sTreeLeafMat);
        cr.position.set(sx, sogoBaseY + 4.2, -321.5);
        const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8), lampPoleMat);
        lp.position.set(sx + 4.2, sogoBaseY + 2.6, -321.8);
        const lg = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 8), sogoGlowMat);
        lg.position.set(sx + 4.2, sogoBaseY + 5.3, -321.8);
        sogoGrp.add(tr, cr, lp, lg);
      }

      worldGroup.add(sogoGrp);
      register?.(sogoGrp, 'landmark_sogo', '遠東 SOGO 中壢店', '位於元化路與新生路口的遠東 SOGO 中壢店，設有騎樓石柱、大門標誌、行道樹路燈與招牌小小世界時鐘！');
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

    // ── 6. Intersections: Clean Center Box, Stop Lines, Crosswalks, Curb Ramps & Corner Traffic Lights ──
    const intersections = [
      toWorldPt([125, 38]),    // 民權路 × 元化路二段
      toWorldPt([5, 42]),      // 民權路 × 光明公園口
      toWorldPt([-210, 95]),   // 民權路 × 環北路
      toWorldPt([115, -240]),  // 元化路二段 × 中豐路
      toWorldPt([105, -510])   // 元化路二段 × 新生路 (SOGO 口)
    ];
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

    intersections.forEach(([ix, iz], idx) => {
      const baseY = getBankY(ix, iz) + 0.58;
      const interGrp = new THREE.Group();
      interGrp.position.set(ix, baseY, iz);

      // 1) Clean empty asphalt intersection box (masks overlapping road lane lines in the center)
      const centerPad = new THREE.Mesh(new THREE.BoxGeometry(17.6, 0.10, 17.6), interAsphaltMat);
      centerPad.position.set(0, 0.14, 0);
      interGrp.add(centerPad);

      // 2) Zebra crosswalks (斑馬線) + Stop lines (停止線) on all 4 approaches (N, S, E, W)
      const approaches = [
        { x: 0, z: 10.6, rot: 0, stopSign: 1 },
        { x: 0, z: -10.6, rot: Math.PI, stopSign: 1 },
        { x: 10.6, z: 0, rot: Math.PI / 2, stopSign: 1 },
        { x: -10.6, z: 0, rot: -Math.PI / 2, stopSign: 1 }
      ];
      for (const ap of approaches) {
        const apGrp = new THREE.Group();
        apGrp.position.set(ap.x, 0.21, ap.z);
        apGrp.rotation.y = ap.rot;
        // 7 crisp zebra stripes spanning the crosswalk width
        for (let s = -3; s <= 3; s++) {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.03, 3.0), interWhiteMat);
          stripe.position.set(s * 1.45, 0, 0);
          apGrp.add(stripe);
        }
        // White stop line (停止線) on the approaching right-side lanes behind the crosswalk
        const stopLine = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.03, 0.48), interWhiteMat);
        stopLine.position.set(2.8, 0, 2.65 * ap.stopSign);
        apGrp.add(stopLine);
        interGrp.add(apGrp);
      }

      // 3) Recessed sloped pedestrian curb ramps (凹進去斜坡 + 導盲磚) at all 4 sidewalk corners
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          // Two sloped ramps per corner: one facing X crosswalk, one facing Z crosswalk
          const rampZ = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 1.9), rampStoneMat);
          rampZ.position.set(sx * 9.8, 0.24, sz * 11.4);
          rampZ.rotation.x = sz * 0.10;
          const tactZ = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 0.34), tactileMat);
          tactZ.position.set(sx * 9.8, 0.21, sz * 10.55);

          const rampX = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 2.4), rampStoneMat);
          rampX.position.set(sx * 11.4, 0.24, sz * 9.8);
          rampX.rotation.z = -sx * 0.10;
          const tactX = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 2.2), tactileMat);
          tactX.position.set(sx * 10.55, 0.21, sz * 9.8);

          interGrp.add(rampZ, tactZ, rampX, tactX);
        }
      }
      worldGroup.add(interGrp);

      // 4) Traffic light offset cleanly onto the sidewalk corner (NEVER in the middle of the road!)
      const tl = makeTrafficLightMesh();
      tl.position.set(ix + 10.8, baseY + 0.12, iz + 10.8);
      tl.rotation.y = Math.PI + (idx % 2) * (Math.PI / 2);
      fxGroup.add(tl);
      trafficLights.push({ mats: tl.userData.mats, phaseOffset: idx * 3.1 });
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
    strollOld.forEach((pt, i) => {
      const [sx, sz] = toWorldPt(pt);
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
    notifyPlayerSatInLobby(seatX, seatZ) {
      // Auntie walks right over near the player's sofa (offset toward the lobby center so she doesn't clip!)
      auntieTargetX = Math.min(34.9, Math.max(32.2, seatX - 1.45));
      auntieTargetZ = seatZ + (seatZ < -17.5 ? 1.15 : -1.15);
      auntieChatting = true;
      auntieChatTimer = 14.0;
      const line = AUNTIE_LINES[auntieLineIdx % AUNTIE_LINES.length];
      auntieLineIdx++;
      return line;
    },
    getNextAuntieLine() {
      const line = AUNTIE_LINES[auntieLineIdx % AUNTIE_LINES.length];
      auntieLineIdx++;
      auntieChatting = true;
      auntieChatTimer = 8.0;
      return line;
    },
    update(dt, elapsed, cam) {
      if (cam) {
        skyDome.position.copy(cam.position);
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
        for (const v of movingVehicles) {
          v.dist += v.speed * v.dir * dt;
          const s = samplePath(v.path, v.dist);
          const nx = -s.uz * v.laneOffset;
          const nz = s.ux * v.laneOffset;
          const vx = s.x + nx;
          const vz = s.z + nz;
          const vy = Math.max(terrainQuery(vx, vz), FLOOR_1F_Y - 0.16) + 0.68;
          v.mesh.position.set(vx, vy, vz);
          v.mesh.rotation.y = Math.atan2(s.ux * v.dir, s.uz * v.dir);
        }
        for (const p of movingPeople) {
          p.angle += p.speed * dt;
          const px = p.cx + Math.cos(p.angle) * p.rx;
          const pz = p.cz + Math.sin(p.angle) * p.rz;
          const vx = -Math.sin(p.angle) * p.rx;
          const vz = Math.cos(p.angle) * p.rz;
          const py = terrainQuery(px, pz) + 0.25;
          p.mesh.position.set(px, py, pz);
          p.mesh.rotation.y = Math.atan2(vx, vz);
          const sw = Math.sin(elapsed * 6.5 + p.phase) * 0.42;
          if (p.mesh.userData.legL) {
            p.mesh.userData.legL.rotation.x = sw;
            p.mesh.userData.legR.rotation.x = -sw;
          }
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
    }
  };
}
