import * as THREE from 'three';

export function createChristmasAndSnow(scene, register) {
  // ── 1. CHRISTMAS TREE & GIFTS (Shifted left to z = 1.18, completely clear of entryway!) ──
  const treeGroup = new THREE.Group();
  treeGroup.position.set(1.42, 0, 1.18);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 })
  );
  trunk.position.y = 0.12;
  trunk.castShadow = true;
  treeGroup.add(trunk);

  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1e5631, roughness: 0.85 });
  const tiers = [
    { r: 0.36, h: 0.48, y: 0.44 },
    { r: 0.28, h: 0.42, y: 0.76 },
    { r: 0.21, h: 0.38, y: 1.05 },
    { r: 0.12, h: 0.30, y: 1.30 }
  ];
  tiers.forEach((t) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 14), foliageMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    treeGroup.add(cone);
  });

  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffdf6b,
    emissive: 0xffc83d,
    emissiveIntensity: 2.0,
    roughness: 0.2
  });
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), starMat);
  star.position.y = 1.52;
  treeGroup.add(star);

  const ornamentColors = [0xff2a6d, 0x05d9e8, 0xffd300, 0x39ff14, 0xd300c5, 0x00f5ff];
  const ornaments = [];
  for (let i = 0; i < 28; i++) {
    const hRatio = i / 27;
    const y = 0.28 + hRatio * 1.08;
    const maxR = 0.345 * (1 - hRatio * 0.74);
    const angle = i * 2.39996;
    const col = ornamentColors[i % ornamentColors.length];
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 2.4,
      roughness: 0.15,
      toneMapped: false
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.023, 10, 10), mat);
    bulb.position.set(Math.cos(angle) * maxR, y, Math.sin(angle) * maxR);
    // Neon outer glow halo
    const haloMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), haloMat);
    halo.position.copy(bulb.position);
    treeGroup.add(bulb, halo);
    ornaments.push({ mat, haloMat, halo, baseCol: new THREE.Color(col), phase: i * 0.55, idx: i });
  }

  const treeLight = new THREE.PointLight(0xff77cc, 1.9, 4.0, 1.6);
  treeLight.position.set(0, 0.95, 0);
  treeGroup.add(treeLight);

  const gifts = [
    { x: -0.22, z: 0.14, s: [0.16, 0.13, 0.16], c: 0xd63434 },
    { x: 0.18, z: 0.22, s: [0.15, 0.17, 0.15], c: 0x2b7a78 },
    { x: -0.02, z: 0.28, s: [0.13, 0.1, 0.13], c: 0xe9c46a }
  ];
  gifts.forEach((gf) => {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(...gf.s),
      new THREE.MeshStandardMaterial({ color: gf.c, roughness: 0.5 })
    );
    box.position.set(gf.x, gf.s[1] / 2, gf.z);
    box.castShadow = true;
    treeGroup.add(box);
  });

  scene.add(treeGroup);

  const TREE_MODES = ['霓虹常亮', '霓虹螺旋跑馬燈', '霓虹彩虹呼吸派對', '關閉燈飾'];
  let treeMode = 0; // 0: steady neon, 1: chase spiral, 2: rainbow breathe/party, 3: off
  let lightsOn = true;
  function applyTreeMode(mode) {
    treeMode = ((mode % TREE_MODES.length) + TREE_MODES.length) % TREE_MODES.length;
    lightsOn = treeMode !== 3;
    treeLight.intensity = lightsOn ? 1.9 : 0;
    starMat.emissiveIntensity = lightsOn ? 2.4 : 0.1;
    fairyMat.emissiveIntensity = lightsOn ? 1.7 : 0.05;
    if (typeof whiteFairyMat !== 'undefined') whiteFairyMat.emissiveIntensity = lightsOn ? 1.85 : 0.05;
    return TREE_MODES[treeMode];
  }
  register(treeGroup, 'xmas_tree', '霓虹聖誕樹與禮物盒', '點擊切換 3 種霓虹發亮模式（常亮／螺旋跑馬燈／彩虹呼吸派對）或關閉！', () => {
    applyTreeMode(treeMode + 1);
  });

  // ── 2. EXTRA CHRISTMAS DECORATIONS (Snowman, Stockings, Reindeer, Wreath) ──
  // Mini Desk Snowman (on right side of desk)
  const snowman = new THREE.Group();
  snowman.position.set(1.32, 0.78, -1.68);
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.75 });
  const smBot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 14), snowMat);
  smBot.position.y = 0.06;
  const smTop = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 14), snowMat);
  smTop.position.y = 0.15;
  const smScarf = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 14), new THREE.MeshStandardMaterial({ color: 0xd63434 }));
  smScarf.rotation.x = Math.PI / 2;
  smScarf.position.y = 0.11;
  const smNose = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.03, 8), new THREE.MeshStandardMaterial({ color: 0xf28c28 }));
  smNose.rotation.x = Math.PI / 2;
  smNose.position.set(0, 0.15, 0.055);
  snowman.add(smBot, smTop, smScarf, smNose);
  scene.add(snowman);
  register(snowman, 'snowman', '桌上迷你雪人', '陪著你寫程式的小雪人，圍著紅色小圍巾！');

  // Christmas Stockings hanging on Yellow Wall
  const stockingPositions = [1.05, 1.25];
  stockingPositions.forEach((pz, i) => {
    const sock = new THREE.Group();
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.09), new THREE.MeshStandardMaterial({ color: i === 0 ? 0xd63434 : 0x2b7a78 }));
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 0.1), snowMat);
    cuff.position.y = 0.08;
    sock.add(leg, cuff);
    sock.position.set(1.76, 1.85, pz);
    scene.add(sock);
  });

  // Cute Little Reindeer Figurine on Bedside / Desk Cabinet
  const deer = new THREE.Group();
  deer.position.set(-0.92, 0.88, -1.78);
  const deerMat = new THREE.MeshStandardMaterial({ color: 0x9c6644, roughness: 0.7 });
  const dBody = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.14), deerMat);
  dBody.position.y = 0.07;
  const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), deerMat);
  dHead.position.set(0, 0.14, 0.06);
  const dNose = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff2222, emissiveIntensity: 0.9 }));
  dNose.position.set(0, 0.14, 0.105);
  deer.add(dBody, dHead, dNose);
  scene.add(deer);
  register(deer, 'reindeer', '紅鼻子魯道夫小麋鹿', '擺在圓洞櫃上的小麋鹿，鼻子還會發亮喔！');

  // Fairy String Lights along Yellow Wall + Extra Warm-White Christmas Lights around Room Cornice & Window
  const fairyMat = new THREE.MeshStandardMaterial({
    color: 0xffe6a3,
    emissive: 0xffc857,
    emissiveIntensity: 1.7
  });
  const whiteFairyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 1.85
  });
  for (let i = 0; i < 14; i++) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), fairyMat);
    const z = -1.6 + i * 0.25;
    const sag = Math.sin((i % 4) / 3 * Math.PI) * 0.08;
    bulb.position.set(1.76, 2.08 - sag, z);
    scene.add(bulb);
  }
  // Extra warm-white Christmas icicle/string lights above bedroom window (-X) and grey plaid desk wall (-Z)
  for (let i = 0; i < 14; i++) {
    const wBulb = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), whiteFairyMat);
    const z = -1.2 + i * 0.185;
    const sag = Math.sin((i % 4) / 3 * Math.PI) * 0.06;
    wBulb.position.set(-1.76, 2.34 - sag, z);
    scene.add(wBulb);
  }
  for (let i = 0; i < 16; i++) {
    const wBulb = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), whiteFairyMat);
    const x = -1.6 + i * 0.22;
    const sag = Math.sin((i % 4) / 3 * Math.PI) * 0.055;
    wBulb.position.set(x, 2.38 - sag, -2.2);
    scene.add(wBulb);
  }

  // Entryway Welcome Mat
  const xmasMat = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.014, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x9e2a2b, roughness: 0.92 })
  );
  xmasMat.position.set(1.32, 0.008, 2.25);
  scene.add(xmasMat);

  // ── 3. GPU SNOWFALL PARTICLES ──────────────────────────────────────────
  function makeSnowSystem(count, bounds) {
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = THREE.MathUtils.lerp(bounds.xMin, bounds.xMax, Math.random());
      positions[i * 3 + 1] = THREE.MathUtils.lerp(bounds.yMin, bounds.yMax, Math.random());
      positions[i * 3 + 2] = THREE.MathUtils.lerp(bounds.zMin, bounds.zMax, Math.random());
      speeds[i] = 0.35 + Math.random() * 0.45;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.036,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    return { points, geo, speeds, bounds, count };
  }

  const outdoorSnow = makeSnowSystem(220, { xMin: -4.2, xMax: -2.05, yMin: 0.2, yMax: 3.4, zMin: -2.5, zMax: 2.5 });
  // Apartment-wide snow covers every indoor room + 1F lobby & exterior!
  const indoorSnow = makeSnowSystem(760, { xMin: -2.0, xMax: 11.0, yMin: 0.05, yMax: 2.65, zMin: -2.25, zMax: 12.7 });
  const lobbySnow = makeSnowSystem(420, { xMin: 1.5, xMax: 13.5, yMin: 0.05, yMax: 4.2, zMin: 9.8, zMax: 27.5 });

  function makeRainSystem(count, bounds) {
    const positions = new Float32Array(count * 6);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const x = THREE.MathUtils.lerp(bounds.xMin, bounds.xMax, Math.random());
      const y = THREE.MathUtils.lerp(bounds.yMin, bounds.yMax, Math.random());
      const z = THREE.MathUtils.lerp(bounds.zMin, bounds.zMax, Math.random());
      positions.set([x, y, z, x - 0.025, y - 0.12, z - 0.012], i * 6);
      speeds[i] = 3.2 + Math.random() * 2.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x9fc8ee, transparent: true, opacity: 0.38, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.visible = false;
    scene.add(lines);
    return { lines, geo, speeds, bounds, count };
  }
  // World-wide rain curtain (follows camera anywhere across Zhongli!) while snow stays localized around our home/room
  const worldRain = makeRainSystem(2200, { xMin: -80, xMax: 80, yMin: -32, yMax: 42, zMin: -80, zMax: 80 });
  const indoorRain = makeRainSystem(480, { xMin: -2.0, xMax: 11.0, yMin: 0.05, yMax: 2.65, zMin: -2.25, zMax: 12.7 });
  const lobbyRain = makeRainSystem(260, { xMin: 1.5, xMax: 13.5, yMin: 0.05, yMax: 4.2, zMin: 9.8, zMax: 27.5 });
  worldRain.lines.frustumCulled = false;

  function updateRainSystem(sys, dt) {
    if (!sys.lines.visible) return;
    const pos = sys.geo.attributes.position.array;
    for (let i = 0; i < sys.count; i++) {
      const j = i * 6;
      pos[j + 1] -= sys.speeds[i] * dt;
      pos[j + 4] -= sys.speeds[i] * dt;
      pos[j] -= dt * 0.45;
      pos[j + 3] -= dt * 0.45;
      if (pos[j + 1] < sys.bounds.yMin) {
        const x = THREE.MathUtils.lerp(sys.bounds.xMin, sys.bounds.xMax, Math.random());
        const z = THREE.MathUtils.lerp(sys.bounds.zMin, sys.bounds.zMax, Math.random());
        pos[j] = x; pos[j + 1] = sys.bounds.yMax; pos[j + 2] = z;
        pos[j + 3] = x - 0.025; pos[j + 4] = sys.bounds.yMax - 0.12; pos[j + 5] = z - 0.012;
      }
    }
    sys.geo.attributes.position.needsUpdate = true;
  }

  function updateSnowSystem(sys, dt, elapsed) {
    if (!sys.points.visible) return;
    const pos = sys.geo.attributes.position.array;
    for (let i = 0; i < sys.count; i++) {
      pos[i * 3 + 1] -= sys.speeds[i] * dt;
      pos[i * 3] += Math.sin(elapsed + i) * 0.0015;
      if (pos[i * 3 + 1] < sys.bounds.yMin) {
        pos[i * 3 + 1] = sys.bounds.yMax;
      }
    }
    sys.geo.attributes.position.needsUpdate = true;
  }

  // ── 4. FLYING SANTA CLAUS SLEIGH & REINDEER IN THE SKY ──
  const santaSleighGroup = new THREE.Group();
  const sleighRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42 });
  const sleighGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.65 });
  const santaSkinMat = new THREE.MeshStandardMaterial({ color: 0xf5d0b5, roughness: 0.68 });
  const santaWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 });
  const deerBrownMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.78 });

  // Sleigh body & golden runners
  const sleighBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.45, 0.68), sleighRedMat);
  sleighBody.position.set(0, 0.28, 0);
  const sleighBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.68), sleighRedMat);
  sleighBack.position.set(-0.52, 0.52, 0);
  santaSleighGroup.add(sleighBody, sleighBack);
  [-0.28, 0.28].forEach((rz) => {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.05), sleighGoldMat);
    runner.position.set(0.05, 0.02, rz);
    santaSleighGroup.add(runner);
  });
  // Santa Claus sitting in sleigh + gift sack
  const santaTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.38, 12), sleighRedMat);
  santaTorso.position.set(-0.08, 0.66, 0);
  const santaHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), santaSkinMat);
  santaHead.position.set(-0.08, 0.96, 0);
  const santaBeard = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.20, 10), santaWhiteMat);
  santaBeard.rotation.x = Math.PI;
  santaBeard.position.set(-0.02, 0.87, 0);
  const santaHat = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 10), sleighRedMat);
  santaHat.position.set(-0.10, 1.15, 0);
  santaHat.rotation.z = 0.22;
  const giftSack = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 }));
  giftSack.scale.set(1.1, 1.2, 0.95);
  giftSack.position.set(-0.34, 0.68, 0);
  santaSleighGroup.add(santaTorso, santaHead, santaBeard, santaHat, giftSack);

  // Two Reindeer pulling ahead (+X direction) with glowing red Rudolph nose!
  const sleighReindeers = [];
  [1.45, 2.35].forEach((dx, di) => {
    const deer = new THREE.Group();
    deer.position.set(dx, 0.25, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.24), deerBrownMat);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.14), deerBrownMat);
    neck.position.set(0.22, 0.20, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.16), deerBrownMat);
    head.position.set(0.32, 0.34, 0);
    deer.add(body, neck, head);
    if (di === 1) {
      const nose = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff2a2a })
      );
      nose.position.set(0.45, 0.34, 0);
      deer.add(nose);
    }
    santaSleighGroup.add(deer);
    sleighReindeers.push(deer);
  });
  // Generous invisible hitbox so clicking the flying sleigh is easy!
  const santaHit = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.8, 1.6),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  santaHit.position.set(0.8, 0.6, 0);
  santaSleighGroup.add(santaHit);
  const santaLight = new THREE.PointLight(0xfef08a, 1.4, 9.0);
  santaLight.position.set(0.6, 0.6, 0);
  santaSleighGroup.add(santaLight);
  santaSleighGroup.visible = false;
  scene.add(santaSleighGroup);
  register(santaSleighGroup, 'santa_sleigh', '聖誕老公公雪橇', '天上的聖誕老公公雪橇！連續點擊 3 次可以拿到聖誕禮物喔！');

  let santaFlightActive = false;
  let santaFlightT = 0;
  let santaNextFlyTimer = 5.0; // First flyby 5s after load, then periodic loop over Home & 光明公園!
  let dynamicFxEnabled = true;

  return {
    setTreeLights(enabled) {
      applyTreeMode(enabled ? (treeMode === 3 ? 0 : treeMode) : 3);
    },
    getTreeModeName() {
      return TREE_MODES[treeMode];
    },
    setDynamicEffects(enabled) {
      dynamicFxEnabled = Boolean(enabled);
      if (!dynamicFxEnabled) santaSleighGroup.visible = false;
      snow.points.visible = dynamicFxEnabled;
    },
    setIndoorSnow(enabled) {
      indoorSnow.points.visible = enabled;
      lobbySnow.points.visible = enabled;
      worldRain.lines.visible = false;
      indoorRain.lines.visible = false;
      lobbyRain.lines.visible = false;
    },
    setIndoorRain(enabled) {
      worldRain.lines.visible = enabled;
      indoorRain.lines.visible = enabled;
      lobbyRain.lines.visible = enabled;
      indoorSnow.points.visible = false;
      lobbySnow.points.visible = false;
    },
    update(dt, elapsed, cam) {
      // Santa Sleigh orbits exclusively around 民權經典 (Home) & 光明公園 (+X West)
      if (!dynamicFxEnabled) return;
      if (!santaFlightActive) {
        santaNextFlyTimer -= dt;
        if (santaNextFlyTimer <= 0) {
          santaFlightActive = true;
          santaFlightT = 0;
          santaSleighGroup.visible = true;
        }
      } else {
        santaFlightT += dt / 22.0; // 22s smooth scenic loop over Home + 光明公園
        if (santaFlightT >= 1) {
          santaFlightActive = false;
          santaSleighGroup.visible = false;
          santaNextFlyTimer = 18.0 + Math.random() * 12.0;
        } else {
          const theta = santaFlightT * Math.PI * 2;
          // Oval centered between 民權經典 (x=12, z=8) and 光明公園 (x=145, z=5)
          const cx = 78.0;
          const cz = 6.0;
          const rx = 86.0;
          const rz = 46.0;
          const sx = cx - Math.cos(theta) * rx;
          const sz = cz + Math.sin(theta) * rz;
          const sy = 14.5 + Math.sin(theta * 2) * 3.2 + Math.sin(elapsed * 2.8) * 0.25;
          santaSleighGroup.position.set(sx, sy, sz);
          const dx = Math.sin(theta) * rx;
          const dz = Math.cos(theta) * rz;
          santaSleighGroup.rotation.y = Math.atan2(-dz, dx);
          sleighReindeers.forEach((d, idx) => {
            d.position.y = 0.25 + Math.sin(elapsed * 7.5 + idx * 1.2) * 0.14;
            d.rotation.z = Math.sin(elapsed * 7.5 + idx * 1.2) * 0.12;
          });
        }
      }
      star.rotation.y = elapsed * 0.8;
      if (lightsOn) {
        // Dynamic neon tree ambient glow tint
        if (treeMode === 2) {
          treeLight.color.setHSL((elapsed * 0.18) % 1, 0.95, 0.6);
        } else if (treeMode === 1) {
          treeLight.color.setHSL((0.55 + Math.sin(elapsed * 1.4) * 0.18 + 1) % 1, 0.9, 0.62);
        } else {
          treeLight.color.setHex(0xff88dd);
        }
      }
      ornaments.forEach((o) => {
        if (!lightsOn) {
          o.mat.emissiveIntensity = 0.04;
          o.haloMat.opacity = 0;
          return;
        }
        if (treeMode === 0) {
          // Mode 0: Steady vibrant neon with gentle glow
          o.mat.color.copy(o.baseCol);
          o.mat.emissive.copy(o.baseCol);
          const g = 2.1 + Math.sin(elapsed * 2.0 + o.phase) * 0.45;
          o.mat.emissiveIntensity = g;
          o.haloMat.color.copy(o.baseCol);
          o.haloMat.opacity = 0.36 + Math.sin(elapsed * 2.0 + o.phase) * 0.12;
          o.halo.scale.setScalar(1.0 + Math.sin(elapsed * 2.0 + o.phase) * 0.12);
        } else if (treeMode === 1) {
          // Mode 1: Neon spiral chasing wave
          const wave = Math.sin(elapsed * 6.5 - o.idx * 0.55);
          const active = wave > 0.15 ? 1 : 0.12;
          o.mat.color.copy(o.baseCol);
          o.mat.emissive.copy(o.baseCol);
          o.mat.emissiveIntensity = 0.25 + active * 2.75;
          o.haloMat.color.copy(o.baseCol);
          o.haloMat.opacity = active * 0.56;
          o.halo.scale.setScalar(0.85 + active * 0.45);
        } else {
          // Mode 2: Rainbow neon breathing & sparkle party
          const hue = (elapsed * 0.35 + o.idx / ornaments.length) % 1;
          o.mat.color.setHSL(hue, 1.0, 0.58);
          o.mat.emissive.setHSL(hue, 1.0, 0.55);
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.2 + (o.idx % 3) * 2.1);
          o.mat.emissiveIntensity = 0.9 + pulse * 2.3;
          o.haloMat.color.setHSL(hue, 1.0, 0.58);
          o.haloMat.opacity = 0.18 + pulse * 0.48;
          o.halo.scale.setScalar(0.9 + pulse * 0.45);
        }
      });
      updateSnowSystem(outdoorSnow, dt, elapsed);
      updateSnowSystem(indoorSnow, dt, elapsed);
      updateSnowSystem(lobbySnow, dt, elapsed);
      if (cam && worldRain.lines.visible) {
        worldRain.lines.position.set(cam.position.x, 0, cam.position.z);
        updateRainSystem(worldRain, dt);
      }
      updateRainSystem(indoorRain, dt);
      updateRainSystem(lobbyRain, dt);
    }
  };
}
