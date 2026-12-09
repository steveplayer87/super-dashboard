import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const OUTFITS = [
  { name: '深海藍帽T＋聖誕圍巾', top: 0x2c3e50, pants: 0x232730 },
  { name: '藍紅撞色機能風衣', top: 0x1b5e8a, pants: 0x3b4252 },
  { name: '經典黑白三線運動外套', top: 0x1a1d24, pants: 0x1a1d24 },
  { name: '聖誕限定米白毛衣', top: 0xebe5d8, pants: 0x5c4b3b }
];

const MOOD_LINES = [
  { icon: 'sparkle', text: '今天房間的聖誕燈好溫馨...' },
  { icon: 'duck', text: '阿鵝不要再踩我的零食地毯了...' },
  { icon: 'music', text: '想彈一段 Stratocaster 電吉他...' },
  { icon: 'snow', text: '窗外對面大樓也在下雪嗎...' },
  { icon: 'coffee', text: '該打開電腦看看專案伺服器了...' },
  { icon: 'heart', text: '這條聖誕圍巾暖呼呼的...' },
  { icon: 'duck', text: '等等去前陽台幫阿鵝換戲水盆的水...' },
  { icon: 'music', text: '水藍色的電吉他越看越帥...' },
  { icon: 'star', text: '今天要穿衣架上哪一件出門好呢...' },
  { icon: 'sleep', text: '床加長之後翻身超舒服的...' },
  { icon: 'coffee', text: '好想去客廳沙發癱著看電視...' },
  { icon: 'star', text: '書架上的星戰樂高盒積灰塵了沒...' },
  { icon: 'coffee', text: '去餐廳倒杯水順便看看冰箱有什麼...' },
  { icon: 'music', text: '鋼琴書房那台直立鋼琴好像該調音了...' },
  { icon: 'duck', text: '阿鵝剛剛是不是又偷偷跑去陽台看花...' },
  { icon: 'sparkle', text: '這組 6 圓洞櫃真的超能裝東西...' },
  { icon: 'coffee', text: '肚子有點餓，晚上叫外送還是自己煮...' },
  { icon: 'snow', text: '羅馬簾拉起來看夜景超有氣氛...' },
  { icon: 'music', text: '寫程式寫累了來彈一段和弦放鬆一下...' },
  { icon: 'star', text: '洗衣籃滿了，等等拿到工作陽台洗衣服...' },
  { icon: 'heart', text: '卡比跟廚師企鵝今天看起來也很有精神...' },
  { icon: 'heart', text: '海豹抱枕跟綠龍寶寶今天感情不錯喔...' },
  { icon: 'sleep', text: '冷氣吹起來剛剛好，不想離開房間了...' },
  { icon: 'star', text: '等等打開手機看一下超級儀表板...' },
  { icon: 'sparkle', text: '前陽台那排盆栽長得越來越茂盛了...' },
  { icon: 'sparkle', text: '偶爾搭電梯去樓下散散步也挺有趣...' }
];

const GOOSE_LINES = [
  '呱呱呱...',
  '呱呱...',
  '呱呱呱呱...',
  '呱... 呱呱...'
];

export function createCharacters(scene, register, onMood = () => {}) {
  // ── 1. "YOU" (1.52m Stylized Character, Non-clipping legs, Scarf, Phone) ──
  const playerGroup = new THREE.Group();
  const playerBody = new THREE.Group();
  playerGroup.add(playerBody);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7d1b0, roughness: 0.65 });
  const hoodieMat = new THREE.MeshStandardMaterial({ color: OUTFITS[0].top, roughness: 0.82 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: OUTFITS[0].pants, roughness: 0.85 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.68 });
  const headphoneMat = new THREE.MeshStandardMaterial({ color: 0xe5e9f0, roughness: 0.25, metalness: 0.35 });

  // Pivots at hips so legs swing cleanly without sinking below y=0
  const hipL = new THREE.Group();
  hipL.position.set(-0.06, 0.28, 0);
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.18, 6, 10), pantsMat);
  legL.position.set(0, -0.13, 0);
  hipL.add(legL);

  const hipR = new THREE.Group();
  hipR.position.set(0.06, 0.28, 0);
  const legR = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.18, 6, 10), pantsMat);
  legR.position.set(0, -0.13, 0);
  hipR.add(legR);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.23, 8, 14), hoodieMat);
  torso.position.set(0, 0.43, 0);
  torso.castShadow = true;

  const shoulderL = new THREE.Group();
  shoulderL.position.set(-0.15, 0.5, 0);
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.17, 6, 10), hoodieMat);
  armL.position.set(0, -0.1, 0);
  shoulderL.add(armL);

  const shoulderR = new THREE.Group();
  shoulderR.position.set(0.15, 0.5, 0);
  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.17, 6, 10), hoodieMat);
  armR.position.set(0, -0.1, 0);
  // Hand-held Smartphone (hidden in pocket until 'C' is pressed!)
  const handPhone = new THREE.Mesh(
    new THREE.BoxGeometry(0.048, 0.095, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x111827, emissive: 0x1d4ed8, emissiveIntensity: 0.55, roughness: 0.2 })
  );
  handPhone.position.set(-0.02, -0.21, 0.04);
  handPhone.rotation.x = -0.5;
  handPhone.visible = false;
  shoulderR.add(armR, handPhone);

  // Festive Christmas Scarf (Red + White tail)
  const scarfGroup = new THREE.Group();
  const scarfCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.118, 0.026, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0xd63434, roughness: 0.85 })
  );
  scarfCollar.rotation.x = Math.PI / 2;
  scarfCollar.position.set(0, 0.56, 0);
  const scarfTail = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.16, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xd63434, roughness: 0.85 })
  );
  scarfTail.position.set(0.06, 0.47, 0.1);
  scarfTail.rotation.x = -0.15;
  const scarfStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.058, 0.03, 0.022),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
  );
  scarfStripe.position.set(0.06, 0.42, 0.11);
  scarfGroup.add(scarfCollar, scarfTail, scarfStripe);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.7, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 18), skinMat);
  head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.136, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.set(0, 0.01, -0.01);
  hair.rotation.x = -0.2;

  const eyeGeo = new THREE.SphereGeometry(0.014, 8, 8);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const pEyeL = new THREE.Mesh(eyeGeo, eyeMat);
  pEyeL.position.set(-0.045, 0, 0.118);
  const pEyeR = new THREE.Mesh(eyeGeo, eyeMat);
  pEyeR.position.set(0.045, 0, 0.118);
  // Closed eyelids are bold 3D curved strokes hugging the face, shown only while sleeping.
  const sleepEyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1c18 });
  const sleepEyeLines = [-1, 1].map((side) => {
    const pts = [
      [side * 0.045 - 0.022, -0.002],
      [side * 0.045, -0.015],
      [side * 0.045 + 0.022, -0.002]
    ].map(([x, y]) => {
      const z = Math.sqrt(Math.max(0.0001, 0.132 * 0.132 - x * x - y * y));
      return new THREE.Vector3(x, y, z);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0056, 8, false), sleepEyeMat);
    line.visible = false;
    headGroup.add(line);
    return line;
  });

  const band = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.014, 8, 20, Math.PI), headphoneMat);
  band.position.set(0, 0.01, 0);
  const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.025, 14), headphoneMat);
  cupL.rotation.z = Math.PI / 2;
  cupL.position.set(-0.135, 0, 0);
  const cupR = cupL.clone();
  cupR.position.set(0.135, 0, 0);

  headGroup.add(head, hair, pEyeL, pEyeR, band, cupL, cupR);
  // Hand carry anchor attached directly to RIGHT HAND (shoulderR) so held items sit cleanly in the right hand!
  const carryAnchor = new THREE.Group();
  carryAnchor.position.set(0.03, -0.22, 0.08);
  shoulderR.add(carryAnchor);
  let isHoldingItem = false;
  function setHoldingItem(holding) {
    isHoldingItem = !!holding;
  }
  playerBody.add(hipL, hipR, torso, shoulderL, shoulderR, scarfGroup, headGroup);
  playerBody.scale.setScalar(1.8);
  playerGroup.position.set(0.18, 0, -0.55);
  scene.add(playerGroup);

  // Floating "Zzz" sleep particles
  const zzzGroup = new THREE.Group();
  const zzzMat = new THREE.MeshBasicMaterial({ color: 0xa5c8ff, transparent: true, opacity: 0 });
  const zzzBubbles = [];
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.045 + i * 0.015, 10, 10), zzzMat.clone());
    zzzGroup.add(b);
    zzzBubbles.push(b);
  }
  zzzGroup.position.set(-1.24, 0.72, -0.8);
  scene.add(zzzGroup);

  let playerTarget = new THREE.Vector3(0.18, 0, -0.55);
  let playerWaypoints = [];
  let blockedDoorTitle = null;
  let pendingArrivalState = null;
  let customSeatInfo = null;
  let phonePullProgress = 0;
  let playerActionTimer = 0;
  let playerActionType = 0;
  let outfitIndex = 0;
  let wanderCooldown = 5.5;
  let moodCooldown = 7.0;
  let playerState = 'idle'; // 'idle' | 'walking_to_bed' | 'sleeping' | 'walking_to_chair' | 'sitting' | 'walking_to_seat' | 'sitting_custom' | 'walking_to_toilet' | 'using_toilet' | 'phone'
  let sleepProgress = 0;
  let toiletInfo = null;
  let toiletTimer = 0;

  function applyPath(pathResult, arrivalState = null) {
    const wps = (pathResult?.waypoints || []).map((p) => p.clone());
    blockedDoorTitle = pathResult?.blockedBy || null;
    pendingArrivalState = blockedDoorTitle ? null : arrivalState;
    if (wps.length > 0) {
      playerTarget.copy(wps.shift());
      playerWaypoints = wps;
    } else {
      playerWaypoints = [];
    }
    wanderCooldown = 14.0;
  }

  function cycleOutfit() {
    outfitIndex = (outfitIndex + 1) % OUTFITS.length;
    const o = OUTFITS[outfitIndex];
    hoodieMat.color.setHex(o.top);
    pantsMat.color.setHex(o.pants);
    playerState = 'idle';
    playerActionType = 1;
    playerActionTimer = 0.7;
    return o;
  }

  function startSleep() {
    if (playerState === 'sleeping' || playerState === 'walking_to_bed') {
      playerState = 'idle';
      playerWaypoints = [];
      playerTarget.set(-0.35, 0, -0.45);
      return false;
    }
    playerState = 'walking_to_bed';
    playerWaypoints = [];
    playerTarget.set(-0.48, 0, -0.55);
    return true;
  }

  function startSit() {
    if (playerState === 'sitting' || playerState === 'walking_to_chair') {
      playerState = 'idle';
      playerWaypoints = [];
      playerTarget.set(0.48, 0, -0.82);
      return false;
    }
    playerState = 'walking_to_chair';
    playerWaypoints = [];
    playerTarget.set(0.48, 0, -0.88);
    return true;
  }

  function startSitAt(seatPos, seatY, facingY, label, pathResult) {
    if (playerState === 'sitting_custom' || playerState === 'walking_to_seat') {
      playerState = 'idle';
      customSeatInfo = null;
      playerWaypoints = [];
      playerTarget.set(seatPos.x + Math.sin(facingY) * 0.55, 0, seatPos.z + Math.cos(facingY) * 0.55);
      return false;
    }
    customSeatInfo = { seatPos: seatPos.clone(), seatY, facingY, label };
    playerState = pathResult?.blockedBy ? 'idle' : 'walking_to_seat';
    applyPath(pathResult, 'sitting_custom');
    return !pathResult?.blockedBy;
  }

  function startToilet(seatPos, facingY, onDone = () => {}, pathResult = null) {
    if (playerState === 'using_toilet' || playerState === 'walking_to_toilet') {
      playerState = 'idle';
      if (toiletInfo?.onDone) toiletInfo.onDone();
      toiletInfo = null;
      playerWaypoints = [];
      playerTarget.set(seatPos.x + Math.sin(facingY) * 0.55, 0, seatPos.z + Math.cos(facingY) * 0.55);
      return false;
    }
    toiletInfo = { seatPos: seatPos.clone(), facingY, onDone };
    toiletTimer = 3.8;
    if (pathResult) {
      playerState = pathResult.blockedBy ? 'idle' : 'walking_to_toilet';
      applyPath(pathResult, 'using_toilet');
      return !pathResult.blockedBy;
    }
    playerState = 'walking_to_toilet';
    playerWaypoints = [];
    playerTarget.set(seatPos.x + Math.sin(facingY) * 0.45, 0, seatPos.z + Math.cos(facingY) * 0.45);
    wanderCooldown = 14.0;
    return true;
  }

  function setPhoneOut(active) {
    if (active) {
      handPhone.visible = true;
      phonePullProgress = 0;
      playerState = 'phone';
      playerWaypoints = [];
      playerTarget.copy(playerGroup.position);
    } else if (playerState === 'phone') {
      playerState = 'idle';
    }
  }

  function getPhoneWorldPos() {
    const v = new THREE.Vector3();
    handPhone.getWorldPosition(v);
    return v;
  }

  register(playerGroup, 'player', '你（房間主人）', '會散步、坐椅子、上床睡覺，按 C 還可以拿出手機！', () => {
    if (playerState === 'sleeping' || playerState === 'sitting') {
      playerState = 'idle';
      playerTarget.set(0.18, 0, -0.55);
    } else {
      playerActionType = (playerActionType + 1) % 3;
      playerActionTimer = 0.75;
    }
  });

  // ── 2. "AH-E" (Goose / Call Duck, Non-clipping feet) ───────────────────
  const gooseRoot = new THREE.Group();
  const gooseModelHolder = new THREE.Group();
  gooseRoot.add(gooseModelHolder);

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfefcf6, roughness: 0.65 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf28c28, roughness: 0.42 });
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xffa6b8 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd63434, roughness: 0.65 });

  let gFootL = null;
  let gFootR = null;
  let gWingL = null;
  let gWingR = null;
  let gNeckPivot = null;
  let gUpperBill = null;
  let gLowerBill = null;

  function buildProceduralGoose() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 22, 18), whiteMat);
    body.scale.set(1.0, 0.88, 1.28);
    body.position.set(0, 0.175, 0);
    body.castShadow = true;

    gWingL = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), whiteMat);
    gWingL.scale.set(0.32, 0.72, 1.35);
    gWingL.position.set(-0.145, 0.185, -0.01);
    gWingR = gWingL.clone();
    gWingR.position.x = 0.145;

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 12), whiteMat);
    tail.rotation.x = -Math.PI * 0.35;
    tail.position.set(0, 0.235, -0.18);

    // Neck + Head + Articulated Beak pivot (allows lowering head & moving ONLY beak rapidly when eating/drinking!)
    gNeckPivot = new THREE.Group();
    gNeckPivot.position.set(0, 0.24, 0.06);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.085, 0.14, 16), whiteMat);
    neck.position.set(0, 0.065, 0.01);
    const gHead = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 18), whiteMat);
    gHead.position.set(0, 0.155, 0.03);
    gHead.castShadow = true;

    // Articulated upper & lower bill pivoted at mouth base (z = 0.105, y = 0.14)
    gUpperBill = new THREE.Group();
    gUpperBill.position.set(0, 0.143, 0.105);
    const upperBillMesh = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), orangeMat);
    upperBillMesh.scale.set(1.0, 0.42, 1.3);
    upperBillMesh.position.set(0, 0, 0.022);
    upperBillMesh.rotation.x = 0.05;
    upperBillMesh.castShadow = true;
    gUpperBill.add(upperBillMesh);

    gLowerBill = new THREE.Group();
    gLowerBill.position.set(0, 0.133, 0.102);
    const lowerBillMesh = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), orangeMat);
    lowerBillMesh.scale.set(0.92, 0.3, 1.12);
    lowerBillMesh.position.set(0, 0, 0.019);
    gLowerBill.add(lowerBillMesh);

    const gEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), eyeMat);
    gEyeL.position.set(-0.055, 0.175, 0.10);
    const gEyeR = gEyeL.clone();
    gEyeR.position.x = 0.055;

    const blushL = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), blushMat);
    blushL.scale.set(1.2, 0.7, 0.4);
    blushL.position.set(-0.072, 0.145, 0.08);
    const blushR = blushL.clone();
    blushR.position.x = 0.072;

    gFootL = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.02, 0.09), orangeMat);
    gFootL.position.set(-0.06, 0.015, 0.02);
    gFootR = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.02, 0.09), orangeMat);
    gFootR.position.set(0.06, 0.015, 0.02);

    const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.018, 8, 16), whiteMat);
    hatBrim.rotation.x = Math.PI / 2;
    hatBrim.position.set(0, 0.235, 0.025);
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.12, 14), redMat);
    hatCone.position.set(0, 0.295, 0.015);
    hatCone.rotation.x = -0.18;
    const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), whiteMat);
    hatPom.position.set(0, 0.355, -0.008);

    gNeckPivot.add(neck, gHead, gUpperBill, gLowerBill, gEyeL, gEyeR, blushL, blushR, hatBrim, hatCone, hatPom);
    g.add(body, gWingL, gWingR, tail, gNeckPivot, gFootL, gFootR);
    return g;
  }

  gooseModelHolder.add(buildProceduralGoose());
  gooseModelHolder.scale.setScalar(0.82);
  gooseRoot.position.set(-0.1, 0.032, 0.15);
  scene.add(gooseRoot);

  const heartGroup = new THREE.Group();
  const heartMat = new THREE.MeshBasicMaterial({ color: 0xff5e7e, transparent: true, opacity: 0 });
  const heartSpheres = [];
  for (let i = 0; i < 4; i++) {
    const hs = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), heartMat.clone());
    heartGroup.add(hs);
    heartSpheres.push(hs);
  }
  gooseRoot.add(heartGroup);

  let gooseTarget = new THREE.Vector3(-0.1, 0.032, 0.15);
  let gooseWaypoints = [];
  let gooseWait = 2.0;
  let gooseExcited = 0;
  let gooseMoodCooldown = 9.5;
  let gooseCageMode = null; // null | 'walking' | 'eating' | 'drinking' | 'exiting'
  let gooseCageTimer = 0;
  let gooseExitTarget = new THREE.Vector3(5.35, 0, 8.85);
  let pendingArrivalCallback = null;
  let gooseFollowMode = false;
  let gooseFollowRepathTimer = 0;
  let goosePathFinder = null;
  let gooseFollowTargetGetter = null;

  // Random duck poop system (阿鵝隨機在地上大便，可用書桌衛生紙擦乾淨!)
  const duckPoops = [];
  let duckPoopCounter = 0;
  let goosePoopTimer = 22.0 + Math.random() * 14.0;
  const duckPoopDarkMat = new THREE.MeshStandardMaterial({ color: 0x4b5320, roughness: 0.55 });
  const duckPoopWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });

  function spawnDuckPoop(pos) {
    if (duckPoops.length >= 6) return;
    const g = new THREE.Group();
    const fy = getFloorOffset(pos.x, pos.z);
    g.position.set(pos.x, fy + 0.004, pos.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.012, 12), duckPoopWhiteMat);
    base.scale.set(1.15, 1, 0.9);
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), duckPoopDarkMat);
    center.scale.set(1.2, 0.52, 1.0);
    center.position.set(0.005, 0.01, 0.004);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), duckPoopDarkMat);
    dot.scale.set(1.1, 0.48, 1.1);
    dot.position.set(-0.022, 0.008, -0.01);
    g.add(base, center, dot);
    scene.add(g);
    const pid = `duck_poop_${++duckPoopCounter}`;
    register(g, pid, '阿鵝的便便', '阿鵝剛剛在地上大便了！點房間書桌上的衛生紙，或直接點這裡用衛生紙擦乾淨！');
    duckPoops.push({ id: pid, mesh: g });
    onMood({ icon: 'duck', speaker: '阿鵝', text: '呱...（阿鵝偷偷在地板大便了！）' });
  }

  function cleanDuckPoopById(id) {
    const idx = duckPoops.findIndex((p) => p.id === id);
    if (idx < 0) return false;
    const item = duckPoops.splice(idx, 1)[0];
    scene.remove(item.mesh);
    return true;
  }

  function cleanAllDuckPoops() {
    const count = duckPoops.length;
    while (duckPoops.length > 0) {
      const item = duckPoops.pop();
      scene.remove(item.mesh);
    }
    return count;
  }

  function getDuckPoopCount() {
    return duckPoops.length;
  }

  function setGoosePathFinder(fn) {
    goosePathFinder = fn;
  }

  function setFollowTargetGetter(fn) {
    gooseFollowTargetGetter = fn;
  }

  function setGooseFollow(on) {
    gooseFollowMode = Boolean(on);
    if (gooseFollowMode) {
      if (isGooseInCage()) {
        gooseCageMode = 'exiting';
        gooseExitTarget.set(5.35, 0, 8.85);
        gooseTarget.set(5.35, 0.02, 8.92);
      }
      gooseFollowRepathTimer = 0;
      gooseExcited = 0.9;
      onMood({ icon: 'duck', speaker: '阿鵝', text: '呱呱呱！阿鵝跟上來了！' });
    } else {
      gooseWaypoints = [];
      onMood({ icon: 'duck', speaker: '阿鵝', text: '呱～阿鵝自己去逛逛了...' });
    }
    return gooseFollowMode;
  }

  function toggleGooseFollow() {
    return setGooseFollow(!gooseFollowMode);
  }

  function isGooseFollowing() {
    return gooseFollowMode;
  }

  function routeGooseTo(destVec) {
    if (typeof goosePathFinder === 'function') {
      const res = goosePathFinder(gooseRoot.position, destVec);
      if (res && Array.isArray(res.waypoints) && res.waypoints.length > 0) {
        gooseWaypoints = res.waypoints.map((w) => w.clone());
        gooseTarget.copy(gooseWaypoints.shift());
        return;
      }
    }
    gooseWaypoints = [];
    gooseTarget.copy(destVec);
  }

  function sendGooseToCage() {
    gooseFollowMode = false;
    gooseCageMode = 'walking';
    gooseCageTimer = 0;
    routeGooseTo(new THREE.Vector3(5.35, 0.068, 9.52));
    gooseExcited = 0.8;
    onMood({ icon: 'duck', speaker: '阿鵝', text: '呱呱呱...' });
  }

  function isGooseInCage() {
    return gooseCageMode === 'eating' || gooseCageMode === 'drinking' || gooseCageMode === 'walking';
  }

  function sendGooseOutOfCage(tx, tz) {
    gooseCageMode = 'exiting';
    gooseExitTarget.set(tx, 0, tz);
    gooseWaypoints = [];
    gooseTarget.set(5.35, 0.02, 8.92);
    gooseExcited = 0.6;
  }

  function walkToAndDo(pathResult, onArrive) {
    pendingArrivalCallback = typeof onArrive === 'function' ? onArrive : null;
    if (pathResult && Array.isArray(pathResult.waypoints) && pathResult.waypoints.length > 0) {
      setPlayerPath(pathResult);
    } else if (pendingArrivalCallback) {
      const cb = pendingArrivalCallback;
      pendingArrivalCallback = null;
      cb();
    }
  }

  register(gooseRoot, 'goose', '阿鵝（聖誕特別版）', '呱呱呱！阿鵝正在房間裡散步，點擊可以摸摸牠！', () => {
    gooseExcited = 1.2;
    const quack = GOOSE_LINES[Math.floor(Math.random() * GOOSE_LINES.length)];
    onMood({ icon: 'duck', speaker: '阿鵝', text: quack });
  });

  const gltfLoader = new GLTFLoader();
  function loadCustomGooseGLB(file) {
    const url = URL.createObjectURL(file);
    gltfLoader.load(
      url,
      (gltf) => {
        gooseModelHolder.clear();
        gFootL = null;
        gFootR = null;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = 0.48 / (Math.max(size.x, size.y, size.z) || 1);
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
        gooseModelHolder.add(model);
        URL.revokeObjectURL(url);
      },
      undefined,
      () => URL.revokeObjectURL(url)
    );
  }

  let floorBaseY = 0;
  let gooseFloorBaseY = 0;

  function setFloorBaseY(y) {
    floorBaseY = Number(y) || 0;
    playerGroup.position.y = getFloorOffset(playerGroup.position.x, playerGroup.position.z);
  }

  function setGooseFloorBaseY(y) {
    gooseFloorBaseY = Number(y) || 0;
    gooseRoot.position.y = getGooseFloorOffset(gooseRoot.position.x, gooseRoot.position.z);
  }

  function bringGooseTo(x, y, z) {
    gooseFloorBaseY = Number(y) || 0;
    gooseWaypoints = [];
    gooseCageMode = null;
    gooseRoot.position.set(x, getGooseFloorOffset(x, z), z);
    gooseTarget.set(x, gooseFloorBaseY, z);
  }

  function getGooseFloorOffset(x, z) {
    if (Math.abs(gooseFloorBaseY) > 0.5) return gooseFloorBaseY + 0.005;
    if (x > -0.65 && x < 0.61 && z > -0.81 && z < 1.05) return 0.034;
    if (x > 3.70 && x < 7.05 && z > 2.25 && z < 4.55) return 0.018;
    return 0.005;
  }

  function setPlayerTarget(point) {
    playerState = 'idle';
    playerWaypoints = [];
    blockedDoorTitle = null;
    pendingArrivalState = null;
    const tx = THREE.MathUtils.clamp(point.x, -1.95, 24.0);
    const tz = THREE.MathUtils.clamp(point.z, -2.1, 29.0);
    playerTarget.set(tx, 0, tz);
    wanderCooldown = 14.0;
  }

  function setPlayerPath(pathResult) {
    playerState = 'idle';
    applyPath(pathResult, null);
  }

  function getFloorOffset(x, z) {
    if (Math.abs(floorBaseY) > 0.5) return floorBaseY + 0.005;
    // Raise slightly above thick brown puzzle mat (y=0.034) so feet never clip!
    if (x > -0.65 && x < 0.61 && z > -0.81 && z < 1.05) return 0.034;
    return 0.005;
  }

  function update(dt, elapsed) {
    // Mood subtitles timer
    moodCooldown -= dt;
    if (moodCooldown <= 0) {
      moodCooldown = 11 + Math.random() * 8;
      onMood(MOOD_LINES[Math.floor(Math.random() * MOOD_LINES.length)]);
    }

    if (playerState === 'sleeping') {
      sleepProgress = Math.min(1, sleepProgress + dt * 2.2);
      // Shifted south to z = +0.14 so head rests cleanly on pillow (z ≈ -1.12..-1.35) and never clips cabinet (z = -1.61)
      const bedPos = new THREE.Vector3(-1.24, 0.44, 0.14);
      playerGroup.position.lerp(bedPos, Math.min(1, dt * 4));
      playerGroup.rotation.y = THREE.MathUtils.lerp(playerGroup.rotation.y, 0, dt * 4);
      // Face UP (negative X rotation so head rests toward -Z pillow, face looking up!)
      playerBody.rotation.x = THREE.MathUtils.lerp(playerBody.rotation.x, -Math.PI / 2, dt * 4);
      playerBody.position.y = Math.sin(elapsed * 2.2) * 0.012;
      pEyeL.visible = false;
      pEyeR.visible = false;
      sleepEyeLines.forEach((line) => { line.visible = true; });
      hipL.rotation.x = 0;
      hipR.rotation.x = 0;
      torso.rotation.y = 0;
      zzzBubbles.forEach((b, i) => {
        const phase = (elapsed * 0.7 + i * 0.33) % 1;
        b.material.opacity = Math.sin(phase * Math.PI) * 0.85;
        b.position.set(Math.sin(elapsed * 2 + i) * 0.05, phase * 0.42, 0);
      });
    } else if (playerState === 'using_toilet' && toiletInfo) {
      zzzBubbles.forEach((b) => (b.material.opacity = 0));
      // Seated squarely ON the toilet rim (seatY = 0.38 -> group y = 0.04 so pelvis rests on seat!)
      const tSeat = new THREE.Vector3(toiletInfo.seatPos.x, 0.04, toiletInfo.seatPos.z);
      playerGroup.position.lerp(tSeat, Math.min(1, dt * 6));
      playerGroup.rotation.y = THREE.MathUtils.lerp(playerGroup.rotation.y, toiletInfo.facingY, dt * 6);
      playerBody.rotation.x = 0;
      playerBody.position.y = 0;
      hipL.rotation.x = -Math.PI * 0.48;
      hipR.rotation.x = -Math.PI * 0.48;
      shoulderL.rotation.x = -0.45;
      shoulderR.rotation.x = -0.45;
      headGroup.rotation.x = 0.18;
      headGroup.rotation.y = Math.sin(elapsed * 1.1) * 0.08;
      toiletTimer -= dt;
      if (toiletTimer <= 0) {
        const doneCb = toiletInfo.onDone;
        const exitX = toiletInfo.seatPos.x + Math.sin(toiletInfo.facingY) * 0.58;
        const exitZ = toiletInfo.seatPos.z + Math.cos(toiletInfo.facingY) * 0.58;
        toiletInfo = null;
        playerState = 'idle';
        playerTarget.set(exitX, 0, exitZ);
        if (doneCb) doneCb();
        onMood('上完廁所了！馬桶裡有便便，記得點馬桶沖水喔！');
      }
    } else if (playerState === 'sitting_custom' && customSeatInfo) {
      zzzBubbles.forEach((b) => (b.material.opacity = 0));
      const seatGroupY = Math.max(floorBaseY + 0.02, customSeatInfo.seatY - 0.34);
      const sPos = new THREE.Vector3(customSeatInfo.seatPos.x, seatGroupY, customSeatInfo.seatPos.z);
      playerGroup.position.lerp(sPos, Math.min(1, dt * 6));
      playerGroup.rotation.y = THREE.MathUtils.lerp(playerGroup.rotation.y, customSeatInfo.facingY, dt * 6);
      playerBody.rotation.x = 0;
      playerBody.position.y = 0;
      hipL.rotation.x = -Math.PI * 0.48;
      hipR.rotation.x = -Math.PI * 0.48;
      shoulderL.rotation.x = -0.42;
      shoulderR.rotation.x = -0.42;
      headGroup.rotation.y = Math.sin(elapsed * 1.1) * 0.14;
    } else if (playerState === 'sitting') {
      zzzBubbles.forEach((b) => (b.material.opacity = 0));
      // Seated cleanly on cushion in front of backrest, zero backrest clipping!
      const seatPos = new THREE.Vector3(0.44, 0.14, -1.31);
      playerGroup.position.lerp(seatPos, Math.min(1, dt * 5));
      playerGroup.rotation.y = THREE.MathUtils.lerp(playerGroup.rotation.y, Math.PI + 0.25, dt * 5);
      playerBody.rotation.x = 0;
      playerBody.position.y = 0;
      hipL.rotation.x = -Math.PI * 0.48;
      hipR.rotation.x = -Math.PI * 0.48;
      shoulderL.rotation.x = -0.55;
      shoulderR.rotation.x = -0.55;
      headGroup.rotation.y = Math.sin(elapsed * 1.2) * 0.12;
    } else if (playerState === 'phone') {
      zzzBubbles.forEach((b) => (b.material.opacity = 0));
      playerBody.rotation.x = 0;
      playerBody.position.y = 0;
      hipL.rotation.x = 0;
      hipR.rotation.x = 0;
      // Slow, graceful pocket pull-out animation (~0.95s)
      phonePullProgress = Math.min(1, phonePullProgress + dt * 1.05);
      const t = phonePullProgress * phonePullProgress * (3 - 2 * phonePullProgress);
      handPhone.position.set(
        THREE.MathUtils.lerp(0.02, -0.02, t),
        THREE.MathUtils.lerp(-0.26, -0.21, t),
        THREE.MathUtils.lerp(-0.02, 0.045, t)
      );
      handPhone.rotation.x = THREE.MathUtils.lerp(0.2, -0.52, t);
      shoulderR.rotation.x = THREE.MathUtils.lerp(-0.08, -1.18, t);
      shoulderR.rotation.z = THREE.MathUtils.lerp(0.06, -0.18, t);
      shoulderL.rotation.x = 0.08;
      headGroup.rotation.x = THREE.MathUtils.lerp(0, 0.34, t);
    } else {
      if (phonePullProgress > 0) {
        phonePullProgress = Math.max(0, phonePullProgress - dt * 1.4);
        if (phonePullProgress <= 0.02) handPhone.visible = false;
      }
      zzzBubbles.forEach((b) => (b.material.opacity = 0));
      pEyeL.visible = true;
      pEyeR.visible = true;
      sleepEyeLines.forEach((line) => { line.visible = false; });
      sleepProgress = 0;
      playerBody.rotation.x = THREE.MathUtils.lerp(playerBody.rotation.x, 0, dt * 6);
      playerBody.position.y = 0;

      const pDist = Math.hypot(playerGroup.position.x - playerTarget.x, playerGroup.position.z - playerTarget.z);
      if (pDist > 0.06) {
        const dir = new THREE.Vector3(playerTarget.x - playerGroup.position.x, 0, playerTarget.z - playerGroup.position.z).normalize();
        const step = Math.min(dt * 1.65, pDist);
        const nextPos = playerGroup.position.clone().addScaledVector(dir, step);
        const bypassFurniture =
          playerState === 'walking_to_bed' ||
          playerState === 'walking_to_chair' ||
          playerState === 'walking_to_seat' ||
          playerState === 'walking_to_toilet';
        const walkRadius = playerWaypoints.length > 0 ? 0.13 : 0.16;
        let moved = false;
        if (bypassFurniture || !canMoveChecker || canMoveChecker(playerGroup.position, nextPos, walkRadius)) {
          playerGroup.position.x = nextPos.x;
          playerGroup.position.z = nextPos.z;
          moved = true;
        } else {
          // Axis-separated smooth slide around tables, chairs, sofas & walls
          const tryX = new THREE.Vector3(nextPos.x, playerGroup.position.y, playerGroup.position.z);
          const tryZ = new THREE.Vector3(playerGroup.position.x, playerGroup.position.y, nextPos.z);
          if (Math.abs(dir.x) > 0.05 && canMoveChecker(playerGroup.position, tryX, walkRadius)) {
            playerGroup.position.x = tryX.x;
            moved = true;
          } else if (Math.abs(dir.z) > 0.05 && canMoveChecker(playerGroup.position, tryZ, walkRadius)) {
            playerGroup.position.z = tryZ.z;
            moved = true;
          }
        }
        if (!moved) {
          // Reached furniture/wall obstacle cleanly; stop instead of clipping through
          playerTarget.set(playerGroup.position.x, 0, playerGroup.position.z);
          playerWaypoints = [];
          if (pendingArrivalCallback) {
            const cb = pendingArrivalCallback;
            pendingArrivalCallback = null;
            cb();
          }
        }
        playerGroup.position.y = getFloorOffset(playerGroup.position.x, playerGroup.position.z) + (moved ? Math.abs(Math.sin(elapsed * 10)) * 0.045 : 0);
        playerGroup.rotation.y = Math.atan2(dir.x, dir.z);
        const walkCycle = Math.sin(elapsed * 9.5);
        hipL.rotation.x = walkCycle * 0.54;
        hipR.rotation.x = -walkCycle * 0.54;
        // Opposite arm-leg swing (left leg forward with right arm forward, never same-side!)
        shoulderL.rotation.x = -walkCycle * 0.46;
        shoulderR.rotation.x = walkCycle * 0.46;
        torso.rotation.y = -walkCycle * 0.09;
        shoulderL.rotation.z = -0.1;
        shoulderR.rotation.z = 0.1;
        headGroup.rotation.set(0, 0, 0);
      } else if (playerWaypoints.length > 0) {
        playerTarget.copy(playerWaypoints.shift());
      } else {
        if (blockedDoorTitle) {
          onMood(`被「${blockedDoorTitle}」擋住了，請先點擊門把它打開！`);
          blockedDoorTitle = null;
          pendingArrivalState = null;
          playerState = 'idle';
        }
        if (pendingArrivalCallback) {
          const cb = pendingArrivalCallback;
          pendingArrivalCallback = null;
          cb();
        }
        if (pendingArrivalState) {
          playerState = pendingArrivalState;
          pendingArrivalState = null;
          return;
        }
        if (playerState === 'walking_to_bed') {
          playerState = 'sleeping';
          return;
        }
        if (playerState === 'walking_to_chair') {
          playerState = 'sitting';
          return;
        }
        if (playerState === 'walking_to_seat') {
          playerState = 'sitting_custom';
          return;
        }
        playerGroup.position.y = getFloorOffset(playerGroup.position.x, playerGroup.position.z);
        hipL.rotation.x = 0;
        hipR.rotation.x = 0;
        shoulderL.rotation.x = Math.sin(elapsed * 2.4) * 0.1;
        shoulderR.rotation.x = -Math.sin(elapsed * 2.4) * 0.1;
        shoulderL.rotation.z = -0.12 - Math.sin(elapsed * 1.6) * 0.05;
        shoulderR.rotation.z = 0.12 + Math.sin(elapsed * 1.6) * 0.05;
        headGroup.rotation.y = Math.sin(elapsed * 0.85) * 0.24;
        headGroup.rotation.z = Math.sin(elapsed * 3.1) * 0.06;
        headGroup.rotation.x = Math.sin(elapsed * 2.0) * 0.05;

        wanderCooldown -= dt;
        if (wanderCooldown <= 0) {
          wanderCooldown = 5.0 + Math.random() * 5.0;
          if (Math.abs(floorBaseY) > 0.5) {
            // On 1F: wander gently inside the open 1F lobby walkway (never into walls or reception desk)
            playerTarget.set(
              THREE.MathUtils.lerp(7.6, 11.4, Math.random()),
              0,
              THREE.MathUtils.lerp(11.3, 12.6, Math.random())
            );
          } else {
            playerTarget.set(
              THREE.MathUtils.lerp(-0.4, 0.95, Math.random()),
              0,
              THREE.MathUtils.lerp(-0.95, 1.55, Math.random())
            );
          }
        }
      }

      if (playerActionTimer > 0) {
        playerActionTimer -= dt;
        const p = 1 - Math.max(0, playerActionTimer) / 0.75;
        if (playerActionType === 0) {
          playerGroup.position.y += Math.sin(p * Math.PI) * 0.35;
          shoulderL.rotation.z = -1.45;
          shoulderR.rotation.z = 1.45;
        } else if (playerActionType === 1) {
          playerGroup.rotation.y += dt * 9.0;
          playerGroup.position.y += Math.sin(p * Math.PI) * 0.16;
        } else {
          shoulderL.rotation.z = -2.4;
          shoulderR.rotation.z = 2.4;
          playerGroup.position.y += Math.abs(Math.sin(p * Math.PI * 2)) * 0.18;
        }
      }
      // Keep right arm naturally raised forward when holding an object so it never clips into body!
      if (isHoldingItem && playerState !== 'phone') {
        shoulderR.rotation.x = THREE.MathUtils.lerp(shoulderR.rotation.x, -0.72, Math.min(1, dt * 10));
        shoulderR.rotation.z = THREE.MathUtils.lerp(shoulderR.rotation.z, 0.12, Math.min(1, dt * 10));
      }
    }

    // Periodic 阿鵝 speech ("呱呱呱...")
    gooseMoodCooldown -= dt;
    if (gooseMoodCooldown <= 0) {
      gooseMoodCooldown = 14.0 + Math.random() * 10.0;
      const quack = GOOSE_LINES[Math.floor(Math.random() * GOOSE_LINES.length)];
      onMood({ icon: 'duck', speaker: '阿鵝', text: quack });
    }

    // Periodic random duck poop when wandering outside the cage
    if (!isGooseInCage() && gooseCageMode !== 'exiting') {
      goosePoopTimer -= dt;
      if (goosePoopTimer <= 0) {
        goosePoopTimer = 26.0 + Math.random() * 20.0;
        spawnDuckPoop(gooseRoot.position);
      }
    }

    // Follow Mode: continuously route 阿鵝 toward player (either First-Person or Nendoroid)
    if (gooseFollowMode && gooseCageMode === null) {
      gooseFollowRepathTimer -= dt;
      if (gooseFollowRepathTimer <= 0) {
        gooseFollowRepathTimer = 0.55;
        const followPt = typeof gooseFollowTargetGetter === 'function' ? gooseFollowTargetGetter() : playerGroup.position;
        if (followPt) {
          const distToLeader = Math.hypot(followPt.x - gooseRoot.position.x, followPt.z - gooseRoot.position.z);
          if (distToLeader > 0.62) {
            routeGooseTo(new THREE.Vector3(followPt.x, 0, followPt.z));
          } else {
            gooseWaypoints = [];
            gooseTarget.set(gooseRoot.position.x, 0, gooseRoot.position.z);
          }
        }
      }
    }

    // Goose autonomous waddle (2x faster walking, strict wall collision, head-down rapid beak eating/drinking!)
    const gDist = Math.hypot(gooseRoot.position.x - gooseTarget.x, gooseRoot.position.z - gooseTarget.z);
    const inCageBounds =
      Math.abs(gooseFloorBaseY) < 0.5 &&
      gooseRoot.position.x >= 4.82 && gooseRoot.position.x <= 5.88 &&
      gooseRoot.position.z >= 9.15 && gooseRoot.position.z <= 9.89;
    const gFloor = inCageBounds ? 0.068 : getGooseFloorOffset(gooseRoot.position.x, gooseRoot.position.z);
    if (gDist > 0.04) {
      const gDir = new THREE.Vector3(gooseTarget.x - gooseRoot.position.x, 0, gooseTarget.z - gooseRoot.position.z).normalize();
      const stepDist = Math.min(dt * 1.16, gDist);
      const nextPos = gooseRoot.position.clone().addScaledVector(gDir, stepDist);
      const bypassWallForCage = inCageBounds || gooseCageMode === 'exiting' ||
        (gooseCageMode === 'walking' && Math.hypot(gooseRoot.position.x - 5.35, gooseRoot.position.z - 9.52) < 0.95);
      let moved = false;
      if (bypassWallForCage || !canMoveChecker || canMoveChecker(gooseRoot.position, nextPos, 0.15, gooseFloorBaseY)) {
        gooseRoot.position.x = nextPos.x;
        gooseRoot.position.z = nextPos.z;
        moved = true;
      } else {
        const tryX = new THREE.Vector3(nextPos.x, gooseRoot.position.y, gooseRoot.position.z);
        const tryZ = new THREE.Vector3(gooseRoot.position.x, gooseRoot.position.y, nextPos.z);
        if (canMoveChecker(gooseRoot.position, tryX, 0.15, gooseFloorBaseY)) {
          gooseRoot.position.x = tryX.x;
          moved = true;
        } else if (canMoveChecker(gooseRoot.position, tryZ, 0.15, gooseFloorBaseY)) {
          gooseRoot.position.z = tryZ.z;
          moved = true;
        } else {
          gooseWaypoints = [];
          gooseTarget.set(gooseRoot.position.x, gooseFloorBaseY, gooseRoot.position.z);
          if (gooseCageMode === null && !gooseFollowMode) gooseWait = 0.6;
        }
      }
      gooseRoot.position.y = gFloor;
      if (moved) {
        gooseRoot.rotation.y = Math.atan2(gDir.x, gDir.z);
        const waddlePhase = elapsed * 15.5;
        const stride = Math.sin(waddlePhase);
        gooseModelHolder.rotation.x = 0;
        gooseModelHolder.rotation.z = -stride * 0.065;
        gooseModelHolder.position.y = Math.abs(stride) * 0.018;
        if (gNeckPivot) gNeckPivot.rotation.x = THREE.MathUtils.lerp(gNeckPivot.rotation.x, 0, Math.min(1, dt * 12));
        if (gLowerBill) gLowerBill.rotation.x = 0;
        if (gUpperBill) gUpperBill.rotation.x = 0;
        if (gFootL && gFootR) {
          gFootL.position.z = 0.02 + stride * 0.048;
          gFootR.position.z = 0.02 - stride * 0.048;
          gFootL.position.y = 0.015 + Math.max(0, Math.cos(waddlePhase)) * 0.022;
          gFootR.position.y = 0.015 + Math.max(0, -Math.cos(waddlePhase)) * 0.022;
        }
        if (gWingL && gWingR) {
          gWingL.rotation.x = -stride * 0.18;
          gWingR.rotation.x = stride * 0.18;
          gWingL.rotation.z = 0.08 + Math.max(0, -stride) * 0.12;
          gWingR.rotation.z = -0.08 - Math.max(0, stride) * 0.12;
        }
      }
    } else if (gooseWaypoints.length > 0) {
      gooseTarget.copy(gooseWaypoints.shift());
    } else {
      gooseRoot.position.y = gFloor;
      gooseModelHolder.rotation.z = 0;
      gooseModelHolder.position.y = Math.sin(elapsed * 3) * 0.003;
      if (gFootL && gFootR) {
        gFootL.position.set(-0.06, 0.018, 0.02);
        gFootR.position.set(0.06, 0.018, 0.02);
      }
      if (gWingL && gWingR) {
        gWingL.rotation.set(0, 0, 0);
        gWingR.rotation.set(0, 0, 0);
      }
      if (gooseCageMode === 'exiting') {
        gooseCageMode = null;
        gooseWait = 3.5;
        routeGooseTo(gooseExitTarget);
      } else if (gooseCageMode === 'walking') {
        gooseCageMode = 'eating';
        gooseCageTimer = 4.2;
        gooseTarget.set(5.48, 0.068, 9.52); // Stand clear of right food trough (at x=5.69)
      } else if (gooseCageMode === 'eating') {
        // Head lowers down toward bowl; body & neck barely move, ONLY beak moves rapidly!
        gooseRoot.rotation.y = Math.PI * 0.5;
        gooseModelHolder.rotation.x = 0.04;
        gooseModelHolder.position.y = 0.004;
        if (gNeckPivot) gNeckPivot.rotation.x = 0.56 + Math.sin(elapsed * 22) * 0.02;
        if (gLowerBill) gLowerBill.rotation.x = 0.06 + Math.abs(Math.sin(elapsed * 30)) * 0.44;
        if (gUpperBill) gUpperBill.rotation.x = -Math.abs(Math.sin(elapsed * 30)) * 0.12;
        gooseCageTimer -= dt;
        if (gooseCageTimer <= 0) {
          gooseCageMode = 'drinking';
          gooseCageTimer = 4.0;
          gooseTarget.set(5.22, 0.068, 9.52); // Stand clear of left water dispenser (at x=5.01)
        }
      } else if (gooseCageMode === 'drinking') {
        // Head lowers down to water dispenser; minimal body/neck motion, ONLY beak moves rapidly!
        gooseRoot.rotation.y = -Math.PI * 0.5;
        gooseModelHolder.rotation.x = 0.03;
        gooseModelHolder.position.y = 0.004;
        if (gNeckPivot) gNeckPivot.rotation.x = 0.50 + Math.sin(elapsed * 18) * 0.018;
        if (gLowerBill) gLowerBill.rotation.x = 0.05 + Math.abs(Math.sin(elapsed * 26)) * 0.36;
        if (gUpperBill) gUpperBill.rotation.x = -Math.abs(Math.sin(elapsed * 26)) * 0.09;
        gooseCageTimer -= dt;
        if (gooseCageTimer <= 0) {
          gooseCageMode = 'eating';
          gooseCageTimer = 4.2;
          gooseTarget.set(5.48, 0.068, 9.52);
        }
      } else {
        gooseModelHolder.rotation.x = 0;
        if (gNeckPivot) gNeckPivot.rotation.x = THREE.MathUtils.lerp(gNeckPivot.rotation.x, 0, Math.min(1, dt * 10));
        if (gLowerBill) gLowerBill.rotation.x = 0;
        if (gUpperBill) gUpperBill.rotation.x = 0;
        if (!gooseFollowMode) {
          gooseWait -= dt;
          if (gooseWait <= 0) {
            gooseWait = 2.0 + Math.random() * 3.0;
            for (let attempt = 0; attempt < 6; attempt++) {
              const cand = new THREE.Vector3(
                gooseRoot.position.x + THREE.MathUtils.lerp(-1.1, 1.1, Math.random()),
                0,
                gooseRoot.position.z + THREE.MathUtils.lerp(-1.1, 1.1, Math.random())
              );
              if (!canMoveChecker || canMoveChecker(gooseRoot.position, cand, 0.16, gooseFloorBaseY)) {
                gooseTarget.copy(cand);
                break;
              }
            }
          }
        }
      }
    }

    if (gooseExcited > 0) {
      gooseExcited -= dt;
      const p = 1 - gooseExcited / 1.2;
      gooseModelHolder.position.y += Math.abs(Math.sin(p * Math.PI * 3)) * 0.14;
      heartSpheres.forEach((hs, idx) => {
        hs.material.opacity = Math.sin(p * Math.PI);
        const angle = (idx / heartSpheres.length) * Math.PI * 2 + elapsed * 3;
        hs.position.set(Math.cos(angle) * 0.14, 0.55 + p * 0.35, Math.sin(angle) * 0.14);
      });
    } else {
      heartSpheres.forEach((hs) => (hs.material.opacity = 0));
    }
  }

  let canMoveChecker = null;
  function setCollisionChecker(fn) {
    canMoveChecker = fn;
  }

  function setExternalPosition(pos) {
    // First-person mode owns the player's world position; keep the visible character and door physics in sync.
    playerState = 'idle';
    playerWaypoints.length = 0;
    pendingArrivalState = null;
    playerTarget.set(pos.x, 0, pos.z);
    playerGroup.position.set(pos.x, getFloorOffset(pos.x, pos.z), pos.z);
  }

  return {
    playerGroup,
    gooseRoot,
    setFloorBaseY,
    setGooseFloorBaseY,
    bringGooseTo,
    getFloorBaseY: () => floorBaseY,
    setCollisionChecker,
    setGoosePathFinder,
    setFollowTargetGetter,
    setGooseFollow,
    toggleGooseFollow,
    isGooseFollowing,
    cleanDuckPoopById,
    cleanAllDuckPoops,
    getDuckPoopCount,
    setExternalPosition,
    carryAnchor,
    setHoldingItem,
    gooseRoot,
    sendGooseToCage,
    isGooseInCage,
    sendGooseOutOfCage,
    walkToAndDo,
    setPlayerTarget,
    setPlayerPath,
    cycleOutfit,
    startSleep,
    startSit,
    startSitAt,
    startToilet,
    setPhoneOut,
    getPhoneWorldPos,
    loadCustomGooseGLB,
    update
  };
}
