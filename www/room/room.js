import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

/**
 * World Coordinate Compass Convention (user-defined via satellite alignment):
 * - NORTH (北): +Z  (客廳往電梯方向 -> 光輝五街 / 古華花園飯店)
 * - SOUTH (南): -Z  (光輝二街 / 元化路二段 / A22 老街溪站)
 * - WEST  (西): +X  (往社區中庭方向 -> 民權路 / 光明公園)
 * - EAST  (東): -X  (往老街溪 / 遠東 SOGO 中壢店)
 */
export const COMPASS = Object.freeze({
  NORTH: new THREE.Vector3(0, 0, 1),
  SOUTH: new THREE.Vector3(0, 0, -1),
  EAST: new THREE.Vector3(-1, 0, 0),
  WEST: new THREE.Vector3(1, 0, 0),
  AXIS_LABELS: Object.freeze({
    '+Z': '北 (North — 客廳往電梯)',
    '-Z': '南 (South)',
    '+X': '西 (West — 往中庭／光明公園)',
    '-X': '東 (East — 往老街溪／SOGO)'
  })
});

export function buildRoom(scene, tex, getCharacterPositions = () => []) {
  const roomGroup = new THREE.Group();
  const interactables = [];
  const stickerTargets = [];
  const gltfLoader = new GLTFLoader();
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);

  const register = (mesh, id, title, desc, onInteract = null) => {
    mesh.userData.interactId = id;
    mesh.userData.title = title;
    mesh.userData.desc = desc;
    mesh.userData.onInteract = onInteract;
    interactables.push(mesh);
  };

  const makeBox = (w, h, d, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (shadow) {
      // Skip shadow casting on tiny props (< 28cm) to keep shadow pass fast at 60fps
      if (Math.max(w, h, d) >= 0.28) m.castShadow = true;
      m.receiveShadow = true;
    }
    return m;
  };

  // Materials
  const floorMat = new THREE.MeshStandardMaterial({ map: tex.floorTileTex, roughness: 0.24, metalness: 0.06 });
  const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.85 });
  const yellowWallMat = new THREE.MeshStandardMaterial({ color: 0xf2e25c, roughness: 0.72 });
  const woodMat = new THREE.MeshStandardMaterial({ map: tex.woodTex, roughness: 0.52, metalness: 0.04 });
  const matteBlackMat = new THREE.MeshStandardMaterial({ color: 0x1e2229, roughness: 0.45, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dee9, roughness: 0.2, metalness: 0.85 });
  const roseGoldMat = new THREE.MeshStandardMaterial({ color: 0xe3b3a3, roughness: 0.24, metalness: 0.76 });
  // Avoid MeshPhysicalMaterial transmission (which forces a full second scene render pass every frame!)
  const frostedGlassMat = new THREE.MeshStandardMaterial({
    color: 0xdce6ed,
    roughness: 0.22,
    metalness: 0.1,
    transparent: true,
    opacity: 0.42
  });

  // ── 1. FLOOR, THICK PUZZLE MAT & RUG ───────────────────────────────────
  const floor = new THREE.Group();
  const mainFloor = makeBox(3.8, 0.14, 4.9, floorMat, 0, -0.07, 0.15);
  mainFloor.name = 'walkable_floor';
  // Small entryway alcove floor extending to +X (x: +1.90..+2.84, z: +1.55..+2.60)
  const entryFloor = makeBox(0.96, 0.14, 1.08, floorMat, 2.36, -0.07, 2.06);
  entryFloor.name = 'walkable_floor';
  floor.add(mainFloor, entryFloor);
  roomGroup.add(floor);

  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x131720, roughness: 0.8 });
  const plinth = makeBox(4.0, 0.16, 5.1, plinthMat, 0, -0.22, 0.15, false);
  const entryPlinth = makeBox(1.04, 0.16, 1.24, plinthMat, 2.42, -0.22, 2.08, false);
  roomGroup.add(plinth, entryPlinth);

  // Thick interlocking brown foam puzzle mat (0.032m thick!)
  const foamMat = makeBox(
    1.25,
    0.032,
    1.85,
    new THREE.MeshStandardMaterial({ map: tex.foamPuzzleTex, roughness: 0.88 }),
    -0.02,
    0.016,
    0.12
  );
  roomGroup.add(foamMat);

  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.62),
    new THREE.MeshStandardMaterial({ map: tex.cartoonRugTex, transparent: true, roughness: 0.92 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.rotation.z = 0.08;
  rug.position.set(0.05, 0.035, 0.42);
  rug.receiveShadow = true;
  roomGroup.add(rug);
  register(rug, 'rug', '卡通白熊零食地毯', '鋪在厚實棕色拼圖地板上的軟綿綿地毯。');

  // ── 2. WALLS, ENTRYWAY & OUTSIDE BUILDING WALL ─────────────────────────
  const wallH = 2.65;
  const wallT = 0.12;

  const backW1 = makeBox(1.5, wallH, wallT, whiteWallMat, -1.15, wallH / 2, -2.25);
  const backW2 = makeBox(2.3, wallH, wallT, new THREE.MeshStandardMaterial({ map: tex.alcoveWallTex, roughness: 0.82 }), 0.75, wallH / 2, -2.28);
  const rightW1 = makeBox(wallT, wallH, 3.85, yellowWallMat, 1.85, wallH / 2, -0.35);
  // Small entryway alcove walls (right wall steps outward to x = +2.78 after z = +1.55)
  const entryNorthW = makeBox(0.95, wallH, wallT, whiteWallMat, 2.325, wallH / 2, 1.55);
  const entryDoorHeader = makeBox(wallT, wallH - 2.15, 1.08, whiteWallMat, 2.78, 2.15 + (wallH - 2.15) / 2, 2.06);
  const leftW1 = makeBox(wallT, wallH, 1.33, whiteWallMat, -1.85, wallH / 2, 1.905);
  const leftW2 = makeBox(wallT, wallH, 1.01, whiteWallMat, -1.85, wallH / 2, -1.745);
  const leftWUnder = makeBox(wallT, 0.82, 2.48, whiteWallMat, -1.85, 0.41, 0.0);
  const leftWOver = makeBox(wallT, 0.38, 2.48, whiteWallMat, -1.85, 2.46, 0.0);
  // Solid partition wall between our bedroom and the west room (Bedroom 2, z = +2.57, x: -1.85..+2.78)
  const westPartitionW = makeBox(4.63, wallH, wallT, whiteWallMat, 0.465, wallH / 2, 2.57);
  westPartitionW.userData.nonPickable = true;
  roomGroup.add(backW1, backW2, rightW1, entryNorthW, entryDoorHeader, leftW1, leftW2, leftWUnder, leftWOver, westPartitionW);
  stickerTargets.push(backW1, backW2, rightW1, entryNorthW, leftW1, leftW2, westPartitionW);

  // Exterior Wall Cladding on the windowed wall (x = -1.912) with 10%-shrunk window cutout (z: -1.24..+1.24)
  const extCladMat = new THREE.MeshStandardMaterial({
    map: tex.outerWallTileTex,
    roughness: 0.88,
    metalness: 0.04
  });
  const TILE_W_M = 1.71;
  const TILE_H_M = 0.72;
  const applyMetricTileUVs = (geo, uOffsetM = 0) => {
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + uOffsetM) / TILE_W_M, pos.getY(i) / TILE_H_M);
    }
    uv.needsUpdate = true;
    return geo;
  };
  const makeRectShape = (x0, x1, y0, y1) => {
    const s = new THREE.Shape();
    s.moveTo(x0, y0);
    s.lineTo(x1, y0);
    s.lineTo(x1, y1);
    s.lineTo(x0, y1);
    s.closePath();
    return s;
  };

  // Left outer wall (x = -1.912, facing -X, local X maps to world Z from -2.342 to +2.57) with window hole (-1.24..+1.24)
  const leftOuterShape = makeRectShape(-2.342, 2.57, 0, wallH);
  const winHole = new THREE.Path();
  winHole.moveTo(-1.24, 0.82);
  winHole.lineTo(-1.24, 2.27);
  winHole.lineTo(1.24, 2.27);
  winHole.lineTo(1.24, 0.82);
  winHole.closePath();
  leftOuterShape.holes.push(winHole);
  const leftOuterClad = new THREE.Mesh(
    applyMetricTileUVs(new THREE.ShapeGeometry(leftOuterShape), 0),
    extCladMat
  );
  leftOuterClad.position.set(-1.926, 0, 0);
  leftOuterClad.rotation.y = -Math.PI / 2;
  roomGroup.add(leftOuterClad);

  // Helper to attach matching metric-scaled tile cladding to any exterior wall face
  const addExtTileClad = (parent, x1, z1, x2, z2, normalDir, h = wallH) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.02) return;
    const shape = makeRectShape(0, len, 0, h);
    const mesh = new THREE.Mesh(applyMetricTileUVs(new THREE.ShapeGeometry(shape), 0), extCladMat);
    if (normalDir === '-Z') {
      mesh.position.set(x2, 0, z1);
      mesh.rotation.y = Math.PI;
    } else if (normalDir === '+Z') {
      mesh.position.set(x1, 0, z1);
      mesh.rotation.y = 0;
    } else if (normalDir === '+X') {
      mesh.position.set(x1, 0, z2);
      mesh.rotation.y = Math.PI / 2;
    } else if (normalDir === '-X') {
      mesh.position.set(x1, 0, z1);
      mesh.rotation.y = -Math.PI / 2;
    }
    mesh.userData.nonPickable = true;
    parent.add(mesh);
  };

  // Our room's north exterior wall tile cladding
  addExtTileClad(roomGroup, -1.912, -2.352, 1.912, -2.352, '-Z', wallH);

  // Old fake outsideBuilding wall removed — replaced by real solid OSM 民權經典 neighbor tower (#68) in neighborhood.js!

  // Shared animation arrays for all interactive doors, sliding doors & toilets
  const animatedDoors = [];
  const animatedSliders = [];
  const animatedToilets = [];
  const collisionWalls = [backW1, backW2, rightW1, entryNorthW, leftW1, leftW2, leftWUnder, leftWOver];
  const collisionDoorMeshes = [];
  const walkableFloors = [floor];
  const toiletMap = new Map();
  floor.userData.nonPickable = true;
  [backW1, backW2, rightW1, entryNorthW, entryDoorHeader, leftW1, leftW2, leftWUnder, leftWOver, leftOuterClad].forEach((m) => {
    m.userData.nonPickable = true;
  });

  const doorStateMap = new Map();
  const addInteractiveDoor = (parent, { id, title, hingeX, hingeZ, width, dirX, dirZ, openAngle, mat, height = 2.15, addHeader = true, headerMat = null }) => {
    const pivot = new THREE.Group();
    pivot.position.set(hingeX, 0, hingeZ);
    const isAlongX = Math.abs(dirX) >= Math.abs(dirZ);
    const w = isAlongX ? width : 0.06;
    const d = isAlongX ? 0.06 : width;
    const panel = makeBox(w, height, d, mat, (dirX * width) / 2, height / 2, (dirZ * width) / 2, false);
    const handleX = dirX * (width - 0.12);
    const handleZ = dirZ * (width - 0.12);
    const handle = makeBox(isAlongX ? 0.09 : 0.1, 0.03, isAlongX ? 0.1 : 0.09, chromeMat, handleX, 1.02, handleZ, false);
    // Invisible generous hitbox around door handle so clicking near the handle ALWAYS opens/closes the door!
    const handleHit = new THREE.Mesh(
      new THREE.BoxGeometry(isAlongX ? 0.28 : 0.26, 0.32, isAlongX ? 0.26 : 0.28),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    handleHit.position.set(handleX, 1.02, handleZ);
    pivot.add(panel, handle, handleHit);
    parent.add(pivot);
    // Wall header (門楣) above every room door so all doorways are cleanly framed
    if (addHeader && wallH - height > 0.05) {
      const hdrH = wallH - height;
      const hdr = makeBox(
        isAlongX ? width + 0.06 : 0.12,
        hdrH,
        isAlongX ? 0.12 : width + 0.06,
        headerMat || planInnerMat,
        hingeX + (dirX * width) / 2,
        height + hdrH / 2,
        hingeZ + (dirZ * width) / 2,
        false
      );
      hdr.userData.nonPickable = true;
      parent.add(hdr);
    }
    const state = { id, title, pivot, panel, width, angle: 0, target: 0, openAngle, isOpen: () => Math.abs(state.target) > 0.05 };
    animatedDoors.push(state);
    collisionDoorMeshes.push(panel);
    doorStateMap.set(id, state);
    register(pivot, id, title, '點擊可開／關這扇門！', () => {
      state.target = state.target === 0 ? state.openAngle : 0;
    });
    return state;
  };

  const addInteractiveSlidingDoor = (parent, { id, title, x, z, spanZ, slideDeltaZ, height = 2.25, frameMat = null }) => {
    const fMat = frameMat || matteBlackMat;
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    // Wall header (門楣) above sliding glass door
    if (wallH - height > 0.05) {
      const hdrH = wallH - height;
      const hdr = makeBox(0.14, hdrH, spanZ + 0.08, planWallMat, x, height + hdrH / 2, z, false);
      hdr.userData.nonPickable = true;
      parent.add(hdr);
    }
    // Fixed outer track frame
    parent.add(makeBox(0.08, 0.06, spanZ, fMat, x, height, z, false));
    // Fixed pane (north half) — ALWAYS solid so nobody walks through glass!
    const fixedPane = makeBox(0.08, height, spanZ / 2, glassSlideMat, x - 0.015, height / 2, z - spanZ / 4, false);
    fixedPane.userData.nonPickable = true;
    parent.add(fixedPane);
    collisionWalls.push(fixedPane);
    // Sliding pane (south half)
    const pane = makeBox(0.05, height, spanZ / 2 + 0.04, glassSlideMat, 0.015, height / 2, spanZ / 4, false);
    const frameL = makeBox(0.06, height, 0.05, fMat, 0.015, height / 2, 0, false);
    const frameR = makeBox(0.06, height, 0.05, fMat, 0.015, height / 2, spanZ / 2, false);
    const handle = makeBox(0.08, 0.18, 0.03, chromeMat, 0.015, 1.08, 0.08, false);
    grp.add(pane, frameL, frameR, handle);
    parent.add(grp);
    const state = { id, title, grp, pane, panel: pane, baseZ: z, offset: 0, target: 0, slideDeltaZ, isOpen: () => Math.abs(state.target) > 0.1 };
    animatedSliders.push(state);
    collisionDoorMeshes.push(pane);
    doorStateMap.set(id, state);
    register(grp, id, title, '點擊可左右滑動開關玻璃拉門！', () => {
      state.target = state.target === 0 ? state.slideDeltaZ : 0;
    });
    return state;
  };

  const addInteractiveToilet = (parent, { id, title, x, z, rotY = 0 }) => {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = rotY;
    // Ceramic pedestal & bowl
    grp.add(makeBox(0.36, 0.38, 0.44, ceramicWhiteMat, 0, 0.19, 0.06, false));
    // Tank behind bowl (-Z local)
    grp.add(makeBox(0.38, 0.44, 0.2, ceramicWhiteMat, 0, 0.56, -0.18, false));
    // Chrome flush button on top of tank
    const flushBtn = makeBox(0.06, 0.02, 0.06, chromeMat, 0, 0.79, -0.18, false);
    // Water disc inside bowl (spins & ripples when flushing)
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.82 });
    const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.02, 16), waterMat);
    waterDisc.position.set(0, 0.34, 0.08);
    // Cute coiled poop inside bowl (appears after using toilet, swirls away on flush!)
    const poopMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.72 });
    const poopGroup = new THREE.Group();
    poopGroup.position.set(0, 0.355, 0.08);
    const p1 = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.018, 8, 14), poopMat);
    p1.rotation.x = Math.PI / 2;
    const p2 = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.015, 8, 12), poopMat);
    p2.rotation.x = Math.PI / 2;
    p2.position.y = 0.022;
    const p3 = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.032, 10), poopMat);
    p3.position.y = 0.045;
    poopGroup.add(p1, p2, p3);
    poopGroup.visible = false;
    // Hinged toilet lid
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.39, -0.08);
    const lidMesh = makeBox(0.35, 0.03, 0.38, ceramicWhiteMat, 0, 0.015, 0.19, false);
    lidPivot.add(lidMesh);
    grp.add(flushBtn, waterDisc, poopGroup, lidPivot);
    parent.add(grp);

    const state = { lidPivot, waterDisc, poopGroup, lidOpen: false, lidAngle: 0, flushTimer: 0, hasPoop: false };
    animatedToilets.push(state);
    toiletMap.set(id, {
      seatPos: new THREE.Vector3(x + Math.sin(rotY) * 0.08, 0, z + Math.cos(rotY) * 0.08),
      facingY: rotY,
      hasPoop: () => state.hasPoop,
      openLid: () => {
        state.lidOpen = true;
      },
      leavePoop: () => {
        state.hasPoop = true;
        state.poopGroup.visible = true;
        state.poopGroup.scale.setScalar(1);
        state.lidOpen = true;
      },
      flush: () => {
        state.hasPoop = false;
        state.lidOpen = false;
        state.flushTimer = 1.6;
      }
    });
    register(grp, id, title, '點擊讓角色走去坐馬桶上廁所，上完會留下便便，再點一次即可沖水！', () => {});
    return state;
  };

  // ── OTHER APARTMENT ROOMS' OUTER WALLS & FURNITURE (Toggleable per floor plan) ──
  // Hallway west wall is flush at x = +2.78 (Bedroom 2 pulled deeper to +2.78 so our entryway does NOT protrude!)
  const otherRoomsGroup = new THREE.Group();
  const planWallMat = new THREE.MeshStandardMaterial({
    color: 0xd8dce3,
    roughness: 0.86,
    metalness: 0.02
  });
  const planInnerMat = new THREE.MeshStandardMaterial({
    color: 0xe6e9ef,
    roughness: 0.88
  });
  const otherFloorTileTex = tex.floorTileTex.clone();
  otherFloorTileTex.needsUpdate = true;
  otherFloorTileTex.wrapS = THREE.RepeatWrapping;
  otherFloorTileTex.wrapT = THREE.RepeatWrapping;
  otherFloorTileTex.repeat.set(4, 4);
  const planFloorMat = new THREE.MeshStandardMaterial({
    map: otherFloorTileTex,
    color: 0xffffff,
    roughness: 0.26,
    metalness: 0.05
  });
  const livingFloorMat = new THREE.MeshStandardMaterial({
    map: otherFloorTileTex,
    color: 0xffffff,
    roughness: 0.26,
    metalness: 0.05
  });
  const planRailingMat = new THREE.MeshStandardMaterial({
    color: 0x5c6470,
    roughness: 0.5,
    metalness: 0.35
  });
  const darkWoodFurnMat = new THREE.MeshStandardMaterial({ color: 0x4b3222, roughness: 0.55 });
  const warmWoodFurnMat = new THREE.MeshStandardMaterial({ color: 0x9b7653, roughness: 0.65 });
  const deepGreenMat = new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.56 });
  const creamSofaMat = new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.85 });
  const redFabricMat = new THREE.MeshStandardMaterial({ color: 0xa82e2e, roughness: 0.82 });
  const ceramicWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f7f9, roughness: 0.25 });
  const glassSlideMat = new THREE.MeshPhysicalMaterial({
    color: 0xbcd8ee,
    transparent: true,
    opacity: 0.32,
    roughness: 0.08,
    metalness: 0.15
  });
  const plantLeafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a44, roughness: 0.8 });
  const plantLeafLightMat = new THREE.MeshStandardMaterial({ color: 0x5fa658, roughness: 0.78 });
  const plantLeafDarkMat = new THREE.MeshStandardMaterial({ color: 0x24562e, roughness: 0.84 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0x9e5a3c, roughness: 0.85 });

  const addPlanWall = (x1, z1, x2, z2, thickness = 0.14, h = wallH, mat = planWallMat) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const isHoriz = Math.abs(dx) >= Math.abs(dz);
    const w = isHoriz ? len : thickness;
    const d = isHoriz ? thickness : len;
    const mesh = makeBox(w, h, d, mat, (x1 + x2) / 2, h / 2, (z1 + z2) / 2, false);
    mesh.userData.nonPickable = true;
    otherRoomsGroup.add(mesh);
    if (h >= 0.75) collisionWalls.push(mesh);
  };
  const addPlanFloor = (x1, z1, x2, z2, mat = planFloorMat) => {
    const w = x2 - x1;
    const d = z2 - z1;
    // Scale tile texture repeat proportionally so every room & kitchen has large, uniform floor tiles!
    const slabTex = tex.floorTileTex.clone();
    slabTex.needsUpdate = true;
    slabTex.wrapS = THREE.RepeatWrapping;
    slabTex.wrapT = THREE.RepeatWrapping;
    slabTex.repeat.set(Math.max(1, w / 2.2), Math.max(1, d / 2.2));
    const slabMat = mat.clone();
    slabMat.map = slabTex;
    const mesh = makeBox(w, 0.12, d, slabMat, (x1 + x2) / 2, -0.08, (z1 + z2) / 2, false);
    mesh.userData.nonPickable = true;
    otherRoomsGroup.add(mesh);
    walkableFloors.push(mesh);
  };
  const addFurn = (w, h, d, mat, x, y, z) => {
    const mesh = makeBox(w, h, d, mat, x, y, z, false);
    otherRoomsGroup.add(mesh);
    return mesh;
  };

  // Floor slabs for the rest of the apartment (our room & entryway untouched)
  addPlanFloor(1.91, -2.28, 9.65, 1.55);                  // Guest Bath + Master Bath + Master Bed north
  addPlanFloor(2.84, 1.55, 9.65, 2.57);                   // Hallway north + Master Bed south strip
  addPlanFloor(-1.85, 2.57, 9.65, 6.25);                  // Bedroom 2 + Hallway + Walk-in Closet + Bedroom 3
  addPlanFloor(-2.05, 6.25, -0.55, 10.65);                // Work Balcony
  addPlanFloor(-0.55, 6.25, 9.65, 10.65, livingFloorMat); // Dining + Living Room (glossy cream tiles)
  addPlanFloor(9.65, 6.25, 11.05, 10.65);                 // Front Balcony
  addPlanFloor(-2.05, 10.65, 1.65, 12.75);                // Kitchen (south-west protrusion)

  // North exterior perimeter wall (z = -2.28, east of our room to Master Bedroom NE corner)
  addPlanWall(1.91, -2.28, 9.65, -2.28);
  addExtTileClad(otherRoomsGroup, 1.91, -2.36, 9.73, -2.36, '-Z', wallH);

  // East/South exterior perimeter wall (x = 9.65, Master Bedroom window + Piano Study window + Living Room sliding glass door)
  addPlanWall(9.65, -2.28, 9.65, -1.10);
  addPlanWall(9.65, 1.15, 9.65, 3.11);
  // Master Bedroom east window (z: -1.10..1.15, y: 1.02..2.32 — above headboard, looking straight out to courtyard!)
  const masterWinUnder = makeBox(0.14, 1.02, 2.25, planWallMat, 9.65, 0.51, 0.025, false);
  masterWinUnder.userData.nonPickable = true;
  otherRoomsGroup.add(masterWinUnder);
  collisionWalls.push(masterWinUnder);
  const masterWinOver = makeBox(0.14, wallH - 2.32, 2.25, planWallMat, 9.65, 2.32 + (wallH - 2.32) / 2, 0.025, false);
  masterWinOver.userData.nonPickable = true;
  otherRoomsGroup.add(masterWinOver);
  const masterWinGlass = makeBox(0.05, 1.30, 2.20, glassSlideMat, 9.65, 1.67, 0.025, false);
  masterWinGlass.userData.nonPickable = true;
  otherRoomsGroup.add(masterWinGlass);
  collisionWalls.push(masterWinGlass);
  const masterWinFrameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.65 });
  otherRoomsGroup.add(
    makeBox(0.10, 0.055, 2.26, masterWinFrameMat, 9.65, 1.045, 0.025, false),
    makeBox(0.10, 0.055, 2.26, masterWinFrameMat, 9.65, 2.295, 0.025, false),
    makeBox(0.10, 1.30, 0.055, masterWinFrameMat, 9.65, 1.67, -1.075, false),
    makeBox(0.10, 1.30, 0.055, masterWinFrameMat, 9.65, 1.67, 1.125, false),
    makeBox(0.08, 1.30, 0.045, masterWinFrameMat, 9.65, 1.67, 0.025, false)
  );
  addPlanWall(9.65, 5.59, 9.65, 6.25);
  const pianoWinUnder = makeBox(0.14, 0.82, 2.48, planWallMat, 9.65, 0.41, 4.35, false);
  pianoWinUnder.userData.nonPickable = true;
  otherRoomsGroup.add(pianoWinUnder);
  collisionWalls.push(pianoWinUnder);
  const pianoWinOver = makeBox(0.14, wallH - 2.27, 2.48, planWallMat, 9.65, 2.27 + (wallH - 2.27) / 2, 4.35, false);
  pianoWinOver.userData.nonPickable = true;
  otherRoomsGroup.add(pianoWinOver);
  addPlanWall(9.65, 6.25, 9.65, 7.2, 0.14, wallH);
  addPlanWall(9.65, 9.7, 9.65, 10.65, 0.14, wallH);
  // Header wall above Living Room sliding glass door (z: 7.2..9.7, y: 2.2..wallH)
  const balcSliderOver = makeBox(0.14, wallH - 2.2, 2.5, planWallMat, 9.65, 2.2 + (wallH - 2.2) / 2, 8.45, false);
  balcSliderOver.userData.nonPickable = true;
  otherRoomsGroup.add(balcSliderOver);
  // ONE continuous exterior tile cladding sheet along x = 9.73 from z = -2.36 to z = 10.73!
  // Punches holes for Master Bedroom window (z: -1.10..1.15, y: 1.02..2.32), Piano Room window (z: 3.11..5.59, y: 0.82..2.27),
  // AND Front Balcony sliding door (z: 7.20..9.70, y: 0..2.20) so tile stripes remain 100% continuous!
  const eastOuterShape = makeRectShape(0, 10.73 + 2.36, 0, wallH); // local X = 10.73 - worldZ
  const masterWinHole = new THREE.Path();
  masterWinHole.moveTo(10.73 - 1.15, 1.02);
  masterWinHole.lineTo(10.73 - 1.15, 2.32);
  masterWinHole.lineTo(10.73 - (-1.10), 2.32);
  masterWinHole.lineTo(10.73 - (-1.10), 1.02);
  masterWinHole.closePath();
  eastOuterShape.holes.push(masterWinHole);
  const pianoWinHole = new THREE.Path();
  pianoWinHole.moveTo(10.73 - 5.59, 0.82);
  pianoWinHole.lineTo(10.73 - 5.59, 2.27);
  pianoWinHole.lineTo(10.73 - 3.11, 2.27);
  pianoWinHole.lineTo(10.73 - 3.11, 0.82);
  pianoWinHole.closePath();
  eastOuterShape.holes.push(pianoWinHole);
  const balcDoorHole = new THREE.Path();
  balcDoorHole.moveTo(10.73 - 9.7, 0.0);
  balcDoorHole.lineTo(10.73 - 9.7, 2.2);
  balcDoorHole.lineTo(10.73 - 7.2, 2.2);
  balcDoorHole.lineTo(10.73 - 7.2, 0.0);
  balcDoorHole.closePath();
  eastOuterShape.holes.push(balcDoorHole);
  const eastOuterClad = new THREE.Mesh(applyMetricTileUVs(new THREE.ShapeGeometry(eastOuterShape), 0), extCladMat);
  eastOuterClad.position.set(9.73, 0, 10.73);
  eastOuterClad.rotation.y = Math.PI / 2;
  eastOuterClad.userData.nonPickable = true;
  otherRoomsGroup.add(eastOuterClad);
  // Interactive Deep-Green-framed sliding glass doors between Living Room & Front Balcony
  addInteractiveSlidingDoor(otherRoomsGroup, {
    id: 'door_front_balcony',
    title: '前陽台深綠落地玻璃拉門',
    x: 9.65,
    z: 8.45,
    spanZ: 2.5,
    slideDeltaZ: -1.15,
    frameMat: deepGreenMat
  });

  // Front Balcony (East of Living Room, x: 9.65..11.05, z: 6.25..10.65)
  addPlanWall(9.65, 6.25, 11.05, 6.25, 0.12, 1.1, deepGreenMat);
  addPlanWall(11.05, 6.25, 11.05, 10.65, 0.12, 1.1, deepGreenMat);
  addPlanWall(9.65, 10.65, 11.05, 10.65, 0.14, wallH);

  // South/West exterior perimeter wall (Living Room + Dining + Entrance + Front Balcony side, x: 1.65..11.12, z: 10.65)
  addPlanWall(9.1, 10.65, 9.65, 10.65); // East of front entrance door
  addPlanWall(1.65, 10.65, 8.0, 10.65); // Main wall (front door at x: 8.0..9.1)
  // ONE continuous exterior tile cladding sheet along z = 10.73 from x = 1.65 to x = 11.12 with entrance door cutout (x: 8.0..9.1, y: 0..2.20)
  const southOuterShape = makeRectShape(1.65, 11.12, 0, wallH);
  const frontDoorHole = new THREE.Path();
  frontDoorHole.moveTo(8.0, 0.0);
  frontDoorHole.lineTo(8.0, 2.2);
  frontDoorHole.lineTo(9.1, 2.2);
  frontDoorHole.lineTo(9.1, 0.0);
  frontDoorHole.closePath();
  southOuterShape.holes.push(frontDoorHole);
  const southOuterClad = new THREE.Mesh(applyMetricTileUVs(new THREE.ShapeGeometry(southOuterShape), 0), extCladMat);
  southOuterClad.position.set(0, 0, 10.73);
  southOuterClad.userData.nonPickable = true;
  otherRoomsGroup.add(southOuterClad);
  // Interactive Front Entrance Door (Deep Green on BOTH interior and exterior faces!)
  const frontDoorState = addInteractiveDoor(otherRoomsGroup, {
    id: 'door_front_entrance',
    title: '深綠玄關大門',
    hingeX: 9.08,
    hingeZ: 10.65,
    width: 1.06,
    dirX: -1,
    dirZ: 0,
    openAngle: -Math.PI * 0.45,
    mat: deepGreenMat,
    height: 2.2,
    headerMat: planWallMat
  });
  if (frontDoorState?.panel) {
    // Matching deep-green double-sided recessed panel moldings & chrome handles on both inside (-Z) and outside (+Z)
    const dgTrimMat = new THREE.MeshStandardMaterial({ color: 0x143326, roughness: 0.52 });
    const extras = [
      makeBox(0.84, 0.78, 0.012, dgTrimMat, 0, 0.42, -0.028, false),
      makeBox(0.84, 0.78, 0.012, dgTrimMat, 0, -0.45, -0.028, false),
      makeBox(0.84, 0.78, 0.012, dgTrimMat, 0, 0.42, 0.028, false),
      makeBox(0.84, 0.78, 0.012, dgTrimMat, 0, -0.45, 0.028, false),
      makeBox(0.11, 0.024, 0.032, chromeMat, -0.38, -0.04, -0.04, false),
      makeBox(0.11, 0.024, 0.032, chromeMat, -0.38, -0.04, 0.04, false)
    ];
    extras.forEach((m) => {
      m.userData.interactId = frontDoorState.id;
      m.userData.title = frontDoorState.title;
      frontDoorState.panel.add(m);
    });
  }

  // ── 10F ELEVATOR HALLWAY OUTSIDE FRONT ENTRANCE (x: 6.85..10.20, z: 10.65..13.20) ──
  // Matches IMG_5197.MOV: beige & black marble floor, cream plaster + beige wainscoting walls, black granite elevator surround,
  // RIGHT-side floor-standing fire extinguisher (2x size + nozzle hose), exterior floor indicator ABOVE call buttons,
  // and east dark-framed window looking out into the U-shaped community courtyard!
  const elevMarbleFloorMat = new THREE.MeshStandardMaterial({ map: tex.elevMarbleFloorTex, roughness: 0.22, metalness: 0.08 });
  const elevLobbyWallMat = new THREE.MeshStandardMaterial({ map: tex.elevLobbyWallTex, roughness: 0.62, metalness: 0.04 });
  const elevGraniteMat = new THREE.MeshStandardMaterial({ color: 0x171a20, roughness: 0.22, metalness: 0.25 });
  const elevMetalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.78 });
  const elevDarkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.65 });
  const elevSteelWallMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.72 });
  addPlanFloor(6.92, 10.65, 10.20, 14.40, elevMarbleFloorMat);
  // 10F Elevator Cabin floor (strictly separated x: 5.58..6.78, y = 0.004 — zero z-fighting!)
  const elev10CabFloor = makeBox(1.20, 0.008, 1.24, elevMarbleFloorMat, 6.18, 0.004, 12.0, false);
  elev10CabFloor.name = 'walkable_floor';
  otherRoomsGroup.add(elev10CabFloor);
  walkableFloors.push(elev10CabFloor);

  // Hallway walls enclosing the landing (our side gap z: 10.65..11.35 = 0.70m; neighbor side gap z: 12.65..14.40 = 1.75m = 2.5x!)
  addPlanWall(6.91, 14.40, 10.20, 14.40, 0.14, wallH, elevLobbyWallMat);
  addPlanWall(6.91, 10.65, 6.91, 11.32, 0.10, wallH, elevLobbyWallMat);
  addPlanWall(6.91, 12.68, 6.91, 14.40, 0.10, wallH, elevLobbyWallMat);
  // Emergency Exit Fire Door (安全逃生門) on the elevator west wall (x = 6.91, z = 13.68, south of elevator call panel!)
  const exitDoorGrp = new THREE.Group();
  exitDoorGrp.position.set(6.97, 0, 13.68);
  const exitSteelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.42, metalness: 0.55 });
  const exitFrameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.4 });
  const exitSignCanvas = document.createElement('canvas');
  exitSignCanvas.width = 192; exitSignCanvas.height = 64;
  const exCtx = exitSignCanvas.getContext('2d');
  exCtx.fillStyle = '#059669';
  exCtx.fillRect(0, 0, 192, 64);
  exCtx.strokeStyle = '#d1fae5';
  exCtx.lineWidth = 4;
  exCtx.strokeRect(4, 4, 184, 56);
  exCtx.fillStyle = '#ffffff';
  exCtx.font = 'bold 28px sans-serif';
  exCtx.textAlign = 'center';
  exCtx.textBaseline = 'middle';
  exCtx.fillText('EXIT 安全門', 96, 34);
  const exitSignTex = new THREE.CanvasTexture(exitSignCanvas);
  exitSignTex.colorSpace = THREE.SRGBColorSpace;
  exitDoorGrp.add(
    makeBox(0.05, 2.18, 0.96, exitFrameMat, 0, 1.09, 0, false),
    makeBox(0.036, 2.10, 0.86, exitSteelMat, 0.015, 1.05, 0, false),
    // Small fire-door safety glass vision slit
    makeBox(0.044, 0.42, 0.14, glassSlideMat, 0.018, 1.54, -0.18, false),
    // Stainless steel horizontal panic push bar
    makeBox(0.055, 0.06, 0.64, chromeMat, 0.045, 1.02, 0, false),
    // Glowing green EXIT sign above door
    makeBox(0.035, 0.14, 0.40, new THREE.MeshStandardMaterial({ map: exitSignTex, emissive: 0x10b981, emissiveIntensity: 0.65, roughness: 0.3 }), 0.02, 2.34, 0, false)
  );
  otherRoomsGroup.add(exitDoorGrp);
  register(exitDoorGrp, 'elev_exit_door_10f', '十樓安全逃生門（EXIT）', '通往安全梯間的防火逃生門，上方配有常亮綠色 EXIT 安全門指示燈。');

  // 10F Neighbor's Apartment Front Door on south lobby wall (z = 14.40, directly opposite our front entrance!)
  const neighborDoorGrp = new THREE.Group();
  neighborDoorGrp.position.set(8.68, 0, 14.31);
  const nbTrimMat = new THREE.MeshStandardMaterial({ color: 0x143326, roughness: 0.52 });
  const nbFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
  const nbPlaqueCanvas = document.createElement('canvas');
  nbPlaqueCanvas.width = 160; nbPlaqueCanvas.height = 64;
  const npCtx = nbPlaqueCanvas.getContext('2d');
  npCtx.fillStyle = '#1e293b';
  npCtx.fillRect(0, 0, 160, 64);
  npCtx.strokeStyle = '#d4af37';
  npCtx.lineWidth = 4;
  npCtx.strokeRect(4, 4, 152, 56);
  npCtx.fillStyle = '#fde68a';
  npCtx.font = 'bold 30px sans-serif';
  npCtx.textAlign = 'center';
  npCtx.textBaseline = 'middle';
  npCtx.fillText('10F-B', 80, 34);
  const nbPlaqueTex = new THREE.CanvasTexture(nbPlaqueCanvas);
  nbPlaqueTex.colorSpace = THREE.SRGBColorSpace;
  neighborDoorGrp.add(
    // Outer metal frame
    makeBox(1.18, 2.26, 0.06, nbFrameMat, 0, 1.13, 0, false),
    // Deep-green security door leaf matching our front entrance
    makeBox(1.04, 2.18, 0.045, deepGreenMat, 0, 1.09, -0.025, false),
    // Recessed moldings
    makeBox(0.80, 0.76, 0.014, nbTrimMat, 0, 1.52, -0.052, false),
    makeBox(0.80, 0.76, 0.014, nbTrimMat, 0, 0.64, -0.052, false),
    // Chrome handle & deadbolt + peephole
    makeBox(0.12, 0.026, 0.04, chromeMat, 0.36, 1.04, -0.062, false),
    makeBox(0.04, 0.04, 0.02, chromeMat, 0.38, 1.16, -0.055, false),
    new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 12), chromeMat),
    // Door number plaque (10F-B)
    makeBox(0.18, 0.075, 0.014, new THREE.MeshStandardMaterial({ map: nbPlaqueTex, roughness: 0.35 }), 0, 1.78, -0.056, false),
    // Side doorbell button on wall right of frame
    makeBox(0.06, 0.11, 0.022, elevMetalMat, 0.68, 1.32, -0.015, false),
    makeBox(0.028, 0.036, 0.026, new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.45 }), 0.68, 1.32, -0.022, false),
    // Welcome doormat on lobby marble floor
    makeBox(0.76, 0.014, 0.46, new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.92 }), 0, 0.008, -0.34, false)
  );
  neighborDoorGrp.children[6].rotation.x = Math.PI / 2;
  neighborDoorGrp.children[6].position.set(0, 1.52, -0.055);
  otherRoomsGroup.add(neighborDoorGrp);
  register(neighborDoorGrp, 'neighbor_door_10f', '隔壁鄰居大門（10F-B）', '十樓梯廳對面的隔壁鄰居家大門，目前門扇緊閉，不好意思打擾鄰居喔。');

  // East window wall (x = 10.20, spans z: 10.65..14.40): lower sill (y:0..0.95), upper header (y:2.35..wallH), solid glass pane & dark aluminum frame
  addPlanWall(10.20, 10.65, 10.20, 14.40, 0.14, 0.95, elevLobbyWallMat);
  const elevWinHeader = makeBox(0.14, wallH - 2.35, 3.75, elevLobbyWallMat, 10.20, 2.35 + (wallH - 2.35) / 2, 12.525, false);
  elevWinHeader.userData.nonPickable = true;
  otherRoomsGroup.add(elevWinHeader);
  const elevWinGlass = makeBox(0.06, 1.40, 3.55, glassSlideMat, 10.20, 1.65, 12.525, false);
  elevWinGlass.userData.nonPickable = true;
  otherRoomsGroup.add(elevWinGlass);
  collisionWalls.push(elevWinGlass); // Solid glass — cannot pass through!
  // Dark aluminum window frame + mullions + green Christmas wreath hanging on window
  otherRoomsGroup.add(
    makeBox(0.10, 0.06, 3.72, elevDarkMetalMat, 10.20, 0.98, 12.525, false),
    makeBox(0.10, 0.06, 3.72, elevDarkMetalMat, 10.20, 2.32, 12.525, false),
    makeBox(0.10, 1.40, 0.06, elevDarkMetalMat, 10.20, 1.65, 10.72, false),
    makeBox(0.10, 1.40, 0.06, elevDarkMetalMat, 10.20, 1.65, 14.33, false),
    makeBox(0.08, 1.40, 0.045, elevDarkMetalMat, 10.20, 1.65, 12.525, false),
    makeBox(0.08, 0.045, 3.60, elevDarkMetalMat, 10.20, 1.38, 12.525, false)
  );
  // Green wreath on 10F lobby window
  const lobbyWreath = new THREE.Group();
  lobbyWreath.position.set(10.12, 1.82, 11.45);
  lobbyWreath.rotation.y = Math.PI / 2;
  const lwRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.042, 8, 18), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.72 }));
  const lwBow = makeBox(0.09, 0.07, 0.03, new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 }), 0, 0.16, 0.03, false);
  lobbyWreath.add(lwRing, lwBow);
  otherRoomsGroup.add(lobbyWreath);

  // ── UNIFIED COMMUNITY COURTYARD (Spans Master Bedroom, Piano Study, Living Room, 10F Lobby AND connects directly to 1F Lobby!) ──
  // Uses crisp procedural apartment facades (matching v52 style) + animated Central Courtyard Fountain (中庭噴水池)!
  const makeBuildingFacadeTex = (hasStairShaft = false, repeatX = 1, repeatY = 1) => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#c9c4ba';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(100,95,88,0.18)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 512; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
    const cols = 8, rows = 12;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (hasStairShaft && (col === 3 || col === 4)) continue;
        const wx = 14 + col * 62;
        const wy = 16 + r * 41;
        ctx.fillStyle = '#475569';
        ctx.fillRect(wx, wy, 44, 28);
        ctx.fillStyle = (r + col) % 3 === 0 ? '#7dd3fc' : '#64748b';
        ctx.fillRect(wx + 3, wy + 3, 38, 16);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(wx, wy + 20, 44, 8);
      }
    }
    if (hasStairShaft) {
      const sx = 200, sw = 112;
      ctx.fillStyle = '#5eead4';
      ctx.fillRect(sx, 0, sw, 512);
      const sg = ctx.createLinearGradient(sx, 0, sx + sw, 0);
      sg.addColorStop(0, '#0f766e');
      sg.addColorStop(0.5, '#67e8f9');
      sg.addColorStop(1, '#115e59');
      ctx.fillStyle = sg;
      ctx.fillRect(sx + 6, 0, sw - 12, 512);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      for (let y = 0; y < 512; y += 41) { ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx + sw, y); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(sx + sw / 2, 0); ctx.lineTo(sx + sw / 2, 512); ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    return t;
  };
  const facadeOppMat = new THREE.MeshStandardMaterial({ map: makeBuildingFacadeTex(true, 2, 1.3), roughness: 0.72 });
  const facadeSideMat = new THREE.MeshStandardMaterial({ map: makeBuildingFacadeTex(false, 1.4, 1.3), roughness: 0.72 });
  const roofTrimMat = new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.8 });

  const skyGradCanvas = document.createElement('canvas');
  skyGradCanvas.width = 256; skyGradCanvas.height = 256;
  const sctx = skyGradCanvas.getContext('2d');
  const sGrad = sctx.createLinearGradient(0, 0, 0, 256);
  sGrad.addColorStop(0, '#38bdf8');
  sGrad.addColorStop(0.62, '#bae6fd');
  sGrad.addColorStop(1, '#f8fafc');
  sctx.fillStyle = sGrad;
  sctx.fillRect(0, 0, 256, 256);
  sctx.fillStyle = 'rgba(255,255,255,0.85)';
  [[48, 66, 38, 16], [138, 50, 52, 20], [208, 82, 40, 15], [96, 114, 44, 14]].forEach(([cx, cy, rx, ry]) => {
    sctx.beginPath(); sctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); sctx.fill();
  });
  const courtyardSkyMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(skyGradCanvas), side: THREE.DoubleSide });
  const courtyardPaverMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.86 });
  const courtyardWalkMat = new THREE.MeshStandardMaterial({ color: 0xd6c7b2, roughness: 0.84 });
  const fountainStoneMat = new THREE.MeshStandardMaterial({ color: 0xe7e2d8, roughness: 0.62, metalness: 0.05 });
  const fountainWaterMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.14, metalness: 0.22, transparent: true, opacity: 0.86 });
  const fountainSprayMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0xbae6fd, emissiveIntensity: 0.35, transparent: true, opacity: 0.78, roughness: 0.1 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.88 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const courtyardFountains = [];
  const seatMap = new Map();

  function buildCommunityCourtyard(baseY, includeWestOwnBuilding = false) {
    const grp = new THREE.Group();
    grp.position.y = baseY;

    // Full Square Community Courtyard Garden filling the entire interior block between the textured towers (x: 11.1..55.2, z: -6.1..31.8)
    const plaza = makeBox(44.2, 0.16, 38.0, courtyardPaverMat, 33.2, -0.08, 12.85, false);
    plaza.name = 'walkable_floor';
    grp.add(plaza);

    // Symmetrical Square Garden lawn quadrants (framed around wide, completely unobstructed stone avenues!)
    const gardenLawnMat = new THREE.MeshStandardMaterial({ color: 0x3f7a44, roughness: 0.90 });
    const gardenBorderMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.72 });
    const flowerPinkMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.7 });
    const flowerGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.7 });
    // 4 neat square lawn beds flanking the grand cross walkways (leaving central fountain x=18,z=11.9 & south lobby avenue x:27.2..38.4,z:-6..12 100% clear!)
    const lawnBeds = [
      { cx: 21.8, cz: 21.0, w: 12.4, d: 8.4 },   // North-East garden bed
      { cx: 45.2, cz: 20.5, w: 13.6, d: 8.6 },   // North-West garden bed
      { cx: 45.6, cz: 2.2, w: 13.2, d: 10.6 },   // South-West garden bed
      { cx: 19.8, cz: 1.5, w: 9.8, d: 9.4 }      // South-East garden bed (stops well clear of south lobby x=27.2..38.4!)
    ];
    lawnBeds.forEach((bed, idx) => {
      const curb = makeBox(bed.w + 0.5, 0.14, bed.d + 0.5, gardenBorderMat, bed.cx, 0.07, bed.cz, false);
      const lawn = makeBox(bed.w, 0.16, bed.d, gardenLawnMat, bed.cx, 0.09, bed.cz, false);
      grp.add(curb, lawn);
      // Corner ornamental trees + flower clusters inside each garden quadrant
      const ox = bed.w * 0.34, oz = bed.d * 0.32;
      [[-ox, -oz], [ox, oz]].forEach(([dx, dz]) => {
        const tx = bed.cx + dx, tz = bed.cz + dz;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.5, 10), trunkMat);
        trunk.position.set(tx, 1.40, tz);
        const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.18, 1), plantLeafMat);
        canopy.position.set(tx, 3.05, tz);
        grp.add(trunk, canopy);
      });
      // Low flower border bushes along the bed center
      const fMat = idx % 2 === 0 ? flowerPinkMat : flowerGoldMat;
      for (let k = -1; k <= 1; k++) {
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), hedgeMat);
        bush.scale.set(1.2, 0.72, 1.2);
        bush.position.set(bed.cx + k * 2.2, 0.38, bed.cz);
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), fMat);
        bloom.position.set(bed.cx + k * 2.2, 0.62, bed.cz);
        grp.add(bush, bloom);
      }
    });

    // Warm stone grand promenades: East elevator lobby -> Fountain -> West wing & straight South into 2-Story Main Lobby!
    const centralRing = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 0.016, 32), courtyardWalkMat);
    centralRing.position.set(18.0, 0.014, 11.9);
    const gardenCenterSquare = makeBox(9.0, 0.014, 9.0, courtyardWalkMat, 32.8, 0.011, 11.9, false);
    grp.add(
      centralRing,
      gardenCenterSquare,
      makeBox(42.0, 0.012, 4.2, courtyardWalkMat, 33.2, 0.009, 11.9, false),  // Main East-West boulevard
      makeBox(6.6, 0.014, 21.0, courtyardWalkMat, 32.8, 0.010, 4.2, false)    // Wide unobstructed South avenue into 2-Story Main Lobby!
    );

    // All fake decorative courtyard walls removed — the real solid OSM 民權經典 community buildings (#64, #66, #67, #68) in neighborhood.js directly surround the courtyard!

    // Sky is now shared globally via the world Sky Dome in neighborhood.js!

    // ── CENTRAL COURTYARD FOUNTAIN (中庭噴水池) at (x = 18.0, z = 11.9) ──
    const fGrp = new THREE.Group();
    fGrp.position.set(18.0, 0, 11.9);
    // Outer circular stone basin wall & rim
    const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.45, 0.52, 28, 1, true), fountainStoneMat);
    basinOuter.position.y = 0.26;
    const basinRim = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.12, 10, 32), fountainStoneMat);
    basinRim.rotation.x = Math.PI / 2;
    basinRim.position.y = 0.52;
    const basinFloor = new THREE.Mesh(new THREE.CylinderGeometry(2.32, 2.32, 0.08, 28), new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.4 }));
    basinFloor.position.y = 0.04;
    const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.26, 2.26, 0.04, 28), fountainWaterMat);
    waterDisc.position.y = 0.42;
    // Tiered center stone pedestal + lower & upper bowls
    const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.62, 0.85, 18), fountainStoneMat);
    pedBase.position.y = 0.46;
    const lowerBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 0.48, 0.24, 22), fountainStoneMat);
    lowerBowl.position.y = 0.96;
    const lowerBowlWater = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.03, 22), fountainWaterMat);
    lowerBowlWater.position.y = 1.06;
    const pedUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.62, 16), fountainStoneMat);
    pedUpper.position.y = 1.34;
    const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.26, 0.18, 20), fountainStoneMat);
    upperBowl.position.y = 1.70;
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 14), fountainStoneMat);
    finial.position.y = 1.94;
    // Animated central rising water jet
    const mainJet = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 1.35, 12), fountainSprayMat);
    mainJet.position.y = 2.68;
    const mainCrown = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), fountainSprayMat);
    mainCrown.position.y = 3.32;
    // 8 arching side water streams
    const sideJets = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 0.48, 1.74, Math.sin(ang) * 0.48),
        new THREE.Vector3(Math.cos(ang) * 1.15, 2.08, Math.sin(ang) * 1.15),
        new THREE.Vector3(Math.cos(ang) * 1.62, 0.44, Math.sin(ang) * 1.62)
      ]);
      const jet = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.022, 6, false), fountainSprayMat);
      sideJets.push(jet);
      fGrp.add(jet);
    }
    // 2 expanding water ripple rings on main pool surface
    const rippleMat1 = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    const rippleMat2 = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    const ripple1 = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.78, 28), rippleMat1);
    ripple1.rotation.x = -Math.PI / 2;
    ripple1.position.y = 0.455;
    const ripple2 = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.78, 28), rippleMat2);
    ripple2.rotation.x = -Math.PI / 2;
    ripple2.position.y = 0.458;
    fGrp.add(basinOuter, basinRim, basinFloor, waterDisc, pedBase, lowerBowl, lowerBowlWater, pedUpper, upperBowl, finial, mainJet, mainCrown, ripple1, ripple2);
    grp.add(fGrp);
    courtyardFountains.push({ mainJet, mainCrown, ripple1, ripple2, sideJets });

    if (includeWestOwnBuilding) {
      register(fGrp, 'courtyard_fountain', '社區中庭噴水池', '陽光灑落的中庭雙層石雕噴水池，水柱清涼飛濺，旁邊就是綠意盎然的社區花園！');
    }

    // Warm courtyard lamp posts framing the wide East-West & South-Lobby promenades (zero obstruction!)
    [[14.8, 9.2], [14.8, 14.6], [28.4, 7.6], [37.2, 7.6], [28.4, -2.8], [37.2, -2.8]].forEach(([lx, lz]) => {
      grp.add(
        makeBox(0.08, 3.0, 0.08, elevDarkMetalMat, lx, 1.5, lz, false),
        makeBox(0.28, 0.22, 0.28, new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.9 }), lx, 3.06, lz, false)
      );
    });

    return grp;
  }

  // Unified 1F courtyard now lives inside lobbyGroup at y = -27.8 (true 10F height: 9 full floors below our 10F apartment!)
  const FLOOR_1F_Y = -27.8;

  // Vertical Glass & Steel Elevator Shaft connecting 10F (y = 0) down to 1F Lobby (y = -11.5), always visible in God View!
  const elevShaftGroup = new THREE.Group();
  const shaftH = Math.abs(FLOOR_1F_Y);
  const shaftMidY = FLOOR_1F_Y / 2;
  const shaftGlassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.22,
    depthWrite: false
  });
  // 4 Structural steel corner columns + vertical guide rails + cables
  [[5.54, 11.34], [5.54, 12.66], [6.88, 11.34], [6.88, 12.66]].forEach(([cx, cz]) => {
    elevShaftGroup.add(makeBox(0.09, shaftH, 0.09, elevDarkMetalMat, cx, shaftMidY, cz, false));
  });
  elevShaftGroup.add(
    // Translucent glass shaft panels on back, north, south & front below 10F
    makeBox(0.03, shaftH, 1.32, shaftGlassMat, 5.54, shaftMidY, 12.0, false),
    makeBox(1.34, shaftH, 0.03, shaftGlassMat, 6.21, shaftMidY, 11.34, false),
    makeBox(1.34, shaftH, 0.03, shaftGlassMat, 6.21, shaftMidY, 12.66, false),
    makeBox(0.03, shaftH - 2.35, 1.32, shaftGlassMat, 6.88, shaftMidY + 1.175, 12.0, false),
    // Steel guide rails mounted cleanly along the back shaft wall (never piercing cab interior!)
    makeBox(0.04, shaftH, 0.05, chromeMat, 5.56, shaftMidY, 11.42, false),
    makeBox(0.04, shaftH, 0.05, chromeMat, 5.56, shaftMidY, 12.58, false)
  );
  // Dynamic hoist cables anchored at top of shaft (y = 2.65) ending cleanly at the cab ROOF (never piercing inside cab!)
  const elevCableL = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), chromeMat);
  const elevCableR = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), chromeMat);
  elevCableL.position.set(6.18, 2.5, 11.90);
  elevCableR.position.set(6.18, 2.5, 12.10);
  elevShaftGroup.add(elevCableL, elevCableR);

  // Floor marker beams along the shaft (9F..2F)
  for (let fi = 1; fi <= 8; fi++) {
    const fy = -fi * (shaftH / 9);
    elevShaftGroup.add(
      makeBox(1.36, 0.06, 0.06, elevDarkMetalMat, 6.21, fy, 11.34, false),
      makeBox(1.36, 0.06, 0.06, elevDarkMetalMat, 6.21, fy, 12.66, false)
    );
  }
  // REAL hollow 3D moving elevator cabin (brushed-steel walls, rear mirror + chrome handrail, ceiling light + PointLight, thick closed doors) that glides smoothly WITH the rider!
  const shaftCabMesh = new THREE.Group();
  const cabWallMat = new THREE.MeshStandardMaterial({ color: 0xbec7d4, roughness: 0.32, metalness: 0.62 });
  const cabFloorMat = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.58 });
  const cabMirrorMat = new THREE.MeshStandardMaterial({ color: 0xdbe6f2, roughness: 0.05, metalness: 0.92 });
  const cabLightMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 1.2 });
  const cabInteriorLight = new THREE.PointLight(0xfff4d6, 4.5, 5.5, 1.5);
  cabInteriorLight.position.set(6.18, 2.05, 12.0);
  shaftCabMesh.add(
    makeBox(1.28, 0.08, 1.30, cabFloorMat, 6.18, -0.02, 12.0, false),        // Solid cabin floor you stand on!
    makeBox(0.06, 2.34, 1.30, cabWallMat, 5.56, 1.17, 12.0, false),          // Back wall
    makeBox(0.015, 1.92, 1.12, cabMirrorMat, 5.60, 1.18, 12.0, false),       // Rear wall mirror inside moving cab
    makeBox(0.036, 0.03, 0.96, chromeMat, 5.64, 0.92, 12.0, false),          // Chrome handrail in front of mirror
    makeBox(1.26, 2.34, 0.06, cabWallMat, 6.18, 1.17, 11.36, false),         // South side wall
    makeBox(1.26, 2.34, 0.06, cabWallMat, 6.18, 1.17, 12.64, false),         // North side wall
    makeBox(0.085, 2.24, 0.58, cabWallMat, 6.80, 1.12, 11.71, false),        // Thick closed front door (Left)
    makeBox(0.085, 2.24, 0.58, cabWallMat, 6.80, 1.12, 12.29, false),        // Thick closed front door (Right)
    makeBox(0.02, 0.65, 0.22, elevDarkMetalMat, 6.68, 1.25, 11.42, false),   // Interior button panel housing
    makeBox(1.28, 0.08, 1.30, elevDarkMetalMat, 6.18, 2.36, 12.0, false),    // Roof cap
    makeBox(0.96, 0.04, 0.96, cabLightMat, 6.18, 2.30, 12.0, false),         // Interior ceiling light panel
    cabInteriorLight
  );
  shaftCabMesh.visible = false;
  elevShaftGroup.add(shaftCabMesh);
  elevShaftGroup.traverse((o) => { o.userData.nonPickable = true; });
  scene.add(elevShaftGroup);

  function updateElevCables(cabY) {
    const shaftTopY = 2.65;
    const roofY = Math.min(shaftTopY - 0.05, cabY + 2.38);
    const len = Math.max(0.08, shaftTopY - roofY);
    const midY = (shaftTopY + roofY) * 0.5;
    elevCableL.scale.set(1, len, 1);
    elevCableL.position.y = midY;
    elevCableR.scale.set(1, len, 1);
    elevCableR.position.y = midY;
  }
  updateElevCables(0);

  function setShaftCabY(y) {
    if (y === null || y === undefined) {
      shaftCabMesh.visible = false;
      updateElevCables(currentFloor === '1F' ? FLOOR_1F_Y : 0);
    } else {
      shaftCabMesh.visible = true;
      shaftCabMesh.position.y = y;
      updateElevCables(y);
    }
  }

  // Black granite elevator portal frame (x = 6.91, thickness 0.13 -> 6.845..6.975, wraps lobby wall cleanly with ZERO z-fighting!)
  otherRoomsGroup.add(
    makeBox(0.13, 2.34, 0.14, elevGraniteMat, 6.91, 1.17, 11.38, false),
    makeBox(0.13, 2.34, 0.14, elevGraniteMat, 6.91, 1.17, 12.62, false),
    makeBox(0.13, 0.22, 1.40, elevGraniteMat, 6.91, 2.34, 12.0, false)
  );
  // Red fire extinguisher on the RIGHT side of elevator door, ON THE FLOOR, 2x larger, with curved nozzle/hose (柺子/噴管) + wall sign!
  const fireExt = new THREE.Group();
  fireExt.position.set(7.10, 0, 11.08); // RIGHT side of elevator when facing door (-Z side), resting on floor y=0!
  const extRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.22 });
  const extBrassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.3, metalness: 0.75 });
  const extBody = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.58, 18), extRedMat);
  extBody.position.y = 0.29;
  const extDome = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), extRedMat);
  extDome.position.y = 0.58;
  const extLabel = makeBox(0.01, 0.22, 0.12, new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 }), 0.114, 0.32, 0, false);
  const extValve = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.09, 12), extBrassMat);
  extValve.position.y = 0.72;
  const extHandleTop = makeBox(0.14, 0.024, 0.032, matteBlackMat, -0.04, 0.77, 0, false);
  extHandleTop.rotation.z = 0.18;
  const extHandleBot = makeBox(0.13, 0.022, 0.028, matteBlackMat, -0.04, 0.72, 0, false);
  // Curved hose & flared nozzle (柺子/噴管)
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, 0.72, 0.02),
    new THREE.Vector3(0.12, 0.70, 0.07),
    new THREE.Vector3(0.15, 0.45, 0.09),
    new THREE.Vector3(0.14, 0.18, 0.07),
    new THREE.Vector3(0.16, 0.24, 0.02)
  ]);
  const extHose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 18, 0.014, 8, false), matteBlackMat);
  const extNozzle = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.10, 12), matteBlackMat);
  extNozzle.position.set(0.16, 0.27, 0.01);
  extNozzle.rotation.x = -0.25;
  fireExt.add(extBody, extDome, extLabel, extValve, extHandleTop, extHandleBot, extHose, extNozzle);
  otherRoomsGroup.add(fireExt);
  // Small red fire extinguisher sign mounted on wall above extinguisher (IMG_5197.MOV!)
  otherRoomsGroup.add(makeBox(0.016, 0.22, 0.11, extRedMat, 6.975, 1.18, 11.08, false));
  register(fireExt, 'elev_fire_ext', '十樓梯廳滅火器', '放在電梯右側地上的大型乾粉滅火器，含噴管與操作握把！');

  // 10F Elevator cabin walls (strictly non-overlapping coordinates — ZERO z-fighting/flickering!)
  // Back wall: x = 5.56 (5.54..5.58); Side walls: x = 5.58..6.76 (center 6.17, len 1.18) at z = 11.36 & 12.64
  otherRoomsGroup.add(
    makeBox(0.04, 2.34, 1.32, elevSteelWallMat, 5.56, 1.17, 12.0, false),
    makeBox(1.18, 2.34, 0.04, elevSteelWallMat, 6.17, 1.17, 11.36, false),
    makeBox(1.18, 2.34, 0.04, elevSteelWallMat, 6.17, 1.17, 12.64, false),
    makeBox(1.24, 0.04, 1.32, elevDarkMetalMat, 6.18, 2.36, 12.0, false) // Solid roof cap
  );
  // Elevator cabin: MIRROR ONLY on back wall facing the door (no mirrors on left/right side walls!)
  const elevMirrorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.04, metalness: 0.95 });
  const elevLedDisplays = [];
  const makeDynamicElevLed = (initialLabel) => {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const ctx = c.getContext('2d');
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const draw = (label) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, 128, 64);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 124, 60);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 34px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 64, 34);
      t.needsUpdate = true;
    };
    draw(initialLabel);
    const entry = { tex: t, draw };
    elevLedDisplays.push(entry);
    return new THREE.MeshBasicMaterial({ map: t });
  };
  function setElevDisplayFloor(label) {
    elevLedDisplays.forEach((d) => d.draw(label));
  }

  const makeElevBtnMat = (label, bg = '#cbd5e1', fg = '#0f172a') => {
    const c = document.createElement('canvas');
    c.width = 96; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 96, 96);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 88, 88);
    ctx.fillStyle = fg;
    ctx.font = label.length > 2 ? 'bold 30px sans-serif' : 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 48, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, emissive: 0x334155, emissiveIntensity: 0.25, roughness: 0.28, metalness: 0.35 });
  };

  // Elevator cabin: REAL reflective mirror (Three.js Reflector) ONLY on back wall facing the door!
  // Enables Layer 1 on its virtual camera so the FPV character avatar is reflected in real time without blocking the FPV camera!
  const createElevMirror = () => {
    const mirror = new Reflector(new THREE.PlaneGeometry(1.12, 1.92), {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0xd8e2ec
    });
    mirror.position.set(5.60, 1.18, 12.0);
    mirror.rotation.y = Math.PI / 2;
    mirror.camera?.layers?.enable(1);
    return mirror;
  };
  const elevMirror10F = createElevMirror();
  otherRoomsGroup.add(
    elevMirror10F,
    makeBox(0.012, 1.96, 1.16, chromeMat, 5.588, 1.18, 12.0, false),
    makeBox(0.036, 0.03, 0.96, chromeMat, 5.64, 0.92, 12.0, false),
    makeBox(1.10, 0.03, 1.10, new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.55 }), 6.17, 2.315, 12.0, false)
  );

  // 10F Elevator Sliding Double Doors — thick 8.5cm solid stainless-steel doors (zero paper-thin clipping!)
  const elev5DoorL = makeBox(0.085, 2.2, 0.56, elevSteelWallMat, 6.80, 1.1, 11.72, false);
  const elev5DoorR = makeBox(0.085, 2.2, 0.56, elevSteelWallMat, 6.80, 1.1, 12.28, false);
  otherRoomsGroup.add(elev5DoorL, elev5DoorR);

  // 10F Outside Call Panel (LEFT side of elevator door, cleanly in front of lobby wall x = 6.96)
  otherRoomsGroup.add(
    makeBox(0.016, 0.52, 0.14, elevMetalMat, 6.985, 1.28, 12.78, false),
    makeBox(0.014, 0.12, 0.11, makeDynamicElevLed('10F'), 7.002, 1.44, 12.78, false)
  );
  const elev10CallUp = makeBox(0.014, 0.095, 0.09, makeElevBtnMat('▲', '#e2e8f0', '#0f172a'), 7.002, 1.25, 12.78, false);
  const elev10CallDown = makeBox(0.014, 0.095, 0.09, makeElevBtnMat('▼', '#e2e8f0', '#0f172a'), 7.002, 1.12, 12.78, false);
  otherRoomsGroup.add(elev10CallUp, elev10CallDown);

  // Helper to build full 2-column 15-floor interior elevator button panel (15F..1F + B1..B3 + ▲ Open LEFT / ▼ Close RIGHT!)
  // Supports bright orange active-floor glow during rides & instant glow flash on Open/Close press!
  const elevBtnMatsByLabel = new Map(); // label -> [{ mat, baseBg, baseFg }]
  const drawElevBtnCanvas = (ctx, label, bg, fg, activeOrange = false) => {
    ctx.fillStyle = activeOrange ? '#f97316' : bg;
    ctx.fillRect(0, 0, 96, 96);
    ctx.strokeStyle = activeOrange ? '#ffedd5' : '#475569';
    ctx.lineWidth = activeOrange ? 7 : 5;
    ctx.strokeRect(4, 4, 88, 88);
    ctx.fillStyle = activeOrange ? '#ffffff' : fg;
    ctx.font = label.length > 2 ? 'bold 28px sans-serif' : 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 48, 50);
  };
  const makeInteractiveElevBtnMat = (label, bg, fg) => {
    const c = document.createElement('canvas');
    c.width = 96; c.height = 96;
    const ctx = c.getContext('2d');
    drawElevBtnCanvas(ctx, label, bg, fg, false);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: t, emissive: 0x334155, emissiveIntensity: 0.25, roughness: 0.28, metalness: 0.35 });
    const entry = { mat, ctx, tex: t, label, bg, fg };
    if (!elevBtnMatsByLabel.has(label)) elevBtnMatsByLabel.set(label, []);
    elevBtnMatsByLabel.get(label).push(entry);
    return mat;
  };
  function setElevButtonActive(label, active) {
    const list = elevBtnMatsByLabel.get(label);
    if (!list) return;
    list.forEach((e) => {
      drawElevBtnCanvas(e.ctx, e.label, e.bg, e.fg, Boolean(active));
      e.tex.needsUpdate = true;
      e.mat.emissive.setHex(active ? 0xf97316 : 0x334155);
      e.mat.emissiveIntensity = active ? 1.35 : 0.25;
    });
  }
  function flashElevButton(label) {
    setElevButtonActive(label, true);
    setTimeout(() => setElevButtonActive(label, false), 460);
  }

  const buildInteriorElevPanel = (parent, floorTag, onPress10F, onPress1F, onOpen, onClose) => {
    const pGrp = new THREE.Group();
    // Stainless backing plate cleanly in front of south cabin wall (z = 12.605)
    pGrp.add(
      makeBox(0.30, 1.06, 0.016, elevMetalMat, 6.46, 1.24, 12.605, false),
      makeBox(0.24, 0.092, 0.016, makeDynamicElevLed(floorTag), 6.46, 1.70, 12.585, false)
    );
    // Two vertical columns for 15F..1F + B1..B3; Open (▲) on LEFT, Close (▼) on RIGHT!
    const leftCol = ['15F', '13F', '11F', '9F', '7F', '5F', '3F', '1F', 'B2', '▲'];
    const rightCol = ['14F', '12F', '10F', '8F', '6F', '4F', '2F', 'B1', 'B3', '▼'];
    const colSpecs = [
      ...leftCol.map((lbl, i) => ({ lbl, x: 6.39, y: 1.59 - i * 0.088 })),
      ...rightCol.map((lbl, i) => ({ lbl, x: 6.53, y: 1.59 - i * 0.088 }))
    ];
    colSpecs.forEach(({ lbl, x, y }) => {
      let bg = '#e2e8f0', fg = '#0f172a';
      if (lbl === floorTag) { bg = '#1e293b'; fg = '#fde047'; }
      else if (lbl === '10F') { bg = '#15803d'; fg = '#ffffff'; }
      else if (lbl === '1F') { bg = '#0369a1'; fg = '#ffffff'; }
      else if (lbl === '▲') { bg = '#14532d'; fg = '#86efac'; }
      else if (lbl === '▼') { bg = '#7f1d1d'; fg = '#fca5a5'; }
      const btn = makeBox(0.088, 0.068, 0.016, makeInteractiveElevBtnMat(lbl, bg, fg), x, y, 12.585, false);
      pGrp.add(btn);
      const id = `elev_${floorTag.toLowerCase()}_btn_${lbl.replace(/[^a-zA-Z0-9]/g, '') || (lbl === '▲' ? 'open' : 'close')}`;
      if (lbl === '10F') {
        register(btn, id, '電梯按鈕：10F', floorTag === '10F' ? '目前已位於 10F 住家樓層。' : '已按 10F 按鈕，電梯關門往上前往 10F！', onPress10F);
      } else if (lbl === '1F') {
        register(btn, id, '電梯按鈕：1F', floorTag === '1F' ? '目前已位於 1F 一樓大廳。' : '已按 1F 按鈕，電梯關門往下前往 1F！', onPress1F);
      } else if (lbl === '▲') {
        register(btn, id, '電梯按鈕：開門（▲ 左）', '電梯門已開啟（5 秒後自動關閉）。', () => { flashElevButton('▲'); onOpen(); });
      } else if (lbl === '▼') {
        register(btn, id, '電梯按鈕：關門（▼ 右）', `電梯門已關閉（目前 ${floorTag}）。`, () => { flashElevButton('▼'); onClose(); });
      } else {
        register(btn, id, `電梯按鈕：${lbl}`, `${lbl} 需住戶感應卡通行，目前可搭乘至 10F 或 1F。`, () => { flashElevButton(lbl); });
      }
    });
    parent.add(pGrp);
  };

  // ── DOWNSTAIRS 1F BUILDING LOBBY & UNIFIED COMMUNITY COURTYARD (Positioned at y = -11.5, ALWAYS visible in God View!) ──
  const lobbyGroup = new THREE.Group();
  lobbyGroup.position.y = FLOOR_1F_Y;
  lobbyGroup.visible = true;
  const lobbyWallMat = elevLobbyWallMat;
  const facadeStoneMat = new THREE.MeshStandardMaterial({ color: 0xc8bfb2, roughness: 0.78 });
  // Clean solid tabletop material for 1F reception desk (NO floor tile pattern!)
  const lobbyTableTopMat = new THREE.MeshStandardMaterial({ color: 0xf1ece4, roughness: 0.28, metalness: 0.06 });
  // Main 1F lobby floor starts FLUSH at x = 6.92 (aligns with elevator portal x = 6.91) to x = 12.92, z = 9.95..17.10
  const lobbyFloor = makeBox(6.0, 0.14, 7.15, elevMarbleFloorMat, 9.92, -0.07, 13.525, false);
  lobbyFloor.name = 'walkable_floor';
  walkableFloors.push(lobbyFloor);
  lobbyGroup.add(lobbyFloor);

  // Unified 1F Community Courtyard (directly outside 1F Lobby east glass entrance at x = 12.90!)
  const courtyard1F = buildCommunityCourtyard(0, true);
  lobbyGroup.add(courtyard1F);
  // Add 1F courtyard plaza to walkableFloors for smooth raycast floor height
  if (courtyard1F.children[0]) walkableFloors.push(courtyard1F.children[0]);

  // 1F Elevator Cabin — thick 8.5cm solid stainless-steel doors (zero paper-thin clipping!)
  const elev1DoorL = makeBox(0.085, 2.2, 0.56, elevSteelWallMat, 6.80, 1.1, 11.72, false);
  const elev1DoorR = makeBox(0.085, 2.2, 0.56, elevSteelWallMat, 6.80, 1.1, 12.28, false);
  const elev1CabFloor = makeBox(1.20, 0.008, 1.24, elevMarbleFloorMat, 6.18, 0.004, 12.0, false);
  elev1CabFloor.name = 'walkable_floor';
  walkableFloors.push(elev1CabFloor);
  lobbyGroup.add(
    elev1CabFloor,
    makeBox(0.04, 2.34, 1.32, elevSteelWallMat, 5.56, 1.17, 12.0, false),
    makeBox(1.18, 2.34, 0.04, elevSteelWallMat, 6.17, 1.17, 11.36, false),
    makeBox(1.18, 2.34, 0.04, elevSteelWallMat, 6.17, 1.17, 12.64, false),
    makeBox(1.24, 0.04, 1.32, elevDarkMetalMat, 6.18, 2.36, 12.0, false),
    createElevMirror(),
    makeBox(0.012, 1.96, 1.16, chromeMat, 5.588, 1.18, 12.0, false),
    makeBox(0.036, 0.03, 0.96, chromeMat, 5.64, 0.92, 12.0, false),
    makeBox(0.13, 2.34, 0.14, elevGraniteMat, 6.91, 1.17, 11.38, false),
    makeBox(0.13, 2.34, 0.14, elevGraniteMat, 6.91, 1.17, 12.62, false),
    makeBox(0.13, 0.22, 1.40, elevGraniteMat, 6.91, 2.34, 12.0, false),
    makeBox(1.10, 0.03, 1.10, new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.55 }), 6.17, 2.315, 12.0, false),
    elev1DoorL,
    elev1DoorR
  );
  // 1F Lobby walls:
  // - West wall FLUSH with elevator door at x = 6.91 (north seg z: 9.95..11.32, south seg z: 12.68..17.10, header above door!)
  // - North wall (z = 9.95, x: 6.91..12.90) & South wall (z = 17.10, x: 6.91..12.90)
  // - East wall (x = 12.90) has a WIDE OPEN COURTYARD ENTRANCE (z: 10.6..13.2) straight to the Central Fountain!
  // - Lobby ceiling slab (y = 3.20)
  lobbyGroup.add(
    // West wall flush with elevator portal (x = 6.91, thickness 0.10 -> 6.86..6.96)
    makeBox(0.10, 3.2, 1.37, lobbyWallMat, 6.91, 1.6, 10.635, false),
    makeBox(0.10, 3.2, 4.42, lobbyWallMat, 6.91, 1.6, 14.89, false),
    makeBox(0.10, 0.78, 1.36, lobbyWallMat, 6.91, 2.81, 12.0, false),
    // North & South walls
    makeBox(6.0, 3.2, 0.16, lobbyWallMat, 9.91, 1.6, 9.95, false),
    makeBox(6.0, 3.2, 0.16, lobbyWallMat, 9.91, 1.6, 17.10, false),
    // East wall flanking the wide courtyard doorway (z: 10.6..13.2 open!)
    makeBox(0.16, 3.2, 0.65, facadeStoneMat, 12.90, 1.6, 10.275, false),
    makeBox(0.16, 3.2, 3.90, facadeStoneMat, 12.90, 1.6, 15.15, false),
    makeBox(0.16, 0.68, 2.60, facadeStoneMat, 12.90, 2.86, 11.90, false),
    // Glass entrance arch frame & courtyard overhang canopy above doorway
    makeBox(0.10, 2.52, 0.10, elevDarkMetalMat, 12.90, 1.26, 10.62, false),
    makeBox(0.10, 2.52, 0.10, elevDarkMetalMat, 12.90, 1.26, 13.18, false),
    makeBox(1.45, 0.12, 3.10, elevDarkMetalMat, 13.62, 2.58, 11.90, false),
    // Lobby ceiling & warm ceiling recessed light
    makeBox(6.0, 0.12, 7.15, planWallMat, 9.92, 3.22, 13.525, false),
    makeBox(1.8, 0.04, 1.8, new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.65 }), 9.9, 3.14, 12.0, false),
    // 1F Reception Table — facing EAST (-Z per COMPASS) directly toward the elevator-to-courtyard walkway (z = 12.0)!
    makeBox(2.4, 1.05, 0.75, darkWoodFurnMat, 9.9, 0.525, 15.35, false),
    makeBox(2.48, 0.06, 0.82, lobbyTableTopMat, 9.9, 1.08, 15.35, false),
    // Community mailboxes on east-side wall (z = 9.95)
    makeBox(2.2, 1.35, 0.16, new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.4, metalness: 0.65 }), 9.9, 1.35, 10.12, false),
    // Planters flanking courtyard doorway
    makeBox(0.55, 0.48, 0.55, potMat, 13.35, 0.24, 10.35, false),
    makeBox(0.55, 0.48, 0.55, potMat, 13.35, 0.24, 13.45, false)
  );
  // 2 Sittable 1F Lobby Lounge Armchairs along the waiting area (z = 10.68, facing +Z toward the lobby)
  const lobbyChairMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 });
  const lobbyCushionMat = new THREE.MeshStandardMaterial({ color: 0xe2d5c3, roughness: 0.78 });
  [[8.45, 10.72, '一樓大廳左側休閒椅'], [11.35, 10.72, '一樓大廳右側休閒椅']].forEach(([cx, cz, label], ci) => {
    const ch = new THREE.Group();
    ch.position.set(cx, 0, cz);
    ch.add(
      makeBox(0.72, 0.14, 0.68, lobbyCushionMat, 0, 0.42, 0.02, false),
      makeBox(0.72, 0.46, 0.14, lobbyChairMat, 0, 0.68, -0.26, false),
      makeBox(0.10, 0.26, 0.66, lobbyChairMat, -0.34, 0.54, 0, false),
      makeBox(0.10, 0.26, 0.66, lobbyChairMat, 0.34, 0.54, 0, false),
      makeBox(0.06, 0.36, 0.06, darkWoodFurnMat, -0.30, 0.18, -0.26, false),
      makeBox(0.06, 0.36, 0.06, darkWoodFurnMat, 0.30, 0.18, -0.26, false),
      makeBox(0.06, 0.36, 0.06, darkWoodFurnMat, -0.30, 0.18, 0.26, false),
      makeBox(0.06, 0.36, 0.06, darkWoodFurnMat, 0.30, 0.18, 0.26, false)
    );
    lobbyGroup.add(ch);
    const sid = `lobby_chair_${ci}`;
    seatMap.set(sid, {
      seatPos: new THREE.Vector3(cx, FLOOR_1F_Y, cz + 0.06),
      seatY: FLOOR_1F_Y + 0.50,
      facingY: 0,
      label
    });
    register(ch, sid, label, '點擊即可坐到一樓大廳休閒椅休息！');
  });
  [10.35, 13.45].forEach((pz) => {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), plantLeafMat);
    bush.position.set(13.35, 0.72, pz);
    lobbyGroup.add(bush);
  });

  // ── 1F Lobby Gender-Neutral Interactive Butler / Concierge (facing EAST -Z per COMPASS toward elevator-to-courtyard walkway!) ──
  const butlerGroup = new THREE.Group();
  butlerGroup.position.set(9.9, 0, 16.08);
  butlerGroup.rotation.y = Math.PI; // Faces -Z (EAST per COMPASS) straight across the counter toward the walkway!
  const butlerSuitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62 });
  const butlerShirtMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const butlerSkinMat = new THREE.MeshStandardMaterial({ color: 0xf5d0b5, roughness: 0.68 });
  const butlerHairMat = new THREE.MeshStandardMaterial({ color: 0x2c2520, roughness: 0.75 });
  const butlerGoldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.35, metalness: 0.7 });
  const butlerBody = new THREE.Group();
  // Legs & shoes
  butlerBody.add(
    makeBox(0.11, 0.72, 0.12, butlerSuitMat, -0.09, 0.36, 0, false),
    makeBox(0.11, 0.72, 0.12, butlerSuitMat, 0.09, 0.36, 0, false),
    makeBox(0.12, 0.08, 0.20, matteBlackMat, -0.09, 0.04, 0.03, false),
    makeBox(0.12, 0.08, 0.20, matteBlackMat, 0.09, 0.04, 0.03, false),
    // Tailored dark navy jacket, crisp white collar, gold badge & tie
    makeBox(0.36, 0.56, 0.22, butlerSuitMat, 0, 1.00, 0, false),
    makeBox(0.12, 0.18, 0.02, butlerShirtMat, 0, 1.18, 0.112, false),
    makeBox(0.045, 0.16, 0.025, new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 }), 0, 1.12, 0.118, false),
    makeBox(0.06, 0.028, 0.015, butlerGoldMat, 0.10, 1.14, 0.115, false)
  );
  const butlerArmL = new THREE.Group();
  butlerArmL.position.set(-0.22, 1.22, 0);
  butlerArmL.add(
    makeBox(0.095, 0.44, 0.095, butlerSuitMat, 0, -0.22, 0, false),
    new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), butlerSkinMat)
  );
  butlerArmL.children[1].position.set(0, -0.46, 0);
  const butlerArmR = new THREE.Group();
  butlerArmR.position.set(0.22, 1.22, 0);
  butlerArmR.add(
    makeBox(0.095, 0.44, 0.095, butlerSuitMat, 0, -0.22, 0, false),
    new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), butlerSkinMat)
  );
  butlerArmR.children[1].position.set(0, -0.46, 0);
  const butlerHead = new THREE.Group();
  butlerHead.position.set(0, 1.42, 0);
  const bFace = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 16), butlerSkinMat);
  const bHairTop = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), butlerHairMat);
  bHairTop.position.set(0, 0.015, -0.01);
  const bHairBack = makeBox(0.26, 0.16, 0.12, butlerHairMat, 0, -0.02, -0.09, false);
  const bEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), matteBlackMat);
  bEyeL.position.set(-0.046, 0.01, 0.125);
  const bEyeR = bEyeL.clone();
  bEyeR.position.x = 0.046;
  const bSmile = makeBox(0.048, 0.012, 0.01, new THREE.MeshStandardMaterial({ color: 0xb45309 }), 0, -0.045, 0.128, false);
  butlerHead.add(bFace, bHairTop, bHairBack, bEyeL, bEyeR, bSmile);
  butlerBody.add(butlerArmL, butlerArmR, butlerHead);
  butlerGroup.add(butlerBody);
  lobbyGroup.add(butlerGroup);
  let butlerWaveTimer = 0;
  let butlerLineIdx = 0;
  const BUTLER_LINES = [
    '您好，歡迎來到一樓大廳！今天外面天氣微涼，出門記得保暖喔。',
    '十樓的包裹都已代收完畢，隨時可以搭電梯帶回房間。',
    '阿鵝今天精神好嗎？有需要什麼協助都可以隨時跟我說！',
    '大廳與中庭都剛整理過，祝您今天有個愉快的一天。'
  ];
  const BUTLER_VOICES = [
    new Audio('./assets/butler_hmm.mp3'),
    new Audio('./assets/butler_mhm.mp3'),
    new Audio('./assets/butler_uhhuh.mp3')
  ];
  BUTLER_VOICES.forEach((a) => { a.preload = 'auto'; a.volume = 0.85; });
  let butlerVoiceIdx = 0;
  const playButlerHumanVoice = () => {
    try {
      const clip = BUTLER_VOICES[butlerVoiceIdx % BUTLER_VOICES.length];
      butlerVoiceIdx = (butlerVoiceIdx + 1) % BUTLER_VOICES.length;
      clip.currentTime = 0;
      clip.play().catch(() => {});
    } catch {}
  };
  register(butlerGroup, 'lobby_butler', '一樓大廳管家', BUTLER_LINES[0], () => {
    butlerWaveTimer = 2.0;
    playButlerHumanVoice();
    butlerLineIdx = (butlerLineIdx + 1) % BUTLER_LINES.length;
  });

  // 1F Outside Call Panel (LEFT side of elevator door, cleanly in front of flush lobby wall x = 6.96!)
  lobbyGroup.add(
    makeBox(0.016, 0.52, 0.14, elevMetalMat, 6.985, 1.28, 12.78, false),
    makeBox(0.014, 0.12, 0.11, makeDynamicElevLed('1F'), 7.002, 1.44, 12.78, false)
  );
  const elev1CallUp = makeBox(0.014, 0.095, 0.09, makeElevBtnMat('▲', '#e2e8f0', '#0f172a'), 7.002, 1.25, 12.78, false);
  const elev1CallDown = makeBox(0.014, 0.095, 0.09, makeElevBtnMat('▼', '#e2e8f0', '#0f172a'), 7.002, 1.12, 12.78, false);
  lobbyGroup.add(elev1CallUp, elev1CallDown);

  // ── 1F Lobby & Courtyard Christmas Trees + Festive Decorations ──
  const lobbyXmasBulbs = [];
  const buildLobbyXmasTree = (tx, tz, scale = 1.0, id, title) => {
    const tGrp = new THREE.Group();
    tGrp.position.set(tx, 0, tz);
    tGrp.scale.setScalar(scale);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.34, 10), new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }));
    trunk.position.y = 0.17;
    tGrp.add(trunk);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x164e2e, roughness: 0.85 });
    [
      { r: 0.52, h: 0.68, y: 0.62 },
      { r: 0.40, h: 0.58, y: 1.06 },
      { r: 0.29, h: 0.48, y: 1.44 },
      { r: 0.17, h: 0.36, y: 1.76 }
    ].forEach((tier) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 14), pineMat);
      cone.position.y = tier.y;
      tGrp.add(cone);
    });
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 2.0, roughness: 0.2 })
    );
    star.position.y = 2.04;
    tGrp.add(star);
    const bulbCols = [0xff2a6d, 0xfacc15, 0x38bdf8, 0x4ade80];
    for (let i = 0; i < 20; i++) {
      const hr = i / 19;
      const by = 0.40 + hr * 1.42;
      const br = 0.49 * (1 - hr * 0.72);
      const ang = i * 2.4;
      const bMat = new THREE.MeshStandardMaterial({
        color: bulbCols[i % bulbCols.length],
        emissive: bulbCols[i % bulbCols.length],
        emissiveIntensity: 1.9,
        roughness: 0.2
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), bMat);
      bulb.position.set(Math.cos(ang) * br, by, Math.sin(ang) * br);
      tGrp.add(bulb);
      lobbyXmasBulbs.push({ mat: bMat, phase: i * 0.6 });
    }
    // Wrapped gifts under tree
    [
      { x: -0.28, z: 0.22, s: [0.22, 0.18, 0.22], c: 0xdc2626 },
      { x: 0.26, z: 0.24, s: [0.18, 0.22, 0.18], c: 0x0d9488 },
      { x: 0.02, z: 0.34, s: [0.16, 0.14, 0.16], c: 0xeab308 }
    ].forEach((g) => {
      tGrp.add(makeBox(g.s[0], g.s[1], g.s[2], new THREE.MeshStandardMaterial({ color: g.c, roughness: 0.55 }), g.x, g.s[1] / 2, g.z, false));
    });
    lobbyGroup.add(tGrp);
    register(tGrp, id, title, '一樓社區的節慶聖誕樹與禮物盒，散發溫暖節日氣氛！');
    return tGrp;
  };
  buildLobbyXmasTree(7.72, 15.85, 0.95, 'lobby_xmas_tree', '一樓大廳聖誕樹');
  buildLobbyXmasTree(15.20, 8.20, 1.35, 'courtyard_xmas_tree', '社區中庭大型聖誕樹');

  // Festive evergreen garland + glowing bulbs over 1F Lobby East Glass Entrance (x = 12.82, z: 10.6..13.2)
  const lobbyGarlandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(12.82, 2.55, 10.65),
    new THREE.Vector3(12.82, 2.34, 11.28),
    new THREE.Vector3(12.82, 2.48, 11.90),
    new THREE.Vector3(12.82, 2.34, 12.52),
    new THREE.Vector3(12.82, 2.55, 13.15)
  ]);
  lobbyGroup.add(new THREE.Mesh(
    new THREE.TubeGeometry(lobbyGarlandCurve, 28, 0.042, 8, false),
    new THREE.MeshStandardMaterial({ color: 0x165b33, roughness: 0.85 })
  ));
  const lobbyArchBulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.7 });
  for (let i = 0; i < 16; i++) {
    const pt = lobbyGarlandCurve.getPoint(i / 15);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), lobbyArchBulbMat);
    b.position.copy(pt);
    b.position.y -= 0.05;
    lobbyGroup.add(b);
  }
  // Mini poinsettia / red-gold wreath on 1F reception counter front
  const lobbyDeskWreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.055, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0x165b33, roughness: 0.82 })
  );
  lobbyDeskWreath.position.set(9.90, 0.62, 14.92);
  lobbyGroup.add(lobbyDeskWreath);

  scene.add(lobbyGroup);

  // Elevator state & door animation controller (10F <-> 1F separate dimension, doors CLOSED by default, auto-close in 5s!)
  let currentFloor = '10F'; // '10F' | '1F'
  let elev5Open = false;
  let elev5Progress = 0;
  let elev5AutoCloseTimer = 0;
  let elev1Open = false;
  let elev1Progress = 0;
  let elev1AutoCloseTimer = 0;
  const openElev5 = () => { elev5Open = true; elev5AutoCloseTimer = 5.0; };
  const closeElev5 = () => { elev5Open = false; elev5AutoCloseTimer = 0; };
  const openElev1 = () => { elev1Open = true; elev1AutoCloseTimer = 5.0; };
  const closeElev1 = () => { elev1Open = false; elev1AutoCloseTimer = 0; };
  function openElevDoorsForCurrentFloor() {
    if (currentFloor === '1F') openElev1();
    else openElev5();
  }
  let onElevatorRideCallback = null;
  function setElevatorRideHandler(fn) {
    onElevatorRideCallback = fn;
  }
  function setBuildingFloor(fl) {
    currentFloor = fl;
    // Keep BOTH 10F (y=0) and 1F Lobby/Courtyard (y=-11.5) visible simultaneously so God View sees the entire building & elevator shaft!
    roomGroup.visible = true;
    lobbyGroup.visible = true;
    setElevDisplayFloor(fl);
    closeElev5();
    closeElev1();
  }
  const triggerRideTo = (targetFloor) => {
    if (typeof onElevatorRideCallback === 'function') {
      onElevatorRideCallback(targetFloor);
    } else {
      setBuildingFloor(targetFloor);
    }
  };

  // Build 2-column interior button panels for BOTH 10F and 1F cabins
  buildInteriorElevPanel(
    otherRoomsGroup,
    '10F',
    () => {},
    () => { closeElev5(); triggerRideTo('1F'); },
    () => { openElev5(); },
    () => { closeElev5(); }
  );
  buildInteriorElevPanel(
    lobbyGroup,
    '1F',
    () => { closeElev1(); triggerRideTo('10F'); },
    () => {},
    () => { openElev1(); },
    () => { closeElev1(); }
  );

  register(elev10CallUp, 'elev_10f_up', '10F 電梯呼叫鈕（▲ 上樓）', '已按 ▲ 呼叫鈕（目前位於 10F），電梯門已開啟（5 秒後自動關閉）！', () => { openElev5(); });
  register(elev10CallDown, 'elev_10f_down', '10F 電梯呼叫鈕（▼ 下樓）', '已按 ▼ 下樓呼叫鈕（目前位於 10F），電梯門已開啟（5 秒後自動關閉）！', () => { openElev5(); });
  register(elev5DoorL, 'elev_10f_door', '10F 電梯門（目前 10F）', '請按旁邊 ▲ / ▼ 呼叫鈕開門，進入後按 1F 下樓！', () => {});
  register(elev5DoorR, 'elev_10f_door', '10F 電梯門（目前 10F）', '請按旁邊 ▲ / ▼ 呼叫鈕開門，進入後按 1F 下樓！', () => {});

  register(elev1CallUp, 'elev_1f_up', '1F 電梯呼叫鈕（▲ 上樓）', '已按 ▲ 上樓呼叫鈕（目前位於 1F），電梯門已開啟（5 秒後自動關閉）！', () => { openElev1(); });
  register(elev1CallDown, 'elev_1f_down', '1F 電梯呼叫鈕（▼ 下樓）', '已按 ▼ 呼叫鈕（目前位於 1F），電梯門已開啟（5 秒後自動關閉）！', () => { openElev1(); });
  register(elev1DoorL, 'elev_1f_door', '1F 電梯門（目前 1F）', '請按旁邊 ▲ / ▼ 呼叫鈕開門，進入後按 10F 回家！', () => {});
  register(elev1DoorR, 'elev_1f_door', '1F 電梯門（目前 1F）', '請按旁邊 ▲ / ▼ 呼叫鈕開門，進入後按 10F 回家！', () => {});

  // Kitchen protrusion (x: -2.05..+1.65, z: 10.65..12.75)
  addPlanWall(1.65, 10.65, 1.65, 12.75);
  addPlanWall(-2.05, 12.75, 1.65, 12.75);
  addPlanWall(-2.05, 10.65, -2.05, 12.75);
  addExtTileClad(otherRoomsGroup, 1.73, 10.65, 1.73, 12.83, '+X', wallH);
  addExtTileClad(otherRoomsGroup, -2.13, 12.83, 1.73, 12.83, '+Z', wallH);
  addExtTileClad(otherRoomsGroup, -2.13, 10.65, -2.13, 12.83, '-X', wallH);

  // North exterior perimeter wall for Bedroom 2 (x = -1.85, z: 2.57..6.25) with SAME 2.48m window as our room (z: 3.17..5.65) + continuous tile cladding!
  addPlanWall(-1.85, 2.57, -1.85, 3.17);
  addPlanWall(-1.85, 5.65, -1.85, 6.25);
  const bed2WinUnder = makeBox(0.14, 0.82, 2.48, planWallMat, -1.85, 0.41, 4.41, false);
  bed2WinUnder.userData.nonPickable = true;
  otherRoomsGroup.add(bed2WinUnder);
  collisionWalls.push(bed2WinUnder);
  const bed2WinOver = makeBox(0.14, wallH - 2.27, 2.48, planWallMat, -1.85, 2.27 + (wallH - 2.27) / 2, 4.41, false);
  bed2WinOver.userData.nonPickable = true;
  otherRoomsGroup.add(bed2WinOver);
  // Continuous exterior tile cladding aligned flush with our room's leftOuterClad (x = -1.912, world-Z continuous UVs!)
  const bed2OuterShape = makeRectShape(2.57, 6.25, 0, wallH);
  const bed2WinHole = new THREE.Path();
  bed2WinHole.moveTo(3.17, 0.82);
  bed2WinHole.lineTo(3.17, 2.27);
  bed2WinHole.lineTo(5.65, 2.27);
  bed2WinHole.lineTo(5.65, 0.82);
  bed2WinHole.closePath();
  bed2OuterShape.holes.push(bed2WinHole);
  const bed2OuterClad = new THREE.Mesh(applyMetricTileUVs(new THREE.ShapeGeometry(bed2OuterShape), 0), extCladMat);
  bed2OuterClad.position.set(-1.926, 0, 0);
  bed2OuterClad.rotation.y = -Math.PI / 2;
  bed2OuterClad.userData.nonPickable = true;
  otherRoomsGroup.add(bed2OuterClad);
  // Also clad Bedroom 2 south exterior wall facing the Work Balcony!
  addExtTileClad(otherRoomsGroup, -1.92, 6.325, -0.55, 6.325, '+Z', wallH);
  addPlanWall(-2.05, 6.25, -1.85, 6.25);
  addPlanWall(-2.05, 6.25, -2.05, 10.65, 0.12, 1.15, planRailingMat);

  // Interior partition walls (Hallway flush at x = +2.78..+4.10)
  // Guest Bathroom (x: 1.85..4.10, z: -2.28..1.55) & Master Bathroom (x: 4.10..5.90, z: -2.28..1.55)
  addPlanWall(4.1, -2.28, 4.1, 1.55, 0.1, wallH, planInnerMat);
  // Master Bath east/south wall (x = 5.90) is now SOLID — Master Bath door moved to z = 1.55 transverse wall
  addPlanWall(5.9, -2.28, 5.9, 1.55, 0.1, wallH, planInnerMat);
  // Transverse wall at z = 1.55: Guest bath doorway at x: 2.84..3.85; Master bath doorway at x: 4.22..5.08
  addPlanWall(3.85, 1.55, 4.22, 1.55, 0.1, wallH, planInnerMat);
  addPlanWall(5.08, 1.55, 5.9, 1.55, 0.1, wallH, planInnerMat);
  // Interactive Guest Bathroom Door (right-hinged / 右開 into bathroom)
  addInteractiveDoor(otherRoomsGroup, {
    id: 'door_guest_bath',
    title: '客衛浴室門（右開）',
    hingeX: 3.82,
    hingeZ: 1.55,
    width: 0.96,
    dirX: -1,
    dirZ: 0,
    openAngle: -Math.PI * 0.45,
    mat: warmWoodFurnMat
  });
  // Interactive Master Bathroom Door (relocated to z = 1.55 transverse wall, x: 4.22..5.08, swings inward clear of vanity)
  addInteractiveDoor(otherRoomsGroup, {
    id: 'door_master_bath',
    title: '主衛浴室門',
    hingeX: 5.08,
    hingeZ: 1.55,
    width: 0.86,
    dirX: -1,
    dirZ: 0,
    openAngle: -Math.PI * 0.45,
    mat: warmWoodFurnMat
  });

  // Bedroom 2 (pulled deeper to x = +2.78 so east wall aligns flush with our entryway door!)
  addPlanWall(-1.85, 6.25, 2.78, 6.25, 0.1, wallH, planInnerMat);
  addPlanWall(2.78, 2.57, 2.78, 5.2, 0.1, wallH, planInnerMat); // Doorway gap at z: 5.2..6.15
  addInteractiveDoor(otherRoomsGroup, {
    id: 'door_bedroom2',
    title: '次臥房門',
    hingeX: 2.78,
    hingeZ: 6.14,
    width: 0.92,
    dirX: 0,
    dirZ: -1,
    openAngle: Math.PI * 0.45,
    mat: darkWoodFurnMat
  });

  // Walk-in Closet (x: 4.10..5.90, z: 2.45..5.15)
  addPlanWall(4.1, 2.45, 4.1, 5.15, 0.1, wallH, planInnerMat);
  addPlanWall(4.1, 5.15, 5.9, 5.15, 0.1, wallH, planInnerMat);
  addPlanWall(5.9, 2.45, 5.9, 5.15, 0.1, wallH, planInnerMat);

  // Master Bedroom (x: 5.90..9.65, z: -2.28..2.45) & Bedroom 3 / Piano Study (x: 5.90..9.65, z: 2.45..6.25)
  addPlanWall(5.9, 2.45, 9.65, 2.45, 0.1, wallH, planInnerMat);
  // Living room sofa back wall at z = 6.25 is now SOLID from x = 4.10 to x = 9.65!
  addPlanWall(4.1, 6.25, 9.65, 6.25, 0.1, wallH, planInnerMat);
  // Small door jambs on x = 4.10 framing the relocated Piano Study Door (z: 5.22..6.12)
  addPlanWall(4.1, 5.15, 4.1, 5.22, 0.1, wallH, planInnerMat);
  addPlanWall(4.1, 6.12, 4.1, 6.25, 0.1, wallH, planInnerMat);
  // Interactive Master Bedroom Door (relocated to hallway wall at x = 4.10, z: 1.55..2.45, facing hallway)
  addInteractiveDoor(otherRoomsGroup, {
    id: 'door_master_bed',
    title: '主臥室房門',
    hingeX: 4.1,
    hingeZ: 2.43,
    width: 0.86,
    dirX: 0,
    dirZ: -1,
    openAngle: -Math.PI * 0.45,
    mat: darkWoodFurnMat
  });
  // Interactive Bedroom 3 / Piano Study Door (relocated to hallway exit wall at x = 4.10, z: 5.22..6.12)
  addInteractiveDoor(otherRoomsGroup, {
    id: 'door_piano_room',
    title: '鋼琴書房門',
    hingeX: 4.1,
    hingeZ: 6.12,
    width: 0.9,
    dirX: 0,
    dirZ: -1,
    openAngle: -Math.PI * 0.45,
    mat: darkWoodFurnMat
  });

  // Work Balcony / Dining divider (x = -0.55) + interactive glass sliding door
  addPlanWall(-0.55, 6.25, -0.55, 8.8, 0.1, wallH, planInnerMat);
  addInteractiveSlidingDoor(otherRoomsGroup, {
    id: 'door_work_balcony',
    title: '工作陽台玻璃拉門',
    x: -0.55,
    z: 9.7,
    spanZ: 1.75,
    slideDeltaZ: -0.82,
    height: 2.2
  });
  // Kitchen north divider
  addPlanWall(-0.55, 10.65, 0.6, 10.65, 0.1, wallH, planInnerMat);

  // ── FURNITURE FOR OTHER ROOMS (Per IMG_5176.MOV & Floor Plan) ──────────
  // 1) Living Room: Dark wood TV display cabinet (south wall), Interactive Watchable TV, L-shaped cream sofa
  addFurn(2.8, 0.48, 0.48, darkWoodFurnMat, 5.8, 0.24, 10.3);
  addFurn(0.55, 2.15, 0.42, darkWoodFurnMat, 4.15, 1.075, 10.3); // Tall display side tower
  addFurn(0.55, 2.15, 0.42, darkWoodFurnMat, 7.45, 1.075, 10.3); // Tall display side tower
  // Interactive Watchable Flat-Screen TV (Click to switch channels / turn off!)
  const tvGroup = new THREE.Group();
  tvGroup.position.set(5.8, 1.02, 10.35);
  tvGroup.add(makeBox(1.48, 0.85, 0.05, matteBlackMat, 0, 0, 0, false));
  const tvCanvas = document.createElement('canvas');
  tvCanvas.width = 640;
  tvCanvas.height = 360;
  const tvCtx = tvCanvas.getContext('2d');
  const tvTex = new THREE.CanvasTexture(tvCanvas);
  tvTex.colorSpace = THREE.SRGBColorSpace;
  tvTex.minFilter = THREE.LinearFilter;
  tvTex.magFilter = THREE.LinearFilter;
  const tvScreenMat = new THREE.MeshStandardMaterial({
    map: tvTex,
    emissive: 0xffffff,
    emissiveMap: tvTex,
    emissiveIntensity: 0.95,
    roughness: 0.16
  });
  const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 0.76), tvScreenMat);
  tvScreen.position.set(0, 0, -0.028);
  tvScreen.rotation.y = Math.PI; // Faces -Z toward sofa!
  const tvLight = new THREE.PointLight(0x93c5fd, 0.55, 3.8);
  tvLight.position.set(0, 0, -0.35);
  tvGroup.add(tvScreen, tvLight);
  otherRoomsGroup.add(tvGroup);
  let tvChannel = 1; // 0: Off, 1: Fireplace, 2: News, 3: Duck Vlog, 4: Lo-Fi Night Radio, 5: Deep Sea Aquarium
  const TV_CHANNELS = ['關閉', '聖誕壁爐 4K', '晚間新聞台', '阿鵝日常頻道', 'Lo-Fi 深夜電台', '深海水族館 4K'];
  const drawTvFrame = (t) => {
    const w = 640, h = 360;
    tvCtx.save();
    if (tvChannel === 0) {
      tvCtx.fillStyle = '#090b10';
      tvCtx.fillRect(0, 0, w, h);
      tvScreenMat.emissiveIntensity = 0.02;
      tvLight.intensity = 0;
    } else if (tvChannel === 1) {
      // CH 1: Detailed 4K Cozy Fireplace with brick hearth, logs, embers & multi-layer flames
      const grad = tvCtx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#1a0c06');
      grad.addColorStop(0.55, '#3b1408');
      grad.addColorStop(1, '#5c1d0c');
      tvCtx.fillStyle = grad;
      tvCtx.fillRect(0, 0, w, h);
      // Brick wall backdrop
      tvCtx.strokeStyle = 'rgba(0,0,0,0.35)';
      tvCtx.lineWidth = 2;
      for (let row = 0; row < 10; row++) {
        const y = row * 36;
        tvCtx.beginPath(); tvCtx.moveTo(0, y); tvCtx.lineTo(w, y); tvCtx.stroke();
        const off = (row % 2) * 38;
        for (let col = -1; col < 10; col++) {
          tvCtx.beginPath(); tvCtx.moveTo(col * 76 + off, y); tvCtx.lineTo(col * 76 + off, y + 36); tvCtx.stroke();
        }
      }
      // Glowing hearth radial glow
      const glow = tvCtx.createRadialGradient(w / 2, 260, 20, w / 2, 240, 260);
      glow.addColorStop(0, 'rgba(253,186,116,0.55)');
      glow.addColorStop(0.6, 'rgba(234,88,12,0.18)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      tvCtx.fillStyle = glow;
      tvCtx.fillRect(0, 0, w, h);
      // Charred firewood logs
      tvCtx.fillStyle = '#29150b';
      tvCtx.fillRect(150, 278, 340, 28);
      tvCtx.fillStyle = '#3f1d0e';
      tvCtx.fillRect(195, 256, 250, 24);
      // Layered flames
      for (let i = 0; i < 11; i++) {
        const fx = 175 + i * 29 + Math.sin(t * 5.2 + i * 1.1) * 9;
        const fh = 76 + Math.sin(t * 7.4 + i * 1.4) * 28;
        tvCtx.fillStyle = i % 2 === 0 ? 'rgba(249,115,22,0.92)' : 'rgba(250,204,21,0.9)';
        tvCtx.beginPath();
        tvCtx.ellipse(fx, 272 - fh / 2, 24, fh / 2, 0, 0, Math.PI * 2);
        tvCtx.fill();
        tvCtx.fillStyle = 'rgba(254,249,195,0.85)';
        tvCtx.beginPath();
        tvCtx.ellipse(fx, 276 - fh * 0.28, 10, fh * 0.25, 0, 0, Math.PI * 2);
        tvCtx.fill();
      }
      // Floating sparks
      tvCtx.fillStyle = '#fef08a';
      for (let i = 0; i < 14; i++) {
        const sx = 170 + ((i * 47 + Math.sin(t * 3 + i) * 35) % 300);
        const sy = 250 - ((t * 58 + i * 23) % 210);
        tvCtx.beginPath(); tvCtx.arc(sx, sy, 2.2, 0, Math.PI * 2); tvCtx.fill();
      }
      tvCtx.fillStyle = 'rgba(0,0,0,0.45)';
      tvCtx.fillRect(22, 18, 255, 34);
      tvCtx.fillStyle = '#fef3c7';
      tvCtx.font = 'bold 20px sans-serif';
      tvCtx.fillText('COZY FIREPLACE · 4K HDR', 34, 42);
      tvScreenMat.emissiveIntensity = 1.05;
      tvLight.color.setHex(0xfb923c);
      tvLight.intensity = 0.65;
    } else if (tvChannel === 2) {
      // CH 2: Sharp HD Live News Broadcast
      const grad = tvCtx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#0b1e3b');
      grad.addColorStop(1, '#1e3a8a');
      tvCtx.fillStyle = grad;
      tvCtx.fillRect(0, 0, w, h);
      // Top bar + LIVE badge
      tvCtx.fillStyle = '#dc2626';
      tvCtx.fillRect(24, 22, 74, 30);
      tvCtx.fillStyle = '#ffffff';
      tvCtx.font = 'bold 18px sans-serif';
      tvCtx.fillText('LIVE', 40, 44);
      tvCtx.font = 'bold 22px sans-serif';
      tvCtx.fillText('中壢即時晚間新聞 · CH 2 HD', 112, 45);
      // Anchor studio window
      tvCtx.fillStyle = '#0f172a';
      tvCtx.fillRect(28, 70, 355, 196);
      const sky = tvCtx.createLinearGradient(28, 70, 28, 266);
      sky.addColorStop(0, '#0284c7'); sky.addColorStop(1, '#38bdf8');
      tvCtx.fillStyle = sky;
      tvCtx.fillRect(34, 76, 343, 184);
      // Anchor silhouette & desk
      tvCtx.fillStyle = '#1e293b';
      tvCtx.beginPath(); tvCtx.arc(205, 142, 26, 0, Math.PI * 2); tvCtx.fill();
      tvCtx.fillRect(160, 172, 90, 62);
      tvCtx.fillStyle = '#e2e8f0';
      tvCtx.fillRect(105, 226, 200, 34);
      // Weather sidebar card
      tvCtx.fillStyle = 'rgba(15,23,42,0.72)';
      tvCtx.fillRect(402, 70, 210, 196);
      tvCtx.fillStyle = '#38bdf8';
      tvCtx.font = 'bold 18px sans-serif';
      tvCtx.fillText('桃園中壢區 天氣', 420, 102);
      tvCtx.fillStyle = '#fde047';
      tvCtx.font = 'bold 42px sans-serif';
      tvCtx.fillText('18°C', 420, 158);
      tvCtx.fillStyle = '#e2e8f0';
      tvCtx.font = '16px sans-serif';
      tvCtx.fillText('多雲涼爽 · 降雨機率 20%', 420, 196);
      tvCtx.fillText('濕度 68% · 東北風 3 級', 420, 226);
      // Lower third ticker
      tvCtx.fillStyle = '#b91c1c';
      tvCtx.fillRect(0, 290, w, 70);
      tvCtx.fillStyle = '#fef08a';
      tvCtx.font = 'bold 22px sans-serif';
      const scrollX = w - ((t * 95) % 1040);
      tvCtx.fillText('今日中壢多雲涼爽，聖誕跨年活動陸續點燈中！桃園機捷與社區周邊交通順暢。', scrollX, 333);
      tvScreenMat.emissiveIntensity = 0.95;
      tvLight.color.setHex(0x60a5fa);
      tvLight.intensity = 0.55;
    } else if (tvChannel === 3) {
      // CH 3: Crisp 阿鵝日常 Vlog HD
      const sky = tvCtx.createLinearGradient(0, 0, 0, 225);
      sky.addColorStop(0, '#38bdf8'); sky.addColorStop(1, '#bae6fd');
      tvCtx.fillStyle = sky;
      tvCtx.fillRect(0, 0, w, 225);
      // Clouds
      tvCtx.fillStyle = 'rgba(255,255,255,0.88)';
      [110, 320, 520].forEach((cx, i) => {
        const x = (cx + t * 14) % (w + 80) - 40;
        tvCtx.beginPath();
        tvCtx.arc(x, 65 + i * 16, 24, 0, Math.PI * 2);
        tvCtx.arc(x + 24, 62 + i * 16, 28, 0, Math.PI * 2);
        tvCtx.arc(x + 48, 68 + i * 16, 20, 0, Math.PI * 2);
        tvCtx.fill();
      });
      // Lush meadow
      tvCtx.fillStyle = '#22c55e';
      tvCtx.fillRect(0, 215, w, 145);
      tvCtx.fillStyle = '#16a34a';
      tvCtx.fillRect(0, 255, w, 105);
      // Cute Call Duck waddling
      const dx = 320 + Math.sin(t * 2.1) * 125;
      const bob = Math.abs(Math.sin(t * 8)) * 7;
      tvCtx.fillStyle = 'rgba(0,0,0,0.22)';
      tvCtx.beginPath(); tvCtx.ellipse(dx, 266, 52, 12, 0, 0, Math.PI * 2); tvCtx.fill();
      tvCtx.fillStyle = '#ffffff';
      tvCtx.beginPath(); tvCtx.ellipse(dx, 224 - bob, 56, 38, 0, 0, Math.PI * 2); tvCtx.fill();
      tvCtx.beginPath(); tvCtx.arc(dx + 42, 178 - bob, 30, 0, Math.PI * 2); tvCtx.fill();
      tvCtx.fillStyle = '#0f172a';
      tvCtx.beginPath(); tvCtx.arc(dx + 52, 172 - bob, 4.5, 0, Math.PI * 2); tvCtx.fill();
      tvCtx.fillStyle = '#f97316';
      tvCtx.beginPath(); tvCtx.ellipse(dx + 74, 182 - bob, 16, 8, 0, 0, Math.PI * 2); tvCtx.fill();
      // Vlog HUD
      tvCtx.fillStyle = 'rgba(15,23,42,0.55)';
      tvCtx.fillRect(22, 18, 250, 36);
      tvCtx.fillStyle = '#fef9c3';
      tvCtx.font = 'bold 20px sans-serif';
      tvCtx.fillText('阿鵝日常 Vlog · CH 3 HD', 34, 43);
      tvScreenMat.emissiveIntensity = 0.95;
      tvLight.color.setHex(0x86efac);
      tvLight.intensity = 0.5;
    } else if (tvChannel === 4) {
      // CH 4: Lo-Fi Night City Radio HD + lit windows & smooth equalizer
      const grad = tvCtx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.55, '#312e81');
      grad.addColorStop(1, '#581c87');
      tvCtx.fillStyle = grad;
      tvCtx.fillRect(0, 0, w, h);
      // Stars & crescent moon
      tvCtx.fillStyle = '#e0e7ff';
      for (let i = 0; i < 28; i++) {
        tvCtx.fillRect((i * 89) % w, (i * 43) % 165, 2.5, 2.5);
      }
      tvCtx.fillStyle = '#fde68a';
      tvCtx.beginPath(); tvCtx.arc(530, 78, 34, 0, Math.PI * 2); tvCtx.fill();
      // City skyline silhouettes + warm lit windows
      [10, 82, 154, 240, 326, 412, 505, 575].forEach((bx, idx) => {
        const bh = 95 + ((idx * 41) % 105);
        tvCtx.fillStyle = '#0b1120';
        tvCtx.fillRect(bx, h - bh, 64, bh);
        tvCtx.fillStyle = '#fef08a';
        for (let wy = h - bh + 12; wy < h - 42; wy += 18) {
          for (let wx = bx + 10; wx < bx + 54; wx += 16) {
            if (((wx + wy + idx) % 3) !== 0) tvCtx.fillRect(wx, wy, 8, 10);
          }
        }
      });
      // Smooth equalizer bars
      for (let i = 0; i < 24; i++) {
        const eqH = 18 + Math.abs(Math.sin(t * 4.5 + i * 0.55)) * 78;
        tvCtx.fillStyle = i % 2 === 0 ? 'rgba(244,114,182,0.9)' : 'rgba(56,189,248,0.9)';
        tvCtx.fillRect(36 + i * 24, h - 22 - eqH, 15, eqH);
      }
      tvCtx.fillStyle = 'rgba(0,0,0,0.45)';
      tvCtx.fillRect(22, 18, 280, 36);
      tvCtx.fillStyle = '#fbcfe8';
      tvCtx.font = 'bold 20px sans-serif';
      tvCtx.fillText('LO-FI CHILL RADIO · CH 4', 34, 43);
      tvScreenMat.emissiveIntensity = 0.98;
      tvLight.color.setHex(0xc084fc);
      tvLight.intensity = 0.55;
    } else {
      // CH 5: Deep Sea Aquarium 4K + god rays, coral silhouettes, fish & bubbles
      const grad = tvCtx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0369a1');
      grad.addColorStop(0.5, '#0c4a6e');
      grad.addColorStop(1, '#082f49');
      tvCtx.fillStyle = grad;
      tvCtx.fillRect(0, 0, w, h);
      // Underwater sunlight shafts
      tvCtx.fillStyle = 'rgba(186,230,253,0.08)';
      for (let i = 0; i < 4; i++) {
        tvCtx.beginPath();
        tvCtx.moveTo(90 + i * 145, 0);
        tvCtx.lineTo(150 + i * 145, 0);
        tvCtx.lineTo(240 + i * 145, h);
        tvCtx.lineTo(120 + i * 145, h);
        tvCtx.closePath();
        tvCtx.fill();
      }
      // Seafloor & coral silhouettes
      tvCtx.fillStyle = '#062035';
      tvCtx.fillRect(0, 312, w, 48);
      // Rising bubbles
      tvCtx.strokeStyle = 'rgba(186,230,253,0.72)';
      tvCtx.lineWidth = 2;
      for (let i = 0; i < 16; i++) {
        const bx = 36 + i * 38 + Math.sin(t * 2.2 + i) * 9;
        const by = h - ((t * 56 + i * 34) % h);
        tvCtx.beginPath(); tvCtx.arc(bx, by, 4 + (i % 4) * 1.6, 0, Math.PI * 2); tvCtx.stroke();
      }
      // Swimming tropical fish
      [
        { y: 112, spd: 72, col: '#fb923c', dir: 1, sz: 28 },
        { y: 185, spd: 56, col: '#facc15', dir: -1, sz: 24 },
        { y: 248, spd: 86, col: '#38bdf8', dir: 1, sz: 26 },
        { y: 148, spd: 64, col: '#f472b6', dir: -1, sz: 20 }
      ].forEach((f, idx) => {
        const fx = f.dir > 0 ? ((t * f.spd + idx * 140) % (w + 80)) - 40 : w + 40 - ((t * f.spd + idx * 120) % (w + 80));
        tvCtx.fillStyle = f.col;
        tvCtx.beginPath(); tvCtx.ellipse(fx, f.y, f.sz, f.sz * 0.48, 0, 0, Math.PI * 2); tvCtx.fill();
        tvCtx.beginPath();
        tvCtx.moveTo(fx - f.dir * (f.sz - 2), f.y);
        tvCtx.lineTo(fx - f.dir * (f.sz + 16), f.y - f.sz * 0.42);
        tvCtx.lineTo(fx - f.dir * (f.sz + 16), f.y + f.sz * 0.42);
        tvCtx.closePath(); tvCtx.fill();
        tvCtx.fillStyle = '#0f172a';
        tvCtx.beginPath(); tvCtx.arc(fx + f.dir * (f.sz * 0.45), f.y - 3, 3, 0, Math.PI * 2); tvCtx.fill();
      });
      tvCtx.fillStyle = 'rgba(0,0,0,0.45)';
      tvCtx.fillRect(22, 18, 315, 36);
      tvCtx.fillStyle = '#bae6fd';
      tvCtx.font = 'bold 20px sans-serif';
      tvCtx.fillText('DEEP SEA AQUARIUM 4K · CH 5', 34, 43);
      tvScreenMat.emissiveIntensity = 0.95;
      tvLight.color.setHex(0x38bdf8);
      tvLight.intensity = 0.58;
    }
    tvCtx.restore();
    tvTex.needsUpdate = true;
  };
  drawTvFrame(0);
  register(tvGroup, 'living_tv', '客廳大電視（可轉台）', '點擊切換 6 段電視頻道（聖誕壁爐／晚間新聞／阿鵝日常／Lo-Fi電台／深海水族館／關閉）！', () => {
    tvChannel = (tvChannel + 1) % TV_CHANNELS.length;
    drawTvFrame(performance.now() * 0.001);
  });
  // L-shaped Cream Sofa facing TV (clickable to sit!) with sculpted plump throw pillows!
  const sofaGroup = new THREE.Group();
  sofaGroup.add(makeBox(2.7, 0.42, 0.92, creamSofaMat, 6.4, 0.21, 7.15, false));
  sofaGroup.add(makeBox(2.7, 0.45, 0.2, creamSofaMat, 6.4, 0.62, 6.76, false));
  sofaGroup.add(makeBox(0.92, 0.42, 1.65, creamSofaMat, 7.95, 0.21, 7.52, false));
  const createPlumpPillow = (w, h, d, mat) => {
    const geo = new THREE.BoxGeometry(w, h, d, 8, 8, 6);
    const pos = geo.attributes.position;
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = x / hw, ny = y / hh, nz = z / hd;
      // Puff center outward & taper edges/corners like a real stuffed throw pillow
      const centerPuff = Math.max(0, 1 - (nx * nx * 0.68 + ny * ny * 0.68));
      const edgePinch = 1 - 0.16 * (nx * nx * ny * ny);
      z *= (1 + centerPuff * 0.55) * edgePinch;
      x *= 1 - 0.06 * (ny * ny);
      y *= 1 - 0.06 * (nx * nx);
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    const pGrp = new THREE.Group();
    pGrp.add(new THREE.Mesh(geo, mat));
    // Stitched piping seam around pillow perimeter
    const seamMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
    const seam = new THREE.Mesh(new THREE.TorusGeometry(Math.min(w, h) * 0.47, 0.008, 6, 20), seamMat);
    seam.scale.set((w / Math.min(w, h)) * 0.96, (h / Math.min(w, h)) * 0.96, 1);
    pGrp.add(seam);
    return pGrp;
  };
  const creamPillowMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e3, roughness: 0.85 });
  const mustardPillowMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.82 });
  [
    { x: 5.45, z: 6.97, rotX: -0.22, rotY: 0.08, rotZ: 0.06, mat: redFabricMat },
    { x: 6.40, z: 6.97, rotX: -0.20, rotY: 0.0, rotZ: -0.04, mat: creamPillowMat },
    { x: 7.35, z: 6.97, rotX: -0.22, rotY: -0.08, rotZ: 0.05, mat: redFabricMat },
    { x: 7.95, z: 7.04, rotX: -0.24, rotY: -0.35, rotZ: -0.06, mat: mustardPillowMat }
  ].forEach((p) => {
    const pil = createPlumpPillow(0.40, 0.36, 0.13, p.mat);
    pil.position.set(p.x, 0.58, p.z);
    pil.rotation.set(p.rotX, p.rotY, p.rotZ);
    sofaGroup.add(pil);
  });
  otherRoomsGroup.add(sofaGroup);
  seatMap.set('living_sofa', {
    seatPos: new THREE.Vector3(6.4, 0, 7.22),
    seatY: 0.42,
    facingY: 0,
    label: '客廳 L 型沙發'
  });
  register(sofaGroup, 'living_sofa', '客廳 L 型沙發', '點擊讓角色走過來坐沙發看電視！');
  // Coffee table & rug
  addFurn(2.4, 0.02, 1.6, new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.95 }), 6.3, 0.01, 8.55);
  addFurn(1.25, 0.36, 0.68, darkWoodFurnMat, 6.2, 0.18, 8.55);
  addFurn(1.18, 0.03, 0.62, glassSlideMat, 6.2, 0.375, 8.55);

  // 2) Front Balcony: Yellow pet bath tub (for 阿鵝) & lush multi-layered potted plants (per IMG_5176.MOV)
  const tubMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
  addFurn(0.68, 0.26, 0.48, tubMat, 10.22, 0.13, 7.35);
  addFurn(0.58, 0.04, 0.38, new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.15 }), 10.22, 0.22, 7.35);

  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.95 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.85 });
  const addDetailedPlant = (px, pz, type = 'bush', scale = 1.0) => {
    const pg = new THREE.Group();
    pg.position.set(px, 0, pz);
    const potH = (type === 'tall' ? 0.34 : 0.24) * scale;
    const potR = (type === 'tall' ? 0.18 : 0.14) * scale;
    const potMesh = new THREE.Mesh(new THREE.CylinderGeometry(potR, potR * 0.78, potH, 14), type === 'ceramic' ? ceramicWhiteMat : potMat);
    potMesh.position.y = potH / 2;
    // Slight vertical offset (+0.004) + torus lip eliminates top-face Z-fighting flicker completely!
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(potR * 0.88, potR * 0.88, 0.012, 12), soilMat);
    soil.position.y = potH + 0.004;
    const potRim = new THREE.Mesh(new THREE.TorusGeometry(potR * 0.96, 0.012 * scale, 8, 16), type === 'ceramic' ? ceramicWhiteMat : potMat);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.y = potH + 0.004;
    pg.add(potMesh, soil, potRim);

    if (type === 'tall') {
      // Multi-branch potted ficus/palm tree
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * scale, 0.04 * scale, 0.65 * scale, 8), stemMat);
      trunk.position.y = potH + 0.3 * scale;
      pg.add(trunk);
      const crowns = [
        [0, 0.72, 0, 0.24, plantLeafMat],
        [-0.14, 0.58, 0.08, 0.17, plantLeafLightMat],
        [0.14, 0.62, -0.06, 0.18, plantLeafDarkMat],
        [0.04, 0.86, 0.04, 0.16, plantLeafLightMat],
        [-0.08, 0.68, -0.12, 0.16, plantLeafMat]
      ];
      crowns.forEach(([cx, cy, cz, cr, cm]) => {
        const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(cr * scale, 1), cm);
        leaf.position.set(cx * scale, potH + cy * scale, cz * scale);
        pg.add(leaf);
      });
    } else if (type === 'fern') {
      // Radiating fern fronds
      for (let f = 0; f < 8; f++) {
        const ang = (f / 8) * Math.PI * 2;
        const frond = makeBox(0.06 * scale, 0.015 * scale, 0.36 * scale, f % 2 === 0 ? plantLeafMat : plantLeafLightMat, 0, 0, 0.16 * scale, false);
        const pivot = new THREE.Group();
        pivot.position.set(0, potH + 0.04 * scale, 0);
        pivot.rotation.y = ang;
        pivot.rotation.x = -0.45 - (f % 3) * 0.12;
        pivot.add(frond);
        pg.add(pivot);
      }
    } else {
      // Layered leafy shrub + occasional flower buds
      const clusters = [
        [0, 0.18, 0, 0.17, plantLeafDarkMat],
        [-0.11, 0.14, 0.09, 0.13, plantLeafMat],
        [0.11, 0.16, -0.08, 0.14, plantLeafLightMat],
        [0.03, 0.28, 0.04, 0.12, plantLeafLightMat]
      ];
      clusters.forEach(([cx, cy, cz, cr, cm]) => {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(cr * scale, 1), cm);
        puff.position.set(cx * scale, potH + cy * scale, cz * scale);
        pg.add(puff);
      });
      if (type === 'flower') {
        const bloomMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.6 });
        [[0.08, 0.28, 0.1], [-0.09, 0.25, 0.08], [0.02, 0.35, -0.05]].forEach(([bx, by, bz]) => {
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.04 * scale, 8, 8), bloomMat);
          bloom.position.set(bx * scale, potH + by * scale, bz * scale);
          pg.add(bloom);
        });
      }
    }
    otherRoomsGroup.add(pg);
  };

  addDetailedPlant(10.68, 6.68, 'tall', 1.05);
  addDetailedPlant(10.68, 7.65, 'fern', 1.0);
  addDetailedPlant(10.66, 8.32, 'flower', 0.95);
  addDetailedPlant(10.68, 8.95, 'ceramic', 1.05);
  addDetailedPlant(10.66, 9.55, 'fern', 0.9);
  addDetailedPlant(10.64, 10.18, 'tall', 1.15);
  addDetailedPlant(10.05, 10.22, 'flower', 0.85);

  // Potted Cacti on the Front Balcony (陽臺仙人掌!)
  const cactusMat = new THREE.MeshStandardMaterial({ color: 0x2f7d44, roughness: 0.72 });
  const cactusFlowerMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 });
  const addBalconyCactus = (px, pz, scale = 1.0) => {
    const cg = new THREE.Group();
    cg.position.set(px, 0, pz);
    cg.scale.setScalar(scale);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.10, 0.22, 14), potMat);
    pot.position.y = 0.11;
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.014, 12), soilMat);
    soil.position.y = 0.224;
    // Tall ribbed saguaro main column
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.46, 10), cactusMat);
    trunk.position.y = 0.45;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), cactusMat);
    cap.position.y = 0.68;
    // Left arm
    const armLH = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.12, 8), cactusMat);
    armLH.rotation.z = Math.PI / 2;
    armLH.position.set(-0.08, 0.44, 0);
    const armLV = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.18, 8), cactusMat);
    armLV.position.set(-0.14, 0.52, 0);
    const capL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), cactusMat);
    capL.position.set(-0.14, 0.61, 0);
    // Right arm
    const armRH = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.11, 8), cactusMat);
    armRH.rotation.z = Math.PI / 2;
    armRH.position.set(0.075, 0.36, 0.02);
    const armRV = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.15, 8), cactusMat);
    armRV.position.set(0.13, 0.43, 0.02);
    const capR = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), cactusMat);
    capR.position.set(0.13, 0.505, 0.02);
    // Cute small pink cactus bloom on top
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), cactusFlowerMat);
    bloom.position.set(0, 0.74, 0);
    cg.add(pot, soil, trunk, cap, armLH, armLV, capL, armRH, armRV, capR, bloom);
    otherRoomsGroup.add(cg);
    return cg;
  };
  const balcCactus1 = addBalconyCactus(10.15, 8.65, 1.05);
  const balcCactus2 = addBalconyCactus(10.62, 7.15, 0.78);
  register(balcCactus1, 'balcony_cactus_1', '陽台仙人掌', '在陽光下茁壯成長的陽台仙人掌，小心刺喔！');
  register(balcCactus2, 'balcony_cactus_2', '陽台小仙人掌', '陽台角落的小盆栽仙人掌！');
  // Long wooden planter box along east railing
  addFurn(0.24, 0.22, 1.45, warmWoodFurnMat, 10.82, 0.82, 8.45);
  for (let p = 0; p < 6; p++) {
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 1), p % 2 === 0 ? plantLeafLightMat : plantLeafMat);
    leaf.position.set(10.82, 1.02 + (p % 2) * 0.04, 7.85 + p * 0.24);
    otherRoomsGroup.add(leaf);
  }

  // 3) Dining Room: Dark round dining table + 5 red-cushioned chairs facing INWARD toward table + sideboard
  const diningTop = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.06, 24), darkWoodFurnMat);
  diningTop.position.set(1.85, 0.75, 8.45);
  const diningBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.72, 16), darkWoodFurnMat);
  diningBase.position.set(1.85, 0.36, 8.45);
  otherRoomsGroup.add(diningTop, diningBase);
  // Rich Festive Dinner Spread on Round Dining Table (Dishes, Rice Bowls, Cake & Hot Pot placed aside from center Gingerbread House!)
  const foodGroup = new THREE.Group();
  foodGroup.position.set(1.85, 0.785, 8.45);
  // Steaming hot pot positioned on the dining sideboard (x=0.65, z=6.55 -> relative -1.20, +0.065, -1.90) so it NEVER clips the center Gingerbread House!
  const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.085, 20), chromeMat);
  potBody.position.set(-1.05, 0.11, -1.90);
  const broth = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.01, 20), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.2 }));
  broth.position.set(-1.05, 0.15, -1.90);
  foodGroup.add(potBody, broth);
  [[-0.04, 0x22c55e], [0.04, 0xef4444], [0, 0xfef08a], [-0.02, 0xf97316]].forEach(([ox, col], idx) => {
    const ing = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }));
    ing.position.set(-1.05 + ox, 0.156, -1.90 + (idx % 2 === 0 ? -1 : 1) * 0.04);
    foodGroup.add(ing);
  });
  // 4 Dish plates around center (Roast Chicken, Stir-fry Greens, Dumplings, Salmon Sashimi)
  [
    { x: 0.34, z: 0.12, foodCol: 0xb45309, count: 3, r: 0.042 },
    { x: -0.34, z: 0.14, foodCol: 0x16a34a, count: 5, r: 0.03 },
    { x: 0.18, z: -0.34, foodCol: 0xfef3c7, count: 5, r: 0.026 },
    { x: -0.26, z: -0.28, foodCol: 0xfb7185, count: 4, r: 0.028 }
  ].forEach((d) => {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.095, 0.015, 16), ceramicWhiteMat);
    plate.position.set(d.x, 0.008, d.z);
    foodGroup.add(plate);
    for (let k = 0; k < d.count; k++) {
      const ang = (k / d.count) * Math.PI * 2;
      const item = new THREE.Mesh(new THREE.SphereGeometry(d.r, 8, 8), new THREE.MeshStandardMaterial({ color: d.foodCol, roughness: 0.55 }));
      item.scale.set(1.1, 0.65, 1.0);
      item.position.set(d.x + Math.cos(ang) * 0.04, 0.028, d.z + Math.sin(ang) * 0.04);
      foodGroup.add(item);
    }
  });
  // Strawberry Christmas Cake on front-left edge
  const cakePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.014, 16), ceramicWhiteMat);
  cakePlate.position.set(-0.08, 0.008, 0.36);
  const cakeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.075, 18), new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.75 }));
  cakeBase.position.set(-0.08, 0.052, 0.36);
  foodGroup.add(cakePlate, cakeBase);
  for (let s = 0; s < 5; s++) {
    const a = (s / 5) * Math.PI * 2;
    const berry = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.024, 8), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
    berry.position.set(-0.08 + Math.cos(a) * 0.05, 0.098, 0.36 + Math.sin(a) * 0.05);
    foodGroup.add(berry);
  }
  // 4 Rice bowls + Drink cups around table perimeter
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.55;
    const bx = Math.cos(a) * 0.52, bz = Math.sin(a) * 0.52;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.036, 0.045, 14), ceramicWhiteMat);
    bowl.position.set(bx, 0.024, bz);
    const rice = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
    rice.scale.set(1, 0.45, 1);
    rice.position.set(bx, 0.046, bz);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.075, 12), new THREE.MeshPhysicalMaterial({ color: 0xfde68a, transparent: true, opacity: 0.75, roughness: 0.15 }));
    cup.position.set(bx * 0.92 + 0.08, 0.038, bz * 0.92 - 0.05);
    foodGroup.add(bowl, rice, cup);
  }
  otherRoomsGroup.add(foodGroup);
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.3;
    const cx = 1.85 + Math.cos(ang) * 0.98;
    const cz = 8.45 + Math.sin(ang) * 0.98;
    const ch = new THREE.Group();
    ch.position.set(cx, 0, cz);
    // Chair local front is -Z, so Math.PI / 2 - ang faces directly inward toward table center!
    ch.rotation.y = Math.PI / 2 - ang;
    ch.add(makeBox(0.42, 0.06, 0.42, redFabricMat, 0, 0.45, 0, false));
    ch.add(makeBox(0.42, 0.48, 0.05, darkWoodFurnMat, 0, 0.7, 0.19, false));
    ch.add(makeBox(0.05, 0.44, 0.05, darkWoodFurnMat, -0.17, 0.22, -0.17, false));
    ch.add(makeBox(0.05, 0.44, 0.05, darkWoodFurnMat, 0.17, 0.22, -0.17, false));
    ch.add(makeBox(0.05, 0.44, 0.05, darkWoodFurnMat, -0.17, 0.22, 0.17, false));
    ch.add(makeBox(0.05, 0.44, 0.05, darkWoodFurnMat, 0.17, 0.22, 0.17, false));
    otherRoomsGroup.add(ch);
    const cid = `dining_chair_${i}`;
    seatMap.set(cid, {
      seatPos: new THREE.Vector3(cx, 0, cz),
      seatY: 0.48,
      facingY: Math.PI / 2 - ang + Math.PI,
      label: '餐廳圓桌餐椅'
    });
    register(ch, cid, '餐廳紅墊餐椅', '點擊讓角色走過來坐上餐椅！');
  }
  addFurn(1.4, 0.85, 0.42, darkWoodFurnMat, 0.65, 0.425, 6.55); // Dining sideboard

  // Wooden entryway cabinet directly facing the front entrance door (x: 8.42..9.48, z: 6.56)
  // Height 0.96m (top surface at y = 0.99); hollow interior with middle shelf + OPENABLE double doors!
  const entryTallCab = new THREE.Group();
  entryTallCab.position.set(8.95, 0, 6.56);
  // Outer cabinet box (back, left, right, bottom, inner middle shelf, overhanging top)
  entryTallCab.add(makeBox(1.06, 0.96, 0.03, warmWoodFurnMat, 0, 0.48, -0.195));  // Back panel
  entryTallCab.add(makeBox(0.03, 0.96, 0.42, warmWoodFurnMat, -0.515, 0.48, 0));  // Left wall
  entryTallCab.add(makeBox(0.03, 0.96, 0.42, warmWoodFurnMat, 0.515, 0.48, 0));   // Right wall
  entryTallCab.add(makeBox(1.00, 0.04, 0.40, warmWoodFurnMat, 0, 0.02, 0));       // Bottom board
  entryTallCab.add(makeBox(1.00, 0.03, 0.36, warmWoodFurnMat, 0, 0.48, -0.01));   // Interior openable shelf!
  // Cute stored items inside the cabinet shelves (visible when doors open!)
  entryTallCab.add(makeBox(0.24, 0.14, 0.22, new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 }), -0.22, 0.57, -0.02, false));
  entryTallCab.add(makeBox(0.22, 0.18, 0.18, new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.65 }), 0.22, 0.59, -0.02, false));
  entryTallCab.add(makeBox(0.32, 0.16, 0.24, new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }), -0.16, 0.12, -0.02, false));
  entryTallCab.add(makeBox(1.10, 0.04, 0.46, darkWoodFurnMat, 0, 0.97, 0));       // Top overhanging board (top at y = 0.99)
  // Two hinged openable cabinet doors facing +Z (toward entrance door)
  const entryCabDoorLPivot = new THREE.Group();
  entryCabDoorLPivot.position.set(-0.50, 0, 0.21);
  entryCabDoorLPivot.add(
    makeBox(0.49, 0.88, 0.024, darkWoodFurnMat, 0.245, 0.48, 0, false),
    makeBox(0.02, 0.12, 0.03, chromeMat, 0.44, 0.62, 0.02, false)
  );
  const entryCabDoorRPivot = new THREE.Group();
  entryCabDoorRPivot.position.set(0.50, 0, 0.21);
  entryCabDoorRPivot.add(
    makeBox(0.49, 0.88, 0.024, darkWoodFurnMat, -0.245, 0.48, 0, false),
    makeBox(0.02, 0.12, 0.03, chromeMat, -0.44, 0.62, 0.02, false)
  );
  entryTallCab.add(entryCabDoorLPivot, entryCabDoorRPivot);
  otherRoomsGroup.add(entryTallCab);
  let entryCabOpen = false;
  let entryCabAngle = 0;
  const toggleEntryCab = () => { entryCabOpen = !entryCabOpen; };
  register(entryCabDoorLPivot, 'entry_cab_doors', '玄關木櫃下層櫃門', '點擊可打開或關上下層木櫃層架！', toggleEntryCab);
  register(entryCabDoorRPivot, 'entry_cab_doors', '玄關木櫃下層櫃門', '點擊可打開或關上下層木櫃層架！', toggleEntryCab);

  // Dining Table Crystal Chandelier ceiling mount & warm glow (directly above round dining table / gingerbread house)
  const chandRod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 10), chromeMat);
  chandRod.position.set(1.85, 2.74, 8.45);
  const chandCanopy = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.04, 16), chromeMat);
  chandCanopy.position.set(1.85, 2.93, 8.45);
  const chandLight = new THREE.PointLight(0xfff1d0, 0.85, 5.5);
  chandLight.position.set(1.85, 2.22, 8.45);
  otherRoomsGroup.add(chandRod, chandCanopy, chandLight);

  // Hallway stepped tapering open bookshelves along east hallway wall (x = 3.88, z = 3.82) per IMG_5190.HEIC
  // Two side-by-side brown wooden 6-tier open shelving units (no doors/drawers), deepest at bottom with 2 angled step-ins going up
  const hallCab = new THREE.Group();
  hallCab.position.set(3.88, 0, 3.82);
  const shelfWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a24, roughness: 0.62 });
  const shelfBackMat = new THREE.MeshStandardMaterial({ color: 0x5c3417, roughness: 0.72 });
  const makePropMat = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72 });

  const buildSteppedBookshelfUnit = (zOffset) => {
    const unit = new THREE.Group();
    unit.position.set(0, 0, zOffset);
    const unitW = 0.74;
    const totalH = 1.78;
    // Back panel flush against east wall (+X side in local coords -> x = +0.16)
    unit.add(makeBox(0.018, totalH - 0.04, unitW, shelfBackMat, 0.16, totalH / 2, 0, false));

    // Stepped tapering side panels (ExtrudeGeometry in XY plane, facing -X toward hallway)
    // Back edge at x = +0.17; bottom deepest to x = -0.17, stepping inward at y=0.68 -> -0.11, y=1.24 -> -0.05, curved top cap to y=1.78
    const sideShape = new THREE.Shape();
    sideShape.moveTo(0.17, 0.04);
    sideShape.lineTo(0.17, totalH);
    sideShape.lineTo(-0.04, totalH);
    sideShape.quadraticCurveTo(-0.08, totalH - 0.03, -0.08, totalH - 0.08);
    sideShape.lineTo(-0.08, 1.26);
    sideShape.lineTo(-0.125, 1.18);
    sideShape.lineTo(-0.125, 0.70);
    sideShape.lineTo(-0.17, 0.60);
    sideShape.lineTo(-0.17, 0.0);
    sideShape.lineTo(-0.12, 0.0);
    sideShape.lineTo(-0.10, 0.04);
    sideShape.closePath();
    const sideGeo = new THREE.ExtrudeGeometry(sideShape, { depth: 0.022, bevelEnabled: false });
    [-unitW / 2 + 0.011, unitW / 2 - 0.011].forEach((sz) => {
      const sideMesh = new THREE.Mesh(sideGeo, shelfWoodMat);
      sideMesh.position.set(0, 0, sz - 0.011);
      sideMesh.castShadow = true;
      sideMesh.receiveShadow = true;
      unit.add(sideMesh);
    });

    // 6 horizontal open shelves (from bottom foot to top tier), matching tapering depth
    const shelfSpecs = [
      { y: 0.06, d: 0.33 },
      { y: 0.38, d: 0.33 },
      { y: 0.68, d: 0.29 },
      { y: 0.96, d: 0.28 },
      { y: 1.24, d: 0.24 },
      { y: 1.50, d: 0.23 },
      { y: 1.74, d: 0.21 }
    ];
    shelfSpecs.forEach((sp) => {
      const cx = 0.16 - sp.d / 2;
      unit.add(makeBox(sp.d, 0.022, unitW - 0.04, shelfWoodMat, cx, sp.y, 0, false));
    });
    return unit;
  };

  const shelfLeft = buildSteppedBookshelfUnit(-0.385);
  const shelfRight = buildSteppedBookshelfUnit(0.385);
  hallCab.add(shelfLeft, shelfRight);

  // Populate shelves per IMG_5190.HEIC:
  // Top & upper tiers: storage boxes, photo frames, upright books & binders
  shelfLeft.add(makeBox(0.16, 0.14, 0.24, makePropMat(0xf8fafc), 0.05, 1.82, -0.18, false));
  shelfLeft.add(makeBox(0.15, 0.12, 0.22, makePropMat(0xd6d3d1), 0.05, 1.81, 0.14, false));
  shelfRight.add(makeBox(0.16, 0.15, 0.28, makePropMat(0xe7e5e4), 0.05, 1.825, -0.14, false));
  shelfRight.add(makeBox(0.14, 0.18, 0.16, makePropMat(0x1e293b), 0.06, 1.84, 0.18, false));
  // Tier 5 (y=1.50): upright books/binders & small framed photos
  const bookColors = [0x1d4ed8, 0xdc2626, 0xf59e0b, 0x0f766e, 0xf8fafc, 0x334155, 0x7c3aed, 0x64748b];
  for (let i = 0; i < 8; i++) {
    shelfLeft.add(makeBox(0.16, 0.17 + (i % 3) * 0.02, 0.036, makePropMat(bookColors[i]), 0.04, 1.595, -0.26 + i * 0.046, false));
  }
  shelfRight.add(makeBox(0.03, 0.16, 0.13, makePropMat(0xfef3c7), 0.03, 1.59, -0.20, false)); // Photo frame
  shelfRight.add(makeBox(0.03, 0.15, 0.12, makePropMat(0xe2e8f0), 0.04, 1.585, -0.02, false)); // Photo frame 2
  for (let i = 0; i < 5; i++) {
    shelfRight.add(makeBox(0.16, 0.18, 0.04, makePropMat(bookColors[(i + 3) % bookColors.length]), 0.04, 1.60, 0.12 + i * 0.048, false));
  }
  // Tier 4 (y=1.24): upright binders, stationery boxes & small jars
  for (let i = 0; i < 7; i++) {
    shelfLeft.add(makeBox(0.18, 0.21, 0.045, makePropMat(bookColors[(i + 2) % bookColors.length]), 0.04, 1.355, -0.24 + i * 0.054, false));
  }
  shelfRight.add(makeBox(0.18, 0.14, 0.24, makePropMat(0xf1f5f9), 0.04, 1.32, -0.16, false));
  shelfRight.add(makeBox(0.18, 0.16, 0.22, makePropMat(0x94a3b8), 0.04, 1.33, 0.15, false));
  // Tier 3 (y=0.96): pink/blue bags, hats & rolled fabrics
  shelfLeft.add(makeBox(0.20, 0.18, 0.26, makePropMat(0xf472b6), 0.02, 1.06, -0.16, false)); // Pink bag
  shelfLeft.add(makeBox(0.19, 0.15, 0.24, makePropMat(0x38bdf8), 0.02, 1.045, 0.16, false)); // Blue bag
  shelfRight.add(makeBox(0.20, 0.17, 0.28, makePropMat(0xfda4af), 0.02, 1.055, -0.15, false)); // Light pink pouch
  const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.10, 12), makePropMat(0x1e3a8a));
  hatCrown.position.set(0.02, 1.03, 0.16);
  shelfRight.add(hatCrown);
  // Tier 2 (y=0.68): folded bags, storage bins & household items
  shelfLeft.add(makeBox(0.22, 0.18, 0.30, makePropMat(0xe2e8f0), 0.01, 0.78, -0.14, false));
  shelfLeft.add(makeBox(0.22, 0.16, 0.26, makePropMat(0x60a5fa), 0.01, 0.77, 0.18, false));
  shelfRight.add(makeBox(0.22, 0.19, 0.28, makePropMat(0xd97706), 0.01, 0.785, -0.16, false));
  shelfRight.add(makeBox(0.22, 0.17, 0.28, makePropMat(0xfef3c7), 0.01, 0.775, 0.16, false));
  // Tier 1 & Bottom (y=0.38 & y=0.06): red paper shopping bag, shoe boxes & storage cartons
  shelfLeft.add(makeBox(0.26, 0.24, 0.28, makePropMat(0xcbd5e1), -0.01, 0.51, -0.16, false));
  shelfLeft.add(makeBox(0.26, 0.22, 0.26, makePropMat(0x94a3b8), -0.01, 0.50, 0.16, false));
  shelfRight.add(makeBox(0.24, 0.26, 0.22, makePropMat(0xdc2626), -0.01, 0.52, -0.18, false)); // Red paper bag
  shelfRight.add(makeBox(0.26, 0.20, 0.30, makePropMat(0xd6d3d1), -0.01, 0.49, 0.14, false)); // Shoe box
  shelfLeft.add(makeBox(0.28, 0.24, 0.32, makePropMat(0xb45309), -0.01, 0.19, -0.15, false)); // Storage carton
  shelfLeft.add(makeBox(0.28, 0.22, 0.28, makePropMat(0x475569), -0.01, 0.18, 0.18, false));
  shelfRight.add(makeBox(0.28, 0.24, 0.30, makePropMat(0xe2e8f0), -0.01, 0.19, -0.16, false));
  shelfRight.add(makeBox(0.28, 0.24, 0.30, makePropMat(0x78716c), -0.01, 0.19, 0.16, false));
  otherRoomsGroup.add(hallCab);
  register(hallCab, 'hallway_bookshelf', '走道六層原木書架', '兩座併排的深棕色六層階梯斜收開放式書架，擺放書籍、相框、收納盒與包包。');

  const animatedFaucets = [];

  // 4) Kitchen: South counter, recessed stainless sink + running-water faucet, 2-burner gas stove + flames & clickable fridge
  addFurn(2.75, 0.86, 0.62, ceramicWhiteMat, -0.55, 0.43, 12.35);
  addFurn(2.75, 0.04, 0.64, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3 }), -0.55, 0.88, 12.35);

  // Recessed stainless kitchen sink + interactive running-water gooseneck faucet
  const kSinkGrp = new THREE.Group();
  kSinkGrp.position.set(-1.25, 0.90, 12.34);
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.25, metalness: 0.72 });
  const steelDarkMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.7 });
  // 4-sided rim + sunken basin floor + drain
  kSinkGrp.add(makeBox(0.66, 0.025, 0.06, steelMat, 0, 0.012, -0.20, false));
  kSinkGrp.add(makeBox(0.66, 0.025, 0.06, steelMat, 0, 0.012, 0.20, false));
  kSinkGrp.add(makeBox(0.06, 0.025, 0.44, steelMat, -0.30, 0.012, 0, false));
  kSinkGrp.add(makeBox(0.06, 0.025, 0.44, steelMat, 0.30, 0.012, 0, false));
  kSinkGrp.add(makeBox(0.54, 0.012, 0.34, steelDarkMat, 0, -0.005, 0, false));
  const kDrain = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.01, 14), chromeMat);
  kDrain.position.set(0, 0.002, 0);
  kSinkGrp.add(kDrain);
  const kfCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0.20),
    new THREE.Vector3(0, 0.25, 0.20),
    new THREE.Vector3(0, 0.29, 0.11),
    new THREE.Vector3(0, 0.20, 0.02)
  ]);
  const kfSpout = new THREE.Mesh(new THREE.TubeGeometry(kfCurve, 14, 0.012, 8, false), chromeMat);
  const kfBase = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.035, 12), chromeMat);
  kfBase.position.set(0, 0.025, 0.20);
  const kfHandle = makeBox(0.06, 0.014, 0.016, chromeMat, 0.035, 0.08, 0.19, false);
  const kStreamMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 0.45,
    transparent: true, opacity: 0.72, roughness: 0.08
  });
  const kWaterStream = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.20, 10), kStreamMat);
  kWaterStream.position.set(0, 0.10, 0.02);
  kWaterStream.visible = false;
  const kSplashRing = new THREE.Mesh(
    new THREE.RingGeometry(0.018, 0.065, 16),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
  );
  kSplashRing.rotation.x = -Math.PI / 2;
  kSplashRing.position.set(0, 0.006, 0.02);
  kSplashRing.visible = false;
  const kSinkHit = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.46), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  kSinkHit.position.set(0, 0.15, 0);
  kSinkGrp.add(kfSpout, kfBase, kfHandle, kWaterStream, kSplashRing, kSinkHit);
  otherRoomsGroup.add(kSinkGrp);
  const kFaucetState = { on: false, waterStream: kWaterStream, splashRing: kSplashRing, handle: kfHandle };
  animatedFaucets.push(kFaucetState);
  register(kSinkGrp, 'kitchen_sink', '廚房流理台水龍頭', '點擊開啟或關閉廚房洗手台水龍頭！', () => {
    kFaucetState.on = !kFaucetState.on;
    kWaterStream.visible = kFaucetState.on;
    kSplashRing.visible = kFaucetState.on;
    kfHandle.rotation.z = kFaucetState.on ? 0.42 : 0;
  });

  // 2-Burner Interactive Gas Stove with grates, control knobs, realistic multi-tongue flames & stainless soup pot
  const stoveGrp = new THREE.Group();
  stoveGrp.position.set(0.10, 0.905, 12.34);
  stoveGrp.add(makeBox(0.74, 0.036, 0.46, matteBlackMat, 0, 0.018, 0, false));
  const burnerFlames = [];
  const flameTongues = [];
  const outerFlameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
  const tipFlameMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
  [-0.18, 0.18].forEach((bx) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.012, 8, 18), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(bx, 0.044, -0.02);
    const burnerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.018, 14), chromeMat);
    burnerCap.position.set(bx, 0.042, -0.02);
    const flameGroup = new THREE.Group();
    flameGroup.position.set(bx, 0.046, -0.02);
    const flameBaseRing = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.008, 8, 20), outerFlameMat);
    flameBaseRing.rotation.x = Math.PI / 2;
    flameGroup.add(flameBaseRing);
    for (let tIdx = 0; tIdx < 14; tIdx++) {
      const ang = (tIdx / 14) * Math.PI * 2;
      const tongue = new THREE.Mesh(new THREE.ConeGeometry(0.0085, 0.034, 6), outerFlameMat);
      tongue.position.set(Math.cos(ang) * 0.056, 0.014, Math.sin(ang) * 0.056);
      tongue.rotation.z = -Math.cos(ang) * 0.22;
      tongue.rotation.x = Math.sin(ang) * 0.22;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0045, 0.018, 5), tipFlameMat);
      tip.position.set(Math.cos(ang) * 0.060, 0.024, Math.sin(ang) * 0.060);
      flameGroup.add(tongue, tip);
      flameTongues.push({ tongue, tip, phase: tIdx * 0.73 + bx * 5 });
    }
    flameGroup.visible = false;
    burnerFlames.push(flameGroup);
    // Front rotary knob
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12), chromeMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(bx, 0.018, -0.24);
    stoveGrp.add(ring, burnerCap, flameGroup, knob);
  });
  // Soup pot on right burner
  const soupPotBody = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.098, 0.12, 18), steelMat);
  soupPotBody.position.set(0.18, 0.11, -0.02);
  const soupPotLid = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.015, 18), steelMat);
  soupPotLid.position.set(0.18, 0.175, -0.02);
  const soupPotKnob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), matteBlackMat);
  soupPotKnob.position.set(0.18, 0.194, -0.02);
  stoveGrp.add(soupPotBody, soupPotLid, soupPotKnob);
  const stoveLight = new THREE.PointLight(0x38bdf8, 0, 2.2);
  stoveLight.position.set(0, 0.16, -0.02);
  stoveGrp.add(stoveLight);
  otherRoomsGroup.add(stoveGrp);
  let stoveOn = false;
  register(stoveGrp, 'kitchen_stove', '廚房雙口瓦斯爐', '點擊點燃或關閉雙口藍色瓦斯爐火（右爐正燉煮熱湯）！', () => {
    stoveOn = !stoveOn;
    burnerFlames.forEach((f) => { f.visible = stoveOn; });
    stoveLight.intensity = stoveOn ? 0.75 : 0;
  });

  // Upper kitchen cabinets + range hood
  addFurn(2.4, 0.65, 0.36, ceramicWhiteMat, -0.55, 1.92, 12.48);
  const hood = makeBox(0.76, 0.16, 0.44, steelMat, 0.10, 1.56, 12.38, false);
  otherRoomsGroup.add(hood);
  // Clickable Openable Stainless Double-Door Refrigerator with shelves & food inside!
  const fridgeGrp = new THREE.Group();
  fridgeGrp.position.set(1.22, 0.91, 12.22);
  const fridgeOuterMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.45 });
  const fridgeInnerMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
  const fridgeShelfMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.6, roughness: 0.1 });
  // Hollow cabinet shell (back, left, right, top, bottom, freezer divider)
  fridgeGrp.add(makeBox(0.72, 1.82, 0.04, fridgeOuterMat, 0, 0, 0.34, false));      // Back
  fridgeGrp.add(makeBox(0.04, 1.82, 0.68, fridgeOuterMat, -0.34, 0, 0, false));     // Left
  fridgeGrp.add(makeBox(0.04, 1.82, 0.68, fridgeOuterMat, 0.34, 0, 0, false));      // Right
  fridgeGrp.add(makeBox(0.72, 0.04, 0.68, fridgeOuterMat, 0, 0.89, 0, false));      // Top
  fridgeGrp.add(makeBox(0.72, 0.04, 0.68, fridgeOuterMat, 0, -0.89, 0, false));     // Bottom
  fridgeGrp.add(makeBox(0.64, 0.04, 0.64, fridgeInnerMat, 0, 0.20, 0.01, false));   // Fridge/Freezer divider
  // Interior shelves
  fridgeGrp.add(makeBox(0.62, 0.016, 0.56, fridgeShelfMat, 0, 0.62, 0.04, false));  // Top shelf
  fridgeGrp.add(makeBox(0.62, 0.016, 0.56, fridgeShelfMat, 0, 0.42, 0.04, false));  // Middle shelf
  fridgeGrp.add(makeBox(0.62, 0.016, 0.56, fridgeShelfMat, 0, -0.35, 0.04, false)); // Freezer shelf
  // Food items inside Fridge: milk carton, soda cans, apples, lettuce, cheese, ice cream
  fridgeGrp.add(makeBox(0.08, 0.16, 0.08, new THREE.MeshStandardMaterial({ color: 0xf8fafc }), -0.18, 0.71, 0.02, false)); // Milk
  fridgeGrp.add(makeBox(0.08, 0.06, 0.08, new THREE.MeshStandardMaterial({ color: 0x3b82f6 }), -0.18, 0.77, 0.02, false)); // Milk cap
  [-0.03, 0.05, 0.13].forEach((cx, ci) => {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.10, 12), new THREE.MeshStandardMaterial({ color: [0xef4444, 0x22c55e, 0x0ea5e9][ci] }));
    can.position.set(cx, 0.68, 0.02);
    fridgeGrp.add(can);
  });
  // Middle shelf: crisp lettuce, red apples, golden cheese
  const lettuce = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.7 }));
  lettuce.position.set(-0.15, 0.49, 0.04);
  const apple1 = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }));
  apple1.position.set(0.02, 0.46, 0.02);
  const apple2 = apple1.clone();
  apple2.position.set(0.10, 0.46, 0.06);
  const cheese = makeBox(0.10, 0.05, 0.08, new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 }), 0.20, 0.455, 0.02, false);
  fridgeGrp.add(lettuce, apple1, apple2, cheese);
  // Bottom fridge crisper: orange carrots & snacks
  fridgeGrp.add(makeBox(0.54, 0.12, 0.44, new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.45 }), 0, 0.28, 0.04, false));
  // Freezer food: ice cream tub & frozen pack
  fridgeGrp.add(makeBox(0.14, 0.10, 0.14, new THREE.MeshStandardMaterial({ color: 0xf472b6 }), -0.14, -0.29, 0.02, false));
  fridgeGrp.add(makeBox(0.22, 0.07, 0.16, new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }), 0.12, -0.305, 0.04, false));
  // Interior cool LED light
  const fridgeInnerLight = new THREE.PointLight(0xe0f2fe, 0, 1.8);
  fridgeInnerLight.position.set(0, 0.80, -0.10);
  fridgeGrp.add(fridgeInnerLight);
  // Hinged Upper & Lower Doors (hinge on +X = +0.35, z = -0.345, swing outward toward kitchen -Z!)
  const fridgeUpperPivot = new THREE.Group();
  fridgeUpperPivot.position.set(0.35, 0.56, -0.345);
  fridgeUpperPivot.add(
    makeBox(0.70, 0.66, 0.04, fridgeOuterMat, -0.35, 0, 0, false),
    makeBox(0.022, 0.32, 0.03, chromeMat, -0.63, -0.04, -0.03, false)
  );
  const fridgeLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.015), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  fridgeLed.position.set(-0.21, 0.04, -0.022);
  fridgeUpperPivot.add(fridgeLed);
  const fridgeLowerPivot = new THREE.Group();
  fridgeLowerPivot.position.set(0.35, -0.34, -0.345);
  fridgeLowerPivot.add(
    makeBox(0.70, 1.08, 0.04, fridgeOuterMat, -0.35, 0, 0, false),
    makeBox(0.022, 0.36, 0.03, chromeMat, -0.63, 0.24, -0.03, false)
  );
  fridgeGrp.add(fridgeUpperPivot, fridgeLowerPivot);
  otherRoomsGroup.add(fridgeGrp);
  let fridgeOpen = false;
  let fridgeAngle = 0;
  register(fridgeGrp, 'kitchen_fridge', '廚房雙門冰箱', '點擊打開或關上冰箱門，裡面冰著飲料、蘋果、青菜與冰淇淋！', () => {
    fridgeOpen = !fridgeOpen;
    fridgeInnerLight.intensity = fridgeOpen ? 0.95 : 0;
  });

  // 5) Work Balcony: Interactive Washing Machine (glowing LED panel + spinning drum) & Utility Shelf
  const washerGrp = new THREE.Group();
  washerGrp.position.set(-1.32, 0, 7.05);
  washerGrp.add(makeBox(0.64, 0.85, 0.62, ceramicWhiteMat, 0, 0.425, 0, false));
  const washFrame = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.028, 10, 22), chromeMat);
  washFrame.position.set(0, 0.46, 0.315);
  const washGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.20, 0.20, 0.03, 20),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.4 })
  );
  washGlass.rotation.x = Math.PI / 2;
  washGlass.position.set(0, 0.46, 0.31);
  // Inner spinning drum vanes visible through glass
  const washDrumSpin = new THREE.Group();
  washDrumSpin.position.set(0, 0.46, 0.326);
  const drumMat1 = new THREE.MeshBasicMaterial({ color: 0x93c5fd });
  const drumMat2 = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
  washDrumSpin.add(makeBox(0.14, 0.04, 0.01, drumMat1, 0.05, 0.06, 0, false));
  washDrumSpin.add(makeBox(0.12, 0.05, 0.01, drumMat2, -0.06, -0.05, 0, false));
  // Control panel LEDs (green power, cyan spin status)
  const washLedPowerMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const washLedRunMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
  const washLed1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.012), washLedPowerMat);
  washLed1.position.set(-0.18, 0.78, 0.315);
  const washLed2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.012), washLedRunMat);
  washLed2.position.set(0.12, 0.78, 0.315);
  const washDial = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.022, 16), chromeMat);
  washDial.rotation.x = Math.PI / 2;
  washDial.position.set(-0.02, 0.78, 0.318);
  washerGrp.add(washFrame, washGlass, washDrumSpin, washLed1, washLed2, washDial);
  otherRoomsGroup.add(washerGrp);
  let washerRunning = false;
  register(washerGrp, 'work_washer', '後陽台滾筒洗衣機', '點擊啟動或暫停洗衣模式（運轉時燈號閃爍、滾筒旋轉）！', () => {
    washerRunning = !washerRunning;
    washLedRunMat.color.setHex(washerRunning ? 0x38bdf8 : 0x334155);
  });

  // Work Balcony utility shelf with detergent bottles & laundry basket
  const utilShelf = new THREE.Group();
  utilShelf.position.set(-1.72, 0, 8.55);
  [0.25, 0.78, 1.32].forEach((sy) => {
    utilShelf.add(makeBox(0.36, 0.025, 0.72, steelMat, 0, sy, 0, false));
  });
  [[-0.16, -0.34], [0.16, -0.34], [-0.16, 0.34], [0.16, 0.34]].forEach(([px, pz]) => {
    utilShelf.add(makeBox(0.025, 1.48, 0.025, chromeMat, px, 0.74, pz, false));
  });
  utilShelf.add(makeBox(0.12, 0.24, 0.14, makePropMat(0x2563eb), 0, 0.91, -0.18, false)); // Blue detergent
  utilShelf.add(makeBox(0.11, 0.21, 0.12, makePropMat(0xf472b6), 0, 0.895, 0.04, false)); // Pink softener
  utilShelf.add(makeBox(0.14, 0.18, 0.18, makePropMat(0xf8fafc), 0, 0.88, 0.24, false));  // Bleach box
  otherRoomsGroup.add(utilShelf);
  register(utilShelf, 'work_utility_shelf', '後陽台置物架與洗衣精', '擺放藍瓶洗衣精、粉紅柔軟精與家事清潔用品。');

  // Helper for realistic bathroom vanity with true recessed ceramic basin, drain & interactive running-water chrome faucet!
  const basinInnerMat = new THREE.MeshStandardMaterial({ color: 0xe3e8ee, roughness: 0.22 });
  const addRecessedSink = (cx, cz, vanityW = 0.82, faucetId = 'faucet_sink', faucetTitle = '洗手檯水龍頭') => {
    const sg = new THREE.Group();
    sg.position.set(cx, 0, cz);
    // Lower vanity cabinet
    sg.add(makeBox(0.5, 0.72, vanityW, warmWoodFurnMat, 0, 0.36, 0, false));
    // Recessed ceramic basin (hollow 4-sided rim + sunken bottom + drain + overflow)
    const rimH = 0.14;
    const rimY = 0.72 + rimH / 2;
    const dX = 0.48, dZ = vanityW;
    const bowlX = 0.32, bowlZ = vanityW - 0.22;
    sg.add(makeBox(bowlX, 0.025, bowlZ, basinInnerMat, 0.03, 0.74, 0, false));
    sg.add(makeBox(0.11, rimH, dZ, ceramicWhiteMat, -0.185, rimY, 0, false));
    sg.add(makeBox(0.05, rimH, dZ, ceramicWhiteMat, 0.215, rimY, 0, false));
    sg.add(makeBox(dX, rimH, 0.11, ceramicWhiteMat, 0, rimY, -(dZ / 2 - 0.055), false));
    sg.add(makeBox(dX, rimH, 0.11, ceramicWhiteMat, 0, rimY, dZ / 2 - 0.055, false));
    const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.008, 14), chromeMat);
    drain.position.set(0.01, 0.754, 0);
    const drainHole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 12), matteBlackMat);
    drainHole.position.set(0.01, 0.755, 0);
    // 3D Chrome Gooseneck Faucet + Lever Handle + Animated Running Water Stream!
    const faucetGrp = new THREE.Group();
    const fBase = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 12), chromeMat);
    fBase.position.set(-0.17, 0.875, 0);
    const fCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.17, 0.88, 0),
      new THREE.Vector3(-0.17, 1.03, 0),
      new THREE.Vector3(-0.08, 1.06, 0),
      new THREE.Vector3(-0.02, 0.99, 0)
    ]);
    const fSpout = new THREE.Mesh(new THREE.TubeGeometry(fCurve, 14, 0.011, 8, false), chromeMat);
    const fHandle = makeBox(0.055, 0.014, 0.016, chromeMat, -0.155, 0.94, 0.032, false);
    fHandle.rotation.y = -0.35;
    // Generous clickable hitbox around faucet so tapping is effortless
    const fHit = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.30, 0.28),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    fHit.position.set(-0.08, 0.96, 0);
    // Animated translucent water stream + splashing pool ripple
    const streamMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.78,
      roughness: 0.08
    });
    const waterStream = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.012, 0.23, 10), streamMat);
    waterStream.position.set(-0.02, 0.875, 0);
    waterStream.visible = false;
    const splashRing = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.006, 8, 16), streamMat);
    splashRing.rotation.x = Math.PI / 2;
    splashRing.position.set(-0.02, 0.76, 0);
    splashRing.visible = false;
    faucetGrp.add(fBase, fSpout, fHandle, fHit, waterStream, splashRing);
    sg.add(drain, drainHole, faucetGrp);
    otherRoomsGroup.add(sg);

    const fState = { on: false, waterStream, splashRing, fHandle };
    animatedFaucets.push(fState);
    register(faucetGrp, faucetId, faucetTitle, '點擊開關水龍頭放水洗手！', () => {
      fState.on = !fState.on;
      fState.waterStream.visible = fState.on;
      fState.splashRing.visible = fState.on;
      fState.fHandle.rotation.z = fState.on ? 0.35 : 0;
    });
  };

  // 6) Guest Bathroom (x: 1.85..4.10, z: -2.28..1.55): Interactive toilet, recessed sink vanity & shower partition
  addInteractiveToilet(otherRoomsGroup, { id: 'toilet_guest', title: '客衛馬桶', x: 2.32, z: 0.85, rotY: Math.PI / 2 });
  addRecessedSink(2.22, -0.2, 0.82, 'faucet_guest', '客衛洗手檯水龍頭');
  addFurn(0.03, 0.72, 0.7, glassSlideMat, 1.96, 1.45, -0.2);    // Mirror
  addFurn(1.3, 1.95, 0.04, glassSlideMat, 2.65, 0.975, -1.15);  // Shower glass divider

  // 7) Master Bathroom (x: 4.10..5.90, z: -2.28..1.55): Bathtub, interactive toilet, recessed sink vanity
  addFurn(1.65, 0.54, 0.78, ceramicWhiteMat, 5.0, 0.27, -1.8);  // Bathtub
  addInteractiveToilet(otherRoomsGroup, { id: 'toilet_master', title: '主衛馬桶', x: 4.5, z: -0.45, rotY: Math.PI / 2 });
  addRecessedSink(4.45, 0.65, 0.88, 'faucet_master', '主衛洗手檯水龍頭');
  addFurn(0.03, 0.72, 0.76, glassSlideMat, 4.19, 1.45, 0.65);   // Master bath mirror

  // 8) Hallway Framed Wall Art (IMG_5176.MOV Frame 6)
  [
    { z: 3.05, col: 0x2b5876 },
    { z: 3.95, col: 0xc97a40 },
    { z: 4.8, col: 0x4a6b53 }
  ].forEach((art) => {
    addFurn(0.03, 0.56, 0.44, darkWoodFurnMat, 4.02, 1.52, art.z);
    addFurn(0.035, 0.46, 0.34, new THREE.MeshStandardMaterial({ color: art.col, roughness: 0.7 }), 4.015, 1.52, art.z);
  });

  // Living-room artwork (2 large photo-replaceable framed paintings) and warm Christmas garland behind the sofa.
  const livingArtFrameMat = new THREE.MeshStandardMaterial({ color: 0x3b2b20, roughness: 0.72 });
  const makeDefaultArtTex = (bg1, bg2, hillCol) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 320;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 320);
    g.addColorStop(0, bg1);
    g.addColorStop(1, bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = hillCol;
    ctx.beginPath();
    ctx.moveTo(0, 240);
    ctx.lineTo(80, 145);
    ctx.lineTo(175, 210);
    ctx.lineTo(256, 155);
    ctx.lineTo(256, 320);
    ctx.lineTo(0, 320);
    ctx.closePath();
    ctx.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const livingArtMats = [
    new THREE.MeshStandardMaterial({ map: makeDefaultArtTex('#8da6a1', '#e8dfd1', '#4a6b5e'), roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ map: makeDefaultArtTex('#d5a36c', '#f5e6cc', '#526b7b'), roughness: 0.82 })
  ];
  [5.85, 7.10].forEach((x, i) => {
    const artGrp = new THREE.Group();
    artGrp.position.set(x, 1.78, 6.33);
    artGrp.add(makeBox(0.84, 0.96, 0.045, livingArtFrameMat, 0, 0, 0, false));
    artGrp.add(makeBox(0.72, 0.84, 0.014, livingArtMats[i], 0, 0, 0.025, false));
    otherRoomsGroup.add(artGrp);
    register(artGrp, `living_art_${i}`, `客廳掛畫 #${i + 1}`, '點擊可選擇自己的照片替換這幅客廳掛畫！');
  });
  const livingGarlandMat = new THREE.MeshStandardMaterial({ color: 0x1e5631, roughness: 0.85 });
  const livingBulbMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffc857, emissiveIntensity: 1.6 });
  const livingGarlandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.95, 2.22, 6.33), new THREE.Vector3(5.7, 2.02, 6.33),
    new THREE.Vector3(6.5, 2.12, 6.33), new THREE.Vector3(7.3, 2.02, 6.33),
    new THREE.Vector3(8.1, 2.22, 6.33)
  ]);
  otherRoomsGroup.add(new THREE.Mesh(new THREE.TubeGeometry(livingGarlandCurve, 36, 0.025, 8, false), livingGarlandMat));
  for (let i = 0; i < 22; i++) {
    const pt = livingGarlandCurve.getPoint(i / 21);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), livingBulbMat);
    bulb.position.copy(pt);
    bulb.position.y -= 0.045;
    otherRoomsGroup.add(bulb);
  }

  // 9) Bedroom 3 / Piano Study (x: 5.90..9.65, z: 2.45..6.25): Full 88-key upright piano wrapped in one clickable group!
  const pianoMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.18, metalness: 0.25 });
  const pianoGroup = new THREE.Group();
  const addPianoPart = (w, h, d, mat, x, y, z) => {
    const m = makeBox(w, h, d, mat, x, y, z, false);
    pianoGroup.add(m);
    return m;
  };
  addPianoPart(1.48, 1.24, 0.58, pianoMat, 8.15, 0.62, 2.86);        // Upright piano body
  addPianoPart(1.44, 0.12, 0.26, pianoMat, 8.15, 0.74, 3.22);        // Keybed
  // Full 88-key acoustic keyboard: 52 white keys (A0..C8) + 36 black keys!
  const pWhiteCount = 52;
  const pKeySpan = 1.32;
  const pKeyPitch = pKeySpan / pWhiteCount;
  const pStartX = 8.15 - pKeySpan / 2 + pKeyPitch / 2;
  const pianoWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.22 });
  for (let w = 0; w < pWhiteCount; w++) {
    const wx = pStartX + w * pKeyPitch;
    addPianoPart(pKeyPitch * 0.88, 0.024, 0.145, pianoWhiteMat, wx, 0.812, 3.245);
    const note = (w + 5) % 7;
    if (w < pWhiteCount - 1 && note !== 2 && note !== 6) {
      addPianoPart(pKeyPitch * 0.56, 0.028, 0.088, matteBlackMat, wx + pKeyPitch * 0.5, 0.834, 3.21);
    }
  }
  addPianoPart(1.36, 0.22, 0.035, pianoMat, 8.15, 1.02, 2.94); // Music desk
  addPianoPart(1.32, 0.025, 0.04, chromeMat, 8.15, 0.92, 3.04); // Key trim
  addPianoPart(0.08, 0.56, 0.1, pianoMat, 7.55, 0.29, 2.9);
  addPianoPart(0.08, 0.56, 0.1, pianoMat, 8.75, 0.29, 2.9);
  addPianoPart(0.52, 0.035, 0.08, chromeMat, 8.15, 0.09, 3.02); // Three pedals
  otherRoomsGroup.add(pianoGroup);
  register(pianoGroup, 'upright_piano', '88 鍵直立式鋼琴', '點擊打開互動鋼琴鍵盤開始彈奏！');
  // 4-Leg Piano Bench (upholstered cushion + wooden apron + 4 distinct corner legs)
  const benchGrp = new THREE.Group();
  benchGrp.position.set(8.15, 0, 3.68);
  benchGrp.add(makeBox(0.76, 0.07, 0.36, new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.65 }), 0, 0.46, 0, false));
  benchGrp.add(makeBox(0.72, 0.06, 0.32, pianoMat, 0, 0.40, 0, false));
  [[-0.32, -0.13], [0.32, -0.13], [-0.32, 0.13], [0.32, 0.13]].forEach(([lx, lz]) => {
    benchGrp.add(makeBox(0.045, 0.38, 0.045, pianoMat, lx, 0.19, lz, false));
  });
  otherRoomsGroup.add(benchGrp);
  seatMap.set('piano_bench', {
    seatPos: new THREE.Vector3(8.15, 0, 3.68),
    seatY: 0.5,
    facingY: Math.PI,
    label: '鋼琴房四腳鋼琴椅'
  });
  register(benchGrp, 'piano_bench', '鋼琴房四腳鋼琴椅', '點擊讓角色過來坐著彈 88 鍵鋼琴！');

  // Study Desk relocated to LEFT of Piano (x = 6.66, z = 2.86) + Clickable Study Chair!
  const pianoDeskGrp = new THREE.Group();
  pianoDeskGrp.position.set(6.66, 0, 2.86);
  pianoDeskGrp.add(makeBox(1.22, 0.05, 0.64, warmWoodFurnMat, 0, 0.74, 0, false));       // Desktop
  pianoDeskGrp.add(makeBox(0.36, 0.71, 0.58, warmWoodFurnMat, -0.42, 0.355, 0, false));  // Left drawer unit
  pianoDeskGrp.add(makeBox(0.045, 0.71, 0.045, warmWoodFurnMat, 0.56, 0.355, -0.27, false));
  pianoDeskGrp.add(makeBox(0.045, 0.71, 0.045, warmWoodFurnMat, 0.56, 0.355, 0.27, false));
  // Full monitor + keyboard + trackpad/mouse setup matching bedroom desk (clickable -> built-in Browser!)
  const pMonStand = makeBox(0.14, 0.16, 0.04, matteBlackMat, 0.04, 0.84, -0.18, false);
  const pMonFrame = makeBox(0.56, 0.34, 0.025, matteBlackMat, 0.04, 1.04, -0.17, false);
  const pMonScreen = makeBox(0.52, 0.30, 0.01, new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.45 }), 0.04, 1.04, -0.154, false);
  const pKeyboard = makeBox(0.34, 0.016, 0.12, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 }), 0.02, 0.774, 0.08, false);
  const pTrackpad = makeBox(0.12, 0.012, 0.09, chromeMat, 0.28, 0.772, 0.08, false);
  const pPcHit = new THREE.Group();
  pPcHit.add(pMonStand, pMonFrame, pMonScreen, pKeyboard, pTrackpad);
  pianoDeskGrp.add(pPcHit);
  register(pPcHit, 'piano_study_pc', '鋼琴房桌機電腦', '點擊開啟內建網頁瀏覽器！');
  otherRoomsGroup.add(pianoDeskGrp);
  // Piano Study Chair (in front of desk, clickable to sit!)
  const pChairGrp = new THREE.Group();
  pChairGrp.position.set(6.66, 0, 3.55);
  pChairGrp.add(makeBox(0.44, 0.06, 0.44, new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.78 }), 0, 0.45, 0, false));
  pChairGrp.add(makeBox(0.44, 0.46, 0.05, darkWoodFurnMat, 0, 0.69, 0.19, false));
  [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([lx, lz]) => {
    pChairGrp.add(makeBox(0.04, 0.43, 0.04, darkWoodFurnMat, lx, 0.215, lz, false));
  });
  otherRoomsGroup.add(pChairGrp);
  seatMap.set('piano_study_chair', {
    seatPos: new THREE.Vector3(6.66, 0, 3.55),
    seatY: 0.48,
    facingY: Math.PI,
    label: '鋼琴房書桌座椅'
  });
  register(pChairGrp, 'piano_study_chair', '鋼琴房書桌座椅', '點擊讓角色走過來坐上鋼琴房書桌座椅！');

  // Piano Room Window (2.48m wide, metal frame proud of wall to eliminate Z-fighting, NO shelves/curtains!)
  const pianoWinMetalMat = new THREE.MeshStandardMaterial({ color: 0x20252d, roughness: 0.32, metalness: 0.62 });
  const pianoWinGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4ecff,
    transparent: true,
    opacity: 0.38,
    roughness: 0.06,
    metalness: 0.3,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1
  });
  const pianoWinGroup = new THREE.Group();
  pianoWinGroup.position.set(9.65, 0, 4.35);
  // Outer metal frame (depth 0.165 proud of 0.14 wall -> ZERO Z-fighting flicker!)
  pianoWinGroup.add(makeBox(0.165, 0.055, 2.52, pianoWinMetalMat, 0, 0.82, 0, false));
  pianoWinGroup.add(makeBox(0.165, 0.055, 2.52, pianoWinMetalMat, 0, 2.27, 0, false));
  pianoWinGroup.add(makeBox(0.165, 1.45, 0.055, pianoWinMetalMat, 0, 1.545, -1.24, false));
  pianoWinGroup.add(makeBox(0.165, 1.45, 0.055, pianoWinMetalMat, 0, 1.545, 1.24, false));
  // Horizontal & vertical metal mullions
  pianoWinGroup.add(makeBox(0.08, 0.05, 2.44, pianoWinMetalMat, 0, 1.24, 0, false));
  pianoWinGroup.add(makeBox(0.08, 1.0, 0.04, pianoWinMetalMat, 0, 1.755, -0.41, false));
  pianoWinGroup.add(makeBox(0.08, 1.0, 0.04, pianoWinMetalMat, 0, 1.755, 0.41, false));
  const pianoGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 1.39), pianoWinGlassMat);
  pianoGlass.rotation.y = Math.PI / 2;
  pianoGlass.position.set(0.004, 1.545, 0);
  pianoWinGroup.add(pianoGlass);
  pianoWinGroup.userData.nonPickable = true;
  otherRoomsGroup.add(pianoWinGroup);

  // 10) Master Bedroom (x: 5.90..9.65, z: -2.28..2.45): Double bed + nightstands + TV console
  addFurn(1.95, 0.38, 1.82, warmWoodFurnMat, 8.55, 0.19, -0.2);
  addFurn(1.88, 0.18, 1.74, creamSofaMat, 8.55, 0.47, -0.2);
  addFurn(0.1, 1.05, 1.86, darkWoodFurnMat, 9.52, 0.525, -0.2); // Headboard
  addFurn(0.45, 0.48, 0.45, darkWoodFurnMat, 9.3, 0.24, -1.42); // Nightstand N
  addFurn(0.45, 0.48, 0.45, darkWoodFurnMat, 9.3, 0.24, 1.02);  // Nightstand S
  addFurn(0.42, 0.52, 1.6, darkWoodFurnMat, 6.2, 0.26, -0.2);   // TV console
  addFurn(0.05, 0.65, 1.1, matteBlackMat, 6.2, 0.88, -0.2);     // Master TV

  // 11) Bedroom 2 (x: -1.85..2.78, z: 2.57..6.25): Double bed + wardrobe + desk + matching 2.48m North window!
  addFurn(1.9, 0.36, 1.56, warmWoodFurnMat, -0.78, 0.18, 4.45);
  addFurn(1.82, 0.16, 1.48, new THREE.MeshStandardMaterial({ color: 0xc9d6df, roughness: 0.88 }), -0.78, 0.44, 4.45);
  addFurn(1.65, 2.08, 0.58, warmWoodFurnMat, 1.55, 1.04, 2.95); // Wardrobe against east wall
  addFurn(1.25, 0.74, 0.6, warmWoodFurnMat, 0.85, 0.37, 5.86);  // Study desk against west wall
  // Bedroom 2 North Window (x = -1.85, z = 4.41, matching our bedroom window!)
  const bed2WinGroup = new THREE.Group();
  bed2WinGroup.position.set(-1.85, 0, 4.41);
  const bed2OuterBeigeMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb9, roughness: 0.68 });
  const bed2DualMat = [pianoWinMetalMat, bed2OuterBeigeMat, pianoWinMetalMat, pianoWinMetalMat, pianoWinMetalMat, pianoWinMetalMat];
  bed2WinGroup.add(makeBox(0.165, 0.055, 2.52, bed2DualMat, 0, 0.82, 0, false));
  bed2WinGroup.add(makeBox(0.165, 0.055, 2.52, bed2DualMat, 0, 2.27, 0, false));
  bed2WinGroup.add(makeBox(0.165, 1.45, 0.055, bed2DualMat, 0, 1.545, -1.24, false));
  bed2WinGroup.add(makeBox(0.165, 1.45, 0.055, bed2DualMat, 0, 1.545, 1.24, false));
  bed2WinGroup.add(makeBox(0.08, 0.05, 2.44, pianoWinMetalMat, 0, 1.24, 0, false));
  bed2WinGroup.add(makeBox(0.08, 1.0, 0.04, pianoWinMetalMat, 0, 1.755, 0.41, false));
  const bed2Glass = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 1.39), pianoWinGlassMat);
  bed2Glass.rotation.y = Math.PI / 2;
  bed2Glass.position.set(0.004, 1.545, 0);
  bed2WinGroup.add(bed2Glass);
  bed2WinGroup.userData.nonPickable = true;
  otherRoomsGroup.add(bed2WinGroup);

  // ── OTHER ROOMS' CHRISTMAS DECORATIONS (Toggleable separately!) ────────
  // Unique holiday items different from our room: Snowman, Gingerbread House, Candy Canes & Wreath
  const otherXmasGroup = new THREE.Group();
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
  const xmasRedMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.55 });
  const xmasGoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.5 });
  const gingerMat = new THREE.MeshStandardMaterial({ color: 0x9c5a2c, roughness: 0.8 });

  // (a) Interactive Entrance / Living Room Snowman beside TV console (x: 8.1, z: 9.75)
  const snowman = new THREE.Group();
  snowman.position.set(6.85, 0, 9.85);
  const sb1 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 14), snowMat);
  sb1.position.y = 0.3;
  const sb2 = new THREE.Mesh(new THREE.SphereGeometry(0.23, 16, 14), snowMat);
  sb2.position.y = 0.74;
  const sb3 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 14), snowMat);
  sb3.position.y = 1.08;
  const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 10), new THREE.MeshStandardMaterial({ color: 0xf97316 }));
  carrot.rotation.x = -Math.PI / 2;
  carrot.position.set(0, 1.08, -0.18);
  const smHatGrp = new THREE.Group();
  smHatGrp.position.y = 1.23;
  const topHatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 16), matteBlackMat);
  const topHatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 16), matteBlackMat);
  topHatTop.position.y = 0.10;
  smHatGrp.add(topHatBrim, topHatTop);
  const smScarf = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 16), xmasRedMat);
  smScarf.rotation.x = Math.PI / 2;
  smScarf.position.y = 0.94;
  snowman.add(sb1, sb2, sb3, carrot, smHatGrp, smScarf);
  otherXmasGroup.add(snowman);
  let snowmanBounce = 0;
  register(snowman, 'entrance_snowman', '門口歡迎雪人', '點擊雪人會開心地跳起來脫帽轉圈跟你打招呼！', () => {
    snowmanBounce = 1.1;
  });

  // Shared detailed Christmas Wreath builder (pine needle tufts + berry clusters + ornaments + bow)
  const createDetailedWreath = (scale = 1.0) => {
    const wg = new THREE.Group();
    const pineDarkMat = new THREE.MeshStandardMaterial({ color: 0x164a28, roughness: 0.88 });
    const pineMidMat = new THREE.MeshStandardMaterial({ color: 0x226b38, roughness: 0.84 });
    const pineTipMat = new THREE.MeshStandardMaterial({ color: 0x388e4c, roughness: 0.8 });
    const berryMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25, metalness: 0.12 });
    const goldOrnMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.72 });
    const silverOrnMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.78 });
    const pineConeMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 });
    const bowMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 });

    const core = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.032, 10, 24), pineDarkMat);
    core.rotation.y = Math.PI / 2;
    wg.add(core);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = 0.15 + (i % 3 - 1) * 0.014;
      const sprig = new THREE.Mesh(
        new THREE.ConeGeometry(0.024, 0.072, 5),
        i % 3 === 0 ? pineTipMat : i % 2 === 0 ? pineMidMat : pineDarkMat
      );
      sprig.position.set((i % 2 === 0 ? -0.012 : -0.024), Math.sin(a) * r, Math.cos(a) * r);
      sprig.rotation.set(a + Math.PI * 0.42, (i % 3 - 1) * 0.25, -0.35);
      wg.add(sprig);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.18;
      const r = 0.155;
      const py = Math.sin(a) * r;
      const pz = Math.cos(a) * r;
      if (i % 2 === 0) {
        for (let bIdx = 0; bIdx < 3; bIdx++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), berryMat);
          b.position.set(-0.034, py + (bIdx === 0 ? 0.012 : -0.008), pz + (bIdx - 1) * 0.014);
          wg.add(b);
        }
      } else {
        const bauble = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), i % 4 === 1 ? goldOrnMat : silverOrnMat);
        bauble.position.set(-0.036, py, pz);
        wg.add(bauble);
      }
      if (i % 3 === 0) {
        const pc = new THREE.Mesh(new THREE.DodecahedronGeometry(0.018, 0), pineConeMat);
        pc.scale.set(0.8, 1.25, 0.8);
        pc.position.set(-0.032, Math.sin(a + 0.28) * 0.148, Math.cos(a + 0.28) * 0.148);
        wg.add(pc);
      }
    }
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), bowMat);
    bowKnot.position.set(-0.038, -0.155, 0);
    const bowLoopL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.04, 0.068), bowMat);
    bowLoopL.position.set(-0.036, -0.152, -0.045);
    bowLoopL.rotation.x = 0.28;
    const bowLoopR = bowLoopL.clone();
    bowLoopR.position.z = 0.045;
    bowLoopR.rotation.x = -0.28;
    const bowTailL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.088, 0.024), bowMat);
    bowTailL.position.set(-0.035, -0.205, -0.024);
    bowTailL.rotation.x = -0.22;
    const bowTailR = bowTailL.clone();
    bowTailR.position.z = 0.024;
    bowTailR.rotation.x = 0.22;
    wg.add(bowKnot, bowLoopL, bowLoopR, bowTailL, bowTailR);
    wg.scale.setScalar(scale);
    return wg;
  };

  // (b) Dining Table Centerpiece: Gingerbread House (x: 1.85, y: 0.78, z: 8.45)
  const gHouse = new THREE.Group();
  gHouse.position.set(1.85, 0.78, 8.45);
  gHouse.add(makeBox(0.34, 0.24, 0.28, gingerMat, 0, 0.12, 0, false));
  const gRoofL = makeBox(0.24, 0.03, 0.32, snowMat, -0.1, 0.29, 0, false);
  gRoofL.rotation.z = 0.58;
  const gRoofR = makeBox(0.24, 0.03, 0.32, snowMat, 0.1, 0.29, 0, false);
  gRoofR.rotation.z = -0.58;
  const gWin = makeBox(0.08, 0.08, 0.02, new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.4 }), 0, 0.13, 0.142, false);
  const gDoor = makeBox(0.07, 0.12, 0.02, xmasRedMat, 0.09, 0.06, 0.142, false);
  gHouse.add(gRoofL, gRoofR, gWin, gDoor);
  // Colorful gumdrop candies along roof ridge
  [0xef4444, 0x22c55e, 0x3b82f6, 0xfacc15].forEach((c, ci) => {
    const candy = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }));
    candy.position.set(0, 0.35, -0.11 + ci * 0.075);
    gHouse.add(candy);
  });
  otherXmasGroup.add(gHouse);

  // (c) Front Balcony Illuminated Candy Canes
  [6.95, 8.05, 9.25].forEach((cz) => {
    const cane = new THREE.Group();
    cane.position.set(10.55, 0, cz);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 10), xmasRedMat);
    stem.position.y = 0.36;
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 8, 14, Math.PI), snowMat);
    hook.position.set(0.08, 0.72, 0);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.12, 10), snowMat);
    stripe.position.y = 0.48;
    cane.add(stem, hook, stripe);
    otherXmasGroup.add(cane);
  });

  // (d) Living Room TV Wall Detailed Pine Wreath (matches Bedroom Door Wreath!)
  const tvWreath = createDetailedWreath(1.45);
  tvWreath.position.set(5.8, 1.85, 10.30);
  tvWreath.rotation.y = -Math.PI / 2; // local -X front faces world -Z toward living room sofa
  otherXmasGroup.add(tvWreath);
  otherRoomsGroup.add(otherXmasGroup);

  otherRoomsGroup.visible = true;
  roomGroup.add(otherRoomsGroup);

  // Entryway Door (Rotated 90° at the east end of small entryway, x = +2.74, hinged at z = +2.48 so 90° swing clears westPartitionW with ZERO clipping!)
  const doorCutawayMat = new THREE.MeshStandardMaterial({
    color: 0x4a3525,
    roughness: 0.55,
    transparent: true,
    opacity: 0.74
  });
  const doorPivot = new THREE.Group();
  doorPivot.position.set(2.74, 0, 2.48);
  const doorPanel = makeBox(0.06, 2.15, 0.92, doorCutawayMat, 0, 1.08, -0.46, true);
  const plateIn = makeBox(0.015, 0.16, 0.05, chromeMat, -0.036, 1.02, -0.8, false);
  const leverIn = makeBox(0.035, 0.022, 0.11, chromeMat, -0.055, 1.04, -0.75, false);
  const plateOut = makeBox(0.015, 0.16, 0.05, chromeMat, 0.036, 1.02, -0.8, false);
  const leverOut = makeBox(0.035, 0.022, 0.11, chromeMat, 0.055, 1.04, -0.75, false);
  const doorHandleHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.34, 0.30),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  doorHandleHitbox.position.set(0, 1.02, -0.78);
  doorPivot.add(doorHandleHitbox);
  // Detailed Pine-Needle Christmas Wreath on Door
  const wreathGroup = new THREE.Group();
  wreathGroup.position.set(-0.055, 1.5, -0.46);
  const pineDarkMat = new THREE.MeshStandardMaterial({ color: 0x144525, roughness: 0.9 });
  const pineMidMat = new THREE.MeshStandardMaterial({ color: 0x1f6236, roughness: 0.86 });
  const pineLightMat = new THREE.MeshStandardMaterial({ color: 0x2e7d47, roughness: 0.82 });
  const berryRedMat = new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.3, metalness: 0.1 });
  const goldOrnMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.2, metalness: 0.82 });
  const silverOrnMat = new THREE.MeshStandardMaterial({ color: 0xe5edf5, roughness: 0.22, metalness: 0.85 });
  const coneBrownMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.88 });
  const wreathCore = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.032, 10, 24), pineDarkMat);
  wreathCore.rotation.y = Math.PI / 2;
  wreathGroup.add(wreathCore);
  // 28 layered pine needle tufts around the wreath for organic pine texture
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2;
    const r = 0.155 + (i % 3 - 1) * 0.015;
    const tuftMat = i % 3 === 0 ? pineDarkMat : i % 3 === 1 ? pineMidMat : pineLightMat;
    const sprig = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.078, 6), tuftMat);
    sprig.position.set(-0.012 - (i % 2) * 0.008, Math.sin(ang) * r, Math.cos(ang) * r);
    sprig.rotation.x = -ang + Math.PI * 0.35;
    sprig.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.42;
    wreathGroup.add(sprig);
  }
  // Red berries, gold/silver mini ornaments & mini pinecones
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + 0.18;
    const r = 0.155;
    const py = Math.sin(ang) * r;
    const pz = Math.cos(ang) * r;
    if (i % 3 === 0) {
      // Cluster of 3 bright red berries
      [[-0.01, 0], [0.012, 0.01], [0.008, -0.012]].forEach(([dy, dz]) => {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), berryRedMat);
        b.position.set(-0.036, py + dy, pz + dz);
        wreathGroup.add(b);
      });
    } else if (i % 3 === 1) {
      const bauble = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 10), i % 2 === 0 ? goldOrnMat : silverOrnMat);
      bauble.position.set(-0.036, py, pz);
      wreathGroup.add(bauble);
    } else {
      const pinecone = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.036, 7), coneBrownMat);
      pinecone.position.set(-0.034, py, pz);
      pinecone.rotation.z = Math.PI / 2;
      wreathGroup.add(pinecone);
    }
  }
  // Layered red ribbon bow with knot & two hanging tails at bottom
  const bowMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.48 });
  const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), bowMat);
  bowKnot.position.set(-0.04, -0.155, 0);
  const bowLoopL = makeBox(0.018, 0.042, 0.068, bowMat, -0.038, -0.15, -0.042, false);
  bowLoopL.rotation.x = 0.35;
  const bowLoopR = makeBox(0.018, 0.042, 0.068, bowMat, -0.038, -0.15, 0.042, false);
  bowLoopR.rotation.x = -0.35;
  const bowTailL = makeBox(0.012, 0.085, 0.024, bowMat, -0.038, -0.205, -0.024, false);
  bowTailL.rotation.x = -0.22;
  const bowTailR = makeBox(0.012, 0.085, 0.024, bowMat, -0.038, -0.205, 0.024, false);
  bowTailR.rotation.x = 0.22;
  wreathGroup.add(bowKnot, bowLoopL, bowLoopR, bowTailL, bowTailR);
  doorPivot.add(doorPanel, plateIn, leverIn, plateOut, leverOut, wreathGroup);
  roomGroup.add(doorPivot);
  // South cutaway low wall spanning main room + small entryway
  roomGroup.add(makeBox(4.75, 0.14, 0.12, whiteWallMat, 0.465, 0.07, 2.55));
  let doorOpenTarget = 0;
  let doorOpenAngle = 0;
  const entryDoorState = { id: 'door', title: '玄關房門', pivot: doorPivot, panel: doorPanel, width: 0.92, isOpen: () => Math.abs(doorOpenTarget) > 0.05 };
  doorStateMap.set('door', entryDoorState);
  collisionDoorMeshes.push(doorPanel);
  register(doorPivot, 'door', '玄關房門', '位於小玄關轉 90 度處，點擊門板或門把可向內推開 90 度／關上房門！', () => {
    doorOpenTarget = doorOpenTarget === 0 ? Math.PI * 0.5 : 0;
  });

  // ── 3. BEDROOM WINDOW (SHRUNK 10% EACH SIDE: z: -1.24..+1.24, WIDTH 2.48m) + ROMAN SHADE ──
  const winFrameMat = new THREE.MeshStandardMaterial({ color: 0xe6d453, roughness: 0.48 });
  const winOuterBeigeMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb8, roughness: 0.72 });
  // BoxGeometry face order: [+X(interior), -X(exterior), +Y, -Y, +Z, -Z] -> exterior face is beige matching tiles!
  const winDualMat = [winFrameMat, winOuterBeigeMat, winFrameMat, winFrameMat, winFrameMat, winFrameMat];
  const aluWinMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.32, metalness: 0.62 });
  // Outer frame (2.52m wide, centered at z = 0.0) — proud of 0.14m wall to prevent Z-fighting flicker
  roomGroup.add(makeBox(0.165, 0.05, 2.52, winDualMat, -1.85, 0.82, 0.0));
  roomGroup.add(makeBox(0.165, 0.05, 2.52, winDualMat, -1.85, 2.27, 0.0));
  roomGroup.add(makeBox(0.163, 1.45, 0.05, winDualMat, -1.85, 1.545, -1.24));
  roomGroup.add(makeBox(0.163, 1.45, 0.05, winDualMat, -1.85, 1.545, 1.24));
  // Inner black aluminum frame: horizontal middle bar + ONLY the right-side (outside view +Z) vertical mullion
  // (Upper-left vertical mullion as viewed from outside at -Z is removed!)
  roomGroup.add(makeBox(0.082, 0.06, 2.44, aluWinMat, -1.85, 1.24, 0.0));
  roomGroup.add(makeBox(0.08, 1.0, 0.04, aluWinMat, -1.85, 1.755, 0.41));

  // Reflective window glass material (clear specular reflection + subtle diagonal glass sheen)
  const reflectiveGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4ecff,
    transparent: true,
    opacity: 0.42,
    roughness: 0.04,
    metalness: 0.35,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const glassSheenMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const addGlassSheen = (parent, w, h, xOff = 0.008) => {
    const s1 = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.16, w * 0.22), h * 0.82), glassSheenMat);
    s1.rotation.y = Math.PI / 2;
    s1.rotation.x = 0.26;
    s1.position.set(xOff, 0, -w * 0.15);
    const s2 = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.08, w * 0.12), h * 0.72), glassSheenMat);
    s2.rotation.y = Math.PI / 2;
    s2.rotation.x = 0.26;
    s2.position.set(xOff, 0, w * 0.12);
    parent.add(s1, s2);
  };

  // Fixed lower glass pane (y: 0.84..1.21, z: -1.22..+1.22)
  const fixedLowerGlass = new THREE.Group();
  fixedLowerGlass.position.set(-1.855, 1.03, 0.0);
  const flMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.44, 0.38), reflectiveGlassMat);
  flMesh.rotation.y = Math.PI / 2;
  fixedLowerGlass.add(flMesh);
  addGlassSheen(fixedLowerGlass, 2.44, 0.38, -0.008);
  roomGroup.add(fixedLowerGlass);

  // Fixed upper-left glass pane (viewed from outside: -Z side, z: -1.22..+0.41, y: 1.27..2.24)
  const fixedUpperLeftGlass = new THREE.Group();
  fixedUpperLeftGlass.position.set(-1.855, 1.755, -0.405);
  const fulMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.63, 0.98), reflectiveGlassMat);
  fulMesh.rotation.y = Math.PI / 2;
  fixedUpperLeftGlass.add(fulMesh);
  addGlassSheen(fixedUpperLeftGlass, 1.63, 0.98, -0.008);
  roomGroup.add(fixedUpperLeftGlass);

  // Interactive sliding upper-right corner glass sash (viewed from outside: +Z side, z: +0.41..+1.22 -> slides LEFT to -Z!)
  const slidingWinSash = new THREE.Group();
  const sashBaseZ = 0.815;
  slidingWinSash.position.set(-1.825, 1.755, sashBaseZ);
  const sashGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.81, 0.96), reflectiveGlassMat);
  sashGlass.rotation.y = Math.PI / 2;
  slidingWinSash.add(sashGlass);
  addGlassSheen(slidingWinSash, 0.81, 0.96, -0.008);
  // Thin black aluminum perimeter frame around sliding sash + handle
  slidingWinSash.add(makeBox(0.036, 0.032, 0.83, aluWinMat, 0, 0.48, 0, false));
  slidingWinSash.add(makeBox(0.036, 0.032, 0.83, aluWinMat, 0, -0.48, 0, false));
  slidingWinSash.add(makeBox(0.036, 0.98, 0.032, aluWinMat, 0, 0, -0.405, false));
  slidingWinSash.add(makeBox(0.036, 0.98, 0.032, aluWinMat, 0, 0, 0.405, false));
  slidingWinSash.add(makeBox(0.028, 0.11, 0.022, chromeMat, 0.026, -0.06, -0.36, false));
  roomGroup.add(slidingWinSash);
  const winSashState = {
    id: 'room_window_sash',
    title: '房間推拉窗',
    grp: slidingWinSash,
    baseZ: sashBaseZ,
    offset: 0,
    target: 0,
    isOpen: () => Math.abs(winSashState.target) > 0.05
  };
  animatedSliders.push(winSashState);
  register(slidingWinSash, 'room_window_sash', '房間推拉窗（右上格）', '點擊可將窗戶往左推開通風，再點一次關上！', () => {
    winSashState.target = winSashState.target === 0 ? -0.76 : 0;
  });

  // Roman Shade (5 folding pleats strictly inside 2.42m window opening — ZERO clipping when headboard cabinet opens!)
  const romanGroup = new THREE.Group();
  romanGroup.position.set(-1.77, 2.24, 0.0);
  const pleatCount = 5;
  const pleatHeight = 0.27;
  const pleats = [];
  for (let i = 0; i < pleatCount; i++) {
    const pleatGeo = new THREE.BoxGeometry(0.022, pleatHeight, 2.42);
    const uv = pleatGeo.attributes.uv;
    const vTop = 1 - i / pleatCount;
    const vBot = 1 - (i + 1) / pleatCount;
    for (let k = 0; k < uv.count; k++) {
      uv.setY(k, uv.getY(k) > 0.5 ? vTop : vBot);
    }
    const pleat = new THREE.Mesh(pleatGeo, new THREE.MeshStandardMaterial({ map: tex.curtainTex, roughness: 0.88 }));
    pleat.castShadow = true;
    romanGroup.add(pleat);
    pleats.push(pleat);
  }
  roomGroup.add(romanGroup);

  let romanOpenTarget = 0;
  let romanOpenProgress = 0;
  register(romanGroup, 'curtain', '圓點羅馬簾', '點擊緩慢一摺一摺收起或放下羅馬簾，看窗外對面大樓與下雪！', () => {
    romanOpenTarget = romanOpenTarget === 0 ? 1 : 0;
  });

  // ── 4. UNIFIED FOOT-OF-BED CABINET: WARDROBE FACING BED (-Z) + DISPLAY CABINET FACING DOOR (+X) ──
  const legoSwBoxMat = [
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ map: tex.legoStarWarsTex, roughness: 0.42 }),
    new THREE.MeshStandardMaterial({ map: tex.legoStarWarsTex, roughness: 0.42 })
  ];
  const legoClassicBoxMat = [
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ map: tex.legoClassicTex, roughness: 0.42 }),
    new THREE.MeshStandardMaterial({ map: tex.legoClassicTex, roughness: 0.42 })
  ];
  const legoBlueBoxMat = [
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ map: tex.legoBlueBoxTex, roughness: 0.42 }),
    new THREE.MeshStandardMaterial({ map: tex.legoBlueBoxTex, roughness: 0.42 })
  ];

  // Unified foot-of-bed block moved south to SW corner (old guitar spot): x: [-1.79..-0.63], z: [+1.64..+2.50], h: 2.18
  // (A) Left section (x: -1.79..-1.07): Hollow recessed full-height wardrobe facing bed (-Z) with paneled doors + real interior structure!
  const bedWardrobeGrp = new THREE.Group();
  const wdDarkMat = new THREE.MeshStandardMaterial({ color: 0xb0895e, roughness: 0.65 });
  const bedWardrobeBack = makeBox(0.72, 2.18, 0.04, woodMat, -1.43, 1.09, 2.48);
  const bedWardrobeSideL = makeBox(0.04, 2.18, 0.84, woodMat, -1.77, 1.09, 2.08);
  const bedWardrobeSideR = makeBox(0.04, 2.18, 0.84, woodMat, -1.09, 1.09, 2.08);
  const bedWardrobeTop = makeBox(0.72, 0.04, 0.84, woodMat, -1.43, 2.16, 2.08);
  const bedWardrobeBot = makeBox(0.72, 0.06, 0.84, woodMat, -1.43, 0.03, 2.08);
  // Interior compartments: upper shelf (y=1.74), mid shelf (y=0.78), lower drawer front (y=0.06..0.44)
  bedWardrobeGrp.add(
    bedWardrobeBack,
    bedWardrobeSideL,
    bedWardrobeSideR,
    bedWardrobeTop,
    bedWardrobeBot,
    makeBox(0.66, 0.03, 0.78, wdDarkMat, -1.43, 1.74, 2.08, false), // Upper storage shelf
    makeBox(0.66, 0.03, 0.78, wdDarkMat, -1.43, 0.78, 2.08, false), // Lower compartment top
    makeBox(0.64, 0.34, 0.74, wdDarkMat, -1.43, 0.24, 2.10, false), // Bottom inner drawer block
    makeBox(0.18, 0.02, 0.02, chromeMat, -1.43, 0.30, 1.72, false), // Drawer handle
    makeBox(0.28, 0.16, 0.36, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 }), -1.56, 1.84, 2.12, false), // Folded blanket/box on top shelf
    makeBox(0.24, 0.14, 0.34, new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 }), -1.26, 1.83, 2.12, false), // Storage bin
    makeBox(0.26, 0.12, 0.32, new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78 }), -1.43, 0.50, 2.08, false) // Folded stack on lower shelf
  );
  // Chrome hanging rod + 4 hanging garments inside wardrobe
  const wdRod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.64, 12), chromeMat);
  wdRod.rotation.z = Math.PI / 2;
  wdRod.position.set(-1.43, 1.62, 2.06);
  bedWardrobeGrp.add(wdRod);
  [0x334155, 0xf8fafc, 0x1e3a8a, 0xd6c7b2].forEach((col, i) => {
    const gMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 });
    const gx = -1.64 + i * 0.14;
    bedWardrobeGrp.add(makeBox(0.08, 0.66, 0.44, gMat, gx, 1.26, 2.06, false));
  });
  roomGroup.add(bedWardrobeGrp);
  stickerTargets.push(bedWardrobeSideL);

  const decorateWardrobeDoor = (doorState, sideSign) => {
    if (!doorState?.panel) return;
    // Recessed panel trim + vertical handle on front face (-Z local face)
    const trimL = makeBox(0.27, 0.88, 0.015, wdDarkMat, 0, 0.44, -0.025, false);
    const trimU = makeBox(0.27, 0.88, 0.015, wdDarkMat, 0, -0.46, -0.025, false);
    const handle = makeBox(0.018, 0.16, 0.024, chromeMat, sideSign * 0.11, -0.02, -0.032, false);
    doorState.panel.add(trimL, trimU, handle);
  };
  const wdDoorL = addInteractiveDoor(roomGroup, {
    id: 'door_wardrobe_l',
    title: '床尾衣櫃左門',
    hingeX: -1.78,
    hingeZ: 1.65,
    width: 0.35,
    dirX: 1,
    dirZ: 0,
    openAngle: Math.PI * 0.42,
    mat: woodMat,
    height: 2.14
  });
  decorateWardrobeDoor(wdDoorL, 1);
  const wdDoorR = addInteractiveDoor(roomGroup, {
    id: 'door_wardrobe_r',
    title: '床尾衣櫃右門',
    hingeX: -1.08,
    hingeZ: 1.65,
    width: 0.35,
    dirX: -1,
    dirZ: 0,
    openAngle: -Math.PI * 0.42,
    mat: woodMat,
    height: 2.14
  });
  decorateWardrobeDoor(wdDoorR, -1);

  // (B) Right section (x: -1.07..-0.63): Integrated 4-tier display cabinet facing door (+X)
  // Detailed 3D reconstruction per user reference photo (4 tiers + hanging black backpack on right exterior)
  const frontShelfGroup = new THREE.Group();
  frontShelfGroup.position.set(-0.85, 0, 2.06);
  frontShelfGroup.rotation.y = Math.PI / 2; // local +Z faces world +X (toward entryway door)
  const frontCabLow = makeBox(0.88, 0.82, 0.44, woodMat, 0, 0.41, 0);
  const frontShelfSideL = makeBox(0.04, 1.74, 0.44, woodMat, -0.42, 1.69, 0);
  const frontShelfSideR = makeBox(0.04, 1.74, 0.44, woodMat, 0.42, 1.69, 0);
  frontShelfGroup.add(frontCabLow, frontShelfSideL, frontShelfSideR);
  frontShelfGroup.add(makeBox(0.88, 0.04, 0.44, woodMat, 0, 2.54, 0));   // Top cap (4th tier roof)
  frontShelfGroup.add(makeBox(0.88, 1.74, 0.03, woodMat, 0, 1.69, -0.21)); // Clean wood back panel
  frontShelfGroup.add(makeBox(0.8, 0.03, 0.42, woodMat, 0, 1.24, 0));    // Tier 1/2 divider
  frontShelfGroup.add(makeBox(0.8, 0.03, 0.42, woodMat, 0, 1.66, 0));    // Tier 2/3 divider
  frontShelfGroup.add(makeBox(0.8, 0.03, 0.42, woodMat, 0, 2.1, 0));     // Tier 3/4 divider

  // Compact procedural printed-card/box texture helper for crisp 3D labels
  const makePrintedMat = (w, h, drawFn, roughness = 0.65) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    drawFn(ctx, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness });
  };
  const makeFrontLabeledBox = (bw, bh, bd, baseMat, frontMat, x, y, z) => {
    const mats = [baseMat, baseMat, baseMat, baseMat, frontMat, baseMat];
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mats);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  const darkBoxMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.52 });
  const kraftMat = new THREE.MeshStandardMaterial({ color: 0xb69268, roughness: 0.86 });
  const whiteBinMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.42 });
  const kirbyPinkMat = new THREE.MeshStandardMaterial({ color: 0xf9a8c9, roughness: 0.72 });
  const kirbyFootMat = new THREE.MeshStandardMaterial({ color: 0xd93860, roughness: 0.65 });

  // ── TIER 4 (Top, y: 2.115..2.52): Stacked Black Bandai Star Wars Model Boxes + Bent White Backing Board
  const bentBoard = makeBox(0.62, 0.012, 0.26, new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 }), 0.04, 2.49, -0.04, false);
  bentBoard.rotation.z = 0.05;
  frontShelfGroup.add(bentBoard);
  const swTitles = [
    { name: 'KYLO REN', accent: '#ef4444' },
    { name: 'CAPTAIN PHASMA', accent: '#cbd5e1' },
    { name: 'BB-8 & R2-D2', accent: '#f59e0b' },
    { name: 'FIRST ORDER STORMTROOPER', accent: '#e2e8f0' }
  ];
  swTitles.forEach((sw, idx) => {
    const fMat = makePrintedMat(256, 96, (ctx, w, h) => {
      ctx.fillStyle = '#14171d';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#262b36';
      ctx.fillRect(w * 0.56, 6, w * 0.4, h - 12);
      ctx.fillStyle = sw.accent;
      ctx.beginPath();
      ctx.arc(w * 0.76, h * 0.5, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('STAR WARS', 10, 24);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(sw.name.slice(0, 17), 10, 56);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(w - 28, h - 22, 20, 14);
    }, 0.45);
    frontShelfGroup.add(makeFrontLabeledBox(0.3, 0.088, 0.21, darkBoxMat, fMat, 0.0, 2.16 + idx * 0.089, 0.02));
  });
  // Two small Star Wars mini boxes on very top of left stack
  frontShelfGroup.add(makeBox(0.14, 0.036, 0.16, darkBoxMat, -0.07, 2.495, 0.01, false));
  frontShelfGroup.add(makeBox(0.14, 0.036, 0.16, darkBoxMat, 0.08, 2.495, 0.01, false));
  // Right column of 5 smaller Bandai Star Wars vehicle boxes + 2 vertical boxes on far right
  for (let i = 0; i < 5; i++) {
    const smMat = makePrintedMat(128, 48, (ctx, w, h) => {
      ctx.fillStyle = '#181c24';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('STAR WARS', 8, 22);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(8, 30, 54, 4);
    }, 0.48);
    frontShelfGroup.add(makeFrontLabeledBox(0.145, 0.058, 0.19, darkBoxMat, smMat, 0.225, 2.145 + i * 0.059, 0.02));
  }
  frontShelfGroup.add(makeBox(0.06, 0.24, 0.18, darkBoxMat, 0.335, 2.235, 0.02));

  // ── TIER 3 (y: 1.675..2.085): NB MR530RC Shoebox + Translucent Bin, Books, Blue Bear, Red Books, Kirby + Hello Taiwan
  const nbFrontMat = makePrintedMat(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#3f454e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(14, 42, 118, 60);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('MR530RC', 22, 64);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('8.5', 22, 90);
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('NB', 174, 52);
  }, 0.72);
  const nbGreyMat = new THREE.MeshStandardMaterial({ color: 0x3f454e, roughness: 0.72 });
  frontShelfGroup.add(makeFrontLabeledBox(0.3, 0.145, 0.25, nbGreyMat, nbFrontMat, -0.23, 1.748, 0.04));
  // Translucent storage bin sitting on top of the NB shoebox
  const transBinMat = new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.35, transparent: true, opacity: 0.55 });
  frontShelfGroup.add(makeBox(0.28, 0.095, 0.21, transBinMat, -0.23, 1.87, 0.02, false));
  frontShelfGroup.add(makeBox(0.08, 0.06, 0.08, new THREE.MeshStandardMaterial({ color: 0x86efac }), -0.29, 1.855, 0.02, false));
  frontShelfGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), new THREE.MeshStandardMaterial({ color: 0xfb923c })).translateX(-0.18).translateY(1.855).translateZ(0.04));
  // Upright mixed books in middle
  [0xf1f5f9, 0x94a3b8, 0xe2e8f0, 0x475569, 0xfef3c7, 0x78350f, 0x1e293b].forEach((bcol, bi) => {
    const bh = 0.18 + (bi % 3) * 0.04;
    frontShelfGroup.add(makeBox(0.026, bh, 0.18, new THREE.MeshStandardMaterial({ color: bcol, roughness: 0.75 }), -0.05 + bi * 0.028, 1.675 + bh / 2, 0.0));
  });
  // Seated light-blue bear plushie
  const blueBearMat = new THREE.MeshStandardMaterial({ color: 0x89b4d8, roughness: 0.85 });
  const bearGrp = new THREE.Group();
  bearGrp.position.set(0.18, 1.85, -0.02);
  const bHead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), blueBearMat);
  bHead.position.y = 0.05;
  const bBody = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 12), blueBearMat);
  bBody.scale.set(1, 1.15, 0.9);
  const bEarL = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), blueBearMat);
  bEarL.position.set(-0.032, 0.082, 0);
  const bEarR = bEarL.clone();
  bEarR.position.x = 0.032;
  bearGrp.add(bHead, bBody, bEarL, bEarR);
  frontShelfGroup.add(bearGrp);
  // Red-spine books behind right side + pink Kirby mini card box on top
  const redSpineMat = new THREE.MeshStandardMaterial({ color: 0xb93848, roughness: 0.68 });
  for (let ri = 0; ri < 7; ri++) {
    frontShelfGroup.add(makeBox(0.02, 0.19, 0.14, redSpineMat, 0.23 + ri * 0.022, 1.77, -0.06, false));
  }
  frontShelfGroup.add(makeBox(0.09, 0.09, 0.04, kirbyPinkMat, 0.31, 1.91, -0.06, false));
  // Yellow "HELLO TAIWAN" mini box + round pink-white Kirby plushie in front right
  const taiwanMat = makePrintedMat(96, 128, (ctx, w, h) => {
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7c2d12';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('HELLO', 18, 36);
    ctx.fillText('TAIWAN', 14, 54);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(36, 70, 24, 42);
  }, 0.55);
  frontShelfGroup.add(makeFrontLabeledBox(0.075, 0.105, 0.065, new THREE.MeshStandardMaterial({ color: 0xfbbf24 }), taiwanMat, 0.19, 1.728, 0.08));
  const t3Kirby = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), new THREE.MeshStandardMaterial({ color: 0xfce7f3, roughness: 0.82 }));
  t3Kirby.scale.set(1.15, 0.92, 0.95);
  t3Kirby.position.set(0.31, 1.73, 0.09);
  frontShelfGroup.add(t3Kirby);

  // ── TIER 2 (y: 1.255..1.645): Kirby Cup, Yellow Can, Kirby Box + Plushies, Mini Figures, Purple Blind Boxes & Red BUSAN BADA Box
  // Left back: Kirby collector box + 2 mini plushies on top
  const kBoxFront = makePrintedMat(128, 160, (ctx, w, h) => {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.arc(w * 0.55, h * 0.48, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(16, 16, 36, 18);
  }, 0.55);
  frontShelfGroup.add(makeFrontLabeledBox(0.17, 0.21, 0.11, new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }), kBoxFront, -0.21, 1.36, -0.06));
  frontShelfGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), new THREE.MeshStandardMaterial({ color: 0xd6b89c })).translateX(-0.25).translateY(1.5).translateZ(-0.05));
  frontShelfGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), new THREE.MeshStandardMaterial({ color: 0xfde68a })).translateX(-0.17).translateY(1.505).translateZ(-0.05));
  // Far left front: Kirby transparent drink cup + yellow can
  const kCup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.12, 14), new THREE.MeshPhysicalMaterial({ color: 0xfbcfe8, transparent: true, opacity: 0.72, roughness: 0.18 }));
  kCup.position.set(-0.32, 1.315, 0.09);
  const kCan = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.125, 14), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.3 }));
  kCan.position.set(-0.26, 1.318, 0.03);
  frontShelfGroup.add(kCup, kCan);
  // Foreground mini Kirby & white bear figures across shelf
  [
    { x: -0.24, z: 0.11, r: 0.026, col: 0xf9a8c9 },
    { x: -0.17, z: 0.13, r: 0.024, col: 0xf472b6 },
    { x: -0.11, z: 0.11, r: 0.025, col: 0xfb7185 },
    { x: -0.05, z: 0.06, r: 0.038, col: 0xf8fafc }, // White round bear figure
    { x: 0.02, z: 0.12, r: 0.026, col: 0xf9a8c9 },
    { x: 0.08, z: 0.1, r: 0.024, col: 0xfda4af },
    { x: 0.13, z: 0.05, r: 0.026, col: 0xf1f5f9 }  // Standing white mini bear
  ].forEach((f) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(f.r, 12, 12), new THREE.MeshStandardMaterial({ color: f.col, roughness: 0.45 }));
    m.position.set(f.x, 1.255 + f.r, f.z);
    frontShelfGroup.add(m);
  });
  // Stacked pastel-purple Kirby blind boxes on right + pink Kirby ball + red BUSAN BADA box
  const blindBoxMat = new THREE.MeshStandardMaterial({ color: 0xc4b5fd, roughness: 0.55 });
  frontShelfGroup.add(makeBox(0.09, 0.085, 0.085, blindBoxMat, 0.21, 1.3, 0.02, false));
  frontShelfGroup.add(makeBox(0.09, 0.085, 0.085, new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.55 }), 0.21, 1.388, 0.02, false));
  frontShelfGroup.add(makeBox(0.13, 0.088, 0.1, blindBoxMat, 0.32, 1.3, 0.02, false));
  const kBall = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 14), kirbyPinkMat);
  kBall.position.set(0.33, 1.385, 0.03);
  const kBallFoot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), kirbyFootMat);
  kBallFoot.position.set(0.31, 1.35, 0.06);
  frontShelfGroup.add(kBall, kBallFoot);
  const busanMat = makePrintedMat(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#c83e3b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('BUSAN BADA', 12, 42);
  }, 0.55);
  frontShelfGroup.add(makeFrontLabeledBox(0.11, 0.052, 0.085, new THREE.MeshStandardMaterial({ color: 0xc83e3b }), busanMat, 0.32, 1.282, 0.13));

  // ── TIER 1 (Bottom, y: 0.835..1.225): Leaning Books/Music Sheets, White Cable Bucket, Open-Flap Kraft Box
  [0x1e293b, 0xf8fafc, 0x3b6e5c, 0xd4a373, 0x334155].forEach((bcol, bi) => {
    const bk = makeBox(0.018, 0.31, 0.24, new THREE.MeshStandardMaterial({ color: bcol, roughness: 0.72 }), -0.35 + bi * 0.024, 0.99, 0.02);
    bk.rotation.z = -0.14;
    frontShelfGroup.add(bk);
  });
  // White rounded-handle storage bucket with blue front sticker + 3D black tangled cables spilling out top
  const bucketFront = makePrintedMat(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f4f4f0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(36, 18, 56, 14); // Handle cutout
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(28, 52, 72, 34); // Blue product label
  }, 0.42);
  frontShelfGroup.add(makeFrontLabeledBox(0.21, 0.21, 0.22, whiteBinMat, bucketFront, -0.02, 0.94, 0.02));
  for (let ci = 0; ci < 5; ci++) {
    const cableLoop = new THREE.Mesh(new THREE.TorusGeometry(0.068 + (ci % 2) * 0.018, 0.006, 8, 18), matteBlackMat);
    cableLoop.position.set(-0.02 + (ci - 2) * 0.022, 1.07 + (ci % 2) * 0.02, 0.02 + (ci % 3 - 1) * 0.02);
    cableLoop.rotation.set(0.35 + ci * 0.25, ci * 0.55, 0.2);
    frontShelfGroup.add(cableLoop);
  }
  // Open-flap kraft cardboard box with bow graphic on front + dark items inside
  const kraftFront = makePrintedMat(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#b69268';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(20, 62);
    ctx.lineTo(108, 62);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(52, 52, 14, 8, -0.3, 0, Math.PI * 2);
    ctx.ellipse(76, 52, 14, 8, 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#451a03';
    ctx.fillRect(18, 92, 92, 16);
  }, 0.85);
  frontShelfGroup.add(makeFrontLabeledBox(0.23, 0.21, 0.23, kraftMat, kraftFront, 0.24, 0.94, 0.02));
  // Open front & side cardboard flaps + dark items peeking out
  const flapF = makeBox(0.23, 0.008, 0.09, kraftMat, 0.24, 1.05, 0.15, false);
  flapF.rotation.x = 0.45;
  const flapR = makeBox(0.09, 0.008, 0.23, kraftMat, 0.36, 1.05, 0.02, false);
  flapR.rotation.z = -0.38;
  frontShelfGroup.add(flapF, flapR, makeBox(0.18, 0.06, 0.16, matteBlackMat, 0.24, 1.05, 0.01, false));

  // ── CABINET RIGHT EXTERIOR SIDE: Hanging Black Backpack + Round White Plushie Charm
  const backpackGrp = new THREE.Group();
  backpackGrp.position.set(0.49, 1.38, 0.04);
  const bpMat = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.82 });
  const bpMain = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.46, 0.3), bpMat);
  bpMain.castShadow = true;
  const bpPocket = makeBox(0.05, 0.2, 0.24, bpMat, 0.07, -0.09, 0.0, false);
  const bpHook = makeBox(0.04, 0.04, 0.04, matteBlackMat, -0.04, 0.26, 0, false);
  const bpCharm = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 }));
  bpCharm.position.set(0.09, -0.17, 0.1);
  const bpCharmEar = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), bpMat);
  bpCharmEar.position.set(0.09, -0.135, 0.09);
  backpackGrp.add(bpMain, bpPocket, bpHook, bpCharm, bpCharmEar);
  frontShelfGroup.add(backpackGrp);

  roomGroup.add(frontShelfGroup);
  stickerTargets.push(frontCabLow, frontShelfSideL, frontShelfSideR);
  register(frontShelfGroup, 'front_shelf', '床尾整合櫃（面向門四層展示櫃）', '四層展示櫃：星戰模型盒、NB鞋盒與卡比公仔收藏、線材收納桶、外掛黑後背包！');

  // Extended Tatami Bed (fixed flush between headboard 6-hole cabinet at z=-1.61 and foot wardrobe at z=+1.65)
  const bedGroup = new THREE.Group();
  const bedLen = 3.24;
  const bedCenterZ = 0.02;
  const bedBase = makeBox(1.18, 0.28, bedLen, woodMat, -1.2, 0.14, bedCenterZ);
  bedBase.userData.nonPickable = true;
  bedGroup.add(bedBase);
  bedGroup.add(makeBox(1.14, 0.04, bedLen - 0.04, new THREE.MeshStandardMaterial({ map: tex.tatamiTex, roughness: 0.85 }), -1.2, 0.3, bedCenterZ));
  const mattress = makeBox(1.02, 0.08, bedLen - 0.12, new THREE.MeshStandardMaterial({ color: 0x455b46, roughness: 0.88 }), -1.24, 0.36, bedCenterZ);
  const pillow = makeBox(0.55, 0.09, 0.34, new THREE.MeshStandardMaterial({ color: 0x384b39, roughness: 0.85 }), -1.24, 0.44, -1.25);
  const pinkBlanket = makeBox(0.62, 0.075, 0.82, new THREE.MeshStandardMaterial({ color: 0xe6c3cc, roughness: 0.92 }), -1.24, 0.49, -0.42);
  bedGroup.add(mattress, pillow, pinkBlanket);

  // Spotted Seal Plushie
  const sealGroup = new THREE.Group();
  const sealBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 16), new THREE.MeshStandardMaterial({ map: tex.sealTex, roughness: 0.85 }));
  sealBody.scale.set(1.0, 0.78, 1.35);
  sealBody.castShadow = true;
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), eyeMat);
  eyeL.position.set(-0.055, 0.04, 0.21);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.055;
  sealGroup.add(sealBody, eyeL, eyeR);
  sealGroup.position.set(-1.18, 0.56, -0.22);
  sealGroup.rotation.y = 0.5;
  bedGroup.add(sealGroup);
  register(sealGroup, 'seal_plush', '圓滾滾海豹抱枕', '狂點 3 下會把海豹抱枕打飛喔！');

  // Jellycat Sage Dragon & Kirby Car Plush are loaded as GLB models onto bedGroup below!

  register(mattress, 'bed', '榻榻米墨綠床鋪', '點擊床鋪可以走過去躺下睡覺！');
  roomGroup.add(bedGroup);

  // ── 5. REAL DOWNLOADED FENDER STRATOCASTER GLB MODEL ───────────────────
  const guitarGroup = new THREE.Group();
  const standBaseL = makeBox(0.024, 0.02, 0.28, matteBlackMat, -0.1, -0.255, -0.01);
  const standBaseR = makeBox(0.024, 0.02, 0.28, matteBlackMat, 0.1, -0.255, -0.01);
  const standSpine = makeBox(0.03, 0.56, 0.025, matteBlackMat, 0, 0.02, -0.11);
  const standNeckYoke = makeBox(0.09, 0.02, 0.06, matteBlackMat, 0, 0.28, -0.06);
  guitarGroup.add(standBaseL, standBaseR, standSpine, standNeckYoke);

  // Recolor ONLY the guitar BODY (including dark sunburst sides, excluding pickguard/neck/headstock) into pastel light aqua blue (lighter than Switch Joy-Con blue)
  function recolorSunburstToAqua(texture, mesh, rootModel) {
    const img = texture?.image;
    if (!img || !img.width || !img.height) return;
    const w = img.width;
    const h = img.height;

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = w;
    maskCanvas.height = h;
    const mCtx = maskCanvas.getContext('2d');
    mCtx.fillStyle = '#000000';
    mCtx.fillRect(0, 0, w, h);

    const geo = mesh.geometry;
    const posAttr = geo?.attributes?.position;
    const uvAttr = geo?.attributes?.uv;
    if (posAttr && uvAttr) {
      rootModel.updateMatrixWorld(true);
      const toModelSpace = new THREE.Matrix4().copy(rootModel.matrixWorld).invert().multiply(mesh.matrixWorld);
      const idxAttr = geo.index;
      const triCount = idxAttr ? idxAttr.count / 3 : posAttr.count / 3;
      const tmp = new THREE.Vector3();
      let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
      for (let i = 0; i < posAttr.count; i++) {
        tmp.fromBufferAttribute(posAttr, i).applyMatrix4(toModelSpace);
        if (tmp.y < minY) minY = tmp.y;
        if (tmp.y > maxY) maxY = tmp.y;
        if (tmp.x < minX) minX = tmp.x;
        if (tmp.x > maxX) maxX = tmp.x;
      }
      const spanY = Math.max(1e-5, maxY - minY);
      const spanX = Math.max(1e-5, maxX - minX);
      const centerX = (minX + maxX) * 0.5;
      // Strict body classifier: below neck pocket (ny < 0.355), or outer body horns only (ny < 0.455 && nx > 0.165)
      const isBodyVert = (v) => {
        const ny = (v.y - minY) / spanY;
        const nx = Math.abs(v.x - centerX) / spanX;
        return ny < 0.355 || (ny < 0.455 && nx > 0.165);
      };

      const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
      const uv0 = new THREE.Vector2(), uv1 = new THREE.Vector2(), uv2 = new THREE.Vector2();
      const nonBodyTris = [];

      // Pass 1: paint strictly-body triangles white
      mCtx.fillStyle = '#ffffff';
      mCtx.strokeStyle = '#ffffff';
      mCtx.lineWidth = 1.5;
      for (let t = 0; t < triCount; t++) {
        const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
        const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
        v0.fromBufferAttribute(posAttr, i0).applyMatrix4(toModelSpace);
        v1.fromBufferAttribute(posAttr, i1).applyMatrix4(toModelSpace);
        v2.fromBufferAttribute(posAttr, i2).applyMatrix4(toModelSpace);
        uv0.fromBufferAttribute(uvAttr, i0);
        uv1.fromBufferAttribute(uvAttr, i1);
        uv2.fromBufferAttribute(uvAttr, i2);
        const u0 = uv0.x * w, vv0 = (texture.flipY ? 1 - uv0.y : uv0.y) * h;
        const u1 = uv1.x * w, vv1 = (texture.flipY ? 1 - uv1.y : uv1.y) * h;
        const u2 = uv2.x * w, vv2 = (texture.flipY ? 1 - uv2.y : uv2.y) * h;
        if (isBodyVert(v0) && isBodyVert(v1) && isBodyVert(v2)) {
          mCtx.beginPath();
          mCtx.moveTo(u0, vv0);
          mCtx.lineTo(u1, vv1);
          mCtx.lineTo(u2, vv2);
          mCtx.closePath();
          mCtx.fill();
          mCtx.stroke();
        } else {
          nonBodyTris.push([u0, vv0, u1, vv1, u2, vv2]);
        }
      }

      // Pass 2: overpaint all neck/fretboard/headstock triangles black so zero blue bleeds onto the neck
      mCtx.fillStyle = '#000000';
      mCtx.strokeStyle = '#000000';
      mCtx.lineWidth = 3.5;
      for (const [u0, vv0, u1, vv1, u2, vv2] of nonBodyTris) {
        mCtx.beginPath();
        mCtx.moveTo(u0, vv0);
        mCtx.lineTo(u1, vv1);
        mCtx.lineTo(u2, vv2);
        mCtx.closePath();
        mCtx.fill();
        mCtx.stroke();
      }
    }
    const maskData = mCtx.getImageData(0, 0, w, h).data;

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx2 = c.getContext('2d');
    ctx2.drawImage(img, 0, 0);
    const imgData = ctx2.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (maskData[i] < 128) continue; // Never touch neck/headstock!
      const r = d[i] / 255;
      const g = d[i + 1] / 255;
      const b = d[i + 2] / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const delta = max - min;
      const l = (max + min) / 2;
      const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
      // Keep white/cream pickguard, pickup covers, knobs, and neutral silver hardware untouched
      const isLightNeutral = l > 0.54 && s < 0.24;
      const isSilverHardware = l > 0.36 && l <= 0.54 && s < 0.14;
      if (isLightNeutral || isSilverHardware) continue;

      // Recolor BOTH warm sunburst AND dark-brown/black outer sunburst sides into airy pastel light aqua
      // (Noticeably lighter than Switch blue Joy-Con #00b4d8: rgb(122..208, 216..246, 240..255))
      const tone = Math.min(1, Math.max(0, l / 0.65));
      d[i] = Math.round(122 + tone * 86);
      d[i + 1] = Math.round(216 + tone * 30);
      d[i + 2] = Math.round(240 + tone * 15);
    }
    ctx2.putImageData(imgData, 0, 0);
    const newTex = new THREE.CanvasTexture(c);
    newTex.colorSpace = THREE.SRGBColorSpace;
    newTex.flipY = texture.flipY;
    newTex.needsUpdate = true;
    return newTex;
  }

  gltfLoader.load(
    './assets/models/stratocaster.glb',
    (gltf) => {
      const gModel = gltf.scene;
      const box = new THREE.Box3().setFromObject(gModel);
      const size = new THREE.Vector3();
      box.getSize(size);
      const scale = 0.96 / (Math.max(size.x, size.y, size.z) || 1);
      gModel.scale.setScalar(scale);
      const sBox = new THREE.Box3().setFromObject(gModel);
      const center = new THREE.Vector3();
      sBox.getCenter(center);
      gModel.position.x -= center.x;
      gModel.position.z -= center.z;
      gModel.position.y -= sBox.min.y + 0.24;
      guitarGroup.add(gModel);
      gModel.updateMatrixWorld(true);
      gModel.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.material && child.material.map) {
            const aquaTex = recolorSunburstToAqua(child.material.map, child, gModel);
            if (aquaTex) {
              child.material = child.material.clone();
              child.material.map = aquaTex;
              child.material.needsUpdate = true;
            }
          }
        }
      });
    },
    undefined,
    (err) => console.error('Failed to load stratocaster.glb:', err)
  );

  // Placed in front of the shifted red laundry basket (x = 1.48, z = -0.04)
  guitarGroup.position.set(1.04, 0.28, -0.04);
  guitarGroup.rotation.y = -1.25;
  guitarGroup.rotation.x = -0.08;
  roomGroup.add(guitarGroup);
  register(guitarGroup, 'guitar', '水藍 Stratocaster 電吉他', '點擊打開互動電吉他面板，可直接撥弦彈奏或切換 Spotify！');

  // ── 6. 6-ROUND-MIRROR CABINET (HOLLOW RECESSED INTERIOR + SHELVES) & DESK ────────
  const cabShell = new THREE.Group();
  const cabBack = makeBox(1.05, 1.48, 0.035, woodMat, -1.25, 1.62, -2.172);
  const cabTop = makeBox(1.05, 0.04, 0.44, woodMat, -1.25, 2.34, -1.97);
  const cabBot = makeBox(1.05, 0.04, 0.44, woodMat, -1.25, 0.9, -1.97);
  const cabSideL = makeBox(0.04, 1.48, 0.44, woodMat, -1.755, 1.62, -1.97);
  const cabSideR = makeBox(0.04, 1.48, 0.44, woodMat, -0.745, 1.62, -1.97);
  const cabMidDiv = makeBox(0.03, 1.4, 0.4, woodMat, -1.25, 1.62, -1.97);
  // Two interior shelves inside the hollow recessed cabinet
  const cabShelf1 = makeBox(0.97, 0.03, 0.38, woodMat, -1.25, 1.38, -1.97);
  const cabShelf2 = makeBox(0.97, 0.03, 0.38, woodMat, -1.25, 1.86, -1.97);
  // Interior storage items visible when opening left/right mirror doors
  cabShell.add(
    cabBack, cabTop, cabBot, cabSideL, cabSideR, cabMidDiv, cabShelf1, cabShelf2,
    makeBox(0.28, 0.16, 0.24, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 }), -1.5, 1.0, -1.98),
    makeBox(0.24, 0.14, 0.22, new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.85 }), -1.0, 0.99, -1.98),
    makeBox(0.26, 0.18, 0.24, new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.8 }), -1.5, 1.48, -1.98),
    makeBox(0.22, 0.2, 0.22, new THREE.MeshStandardMaterial({ color: 0xbbf7d0, roughness: 0.8 }), -1.0, 1.49, -1.98),
    makeBox(0.24, 0.16, 0.22, new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.85 }), -1.5, 1.95, -1.98)
  );
  cabShell.userData.nonPickable = true;
  const cabBase = makeBox(1.05, 0.88, 0.58, woodMat, -1.25, 0.44, -1.9);
  cabBase.userData.nonPickable = true;
  roomGroup.add(cabShell, cabBase);
  stickerTargets.push(cabSideR, cabBase);

  const mirrorMat = new THREE.MeshStandardMaterial({
    color: 0xeaf2f8,
    metalness: 0.96,
    roughness: 0.04
  });
  const buildMirrorCabDoor = (id, title, hingeX, dirX, openAngle) => {
    const pivot = new THREE.Group();
    pivot.position.set(hingeX, 1.62, -1.735);
    const doorW = 0.51;
    const panel = makeBox(doorW, 1.44, 0.03, woodMat, (dirX * doorW) / 2, 0, 0, false);
    const handle = makeBox(0.025, 0.14, 0.03, chromeMat, dirX * (doorW - 0.05), -0.1, 0.025, false);
    pivot.add(panel, handle);
    for (let r = 0; r < 3; r++) {
      const cy = 0.44 - r * 0.42;
      const cx = (dirX * doorW) / 2;
      const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.015, 24), mirrorMat);
      mirror.rotation.x = Math.PI / 2;
      mirror.position.set(cx, cy, 0.014);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.01, 8, 24), chromeMat);
      rim.position.set(cx, cy, 0.019);
      pivot.add(mirror, rim);
    }
    roomGroup.add(pivot);
    const st = { id, title, pivot, angle: 0, target: 0, openAngle, isOpen: () => Math.abs(st.target) > 0.05 };
    animatedDoors.push(st);
    register(pivot, id, title, '6 圓洞鏡面櫃門，點擊可左右開關！', () => {
      st.target = st.target === 0 ? st.openAngle : 0;
    });
  };
  buildMirrorCabDoor('door_cab_l', '床頭 6 圓鏡櫃左門', -1.77, 1, -Math.PI * 0.48);
  buildMirrorCabDoor('door_cab_r', '床頭 6 圓鏡櫃右門', -0.73, -1, Math.PI * 0.48);

  const cabinetModelSlot = new THREE.Group();
  cabinetModelSlot.position.set(-1.25, 0.88, -1.88);
  roomGroup.add(cabinetModelSlot);

  // Side stickers & memo notes on right panel of 6-round-hole cabinet (from IMG_5177.HEIC)
  [
    { y: 1.56, z: -1.84, w: 0.08, h: 0.08, col: 0xfef08a, rot: 0.06 },
    { y: 1.44, z: -1.94, w: 0.09, h: 0.07, col: 0xfbcfe8, rot: -0.05 },
    { y: 1.32, z: -1.82, w: 0.07, h: 0.07, col: 0xbae6fd, rot: 0.04 },
    { y: 1.21, z: -1.96, w: 0.1, h: 0.08, col: 0xffffff, rot: -0.03 },
    { y: 1.09, z: -1.86, w: 0.08, h: 0.07, col: 0xbbf7d0, rot: 0.07 }
  ].forEach((st) => {
    const note = new THREE.Mesh(
      new THREE.PlaneGeometry(st.w, st.h),
      new THREE.MeshStandardMaterial({ color: st.col, roughness: 0.7 })
    );
    note.rotation.y = Math.PI / 2;
    note.rotation.x = st.rot;
    note.position.set(-0.722, st.y, st.z);
    roomGroup.add(note);
  });

  // Computer desk top extended left to x = -0.725 so it meets the headboard 6-mirror cabinet seamlessly
  const deskTop = makeBox(2.4, 0.06, 0.72, woodMat, 0.475, 0.75, -1.86);
  const deskDrawer = makeBox(0.48, 0.72, 0.68, woodMat, 1.42, 0.36, -1.86);
  roomGroup.add(deskTop, deskDrawer);
  stickerTargets.push(deskTop, deskDrawer);

  // Bedroom Desk Tissue Box (usable in both God View and First-Person to clean up 阿鵝's poop!)
  const tissueBoxGrp = new THREE.Group();
  tissueBoxGrp.position.set(-0.42, 0.785, -1.68);
  const tissuePackMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.55 });
  const tissueStripeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.5 });
  const tissuePaperMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
  tissueBoxGrp.add(makeBox(0.21, 0.085, 0.115, tissuePackMat, 0, 0.0425, 0, false));
  tissueBoxGrp.add(makeBox(0.212, 0.022, 0.117, tissueStripeMat, 0, 0.042, 0, false));
  tissueBoxGrp.add(makeBox(0.08, 0.005, 0.018, new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 }), 0, 0.086, 0, false));
  const pulledTissue = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.075), tissuePaperMat);
  pulledTissue.position.set(0, 0.118, 0.004);
  pulledTissue.rotation.x = -0.22;
  pulledTissue.rotation.z = 0.08;
  tissueBoxGrp.add(pulledTissue);
  roomGroup.add(tissueBoxGrp);
  register(tissueBoxGrp, 'desk_tissue_box', '桌上抽取式衛生紙', '點擊抽一張衛生紙，隨時幫阿鵝清理地板上的便便（上帝視角與第一人稱皆可操作）！');

  // Two grounded wall outlets relocated to the grey plaid desk wall (z = -2.21) at 50% scale!
  const outletFrameMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.62 });
  const outletInsetMat = new THREE.MeshStandardMaterial({ color: 0x3d4248, roughness: 0.8 });
  [1.06, 1.38].forEach((ox) => {
    const outlet = new THREE.Group();
    outlet.position.set(ox, 1.12, -2.21);
    outlet.rotation.y = -Math.PI / 2; // Local -X faces +Z (into room from grey plaid wall)
    outlet.scale.setScalar(0.5);
    outlet.add(makeBox(0.035, 0.19, 0.27, outletFrameMat, 0, 0, 0, false));
    outlet.add(makeBox(0.012, 0.14, 0.21, outletInsetMat, -0.022, 0, 0, false));
    [-0.045, 0.045].forEach((dz) => outlet.add(makeBox(0.009, 0.055, 0.008, chromeMat, -0.031, 0.005, dz, false)));
    roomGroup.add(outlet);
  });

  // Helper to load a local project GLB asset, normalize to targetHeight, align bottom to y=0
  const loadAssetGLB = (url, targetMaxDim, pos, rotY, id, title, desc, parent = roomGroup, opts = {}) => {
    const holder = new THREE.Group();
    holder.position.copy(pos);
    holder.rotation.y = rotY;
    parent.add(holder);
    gltfLoader.load(
      url,
      (gltf) => {
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        model.scale.setScalar(targetMaxDim / maxDim);
        const sb = new THREE.Box3().setFromObject(model);
        const c = new THREE.Vector3();
        sb.getCenter(c);
        model.position.x -= c.x;
        model.position.z -= c.z;
        if (opts.rotX) model.rotation.x = opts.rotX;
        if (opts.rotZ) model.rotation.z = opts.rotZ;
        model.updateMatrixWorld(true);
        const sb2 = new THREE.Box3().setFromObject(model);
        const c2 = new THREE.Vector3();
        sb2.getCenter(c2);
        model.position.x -= c2.x;
        model.position.z -= c2.z;
        model.position.y -= sb2.min.y;
        if (opts.airLift) model.position.y += opts.airLift;
        model.updateMatrixWorld(true);
        model.traverse((ch) => {
          if (ch.isMesh) {
            // Skip shadow-map rasterization on high-poly decorative GLBs (317k+ tris) for 60fps
            ch.castShadow = false;
            ch.receiveShadow = false;
          }
        });
        holder.add(model);
        // Re-register after async GLB load so all child meshes inherit interactId/title!
        register(holder, id, title, desc);
        if (typeof opts.onLoaded === 'function') opts.onLoaded(model);
      },
      undefined,
      (err) => console.error(`Failed to load ${url}:`, err)
    );
    holder.userData.defaultPos = pos.clone();
    holder.userData.defaultRotY = rotY;
    holder.userData.airLift = opts.airLift || 0;
    register(holder, id, title, desc);
    return holder;
  };

  // Desk Upper Shelves with Individual 3D Modeled Boxes, Real LEGO Constitution Train GLB, Woobi Doggy Box GLB & Display Case!
  roomGroup.add(makeBox(1.55, 0.04, 0.28, woodMat, 0.45, 1.5, -2.08));
  roomGroup.add(makeBox(1.35, 0.04, 0.26, woodMat, 0.92, 1.92, -2.08));
  const deskShelfPhoto = new THREE.Mesh(
    new THREE.PlaneGeometry(1.62, 1.02),
    new THREE.MeshBasicMaterial({ map: tex.deskShelvesTex, side: THREE.DoubleSide })
  );
  deskShelfPhoto.position.set(0.5, 1.72, -2.225);
  roomGroup.add(deskShelfPhoto);
  // Lower shelf: Textured Lego Star Wars box + Real LEGO 79111 Constitution Train GLB on track + Acrylic Figure Case
  const deskLegoBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.12), legoBlueBoxMat);
  deskLegoBox.position.set(-0.05, 1.67, -2.12);
  roomGroup.add(deskLegoBox);
  roomGroup.add(makeBox(0.7, 0.015, 0.09, matteBlackMat, 0.05, 1.528, -2.01));
  loadAssetGLB(
    './lego_79111_constitution_train-2.glb',
    0.58,
    new THREE.Vector3(0.05, 1.535, -2.01),
    0,
    'lego_train',
    'LEGO 79111 蒸汽火車模型',
    '書桌層架上的精緻樂高蒸汽火車！'
  );
  // Acrylic Display Case with 4 mini figures
  roomGroup.add(makeBox(0.42, 0.18, 0.16, frostedGlassMat, 0.68, 1.61, -2.06));
  const figColors = [0xff8fab, 0xffd166, 0x8ecae6, 0x90be6d, 0xf3722c];
  for (let m = 0; m < 4; m++) {
    roomGroup.add(makeBox(0.05, 0.1, 0.05, new THREE.MeshStandardMaterial({ color: figColors[m] }), 0.54 + m * 0.09, 1.58, -2.06));
  }
  // Upper shelf (above train): Far-left small Woobi Doggy Toy Box GLB + Bear box, City box, Pastel boxes, Black NUX Amp, Kodak box
  loadAssetGLB(
    './woobi_dooggy_toy.glb',
    0.13,
    new THREE.Vector3(0.29, 1.94, -2.06),
    0,
    'woobi_doggy',
    '小盒狗狗玩偶（Woobi Doggy）',
    '擺在火車上一層層架最左邊的可愛小盒狗狗玩偶！'
  );
  // ── 7 New Custom GLB Assets (Bed Plushies, Entryway Tall Cabinet Props, Dining Chandelier) ──
  loadAssetGLB(
    './sage_plush_dragon.glb',
    0.46,
    new THREE.Vector3(-1.44, 0.43, 0.18),
    0.45,
    'dragon_plush',
    '鼠尾草綠長龍玩偶',
    '床上的 Jellycat 鼠尾草綠龍寶寶 3D 模型！',
    bedGroup
  );
  loadAssetGLB(
    './kirby_car_plush.glb',
    0.34,
    new THREE.Vector3(-1.12, 0.43, 0.58),
    -0.55,
    'kirby_car_plush',
    '卡比車車玩偶',
    '塞滿嘴模式的卡比車車玩偶，舒舒服服停在床上！',
    bedGroup
  );
  // 4 Props on top of the wooden cabinet (entry_red_phone has +1.6cm airLift cushion so bottom NEVER clips!)
  loadAssetGLB(
    './red_phone.glb',
    0.21,
    new THREE.Vector3(8.58, 0.994, 6.56),
    0.1,
    'entry_red_phone',
    '紅色復古電話',
    '大門一進來面對的木櫃上擺放的紅色復古電話！',
    otherRoomsGroup,
    { airLift: 0.016 }
  );
  loadAssetGLB(
    './bucket_hat.glb',
    0.19,
    new THREE.Vector3(8.84, 0.994, 6.56),
    -0.15,
    'entry_bucket_hat',
    '水桶帽（漁夫帽）',
    '擺在大門面對的木櫃上的水桶帽，出門順手就戴！',
    otherRoomsGroup
  );
  loadAssetGLB(
    './poop_plush.glb',
    0.18,
    new THREE.Vector3(9.09, 0.994, 6.56),
    0,
    'entry_poop_plush',
    '大便玩偶',
    '大門木櫃上眼睛朝外端正坐著的大便玩偶！',
    otherRoomsGroup
  );
  loadAssetGLB(
    './vintage_clock.glb',
    0.185,
    new THREE.Vector3(9.33, 0.994, 6.56),
    0,
    'entry_vintage_clock',
    '復古座鐘',
    '大門木櫃右側的復古座鐘！',
    otherRoomsGroup
  );

  // Shark Slides (鯊魚拖鞋) modeled right in front of the entryway poop cabinet!
  const sharkMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65 });
  const sharkBellyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
  const buildSharkSlide = (px, pz, rotY) => {
    const s = new THREE.Group();
    s.position.set(px, 0, pz);
    s.rotation.y = rotY;
    s.add(makeBox(0.11, 0.032, 0.25, sharkMat, 0, 0.016, 0, false));        // Thick EVA sole
    s.add(makeBox(0.105, 0.055, 0.13, sharkMat, 0, 0.055, 0.03, false));    // Upper shark head strap
    s.add(makeBox(0.09, 0.018, 0.025, sharkBellyMat, 0, 0.038, 0.095, false)); // White teeth row
    s.add(makeBox(0.016, 0.016, 0.016, matteBlackMat, -0.052, 0.064, 0.055, false)); // Left eye
    s.add(makeBox(0.016, 0.016, 0.016, matteBlackMat, 0.052, 0.064, 0.055, false));  // Right eye
    const fin = makeBox(0.016, 0.048, 0.055, sharkMat, 0, 0.095, 0.01, false);
    fin.rotation.x = -0.35;
    s.add(fin);
    const tail = makeBox(0.08, 0.055, 0.02, sharkMat, 0, 0.045, -0.125, false);
    tail.rotation.x = 0.28;
    s.add(tail);
    return s;
  };
  const sharkPair = new THREE.Group();
  sharkPair.add(buildSharkSlide(8.78, 7.12, 0.18), buildSharkSlide(8.98, 7.15, -0.12));
  otherRoomsGroup.add(sharkPair);
  register(sharkPair, 'shark_slides', '鯊魚拖鞋', '擺在大便木櫃前面超可愛的立體鯊魚拖鞋！');

  // Living Room 阿鵝 Cage (lower height, black wire bars, yellow bottom tray, bottom-hinged drawbridge gate, green/white gravity water dispenser & food trough, clear of TV cabinet!)
  const cageGroup = new THREE.Group();
  cageGroup.position.set(5.35, 0, 9.52);
  const cageBlackMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.42, metalness: 0.55 });
  const cageTrayMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
  const cageTrayWallMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.58 });
  const cageFloorMesh = makeBox(1.12, 0.04, 0.76, cageTrayMat, 0, 0.02, 0, false);
  cageGroup.add(cageFloorMesh);
  // Yellow plastic tray low perimeter rim
  cageGroup.add(
    makeBox(1.12, 0.09, 0.03, cageTrayWallMat, 0, 0.045, 0.365, false),
    makeBox(0.03, 0.09, 0.76, cageTrayWallMat, -0.545, 0.045, 0, false),
    makeBox(0.03, 0.09, 0.76, cageTrayWallMat, 0.545, 0.045, 0, false),
    makeBox(0.28, 0.09, 0.03, cageTrayWallMat, -0.42, 0.045, -0.365, false),
    makeBox(0.28, 0.09, 0.03, cageTrayWallMat, 0.42, 0.045, -0.365, false),
    makeBox(0.56, 0.045, 0.03, cageTrayWallMat, 0, 0.022, -0.365, false)
  );
  // Lower height (0.48m total) black wire corner posts + top frame + back/side wire mesh
  [[-0.54, -0.36], [0.54, -0.36], [-0.54, 0.36], [0.54, 0.36]].forEach(([cx, cz]) => {
    cageGroup.add(makeBox(0.022, 0.40, 0.022, cageBlackMat, cx, 0.28, cz, false));
  });
  cageGroup.add(
    makeBox(1.10, 0.022, 0.022, cageBlackMat, 0, 0.48, -0.36, false),
    makeBox(1.10, 0.022, 0.022, cageBlackMat, 0, 0.48, 0.36, false),
    makeBox(0.022, 0.022, 0.74, cageBlackMat, -0.54, 0.48, 0, false),
    makeBox(0.022, 0.022, 0.74, cageBlackMat, 0.54, 0.48, 0, false)
  );
  // Horizontal wire rings
  [0.18, 0.32].forEach((hy) => {
    cageGroup.add(
      makeBox(1.10, 0.008, 0.008, cageBlackMat, 0, hy, 0.36, false),
      makeBox(0.008, 0.008, 0.72, cageBlackMat, -0.54, hy, 0, false),
      makeBox(0.008, 0.008, 0.72, cageBlackMat, 0.54, hy, 0, false),
      makeBox(0.26, 0.008, 0.008, cageBlackMat, -0.41, hy, -0.36, false),
      makeBox(0.26, 0.008, 0.008, cageBlackMat, 0.41, hy, -0.36, false)
    );
  });
  for (let i = -5; i <= 5; i++) {
    cageGroup.add(makeBox(0.009, 0.39, 0.009, cageBlackMat, i * 0.10, 0.285, 0.36, false)); // Back bars (+Z)
  }
  for (let i = -3; i <= 3; i++) {
    cageGroup.add(
      makeBox(0.009, 0.39, 0.009, cageBlackMat, -0.54, 0.285, i * 0.11, false),
      makeBox(0.009, 0.39, 0.009, cageBlackMat, 0.54, 0.285, i * 0.11, false)
    );
  }
  // Front fixed left/right wing bars flanking the drawbridge entrance
  [-0.45, -0.36, 0.36, 0.45].forEach((fx) => {
    cageGroup.add(makeBox(0.009, 0.39, 0.009, cageBlackMat, fx, 0.285, -0.36, false));
  });
  // Bottom-hinged moat drawbridge front gate (pivots outward/downward like a castle bridge!)
  const cageGate = new THREE.Group();
  cageGate.position.set(0, 0.07, -0.36);
  cageGate.add(
    makeBox(0.56, 0.018, 0.018, cageBlackMat, 0, 0.01, 0, false),
    makeBox(0.56, 0.018, 0.018, cageBlackMat, 0, 0.39, 0, false),
    makeBox(0.56, 0.01, 0.01, cageBlackMat, 0, 0.13, 0, false),
    makeBox(0.56, 0.01, 0.01, cageBlackMat, 0, 0.26, 0, false)
  );
  for (let i = -3; i <= 3; i++) {
    cageGate.add(makeBox(0.009, 0.38, 0.009, cageBlackMat, i * 0.088, 0.20, 0, false));
  }
  // Invisible click hitbox on drawbridge gate
  const gateHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.40, 0.08),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  gateHitbox.position.set(0, 0.20, 0);
  cageGate.add(gateHitbox);
  cageGroup.add(cageGate);
  let cageGateOpen = true;
  let cageGateProgress = 1;
  // Left Green/White Gravity Water Dispenser (-X, matching IMG_5198) & Right Food Trough (+X)
  const waterGreenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.45 });
  const waterBottleMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.15, transparent: true, opacity: 0.72 });
  cageGroup.add(
    // Green base trough + curved water basin
    makeBox(0.20, 0.05, 0.24, waterGreenMat, -0.36, 0.065, 0.14, false),
    makeBox(0.14, 0.015, 0.11, new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.15 }), -0.36, 0.09, 0.08, false)
  );
  // Inverted translucent bottle + green cap collar at back of water dispenser
  const waterBottle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.20, 14), waterBottleMat);
  waterBottle.position.set(-0.36, 0.20, 0.20);
  const waterCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.064, 0.03, 14), waterGreenMat);
  waterCollar.position.set(-0.36, 0.10, 0.20);
  cageGroup.add(waterBottle, waterCollar);
  // Right Food Trough (+X)
  cageGroup.add(
    makeBox(0.22, 0.075, 0.18, new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 }), 0.36, 0.078, 0.16, false),
    makeBox(0.18, 0.022, 0.14, new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.85 }), 0.36, 0.112, 0.16, false)
  );
  otherRoomsGroup.add(cageGroup);
  register(cageGate, 'goose_cage_gate', '阿鵝籠子護城河吊橋門', '點擊可像護城河吊橋一樣放下或收起籠子前門！', () => {
    cageGateOpen = !cageGateOpen;
  });
  register(cageFloorMesh, 'goose_cage_floor', '阿鵝的客廳籠子', '點擊籠子底部空白處呼叫阿鵝走過來吃飼料、喝水！');

  // Crystal Chandelier hanging above dining table — ONLY the top ring of bulbs ('bulb_glow') illuminates in warm orange!
  let onLightStateChange = null;
  function setLightChangeHandler(cb) { onLightStateChange = cb; }

  const chandelierLight = new THREE.PointLight(0xff9636, 0, 6.8, 1.6);
  chandelierLight.position.set(1.85, 2.46, 8.45);
  otherRoomsGroup.add(chandelierLight);
  const chandelierBulbMats = [];
  let chandelierLightOn = false;
  function applyChandelierState() {
    chandelierLight.intensity = chandelierLightOn ? 1.85 : 0;
    chandelierBulbMats.forEach((m) => {
      if (m.emissive) {
        m.emissive.setHex(0xff8c24);
        m.emissiveIntensity = chandelierLightOn ? 2.4 : 0;
      }
    });
  }
  function setChandelierLight(on, silent = false) {
    chandelierLightOn = Boolean(on);
    applyChandelierState();
    if (!silent && typeof onLightStateChange === 'function') onLightStateChange();
    return chandelierLightOn;
  }
  function toggleChandelierLight() {
    return setChandelierLight(!chandelierLightOn);
  }
  loadAssetGLB(
    './crystal_chandelier.glb',
    0.66,
    new THREE.Vector3(1.85, 2.02, 8.45),
    0,
    'dining_chandelier',
    '餐廳水晶吊燈',
    '點擊可開關吊燈上方那一圈燈泡的暖橘色光源！',
    otherRoomsGroup,
    {
      onLoaded: (model) => {
        model.traverse((ch) => {
          if (ch.isMesh && ch.material) {
            const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
            mats.forEach((m) => {
              if (m.name === 'bulb_glow') {
                chandelierBulbMats.push(m);
              } else if (m.name === 'crystal_clear' || m.name === 'frosted_glass') {
                // Refine glass/crystal specular reflection without glowing!
                if (m.emissive) {
                  m.emissive.setHex(0x000000);
                  m.emissiveIntensity = 0;
                }
                if (typeof m.roughness === 'number') m.roughness = 0.14;
                if (typeof m.metalness === 'number') m.metalness = 0.25;
              }
            });
          }
        });
        applyChandelierState();
      }
    }
  );
  roomGroup.add(makeBox(0.16, 0.22, 0.14, new THREE.MeshStandardMaterial({ color: 0x9c6644 }), 0.44, 2.05, -2.08));
  roomGroup.add(makeBox(0.16, 0.24, 0.12, new THREE.MeshStandardMaterial({ color: 0xd9ed92 }), 0.56, 2.06, -2.08));
  [0xffafcc, 0xa2d2ff, 0xfde4cf].forEach((col, i) => {
    roomGroup.add(makeBox(0.13, 0.15, 0.12, new THREE.MeshStandardMaterial({ color: col }), 0.74 + i * 0.15, 2.015, -2.08));
  });
  const nuxAmp = makeBox(0.24, 0.18, 0.16, matteBlackMat, 1.32, 2.03, -2.07);
  const nuxTrim = makeBox(0.21, 0.15, 0.01, new THREE.MeshStandardMaterial({ color: 0xf77f00 }), 1.32, 2.03, -1.988, false);
  const kodakBox = makeBox(0.16, 0.12, 0.12, new THREE.MeshStandardMaterial({ color: 0xfcbf49 }), 1.34, 2.18, -2.08);
  roomGroup.add(nuxAmp, nuxTrim, kodakBox);

  // External Monitor with Sturdy Stand + Live Project Hub Screen
  const monitorCanvas = document.createElement('canvas');
  monitorCanvas.width = 512;
  monitorCanvas.height = 320;
  const monCtx = monitorCanvas.getContext('2d');
  const liveMonitorTex = new THREE.CanvasTexture(monitorCanvas);
  liveMonitorTex.colorSpace = THREE.SRGBColorSpace;

  function updateMonitorScreen(projects = []) {
    monCtx.fillStyle = '#0f172a';
    monCtx.fillRect(0, 0, 512, 320);
    monCtx.fillStyle = '#1e293b';
    monCtx.fillRect(0, 0, 512, 42);
    monCtx.fillStyle = '#f8fafc';
    monCtx.font = 'bold 16px sans-serif';
    monCtx.fillText('專案伺服器開啟入口 (Project Hub)', 16, 27);
    const list = projects.slice(0, 6);
    if (list.length === 0) {
      monCtx.fillStyle = '#94a3b8';
      monCtx.font = '14px sans-serif';
      monCtx.fillText('點擊螢幕開啟控制台 · http://localhost:7788', 16, 86);
    } else {
      list.forEach((p, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const cx = 16 + col * 164;
        const cy = 58 + row * 122;
        monCtx.fillStyle = '#ffffff';
        monCtx.fillRect(cx, cy, 152, 108);
        monCtx.fillStyle = '#0f172a';
        monCtx.font = 'bold 12px sans-serif';
        monCtx.fillText((p.name || p.id).slice(0, 10), cx + 10, cy + 26);
        monCtx.fillStyle = p.is_running ? '#16a34a' : '#64748b';
        monCtx.font = '11px sans-serif';
        monCtx.fillText(p.is_running ? `● 運行中 :${p.active_port || p.default_port}` : `○ 已停止 :${p.default_port}`, cx + 10, cy + 52);
        monCtx.fillStyle = p.is_running ? '#0284c7' : '#334155';
        monCtx.fillRect(cx + 10, cy + 68, 132, 26);
        monCtx.fillStyle = '#ffffff';
        monCtx.font = 'bold 11px sans-serif';
        monCtx.fillText(p.is_running ? '開啟服務' : '啟動專案', cx + 44, cy + 85);
      });
    }
    liveMonitorTex.needsUpdate = true;
  }
  updateMonitorScreen([]);

  const screenMat = new THREE.MeshStandardMaterial({
    map: liveMonitorTex,
    emissive: 0xffffff,
    emissiveMap: liveMonitorTex,
    emissiveIntensity: 0.42,
    roughness: 0.16
  });
  const monitor = makeBox(0.68, 0.42, 0.03, matteBlackMat, 0.48, 1.12, -2.02);
  const monitorScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.63, 0.37), screenMat);
  monitorScreen.position.set(0.48, 1.12, -2.003);
  // Proper Monitor Stand (Vertical neck + wide base foot on desk)
  const monNeck = makeBox(0.06, 0.24, 0.04, matteBlackMat, 0.48, 0.9, -2.04);
  const monBaseFoot = makeBox(0.26, 0.015, 0.18, matteBlackMat, 0.48, 0.788, -2.0);
  roomGroup.add(monitor, monitorScreen, monNeck, monBaseFoot);
  register(monitor, 'desk_setup', '專案伺服器工作站', '點擊放大並開啟「專案伺服器開啟入口」。');

  // Rose Gold MacBook Air + Black Keyboard, Trackpad Outline & Left Type-C Hub!
  const macBase = makeBox(0.34, 0.014, 0.24, roseGoldMat, 0.48, 0.788, -1.72);
  const macLid = makeBox(0.34, 0.22, 0.01, roseGoldMat, 0.48, 0.89, -1.84);
  macLid.rotation.x = -0.22;
  const macScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.19), screenMat);
  macScreen.position.set(0.48, 0.89, -1.832);
  macScreen.rotation.x = -0.22;
  // Black recessed keyboard + key rows
  const macKeyMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.55 });
  const macKbWell = makeBox(0.285, 0.0025, 0.112, new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.65 }), 0.48, 0.796, -1.762, false);
  const macKbGroup = new THREE.Group();
  macKbGroup.add(macKbWell);
  for (let row = 0; row < 5; row++) {
    const kz = -1.804 + row * 0.021;
    if (row === 4) {
      // Bottom row with wide spacebar
      macKbGroup.add(makeBox(0.055, 0.003, 0.015, macKeyMat, 0.375, 0.7975, kz, false));
      macKbGroup.add(makeBox(0.115, 0.003, 0.015, macKeyMat, 0.48, 0.7975, kz, false));
      macKbGroup.add(makeBox(0.055, 0.003, 0.015, macKeyMat, 0.585, 0.7975, kz, false));
    } else {
      for (let col = 0; col < 12; col++) {
        const kx = 0.354 + col * 0.0229;
        macKbGroup.add(makeBox(0.019, 0.003, 0.015, macKeyMat, kx, 0.7975, kz, false));
      }
    }
  }
  // Trackpad surface + crisp dark outline below keyboard
  const trackpadOutlineMat = new THREE.MeshStandardMaterial({ color: 0x4b3833, roughness: 0.45 });
  const trackpadFillMat = new THREE.MeshStandardMaterial({ color: 0xd9ada3, metalness: 0.55, roughness: 0.28 });
  const tpW = 0.112, tpD = 0.074, tpZ = -1.652, tpY = 0.7958, tpEdge = 0.0028;
  macKbGroup.add(
    makeBox(tpW, 0.0014, tpD, trackpadFillMat, 0.48, tpY, tpZ, false),
    makeBox(tpW + tpEdge, 0.0022, tpEdge, trackpadOutlineMat, 0.48, tpY + 0.0005, tpZ - tpD / 2, false),
    makeBox(tpW + tpEdge, 0.0022, tpEdge, trackpadOutlineMat, 0.48, tpY + 0.0005, tpZ + tpD / 2, false),
    makeBox(tpEdge, 0.0022, tpD + tpEdge, trackpadOutlineMat, 0.48 - tpW / 2, tpY + 0.0005, tpZ, false),
    makeBox(tpEdge, 0.0022, tpD + tpEdge, trackpadOutlineMat, 0.48 + tpW / 2, tpY + 0.0005, tpZ, false)
  );
  // Type-C Hub on left of Rose Gold MBA + Black Cable connecting to Monitor
  const usbHub = makeBox(0.08, 0.018, 0.035, chromeMat, 0.25, 0.79, -1.72);
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.31, 0.79, -1.72),
    new THREE.Vector3(0.24, 0.785, -1.85),
    new THREE.Vector3(0.36, 0.82, -1.98),
    new THREE.Vector3(0.44, 0.98, -2.03)
  ]);
  const cableMesh = new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 16, 0.0045, 6, false), matteBlackMat);
  roomGroup.add(macBase, macLid, macScreen, macKbGroup, usbHub, cableMesh);

  // Slanted iPad on Stand (Moved right to x=0.06, cleanly between Chef Penguin at -0.24 and MacBook at +0.48!)
  const ipadStand = makeBox(0.15, 0.035, 0.09, matteBlackMat, 0.06, 0.80, -1.66);
  const ipad = makeBox(0.23, 0.16, 0.012, matteBlackMat, 0.06, 0.895, -1.64);
  ipad.rotation.x = -0.34;
  ipad.rotation.y = 0.08;
  const ipadScreen = makeBox(0.208, 0.138, 0.003, new THREE.MeshStandardMaterial({ color: 0x263448, emissive: 0x101c2e, emissiveIntensity: 0.25, roughness: 0.18 }), 0.06, 0.895, -1.632, false);
  ipadScreen.rotation.copy(ipad.rotation);
  roomGroup.add(ipadStand, ipad, ipadScreen);

  // Desk Lamp at Upper-Left Corner: clean grounded stand + downward glowing head (no floating middle arm) + 3 brightness levels!
  const deskLampGroup = new THREE.Group();
  deskLampGroup.position.set(-0.56, 0.78, -2.06);
  deskLampGroup.rotation.y = 0.25;
  deskLampGroup.add(makeBox(0.12, 0.02, 0.14, chromeMat, 0, 0.01, 0)); // Grounded base
  const lampStandPole = makeBox(0.024, 0.36, 0.024, chromeMat, 0, 0.19, -0.02); // Straight connected vertical stand
  const lampHead = makeBox(0.055, 0.016, 0.24, chromeMat, 0, 0.37, 0.085); // Connected top light bar
  const lampLedMat = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffe0a3, emissiveIntensity: 1.8, roughness: 0.2 });
  const lampLedStrip = makeBox(0.04, 0.006, 0.21, lampLedMat, 0, 0.36, 0.088, false); // Downward-facing glowing LED panel
  const deskLampLight = new THREE.PointLight(0xffe0a3, 1.3, 2.5, 1.5);
  deskLampLight.position.set(0, 0.33, 0.1);
  deskLampGroup.add(lampStandPole, lampHead, lampLedStrip, deskLampLight);
  roomGroup.add(deskLampGroup);
  const LAMP_LEVELS = [
    { name: '關閉', intensity: 0, emissive: 0.08, dist: 1.8 },
    { name: '弱光（第 1 段）', intensity: 0.65, emissive: 0.9, dist: 2.0 },
    { name: '中光（第 2 段）', intensity: 1.4, emissive: 1.8, dist: 2.6 },
    { name: '強光（第 3 段）', intensity: 2.6, emissive: 3.0, dist: 3.4 }
  ];
  let lampLevel = 2; // Default: Medium
  function setDeskLampLevel(lvl, silent = false) {
    lampLevel = ((Number(lvl) || 0) % LAMP_LEVELS.length + LAMP_LEVELS.length) % LAMP_LEVELS.length;
    const lv = LAMP_LEVELS[lampLevel];
    deskLampLight.intensity = lv.intensity;
    deskLampLight.distance = lv.dist;
    lampLedMat.emissiveIntensity = lv.emissive;
    deskLampGroup.userData.desc = `目前亮度：${lv.name}（點擊切換下一段亮度）`;
    if (!silent && typeof onLightStateChange === 'function') onLightStateChange();
    return lampLevel;
  }
  register(deskLampGroup, 'desk_lamp', 'Philips 銀色摺疊檯燈', '點擊循環切換三段亮度（弱光／中光／強光／關閉）！', () => {
    setDeskLampLevel(lampLevel + 1);
  });

  // Switch (Interactive Demo Game Trigger!)
  const swDock = makeBox(0.25, 0.035, 0.12, matteBlackMat, 0.98, 0.785, -1.91);
  const swDockLip = makeBox(0.22, 0.018, 0.018, chromeMat, 0.98, 0.81, -1.855);
  const swBody = makeBox(0.18, 0.1, 0.025, matteBlackMat, 0.98, 0.86, -1.92);
  const swScreen = makeBox(0.145, 0.078, 0.003, new THREE.MeshStandardMaterial({ color: 0x15243a, emissive: 0x1d4ed8, emissiveIntensity: 0.18, roughness: 0.16 }), 0.98, 0.86, -1.904, false);
  const joyBlue = new THREE.MeshStandardMaterial({ color: 0x00b4d8, roughness: 0.45 });
  const joyRed = new THREE.MeshStandardMaterial({ color: 0xff4d4d, roughness: 0.45 });
  roomGroup.add(swDock, swDockLip, swBody, swScreen);
  roomGroup.add(makeBox(0.035, 0.1, 0.03, joyBlue, 0.88, 0.86, -1.92));
  roomGroup.add(makeBox(0.035, 0.1, 0.03, joyRed, 1.08, 0.86, -1.92));
  [[0.872,0.87],[0.888,0.87],[0.88,0.854],[0.88,0.886]].forEach(([x,y]) => roomGroup.add(makeBox(0.009,0.009,0.004,matteBlackMat,x,y,-1.902,false)));
  [[1.071,0.878],[1.09,0.86],[1.071,0.842],[1.052,0.86]].forEach(([x,z]) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.006,0.006,0.004,10), chromeMat); b.position.set(x,0.86,z); roomGroup.add(b); });
  const swCableCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(1.1,0.79,-1.91),new THREE.Vector3(1.2,0.78,-1.84),new THREE.Vector3(1.32,0.78,-1.86)]);
  roomGroup.add(new THREE.Mesh(new THREE.TubeGeometry(swCableCurve,14,0.006,6,false),matteBlackMat));
  register(swBody, 'switch', 'Nintendo Switch', '點擊打開 Switch 主畫面與內建 Demo 小遊戲！');

  // Goose Photo Frame (Replaceable Photo! Shifted slightly right so lamp owns the far upper-left corner)
  const frameOuter = makeBox(0.17, 0.21, 0.025, woodMat, -0.34, 0.89, -1.98);
  const framePhotoMat = new THREE.MeshStandardMaterial({ map: tex.gooseAvatarTex, roughness: 0.35 });
  const framePhoto = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.17), framePhotoMat);
  framePhoto.position.set(-0.34, 0.89, -1.966);
  roomGroup.add(frameOuter, framePhoto);
  register(frameOuter, 'goose_frame', '可替換相框', '可在「控制」面板點「換相框照片」換成任意照片！');

  // Chef Penguin Blender Model on Desk
  const chefPenguinAnchor = new THREE.Group();
  chefPenguinAnchor.position.set(-0.24, 0.78, -1.70);
  chefPenguinAnchor.rotation.y = 0.25;
  roomGroup.add(chefPenguinAnchor);

  let chefBounce = 0;
  gltfLoader.load(
    './assets/models/chef_penguin.glb',
    (gltf) => {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      const scale = 0.26 / (Math.max(size.x, size.y, size.z) || 1);
      model.scale.setScalar(scale);
      const scaledBox = new THREE.Box3().setFromObject(model);
      const center = new THREE.Vector3();
      scaledBox.getCenter(center);
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= scaledBox.min.y;
      model.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      chefPenguinAnchor.add(model);
      register(chefPenguinAnchor, 'chef_penguin', '廚師企鵝（Blender 公仔）', '拿著平底鍋的最新版廚師企鵝！', () => {
        chefBounce = 0.8;
      });
    },
    undefined,
    (err) => console.error('Failed to load chef_penguin.glb:', err)
  );

  // Desk Chair + Lime Slice Cushion (Click 1x = Sit, Rapid 3x = Knock!)
  const chairGroup = new THREE.Group();
  chairGroup.add(makeBox(0.46, 0.07, 0.44, new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.8 }), 0, 0.45, 0));
  chairGroup.add(makeBox(0.44, 0.48, 0.07, new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.8 }), 0, 0.72, 0.19));
  for (const [lx, lz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) {
    chairGroup.add(makeBox(0.04, 0.44, 0.04, woodMat, lx, 0.22, lz));
  }
  const limeCushion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.05, 24),
    new THREE.MeshStandardMaterial({ map: tex.limeTex, roughness: 0.85 })
  );
  limeCushion.position.set(0, 0.51, 0);
  limeCushion.castShadow = true;
  chairGroup.add(limeCushion);
  chairGroup.position.set(0.48, 0, -1.24);
  chairGroup.rotation.y = 0.25;
  roomGroup.add(chairGroup);
  register(chairGroup, 'lime_cushion', '書桌餐椅（萊姆抱枕）', '點一下讓角色坐上椅子，狂點 3 下可以把椅子打飛！');

  // ── 7. YELLOW WALL, AC (CENTERED!), REAL CLOTHES RACK & TAIWAN LAUNDRY BASKET ────────
  const acGroup = new THREE.Group();
  acGroup.position.set(1.66, 2.34, -0.365);
  acGroup.add(makeBox(0.24, 0.25, 0.92, new THREE.MeshStandardMaterial({ color: 0xf7f8fa, roughness: 0.28 }), 0, 0, 0));
  const acFront = makeBox(0.04, 0.19, 0.9, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22 }), -0.12, 0.02, 0);
  acFront.rotation.z = -0.14;
  const acVentSlot = makeBox(0.05, 0.04, 0.82, matteBlackMat, -0.1, -0.1, 0, false);
  const acLouver = makeBox(0.05, 0.012, 0.82, new THREE.MeshStandardMaterial({ color: 0xe6e8ec }), -0.12, -0.11, 0, false);
  const acLedMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.6 });
  const acLed = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), acLedMat);
  acLed.position.set(-0.14, -0.04, -0.34);
  acGroup.add(acFront, acVentSlot, acLouver, acLed);
  roomGroup.add(acGroup);

  let acOn = true;
  register(acGroup, 'ac_unit', '分離式冷氣機', '點擊切換冷氣開／關，導風板會自動開合！', () => {
    acOn = !acOn;
    acLedMat.emissiveIntensity = acOn ? 1.6 : 0.05;
    acLedMat.color.setHex(acOn ? 0x22c55e : 0x475569);
  });

  // ── 3D LAYERED YELLOW WALL DECORATIONS (4 Physical Depth Tiers, per Photos 1 & 2) ──
  // Excludes hanging white ball string lights (uses our own Christmas lights) and green-hat Kirby.
  // Facing +X (South): Left = -Z, Right = +Z, Wall inner face = x: 1.79, Outward = -X
  const wallDecorGroup = new THREE.Group();
  const whiteWireMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.35, metalness: 0.45 });
  const blackWireMat = new THREE.MeshStandardMaterial({ color: 0x1c1f26, roughness: 0.42, metalness: 0.45 });
  const woodClipMat = new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.72 });
  const paperEdgeMat = new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 0.85 });

  // Helper: 3D thick card/print facing -X (into room) with real physical thickness
  const addWallCard = (y, z, wZ, hY, thick, xCenter, drawFn, tiltZ = 0, withClip = false) => {
    const faceMat = makePrintedMat(192, Math.max(96, Math.round((hY / wZ) * 192)), drawFn, 0.62);
    // Box faces: [+X, -X (visible into room!), +Y, -Y, +Z, -Z]
    const mats = [paperEdgeMat, faceMat, paperEdgeMat, paperEdgeMat, paperEdgeMat, paperEdgeMat];
    const card = new THREE.Mesh(new THREE.BoxGeometry(thick, hY, wZ), mats);
    card.position.set(xCenter, y, z);
    card.rotation.x = tiltZ;
    card.castShadow = true;
    card.receiveShadow = true;
    wallDecorGroup.add(card);
    if (withClip) {
      const clip = makeBox(0.012, 0.032, 0.011, woodClipMat, xCenter - thick / 2 - 0.005, y + hY / 2 - 0.004, z, false);
      wallDecorGroup.add(clip);
    }
    return card;
  };

  // Helper: 3D floating wire grid with metal rods & wall standoffs
  const addWireGrid = (centerY, centerZ, spanZ, spanY, cols, rows, wireMat, xPos = 1.772) => {
    const gg = new THREE.Group();
    const r = 0.0032;
    for (let c = 0; c <= cols; c++) {
      const zz = centerZ - spanZ / 2 + (c / cols) * spanZ;
      gg.add(makeBox(r * 2, spanY, r * 2, wireMat, xPos, centerY, zz, true));
    }
    for (let rw = 0; rw <= rows; rw++) {
      const yy = centerY - spanY / 2 + (rw / rows) * spanY;
      gg.add(makeBox(r * 2, r * 2, spanZ, wireMat, xPos, yy, centerZ, true));
    }
    // 4 corner standoffs attaching grid to wall
    [-1, 1].forEach((sy) => [-1, 1].forEach((sz) => {
      gg.add(makeBox(0.018, 0.008, 0.008, wireMat, xPos + 0.009, centerY + sy * (spanY * 0.44), centerZ + sz * (spanZ * 0.44), false));
    }));
    wallDecorGroup.add(gg);
    return gg;
  };

  // ── LAYER 0 (Wall Cards, 3-4mm thick, x = 1.786) ──
  // Left wall area (z: -1.02..-0.74)
  addWallCard(1.76, -0.92, 0.095, 0.125, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#64748b'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('2023', 42, 42);
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(28, 60, w - 56, 3);
  });
  addWallCard(1.75, -0.80, 0.075, 0.125, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#65a30d'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fef08a'; ctx.font = 'bold 20px sans-serif'; ctx.fillText('チョコ', 24, 34); ctx.fillText('ボーイ', 24, 58);
    ctx.fillStyle = '#78350f'; ctx.beginPath(); ctx.arc(w / 2, h * 0.72, 34, 0, Math.PI * 2); ctx.fill();
  });
  addWallCard(1.62, -0.97, 0.072, 0.092, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#fce7f3'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1e1b4b'; ctx.fillRect(16, 16, w - 32, h - 42);
    ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.arc(w / 2, h * 0.42, 26, 0, Math.PI * 2); ctx.fill();
  });
  addWallCard(1.48, -0.96, 0.185, 0.125, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#1e3a8a'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath(); ctx.arc(30 + i * 28, h * 0.5, 22 + (i % 2) * 12, 0, Math.PI * 1.4); ctx.stroke();
    }
  });
  // Vertical 4-strip photobooth on lower left
  addWallCard(1.31, -0.84, 0.064, 0.195, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#cbd5e1' : '#94a3b8';
      ctx.fillRect(12, 12 + i * ((h - 32) / 4), w - 24, (h - 48) / 4);
    }
  });
  // 2x2 Mustard "LAZY BONES" cards (lower left)
  [[-0.75, 1.24], [-0.66, 1.24], [-0.75, 1.13], [-0.66, 1.13]].forEach(([cz, cy]) => {
    addWallCard(cy, cz, 0.078, 0.095, 0.003, 1.786, (ctx, w, h) => {
      ctx.fillStyle = '#c8922d'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#3f2a14'; ctx.font = 'bold 16px sans-serif'; ctx.fillText('LAZY', 24, 34); ctx.fillText('BONES', 18, 54);
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(28, 68, w - 56, h - 86);
    });
  });
  // Middle gap between the two wire grids (z: +0.02..+0.20)
  addWallCard(1.78, 0.09, 0.135, 0.06, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#18181b'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f59e0b'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('我是主攝!', 22, 54);
  });
  addWallCard(1.68, 0.09, 0.138, 0.092, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#1d4ed8'; ctx.fillRect(0, 0, w, h * 0.6);
    ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.arc(w * 0.55, h * 0.45, 36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1e293b'; ctx.fillRect(0, h * 0.65, w, h * 0.35);
  });
  addWallCard(1.57, 0.09, 0.138, 0.092, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#38bdf8'; ctx.fillRect(16, h * 0.25, w - 32, h * 0.45);
  });
  // Color bar cards + "賞星月目"
  addWallCard(1.44, 0.04, 0.072, 0.135, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, w, h);
    ['#ef4444', '#f59e0b', '#22c55e', '#38bdf8', '#a855f7'].forEach((c, i) => {
      ctx.fillStyle = c; ctx.fillRect(14, 16 + i * 28, w - 28, 16);
    });
  });
  addWallCard(1.42, 0.12, 0.068, 0.125, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.arc(w / 2, h * 0.44, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 20px sans-serif'; ctx.fillText('賞星月目', 18, h - 18);
  });
  // Drink card + Otter-on-scooter postcard (lower right of center)
  addWallCard(1.33, -0.09, 0.135, 0.078, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#bae6fd'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(w * 0.36, 18, w * 0.28, h - 30);
  });
  addWallCard(1.24, 0.11, 0.195, 0.125, 0.004, 1.786, (ctx, w, h) => {
    ctx.fillStyle = '#fef3c7'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f97316'; ctx.fillRect(30, h * 0.62, 54, 16);
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(54, h * 0.44, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0f766e'; ctx.beginPath(); ctx.arc(132, h * 0.48, 20, 0, Math.PI * 2); ctx.fill();
  });

  // ── LAYER 1 (2 Floating 3D White Wire Grids, 1.8cm off wall, x = 1.772) ──
  addWireGrid(1.64, -0.34, 0.62, 0.38, 10, 6, whiteWireMat, 1.772); // Center white wire grid
  addWireGrid(1.62, 0.54, 0.64, 0.56, 10, 9, whiteWireMat, 1.772);  // Right large white wire grid

  // ── LAYER 2 (Clipped Items on Center & Right Wire Grids, 2.5–4.5cm off wall + 3D wooden clips) ──
  // Center Grid: Mini electric guitar blister pack + black pick
  addWallCard(1.68, -0.60, 0.088, 0.195, 0.016, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(w / 2, h * 0.68, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(w / 2 - 5, h * 0.22, 10, h * 0.42);
  }, 0, true);
  // Black guitar pick tucked below blister pack
  const pickMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 3), matteBlackMat);
  pickMesh.rotation.z = Math.PI / 2;
  pickMesh.position.set(1.758, 1.54, -0.59);
  wallDecorGroup.add(pickMesh);
  // Center Grid: 4-panel B&W comic, Snappp! John / フィルム デート, round badge, scalloped blue postcard, polaroid
  addWallCard(1.69, -0.43, 0.195, 0.14, 0.005, 1.758, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, 74, 50); ctx.strokeRect(102, 14, 74, 50);
    ctx.strokeRect(14, 74, 74, 50); ctx.strokeRect(102, 74, 74, 50);
  });
  addWallCard(1.81, -0.37, 0.095, 0.055, 0.005, 1.758, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h * 0.48);
    ctx.fillStyle = '#1d4ed8'; ctx.fillRect(0, h * 0.48, w, h * 0.52);
    ctx.fillStyle = '#1e3a8a'; ctx.font = 'bold 16px sans-serif'; ctx.fillText('Snappp! John', 12, 30);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px sans-serif'; ctx.fillText('フィルム デート', 10, 74);
  });
  // Round dark badge
  const roundBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.008, 18), new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.3 }));
  roundBadge.rotation.z = Math.PI / 2;
  roundBadge.position.set(1.756, 1.76, -0.28);
  wallDecorGroup.add(roundBadge);
  // Scalloped blue landscape postcard (top right of center grid)
  addWallCard(1.84, -0.10, 0.19, 0.125, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#bae6fd'; ctx.fillRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#60a5fa'; ctx.fillRect(14, h * 0.55, w - 28, h * 0.25);
  }, -0.12);
  // Polaroid on right of center grid
  addWallCard(1.71, -0.12, 0.10, 0.115, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#475569'; ctx.fillRect(14, 14, w - 28, h - 46);
  }, 0, true);
  // "低飲" cards + orange "BOOM BOOM BOOM" strip
  addWallCard(1.56, -0.51, 0.11, 0.11, 0.005, 1.758, (ctx, w, h) => {
    ctx.fillStyle = '#f1f5f9'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#334155'; ctx.font = 'bold 24px sans-serif'; ctx.fillText('低飲', 24, 54); ctx.fillText('低飲', 108, 54);
  });
  addWallCard(1.58, -0.32, 0.19, 0.068, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#ea580c'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#111827'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('BOOM BOOM BOOM', 8, 44);
  });
  // Translucent brown 35mm film strip along bottom of center grid + 3-animal white-border sticker in front!
  const filmMat = new THREE.MeshPhysicalMaterial({ color: 0x5c2e0e, roughness: 0.25, transparent: true, opacity: 0.78 });
  wallDecorGroup.add(makeBox(0.004, 0.052, 0.68, filmMat, 1.752, 1.47, -0.35, false));
  addWallCard(1.48, -0.30, 0.155, 0.135, 0.006, 1.744, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#60a5fa'; ctx.beginPath(); ctx.arc(w * 0.48, h * 0.38, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(w * 0.34, h * 0.64, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(w * 0.62, h * 0.66, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });

  // Right Wire Grid Clipped Items (z: +0.24..+0.84)
  // Top-left pink/coral cards
  addWallCard(1.88, 0.28, 0.085, 0.115, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#fda4af'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(w / 2, h * 0.5, 28, 0, Math.PI * 2); ctx.fill();
  }, 0.16);
  addWallCard(1.87, 0.35, 0.085, 0.115, 0.005, 1.754, (ctx, w, h) => {
    ctx.fillStyle = '#d8b4fe'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#4c1d95'; ctx.lineWidth = 4; ctx.strokeRect(20, 20, w - 40, h - 40);
  }, -0.18);
  // Yellow "對不起啦，我檢討一下" note + orange coffee pot sticker
  addWallCard(1.74, 0.33, 0.135, 0.135, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#fef08a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#475569'; ctx.font = '18px sans-serif'; ctx.fillText('對不起啦，', 28, 42); ctx.fillText('我檢討一下', 36, 70);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(68, 126, 20, 0, Math.PI * 2); ctx.arc(120, 126, 20, 0, Math.PI * 2); ctx.stroke();
  });
  addWallCard(1.63, 0.37, 0.085, 0.105, 0.006, 1.75, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c2410c'; ctx.fillRect(16, 20, w - 32, h - 34);
  }, -0.14);
  // Polaroid couple + "2023 X'MAS" black-frame polaroid (lower left of right grid)
  addWallCard(1.58, 0.26, 0.095, 0.115, 0.005, 1.752, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#334155'; ctx.fillRect(12, 12, w - 24, h - 42);
  }, 0, true);
  addWallCard(1.45, 0.33, 0.125, 0.155, 0.005, 1.752, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#09090b'; ctx.fillRect(14, 14, w - 28, h - 38);
    ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.arc(w / 2, h * 0.45, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e2e8f0'; ctx.font = '14px sans-serif'; ctx.fillText("2023 X'MAS", 52, h - 32);
  }, 0, true);
  // Two 4-strip photobooths + 4-panel comic + watercolor birds + cat family + guitar polaroid + "HAPPY 520"
  addWallCard(1.66, 0.45, 0.056, 0.18, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#facc15'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { ctx.fillStyle = '#334155'; ctx.fillRect(10, 10 + i * 44, w - 20, 34); }
  });
  addWallCard(1.57, 0.50, 0.058, 0.18, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { ctx.fillStyle = '#475569'; ctx.fillRect(10, 10 + i * 44, w - 20, 34); }
  });
  addWallCard(1.63, 0.58, 0.145, 0.115, 0.005, 1.758, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, 76, 44); ctx.strokeRect(102, 12, 76, 44);
    ctx.strokeRect(12, 66, 76, 44); ctx.strokeRect(102, 66, 76, 44);
  });
  addWallCard(1.49, 0.56, 0.11, 0.11, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#93c5fd'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7c2d12';
    [[45, 45], [130, 52], [65, 110], [138, 122]].forEach(([bx, by]) => {
      ctx.beginPath(); ctx.arc(bx, by, 10, 0, Math.PI * 2); ctx.fill();
    });
  });
  addWallCard(1.38, 0.59, 0.088, 0.075, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fb923c'; ctx.fillRect(28, 22, 48, 52);
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(104, 22, 48, 52);
  });
  addWallCard(1.40, 0.68, 0.078, 0.095, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#38bdf8'; ctx.fillRect(12, 12, w - 24, h - 38);
    ctx.fillStyle = '#1e3a8a'; ctx.fillRect(46, 36, 46, 66);
  }, 0, true);
  addWallCard(1.44, 0.77, 0.135, 0.105, 0.005, 1.756, (ctx, w, h) => {
    ctx.fillStyle = '#f472b6'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#93c5fd'; ctx.fillRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = '#1e1b4b'; ctx.font = 'bold 22px sans-serif'; ctx.fillText('HAPPY 520', 26, 46);
  });

  // ── LAYER 3 (Deep 3D Objects, 6–16cm off wall) ──
  // 1) Hanging Blue-Hat Penguin Plushie on transparent wall hook (far left, z = -1.12)
  const pinguGroup = new THREE.Group();
  pinguGroup.position.set(1.71, 1.54, -1.12);
  // Adhesive clear hook above penguin
  wallDecorGroup.add(makeBox(0.005, 0.075, 0.075, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }), 1.786, 1.72, -1.12, false));
  wallDecorGroup.add(makeBox(0.025, 0.012, 0.012, chromeMat, 1.772, 1.71, -1.12, false));
  const pinguBody = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 16), matteBlackMat);
  pinguBody.scale.set(0.82, 1.25, 0.85);
  const pinguBelly = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 14), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 }));
  pinguBelly.position.set(-0.026, -0.012, 0);
  const pinguBeak = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.036, 10), new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.5 }));
  pinguBeak.rotation.z = Math.PI / 2;
  pinguBeak.position.set(-0.064, 0.038, 0);
  // Knitted bumpy blue hat on penguin head
  const blueHatMat = new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.9 });
  const pinguHat = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), blueHatMat);
  pinguHat.scale.set(1.05, 0.72, 1.12);
  pinguHat.position.set(-0.01, 0.088, -0.012);
  // Orange webbed feet
  const pFootMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.75 });
  [-0.03, 0.03].forEach((fz) => {
    const pf = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), pFootMat);
    pf.scale.set(1.15, 0.65, 0.9);
    pf.position.set(-0.02, -0.092, fz);
    pinguGroup.add(pf);
  });
  pinguGroup.add(pinguBody, pinguBelly, pinguBeak, pinguHat);
  wallDecorGroup.add(pinguGroup);
  register(pinguGroup, 'pingu', '藍帽企鵝玩偶吊飾', '掛在黃牆左側掛鉤上的可愛藍帽企鵝！');

  // 2) Black Wire + Wood Wall Shelf under Center Grid (with "MOUSE" tag, "hello summer" succulent, mini grey basket — NO green-hat Kirby!)
  const wallShelfGrp = new THREE.Group();
  wallShelfGrp.position.set(1.71, 1.12, -0.35);
  // Wood bottom plank (14cm deep)
  wallShelfGrp.add(makeBox(0.145, 0.018, 0.38, woodMat, 0, 0, 0));
  // Black wire back grid & side guard rails
  for (let i = 0; i <= 8; i++) {
    wallShelfGrp.add(makeBox(0.005, 0.21, 0.005, blackWireMat, 0.068, 0.105, -0.19 + i * 0.0475, false));
  }
  for (let j = 0; j <= 4; j++) {
    wallShelfGrp.add(makeBox(0.005, 0.005, 0.38, blackWireMat, 0.068, 0.01 + j * 0.05, 0, false));
  }
  [-0.19, 0.19].forEach((sz) => {
    const sideBar = makeBox(0.145, 0.006, 0.006, blackWireMat, 0, 0.015, sz, false);
    const diagBar = makeBox(0.006, 0.23, 0.006, blackWireMat, 0.0, 0.11, sz, false);
    diagBar.rotation.z = 0.52;
    wallShelfGrp.add(sideBar, diagBar);
  });
  // "MOUSE" cutout tag on top of black wire back
  const mouseTagMat = makePrintedMat(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#b91c1c'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('MOUSE', 14, 44);
  });
  wallShelfGrp.add(makeFrontLabeledBox(0.006, 0.048, 0.095, paperEdgeMat, mouseTagMat, 0.062, 0.235, 0));
  // "hello summer" square glass pot with 3D green rosette succulent (left of shelf)
  const glassPotMat = new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.18, transparent: true, opacity: 0.7 });
  wallShelfGrp.add(makeBox(0.072, 0.075, 0.072, glassPotMat, -0.01, 0.046, -0.11));
  const succMat = new THREE.MeshStandardMaterial({ color: 0x5c8a58, roughness: 0.75 });
  for (let li = 0; li < 8; li++) {
    const ang = (li / 8) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.036, 6), succMat);
    petal.position.set(-0.01 + Math.cos(ang) * 0.018, 0.095, -0.11 + Math.sin(ang) * 0.018);
    petal.rotation.set(Math.sin(ang) * 0.55, 0, -Math.cos(ang) * 0.55);
    wallShelfGrp.add(petal);
  }
  // Mini grey shopping basket (center of shelf)
  const basketGreyMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.65 });
  wallShelfGrp.add(makeBox(0.075, 0.056, 0.105, basketGreyMat, -0.005, 0.038, 0.01));
  wallShelfGrp.add(makeBox(0.055, 0.045, 0.085, matteBlackMat, -0.005, 0.048, 0.01, false)); // Inner hollow shadow
  // Real Green-Hat Sword Kirby GLB on right side of wall wire shelf!
  loadAssetGLB(
    './sword_kirby.glb',
    0.15,
    new THREE.Vector3(-0.005, 0.01, 0.115),
    -Math.PI / 2,
    'sword_kirby',
    '綠帽持劍卡比（Sword Kirby）',
    '站在黃牆黑鐵網木頭層架右側的綠帽持劍卡比模型！',
    wallShelfGrp
  );
  wallDecorGroup.add(wallShelfGrp);
  register(wallShelfGrp, 'wall_wire_shelf', '黃牆鐵網木頭層架', '放著 hello summer 多肉玻璃盆栽、迷你灰購物籃與綠帽卡比！');

  // 3) Kraft-wrapped Yellow Dried Flower Bouquet (hanging on right wire grid)
  const bouquetGrp = new THREE.Group();
  bouquetGrp.position.set(1.72, 1.63, 0.66);
  const coneWrap = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0xc29b6f, roughness: 0.88, side: THREE.DoubleSide }));
  coneWrap.rotation.x = Math.PI;
  bouquetGrp.add(coneWrap);
  const flowerYellowMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.78 });
  [[-0.015, 0.065, -0.02], [0.005, 0.075, 0.015], [-0.01, 0.085, 0.0], [0.015, 0.06, -0.01]].forEach(([fx, fy, fz]) => {
    const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.022, 0), flowerYellowMat);
    fl.position.set(fx, fy, fz);
    bouquetGrp.add(fl);
  });
  wallDecorGroup.add(bouquetGrp);

  // 4) Screaming Yellow Rubber Chicken (hanging on right wire grid, knockable!)
  const rubberChickenGroup = new THREE.Group();
  rubberChickenGroup.position.set(1.715, 1.54, 0.74);
  const chickenMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
  const cBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.09, 6, 12), chickenMat);
  const cHead = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), chickenMat);
  cHead.position.set(-0.006, 0.072, 0);
  const cMouth = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
  cMouth.position.set(-0.024, 0.07, 0);
  const cFoot1 = makeBox(0.012, 0.04, 0.012, new THREE.MeshStandardMaterial({ color: 0xdc2626 }), 0, -0.082, -0.012, false);
  const cFoot2 = makeBox(0.012, 0.04, 0.012, new THREE.MeshStandardMaterial({ color: 0xdc2626 }), 0, -0.082, 0.012, false);
  rubberChickenGroup.add(cBody, cHead, cMouth, cFoot1, cFoot2);
  wallDecorGroup.add(rubberChickenGroup);
  register(rubberChickenGroup, 'rubber_chicken', '尖叫黃色橡膠雞', '掛在右邊鐵網上的尖叫雞，狂點 3 下可以把它打飛！');

  // 5) Red-Pouch "LANPAR" Charm in clear blister sleeve (far right of right grid)
  addWallCard(1.70, 0.80, 0.072, 0.135, 0.014, 1.748, (ctx, w, h) => {
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#dc2626'; ctx.fillRect(0, 0, w, 34);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px sans-serif'; ctx.fillText('LANPAR', 16, 24);
    ctx.fillStyle = '#ef4444'; ctx.fillRect(24, 52, w - 48, h - 72);
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(w / 2, h * 0.62, 18, 0, Math.PI * 2); ctx.fill();
  });

  wallDecorGroup.position.z = -0.18;
  roomGroup.add(wallDecorGroup);

  // Electronic Keyboard with 22 white + 15 black keys + Left Control Panel (Knobs, Wheels, Tone Buttons) + Wired Sustain Pedal!
  const kbGroup = new THREE.Group();
  kbGroup.add(makeBox(0.32, 0.075, 1.18, matteBlackMat, 0, 0.78, -0.04));
  const whiteKeyMat = new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.25 });
  const blackKeyMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.35 });
  const numWhite = 22;
  const keyPitch = 0.043;
  const startZ = -((numWhite - 1) * keyPitch) / 2 + 0.04;
  for (let k = 0; k < numWhite; k++) {
    const kz = startZ + k * keyPitch;
    kbGroup.add(makeBox(0.145, 0.022, 0.036, whiteKeyMat, -0.07, 0.824, kz));
    const noteInOctave = k % 7;
    if (noteInOctave !== 2 && noteInOctave !== 6 && k < numWhite - 1) {
      kbGroup.add(makeBox(0.09, 0.028, 0.022, blackKeyMat, -0.042, 0.84, kz + keyPitch * 0.5));
    }
  }
  // Left-side control panel (player faces +X, so player's LEFT is -Z: z = -0.61..-0.46)
  const kbCtrlGroup = new THREE.Group();
  kbCtrlGroup.add(makeBox(0.27, 0.012, 0.16, new THREE.MeshStandardMaterial({ color: 0x262b35, roughness: 0.45 }), 0, 0.82, -0.535, false));
  // Pitch-bend & Modulation wheels
  [-0.57, -0.535].forEach((wz) => {
    kbCtrlGroup.add(makeBox(0.075, 0.018, 0.02, matteBlackMat, -0.075, 0.828, wz, false));
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.014, 14), new THREE.MeshStandardMaterial({ color: 0x101217, roughness: 0.35 }));
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(-0.075, 0.832, wz);
    kbCtrlGroup.add(wheel);
  });
  // 3 Rotary tone knobs
  [-0.585, -0.535, -0.485].forEach((kz) => {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.022, 12), chromeMat);
    knob.position.set(0.02, 0.835, kz);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 12), matteBlackMat);
    cap.position.set(0.02, 0.848, kz);
    kbCtrlGroup.add(knob, cap);
  });
  // 4 Illuminated tone selector buttons (Red, Cyan, Amber, Green)
  [0xef4444, 0x38bdf8, 0xf59e0b, 0x22c55e].forEach((col, bi) => {
    const btnMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.3 });
    kbCtrlGroup.add(makeBox(0.022, 0.012, 0.022, btnMat, 0.085, 0.831, -0.59 + bi * 0.036, false));
  });
  kbGroup.add(kbCtrlGroup);
  register(kbCtrlGroup, 'keyboard_controls', '電子琴左側音色控制區', '點擊旋鈕／按鈕切換電子琴音色（鋼琴／電鋼琴／合成器／弦樂）！');

  // Dual X-Stand
  [-0.36, 0.36].forEach((lz) => {
    const legA = makeBox(0.036, 0.84, 0.036, matteBlackMat, 0, 0.4, lz);
    legA.rotation.z = 0.44;
    const legB = makeBox(0.036, 0.84, 0.036, matteBlackMat, 0, 0.4, lz);
    legB.rotation.z = -0.44;
    kbGroup.add(legA, legB, makeBox(0.42, 0.025, 0.04, matteBlackMat, 0, 0.015, lz));
  });
  kbGroup.add(makeBox(0.035, 0.035, 0.74, matteBlackMat, 0, 0.4, 0));

  // Wired Sustain Pedal under keyboard with physical black cable connected to keyboard rear body
  const pedalGroup = new THREE.Group();
  pedalGroup.add(makeBox(0.14, 0.026, 0.08, matteBlackMat, -0.06, 0.013, 0.04));
  const pedalTongue = makeBox(0.085, 0.008, 0.042, chromeMat, -0.14, 0.02, 0.04);
  pedalTongue.rotation.z = -0.14;
  pedalGroup.add(pedalTongue);
  const pedalCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.01, 0.018, 0.04),
    new THREE.Vector3(0.14, 0.025, 0.06),
    new THREE.Vector3(0.16, 0.28, 0.02),
    new THREE.Vector3(0.14, 0.56, -0.04),
    new THREE.Vector3(0.12, 0.76, -0.08)
  ]);
  const pedalCable = new THREE.Mesh(new THREE.TubeGeometry(pedalCableCurve, 22, 0.005, 6, false), matteBlackMat);
  pedalGroup.add(pedalCable);
  kbGroup.add(pedalGroup);

  kbGroup.position.set(1.52, 0, -0.82);
  roomGroup.add(kbGroup);
  register(kbGroup, 'keyboard', '61鍵電子琴', '點擊彈奏目前音色，或點擊左側旋鈕／按鈕切換不同音色！');

  // MIDI/USB Cable cleanly routed from Electronic Keyboard to Desk Type-C Hub (x=0.25, y=0.79, z=-1.72) strictly inside room (ZERO wall clipping!)
  const kbHubCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.56, 0.77, -1.32),
    new THREE.Vector3(1.71, 0.71, -1.42),
    new THREE.Vector3(1.71, 0.71, -1.56),
    new THREE.Vector3(1.42, 0.72, -1.58),
    new THREE.Vector3(0.85, 0.73, -1.62),
    new THREE.Vector3(0.32, 0.76, -1.68),
    new THREE.Vector3(0.25, 0.79, -1.72)
  ]);
  const kbHubCable = new THREE.Mesh(new THREE.TubeGeometry(kbHubCurve, 28, 0.0055, 6, false), matteBlackMat);
  kbHubCable.userData.nonPickable = true;
  roomGroup.add(kbHubCable);

  // Clothes Rack with Real Transparent-Cutout Wardrobe Shirts (Rotated 90° perpendicular to rod, hat removed!)
  const rackGroup = new THREE.Group();
  rackGroup.add(makeBox(0.36, 0.04, 0.95, matteBlackMat, 0, 0.05, 0));
  rackGroup.add(makeBox(0.03, 1.48, 0.03, matteBlackMat, 0, 0.76, -0.45));
  rackGroup.add(makeBox(0.03, 1.48, 0.03, matteBlackMat, 0, 0.76, 0.45));
  rackGroup.add(makeBox(0.03, 0.03, 0.94, matteBlackMat, 0, 1.48, 0));
  tex.clothesTextures.forEach((cTex, i) => {
    const gz = -0.3 + i * 0.2;
    const garmentGroup = new THREE.Group();
    garmentGroup.position.set(0, 1.15, gz);
    // Natural rounded 3D fabric thickness using 5 beveled/inset stacked layers along Z
    const layers = [
      { dz: -0.017, sc: 0.94, tint: 0xdadada },
      { dz: -0.009, sc: 0.98, tint: 0xefefef },
      { dz: 0.0, sc: 1.0, tint: 0xffffff },
      { dz: 0.009, sc: 0.98, tint: 0xefefef },
      { dz: 0.017, sc: 0.94, tint: 0xdadada }
    ];
    layers.forEach((ly) => {
      const mat = new THREE.MeshStandardMaterial({
        map: cTex,
        color: ly.tint,
        transparent: true,
        alphaTest: 0.28,
        side: THREE.DoubleSide,
        roughness: 0.84
      });
      const slice = new THREE.Mesh(new THREE.PlaneGeometry(0.42 * ly.sc, 0.56 * ly.sc), mat);
      slice.position.z = ly.dz;
      garmentGroup.add(slice);
    });
    // Rounded shoulder hanger bar + chrome hook
    const hangerBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.28, 6, 10), darkWoodFurnMat);
    hangerBar.rotation.z = Math.PI / 2;
    hangerBar.position.set(0, 0.255, 0);
    const hook = makeBox(0.012, 0.075, 0.012, chromeMat, 0, 0.295, 0, false);
    garmentGroup.add(hangerBar, hook);
    rackGroup.add(garmentGroup);
  });
  rackGroup.position.set(1.48, 0, 0.56);
  roomGroup.add(rackGroup);
  register(rackGroup, 'clothes_rack', '我的落地衣架（衣櫥真實衣物）', '點擊開啟你的衣櫥穿搭管理系統！');

  // Taiwanese Rectangular Red Plastic Mesh Laundry Basket
  const basketGroup = new THREE.Group();
  const basketMeshMat = new THREE.MeshStandardMaterial({
    map: tex.redMeshTex,
    transparent: true,
    alphaTest: 0.2,
    side: THREE.DoubleSide,
    roughness: 0.55
  });
  const bw = 0.34, bh = 0.34, bd = 0.44;
  const sideF = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), basketMeshMat);
  sideF.position.set(0, bh / 2, bd / 2);
  const sideB = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), basketMeshMat);
  sideB.position.set(0, bh / 2, -bd / 2);
  const sideL = new THREE.Mesh(new THREE.PlaneGeometry(bd, bh), basketMeshMat);
  sideL.rotation.y = Math.PI / 2;
  sideL.position.set(-bw / 2, bh / 2, 0);
  const sideR = new THREE.Mesh(new THREE.PlaneGeometry(bd, bh), basketMeshMat);
  sideR.rotation.y = Math.PI / 2;
  sideR.position.set(bw / 2, bh / 2, 0);
  const redSolidMat = new THREE.MeshStandardMaterial({ color: 0xd63333, roughness: 0.5 });
  const basketBottom = makeBox(bw, 0.015, bd, redSolidMat, 0, 0.008, 0);
  // Rectangular top rim
  basketGroup.add(
    makeBox(bw + 0.03, 0.025, 0.025, redSolidMat, 0, bh, bd / 2, false),
    makeBox(bw + 0.03, 0.025, 0.025, redSolidMat, 0, bh, -bd / 2, false),
    makeBox(0.025, 0.025, bd + 0.03, redSolidMat, -bw / 2, bh, 0, false),
    makeBox(0.025, 0.025, bd + 0.03, redSolidMat, bw / 2, bh, 0, false),
    sideF, sideB, sideL, sideR, basketBottom
  );
  basketGroup.position.set(1.48, 0, -0.04);
  roomGroup.add(basketGroup);
  register(basketGroup, 'basket', '台式長方紅色網格洗衣籃', '狂點 3 下可以把洗衣籃踢翻喔！');

  // Christmas Lights Wire + Desk Switch Box (at right corner of desk)
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.76, 2.02, -1.6),
    new THREE.Vector3(1.76, 1.35, -1.62),
    new THREE.Vector3(1.64, 0.81, -1.62)
  ]);
  roomGroup.add(new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 12, 0.005, 6, false), matteBlackMat));
  const xmasSwitchBox = makeBox(0.08, 0.04, 0.08, new THREE.MeshStandardMaterial({ color: 0xf1f5f9 }), 1.62, 0.8, -1.62);
  const swBtnRed = makeBox(0.025, 0.015, 0.025, new THREE.MeshStandardMaterial({ color: 0xd63434, emissive: 0xd63434, emissiveIntensity: 0.8 }), 1.62, 0.825, -1.62, false);
  roomGroup.add(xmasSwitchBox, swBtnRed);
  register(xmasSwitchBox, 'xmas_switch', '桌邊聖誕燈開關盒', '沿著電線連到黃牆聖誕串燈，點擊直接切換燈飾！');

  // ── 8. CEILING FAN LIGHT ───────────────────────────────────────────────
  const fanGroup = new THREE.Group();
  fanGroup.add(makeBox(0.05, 0.28, 0.05, new THREE.MeshStandardMaterial({ color: 0xe8e8e8 }), 0, 2.7, 0, false));
  const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 20), new THREE.MeshStandardMaterial({ color: 0xf5f5f5 }));
  fanHub.position.set(0, 2.54, 0);
  const fanBlades = new THREE.Group();
  fanBlades.position.set(0, 2.56, 0);
  for (let i = 0; i < 5; i++) {
    const blade = makeBox(0.55, 0.015, 0.12, new THREE.MeshStandardMaterial({ color: 0xf4f4f0 }), 0.34, 0, 0, false);
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 5) * Math.PI * 2;
    pivot.add(blade);
    fanBlades.add(pivot);
  }
  const fanBulbMat = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xffe4a0, emissiveIntensity: 1.5 });
  const fanBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), fanBulbMat);
  fanBulb.position.set(0, 2.44, 0);
  fanGroup.add(fanHub, fanBlades, fanBulb);
  roomGroup.add(fanGroup);

  scene.add(roomGroup);

  // ── Knockable Physics System (Avoids Character & Goose Collision!) ─────
  const knockables = new Map();
  function setupKnockable(id, obj) {
    knockables.set(id, {
      obj,
      basePos: obj.position.clone(),
      baseRot: obj.rotation.clone(),
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      clicks: 0,
      lastClick: 0,
      knocked: false,
      recoverTimer: 0
    });
  }
  setupKnockable('lime_cushion', chairGroup);
  setupKnockable('seal_plush', sealGroup);
  setupKnockable('rubber_chicken', rubberChickenGroup);
  setupKnockable('basket', basketGroup);

  function triggerKnockCheck(id) {
    const k = knockables.get(id);
    if (!k) return false;
    const now = performance.now();
    k.clicks = now - k.lastClick < 650 ? k.clicks + 1 : 1;
    k.lastClick = now;
    if (k.clicks >= 3) {
      k.knocked = true;
      k.recoverTimer = 3.2;
      k.vel.set((Math.random() - 0.5) * 2.2, 2.5 + Math.random() * 1.0, (Math.random() - 0.5) * 2.2);
      k.angVel.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      k.clicks = 0;
      return true;
    }
    return false;
  }

  function replaceFramePhoto(file) {
    const url = URL.createObjectURL(file);
    new THREE.TextureLoader().load(url, (newTex) => {
      newTex.colorSpace = THREE.SRGBColorSpace;
      framePhotoMat.map = newTex;
      framePhotoMat.needsUpdate = true;
      URL.revokeObjectURL(url);
    });
  }

  function loadCabinetGLB(file, onLoaded = null) {
    const url = URL.createObjectURL(file);
    const cleanTitle = (file?.name || '自訂模型').replace(/\.glb$/i, '');
    gltfLoader.load(
      url,
      (gltf) => {
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const targetSize = onLoaded ? 0.40 : 0.28;
        const scale = targetSize / maxDim;
        model.scale.setScalar(scale);
        const scaledBox = new THREE.Box3().setFromObject(model);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        model.position.x -= center.x;
        model.position.z -= center.z;
        model.position.y -= scaledBox.min.y;
        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        URL.revokeObjectURL(url);
        if (typeof onLoaded === 'function') {
          const wrapper = new THREE.Group();
          wrapper.add(model);
          onLoaded(wrapper, cleanTitle);
        } else {
          cabinetModelSlot.clear();
          cabinetModelSlot.add(model);
        }
      },
      undefined,
      () => URL.revokeObjectURL(url)
    );
  }

  let sealAside = false;
  function setSealAside(aside) {
    sealAside = aside;
  }

  let tvAnimAccum = 0;
  function update(dt) {
    if (tvChannel > 0) {
      tvAnimAccum += dt;
      if (tvAnimAccum >= 0.12) {
        tvAnimAccum = 0;
        drawTvFrame(performance.now() * 0.001);
      }
    }
    doorOpenAngle += (doorOpenTarget - doorOpenAngle) * Math.min(1, dt * 7);
    doorPivot.rotation.y = doorOpenAngle;

    // Animate all apartment & wardrobe hinged doors
    animatedDoors.forEach((d) => {
      d.angle += (d.target - d.angle) * Math.min(1, dt * 7);
      d.pivot.rotation.y = d.angle;
    });
    // Door leaves only push characters clear when actively CLOSING — NEVER trap or push when a door is open!
    const movingDoorStates = [...animatedDoors, entryDoorState];
    const occupants = getCharacterPositions();
    movingDoorStates.forEach((d) => {
      if (!d.panel) return;
      if (d.id?.startsWith('door_wardrobe') || d.id?.startsWith('door_cab')) return;
      const curAngle = d === entryDoorState ? doorOpenAngle : d.angle;
      const tgtAngle = d === entryDoorState ? doorOpenTarget : d.target;
      const isClosing = Math.abs(curAngle - tgtAngle) > 0.03 && Math.abs(tgtAngle) < 0.05;
      if (!isClosing) return;
      collisionBox.setFromObject(d.panel);
      occupants.forEach((cp) => {
        nearestPoint.set(THREE.MathUtils.clamp(cp.x, collisionBox.min.x, collisionBox.max.x), 0,
          THREE.MathUtils.clamp(cp.z, collisionBox.min.z, collisionBox.max.z));
        const dx = cp.x - nearestPoint.x, dz = cp.z - nearestPoint.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.24) {
          const nx = dist > 0.001 ? dx / dist : (cp.x < d.pivot.position.x ? -1 : 1);
          const nz = dist > 0.001 ? dz / dist : 0;
          cp.x = nearestPoint.x + nx * 0.26;
          cp.z = nearestPoint.z + nz * 0.26;
        }
      });
    });
    // Animate balcony glass sliding doors & bedroom sliding window sash
    animatedSliders.forEach((s) => {
      if (!s.grp) return;
      s.offset += (s.target - s.offset) * Math.min(1, dt * 6);
      s.grp.position.z = s.baseZ + s.offset;
    });
    // Animate interactive bathroom toilets (lid open/close + swirling flush water + poop drain)
    animatedToilets.forEach((t) => {
      const targetLid = t.lidOpen ? -Math.PI * 0.46 : 0;
      t.lidAngle += (targetLid - t.lidAngle) * Math.min(1, dt * 8);
      t.lidPivot.rotation.x = t.lidAngle;
      if (t.flushTimer > 0) {
        t.flushTimer = Math.max(0, t.flushTimer - dt);
        const swirl = t.flushTimer / 1.6;
        t.waterDisc.rotation.y += dt * 16;
        t.waterDisc.scale.setScalar(0.75 + Math.sin(swirl * Math.PI) * 0.32);
        t.waterDisc.position.y = 0.34 - Math.sin(swirl * Math.PI) * 0.04;
        if (t.poopGroup.visible) {
          t.poopGroup.rotation.y += dt * 18;
          t.poopGroup.scale.setScalar(Math.max(0.01, swirl));
          if (swirl < 0.08) t.poopGroup.visible = false;
        }
      } else {
        t.waterDisc.scale.setScalar(1);
        t.waterDisc.position.y = 0.34;
      }
    });

    // Move Seal plushie aside cleanly when sleeping so they don't overlap!
    const targetSealX = sealAside ? -1.52 : -1.18;
    const targetSealZ = sealAside ? 0.32 : -0.22;
    if (!knockables.get('seal_plush')?.knocked) {
      sealGroup.position.x += (targetSealX - sealGroup.position.x) * Math.min(1, dt * 5);
      sealGroup.position.z += (targetSealZ - sealGroup.position.z) * Math.min(1, dt * 5);
    }

    const targetLouverRot = acOn ? -0.65 : 0.0;
    acLouver.rotation.z += (targetLouverRot - acLouver.rotation.z) * Math.min(1, dt * 6);

    const charPositions = getCharacterPositions();
    knockables.forEach((k) => {
      if (!k.knocked) return;
      k.vel.y -= 9.8 * dt;
      k.obj.position.addScaledVector(k.vel, dt);
      // Bounce away from characters & room walls so it never clips through them
      charPositions.forEach((cp) => {
        const dx = k.obj.position.x - cp.x;
        const dz = k.obj.position.z - cp.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.45 && dist > 0.001) {
          k.obj.position.x += (dx / dist) * (0.45 - dist);
          k.obj.position.z += (dz / dist) * (0.45 - dist);
          k.vel.x = (dx / dist) * 1.4;
          k.vel.z = (dz / dist) * 1.4;
        }
      });
      k.obj.position.x = THREE.MathUtils.clamp(k.obj.position.x, -1.55, 1.55);
      k.obj.position.z = THREE.MathUtils.clamp(k.obj.position.z, -1.9, 2.2);

      k.obj.rotation.x += k.angVel.x * dt;
      k.obj.rotation.y += k.angVel.y * dt;
      k.obj.rotation.z += k.angVel.z * dt;
      const floorY = k.basePos.y;
      if (k.obj.position.y < floorY) {
        k.obj.position.y = floorY;
        k.vel.y = Math.abs(k.vel.y) * 0.35;
        k.vel.x *= 0.6;
        k.vel.z *= 0.6;
        k.angVel.multiplyScalar(0.5);
      }
      k.recoverTimer -= dt;
      if (k.recoverTimer <= 0) {
        k.obj.position.lerp(k.basePos, 0.12);
        k.obj.rotation.x += (k.baseRot.x - k.obj.rotation.x) * 0.12;
        k.obj.rotation.y += (k.baseRot.y - k.obj.rotation.y) * 0.12;
        k.obj.rotation.z += (k.baseRot.z - k.obj.rotation.z) * 0.12;
        if (k.obj.position.distanceTo(k.basePos) < 0.02) {
          k.obj.position.copy(k.basePos);
          k.obj.rotation.copy(k.baseRot);
          k.knocked = false;
        }
      }
    });

    // Roman Shade folding animation (2x slower, graceful rolling!)
    romanOpenProgress += (romanOpenTarget - romanOpenProgress) * Math.min(1, dt * 2.4);
    pleats.forEach((pleat, i) => {
      const normalY = -i * pleatHeight - pleatHeight / 2;
      const foldedY = -i * 0.032 - 0.04;
      pleat.position.y = THREE.MathUtils.lerp(normalY, foldedY, romanOpenProgress);
      pleat.rotation.z = THREE.MathUtils.lerp(0, i % 2 === 0 ? 0.35 : -0.35, romanOpenProgress);
    });

    if (chefBounce > 0) {
      chefBounce = Math.max(0, chefBounce - dt);
      const p = 1 - chefBounce / 0.8;
      chefPenguinAnchor.position.y = 0.78 + Math.sin(p * Math.PI) * 0.1;
      chefPenguinAnchor.rotation.y = 0.25 + p * Math.PI * 2;
    } else {
      chefPenguinAnchor.position.y = 0.78;
      chefPenguinAnchor.rotation.y = 0.25;
    }

    // Entrance Snowman happy bounce + spin + hat tip animation
    if (snowmanBounce > 0) {
      snowmanBounce = Math.max(0, snowmanBounce - dt);
      const sp = 1 - snowmanBounce / 1.1;
      snowman.position.y = Math.abs(Math.sin(sp * Math.PI * 2)) * 0.22;
      snowman.rotation.y = sp * Math.PI * 2;
      smHatGrp.position.y = 1.23 + Math.sin(sp * Math.PI) * 0.18;
      smHatGrp.rotation.z = Math.sin(sp * Math.PI) * 0.35;
    } else {
      snowman.position.y = 0;
      snowman.rotation.y = 0;
      smHatGrp.position.y = 1.23;
      smHatGrp.rotation.z = 0;
    }

    // Smooth sliding elevator double doors (10F & 1F) with 5-second auto-close
    if (elev5Open && elev5AutoCloseTimer > 0) {
      elev5AutoCloseTimer = Math.max(0, elev5AutoCloseTimer - dt);
      if (elev5AutoCloseTimer === 0) elev5Open = false;
    }
    if (elev1Open && elev1AutoCloseTimer > 0) {
      elev1AutoCloseTimer = Math.max(0, elev1AutoCloseTimer - dt);
      if (elev1AutoCloseTimer === 0) elev1Open = false;
    }
    elev5Progress += ((elev5Open ? 1 : 0) - elev5Progress) * Math.min(1, dt * 6);
    elev5DoorL.position.z = 11.73 - elev5Progress * 0.46;
    elev5DoorR.position.z = 12.27 + elev5Progress * 0.46;
    elev1Progress += ((elev1Open ? 1 : 0) - elev1Progress) * Math.min(1, dt * 6);
    elev1DoorL.position.z = 11.73 - elev1Progress * 0.46;
    elev1DoorR.position.z = 12.27 + elev1Progress * 0.46;

    // Bottom-hinged moat drawbridge gate on 阿鵝's cage (lays flat outward when open!)
    cageGateProgress += ((cageGateOpen ? 1 : 0) - cageGateProgress) * Math.min(1, dt * 7);
    cageGate.rotation.x = -cageGateProgress * Math.PI * 0.52;

    // Entryway poop cabinet lower double doors open/close
    const targetCabAngle = entryCabOpen ? Math.PI * 0.55 : 0;
    entryCabAngle += (targetCabAngle - entryCabAngle) * Math.min(1, dt * 7);
    entryCabDoorLPivot.rotation.y = -entryCabAngle;
    entryCabDoorRPivot.rotation.y = entryCabAngle;

    // Animated bathroom & kitchen sink faucets running water shimmer & splash ripple
    const nowSec = performance.now() * 0.001;
    animatedFaucets.forEach((f) => {
      if (!f.on) return;
      const pulse = 0.85 + Math.sin(nowSec * 22) * 0.16;
      f.waterStream.scale.set(pulse, 1, pulse);
      const rip = 0.7 + ((nowSec * 2.8) % 1) * 0.65;
      f.splashRing.scale.set(rip, rip, 1);
      f.splashRing.material.opacity = 0.78 - ((nowSec * 2.8) % 1) * 0.35;
    });

    // 1F Lobby Butler subtle idle breathing, gentle look-around & interactive wave
    butlerBody.position.y = Math.sin(nowSec * 1.9) * 0.012;
    butlerHead.rotation.y = Math.sin(nowSec * 0.85) * 0.18;
    butlerHead.rotation.x = Math.sin(nowSec * 1.3) * 0.04;
    if (butlerWaveTimer > 0) {
      butlerWaveTimer = Math.max(0, butlerWaveTimer - dt);
      butlerArmR.rotation.x = -2.2 + Math.sin(nowSec * 12) * 0.25;
      butlerArmR.rotation.z = 0.35 + Math.sin(nowSec * 10) * 0.22;
    } else {
      butlerArmR.rotation.x *= 0.88;
      butlerArmR.rotation.z = Math.sin(nowSec * 1.4) * 0.04;
    }

    // Kitchen gas stove realistic flickering flame tongues & warm/blue glow
    if (stoveOn) {
      flameTongues.forEach((ft) => {
        const flick = 0.72 + Math.sin(nowSec * 24 + ft.phase) * 0.28 + Math.cos(nowSec * 37 + ft.phase * 1.7) * 0.12;
        ft.tongue.scale.set(0.92 + flick * 0.14, Math.max(0.45, flick), 0.92 + flick * 0.14);
        ft.tip.scale.setScalar(Math.max(0.4, flick * 0.95));
      });
      stoveLight.intensity = 0.62 + Math.sin(nowSec * 24) * 0.14;
    }

    // Kitchen Refrigerator upper & lower doors smooth open/close
    const targetFridgeAngle = fridgeOpen ? -1.62 : 0;
    fridgeAngle += (targetFridgeAngle - fridgeAngle) * Math.min(1, dt * 7);
    fridgeUpperPivot.rotation.y = fridgeAngle;
    fridgeLowerPivot.rotation.y = fridgeAngle;

    // 1F Lobby & Courtyard Christmas Tree subtle bulb twinkle
    lobbyXmasBulbs.forEach((lb) => {
      lb.mat.emissiveIntensity = 1.45 + Math.sin(nowSec * 3.1 + lb.phase) * 0.65;
    });

    // Work Balcony washing machine spinning drum & blinking cyan LED
    if (washerRunning) {
      washDrumSpin.rotation.z -= dt * 7.5;
      washLedRunMat.color.setHex(Math.sin(nowSec * 8) > 0 ? 0x38bdf8 : 0x0284c7);
    }

    // Animated Central Courtyard Fountain (rising water jet pulse & expanding splash ripples)
    courtyardFountains.forEach((ft) => {
      const jetPulse = 0.90 + Math.sin(nowSec * 9.5) * 0.12;
      ft.mainJet.scale.set(0.92 + Math.sin(nowSec * 14) * 0.10, jetPulse, 0.92 + Math.cos(nowSec * 14) * 0.10);
      ft.mainCrown.position.y = 3.24 + Math.sin(nowSec * 9.5) * 0.14;
      const crScale = 0.88 + Math.sin(nowSec * 11) * 0.16;
      ft.mainCrown.scale.set(crScale, crScale, crScale);
      const p1 = (nowSec * 0.65) % 1;
      const p2 = (nowSec * 0.65 + 0.5) % 1;
      ft.ripple1.scale.setScalar(0.85 + p1 * 1.95);
      ft.ripple1.material.opacity = (1 - p1) * 0.65;
      ft.ripple2.scale.setScalar(0.85 + p2 * 1.95);
      ft.ripple2.material.opacity = (1 - p2) * 0.65;
    });
  }

  function setOtherRoomsVisible(visible) {
    otherRoomsGroup.visible = Boolean(visible);
  }

  function setOtherXmasVisible(visible) {
    otherXmasGroup.visible = Boolean(visible);
  }

  // Swept-position collision for both first-person and character walking:
  // Blocks walls, CLOSED doors (never gets stuck on open doors!), and all solid furniture/tables/chairs!
  const FURNITURE_OBSTACLES = [
    // Our bedroom walls (north, east, west, entryway north)
    { x0: -1.92, x1: 1.92, z0: -2.34, z1: -2.18 },
    { x0: 1.79, x1: 1.92, z0: -2.28, z1: 1.58 },
    { x0: 1.85, x1: 2.84, z0: 1.49, z1: 1.62 },
    { x0: -1.92, x1: -1.78, z0: -2.28, z1: 2.6 },
    { x0: -1.92, x1: 2.84, z0: 2.49, z1: 2.63 },
    // Our bedroom furniture
    { x0: -1.8, x1: -0.61, z0: -1.62, z1: 1.64 },  // Tatami bed
    { x0: -1.78, x1: -0.72, z0: -2.2, z1: -1.61 }, // Headboard 6-mirror cabinet
    { x0: -0.73, x1: 1.68, z0: -2.22, z1: -1.5 },  // Computer desk
    { x0: 0.25, x1: 0.71, z0: -1.46, z1: -1.02 },  // Desk chair
    { x0: -1.8, x1: -0.63, z0: 1.64, z1: 2.5 },    // Foot wardrobe + 4-tier display cabinet
    { x0: 1.32, x1: 1.72, z0: -1.42, z1: -0.22 },  // Electronic keyboard (shifted left/-Z)
    { x0: 1.3, x1: 1.68, z0: -0.24, z1: 0.16 },    // Laundry basket (shifted left/-Z)
    { x0: 1.28, x1: 1.68, z0: 0.18, z1: 0.96 },    // Clothes rack (shifted left/-Z)
    { x0: 1.12, x1: 1.72, z0: 0.88, z1: 1.48 },    // Christmas tree (clear of entryway!)
    // Dining room (round table + 5 chairs + sideboard)
    { x0: 1.13, x1: 2.57, z0: 7.73, z1: 9.17 },    // Round dining table
    { x0: -0.05, x1: 1.35, z0: 6.34, z1: 6.76 },   // Dining sideboard
    // Living room (L-sofa + coffee table + TV console & side towers)
    { x0: 5.05, x1: 7.75, z0: 6.66, z1: 7.62 },    // Sofa main
    { x0: 7.48, x1: 8.42, z0: 6.68, z1: 8.35 },    // Sofa chaise
    { x0: 5.56, x1: 6.84, z0: 8.2, z1: 8.9 },      // Coffee table
    { x0: 3.86, x1: 7.74, z0: 10.04, z1: 10.56 },  // TV console & towers
    { x0: 8.42, x1: 9.48, z0: 6.32, z1: 6.78 },    // Entryway tall wooden cabinet
    { x0: 3.70, x1: 4.06, z0: 3.00, z1: 4.64 },    // Hallway console cabinet
    // Kitchen & Work Balcony
    { x0: -1.94, x1: 0.84, z0: 12.02, z1: 12.7 },  // Kitchen counter
    { x0: 0.86, x1: 1.58, z0: 11.84, z1: 12.6 },   // Refrigerator
    { x0: -1.66, x1: -0.98, z0: 6.72, z1: 7.38 },  // Washing machine
    // Bathrooms (vanities, bathtub, toilets)
    { x0: 1.95, x1: 2.5, z0: -0.62, z1: 0.22 },    // Guest bath vanity
    { x0: 2.0, x1: 2.62, z0: 0.58, z1: 1.12 },     // Guest toilet
    { x0: 4.16, x1: 5.84, z0: -2.2, z1: -1.4 },    // Master bathtub
    { x0: 4.18, x1: 4.74, z0: 0.2, z1: 1.1 },      // Master bath vanity
    { x0: 4.18, x1: 4.82, z0: -0.72, z1: -0.18 },  // Master toilet
    // Piano study
    { x0: 7.4, x1: 8.9, z0: 2.55, z1: 3.36 },      // Upright piano
    { x0: 7.76, x1: 8.54, z0: 3.5, z1: 3.86 },     // Piano bench
    { x0: 6.04, x1: 7.28, z0: 2.52, z1: 3.20 },    // Piano study desk (left of piano)
    { x0: 6.42, x1: 6.90, z0: 3.32, z1: 3.78 },    // Piano study chair
    // Master bedroom
    { x0: 7.56, x1: 9.58, z0: -1.12, z1: 0.72 },   // Master bed
    { x0: 9.06, x1: 9.54, z0: -1.66, z1: -1.18 },  // Nightstand N
    { x0: 9.06, x1: 9.54, z0: 0.78, z1: 1.26 },    // Nightstand S
    { x0: 5.98, x1: 6.42, z0: -1.02, z1: 0.62 },   // Master TV console
    // Bedroom 2
    { x0: -1.75, x1: 0.18, z0: 3.66, z1: 5.24 },   // Bedroom 2 bed
    { x0: 0.72, x1: 2.38, z0: 2.65, z1: 3.25 },    // Bedroom 2 wardrobe
    { x0: 0.22, x1: 1.48, z0: 5.55, z1: 6.18 }     // Bedroom 2 desk
  ];
  // Add the 5 dining chairs around the round dining table
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.3;
    const cx = 1.85 + Math.cos(ang) * 0.98;
    const cz = 8.45 + Math.sin(ang) * 0.98;
    FURNITURE_OBSTACLES.push({ x0: cx - 0.22, x1: cx + 0.22, z0: cz - 0.22, z1: cz + 0.22 });
  }

  const collisionBox = new THREE.Box3();
  const nearestPoint = new THREE.Vector3();

  function isOverSolidFloor(x, z) {
    if (currentFloor === '1F') {
      if (x >= 6.88 && x <= 12.95 && z >= 9.9 && z <= 17.15) return true; // 1F Elevator Lobby
      if (x >= 9.8 && x <= 62.0 && z >= -6.2 && z <= 39.0) return true;  // Full Enclosed 1F Community Courtyard
      if (x >= 27.2 && x <= 38.4 && z >= -34.0 && z <= -6.0) return true; // 2-Story Main Lobby + Sidewalk
      if (x >= 5.54 && x <= 6.95 && z >= 11.34 && z <= 12.66) return true; // 1F Elevator cabin
      return false;
    }
    // 10F Apartment + Balconies + Kitchen + Elevator Hallway + Elevator Cabin
    if (x >= -2.05 && x <= 9.68 && z >= -2.32 && z <= 10.68) return true;
    if (x >= 9.65 && x <= 11.08 && z >= 6.22 && z <= 10.68) return true; // Front balcony
    if (x >= -2.08 && x <= -0.52 && z >= 6.22 && z <= 10.68) return true; // Work balcony
    if (x >= -2.08 && x <= 1.68 && z >= 10.62 && z <= 12.78) return true; // Kitchen
    if (x >= 6.88 && x <= 10.22 && z >= 10.62 && z <= 14.42) return true; // 10F Elevator hallway
    if (x >= 5.54 && x <= 6.95 && z >= 11.34 && z <= 12.66) return true; // 10F Elevator cabin
    return false;
  }

  function canMoveFirstPerson(fromPos, toPos, radius = 0.2, footY = 0) {
    const distance = Math.hypot(toPos.x - fromPos.x, toPos.z - fromPos.z);
    const steps = Math.max(1, Math.ceil(distance / 0.08));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const x = THREE.MathUtils.lerp(fromPos.x, toPos.x, t);
      const z = THREE.MathUtils.lerp(fromPos.z, toPos.z, t);

      if (currentFloor === '1F') {
        const inElev1Z = z > 11.42 && z < 12.58;
        // 1F Elevator thick sliding door (x=6.80, thickness 0.085) & strict cabin mirror/wall collision!
        if (inElev1Z && Math.abs(x - 6.80) < 0.08 + radius && elev1Progress < 0.45) return false;
        if (x < 6.84 && z > 11.2 && z < 12.8) {
          if (!inElev1Z) return false;
          if (x < 5.76 + radius) return false; // Strictly in front of rear mirror (5.60) & handrail (5.64)!
          if (z < 11.44 + radius || z > 12.56 - radius) return false;
          continue;
        }
        // Flush West Wall of 1F Elevator Lobby (x = 6.91, blocks ONLY within lobby Z range outside elevator doorway)
        if (x > 6.6 && x < 6.96 + radius && z >= 9.9 && z <= 17.1 && !inElev1Z) return false;
        // 1F Elevator Lobby North & South walls (x: 6.91..12.90)
        if (x >= 6.85 && x < 12.95 && z >= 9.7 && z <= 17.3) {
          if (z < 10.03 + radius) return false;
          if (z > 17.02 - radius) return false;
          // 1F Reception desk at x: 8.66..11.14, z: 14.94..16.45
          if (x > 8.66 - radius && x < 11.14 + radius && z > 14.94 - radius && z < 16.45 + radius && footY < 1.12) return false;
        }
        // 1F Elevator Lobby East wall (x = 12.90, z: 10.0..17.0) with wide open courtyard doorway (z: 10.66..13.14)
        if (Math.abs(x - 12.90) < 0.12 + radius && z >= 10.0 && z <= 17.0 && (z < 10.66 + radius || z > 13.14 - radius)) return false;
        // Central Courtyard Fountain rim collision
        if (footY < 0.55 && Math.hypot(x - 18.0, z - 11.9) < 2.45 + radius) return false;
        // 2-Story Main Lobby Interior Furniture: East Reception Counter (x: 27.3..29.6, z: -20.1..-14.9) & West Sofa Lounge (x: 35.4..38.3, z: -20.4..-14.6)
        if (footY < 1.15 && x > 27.3 - radius && x < 29.6 + radius && z > -20.1 - radius && z < -14.9 + radius) return false;
        if (footY < 0.95 && x > 35.4 - radius && x < 38.3 + radius && z > -20.4 - radius && z < -14.6 + radius) return false;
        // 2-Story Main Lobby Glass Sidelights & Openable Iron Gate at z = -28.6 (doorway x: 31.2..34.4)
        if (Math.abs(z - (-28.6)) < 0.16 + radius && x >= 27.1 && x <= 38.5) {
          const inGateOpening = x > 31.2 + radius && x < 34.4 - radius;
          if (!inGateOpening || !window._mainLobbyGateOpen) return false;
        }
        // World bounds for free 1F outdoor exploration
        if (x < -1180 || x > 620 || z < -620 || z > 620) return false;
        continue;
      }

      // 10F Elevator thick sliding doors (x=6.80, thickness 0.085) & strict cabin mirror/wall collision!
      const inElev5Z = z > 11.42 && z < 12.58;
      if (inElev5Z && Math.abs(x - 6.80) < 0.08 + radius && elev5Progress < 0.45) return false;
      if (x < 6.84 && x > 5.4 && z > 11.2 && z < 12.8) {
        if (x < 5.76 + radius) return false; // Strictly in front of rear mirror (5.60) & handrail (5.64)!
        if (z < 11.44 + radius || z > 12.56 - radius) return false;
        continue;
      }

      for (const wall of collisionWalls) {
        const g = wall.geometry.parameters;
        const wallBottom = wall.position.y - g.height / 2;
        const wallTop = wall.position.y + g.height / 2;
        if (wallTop < 0.25 || wallBottom > 1.85) continue;
        // Allow jumping OVER low railings/parapets (e.g., balcony railing ~1.05m) into the void!
        if (footY > wallTop - 0.14) continue;
        if (Math.abs(x - wall.position.x) < g.width / 2 + radius &&
            Math.abs(z - wall.position.z) < g.depth / 2 + radius) return false;
      }
      // Furniture & room-wall AABBs (only block if we aren't already inside that box, so player can always step out!)
      for (const ob of FURNITURE_OBSTACLES) {
        if (footY > 1.15) continue;
        const inTarget = x > ob.x0 - radius && x < ob.x1 + radius && z > ob.z0 - radius && z < ob.z1 + radius;
        if (!inTarget) continue;
        const wasInside = fromPos.x > ob.x0 - radius && fromPos.x < ob.x1 + radius && fromPos.z > ob.z0 - radius && fromPos.z < ob.z1 + radius;
        if (!wasInside) return false;
      }
      // Only CLOSED room doors block movement into them; if already overlapping/inside a doorway, ALWAYS allow stepping out!
      for (const [dId, dState] of doorStateMap.entries()) {
        if (dId.startsWith('door_wardrobe') || dId.startsWith('door_cab')) continue;
        if (dState.isOpen()) continue;
        const mesh = dState.panel;
        if (!mesh) continue;
        collisionBox.setFromObject(mesh);
        nearestPoint.set(THREE.MathUtils.clamp(x, collisionBox.min.x, collisionBox.max.x), 1.0,
          THREE.MathUtils.clamp(z, collisionBox.min.z, collisionBox.max.z));
        const distTo = Math.hypot(x - nearestPoint.x, z - nearestPoint.z);
        if (distTo < radius) {
          const fromNearX = THREE.MathUtils.clamp(fromPos.x, collisionBox.min.x, collisionBox.max.x);
          const fromNearZ = THREE.MathUtils.clamp(fromPos.z, collisionBox.min.z, collisionBox.max.z);
          const distFrom = Math.hypot(fromPos.x - fromNearX, fromPos.z - fromNearZ);
          // Only block if entering the door from outside (never trap 阿鵝 or characters inside a closed door!)
          if (distFrom >= radius - 0.02 || distTo < distFrom - 0.002) return false;
        }
      }
    }
    return true;
  }

  // ── ROOM-GRAPH PATHFINDER (Prevents Walking Through Walls & Closed Doors!) ──
  const ROOM_ZONES = [
    { id: 'my_room', x0: -1.85, x1: 2.77, z0: -2.28, z1: 2.57 },
    { id: 'guest_bath', x0: 1.85, x1: 4.09, z0: -2.28, z1: 1.54 },
    { id: 'master_bath', x0: 4.1, x1: 5.89, z0: -2.28, z1: 1.54 },
    { id: 'hallway', x0: 2.78, x1: 4.09, z0: 1.55, z1: 6.24 },
    { id: 'upper_hall', x0: 4.1, x1: 5.89, z0: 1.55, z1: 2.44 },
    { id: 'bedroom2', x0: -1.85, x1: 2.77, z0: 2.58, z1: 6.24 },
    { id: 'master_bed', x0: 5.9, x1: 9.64, z0: -2.28, z1: 2.44 },
    { id: 'piano_foyer', x0: 4.1, x1: 5.89, z0: 5.16, z1: 6.24 },
    { id: 'piano_room', x0: 5.9, x1: 9.64, z0: 2.45, z1: 6.24 },
    { id: 'living_dining', x0: -0.54, x1: 9.64, z0: 6.25, z1: 10.64 },
    { id: 'front_balcony', x0: 9.65, x1: 11.05, z0: 6.25, z1: 10.64 },
    { id: 'work_balcony', x0: -2.05, x1: -0.55, z0: 6.25, z1: 10.64 },
    { id: 'kitchen', x0: -2.05, x1: 1.65, z0: 10.65, z1: 12.75 },
    { id: 'elev_lobby_10f', x0: 6.92, x1: 10.20, z0: 10.65, z1: 14.35 },
    { id: 'elev_cab_10f', x0: 5.55, x1: 6.91, z0: 11.35, z1: 12.65 }
  ];

  const PORTALS = [
    { a: 'my_room', b: 'hallway', doorId: 'door', ptA: [2.35, 2.06], ptB: [3.25, 2.06] },
    { a: 'hallway', b: 'guest_bath', doorId: 'door_guest_bath', ptA: [3.35, 1.98], ptB: [3.35, 1.05] },
    { a: 'hallway', b: 'bedroom2', doorId: 'door_bedroom2', ptA: [3.22, 5.68], ptB: [2.25, 5.68] },
    { a: 'hallway', b: 'upper_hall', doorId: 'door_master_bed', ptA: [3.65, 2.0], ptB: [4.55, 2.0] },
    { a: 'upper_hall', b: 'master_bed', doorId: null, ptA: [5.45, 2.0], ptB: [6.35, 2.0] },
    { a: 'upper_hall', b: 'master_bath', doorId: 'door_master_bath', ptA: [4.65, 1.98], ptB: [4.65, 1.15] },
    { a: 'hallway', b: 'living_dining', doorId: null, ptA: [3.45, 5.95], ptB: [3.45, 6.75] },
    { a: 'hallway', b: 'piano_foyer', doorId: 'door_piano_room', ptA: [3.65, 5.68], ptB: [4.65, 5.68] },
    { a: 'piano_foyer', b: 'piano_room', doorId: null, ptA: [5.45, 5.68], ptB: [6.35, 5.68] },
    { a: 'living_dining', b: 'front_balcony', doorId: 'door_front_balcony', ptA: [9.15, 8.95], ptB: [10.1, 8.95] },
    { a: 'living_dining', b: 'work_balcony', doorId: 'door_work_balcony', ptA: [-0.1, 9.7], ptB: [-1.05, 9.7] },
    { a: 'living_dining', b: 'kitchen', doorId: null, ptA: [1.1, 10.2], ptB: [1.1, 11.15] },
    { a: 'living_dining', b: 'elev_lobby_10f', doorId: 'door_front_entrance', ptA: [8.55, 10.05], ptB: [8.55, 11.25] },
    { a: 'elev_lobby_10f', b: 'elev_cab_10f', doorId: null, ptA: [7.35, 12.0], ptB: [6.25, 12.0] }
  ];

  function getZoneAt(x, z) {
    // Check my_room small entryway vs guest_bath carefully
    for (const r of ROOM_ZONES) {
      if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
        if (r.id === 'my_room' && x > 1.85 && z < 1.55) continue;
        return r.id;
      }
    }
    return 'living_dining';
  }

  function findWalkPath1F(fromPos, toPos) {
    const y = FLOOR_1F_Y;
    const zone1F = (x, z) => {
      if (x < 6.90) return 'elev';
      if (x <= 12.90) return 'lobby';
      return 'courtyard';
    };
    const clamp1F = (p) => {
      const z = zone1F(p.x, p.z);
      if (z === 'elev') return new THREE.Vector3(THREE.MathUtils.clamp(p.x, 5.8, 6.75), y, THREE.MathUtils.clamp(p.z, 11.55, 12.45));
      if (z === 'lobby') return new THREE.Vector3(THREE.MathUtils.clamp(p.x, 7.25, 12.60), y, THREE.MathUtils.clamp(p.z, 10.45, 16.65));
      // 2-Story Main Lobby corridor & outside frontage (x: 27.5..38.1, z: -33.5..-6.0)
      if (p.z < -6.0) {
        const minZ = window._mainLobbyGateOpen ? -33.5 : -27.9;
        return new THREE.Vector3(THREE.MathUtils.clamp(p.x, 27.6, 38.0), y, THREE.MathUtils.clamp(p.z, minZ, -6.0));
      }
      // Full enclosed 民權經典 community courtyard (x: 13.2..61.4, z: -5.9..38.4)
      return new THREE.Vector3(THREE.MathUtils.clamp(p.x, 13.20, 61.40), y, THREE.MathUtils.clamp(p.z, -5.9, 38.4));
    };
    const dst = clamp1F(toPos);
    const sz = zone1F(fromPos.x, fromPos.z);
    const ez = zone1F(dst.x, dst.z);
    const pts = [];
    const pushDetour = (a, b) => {
      // Avoid 1F reception desk (x: 8.5..11.3, z: 14.8..16.6)
      if (Math.min(a.x, b.x) < 11.4 && Math.max(a.x, b.x) > 8.4 && Math.max(a.z, b.z) > 14.6) {
        pts.push(new THREE.Vector3(Math.min(Math.max(a.x, 8.2), 11.6), y, 14.25));
      }
      // Avoid Central Fountain at (18.0, 11.9), radius 2.95
      const dx = b.x - a.x, dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      if (lenSq > 0.01) {
        const t = THREE.MathUtils.clamp(((18.0 - a.x) * dx + (11.9 - a.z) * dz) / lenSq, 0, 1);
        const px = a.x + t * dx, pz = a.z + t * dz;
        if (Math.hypot(px - 18.0, pz - 11.9) < 2.95) {
          const detourZ = (a.z + b.z) * 0.5 < 11.9 ? 8.3 : 15.5;
          pts.push(new THREE.Vector3(18.0, y, detourZ));
        }
      }
      pts.push(b.clone());
    };
    let cur = new THREE.Vector3(fromPos.x, y, fromPos.z);
    if (sz === 'elev' && ez !== 'elev') {
      pushDetour(cur, new THREE.Vector3(7.45, y, 12.0));
      cur = new THREE.Vector3(7.45, y, 12.0);
    }
    if ((sz === 'elev' || sz === 'lobby') && ez === 'courtyard') {
      pushDetour(cur, new THREE.Vector3(12.25, y, 11.9));
      pts.push(new THREE.Vector3(13.65, y, 11.9));
      cur = new THREE.Vector3(13.65, y, 11.9);
    } else if (sz === 'courtyard' && ez !== 'courtyard') {
      pushDetour(cur, new THREE.Vector3(13.65, y, 11.9));
      pts.push(new THREE.Vector3(12.25, y, 11.9));
      cur = new THREE.Vector3(12.25, y, 11.9);
    }
    if (ez === 'elev' && sz !== 'elev') {
      pushDetour(cur, new THREE.Vector3(7.45, y, 12.0));
      cur = new THREE.Vector3(7.45, y, 12.0);
    }
    // Route smoothly through the 2-Story Main Lobby south entrance (x = 32.8, z = -5.0) when entering/exiting the Main Lobby!
    if ((cur.z >= -6.0 && dst.z < -6.0) || (cur.z < -6.0 && dst.z >= -6.0)) {
      pushDetour(cur, new THREE.Vector3(32.8, y, -5.0));
      cur = new THREE.Vector3(32.8, y, -5.0);
    }
    if (cur.z < -6.0 && dst.z < -28.0 && window._mainLobbyGateOpen) {
      pts.push(new THREE.Vector3(32.8, y, -27.5));
      pts.push(new THREE.Vector3(32.8, y, -29.8));
      cur = new THREE.Vector3(32.8, y, -29.8);
    }
    pushDetour(cur, dst);
    return { waypoints: pts, blockedBy: null };
  }

  function findWalkPath(fromPos, toPos) {
    if (fromPos.y < -5 || toPos.y < -5) {
      return findWalkPath1F(fromPos, toPos);
    }
    const startZone = getZoneAt(fromPos.x, fromPos.z);
    const endZone = getZoneAt(toPos.x, toPos.z);
    if (startZone === endZone) {
      return { waypoints: [toPos.clone()], blockedBy: null };
    }
    // BFS over room graph
    const queue = [[startZone, []]];
    const visited = new Set([startZone]);
    let bestPortals = null;
    while (queue.length > 0) {
      const [curr, path] = queue.shift();
      if (curr === endZone) {
        bestPortals = path;
        break;
      }
      for (const p of PORTALS) {
        const next = p.a === curr ? p.b : p.b === curr ? p.a : null;
        if (next && !visited.has(next)) {
          visited.add(next);
          queue.push([next, [...path, { portal: p, forward: p.a === curr }]]);
        }
      }
    }
    if (!bestPortals) return { waypoints: [toPos.clone()], blockedBy: null };

    const waypoints = [];
    let blockedBy = null;
    for (const step of bestPortals) {
      const entryPt = step.forward ? step.portal.ptA : step.portal.ptB;
      const exitPt = step.forward ? step.portal.ptB : step.portal.ptA;
      // Add safe interior dogleg inside my_room when approaching entryway door so character doesn't clip bed/desk
      if (step.portal.doorId === 'door' && step.forward && fromPos.x < 1.8) {
        waypoints.push(new THREE.Vector3(1.1, 0, 2.06));
      }
      waypoints.push(new THREE.Vector3(entryPt[0], 0, entryPt[1]));
      if (step.portal.doorId) {
        const dState = doorStateMap.get(step.portal.doorId);
        if (dState && !dState.isOpen()) {
          blockedBy = dState.title;
          break;
        }
      }
      waypoints.push(new THREE.Vector3(exitPt[0], 0, exitPt[1]));
    }
    if (!blockedBy) {
      waypoints.push(toPos.clone());
    }
    return { waypoints, blockedBy };
  }

  return {
    roomGroup,
    lobbyGroup,
    floor,
    walkableFloors,
    toiletMap,
    seatMap,
    findWalkPath,
    canMoveFirstPerson,
    isOverSolidFloor,
    getCourtyardGroundY: (x, z) => {
      // On 10F, courtyard10F sits below at y = -27.8 across x: 11.2..25.4, z: -9.8..24.8
      if (currentFloor === '10F' && x >= 11.2 && x <= 25.4 && z >= -9.8 && z <= 24.8) {
        return FLOOR_1F_Y;
      }
      return null;
    },
    setBuildingFloor,
    getFloorBaseY: (fl = currentFloor) => (fl === '1F' ? FLOOR_1F_Y : 0),
    setShaftCabY,
    triggerRideTo,
    openElev5,
    openElev1,
    setElevatorRideHandler,
    setElevDisplayFloor,
    setElevButtonActive,
    flashElevButton,
    openElevDoorsForCurrentFloor,
    getButlerLine: () => BUTLER_LINES[(butlerLineIdx + BUTLER_LINES.length - 1) % BUTLER_LINES.length],
    getTissueBoxWorldPos: () => tissueBoxGrp.getWorldPosition(new THREE.Vector3()),
    replaceLivingArtPhoto: (idx, file) => {
      const mat = livingArtMats[idx];
      if (!mat || !file) return;
      const url = URL.createObjectURL(file);
      new THREE.TextureLoader().load(url, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        mat.map = t;
        mat.needsUpdate = true;
        URL.revokeObjectURL(url);
      });
    },
    getDoorStates: () => {
      const out = {};
      doorStateMap.forEach((st, id) => { out[id] = Boolean(st.isOpen?.()); });
      return out;
    },
    applyDoorStates: (saved) => {
      if (!saved || typeof saved !== 'object') return;
      doorStateMap.forEach((st, id) => {
        if (typeof saved[id] === 'boolean' && Boolean(st.isOpen?.()) !== saved[id]) {
          st.toggle?.();
        }
      });
    },
    resetAllDoors: () => {
      doorStateMap.forEach((st) => {
        if (st.isOpen?.()) st.toggle?.();
      });
    },
    findObjectByInteractId: (id) => {
      let found = null;
      roomGroup.traverse((o) => { if (!found && o.userData?.interactId === id) found = o; });
      return found;
    },
    getCurrentFloor: () => currentFloor,
    fanBlades,
    fanBulbMat,
    toggleChandelierLight,
    setChandelierLight,
    getChandelierLight: () => chandelierLightOn,
    setDeskLampLevel,
    getDeskLampLevel: () => lampLevel,
    setLightChangeHandler,
    isCageGateOpen: () => cageGateOpen,
    interactables,
    stickerTargets,
    register,
    loadCabinetGLB,
    replaceFramePhoto,
    updateMonitorScreen,
    triggerKnockCheck,
    setSealAside,
    setOtherRoomsVisible,
    setOtherXmasVisible,
    update
  };
}
