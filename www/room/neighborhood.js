import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FLOOR_1F_Y = -11.5;

// Coordinate Alignment:
// User-defined room compass:
//   +Z = North (客廳往電梯方向 -> 光輝五街 / 古華飯店)
//   -Z = South (光輝二街 / 元化路二段 / A22 老街溪站)
//   +X = West  (往社區中庭方向 -> 民權路 / 光明公園)
//   -X = East  (往老街溪 / 遠東 SOGO 中壢店)
// JSON data was stored in old coords (xOld = -dNorth, zOld = -dEast).
// Exact right-handed transform to new room world coords:
//   xNew = zOld + OFFSET_X
//   zNew = -xOld + OFFSET_Z
const OFFSET_X = 2.0;
const OFFSET_Z = 8.0;

function toWorldPt(pt) {
  return [pt[1] + OFFSET_X, -pt[0] + OFFSET_Z];
}

function toOldCoord(xNew, zNew) {
  return [-(zNew - OFFSET_Z), xNew - OFFSET_X];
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

function prepForMerge(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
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
    // Sample left, center, and right ground height and use the max so road crown never dips below soil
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
    // Top surface
    positions.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    positions.push(b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);

    if (skirtDepth > 0) {
      const ab = leftBot[i];
      const cb = leftBot[i + 1];
      const bb = rightBot[i];
      const db = rightBot[i + 1];
      // Left curb skirt
      positions.push(a[0], a[1], a[2], ab[0], ab[1], ab[2], c[0], c[1], c[2]);
      positions.push(c[0], c[1], c[2], ab[0], ab[1], ab[2], cb[0], cb[1], cb[2]);
      // Right curb skirt
      positions.push(b[0], b[1], b[2], d[0], d[1], d[2], bb[0], bb[1], bb[2]);
      positions.push(bb[0], bb[1], bb[2], d[0], d[1], d[2], db[0], db[1], db[2]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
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

// Create shared world-wide Sky Dome texture for a given lighting mode (0=Christmas Night, 1=Daylight, 2=Dim Midnight)
function makeSkyDomeTexture(mode) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);

  if (mode === 1) {
    // Crisp Daylight blue sky + soft horizon mist + gentle painted clouds
    grad.addColorStop(0.0, '#3b82c4');
    grad.addColorStop(0.32, '#78b4e6');
    grad.addColorStop(0.50, '#c8dff5');
    grad.addColorStop(0.62, '#dce8f4');
    grad.addColorStop(1.0, '#b8c9d9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    // Soft wispy clouds in upper hemisphere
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
    // Deep Midnight
    grad.addColorStop(0.0, '#02040a');
    grad.addColorStop(0.45, '#070c18');
    grad.addColorStop(0.58, '#0c1322');
    grad.addColorStop(1.0, '#05070b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    // Subtle stars
    for (let i = 0; i < 160; i++) {
      const sx = (i * 197) % 512;
      const sy = (i * 89) % 230;
      const a = 0.25 + ((i * 37) % 60) / 100;
      ctx.fillStyle = `rgba(226, 238, 255, ${a})`;
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  } else {
    // Christmas Night (deep navy twilight + warm horizon glow + crisp stars)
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

export function createZhongliNeighborhood(scene, register) {
  const group = new THREE.Group();
  group.name = 'zhongli_neighborhood';
  scene.add(group);

  // ── Shared World Sky Dome (always visible, shared by room + courtyard + Zhongli world!) ──
  const skyTextures = [makeSkyDomeTexture(0), makeSkyDomeTexture(1), makeSkyDomeTexture(2)];
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTextures[0],
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1250, 32, 20), skyMat);
  skyDome.renderOrder = -100;
  scene.add(skyDome);

  let loadedData = null;
  let visible = true;
  let worldBounds = null;
  let terrainQuery = () => FLOOR_1F_Y - 0.16;

  let seed = 20261209;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  function buildFromData(data) {
    loadedData = data;
    const oldB = data.meta.bounds;
    const { rows, cols, relElevs } = data.terrain;

    // Transformed world bounds: xNew = zOld + OFFSET_X, zNew = -xOld + OFFSET_Z
    const bounds = {
      xMin: oldB.zMin + OFFSET_X,
      xMax: oldB.zMax + OFFSET_X,
      zMin: -oldB.xMax + OFFSET_Z,
      zMax: -oldB.xMin + OFFSET_Z
    };
    worldBounds = bounds;

    // Bilinear DEM elevation sampler in NEW world coords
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

    const getGroundY = (x, z) => {
      const raw = getRawRelElev(x, z);
      // Smooth flat apron around our modeled 民權經典 apartment + community courtyard (center x=12, z=8)
      const distHome = Math.hypot(x - 12, z - 8);
      const blend = smoothstep(26, 60, distHome);
      return FLOOR_1F_Y - 0.16 + raw * 1.15 * blend;
    };
    terrainQuery = getGroundY;

    // ── 1. Real Undulating 3D Terrain Mesh (Copernicus 30m DEM) ─────────
    const widthX = bounds.xMax - bounds.xMin;
    const widthZ = bounds.zMax - bounds.zMin;
    const segX = 108;
    const segZ = 88;
    const terrainGeo = new THREE.PlaneGeometry(widthX, widthZ, segX, segZ);
    terrainGeo.rotateX(-Math.PI / 2);
    const centerX = (bounds.xMin + bounds.xMax) * 0.5;
    const centerZ = (bounds.zMin + bounds.zMax) * 0.5;
    terrainGeo.translate(centerX, 0, centerZ);

    const posAttr = terrainGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const cLow = new THREE.Color(0xb7c9a8);
    const cMid = new THREE.Color(0xd5ccb9);
    const cHigh = new THREE.Color(0xe3d9c6);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const vy = getGroundY(vx, vz);
      posAttr.setY(i, vy);

      const rel = getRawRelElev(vx, vz);
      if (rel < 0) {
        const t = Math.max(0, Math.min(1, (rel + 9) / 9));
        tmpCol.copy(cLow).lerp(cMid, t);
      } else {
        const t = Math.max(0, Math.min(1, rel / 11));
        tmpCol.copy(cMid).lerp(cHigh, t);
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
    group.add(terrainMesh);

    // Diorama skirt below terrain edges
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x3b352e, roughness: 0.96 });
    const skirtGeo = new THREE.BoxGeometry(widthX + 4, 18, widthZ + 4);
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.position.set(centerX, FLOOR_1F_Y - 23, centerZ);
    group.add(skirt);

    // ── 2. Parks (光明公園 & Green Spaces + Low-Poly Trees) ─────────────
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

    for (const park of data.parks || []) {
      if (!park.p || park.p.length < 3) continue;
      const pts = park.p.map(toWorldPt);
      const st = polyStats(pts);
      if (st.cx < bounds.xMin - 40 || st.cx > bounds.xMax + 40 || st.cz < bounds.zMin - 40 || st.cz > bounds.zMax + 40) continue;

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
      const treeTarget = Math.min(110, Math.max(4, Math.floor(areaAbs / 420)));
      let placed = 0;
      for (let attempt = 0; attempt < treeTarget * 4 && placed < treeTarget; attempt++) {
        const tx = minX + rand() * (maxX - minX);
        const tz = minZ + rand() * (maxZ - minZ);
        if (tx > -10 && tx < 34 && tz > -16 && tz < 32) continue;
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
      group.add(parkMesh);
    }

    if (treeTrunkGeos.length > 0 && treeCrownGeos.length > 0) {
      const trunks = new THREE.Mesh(
        mergeGeometries(treeTrunkGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x7c5a43, roughness: 0.92 })
      );
      const crowns = new THREE.Mesh(
        mergeGeometries(treeCrownGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x5c9a55, roughness: 0.86 })
      );
      group.add(trunks, crowns);
    }

    // ── 3. 老街溪 (Laojie River — East of 民權經典 at -X!) ──────────────
    const waterGeos = [];
    const bankGeos = [];
    for (const w of data.waters || []) {
      const wPts = w.p.map(toWorldPt);
      const segs = clipPolylineToBounds(wPts, bounds, 16);
      for (const seg of segs) {
        const rGeo = buildCurbedRibbonGeo(seg, 15.0, 0.38, 0.5, getGroundY, 8);
        if (rGeo) waterGeos.push(prepForMerge(rGeo));
        const bGeo = buildCurbedRibbonGeo(seg, 20.0, 0.24, 0.5, getGroundY, 8);
        if (bGeo) bankGeos.push(prepForMerge(bGeo));
      }
    }
    if (bankGeos.length > 0) {
      const bankMesh = new THREE.Mesh(
        mergeGeometries(bankGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x9aa39a, roughness: 0.9 })
      );
      group.add(bankMesh);
    }
    if (waterGeos.length > 0) {
      const waterMesh = new THREE.Mesh(
        mergeGeometries(waterGeos, false),
        new THREE.MeshStandardMaterial({
          color: 0x4fa8d5,
          roughness: 0.22,
          metalness: 0.18,
          emissive: 0x0b344d,
          emissiveIntensity: 0.22
        })
      );
      group.add(waterMesh);
    }

    // ── 4. Roads (6m-subdivided + 3D curb skirts so ZERO roads sink into dirt!) ──
    const majorRoadGeos = [];
    const minorRoadGeos = [];
    for (const r of data.roads || []) {
      const rPts = r.p.map(toWorldPt);
      const segs = clipPolylineToBounds(rPts, bounds, 10);
      const isMajor = r.w >= 8.5;
      // Slightly narrower road widths to leave crisp sidewalk/arcade clearance from building facades
      const roadW = isMajor
        ? Math.min(10.2, Math.max(5.8, r.w * 0.68))
        : Math.min(4.8, Math.max(2.6, r.w * 0.64));
      for (const seg of segs) {
        const g = buildCurbedRibbonGeo(seg, roadW, isMajor ? 0.64 : 0.50, 0.75, getGroundY, 6);
        if (!g) continue;
        if (isMajor) majorRoadGeos.push(prepForMerge(g));
        else minorRoadGeos.push(prepForMerge(g));
      }
    }
    if (majorRoadGeos.length > 0) {
      const majorMesh = new THREE.Mesh(
        mergeGeometries(majorRoadGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x626b78, roughness: 0.88 })
      );
      majorMesh.receiveShadow = true;
      group.add(majorMesh);
    }
    if (minorRoadGeos.length > 0) {
      const minorMesh = new THREE.Mesh(
        mergeGeometries(minorRoadGeos, false),
        new THREE.MeshStandardMaterial({ color: 0x868d96, roughness: 0.9 })
      );
      group.add(minorMesh);
    }

    // ── 5. 553 Real OSM Buildings (with 騎樓 / sidewalk setback spacing) ─
    const paletteHex = [
      0xe7dfd1, // warm cream plaster
      0xdccbb4, // soft sand beige
      0xd9b39b, // warm muted terracotta
      0xc7ccd1, // gentle cool stone
      0xcfd6c9  // muted sage plaster
    ];
    const buckets = paletteHex.map(() => []);
    const sogoGeos = [];
    const hotelGeos = [];
    const civicGeos = [];

    for (const b of data.buildings || []) {
      if (!b.p || b.p.length < 3) continue;
      const rawPts = b.p.map(toWorldPt);
      const st = polyStats(rawPts);

      // Skip our hand-modeled 民權經典 community block (x: -10..33, z: -15..31) so zero overlap!
      if (st.cx > -10 && st.cx < 33 && st.cz > -15 && st.cz < 31) continue;
      if (b.k === 'home') continue;
      if (st.cx < bounds.xMin - 30 || st.cx > bounds.xMax + 30 || st.cz < bounds.zMin - 30 || st.cz > bounds.zMax + 30) continue;

      // Inset normal buildings by 8% around centroid for clean 騎樓 (arcade) & sidewalk setback from roads
      const insetFactor = (b.k === 'sogo' || b.k === 'hotel') ? 0.97 : 0.91;
      const pts = rawPts.map(([px, pz]) => [
        st.cx + (px - st.cx) * insetFactor,
        st.cz + (pz - st.cz) * insetFactor
      ]);

      const shape = new THREE.Shape();
      shape.moveTo(pts[0][0], -pts[0][1]);
      for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
      shape.closePath();

      const baseGround = getGroundY(st.cx, st.cz);
      const embedDepth = 6.0;
      const totalH = (b.h || 11.5) + embedDepth;

      let geo;
      try {
        geo = new THREE.ExtrudeGeometry(shape, {
          depth: totalH,
          bevelEnabled: false,
          curveSegments: 1
        });
      } catch {
        continue;
      }
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, baseGround - embedDepth, 0);
      const clean = prepForMerge(geo);

      if (b.k === 'sogo') {
        sogoGeos.push(clean);
      } else if (b.k === 'hotel') {
        hotelGeos.push(clean);
      } else if (b.n && /運動中心|老街溪站|區公所/.test(b.n)) {
        civicGeos.push(clean);
      } else {
        const idx = Math.abs(Math.floor(st.cx * 13 + st.cz * 7)) % buckets.length;
        buckets[idx].push(clean);
      }
    }

    buckets.forEach((arr, idx) => {
      if (arr.length === 0) return;
      const mesh = new THREE.Mesh(
        mergeGeometries(arr, false),
        new THREE.MeshStandardMaterial({ color: paletteHex[idx], roughness: 0.86, metalness: 0.04 })
      );
      mesh.receiveShadow = true;
      group.add(mesh);
    });

    if (sogoGeos.length > 0) {
      const sogoMesh = new THREE.Mesh(
        mergeGeometries(sogoGeos, false),
        new THREE.MeshStandardMaterial({
          color: 0xf4e4c9,
          roughness: 0.62,
          metalness: 0.12,
          emissive: 0x3b2410,
          emissiveIntensity: 0.18
        })
      );
      group.add(sogoMesh);
      register?.(sogoMesh, 'landmark_sogo', '遠東 SOGO 中壢店', '位於元化路與新生路口的遠東 SOGO 中壢店，從民權經典往東跨越老街溪就能看到！');
    }

    if (hotelGeos.length > 0) {
      const hotelMesh = new THREE.Mesh(
        mergeGeometries(hotelGeos, false),
        new THREE.MeshStandardMaterial({
          color: 0xe8d5bf,
          roughness: 0.72,
          metalness: 0.08,
          emissive: 0x2c1b0e,
          emissiveIntensity: 0.14
        })
      );
      group.add(hotelMesh);
      register?.(hotelMesh, 'landmark_kuva', '古華花園飯店', '緊鄰光明公園北側的古華花園飯店，就在民權路住家往北不遠處。');
    }

    if (civicGeos.length > 0) {
      const civicMesh = new THREE.Mesh(
        mergeGeometries(civicGeos, false),
        new THREE.MeshStandardMaterial({ color: 0xc8dde6, roughness: 0.68, metalness: 0.14 })
      );
      group.add(civicMesh);
    }

    // ── 6. Floating Landmark Labels (in NEW aligned world coordinates!) ──
    const pins = [
      { label: '民權經典（住家）', x: 12, z: 8, h: 34, bg: '#1e293b', ac: '#f5c542' },
      { label: '光明公園', x: 122, z: -7, h: 16, bg: '#14532d', ac: '#86efac' },
      { label: '老街溪', x: -133, z: -2, h: 14, bg: '#0c4a6e', ac: '#7dd3fc' },
      { label: '古華花園飯店', x: 52, z: 173, h: 48, bg: '#451a03', ac: '#fbbf24' },
      { label: 'A22 老街溪站', x: -143, z: -237, h: 24, bg: '#3b0764', ac: '#d8b4fe' },
      { label: '遠東 SOGO 中壢店', x: -593, z: -84, h: 56, bg: '#7f1d1d', ac: '#fca5a5' },
      { label: '中壢國民運動中心', x: 227, z: 63, h: 22, bg: '#134e4a', ac: '#5eead4' }
    ];

    for (const pin of pins) {
      const spr = createLandmarkSprite(pin.label, pin.bg, pin.ac);
      spr.position.set(pin.x, getGroundY(pin.x, pin.z) + pin.h, pin.z);
      group.add(spr);
    }
  }

  fetch('./assets/zhongli_neighborhood.json?v=63')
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
      group.visible = visible;
    },
    isVisible() {
      return visible;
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
    getStats() {
      if (!loadedData) return null;
      return {
        buildings: loadedData.buildings.length,
        roads: loadedData.roads.length,
        parks: loadedData.parks.length,
        waters: loadedData.waters.length,
        originElev: loadedData.meta.originElev
      };
    }
  };
}
