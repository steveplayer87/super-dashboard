import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRoomTextures } from './textures.js?v=52';
import { buildRoom, COMPASS } from './room.js?v=77';
window.ROOM_COMPASS = COMPASS;
import { createCharacters } from './characters.js?v=71';
import { createChristmasAndSnow } from './christmas.js?v=72';
import { createZhongliNeighborhood } from './neighborhood.js?v=77';
import { createStickerSystem } from './stickers.js?v=52';
import { toggleBgm, preloadGuitarSamples, playRealGuitarNote, GUITAR_NOTES, cycleKeyboardTone, getKeyboardTone, SFX, unlockAudio, playPianoNote, playGuitarFreq } from './audio.js?v=77';

preloadGuitarSamples();

// ── Scene & Renderer Setup ─────────────────────────────────────────────
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x74b0e6);
scene.fog = new THREE.FogExp2(0xbddaf5, 0.000045);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.12, 9500);
camera.position.set(0.4, 4.7, 5.4);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
container.appendChild(renderer.domElement);

const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.38;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.24, 0.45, 0.88);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = true;
controls.screenSpacePanning = false; // Horizontal ground-plane panning (never floats into sky or plunges underground!)
controls.panSpeed = 1.25;
controls.touches = {
  ONE: THREE.TOUCH.ROTATE,
  TWO: THREE.TOUCH.DOLLY_PAN
};
controls.maxPolarAngle = Math.PI * 0.485; // Strict above-ground horizon limit (never goes underground!)
controls.minDistance = 0.25;
controls.maxDistance = 2400;
controls.zoomToCursor = false;
controls.zoomSpeed = 3.6;
controls.target.set(0, 0.7, -0.1);
renderer.domElement.style.touchAction = 'none';

const _zoomRaycaster = new THREE.Raycaster();
const _zoomCenterNdc = new THREE.Vector2(0, 0);
const _zoomRayDir = new THREE.Vector3();
const _zoomPlane10F = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);       // y = 0 (10F apartment floor)
const _zoomPlane1F = new THREE.Plane(new THREE.Vector3(0, 1, 0), 27.8);     // y = -27.8 (1F / world ground plane)
const _zoomHitPt = new THREE.Vector3();
const _zoomVec = new THREE.Vector3();

// O(1) Re-anchor OrbitControls rotation pivot directly onto the visible floor/ground plane in front of the camera
// Prevents orbiting around infinity when looking at shallow angles or after panning far across the city!
function reanchorOrbitTargetToGround() {
  if (isPlayer2Mode) return;
  _zoomRaycaster.setFromCamera(_zoomCenterNdc, camera);
  _zoomRayDir.copy(_zoomRaycaster.ray.direction).normalize();
  const nearHome10F =
    camera.position.y > -6.0 &&
    camera.position.x > -24 && camera.position.x < 34 &&
    camera.position.z > -24 && camera.position.z < 38;
  const activePlane = nearHome10F ? _zoomPlane10F : _zoomPlane1F;
  if (_zoomRaycaster.ray.intersectPlane(activePlane, _zoomHitPt)) {
    const d = camera.position.distanceTo(_zoomHitPt);
    if (d >= 0.8 && d <= 450) {
      controls.target.copy(_zoomHitPt);
      return;
    }
  }
  const fallbackD = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target), 1.5, 220);
  controls.target.copy(camera.position).addScaledVector(_zoomRayDir, fallbackD);
  const floorMinY = nearHome10F ? 0.0 : -27.8;
  if (controls.target.y < floorMinY) controls.target.y = floorMinY;
}
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.isPrimary) reanchorOrbitTargetToGround();
}, { passive: true });

function applyCameraZoom(scaleFactor) {
  if (isPlayer2Mode) return;
  camTween = null;

  // O(1) pure-math view-proportional zoom (0.001ms per event — ZERO mesh raycast lag on big maps!):
  // Measures visual distance along screen center to the active floor/ground plane so identical gestures
  // produce identical screen-size scaling ANYWHERE in the world at silky 60 FPS!
  _zoomRaycaster.setFromCamera(_zoomCenterNdc, camera);
  _zoomRayDir.copy(_zoomRaycaster.ray.direction).normalize();

  const nearHome10F =
    camera.position.y > -6.0 &&
    camera.position.x > -24 && camera.position.x < 34 &&
    camera.position.z > -24 && camera.position.z < 38;
  const activePlane = nearHome10F ? _zoomPlane10F : _zoomPlane1F;

  let visualDist = null;
  if (_zoomRaycaster.ray.intersectPlane(activePlane, _zoomHitPt)) {
    const d = camera.position.distanceTo(_zoomHitPt);
    if (d > 0.35 && d < 3800) visualDist = d;
  }
  if (visualDist === null) {
    visualDist = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target), 1.0, 2600);
  }

  // Re-anchor controls.target directly on the center view ray at visualDist so it never stays stuck at home!
  controls.target.copy(camera.position).addScaledVector(_zoomRayDir, visualDist);

  const nextDist = THREE.MathUtils.clamp(visualDist * scaleFactor, 0.25, 2800);
  camera.position.copy(controls.target).addScaledVector(_zoomRayDir, -nextDist);
}

// Prevent Safari macOS/iOS native page pinch-zoom from hijacking 3D zoom
renderer.domElement.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
renderer.domElement.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

// Direct high-response 2-finger touchscreen pinch zoom (massive zoom per pinch, never stuck!)
let _pinchDist = 0;
renderer.domElement.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      _pinchDist = Math.hypot(dx, dy);
    }
  },
  { passive: true }
);
renderer.domElement.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length === 2 && _pinchDist > 8) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const next = Math.hypot(dx, dy);
      if (next > 8) {
        const ratio = _pinchDist / next;
        // Boost pinch dramatically (exponential 2.0x boost on top of OrbitControls)
        if (Math.abs(ratio - 1) > 0.002) {
          applyCameraZoom(Math.pow(ratio, 2.0));
        }
        _pinchDist = next;
      }
    }
  },
  { passive: true }
);
renderer.domElement.addEventListener('touchend', () => { _pinchDist = 0; }, { passive: true });

// Double-click any object/wall/shelf to focus camera target right on it for close-up inspection!
renderer.domElement.addEventListener('dblclick', (e) => {
  if (isPlayer2Mode) return;
  const rc = new THREE.Raycaster();
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
  rc.setFromCamera(ndc, camera);
  const hits = rc.intersectObjects(room.roomGroup.children, true);
  if (hits.length > 0) {
    const pt = hits[0].point.clone();
    const dir = camera.position.clone().sub(controls.target).normalize();
    const newDist = Math.max(0.45, Math.min(camera.position.distanceTo(pt) * 0.55, 2.2));
    camTween = {
      startPos: camera.position.clone(),
      endPos: pt.clone().addScaledVector(dir, newDist),
      startTarget: controls.target.clone(),
      endTarget: pt,
      t: 0
    };
  }
});

// Two-finger macOS trackpad pan + Ultra-responsive Trackpad Pinch & Mouse Wheel Zoom
const _panRight = new THREE.Vector3();
const _panUp = new THREE.Vector3();
const _panOffset = new THREE.Vector3();
renderer.domElement.addEventListener(
  'wheel',
  (e) => {
    if (isPlayer2Mode) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    camTween = null;

    // 1) Trackpad pinch-zoom (macOS sets e.ctrlKey = true): bold exponential zoom!
    if (e.ctrlKey) {
      const dy = THREE.MathUtils.clamp(e.deltaY, -30, 30);
      applyCameraZoom(Math.exp(dy * 0.058));
      return;
    }

    // 2) Trackpad two-finger slide -> smooth camera pan
    const isTrackpadPan = Math.abs(e.deltaX) > 0 || (e.deltaMode === 0 && Math.abs(e.deltaY) < 55);
    if (isTrackpadPan) {
      const dist = camera.position.distanceTo(controls.target);
      const factor = dist * 0.0018;
      _panRight.setFromMatrixColumn(camera.matrix, 0);
      _panUp.setFromMatrixColumn(camera.matrix, 1);
      _panOffset
        .copy(_panRight)
        .multiplyScalar(e.deltaX * factor)
        .addScaledVector(_panUp, -e.deltaY * factor);
      camera.position.add(_panOffset);
      controls.target.add(_panOffset);
      return;
    }

    // 3) Mouse scroll wheel -> bold exponential zoom per tick
    const dir = Math.sign(e.deltaY);
    if (dir !== 0) {
      applyCameraZoom(Math.exp(dir * 0.44));
    }
  },
  { passive: false, capture: true }
);

// ── Lighting ───────────────────────────────────────────────────────────
const hemiLight = new THREE.HemisphereLight(0xcbe0ff, 0x3b3024, 0.6);
scene.add(hemiLight);

const mainDirLight = new THREE.DirectionalLight(0xffecd0, 1.45);
mainDirLight.position.set(4.5, 6.8, 4.2);
mainDirLight.castShadow = true;
mainDirLight.shadow.mapSize.set(1024, 1024);
mainDirLight.shadow.camera.near = 1;
mainDirLight.shadow.camera.far = 16;
mainDirLight.shadow.camera.left = -3.8;
mainDirLight.shadow.camera.right = 3.8;
mainDirLight.shadow.camera.top = 3.8;
mainDirLight.shadow.camera.bottom = -3.8;
mainDirLight.shadow.bias = -0.0004;
scene.add(mainDirLight);

const ceilingLight = new THREE.PointLight(0xffdfa8, 1.65, 8.5, 1.35);
ceilingLight.position.set(0, 2.32, 0);
scene.add(ceilingLight);

const windowLight = new THREE.PointLight(0x6da6ff, 1.05, 5.2, 1.45);
windowLight.position.set(-2.2, 1.6, -0.3);
scene.add(windowLight);

// ── Outdoor Sunlight & Visible Glowing Sun Disc ────────────────────────
const sunLight = new THREE.DirectionalLight(0xfff0c2, 1.85);
sunLight.position.set(24, 19, 9);
sunLight.target.position.set(8, 0, 8);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 55;
sunLight.shadow.camera.left = -20;
sunLight.shadow.camera.right = 20;
sunLight.shadow.camera.top = 20;
sunLight.shadow.camera.bottom = -20;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight, sunLight.target);

// (v76) Removed floating glowing sunGroup orb above community while preserving sunLight directional lighting.

// ── UI Helpers ─────────────────────────────────────────────────────────
const infoCard = document.getElementById('info-card');
const infoTitle = document.getElementById('info-title');
const infoDesc = document.getElementById('info-desc');
let infoTimer = null;
function showInfo(title, desc) {
  infoTitle.textContent = title;
  infoDesc.textContent = desc;
  infoCard.classList.add('visible');
  clearTimeout(infoTimer);
  infoTimer = setTimeout(() => infoCard.classList.remove('visible'), 3600);
}

const PIXEL_ICONS = {
  sparkle:
    '<svg class="pixel-emoji" viewBox="0 0 8 8"><rect x="3" y="0" width="2" height="2" fill="#fde047"/><rect x="3" y="6" width="2" height="2" fill="#fde047"/><rect x="0" y="3" width="2" height="2" fill="#fde047"/><rect x="6" y="3" width="2" height="2" fill="#fde047"/><rect x="2" y="2" width="4" height="4" fill="#fef08a"/></svg>',
  duck:
    '<svg class="pixel-emoji" viewBox="0 0 8 8"><rect x="2" y="1" width="3" height="3" fill="#ffffff"/><rect x="5" y="2" width="2" height="1" fill="#f97316"/><rect x="4" y="2" width="1" height="1" fill="#0f172a"/><rect x="1" y="4" width="5" height="2" fill="#ffffff"/><rect x="2" y="6" width="1" height="1" fill="#f97316"/><rect x="4" y="6" width="1" height="1" fill="#f97316"/></svg>',
  music:
    '<svg class="pixel-emoji" viewBox="0 0 8 8"><rect x="3" y="1" width="4" height="1" fill="#38bdf8"/><rect x="3" y="2" width="1" height="4" fill="#38bdf8"/><rect x="6" y="2" width="1" height="3" fill="#38bdf8"/><rect x="1" y="5" width="3" height="2" fill="#7dd3fc"/><rect x="4" y="4" width="3" height="2" fill="#7dd3fc"/></svg>',
  snow:
    '<svg class="pixel-emoji" viewBox="0 0 8 8"><rect x="3" y="0" width="2" height="8" fill="#bae6fd"/><rect x="0" y="3" width="8" height="2" fill="#bae6fd"/><rect x="1" y="1" width="2" height="2" fill="#e0f2fe"/><rect x="5" y="5" width="2" height="2" fill="#e0f2fe"/><rect x="5" y="1" width="2" height="2" fill="#e0f2fe"/><rect x="1" y="5" width="2" height="2" fill="#e0f2fe"/></svg>',
  coffee:
    '<svg class="pixel-emoji" viewBox="0 0 8 8"><rect x="2" y="0" width="1" height="2" fill="#cbd5e1"/><rect x="4" y="0" width="1" height="2" fill="#cbd5e1"/><rect x="1" y="3" width="5" height="4" fill="#d97706"/><rect x="6" y="4" width="1" height="2" fill="#d97706"/><rect x="2" y="3" width="3" height="1" fill="#fef3c7"/></svg>',
  heart:
    '<svg class="pixel-emoji" viewBox="0 0 8 8"><rect x="1" y="1" width="2" height="2" fill="#fb7185"/><rect x="5" y="1" width="2" height="2" fill="#fb7185"/><rect x="0" y="2" width="8" height="2" fill="#f43f5e"/><rect x="1" y="4" width="6" height="1" fill="#f43f5e"/><rect x="2" y="5" width="4" height="1" fill="#e11d48"/><rect x="3" y="6" width="2" height="1" fill="#e11d48"/></svg>',
  sleep:
    '<svg class="pixel-emoji" viewBox="0 0 8 8"><rect x="1" y="1" width="4" height="1" fill="#a5b4fc"/><rect x="3" y="2" width="1" height="1" fill="#a5b4fc"/><rect x="2" y="3" width="1" height="1" fill="#a5b4fc"/><rect x="1" y="4" width="4" height="1" fill="#a5b4fc"/><rect x="5" y="4" width="2" height="1" fill="#c7d2fe"/><rect x="5" y="6" width="2" height="1" fill="#c7d2fe"/></svg>',
  star:
    '<svg class="pixel-emoji" viewBox="0 0 8 8"><rect x="3" y="0" width="2" height="2" fill="#facc15"/><rect x="1" y="2" width="6" height="2" fill="#facc15"/><rect x="2" y="4" width="4" height="2" fill="#eab308"/><rect x="1" y="6" width="2" height="1" fill="#eab308"/><rect x="5" y="6" width="2" height="1" fill="#eab308"/></svg>'
};

const moodBubble = document.getElementById('mood-bubble');
let moodTimer = null;
function showMood(input) {
  const item = typeof input === 'string' ? { icon: 'sparkle', text: input } : (input || { icon: 'sparkle', text: '' });
  const iconSvg = PIXEL_ICONS[item.icon] || PIXEL_ICONS.sparkle;
  const label = item.speaker ? `${item.speaker}：${item.text}` : item.text;
  moodBubble.innerHTML = `${iconSvg}<span></span>`;
  moodBubble.querySelector('span').textContent = label;
  moodBubble.classList.add('visible');
  clearTimeout(moodTimer);
  moodTimer = setTimeout(() => moodBubble.classList.remove('visible'), 3800);
}

// ── Build Room, Characters, Christmas & Stickers ───────────────────────
const textures = createRoomTextures();
let chars = null;
const room = buildRoom(scene, textures, () =>
  chars ? [chars.playerGroup.position, chars.gooseRoot.position] : []
);
chars = createCharacters(scene, room.register, showMood);
chars.setCollisionChecker(room.canMoveFirstPerson);
chars.setGoosePathFinder?.(room.findWalkPath);
chars.setFollowTargetGetter?.(() => (isPlayer2Mode ? p2Pos : chars.playerGroup.position));

const btnGooseFollow = document.getElementById('btn-goose-follow');
btnGooseFollow?.addEventListener('click', () => {
  unlockAudio?.();
  SFX.quack();
  const following = chars.toggleGooseFollow?.();
  btnGooseFollow.classList.toggle('active', Boolean(following));
  showInfo(
    following ? '已呼叫阿鵝跟隨！' : '已取消阿鵝跟隨',
    following ? '阿鵝現在會自動繞過牆壁跟在你的身邊散步！' : '阿鵝恢復自由在房間裡散步模式。'
  );
});

const xmas = createChristmasAndSnow(scene, room.register);
const neighborhood = createZhongliNeighborhood(scene, room.register, room.walkableFloors);
const stickers = createStickerSystem(scene, room.stickerTargets, showInfo);

setTimeout(() => {
  const loading = document.getElementById('loading');
  if (loading) loading.classList.add('hidden');
}, 300);

// ── Embedded App Modal (with Browser Navigation Bar) ───────────────────
const appModal = document.getElementById('app-modal');
const modalWindow = appModal.querySelector('.modal-window');
const modalTitle = document.getElementById('modal-title');
const modalFrame = document.getElementById('modal-frame');
const modalExt = document.getElementById('modal-ext');
const modalBack = document.getElementById('modal-back');
const modalForward = document.getElementById('modal-forward');
const modalReload = document.getElementById('modal-reload');
const modalHome = document.getElementById('modal-home');
const modalUrlInput = document.getElementById('modal-url-input');
const modalGo = document.getElementById('modal-go');

let modalHistory = [];
let modalHistIdx = -1;
let modalHomeUrl = 'https://www.google.com/webhp?igu=1';

function normalizeBrowserInput(raw) {
  const s = (raw || '').trim();
  if (!s) return modalHomeUrl;
  if (/^https?:\/\//i.test(s) || s.startsWith('./') || s.startsWith('/')) return s;
  if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(s)) return `https://${s}`;
  return `https://www.google.com/search?igu=1&q=${encodeURIComponent(s)}`;
}

function navigateModalTo(url, pushHistory = true) {
  const target = normalizeBrowserInput(url);
  if (pushHistory) {
    modalHistory = modalHistory.slice(0, modalHistIdx + 1);
    modalHistory.push(target);
    modalHistIdx = modalHistory.length - 1;
  }
  modalFrame.src = target;
  if (modalUrlInput) modalUrlInput.value = target;
  if (modalExt) modalExt.href = target;
}

function openEmbeddedApp(title, url, portrait = false) {
  modalWindow.classList.toggle('portrait', Boolean(portrait));
  modalTitle.textContent = title;
  modalHomeUrl = url;
  modalHistory = [url];
  modalHistIdx = 0;
  modalExt.href = url;
  modalFrame.src = url;
  if (modalUrlInput) modalUrlInput.value = url;
  appModal.classList.add('open');
}

modalBack?.addEventListener('click', () => {
  if (modalHistIdx > 0) {
    modalHistIdx -= 1;
    navigateModalTo(modalHistory[modalHistIdx], false);
  } else {
    try { modalFrame.contentWindow?.history.back(); } catch {}
  }
});
modalForward?.addEventListener('click', () => {
  if (modalHistIdx < modalHistory.length - 1) {
    modalHistIdx += 1;
    navigateModalTo(modalHistory[modalHistIdx], false);
  } else {
    try { modalFrame.contentWindow?.history.forward(); } catch {}
  }
});
modalReload?.addEventListener('click', () => {
  const curr = modalHistory[modalHistIdx] || modalUrlInput?.value || modalHomeUrl;
  navigateModalTo(curr, false);
});
modalHome?.addEventListener('click', () => {
  navigateModalTo(modalHomeUrl, true);
});
modalGo?.addEventListener('click', () => {
  navigateModalTo(modalUrlInput?.value || modalHomeUrl, true);
});
modalUrlInput?.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') {
    navigateModalTo(modalUrlInput.value, true);
  }
});

document.getElementById('modal-close').addEventListener('click', () => {
  appModal.classList.remove('open');
  modalFrame.src = 'about:blank';
  restoreFpvPointerLock();
});

// ── Live Spotify Pill (Drag Handle to Expand Play/Pause/Next) ──────────
const spotifyPill = document.getElementById('spotify-pill');
const spotifyCover = document.getElementById('spotify-cover');
const spotifyTrack = document.getElementById('spotify-track');
const spotifyArtist = document.getElementById('spotify-artist');
const spotifyHandle = document.getElementById('spotify-handle');
const spToggleBtn = document.getElementById('sp-toggle');
const spNextBtn = document.getElementById('sp-next');

let spDragStartX = 0;
let spDragging = false;
let spSkipNextClick = false;
spotifyPill?.addEventListener('click', (e) => {
  if (e.target.closest('#sp-toggle') || e.target.closest('#sp-next')) return;
  if (spSkipNextClick) {
    spSkipNextClick = false;
    return;
  }
  spotifyPill.classList.toggle('expanded');
  if (getIOSSpotifyBridge()) {
    getIOSSpotifyBridge().postMessage({ action: 'connect' });
  }
});
spotifyHandle.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  spDragStartX = e.clientX;
  spDragging = true;
});
window.addEventListener('pointerup', (e) => {
  if (!spDragging) return;
  spDragging = false;
  spSkipNextClick = true;
  setTimeout(() => { spSkipNextClick = false; }, 120);
  const dx = e.clientX - spDragStartX;
  if (dx > 16) spotifyPill.classList.add('expanded');
  else if (dx < -16) spotifyPill.classList.remove('expanded');
  else spotifyPill.classList.toggle('expanded');
});

function renderSpotifyUI(data) {
  if (!data) return;
  if (data.artwork) {
    spotifyCover.src = data.artwork;
    spotifyCover.style.display = 'block';
  } else {
    spotifyCover.style.display = 'none';
  }
  const stateLabel = data.state === 'playing' ? '播放中' : data.state === 'paused' ? '已暫停' : '未開啟';
  spotifyTrack.textContent = data.track || 'Spotify';
  spotifyArtist.textContent = data.artist ? `${stateLabel} · ${data.artist}` : stateLabel;
  spToggleBtn.innerHTML =
    data.state === 'playing'
      ? '<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
}

const urlParams = new URLSearchParams(window.location.search);
const isHostedInSuperDashboard = urlParams.get('host') === 'superdashboard';
const isLocalDevServer =
  !isHostedInSuperDashboard &&
  (location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1' ||
    location.hostname.startsWith('192.168.') ||
    location.hostname.endsWith('.local')) &&
  location.protocol.startsWith('http');

function getIOSSpotifyBridge() {
  try {
    if (window.webkit?.messageHandlers?.spotifyRemote) return window.webkit.messageHandlers.spotifyRemote;
    if (window.parent && window.parent !== window && window.parent.webkit?.messageHandlers?.spotifyRemote) {
      return window.parent.webkit.messageHandlers.spotifyRemote;
    }
  } catch {}
  return null;
}

window.addEventListener('message', (e) => {
  if (e?.data?.type === 'spotify-state' && e.data.payload) {
    renderSpotifyUI(e.data.payload);
  }
});

async function fetchSpotify() {
  const iosBridge = getIOSSpotifyBridge();
  if (iosBridge) {
    iosBridge.postMessage({ action: 'status' });
    return;
  }
  if (!isLocalDevServer) {
    renderSpotifyUI({
      state: 'paused',
      track: 'Spotify 連動待命',
      artist: '請於 iOS 超級儀表板 App 開啟'
    });
    return;
  }
  try {
    const res = await fetch('/api/spotify');
    renderSpotifyUI(await res.json());
  } catch {}
}

async function toggleSpotifyPlayback() {
  const iosBridge = getIOSSpotifyBridge();
  if (iosBridge) {
    iosBridge.postMessage({ action: 'toggle' });
    return;
  }
  if (!isLocalDevServer) {
    showInfo('Spotify App Remote', '網頁版無法直接控制本機 Spotify，請於 iOS 超級儀表板 App 中點擊以連線 Spotify。');
    return;
  }
  try {
    const res = await fetch('/api/spotify/toggle', { method: 'POST' });
    const data = await res.json();
    renderSpotifyUI(data);
  } catch {}
}

async function nextSpotifyTrack() {
  const iosBridge = getIOSSpotifyBridge();
  if (iosBridge) {
    iosBridge.postMessage({ action: 'next' });
    return;
  }
  if (!isLocalDevServer) {
    showInfo('Spotify App Remote', '請於 iOS 超級儀表板 App 連線 Spotify 後切換曲目。');
    return;
  }
  try {
    const res = await fetch('/api/spotify/next', { method: 'POST' });
    const data = await res.json();
    renderSpotifyUI(data);
    showInfo('Spotify 下一首', `${data.track}${data.artist ? ' — ' + data.artist : ''}`);
  } catch {}
}

spToggleBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleSpotifyPlayback(); });
spNextBtn.addEventListener('click', (e) => { e.stopPropagation(); nextSpotifyTrack(); });

async function syncProjectMonitor() {
  if (!isLocalDevServer) {
    room.updateMonitorScreen([
      { name: '超級儀表板 3D', status: 'running', port: 'WEB' },
      { name: '專案啟動器（展示模式）', status: 'stopped', port: 'DEMO' },
      { name: '衣櫥穿搭管理', status: 'stopped', port: 'DEMO' }
    ]);
    return;
  }
  try {
    const res = await fetch('/api/projects');
    const data = await res.json();
    if (data.success && Array.isArray(data.projects)) {
      room.updateMonitorScreen(data.projects);
    }
  } catch {}
}

fetchSpotify();
syncProjectMonitor();
if (isLocalDevServer || getIOSSpotifyBridge()) {
  setInterval(fetchSpotify, 3500);
}
if (isLocalDevServer) {
  setInterval(syncProjectMonitor, 5000);
}

async function openWardrobeApp() {
  releasePointerLockForModal();
  modalWindow.classList.add('portrait');
  if (!isLocalDevServer) {
    const WARDROBE_GH_URL = 'https://steveplayer87.github.io/wardrobe-master/';
    modalTitle.textContent = '衣櫥穿搭管理系統 (Wardrobe Master)';
    modalExt.href = WARDROBE_GH_URL;
    appModal.classList.add('open');
    modalFrame.src = WARDROBE_GH_URL;
    return;
  }
  modalTitle.textContent = '衣櫥穿搭管理系統 (Wardrobe Master) — 啟動中...';
  modalExt.href = 'http://localhost:4173';
  appModal.classList.add('open');
  try {
    await fetch('/api/wardrobe/start', { method: 'POST' });
  } catch {}
  setTimeout(() => {
    modalTitle.textContent = '衣櫥穿搭管理系統 (Wardrobe Master)';
    modalFrame.src = 'http://localhost:4173';
  }, 600);
}

// ── Phone Overlay (Super Dashboard embedded mode when hosted, anti-crash depth=1!) ──
const SUPER_DASHBOARD_URL = isHostedInSuperDashboard
  ? '../index.html?embed=phone&depth=1'
  : 'https://steveplayer87.github.io/super-dashboard/?embed=phone&depth=1';
const RAILMAP_PHONE_URL = isLocalDevServer
  ? 'http://localhost:3001/?phone=1'
  : './launcher-demo.html?view=railmap';
const phoneOverlay = document.getElementById('phone-overlay');
const railmapPhoneFrame = document.getElementById('railmap-phone-frame');
const phoneHeaderTitle = document.getElementById('phone-header-title');
const phoneSwitchBtn = document.getElementById('phone-switch-btn');
let phoneOpen = false;
let phoneMode = 'dashboard'; // 'dashboard' | 'railmap'
let prePhoneCam = null;

// ── Real 3D Handheld Smartphone for FPV Pocket Pull-Out Animation ──────
const fpHandPhone = new THREE.Group();
(function buildFpHandPhone() {
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.25, metalness: 0.72 });
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256;
  screenCanvas.height = 512;
  const sctx = screenCanvas.getContext('2d');
  const grad = sctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.55, '#1e3a5f');
  grad.addColorStop(1, '#0b1220');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 256, 512);
  sctx.fillStyle = 'rgba(56,189,248,0.22)';
  sctx.fillRect(20, 66, 216, 86);
  sctx.fillStyle = '#e2e8f0';
  sctx.font = 'bold 28px sans-serif';
  sctx.textAlign = 'center';
  sctx.fillText('超級儀表板', 128, 120);
  sctx.fillStyle = 'rgba(255,255,255,0.14)';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      sctx.fillRect(26 + c * 74, 185 + r * 86, 56, 56);
    }
  }
  const scrTex = new THREE.CanvasTexture(screenCanvas);
  scrTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshStandardMaterial({
    map: scrTex,
    emissive: 0x38bdf8,
    emissiveMap: scrTex,
    emissiveIntensity: 0.72,
    roughness: 0.14
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.228, 0.012), bodyMat);
  fpHandPhone.add(body);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.214), screenMat);
  screen.position.z = 0.0066;
  fpHandPhone.add(screen);
  // Subtle holding thumb/palm silhouette on right edge
  const handMat = new THREE.MeshStandardMaterial({ color: 0xf7d1b0, roughness: 0.65 });
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.095, 0.032), handMat);
  palm.position.set(0.052, -0.055, -0.016);
  fpHandPhone.add(palm);
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.042, 6, 10), handMat);
  thumb.position.set(0.046, -0.025, 0.012);
  thumb.rotation.z = 0.35;
  fpHandPhone.add(thumb);
  fpHandPhone.visible = false;
  camera.add(fpHandPhone);
  if (!scene.children.includes(camera)) scene.add(camera);
})();

let phoneAnimState = 'idle'; // 'idle' | 'opening' | 'open' | 'closing'
let phoneAnimT = 0;
const FP_PHONE_POCKET_POS = new THREE.Vector3(0.26, -0.52, -0.18);
const FP_PHONE_FACE_POS = new THREE.Vector3(0.0, -0.015, -0.31);
const FP_PHONE_POCKET_ROT = new THREE.Euler(0.92, -0.48, -0.38);
const FP_PHONE_FACE_ROT = new THREE.Euler(0, 0, 0);

function updatePhonePocketAnim(dt) {
  if (phoneAnimState !== 'opening' && phoneAnimState !== 'closing') return;
  const dur = phoneAnimState === 'opening' ? 0.52 : 0.38;
  phoneAnimT = Math.min(1, phoneAnimT + dt / dur);
  const u = phoneAnimState === 'opening' ? phoneAnimT : 1 - phoneAnimT;
  const ease = 1 - Math.pow(1 - u, 3);
  fpHandPhone.visible = true;
  fpHandPhone.position.lerpVectors(FP_PHONE_POCKET_POS, FP_PHONE_FACE_POS, ease);
  // Natural forward wrist swing arc as phone clears the pocket
  fpHandPhone.position.y += Math.sin(ease * Math.PI) * 0.045;
  fpHandPhone.rotation.set(
    THREE.MathUtils.lerp(FP_PHONE_POCKET_ROT.x, FP_PHONE_FACE_ROT.x, ease),
    THREE.MathUtils.lerp(FP_PHONE_POCKET_ROT.y, FP_PHONE_FACE_ROT.y, ease),
    THREE.MathUtils.lerp(FP_PHONE_POCKET_ROT.z, FP_PHONE_FACE_ROT.z, ease)
  );
  if (phoneAnimT >= 1) {
    if (phoneAnimState === 'opening') {
      phoneAnimState = 'open';
      fpHandPhone.visible = false;
      if (phoneOpen) {
        loadPhoneAppUrl();
        phoneOverlay.classList.add('open');
      }
    } else {
      phoneAnimState = 'idle';
      fpHandPhone.visible = false;
    }
  }
}

async function loadPhoneAppUrl() {
  if (phoneMode === 'railmap') {
    if (phoneHeaderTitle) phoneHeaderTitle.textContent = 'Railmap 手機裝置（按 ESC 收回）';
    if (phoneSwitchBtn) phoneSwitchBtn.textContent = '切儀表板';
    try {
      await fetch('/api/railmap/start', { method: 'POST' });
    } catch {}
    railmapPhoneFrame.src = RAILMAP_PHONE_URL;
  } else {
    if (phoneHeaderTitle) phoneHeaderTitle.textContent = '超級儀表板（按 ESC 收回）';
    if (phoneSwitchBtn) phoneSwitchBtn.textContent = '切 Railmap';
    railmapPhoneFrame.src = SUPER_DASHBOARD_URL;
  }
}

phoneSwitchBtn?.addEventListener('click', () => {
  SFX.click();
  phoneMode = phoneMode === 'dashboard' ? 'railmap' : 'dashboard';
  loadPhoneAppUrl();
});

async function openPhone() {
  releasePointerLockForModal();
  if (phoneOpen) return;
  phoneOpen = true;
  SFX.click();
  document.getElementById('btn-phone').classList.add('active');
  if (isPlayer2Mode) {
    // True 3D pocket pull-out animation in front of FPV camera before revealing interactive screen!
    phoneAnimState = 'opening';
    phoneAnimT = 0;
    fpHandPhone.visible = true;
    fpHandPhone.position.copy(FP_PHONE_POCKET_POS);
    fpHandPhone.rotation.copy(FP_PHONE_POCKET_ROT);
  } else {
    prePhoneCam = { pos: camera.position.clone(), target: controls.target.clone() };
    chars.setPhoneOut(true);
    const pPos = chars.getPhoneWorldPos();
    camTween = {
      pos: pPos.clone().add(new THREE.Vector3(0.45, 0.35, 0.78)),
      target: pPos.clone()
    };
    setTimeout(() => {
      if (phoneOpen) {
        loadPhoneAppUrl();
        phoneOverlay.classList.add('open');
      }
    }, 680);
  }
}

function closePhone() {
  if (!phoneOpen) return;
  phoneOpen = false;
  SFX.click();
  phoneOverlay.classList.remove('open');
  railmapPhoneFrame.src = 'about:blank';
  chars.setPhoneOut(false);
  document.getElementById('btn-phone').classList.remove('active');
  if (isPlayer2Mode) {
    phoneAnimState = 'closing';
    phoneAnimT = 0;
    fpHandPhone.visible = true;
    restoreFpvPointerLock();
  } else if (prePhoneCam) {
    camTween = prePhoneCam;
    prePhoneCam = null;
  }
}

document.getElementById('btn-phone').addEventListener('click', () => (phoneOpen ? closePhone() : openPhone()));
document.getElementById('phone-close-btn').addEventListener('click', closePhone);

// ── Playable Electric Guitar Overlay ───────────────────────────────────
const guitarOverlay = document.getElementById('guitar-overlay');
const guitarNotesWrap = document.getElementById('guitar-notes');
const GUITAR_KEYS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', "'"];
const GUITAR_CHORDS = {
  Em: ['E3', 'B3', 'E4', 'G4', 'B4', 'E5'],
  G: ['G3', 'B3', 'D4', 'G4', 'B4', 'D5'],
  Am: ['A3', 'E4', 'A4', 'E5'],
  D: ['D4', 'A4', 'D5']
};
const noteButtons = new Map();
if (guitarNotesWrap) {
  GUITAR_NOTES.forEach((note, i) => {
    const btn = document.createElement('button');
    btn.className = 'g-note';
    btn.type = 'button';
    btn.innerHTML = `<span>${note}</span><span class="g-key">${GUITAR_KEYS[i].toUpperCase()}</span>`;
    const triggerNote = () => {
      playRealGuitarNote(note, 0, 0.55);
      btn.classList.add('active');
      setTimeout(() => btn.classList.remove('active'), 160);
    };
    btn.addEventListener('pointerdown', triggerNote);
    btn.addEventListener('pointerenter', (e) => {
      if (e.buttons === 1) triggerNote();
    });
    guitarNotesWrap.appendChild(btn);
    noteButtons.set(GUITAR_KEYS[i], triggerNote);
  });
}

document.querySelectorAll('[data-chord]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const seq = GUITAR_CHORDS[btn.dataset.chord] || [];
    seq.forEach((n, idx) => playRealGuitarNote(n, idx * 0.045, 0.45));
  });
});
document.getElementById('guitar-riff-btn')?.addEventListener('click', () => {
  const riffName = SFX.guitarRiff();
  showInfo(`電吉他 Riff：${riffName}`, '使用真實 Stratocaster 錄音取樣演奏！');
});
document.getElementById('guitar-sp-btn')?.addEventListener('click', toggleSpotifyPlayback);
document.getElementById('guitar-close')?.addEventListener('click', () => {
  guitarOverlay.classList.remove('open');
  restoreFpvPointerLock();
});

// ── Universal Object Pick-Up, Full-Size Carry & Translucent Placement Preview ──
let pickupMode = false;
let heldItem = null; // { obj, origParent, origScale, title }
let pendingPlacement = null; // { previewObj, targetPos, yaw }
const btnPickup = document.getElementById('btn-pickup');
const btnDropItem = document.getElementById('btn-drop-item');
const dropItemLabel = document.getElementById('drop-item-label');

// Dedicated First-Person right-hand anchor (never mixed with God-view Nendoroid!)
scene.add(camera);
const fpHandAnchor = new THREE.Group();
fpHandAnchor.position.set(0.26, -0.22, -0.48);
camera.add(fpHandAnchor);

// Floating confirmation bar for translucent placement preview (clean single-row layout)
const placementBar = document.createElement('div');
placementBar.id = 'placement-confirm-bar';
placementBar.style.cssText =
  'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:920;display:none;align-items:center;gap:8px;padding:9px 14px;border-radius:14px;background:rgba(15,23,42,0.94);border:1px solid rgba(56,189,248,0.55);color:#f8fafc;font:500 13px/1.2 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,0.45);backdrop-filter:blur(10px);white-space:nowrap;flex-wrap:nowrap;max-width:94vw;overflow-x:auto;';
placementBar.innerHTML =
  '<span id="place-bar-title" style="font-weight:600;color:#7dd3fc;white-space:nowrap;">擺放預覽</span>' +
  '<span style="opacity:0.78;font-size:12px;white-space:nowrap;">←/→ 旋轉</span>' +
  '<button id="place-rot-l" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;white-space:nowrap;flex-shrink:0;">↺</button>' +
  '<button id="place-rot-r" style="padding:5px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;white-space:nowrap;flex-shrink:0;">↻</button>' +
  '<button id="place-confirm-btn" style="padding:6px 12px;border-radius:8px;border:none;background:#0ea5e9;color:#fff;font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0;">確認擺放</button>' +
  '<button id="place-cancel-btn" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.22);background:transparent;color:#cbd5e1;cursor:pointer;white-space:nowrap;flex-shrink:0;">取消</button>';
document.body.appendChild(placementBar);

function setPickupMode(on) {
  pickupMode = Boolean(on);
  btnPickup?.classList.toggle('active', pickupMode);
  if (pickupMode) {
    showInfo('拿取模式已開啟', '點擊任何物品即可走過去拿起，點地板會先出現半透明預覽確認擺放！');
  }
}

btnPickup?.addEventListener('click', () => {
  SFX.click();
  setPickupMode(!pickupMode);
});

function positionObjAtWorld(obj, targetPos, yaw) {
  // Strictly horizontal Y-axis rotation ONLY — never tilt on X or Z!
  obj.rotation.set(0, yaw, 0);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const center = new THREE.Vector3();
  box.getCenter(center);
  // Small air-cushion clearance (2.4cm for red phone, 2.0cm for poop plush, 0.6cm default) guarantees zero bottom clipping on any surface!
  const id = obj.userData?.interactId;
  const airLift = id === 'entry_red_phone' ? 0.024 : (id === 'entry_poop_plush' ? 0.020 : (obj.userData?.airLift || 0.006));
  const deltaWorld = new THREE.Vector3(
    targetPos.x - center.x,
    targetPos.y + airLift - box.min.y,
    targetPos.z - center.z
  );
  if (obj.parent) {
    const invQuat = new THREE.Quaternion();
    obj.parent.getWorldQuaternion(invQuat).invert();
    deltaWorld.applyQuaternion(invQuat);
  }
  obj.position.add(deltaWorld);
}

function makeTranslucentPreview(srcObj, origScale) {
  const clone = srcObj.clone(true);
  clone.scale.copy(origScale);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.traverse((child) => {
    if (child.isMesh && child.material) {
      const makeGhost = (m) => {
        const gm = m.clone();
        gm.transparent = true;
        gm.opacity = 0.48;
        gm.depthWrite = false;
        if ('emissive' in gm && gm.emissive) {
          gm.emissive = new THREE.Color(0x38bdf8);
          gm.emissiveIntensity = 0.32;
        }
        return gm;
      };
      child.material = Array.isArray(child.material) ? child.material.map(makeGhost) : makeGhost(child.material);
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  return clone;
}

function cancelPlacementPreview() {
  if (!pendingPlacement) return;
  scene.remove(pendingPlacement.previewObj);
  pendingPlacement = null;
  placementBar.style.display = 'none';
  document.body.classList.remove('glb-placing');
  if (heldItem) {
    if (heldItem.isNewGlb) {
      heldItem.obj.parent?.remove(heldItem.obj);
      heldItem = null;
      chars.setHoldingItem?.(false);
    } else {
      heldItem.obj.visible = true;
    }
  }
}

function startPlacementPreview(worldPos = null) {
  if (!heldItem) return;
  const basePos = isPlayer2Mode ? p2Pos : chars.playerGroup.position;
  const baseYaw = isPlayer2Mode ? p2Yaw + Math.PI : chars.playerGroup.rotation.y;
  const dropTarget = worldPos
    ? worldPos.clone()
    : new THREE.Vector3(basePos.x + Math.sin(baseYaw) * 0.65, 0, basePos.z + Math.cos(baseYaw) * 0.65);

  if (pendingPlacement) {
    pendingPlacement.targetPos.copy(dropTarget);
    positionObjAtWorld(pendingPlacement.previewObj, pendingPlacement.targetPos, pendingPlacement.yaw);
    SFX.click();
    return;
  }

  const previewObj = makeTranslucentPreview(heldItem.obj, heldItem.origScale);
  const startYaw = baseYaw;
  scene.add(previewObj);
  positionObjAtWorld(previewObj, dropTarget, startYaw);
  heldItem.obj.visible = false;
  pendingPlacement = { previewObj, targetPos: dropTarget, yaw: startYaw };
  const titleEl = document.getElementById('place-bar-title');
  if (titleEl) titleEl.textContent = `擺放預覽：${heldItem.title}`;
  placementBar.style.display = 'flex';
  document.body.classList.add('glb-placing');
  SFX.click();
}

function rotatePlacementPreview(deltaRad) {
  if (!pendingPlacement) return;
  pendingPlacement.yaw += deltaRad;
  positionObjAtWorld(pendingPlacement.previewObj, pendingPlacement.targetPos, pendingPlacement.yaw);
  SFX.click();
}

function confirmPlacementPreview() {
  if (!heldItem || !pendingPlacement) return;
  const { obj, origParent, origScale, title } = heldItem;
  const { targetPos, yaw, previewObj } = pendingPlacement;
  scene.remove(previewObj);
  pendingPlacement = null;
  placementBar.style.display = 'none';
  document.body.classList.remove('glb-placing');

  if (activePickupAnim?.obj === obj) activePickupAnim = null;
  obj.visible = true;
  origParent.attach(obj);
  obj.scale.copy(origScale);
  positionObjAtWorld(obj, targetPos, yaw);
  if (obj.userData?.interactId) {
    saveMovedObjectState(obj.userData.interactId, targetPos, yaw);
  }
  heldItem = null;
  chars.setHoldingItem?.(false);
  btnDropItem?.classList.remove('visible');
  // Auto-exit pickup mode after placing an item to avoid accidental next pickup!
  if (pickupMode) setPickupMode(false);
  SFX.drop();
  showInfo(`已放下：${title}`, '已照指定角度平穩擺放完成並自動退出拿取模式！');
}

document.getElementById('place-rot-l')?.addEventListener('click', (e) => {
  e.stopPropagation();
  rotatePlacementPreview(Math.PI / 12);
});
document.getElementById('place-rot-r')?.addEventListener('click', (e) => {
  e.stopPropagation();
  rotatePlacementPreview(-Math.PI / 12);
});
document.getElementById('place-confirm-btn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  confirmPlacementPreview();
});
document.getElementById('place-cancel-btn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  cancelPlacementPreview();
});

btnDropItem?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (pendingPlacement) confirmPlacementPreview();
  else startPlacementPreview(null);
});

function resolvePickableTarget(hitObj) {
  let cur = hitObj;
  let interactRoot = null;
  while (cur && cur !== room.roomGroup && cur !== scene) {
    if (cur.userData?.nonPickable) return null;
    if (cur.userData?.interactId) {
      if (cur.userData.interactId === 'door' || cur.userData.interactId.startsWith('door_')) return null;
      interactRoot = cur;
      break;
    }
    cur = cur.parent;
  }
  if (interactRoot) return interactRoot;
  // Otherwise pick the clicked mesh itself (if not a floor/wall)
  let walk = hitObj;
  while (walk && walk !== room.roomGroup && walk !== scene) {
    if (walk.userData?.nonPickable) return null;
    walk = walk.parent;
  }
  return hitObj;
}

let activePickupAnim = null; // { obj, startPos, endPos, startQuat, endQuat, startScale, endScale, t, dur }

function attachPickedItem(target, useFirstPersonHand) {
  const origParent = target.parent;
  const origScale = target.scale.clone();
  const title = target.userData?.title || '房間物件';

  const anchor = useFirstPersonHand ? fpHandAnchor : chars.carryAnchor;
  if (!useFirstPersonHand) chars.setHoldingItem?.(true);

  // Attach while preserving current world transform so we can smoothly animate from its original spot into hand!
  anchor.attach(target);
  const startPos = target.position.clone();
  const startQuat = target.quaternion.clone();
  const startScale = target.scale.clone();

  // Compute exact final resting local transform in hand
  target.rotation.set(0, 0, 0);
  target.position.set(0, 0, 0);
  target.scale.copy(origScale);
  target.updateMatrixWorld(true);
  const localBox = new THREE.Box3().setFromObject(target);
  const size = localBox.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.08);
  const limit = useFirstPersonHand ? 0.28 : 0.34;
  const handFit = maxDim > limit ? limit / maxDim : 1.0;
  const endScale = origScale.clone().multiplyScalar(handFit);
  const endPos = useFirstPersonHand
    ? new THREE.Vector3(0, -0.04, 0)
    : new THREE.Vector3(0.03, -0.02, Math.min(0.11, (size.z * handFit) * 0.42 + 0.03));
  const endQuat = new THREE.Quaternion();

  // Restore start transform & launch smooth 0.34s pickup-to-hand arc animation!
  target.position.copy(startPos);
  target.quaternion.copy(startQuat);
  target.scale.copy(startScale);
  activePickupAnim = { obj: target, startPos, endPos, startQuat, endQuat, startScale, endScale, t: 0, dur: 0.34 };

  heldItem = { obj: target, origParent, origScale, title, fpHeld: useFirstPersonHand };
  if (dropItemLabel) dropItemLabel.textContent = `預覽放下：${title}`;
  btnDropItem?.classList.add('visible');
  SFX.pickup();
  showInfo(`已拿起：${title}`, '點地板或按「預覽放下」即可調整水平角度並平穩放下！');
}

function tryPickUpAtRay(rc) {
  const hits = rc.intersectObjects(room.roomGroup.children, true);
  for (const h of hits) {
    const target = resolvePickableTarget(h.object);
    if (!target) continue;
    if (heldItem && heldItem.obj === target) continue;
    if (pendingPlacement) cancelPlacementPreview();
    if (heldItem) {
      startPlacementPreview(null);
      confirmPlacementPreview();
    }

    if (isPlayer2Mode) {
      // First-Person mode: player picks it up with their own hand immediately
      attachPickedItem(target, true);
    } else {
      // God view: Nendoroid walks over to the item first, then picks it up!
      const itemWorldPos = new THREE.Vector3();
      target.getWorldPosition(itemWorldPos);
      const dist = Math.hypot(
        chars.playerGroup.position.x - itemWorldPos.x,
        chars.playerGroup.position.z - itemWorldPos.z
      );
      if (dist <= 0.85) {
        attachPickedItem(target, false);
      } else {
        const title = target.userData?.title || '房間物件';
        const pathRes = room.findWalkPath(chars.playerGroup.position, itemWorldPos);
        SFX.step();
        showInfo(`正走去拿取：${title}`, '黏土人正走過去把物品拿在右手上...');
        chars.walkToAndDo?.(pathRes, () => {
          if (target.parent) attachPickedItem(target, false);
        });
      }
    }
    return true;
  }
  return false;
}

window.addEventListener('keydown', (e) => {
  if (pendingPlacement) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      rotatePlacementPreview(Math.PI / 12);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      rotatePlacementPreview(-Math.PI / 12);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmPlacementPreview();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      cancelPlacementPreview();
      return;
    }
  }
  if (guitarOverlay?.classList.contains('open')) {
    if (e.key === 'Escape') {
      guitarOverlay.classList.remove('open');
      return;
    }
    const fn = noteButtons.get(e.key.toLowerCase());
    if (fn) {
      fn();
      return;
    }
  }
  if (e.key === 'ArrowUp' && !pendingPlacement && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    const pop = document.getElementById('control-popover');
    if (pop && !pop.classList.contains('open')) {
      pop.classList.add('open');
      document.getElementById('btn-more-controls')?.classList.add('active');
      document.body.classList.add('control-open');
    }
    return;
  }
  if (e.key === 'ArrowDown' && !pendingPlacement && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    const pop = document.getElementById('control-popover');
    if (pop && pop.classList.contains('open')) {
      pop.classList.remove('open');
      document.getElementById('btn-more-controls')?.classList.remove('active');
      document.body.classList.remove('control-open');
    }
    return;
  }
  if (e.key === 'c' || e.key === 'C') {
    if (!phoneOpen) openPhone();
    else closePhone();
  } else if (e.key === 'b' || e.key === 'B') {
    if (backpackOverlay?.classList.contains('open')) closeBackpack();
    else openBackpack();
  } else if (e.key === 'g' || e.key === 'G') {
    setPickupMode(!pickupMode);
  } else if (e.key === 'Escape') {
    let handled = false;
    if (phoneOpen) { closePhone(); handled = true; }
    if (switchOverlay.classList.contains('open')) { closeSwitch(); handled = true; }
    if (pickupMode) { setPickupMode(false); handled = true; }
    if (handled) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
});

// ── Switch Console Demo Game ───────────────────────────────────────────
const switchOverlay = document.getElementById('switch-overlay');
const switchCanvas = document.getElementById('switch-canvas');
const swCtx = switchCanvas.getContext('2d');
let switchRaf = null;
let swDuckX = 200;
let swScore = 0;
let swDrops = [];

function startSwitchGame() {
  switchOverlay.classList.add('open');
  swScore = 0;
  swDrops = Array.from({ length: 6 }, () => ({ x: Math.random() * 380 + 10, y: Math.random() * -200, s: 1.5 + Math.random() * 1.6 }));
  const loop = () => {
    swCtx.fillStyle = '#111c33';
    swCtx.fillRect(0, 0, 400, 250);
    // Snowflakes
    swCtx.fillStyle = '#ffffff';
    swDrops.forEach((d) => {
      d.y += d.s;
      swCtx.beginPath();
      swCtx.arc(d.x, d.y, 4, 0, Math.PI * 2);
      swCtx.fill();
      if (d.y > 210 && d.y < 236 && Math.abs(d.x - swDuckX) < 24) {
        swScore++;
        SFX.click();
        d.y = -10;
        d.x = Math.random() * 380 + 10;
      } else if (d.y > 250) {
        d.y = -10;
        d.x = Math.random() * 380 + 10;
      }
    });
    // Mini Goose Catcher
    swCtx.fillStyle = '#fefcf6';
    swCtx.fillRect(swDuckX - 18, 215, 36, 20);
    swCtx.fillStyle = '#f28c28';
    swCtx.fillRect(swDuckX + 12, 220, 10, 6);
    swCtx.fillStyle = '#f5c542';
    swCtx.font = 'bold 14px sans-serif';
    swCtx.fillText(`SCORE: ${swScore}`, 14, 24);
    switchRaf = requestAnimationFrame(loop);
  };
  cancelAnimationFrame(switchRaf);
  loop();
}

function closeSwitch() {
  switchOverlay.classList.remove('open');
  cancelAnimationFrame(switchRaf);
  restoreFpvPointerLock();
}

switchCanvas.addEventListener('pointermove', (e) => {
  const rect = switchCanvas.getBoundingClientRect();
  swDuckX = ((e.clientX - rect.left) / rect.width) * 400;
});
document.getElementById('switch-close').addEventListener('click', closeSwitch);

// ── Raycasting, Stickers Long-Press Lift & Interactions ────────────────
const raycaster = new THREE.Raycaster();
const pointerDownPos = new THREE.Vector2();
let camTween = null;
let longPressTimer = null;
let didLongPress = false;

const CENTER_NDC = new THREE.Vector2(0, 0);
function getNDC(e) {
  if (isPlayer2Mode && document.pointerLockElement === renderer.domElement) {
    return CENTER_NDC.clone();
  }
  const rect = renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos.set(e.clientX, e.clientY);
  didLongPress = false;
  clearTimeout(longPressTimer);
  longPressTimer = setTimeout(() => {
    raycaster.setFromCamera(getNDC(e), camera);
    if (stickers.tryLiftSticker(raycaster)) {
      didLongPress = true;
      SFX.curtain();
    }
  }, 500);
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 8) {
    clearTimeout(longPressTimer);
  }
});

renderer.domElement.addEventListener('pointerup', (e) => {
  clearTimeout(longPressTimer);
  if (didLongPress) return;
  const isLockedFP = isPlayer2Mode && document.pointerLockElement === renderer.domElement;
  const maxMove = isPlayer2Mode ? 14 : 6;
  if (!isLockedFP && Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > maxMove) return;

  // In First-Person mode, ALWAYS cast from the exact center crosshair (0, 0) first!
  const tapNDC = getNDC(e);
  raycaster.setFromCamera(isPlayer2Mode ? CENTER_NDC : tapNDC, camera);

  // If placing or moving a sticker
  if (stickers.hasActivePlacement()) {
    const stickerHits = raycaster.intersectObjects(stickers.stickerTargets, true);
    if (stickerHits.length > 0) {
      SFX.paper();
      stickers.placeStickerAtHit(stickerHits[0]);
      return;
    }
  }

  // If currently in translucent placement preview, clicking ANY room surface repositions the preview there!
  if (pendingPlacement) {
    const allRoomHits = raycaster.intersectObjects(room.roomGroup.children, true).filter((h) => {
      let cur = h.object;
      while (cur) {
        if (cur === pendingPlacement.previewObj) return false;
        cur = cur.parent;
      }
      return true;
    });
    if (allRoomHits.length > 0) {
      startPlacementPreview(allRoomHits[0].point);
      SFX.click();
      return;
    }
    const floorDrop = raycaster.intersectObjects(room.walkableFloors, true);
    if (floorDrop.length > 0) {
      startPlacementPreview(floorDrop[0].point);
      SFX.click();
      return;
    }
  }

  // Universal Pick-Up / Drop Mode (toggle '拿取 (G)' or Shift+Click any item)
  if (pickupMode || e.shiftKey) {
    if (heldItem) {
      const floorDrop = raycaster.intersectObjects(room.walkableFloors, true);
      if (floorDrop.length > 0) {
        startPlacementPreview(floorDrop[0].point);
        return;
      }
      startPlacementPreview(null);
      return;
    }
    if (tryPickUpAtRay(raycaster)) return;
  }

  const isVisibleInScene = (o) => {
    let cur = o;
    while (cur) {
      if (cur.visible === false) return false;
      cur = cur.parent;
    }
    return true;
  };
  let hits = raycaster.intersectObjects(room.interactables, true).filter((h) => isVisibleInScene(h.object));
  // In unlocked/touch First-Person mode, if center crosshair didn't hit an interactable, fallback to direct tap position
  if (hits.length === 0 && isPlayer2Mode && !isLockedFP) {
    raycaster.setFromCamera(tapNDC, camera);
    hits = raycaster.intersectObjects(room.interactables, true).filter((h) => isVisibleInScene(h.object));
  }
  if (hits.length > 0) {
    let obj = hits[0].object;
    while (obj && !obj.userData.interactId) obj = obj.parent;
    if (obj && obj.userData.interactId) {
      const { interactId, title, desc, onInteract } = obj.userData;

      if (room.triggerKnockCheck(interactId)) {
        SFX.bonk();
        showInfo(`${title} 被打飛了！`, '狂點成功把物件打飛倒地，幾秒後會自動歸位～');
        return;
      }

      if (onInteract) onInteract();

      if (interactId === 'goose') SFX.quack();
      else if (interactId === 'guitar') {
        playRealGuitarNote('E4', 0, 0.45);
        playRealGuitarNote('B4', 0.06, 0.4);
        releasePointerLockForModal();
        guitarOverlay?.classList.add('open');
        showInfo('水藍 Stratocaster 電吉他', '點擊琴格或按鍵盤 A–\' 彈奏，也可以刷和弦！');
        return;
      } else if (interactId === 'keyboard_controls') {
        const nextTone = cycleKeyboardTone(1);
        SFX.keyboard(nextTone);
        showInfo(`電子琴音色已切換：${nextTone.name}`, '點擊琴鍵即可用新音色彈奏，再點左側旋鈕／按鈕可切換其他音色！');
        return;
      } else if (interactId === 'keyboard') {
        const toneName = SFX.keyboard();
        showInfo(`61鍵電子琴（${toneName}）`, '點擊左側旋鈕／滑輪／按鈕可切換不同音色！');
        return;
      } else if (interactId === 'curtain' || interactId === 'room_window_sash') SFX.curtain();
      else if (interactId === 'chef_penguin') SFX.chef();
      else if (interactId === 'ac_unit') SFX.acBeep();
      else if (interactId === 'xmas_switch') {
        SFX.switchToggle();
        document.getElementById('btn-tree').click();
        return;
      } else if (interactId === 'xmas_tree') {
        SFX.switchToggle();
        showInfo(`霓虹聖誕樹：${xmas.getTreeModeName()}`, '點擊聖誕樹可切換「霓虹常亮／螺旋跑馬燈／彩虹呼吸派對／關閉」。');
        return;
      } else if (interactId === 'switch') {
        SFX.switchGame();
        camTween = {
          pos: new THREE.Vector3(0.98, 1.05, -1.25),
          target: new THREE.Vector3(0.98, 0.83, -1.92)
        };
        setTimeout(() => startSwitchGame(), 320);
        return;
      } else if (interactId === 'bed') {
        if (isPlayer2Mode) {
          toggleP2Sleep();
          return;
        }
        const sleeping = chars.startSleep();
        room.setSealAside(sleeping);
        document.getElementById('btn-sleep').classList.toggle('active', sleeping);
        SFX.sleep();
        showInfo(sleeping ? '移開海豹抱枕並上床睡覺 Zzz' : '起床伸懶腰', sleeping ? '角色正在走到床邊仰躺休息！' : '回到房間自由活動！');
        return;
      } else if (interactId === 'lime_cushion') {
        if (isPlayer2Mode) {
          toggleP2SitAt(new THREE.Vector3(0.48, 0, -1.24), 0.48, Math.PI, '書桌餐椅');
          return;
        }
        const sitting = chars.startSit();
        document.getElementById('btn-sit').classList.toggle('active', sitting);
        SFX.click();
        showInfo(sitting ? '坐上書桌餐椅' : '離開椅子', sitting ? '走過去坐到萊姆抱枕椅子上！' : '起身活動中～');
        return;
      } else if (interactId === 'door' || interactId.startsWith('door_')) {
        SFX.door();
        setTimeout(() => saveDoorStates?.(), 60);
      }
      else if (interactId === 'desk_lamp' || interactId === 'xmas_tree') SFX.switchToggle();
      else if (interactId === 'goose_frame' || interactId === 'front_shelf' || interactId === 'dragon_plush') SFX.art();
      else if (room.seatMap.has(interactId)) {
        const seat = room.seatMap.get(interactId);
        if (seat) {
          if (isPlayer2Mode) {
            toggleP2SitAt(seat.seatPos, seat.seatY, seat.facingY, seat.label);
            return;
          }
          const pathRes = room.findWalkPath(chars.playerGroup.position, seat.seatPos);
          const ok = chars.startSitAt(seat.seatPos, seat.seatY, seat.facingY, seat.label, pathRes);
          SFX.click();
          if (pathRes.blockedBy) {
            showInfo(`被「${pathRes.blockedBy}」擋住了`, '請先點擊門把它打開，角色才能走過去坐下！');
          } else {
            showInfo(ok ? `前往坐上${seat.label}` : `離開${seat.label}`, ok ? '角色正在沿著正確動線走過去坐下！' : '已起身活動。');
          }
          return;
        }
      } else if (interactId.startsWith('toilet_')) {
        const tData = room.toiletMap.get(interactId);
        if (tData) {
          // If poop is already in the bowl, clicking flushes it away!
          if (tData.hasPoop()) {
            tData.flush();
            SFX.flush();
            showInfo(`${title}沖水中`, '便便已經順利沖掉並蓋上馬桶蓋！');
            return;
          }
          if (isPlayer2Mode) {
            toggleP2Toilet(tData, title);
            return;
          }
          const pathRes = room.findWalkPath(chars.playerGroup.position, tData.seatPos);
          const going = chars.startToilet(tData.seatPos, tData.facingY, () => {
            tData.leavePoop();
            showInfo('上完廁所了！', '馬桶裡留有便便，再點一次馬桶即可沖水！');
          }, pathRes);
          SFX.click();
          if (pathRes.blockedBy) {
            showInfo(`被「${pathRes.blockedBy}」擋住了`, '請先點擊門把它打開才能進浴室上廁所！');
          } else if (going) {
            tData.openLid();
            showInfo(`前往${title}坐馬桶`, '角色正在走去坐上馬桶，上完後會留有便便喔！');
          } else {
            showInfo('起身離開馬桶', '可再點一次馬桶沖水。');
          }
          return;
        }
        SFX.flush();
      } else if (interactId === 'dining_chandelier') {
        const isOn = room.toggleChandelierLight?.();
        SFX.click();
        showInfo(
          isOn ? '餐廳水晶吊燈（暖橘燈已開啟）' : '餐廳水晶吊燈（暖橘燈已關閉）',
          isOn ? '餐桌與薑餅屋被溫暖的橘色燈光照亮了！' : '已關閉水晶吊燈暖橘光源。'
        );
        return;
      } else if (interactId === 'lobby_butler') {
        SFX.click();
        showInfo('一樓大廳管家', room.getButlerLine?.() || desc);
        return;
      } else if (interactId === 'living_art_0' || interactId === 'living_art_1') {
        SFX.click();
        window._pendingLivingArtIdx = interactId === 'living_art_0' ? 0 : 1;
        releasePointerLockForModal();
        document.getElementById('living-art-input')?.click();
        showInfo(title, '請選擇一張照片來替換這幅客廳掛畫！');
        return;
      } else if (interactId === 'main_lobby_iron_gate') {
        const opened = neighborhood.toggleMainLobbyGate?.();
        SFX.door();
        showInfo(
          opened ? '社區大廳鐵閘門已開啟' : '社區大廳鐵閘門已關閉',
          opened ? '現在可以直接走出社區大廳到光輝二街人行道！' : '大門已上鎖關閉，再次點擊可重新開啟。'
        );
        return;
      } else if (interactId && interactId.startsWith('main_lobby_sofa_')) {
        const sofaSeats = {
          main_lobby_sofa_0: { pos: new THREE.Vector3(37.45, -27.8, -17.5), facing: -Math.PI / 2, label: '社區大廳仿古三人沙發' },
          main_lobby_sofa_1: { pos: new THREE.Vector3(36.45, -27.8, -19.75), facing: 0, label: '社區大廳仿古單人沙發（南側）' },
          main_lobby_sofa_2: { pos: new THREE.Vector3(36.45, -27.8, -15.25), facing: Math.PI, label: '社區大廳仿古單人沙發（北側）' }
        };
        const s = sofaSeats[interactId] || sofaSeats.main_lobby_sofa_0;
        const seatY = -27.8 + 0.62;
        SFX.click();
        if (isPlayer2Mode) {
          toggleP2SitAt(s.pos, seatY, s.facing, s.label);
        } else {
          chars.startSitAt(s.pos, seatY, s.facing, s.label, { waypoints: [s.pos] });
        }
        const ctx = getAuntieContextForPlayer('sitting');
        const auntieLine = neighborhood.notifyPlayerSatInLobby?.(s.pos.x, s.pos.z, ctx) || '哎呀！回來啦～坐著休息一下吧！';
        SFX.auntieVoice?.('warm');
        showInfo(`坐上${s.label} — 社區大媽林阿姨走過來聊天`, `林阿姨：「${auntieLine}」`);
        maybeOpenAuntieRpg(true);
        return;
      } else if (interactId === 'main_lobby_auntie') {
        const ctx = getAuntieContextForPlayer('general');
        const auntieLine = neighborhood.getNextAuntieLine?.(ctx) || '哎呀！吃飽沒？';
        SFX.auntieVoice?.(ctx === 'from_sogo' ? 'excited' : 'warm');
        showInfo('社區熱心大媽（林阿姨）', `林阿姨：「${auntieLine}」`);
        maybeOpenAuntieRpg(false);
        return;
      } else if (interactId && interactId.startsWith('pet_dog_')) {
        SFX.dogBark?.();
        showInfo(obj.userData?.title || '路邊小狗', '汪汪！小狗開心地搖著尾巴向你打招呼！');
        return;
      } else if (interactId && interactId.startsWith('pet_cat_')) {
        SFX.catMeow?.();
        showInfo(obj.userData?.title || '路邊小貓', '喵嗚～小貓咪蹭了蹭你的腳邊撒嬌！');
        return;
      } else if (interactId === 'sogo_small_world_clock') {
        neighborhood.triggerSogoClockShow?.();
        SFX.pickup();
        showInfo('遠東 SOGO 小小世界時鐘', '「小小世界鐘」整點音樂人偶慶典表演開始！12 位各國人偶同步歡快舞動中！');
        return;
      } else if (interactId === 'jet_sl_purple' || (interactId && interactId.startsWith('youbike_'))) {
        const veh = neighborhood.getRideableById?.(interactId);
        if (veh) {
          SFX.click();
          mountOrToggleVehicle(veh);
        }
        return;
      } else if (interactId && interactId.startsWith('santa_gift_')) {
        // Click a placed Santa gift box to open it (revealing its unique 3D mini toy + Christmas blessing!)
        const root = obj;
        if (!root || (heldItem && heldItem.obj === root)) return;
        const gData = root.userData.giftData;
        if (!gData) return;
        if (!gData.opened) {
          gData.opened = true;
          if (gData.lidGroup) gData.lidGroup.rotation.x = -Math.PI * 0.68;
          if (gData.toyGroup) {
            gData.toyGroup.visible = true;
            gData.toyGroup.position.y = 0.165;
          }
          root.userData.title = `聖誕禮物：${gData.toyName}`;
          root.userData.desc = `祝福：「${gData.blessing}」`;
          SFX.pickup();
          showInfo(`打開聖誕禮物：${gData.toyName}`, `聖誕老公公的祝福：「${gData.blessing}」`);
        } else {
          SFX.click();
          showInfo(`聖誕禮物：${gData.toyName}`, `聖誕老公公的祝福：「${gData.blessing}」`);
        }
        return;
      } else if (interactId === 'santa_sleigh') {
        const nowMs = performance.now();
        if (!window._santaClicks || nowMs - (window._santaLastClickMs || 0) > 4500) {
          window._santaClicks = 0;
        }
        window._santaClicks += 1;
        window._santaLastClickMs = nowMs;
        if (window._santaClicks < 3) {
          SFX.click();
          showInfo(`追到聖誕老公公雪橇！（${window._santaClicks}/3）`, `再連續點擊 ${3 - window._santaClicks} 次就能拿到聖誕禮物喔！`);
          return;
        }
        window._santaClicks = 0;
        if (heldItem) {
          SFX.bonk();
          showInfo('手上已經拿著物品囉', '請先找地方放下手上的物品，或按「背包 (B)」收進背包再領取聖誕禮物！');
          return;
        }

        // Shuffled bags so every Santa gift has a DIFFERENT 3D mini toy & DIFFERENT blessing!
        const TOY_TYPES = [
          { key: 'teddy', name: '迷你小泰迪熊' },
          { key: 'snowman', name: '迷你聖誕雪人' },
          { key: 'duck', name: '黃金柯爾鴨公仔' },
          { key: 'train', name: '發條紅皮小火車' },
          { key: 'snowglobe', name: '水晶雪花球' },
          { key: 'star', name: '發光許願金星' },
          { key: 'robot', name: '發條小機器人' },
          { key: 'tree', name: '迷你桌上聖誕樹' }
        ];
        const BLESSINGS = [
          '願你在新的一年裡，每天都有暖暖的陽光和滿滿的好心情！',
          '祝你和阿鵝平安健康，天天開心、煩惱通通飛走！',
          '願你的每一個小夢想，都在今年冬天悄悄發芽實現！',
          '聖誕快樂！希望今晚的星星替你照亮所有前方的路！',
          '祝你每天都能吃到最愛的美食，睡個最香甜的好覺！',
          '願這份小小驚喜，為你的家帶來一整年的幸運與笑聲！',
          '不管外頭多冷，願你的房間永遠充滿溫暖與好運！',
          '祝你靈感源源不絕，所有想做的計畫都順利完成！',
          '願你被溫柔以待，身邊永遠有懂你、挺你的好朋友！',
          '聖誕快樂！明天起好事會一件接一件悄悄敲門喔！',
          '祝你平安順心，連出門散步都能遇到最棒的天氣！',
          '願這個冬天留下的，都是最閃亮、最值得回味的記憶！'
        ];
        if (!window._toyBag || window._toyBag.length === 0) {
          window._toyBag = TOY_TYPES.slice().sort(() => Math.random() - 0.5);
        }
        if (!window._blessingBag || window._blessingBag.length === 0) {
          window._blessingBag = BLESSINGS.slice().sort(() => Math.random() - 0.5);
        }
        const chosenToy = window._toyBag.pop();
        const chosenBlessing = window._blessingBag.pop();

        // Build the unique 3D mini toy mesh hidden inside the box
        const toyGroup = new THREE.Group();
        const mkM = (c, opts = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.48, ...opts });
        if (chosenToy.key === 'teddy') {
          const fur = mkM(0xa16207, { roughness: 0.85 });
          const body = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), fur);
          body.position.y = 0.055;
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), fur);
          head.position.y = 0.125;
          const earL = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), fur);
          earL.position.set(-0.032, 0.158, 0);
          const earR = earL.clone(); earR.position.x = 0.032;
          const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 6, 12), mkM(0xdc2626));
          scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.092;
          toyGroup.add(body, head, earL, earR, scarf);
        } else if (chosenToy.key === 'snowman') {
          const snow = mkM(0xf8fafc, { roughness: 0.8 });
          const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 10), snow);
          b1.position.y = 0.05;
          const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), snow);
          b2.position.y = 0.125;
          const nose = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.032, 8), mkM(0xf97316));
          nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.125, 0.042);
          const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.036, 10), mkM(0xdc2626));
          hat.position.y = 0.172;
          toyGroup.add(b1, b2, nose, hat);
        } else if (chosenToy.key === 'duck') {
          const gold = mkM(0xfacc15, { roughness: 0.35, metalness: 0.25 });
          const body = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), gold);
          body.scale.set(1, 0.82, 1.25); body.position.y = 0.048;
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), gold);
          head.position.set(0, 0.105, 0.036);
          const bill = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.028), mkM(0xf97316));
          bill.position.set(0, 0.098, 0.072);
          const hat = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.048, 8), mkM(0xdc2626));
          hat.position.set(0, 0.155, 0.032);
          toyGroup.add(body, head, bill, hat);
        } else if (chosenToy.key === 'train') {
          const loco = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.065, 0.14), mkM(0xdc2626));
          loco.position.y = 0.055;
          const cab = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.055, 0.06), mkM(0x1d4ed8));
          cab.position.set(0, 0.10, -0.035);
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.012, 0.045, 8), mkM(0x1e293b));
          stack.position.set(0, 0.105, 0.042);
          const wheelMat = mkM(0xfacc15, { metalness: 0.5 });
          for (const wx of [-0.042, 0.042]) for (const wz of [-0.042, 0.042]) {
            const w = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 8), wheelMat);
            w.rotation.z = Math.PI / 2; w.position.set(wx, 0.022, wz);
            toyGroup.add(w);
          }
          toyGroup.add(loco, cab, stack);
        } else if (chosenToy.key === 'snowglobe') {
          const base = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.038, 12), mkM(0x78350f));
          base.position.y = 0.02;
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(0.062, 14, 14),
            new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.45 })
          );
          dome.position.y = 0.092;
          const miniTree = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.065, 8), mkM(0x16a34a));
          miniTree.position.y = 0.075;
          toyGroup.add(base, miniTree, dome);
        } else if (chosenToy.key === 'star') {
          const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.03, 10), mkM(0x334155));
          ped.position.y = 0.015;
          const star = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.062, 0),
            new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.5 })
          );
          star.position.y = 0.10;
          toyGroup.add(ped, star);
        } else if (chosenToy.key === 'robot') {
          const metal = mkM(0x38bdf8, { metalness: 0.55, roughness: 0.35 });
          const torso = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.078, 0.058), metal);
          torso.position.y = 0.065;
          const head = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.052, 0.052), metal);
          head.position.y = 0.135;
          const eyeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 1.0 });
          const eL = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), eyeMat);
          eL.position.set(-0.016, 0.138, 0.028);
          const eR = eL.clone(); eR.position.x = 0.016;
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 6), mkM(0xef4444));
          ant.position.y = 0.175;
          toyGroup.add(torso, head, eL, eR, ant);
        } else {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.035, 8), mkM(0x78350f));
          trunk.position.y = 0.018;
          const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.075, 10), mkM(0x15803d));
          c1.position.y = 0.065;
          const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.068, 10), mkM(0x16a34a));
          c2.position.y = 0.112;
          const topper = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.8 }));
          topper.position.y = 0.16;
          toyGroup.add(trunk, c1, c2, topper);
        }
        toyGroup.visible = false;
        toyGroup.position.set(0, 0.08, 0);

        // Build a cute 3D wrapped Christmas Gift Box with hinged lid!
        const giftColors = [0xdc2626, 0x059669, 0x2563eb, 0xd97706, 0x9333ea];
        const boxCol = giftColors[Math.floor(Math.random() * giftColors.length)];
        const giftObj = new THREE.Group();
        const boxMat = new THREE.MeshStandardMaterial({ color: boxCol, roughness: 0.45 });
        const ribMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.4 });
        const gBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.165, 0.24), boxMat);
        gBox.position.y = 0.0825;
        const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.248, 0.168, 0.044), ribMat);
        r1.position.y = 0.0825;
        const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.168, 0.248), ribMat);
        r2.position.y = 0.0825;

        // Hinged lid group pivoted at back edge (y = 0.165, z = -0.125)
        const lidGroup = new THREE.Group();
        lidGroup.position.set(0, 0.165, -0.125);
        const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.258, 0.045, 0.258), boxMat);
        lidMesh.position.set(0, 0.022, 0.125);
        const lr1 = new THREE.Mesh(new THREE.BoxGeometry(0.264, 0.049, 0.045), ribMat);
        lr1.position.set(0, 0.022, 0.125);
        const lr2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.049, 0.264), ribMat);
        lr2.position.set(0, 0.022, 0.125);
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 14), ribMat);
        bow.position.set(0, 0.058, 0.125);
        bow.rotation.x = Math.PI / 2;
        lidGroup.add(lidMesh, lr1, lr2, bow);

        giftObj.add(gBox, r1, r2, lidGroup, toyGroup);
        const giftId = `santa_gift_${Date.now()}`;
        giftObj.userData.interactId = giftId;
        giftObj.userData.title = '聖誕老公公的禮物盒（點擊開啟）';
        giftObj.userData.desc = '擺好後點擊禮物盒即可打開，看看裡面的小玩具和聖誕祝福！';
        giftObj.userData.airLift = 0.008;
        giftObj.userData.giftData = {
          opened: false,
          lidGroup,
          toyGroup,
          toyName: chosenToy.name,
          blessing: chosenBlessing
        };
        room.interactables.push(giftObj);
        scene.add(giftObj);
        const useFp = isPlayer2Mode;
        const anchor = useFp ? fpHandAnchor : chars.carryAnchor;
        if (!useFp) chars.setHoldingItem?.(true);
        anchor.add(giftObj);
        giftObj.position.set(0, useFp ? -0.04 : 0.03, useFp ? -0.02 : 0.05);
        heldItem = {
          obj: giftObj,
          origParent: scene,
          origScale: new THREE.Vector3(1, 1, 1),
          title: '聖誕老公公的禮物盒',
          fpHeld: useFp
        };
        if (btnDropItem) {
          btnDropItem.classList.add('visible');
          if (dropItemLabel) dropItemLabel.textContent = '放下：聖誕老公公的禮物盒';
        }
        SFX.pickup();
        showInfo('領到聖誕老公公的禮物了！', '找地方點擊放下後，再點禮物盒就能打開看裡面的隨機小玩具和祝福的話！');
        return;
      } else if (interactId === 'desk_tissue_box') {
        SFX.click();
        if (window._holdingTissue) {
          showInfo('手上已經拿著衛生紙', '請直接點擊地板上阿鵝的便便來擦拭清理！');
          return;
        }
        const tissueGrp = new THREE.Group();
        const tMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.92, side: THREE.DoubleSide });
        const t1 = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.095), tMat);
        t1.rotation.set(-Math.PI / 2 + 0.14, 0.1, 0.08);
        const t2 = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.085), tMat);
        t2.position.set(0.008, 0.009, -0.005);
        t2.rotation.set(-Math.PI / 2 - 0.12, -0.18, -0.06);
        tissueGrp.add(t1, t2);
        const boxPos = room.getTissueBoxWorldPos?.() || new THREE.Vector3(0.18, 0.86, -1.62);
        tissueGrp.position.copy(boxPos).add(new THREE.Vector3(0, 0.07, 0));
        scene.add(tissueGrp);
        const handAnchor = isPlayer2Mode ? fpHandAnchor : chars.carryAnchor;
        if (!isPlayer2Mode) chars.setHoldingItem?.(true);
        handAnchor.attach(tissueGrp);
        const startPos = tissueGrp.position.clone();
        const startQuat = tissueGrp.quaternion.clone();
        const startScale = tissueGrp.scale.clone();
        const endPos = isPlayer2Mode ? new THREE.Vector3(0.02, -0.04, -0.02) : new THREE.Vector3(0, 0.04, 0.06);
        const endQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, 0.2, 0.1));
        const endScale = new THREE.Vector3(1.15, 1.15, 1.15);
        activePickupAnim = {
          obj: tissueGrp,
          startPos,
          endPos,
          startQuat,
          endQuat,
          startScale,
          endScale,
          t: 0,
          dur: 0.36
        };
        window._holdingTissue = tissueGrp;
        showInfo('已抽出一張衛生紙拿在手上', '現在可以拿著衛生紙去點擊地板上阿鵝的便便擦拭乾淨！');
        return;
      } else if (interactId && interactId.startsWith('duck_poop_')) {
        SFX.click();
        if (!window._holdingTissue) {
          showInfo('請先拿衛生紙才能擦大便！', '先去點擊桌上的抽取式衛生紙盒抽一張衛生紙拿在手上，再回來點擊便便擦拭！');
          return;
        }
        chars.cleanDuckPoopById?.(interactId);
        if (window._holdingTissue.parent) window._holdingTissue.parent.remove(window._holdingTissue);
        if (activePickupAnim?.obj === window._holdingTissue) activePickupAnim = null;
        window._holdingTissue = null;
        if (!isPlayer2Mode && !heldItem) chars.setHoldingItem?.(false);
        showInfo('已用衛生紙清理阿鵝的便便', '地板擦拭乾淨了！若還有其他便便，可以再去抽一張衛生紙。');
        return;
      } else if (interactId === 'piano_study_pc') {
        SFX.tablet();
        releasePointerLockForModal();
        openEmbeddedApp('鋼琴房瀏覽器 (Web Browser)', 'https://www.google.com/webhp?igu=1');
        return;
      } else if (interactId === 'upright_piano') {
        SFX.click();
        releasePointerLockForModal();
        document.getElementById('piano-overlay')?.classList.add('open');
        showInfo('88 鍵直立式鋼琴', '點擊黑白琴鍵彈奏，按 ESC 或關閉鈕返回房間！');
        return;
      } else if (interactId === 'goose_cage_floor') {
        SFX.quack();
        if (room.isCageGateOpen && !room.isCageGateOpen()) {
          showInfo('籠子柵門關著喔', '請先點擊籠子前方柵門往上打開，阿鵝才能走進來吃飼料喝水！');
        } else {
          chars.sendGooseToCage?.();
          showInfo('呼叫阿鵝過來了！', '阿鵝正走過來籠子裡吃右邊的飼料、喝左邊的水！');
        }
        return;
      } else if (interactId === 'desk_setup') {
        releasePointerLockForModal();
        SFX.tablet();
        camTween = {
          pos: new THREE.Vector3(0.48, 1.15, -0.78),
          target: new THREE.Vector3(0.48, 1.05, -2.0)
        };
        setTimeout(
          () =>
            openEmbeddedApp(
              isLocalDevServer ? '專案伺服器開啟入口 (Project Hub)' : '專案啟動中心（僅供展示）',
              isLocalDevServer ? 'http://localhost:7788' : './launcher-demo.html'
            ),
          550
        );
      } else if (interactId === 'clothes_rack') {
        SFX.wardrobe();
        openWardrobeApp();
      } else {
        SFX.click();
      }

      showInfo(title, desc);
      return;
    }
  }

  // Click any floor across the apartment -> if 阿鵝 is inside the cage & user taps outside floor, call 阿鵝 out too!
  const floorHits = raycaster.intersectObjects(room.walkableFloors, true);
  if (floorHits.length > 0) {
    const pt = floorHits[0].point;
    if (chars.isGooseInCage?.() && Math.hypot(pt.x - 5.35, pt.z - 9.52) > 0.72) {
      if (room.isCageGateOpen && !room.isCageGateOpen()) {
        SFX.quack();
        showInfo('籠子吊橋門關著喔', '請先點擊籠子前方吊橋門放下，阿鵝才能走出來！');
      } else {
        SFX.quack();
        chars.sendGooseOutOfCage?.(pt.x, pt.z);
        showInfo('阿鵝走出籠子了！', '阿鵝正沿著吊橋走出來到客廳地板散步！');
      }
    }
    SFX.step();
    const inElevCabinClick = pt.x >= 5.5 && pt.x <= 6.9 && pt.z >= 11.3 && pt.z <= 12.7;
    if (inElevCabinClick && !elevRiding) {
      const curFl = room.getCurrentFloor ? room.getCurrentFloor() : '10F';
      if (curFl === '1F') room.openElev1?.();
      else room.openElev5?.();
      const cabinTarget = new THREE.Vector3(6.2, pt.y, 12.0);
      const pathRes = room.findWalkPath(chars.playerGroup.position, cabinTarget);
      chars.walkToAndDo(pathRes, () => {
        if (elevRiding) return;
        const nowFl = room.getCurrentFloor ? room.getCurrentFloor() : '10F';
        const destFl = nowFl === '1F' ? '10F' : '1F';
        elevRiderIsClay = true;
        showInfo(`紙黏土人搭電梯前往 ${destFl}`, '紙黏土人已走進電梯並自動按下樓層按鈕！');
        room.triggerRideTo?.(destFl);
      });
      if (pathRes.blockedBy) {
        showInfo(`路徑被「${pathRes.blockedBy}」擋住`, '角色會先走到門前，請點擊該扇門打開後再繼續前進！');
      }
      return;
    }
    const pathRes = room.findWalkPath(chars.playerGroup.position, pt);
    chars.setPlayerPath(pathRes);
    if (pathRes.blockedBy) {
      showInfo(`路徑被「${pathRes.blockedBy}」擋住`, '角色會先走到門前，請點擊該扇門打開後再繼續前進！');
    }
  }
});

// ── Camera Presets ─────────────────────────────────────────────────────
const camPresets = {
  overview: { pos: new THREE.Vector3(0.4, 4.7, 5.4), target: new THREE.Vector3(0, 0.7, -0.1) },
  desk: { pos: new THREE.Vector3(0.35, 1.8, 0.35), target: new THREE.Vector3(0.38, 0.95, -1.85) },
  bed: { pos: new THREE.Vector3(1.05, 1.75, 0.75), target: new THREE.Vector3(-1.2, 0.55, -0.4) },
  goose: { pos: new THREE.Vector3(0, 1.35, 1.45), target: new THREE.Vector3(0, 0.28, 0.2) },
  city: { pos: new THREE.Vector3(260, 240, -250), target: new THREE.Vector3(-120, -10, -20) }
};

document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    SFX.click();
    if (isPlayer2Mode) togglePlayer2Mode(false);
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const key = btn.dataset.cam;
    if (key === 'city') {
      if (!neighborhood.isVisible()) {
        neighborhood.setVisible(true);
        const lw = document.getElementById('layer-world');
        if (lw) lw.checked = true;
      }
      camTween = { pos: camPresets.city.pos.clone(), target: camPresets.city.target.clone() };
      showInfo('城市鳥瞰斜下視角', '從中壢街區高空斜下俯瞰社區、光明公園、老街溪與遠東 SOGO！');
    } else if (key === 'goose') {
      const gp = chars.gooseRoot.position.clone();
      camTween = {
        pos: gp.clone().add(new THREE.Vector3(-0.35, 1.35, 1.45)),
        target: gp.clone().add(new THREE.Vector3(0, 0.28, 0))
      };
    } else if (camPresets[key]) {
      camTween = { pos: camPresets[key].pos.clone(), target: camPresets[key].target.clone() };
    }
  });
});

// ── Bottom Dock & 3-Stage Lighting Modes ───────────────────────────────
// 0: Christmas Night, 1: Daylight, 2: Dim Lights Off (~45% dark ambient)
const LIGHT_STORAGE_KEY = 'vr_light_states_v1';
let lightMode = 0;
let isSnowIndoor = true;
let isFanOn = true;
let isTreeOn = true;
let showOtherRooms = true;

function saveLightStates() {
  try {
    localStorage.setItem(
      LIGHT_STORAGE_KEY,
      JSON.stringify({
        lightMode,
        isFanOn,
        isTreeOn,
        chandelierOn: room.getChandelierLight?.() ?? false,
        deskLampLevel: room.getDeskLampLevel?.() ?? 2,
        exposure: renderer.toneMappingExposure
      })
    );
  } catch {}
}

const btnLightMode = document.getElementById('btn-light-mode');
const lightModeLabel = document.getElementById('light-mode-label');
function applyLightMode(mode, silent = false) {
  lightMode = ((Number(mode) || 0) % 3 + 3) % 3;
  neighborhood?.setLightMode?.(lightMode);
  if (lightMode === 0) {
    lightModeLabel.textContent = '聖誕夜';
    btnLightMode.classList.add('active');
    scene.background.setHex(0x74b0e6);
    scene.fog.color.setHex(0xbddaf5);
    scene.fog.density = 0.000045;
    hemiLight.intensity = 0.65;
    mainDirLight.intensity = 1.45;
    sunLight.intensity = 1.75;
    windowLight.intensity = 1.05;
    ceilingLight.intensity = isFanOn ? 1.65 : 0;
    scene.environmentIntensity = 0.38;
    bloomPass.strength = 0.24;
    if (!silent) showInfo('聖誕夜模式', '暖色室內燈光對比窗外冷藍雪夜！');
  } else if (lightMode === 1) {
    lightModeLabel.textContent = '日間光';
    btnLightMode.classList.add('active');
    scene.background.setHex(0xcfe0f5);
    scene.fog.color.setHex(0xcfe0f5);
    hemiLight.intensity = 1.25;
    mainDirLight.intensity = 2.05;
    sunLight.intensity = 2.65;
    windowLight.intensity = 0.15;
    ceilingLight.intensity = isFanOn ? 1.4 : 0;
    scene.environmentIntensity = 0.55;
    bloomPass.strength = 0.08;
    if (!silent) showInfo('日間自然光模式', '陽光透進圓點羅馬簾，房間明亮清爽！');
  } else {
    lightModeLabel.textContent = '微暗關燈';
    btnLightMode.classList.remove('active');
    scene.background.setHex(0x05070b);
    scene.fog.color.setHex(0x05070b);
    hemiLight.intensity = 0.28;
    mainDirLight.intensity = 0.35;
    windowLight.intensity = 0.55;
    ceilingLight.intensity = 0.12;
    scene.environmentIntensity = 0.18;
    bloomPass.strength = 0.34;
    if (!silent) showInfo('微暗關燈模式', '保留約一半微弱夜光，讓聖誕燈與螢幕更浪漫！');
  }
  if (!silent) saveLightStates();
}

btnLightMode.addEventListener('click', () => {
  SFX.switchToggle();
  applyLightMode((lightMode + 1) % 3, false);
});

document.getElementById('btn-snow').addEventListener('click', (e) => {
  SFX.switchToggle();
  isSnowIndoor = !isSnowIndoor;
  isRainIndoor = false;
  e.currentTarget.classList.toggle('active', isSnowIndoor);
  document.getElementById('btn-rain')?.classList.remove('active');
  xmas.setIndoorSnow(isSnowIndoor);
});
let isRainIndoor = false;
document.getElementById('btn-rain')?.addEventListener('click', (e) => {
  SFX.rain();
  isRainIndoor = !isRainIndoor;
  isSnowIndoor = false;
  e.currentTarget.classList.toggle('active', isRainIndoor);
  document.getElementById('btn-snow')?.classList.remove('active');
  xmas.setIndoorRain(isRainIndoor);
});

document.getElementById('btn-fan').addEventListener('click', (e) => {
  SFX.switchToggle();
  isFanOn = !isFanOn;
  e.currentTarget.classList.toggle('active', isFanOn);
  ceilingLight.intensity = isFanOn && lightMode !== 2 ? 1.65 : 0.0;
  room.fanBulbMat.emissiveIntensity = isFanOn ? 1.5 : 0.05;
  saveLightStates();
});

document.getElementById('btn-tree').addEventListener('click', (e) => {
  SFX.switchToggle();
  isTreeOn = !isTreeOn;
  e.currentTarget.classList.toggle('active', isTreeOn);
  xmas.setTreeLights(isTreeOn);
  saveLightStates();
});

// Restore persisted light states on startup & sync room lamp/chandelier toggles
room.setLightChangeHandler?.(saveLightStates);
try {
  const savedLights = JSON.parse(localStorage.getItem(LIGHT_STORAGE_KEY) || 'null');
  if (savedLights && typeof savedLights === 'object') {
    if (typeof savedLights.isFanOn === 'boolean') {
      isFanOn = savedLights.isFanOn;
      document.getElementById('btn-fan')?.classList.toggle('active', isFanOn);
      room.fanBulbMat.emissiveIntensity = isFanOn ? 1.5 : 0.05;
    }
    if (typeof savedLights.isTreeOn === 'boolean') {
      isTreeOn = savedLights.isTreeOn;
      document.getElementById('btn-tree')?.classList.toggle('active', isTreeOn);
      xmas.setTreeLights(isTreeOn);
    }
    if (typeof savedLights.lightMode === 'number') {
      applyLightMode(savedLights.lightMode, true);
    }
    if (typeof savedLights.chandelierOn === 'boolean') {
      room.setChandelierLight?.(savedLights.chandelierOn, true);
    }
    if (typeof savedLights.deskLampLevel === 'number') {
      room.setDeskLampLevel?.(savedLights.deskLampLevel, true);
    }
    if (typeof savedLights.exposure === 'number' && !Number.isNaN(savedLights.exposure)) {
      renderer.toneMappingExposure = savedLights.exposure;
      const expEl = document.getElementById('light-slider');
      if (expEl) expEl.value = String(savedLights.exposure);
    }
  }
} catch {}

// Persist & restore moved objects and door open/close states
const ROOM_PERSIST_KEY = 'vr_room_objects_doors_v1';
function readRoomPersist() {
  try {
    const raw = JSON.parse(localStorage.getItem(ROOM_PERSIST_KEY) || 'null');
    return raw && typeof raw === 'object' ? raw : { items: {}, doors: {} };
  } catch {
    return { items: {}, doors: {} };
  }
}
function saveMovedObjectState(interactId, worldPos, yaw) {
  if (!interactId || !worldPos) return;
  try {
    const data = readRoomPersist();
    if (!data.items || typeof data.items !== 'object') data.items = {};
    data.items[interactId] = { x: worldPos.x, y: worldPos.y, z: worldPos.z, yaw: Number(yaw) || 0 };
    localStorage.setItem(ROOM_PERSIST_KEY, JSON.stringify(data));
  } catch {}
}
function saveDoorStates() {
  try {
    const data = readRoomPersist();
    data.doors = room.getDoorStates?.() || {};
    localStorage.setItem(ROOM_PERSIST_KEY, JSON.stringify(data));
  } catch {}
}
function restoreMovedObjects() {
  const data = readRoomPersist();
  if (!data.items) return;
  Object.entries(data.items).forEach(([id, pos]) => {
    const obj = room.findObjectByInteractId?.(id);
    if (obj && pos && typeof pos.x === 'number') {
      let py = pos.y;
      // Guard against legacy sunken Y values saved on top of the entryway wooden cabinet (top y=0.99)
      if ((id === 'entry_red_phone' || id === 'entry_poop_plush') && pos.x >= 8.3 && pos.x <= 9.6 && pos.z >= 6.2 && pos.z <= 6.9 && py < 0.995) {
        py = 0.996;
      }
      positionObjAtWorld(obj, new THREE.Vector3(pos.x, py, pos.z), pos.yaw || 0);
    }
  });
}
try {
  const initPersist = readRoomPersist();
  if (initPersist.doors) room.applyDoorStates?.(initPersist.doors);
  setTimeout(restoreMovedObjects, 450);
  setTimeout(restoreMovedObjects, 1800);
} catch {}

document.getElementById('btn-reset-room-state')?.addEventListener('click', (e) => {
  e.stopPropagation();
  SFX.click();
  try {
    localStorage.removeItem(LIGHT_STORAGE_KEY);
    localStorage.removeItem(ROOM_PERSIST_KEY);
  } catch {}
  room.resetAllDoors?.();
  showInfo('已重置所有狀態', '所有物品位置、門與燈光已恢復預設，正在重新載入房間...');
  setTimeout(() => window.location.reload(), 320);
});

let showOtherXmas = true;
document.getElementById('btn-other-rooms').addEventListener('click', (e) => {
  SFX.click();
  showOtherRooms = !showOtherRooms;
  e.currentTarget.classList.toggle('active', showOtherRooms);
  room.setOtherRoomsVisible(showOtherRooms);
  showInfo(
    showOtherRooms ? '已顯示其他房間外牆' : '已隱藏其他房間外牆',
    '可依全戶平面圖檢視各房間相對位置。'
  );
});

document.getElementById('btn-other-xmas')?.addEventListener('click', (e) => {
  SFX.switchToggle();
  showOtherXmas = !showOtherXmas;
  e.currentTarget.classList.toggle('active', showOtherXmas);
  room.setOtherXmasVisible(showOtherXmas);
  showInfo(
    showOtherXmas ? '已開啟其他房間聖誕裝飾' : '已關閉其他房間聖誕裝飾',
    '包含客廳雪人、餐桌薑餅屋、前陽台拐杖糖與玄關花環！'
  );
});

document.getElementById('btn-bgm-menu')?.addEventListener('click', (e) => {
  const playing = toggleBgm();
  e.currentTarget.classList.toggle('active', playing);
  const lbl = e.currentTarget.querySelector('span');
  if (lbl) lbl.textContent = playing ? '聖誕配樂：播放中' : '聖誕配樂：關閉中';
  showInfo(playing ? '聖誕配樂播放中' : '已暫停配樂', playing ? '溫馨八音盒聖誕旋律陪伴你與阿鵝。' : '背景配樂已關閉。');
});

// ── Display Layers Card (顯示圖層卡片) ──────────────────────────────────
const btnLayerToggle = document.getElementById('btn-layer-card-toggle');
const layerCard = document.getElementById('layer-card');
btnLayerToggle?.addEventListener('click', () => {
  if (!layerCard) return;
  const open = layerCard.style.display === 'flex';
  layerCard.style.display = open ? 'none' : 'flex';
  btnLayerToggle.classList.toggle('active', !open);
});
document.getElementById('layer-world')?.addEventListener('change', (e) => {
  neighborhood.setVisible(e.target.checked);
});
document.getElementById('layer-labels')?.addEventListener('change', (e) => {
  neighborhood.setLabelsVisible(e.target.checked);
});
document.getElementById('layer-npc')?.addEventListener('change', (e) => {
  neighborhood.setNpcVisible(e.target.checked);
});
document.getElementById('layer-fx')?.addEventListener('change', (e) => {
  const on = e.target.checked;
  neighborhood.setDynamicEffects(on);
  xmas.setDynamicEffects?.(on);
});

document.getElementById('btn-aerial-zhongli')?.addEventListener('click', () => {
  if (isPlayer2Mode) exitPlayer2Mode?.();
  if (!neighborhood.isVisible()) {
    neighborhood.setVisible(true);
    const lw = document.getElementById('layer-world');
    if (lw) lw.checked = true;
  }
  if (roomTitleMenu) roomTitleMenu.classList.remove('open');
  camTween = {
    pos: new THREE.Vector3(165, 128, -175),
    target: new THREE.Vector3(-90, -24, -45)
  };
  showInfo('鳥瞰中壢街區', '從民權經典與光明公園往東俯瞰老街溪、A22 站一路到遠東 SOGO 中壢店！點右上角「全景」可隨時飛回房間。');
});

// ── FPV & Character Backpack System (Up to 8 slots) ────────────────────
const backpackOverlay = document.getElementById('backpack-overlay');
const backpackSlotsEl = document.getElementById('backpack-slots');
const backpackStoreHeldBtn = document.getElementById('backpack-store-held');
const backpackItems = []; // [{ obj, origParent, origScale, title }]

function renderBackpack() {
  if (!backpackSlotsEl) return;
  if (backpackStoreHeldBtn) {
    backpackStoreHeldBtn.style.display = heldItem ? 'flex' : 'none';
    if (heldItem) backpackStoreHeldBtn.textContent = `把「${heldItem.title}」收進背包`;
  }
  if (backpackItems.length === 0) {
    backpackSlotsEl.innerHTML = '<div style="grid-column:1/-1;padding:18px;text-align:center;color:#94a3b8;font-size:13px;border:1px dashed rgba(255,255,255,0.16);border-radius:10px;">背包目前是空的<br>先按「拿取 (G)」拿物品，或點擊天空聖誕老公公雪橇領禮物！</div>';
    return;
  }
  backpackSlotsEl.innerHTML = backpackItems
    .map(
      (it, idx) =>
        `<div style="display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);">
          <div style="font-size:12px;font-weight:600;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${it.title}</div>
          <button type="button" class="btn active bp-take-btn" data-idx="${idx}" style="height:28px;font-size:12px;justify-content:center;">拿到手上</button>
        </div>`
    )
    .join('');
  backpackSlotsEl.querySelectorAll('.bp-take-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      const entry = backpackItems[idx];
      if (!entry) return;
      if (heldItem) {
        SFX.bonk();
        showInfo('手上已經拿著物品了', '請先放下手上物品，或把手上物品收進背包再取出！');
        return;
      }
      backpackItems.splice(idx, 1);
      const useFp = isPlayer2Mode;
      const anchor = useFp ? fpHandAnchor : chars.carryAnchor;
      entry.obj.visible = true;
      if (!useFp) chars.setHoldingItem?.(true);
      anchor.add(entry.obj);
      entry.obj.position.set(0, useFp ? -0.04 : 0.03, useFp ? -0.02 : 0.05);
      heldItem = {
        obj: entry.obj,
        origParent: entry.origParent,
        origScale: entry.origScale,
        title: entry.title,
        fpHeld: useFp
      };
      if (btnDropItem) {
        btnDropItem.classList.add('visible');
        if (dropItemLabel) dropItemLabel.textContent = `放下：${entry.title}`;
      }
      SFX.pickup();
      closeBackpack();
      showInfo(`已從背包取出：${entry.title}`, '點擊房間或中庭任何地方即可擺放！');
    });
  });
}

function openBackpack() {
  if (!backpackOverlay) return;
  releasePointerLockForModal();
  renderBackpack();
  backpackOverlay.classList.add('open');
  document.getElementById('btn-backpack')?.classList.add('active');
  SFX.click();
}

function closeBackpack() {
  if (!backpackOverlay) return;
  backpackOverlay.classList.remove('open');
  document.getElementById('btn-backpack')?.classList.remove('active');
  restoreFpvPointerLock();
}

document.getElementById('btn-backpack')?.addEventListener('click', () => {
  if (backpackOverlay?.classList.contains('open')) closeBackpack();
  else openBackpack();
});
document.getElementById('backpack-close')?.addEventListener('click', closeBackpack);
backpackStoreHeldBtn?.addEventListener('click', () => {
  if (!heldItem) return;
  if (backpackItems.length >= 8) {
    SFX.bonk();
    showInfo('背包已滿（最多 8 格）', '請先拿出一項物品擺放後再收納！');
    return;
  }
  if (pendingPlacement) cancelPlacementPreview();
  const { obj, origParent, origScale, title } = heldItem;
  if (activePickupAnim?.obj === obj) activePickupAnim = null;
  obj.visible = false;
  scene.attach(obj);
  backpackItems.push({ obj, origParent, origScale, title });
  heldItem = null;
  chars.setHoldingItem?.(false);
  btnDropItem?.classList.remove('visible');
  SFX.click();
  renderBackpack();
  showInfo(`已收進背包：${title}`, '隨時按「背包 (B)」即可拿出來擺放！');
});

document.getElementById('btn-sleep').addEventListener('click', (e) => {
  if (isPlayer2Mode) {
    toggleP2Sleep();
    return;
  }
  const sleeping = chars.startSleep();
  room.setSealAside(sleeping);
  e.currentTarget.classList.toggle('active', sleeping);
  SFX.sleep();
  showInfo(sleeping ? '移開海豹抱枕並上床睡覺 Zzz' : '起床伸懶腰', sleeping ? '正在走到床邊仰躺休息！' : '回到房間自由活動！');
});

document.getElementById('light-slider').addEventListener('input', (e) => {
  renderer.toneMappingExposure = parseFloat(e.target.value);
  saveLightStates();
});

document.getElementById('btn-sit').addEventListener('click', (e) => {
  if (isPlayer2Mode) {
    toggleP2SitAt(new THREE.Vector3(0.48, 0, -1.24), 0.48, Math.PI, '書桌餐椅');
    return;
  }
  const sitting = chars.startSit();
  e.currentTarget.classList.toggle('active', sitting);
  SFX.click();
  showInfo(sitting ? '坐上書桌餐椅' : '離開椅子', sitting ? '走過去坐到萊姆抱枕椅子上！' : '起身活動中～');
});

document.getElementById('btn-more').addEventListener('click', (e) => {
  SFX.click();
  const open = document.getElementById('control-popover').classList.toggle('open');
  e.currentTarget.classList.toggle('active', open);
  document.body.classList.toggle('control-open', open);
});

document.getElementById('btn-outfit').addEventListener('click', () => {
  SFX.wardrobe();
  const outfit = chars.cycleOutfit();
  showInfo('衣櫥換裝成功', `目前穿搭：${outfit.name}`);
});

const glbInput = document.getElementById('glb-input');
document.getElementById('btn-glb').addEventListener('click', () => glbInput.click());
glbInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  chars.loadCustomGooseGLB(file);
  SFX.chef();
  showInfo('已匯入阿鵝 3D 模型', `載入檔案：${file.name}`);
  glbInput.value = '';
});

const cabGlbInput = document.getElementById('cab-glb-input');
document.getElementById('btn-cab-glb').addEventListener('click', () => cabGlbInput.click());
cabGlbInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  room.loadCabinetGLB(file, (loadedModel, cleanTitle) => {
    if (pendingPlacement) cancelPlacementPreview();
    if (heldItem) {
      startPlacementPreview(null);
      confirmPlacementPreview();
    }
    loadedModel.visible = false;
    room.roomGroup.add(loadedModel);
    heldItem = {
      obj: loadedModel,
      origParent: room.roomGroup,
      origScale: loadedModel.scale.clone(),
      title: cleanTitle,
      isNewGlb: true
    };
    const defaultPos = chars.playerGroup.position.clone().add(new THREE.Vector3(0, 0, 0.5));
    startPlacementPreview(defaultPos);
    SFX.chef();
    showInfo(`GLB 擺放預覽：${cleanTitle}`, '點選房間內任意地板、書桌或層架即可調整位置，← / → 旋轉，滿意後按 Enter 確認擺放！');
  });
  cabGlbInput.value = '';
});

// ── Live Weather Badge on Top-Left "我的房間" Card (Zhongli / Taoyuan) ──
(async function updateWeatherBadge() {
  const badgeEl = document.getElementById('weather-badge');
  const iconEl = document.getElementById('weather-icon');
  const tempEl = document.getElementById('weather-temp');
  if (!badgeEl || !iconEl || !tempEl) return;
  const mapWmo = (code) => {
    if (code === 0) return { label: '晴朗', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#fde047" stroke-width="2" width="15" height="15"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>' };
    if (code <= 3) return { label: '多雲', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#cbd5e1" stroke-width="2" width="15" height="15"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>' };
    if (code <= 48) return { label: '起霧', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2" width="15" height="15"><path d="M4 14h16M4 18h12M6 10a5 5 0 0 1 9.58-1.5A3.5 3.5 0 1 1 18 14"/></svg>' };
    if (code <= 67 || (code >= 80 && code <= 82)) return { label: '下雨', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2" width="15" height="15"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M8 19v2m4-2v2m4-2v2"/></svg>' };
    return { label: '陣雨／雷雨', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2" width="15" height="15"><path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"/><path d="m13 12-3 5h4l-3 5"/></svg>' };
  };
  try {
    const resp = await fetch('https://api.open-meteo.com/v1/forecast?latitude=24.9537&longitude=121.2256&current=temperature_2m,weather_code&timezone=Asia%2FTaipei');
    if (!resp.ok) throw new Error('weather fetch failed');
    const data = await resp.json();
    const cur = data?.current;
    if (cur) {
      const info = mapWmo(Number(cur.weather_code ?? 2));
      const t = Math.round(Number(cur.temperature_2m));
      iconEl.innerHTML = info.svg;
      tempEl.textContent = `${t}°C`;
      badgeEl.title = `中壢目前天氣：${info.label} ${t}°C`;
      return;
    }
  } catch {
    const info = mapWmo(2);
    iconEl.innerHTML = info.svg;
    tempEl.textContent = '20°C';
    badgeEl.title = '中壢天氣：多雲 20°C（離線預設）';
  }
})();

const stickerInput = document.getElementById('sticker-input');
document.getElementById('btn-sticker').addEventListener('click', () => stickerInput.click());
stickerInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  stickers.openCropper(file);
  stickerInput.value = '';
});

const frameInput = document.getElementById('frame-input');
document.getElementById('btn-frame-photo').addEventListener('click', () => frameInput.click());
frameInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  room.replaceFramePhoto(file);
  SFX.click();
  showInfo('相框照片已替換！', `已套用：${file.name}`);
  frameInput.value = '';
});

const livingArtInput = document.getElementById('living-art-input');
livingArtInput?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const idx = Number(window._pendingLivingArtIdx) || 0;
  room.replaceLivingArtPhoto?.(idx, file);
  SFX.click();
  showInfo(`客廳掛畫 #${idx + 1} 照片已替換！`, `已套用：${file.name}`);
  livingArtInput.value = '';
  restoreFpvPointerLock();
});

// ── Resize & Render Loop ───────────────────────────────────────────────
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ── Touch & Mobile Viewport Adaptation ────────────────────────────────
renderer.domElement.style.touchAction = 'none';
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

// Separate Two-Finger Pan vs Pinch-to-Zoom so panning never accidentally zooms!
let twoFingerMode = null; // null | 'pan' | 'zoom'
let tfInitDist = 0;
let tfInitMidX = 0;
let tfInitMidY = 0;
renderer.domElement.addEventListener('touchstart', (e) => {
  if (isPlayer2Mode) return;
  if (e.touches.length === 2) {
    const t0 = e.touches[0], t1 = e.touches[1];
    tfInitDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
    tfInitMidX = (t0.clientX + t1.clientX) * 0.5;
    tfInitMidY = (t0.clientY + t1.clientY) * 0.5;
    twoFingerMode = null;
    // Start biased toward pan until a clear pinch spread/contract is detected
    controls.enableZoom = false;
    controls.enablePan = true;
  }
}, { capture: true, passive: true });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (isPlayer2Mode || e.touches.length !== 2) return;
  const t0 = e.touches[0], t1 = e.touches[1];
  const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
  const midX = (t0.clientX + t1.clientX) * 0.5;
  const midY = (t0.clientY + t1.clientY) * 0.5;
  const dDist = Math.abs(dist - tfInitDist);
  const dMid = Math.hypot(midX - tfInitMidX, midY - tfInitMidY);
  if (!twoFingerMode && (dDist > 12 || dMid > 10)) {
    if (dDist > 22 && dDist > dMid * 1.25) {
      twoFingerMode = 'zoom';
      controls.enableZoom = true;
      controls.enablePan = false;
    } else if (dMid > 10) {
      twoFingerMode = 'pan';
      controls.enablePan = true;
      controls.enableZoom = false;
    }
  }
}, { capture: true, passive: true });
const resetTwoFinger = (e) => {
  if (!e.touches || e.touches.length < 2) {
    twoFingerMode = null;
    controls.enableZoom = true;
    controls.enablePan = true;
  }
};
renderer.domElement.addEventListener('touchend', resetTwoFinger, { capture: true, passive: true });
renderer.domElement.addEventListener('touchcancel', resetTwoFinger, { capture: true, passive: true });

// Room Title Card ("我的房間箱庭") expandable menu -> integrates Super Dashboard Quick Drawer!
const roomReturnHome = document.getElementById('room-return-home');
roomReturnHome?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  try { window.parent?.postMessage({ type: 'exit-room-to-dashboard' }, '*'); } catch {}
});
const roomTitlePill = document.getElementById('room-title-pill');
const roomTitleMenu = document.getElementById('room-title-menu');
const btnOpenSuperQuick = document.getElementById('btn-open-super-quick');
if (isHostedInSuperDashboard && btnOpenSuperQuick) {
  btnOpenSuperQuick.style.display = 'inline-flex';
}
roomTitlePill?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!isHostedInSuperDashboard) return;
  roomTitleMenu?.classList.toggle('open');
});
btnOpenSuperQuick?.addEventListener('click', (e) => {
  e.stopPropagation();
  roomTitleMenu?.classList.remove('open');
  try {
    window.parent?.postMessage({ type: 'open-quick-drawer' }, '*');
  } catch {}
});
window.addEventListener('click', (e) => {
  if (roomTitleMenu?.classList.contains('open') && !roomTitlePill?.contains(e.target) && !roomTitleMenu.contains(e.target)) {
    roomTitleMenu.classList.remove('open');
  }
});

// Collapsible Bottom Floating Dock Control Bar
const dockWrapEl = document.getElementById('dock-wrap');
const btnDockCollapse = document.getElementById('btn-dock-collapse');
btnDockCollapse?.addEventListener('click', (e) => {
  e.stopPropagation();
  const collapsed = dockWrapEl?.classList.toggle('collapsed');
  btnDockCollapse.innerHTML = collapsed
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" width="16" height="16"><polyline points="18 15 12 9 6 15"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" width="16" height="16"><polyline points="6 9 12 15 18 9"/></svg>';
  if (collapsed) {
    document.getElementById('control-popover')?.classList.remove('open');
    document.getElementById('btn-more')?.classList.remove('active');
    document.body.classList.remove('control-open');
  }
});

// ── Independent First-Person Player 2 Mode (Shortcut V) ───────────────
// Player 2 is a completely separate visitor character; clay character keeps living its own life!
let isPlayer2Mode = false;
let preP2Cam = null;
let p2Yaw = 0;
let p2Pitch = 0;
let p2Dragging = false;
let p2LastX = 0;
let p2LastY = 0;
const p2Keys = new Set();
const btnPlayer2 = document.getElementById('btn-player2');

// Independent P2 position & activity state ('standing' | 'sleeping' | 'sitting' | 'toilet')
const p2Pos = new THREE.Vector3(0.55, 1.52, 0.45);
const P2_EYE_HEIGHT = 1.52;
let p2VelY = 0;
let p2OnGround = true;
let p2IsDead = false;
let p2Activity = 'standing';
let p2PreActivityPos = null;
let p2TargetCamPos = null;
let p2ActiveToilet = null;
let p2StandTransition = 0; // 0..1 smooth continuous stand-up camera blend (no snap/flash)
const p2StandStartPos = new THREE.Vector3();
let p2StandStartPitch = 0;
let p2StandTargetPitch = 0;

// Void Death & Respawn Overlay
const voidOverlay = document.createElement('div');
voidOverlay.style.cssText =
  'position:fixed;inset:0;background:radial-gradient(circle,rgba(127,29,29,0.78),rgba(10,5,15,0.94));' +
  'display:none;flex-direction:column;align-items:center;justify-content:center;z-index:2200;color:#fff;' +
  'font-family:system-ui,-apple-system,sans-serif;text-align:center;backdrop-filter:blur(6px);';
voidOverlay.innerHTML =
  '<div style="font-size:32px;font-weight:800;letter-spacing:2px;margin-bottom:10px;color:#fca5a5;">你掉進虛空了</div>' +
  '<div style="font-size:15px;opacity:0.86;margin-bottom:20px;">即將自動於房間復活...</div>' +
  '<button id="btn-void-respawn" style="padding:10px 24px;border-radius:999px;border:1px solid rgba(255,255,255,0.35);' +
  'background:rgba(255,255,255,0.16);color:#fff;font-size:15px;font-weight:600;cursor:pointer;">立即復活</button>';
document.body.appendChild(voidOverlay);

let voidRespawnTimer = null;
function respawnPlayer2() {
  if (voidRespawnTimer) {
    clearTimeout(voidRespawnTimer);
    voidRespawnTimer = null;
  }
  p2IsDead = false;
  voidOverlay.style.display = 'none';
  if (room.getCurrentFloor?.() !== '10F') {
    room.setBuildingFloor?.('10F');
  }
  room.setShaftCabY?.(0);
  p2Pos.set(0.55, P2_EYE_HEIGHT, 0.45);
  p2VelY = 0;
  p2OnGround = true;
  p2Pitch = -0.05;
  p2StandTransition = 0;
  camera.position.copy(p2Pos);
  showInfo('已復活回到房間', '下次跳躍時小心別飛出陽台外喔！');
}
voidOverlay.querySelector('#btn-void-respawn')?.addEventListener('click', respawnPlayer2);

function triggerVoidDeath(title = '你掉進虛空了', subtitle = '即將自動於房間復活...') {
  if (p2IsDead) return;
  p2IsDead = true;
  p2Keys.clear();
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
  const titleEl = voidOverlay.querySelector('div:nth-child(1)');
  const subEl = voidOverlay.querySelector('div:nth-child(2)');
  if (titleEl) titleEl.textContent = title;
  if (subEl) subEl.textContent = subtitle;
  voidOverlay.style.display = 'flex';
  voidRespawnTimer = setTimeout(respawnPlayer2, 2000);
}

// Elevator Ride Transition + Continuous Vertical Shaft Glide (10F y=0 <-> 1F y=-11.5)
let elevRiding = false;
let elevRiderIsClay = false;
let elevGlide = null; // { startY, endY, elapsed, duration, moveFpv, moveClay, moveGoose }

function updateElevGlide(dt) {
  if (!elevGlide) return;
  elevGlide.elapsed += dt;
  const u = Math.min(1, elevGlide.elapsed / elevGlide.duration);
  const smooth = u * u * (3 - 2 * u);
  const curY = THREE.MathUtils.lerp(elevGlide.startY, elevGlide.endY, smooth);
  room.setShaftCabY?.(curY);
  if (elevGlide.moveFpv && isPlayer2Mode) {
    p2Pos.y = curY + P2_EYE_HEIGHT;
    camera.position.y = p2Pos.y;
    fpAvatar.position.y = curY;
  }
  if (elevGlide.moveClay) {
    chars.setFloorBaseY?.(curY);
  }
  if (elevGlide.moveGoose) {
    chars.setGooseFloorBaseY?.(curY);
  }
  if (u >= 1) elevGlide = null;
}

room.setElevatorRideHandler?.((targetFloor) => {
  if (elevRiding) return;
  elevRiding = true;
  room.setElevButtonActive?.(targetFloor, true);
  const isGoingDown = targetFloor === '1F';
  const startY = isGoingDown ? 0 : -27.8;
  const endY = isGoingDown ? -27.8 : 0;
  const seq = isGoingDown
    ? ['10F', '9F', '8F', '7F', '6F', '5F', '4F', '3F', '2F', '1F']
    : ['1F', '2F', '3F', '4F', '5F', '6F', '7F', '8F', '9F', '10F'];
  const totalDurSec = (seq.length - 1) * 1.15;
  const clayPos = chars.playerGroup.position;
  const clayInCabin = elevRiderIsClay || (clayPos.x >= 5.35 && clayPos.x <= 7.05 && clayPos.z >= 11.15 && clayPos.z <= 12.85);
  const fpvInCabin = isPlayer2Mode && (p2Pos.x >= 5.35 && p2Pos.x <= 7.05 && p2Pos.z >= 11.15 && p2Pos.z <= 12.85);
  const gPos = chars.gooseRoot?.position;
  const gooseNearOrFollowing = gPos && (
    (gPos.x >= 5.2 && gPos.x <= 7.2 && gPos.z >= 11.0 && gPos.z <= 13.0) ||
    (chars.isGooseFollowing?.() && Math.abs(gPos.y - startY) < 2.5)
  );
  if (gooseNearOrFollowing) {
    chars.bringGooseTo?.(6.08, startY, 11.72);
  }
  elevGlide = {
    startY,
    endY,
    elapsed: 0,
    duration: totalDurSec,
    moveFpv: fpvInCabin,
    moveClay: clayInCabin,
    moveGoose: Boolean(gooseNearOrFollowing)
  };
  let idx = 0;
  const tick = () => {
    const fl = seq[idx];
    room.setElevDisplayFloor?.(fl, isGoingDown ? 'down' : 'up');
    SFX.click();
    showInfo(
      `電梯運行中 · ${isGoingDown ? '▼' : '▲'} ${fl}`,
      isGoingDown ? '正在前往 1F 大廳與社區中庭...' : '正在返回 10F 住家樓層...'
    );
    idx++;
    if (idx < seq.length) {
      setTimeout(tick, 1150);
    } else {
      elevGlide = null;
      room.setBuildingFloor?.(targetFloor);
      room.setShaftCabY?.(endY);
      room.setElevDisplayFloor?.(targetFloor, '');
      if (targetFloor === '1F') lastPlayerZone = 'from_upstairs';
      else lastPlayerZone = 'room_10f';
      room.setElevButtonActive?.(targetFloor, false);
      if (clayInCabin) {
        chars.setFloorBaseY?.(endY);
      }
      if (gooseNearOrFollowing) {
        chars.setGooseFloorBaseY?.(endY);
      }
      if (isPlayer2Mode) {
        p2VelY = 0;
        p2OnGround = true;
        if (fpvInCabin) {
          p2Pos.y = endY + P2_EYE_HEIGHT;
          camera.position.copy(p2Pos);
          fpAvatar.position.set(p2Pos.x, endY, p2Pos.z);
        }
      }
      setTimeout(() => {
        room.setShaftCabY?.(null);
        room.openElevDoorsForCurrentFloor?.();
        if (clayInCabin) {
          const exitPt = isGoingDown
            ? new THREE.Vector3(7.9, endY, 12.0)
            : new THREE.Vector3(4.95, endY, 12.0);
          const exitPath = room.findWalkPath(chars.playerGroup.position, exitPt);
          chars.setPlayerPath(exitPath);
          if (!isPlayer2Mode) {
            camTween = {
              pos: new THREE.Vector3(isGoingDown ? 13.5 : 2.2, endY + 5.8, isGoingDown ? 16.5 : 15.8),
              target: new THREE.Vector3(exitPt.x, endY + 0.9, exitPt.z)
            };
          }
        }
        elevRiderIsClay = false;
        elevRiding = false;
        showInfo(
          isGoingDown ? '已抵達 1F 大廳（門已自動開啟）' : '已返回 10F 電梯間（門已自動開啟）',
          isGoingDown ? '可走出電梯與大廳管家互動，或到戶外看社區中庭！' : '走出電梯間即可從深綠大門進家裡。'
        );
      }, 650);
    }
  };
  tick();
});

// Mobile virtual joystick + Jump/Stand buttons for First-Person movement
const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
const p2JoyVec = { x: 0, y: 0 };
const fpJoyWrap = document.createElement('div');
fpJoyWrap.className = 'fp-touch-ctrl';
fpJoyWrap.style.cssText =
  'position:fixed;bottom:108px;left:16px;width:104px;height:104px;border-radius:50%;background:rgba(15,23,42,0.48);' +
  'border:2px solid rgba(255,255,255,0.28);backdrop-filter:blur(8px);z-index:860;display:none;touch-action:none;';
const fpJoyKnob = document.createElement('div');
fpJoyKnob.style.cssText =
  'position:absolute;top:50%;left:50%;width:42px;height:42px;margin:-21px 0 0 -21px;border-radius:50%;' +
  'background:rgba(56,189,248,0.82);box-shadow:0 4px 12px rgba(0,0,0,0.4);pointer-events:none;';
fpJoyWrap.appendChild(fpJoyKnob);
document.body.appendChild(fpJoyWrap);

const fpJumpBtn = document.createElement('button');
fpJumpBtn.className = 'fp-touch-ctrl';
fpJumpBtn.textContent = '跳躍';
fpJumpBtn.style.cssText =
  'position:fixed;bottom:120px;right:18px;width:62px;height:62px;border-radius:50%;border:2px solid rgba(255,255,255,0.35);' +
  'background:rgba(15,23,42,0.58);color:#fff;font-size:14px;font-weight:700;backdrop-filter:blur(8px);z-index:860;display:none;touch-action:none;';
document.body.appendChild(fpJumpBtn);
fpJumpBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  if (!isPlayer2Mode || p2IsDead) return;
  if (p2Activity !== 'standing') {
    exitP2Activity();
  } else if (p2OnGround) {
    p2VelY = 6.6;
    p2OnGround = false;
  }
});

let joyTouchId = null;
fpJoyWrap.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  joyTouchId = e.pointerId;
  fpJoyWrap.setPointerCapture?.(e.pointerId);
});
fpJoyWrap.addEventListener('pointermove', (e) => {
  if (joyTouchId !== e.pointerId) return;
  e.stopPropagation();
  const rect = fpJoyWrap.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.36;
  let dx = e.clientX - cx;
  let dy = e.clientY - cy;
  const d = Math.hypot(dx, dy);
  if (d > maxR) {
    dx = (dx / d) * maxR;
    dy = (dy / d) * maxR;
  }
  fpJoyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  p2JoyVec.x = dx / maxR;
  p2JoyVec.y = dy / maxR;
});
const resetJoystick = (e) => {
  if (joyTouchId !== null && e && e.pointerId !== joyTouchId) return;
  joyTouchId = null;
  p2JoyVec.x = 0;
  p2JoyVec.y = 0;
  fpJoyKnob.style.transform = 'translate(0px, 0px)';
};
fpJoyWrap.addEventListener('pointerup', resetJoystick);
fpJoyWrap.addEventListener('pointercancel', resetJoystick);

// Minecraft PC-style subtle center crosshair shown only in First-Person mode
const fpCrosshair = document.createElement('div');
fpCrosshair.style.cssText =
  'position:fixed;top:50%;left:50%;width:14px;height:14px;transform:translate(-50%,-50%);pointer-events:none;z-index:850;display:none;' +
  'background:linear-gradient(#fff,#fff) center/2px 14px no-repeat,linear-gradient(#fff,#fff) center/14px 2px no-repeat;opacity:0.78;filter:drop-shadow(0 0 2px rgba(0,0,0,0.85));';
document.body.appendChild(fpCrosshair);

function exitP2Activity(silent = false) {
  if (p2Activity === 'standing') return;
  const prev = p2Activity;
  // Capture current seated/lying camera pose so standing up interpolates smoothly without snapping or flashing!
  p2StandStartPos.copy(camera.position);
  p2StandStartPitch = p2Pitch;
  p2Activity = 'standing';
  p2TargetCamPos = null;
  if (prev === 'sleeping') {
    room.setSealAside(false);
    document.getElementById('btn-sleep')?.classList.remove('active');
  }
  if (prev === 'sitting') {
    document.getElementById('btn-sit')?.classList.remove('active');
  }
  if (prev === 'toilet' && p2ActiveToilet) {
    p2ActiveToilet.leavePoop();
    p2ActiveToilet = null;
    if (!silent) showInfo('上完廁所起身了', '馬桶裡留有便便，再點一次馬桶即可沖水！');
  }
  if (p2PreActivityPos) {
    p2Pos.copy(p2PreActivityPos);
    p2Pos.y = P2_EYE_HEIGHT;
    p2PreActivityPos = null;
  } else {
    p2Pos.y = P2_EYE_HEIGHT;
  }
  p2VelY = 0;
  p2OnGround = true;
  p2StandTargetPitch = THREE.MathUtils.clamp(p2Pitch, -0.35, 0.2);
  if (silent) {
    p2StandTransition = 0;
    p2Pitch = p2StandTargetPitch;
    camera.position.copy(p2Pos);
  } else {
    // Smooth 0.42s rise-up curve from seated/lying position to standing eye height
    p2StandTransition = 0.001;
  }
  if (!silent && prev !== 'toilet') {
    showInfo('正在起身...', '已恢復第一人稱自由活動。');
  }
}

function toggleP2Sleep() {
  if (p2Activity === 'sleeping') {
    exitP2Activity();
    SFX.sleep();
    return;
  }
  if (p2Activity !== 'standing') exitP2Activity(true);
  p2PreActivityPos = p2Pos.clone();
  p2Activity = 'sleeping';
  p2TargetCamPos = new THREE.Vector3(-1.12, 0.72, -0.45);
  p2Yaw = -Math.PI * 0.15;
  p2Pitch = 0.85;
  room.setSealAside(true);
  document.getElementById('btn-sleep')?.classList.add('active');
  SFX.sleep();
  showInfo('第一人稱躺上床睡覺 Zzz', '移動滑鼠可仰頭看天花板風扇與窗邊，按 WASD 或再點床鋪／睡覺鍵即可起床！');
}

function toggleP2SitAt(seatPos, seatY, facingY, label) {
  if (p2Activity === 'sitting') {
    exitP2Activity();
    SFX.click();
    return;
  }
  if (p2Activity !== 'standing') exitP2Activity(true);
  p2PreActivityPos = p2Pos.clone();
  p2Activity = 'sitting';
  p2TargetCamPos = new THREE.Vector3(seatPos.x, seatY + 0.56, seatPos.z);
  p2Yaw = facingY + Math.PI;
  p2Pitch = -0.05;
  document.getElementById('btn-sit')?.classList.add('active');
  SFX.click();
  showInfo(`第一人稱坐上${label}`, '按 WASD 或再點一次椅子即可起身！');
}

function toggleP2Toilet(tData, title) {
  if (p2Activity === 'toilet') {
    exitP2Activity();
    SFX.click();
    return;
  }
  if (p2Activity !== 'standing') exitP2Activity(true);
  p2PreActivityPos = p2Pos.clone();
  p2Activity = 'toilet';
  p2ActiveToilet = tData;
  tData.openLid();
  p2TargetCamPos = new THREE.Vector3(tData.seatPos.x, 0.96, tData.seatPos.z);
  p2Yaw = tData.facingY + Math.PI;
  p2Pitch = -0.08;
  SFX.click();
  showInfo(`第一人稱坐上${title}`, '按 WASD 或再點一次馬桶即可起身並留下便便！');
}

function togglePlayer2Mode(force = null) {
  const next = force !== null ? force : !isPlayer2Mode;
  if (next === isPlayer2Mode) return;
  isPlayer2Mode = next;
  btnPlayer2?.classList.toggle('active', isPlayer2Mode);
  SFX.click();
  if (isPlayer2Mode) {
    preP2Cam = { pos: camera.position.clone(), target: controls.target.clone() };
    // Spawn FPV right at the user's current / closest viewed location (10F room, 1F lobby, OR any Zhongli street!) — NEVER force 10F room respawn!
    const lookDir = new THREE.Vector3();
    camera.getWorldDirection(lookDir);
    const tx = controls.target.x, ty = controls.target.y, tz = controls.target.z;
    const in10FRoomZone = (ty > -8.0) && (tx >= -6.5 && tx <= 11.5 && tz >= -5.5 && tz <= 15.5);
    if (in10FRoomZone && room.isOverSolidFloor(tx, tz)) {
      room.setBuildingFloor?.('10F');
      p2Pos.set(tx, 0 + P2_EYE_HEIGHT, tz);
    } else if (!in10FRoomZone && neighborhood.isInsideBounds?.(tx, tz)) {
      // Looking at 1F lobby, courtyard, alley, park, or SOGO -> spawn right there on the ground!
      let sx = tx, sz = tz;
      if (neighborhood.isBlockedByBuilding?.(sx, sz)) {
        // Nudge slightly toward the camera ray until clear of building walls
        const toCamX = camera.position.x - sx;
        const toCamZ = camera.position.z - sz;
        const len = Math.hypot(toCamX, toCamZ) || 1;
        for (let step = 2; step <= 26; step += 2) {
          const cx = sx + (toCamX / len) * step;
          const cz = sz + (toCamZ / len) * step;
          if (!neighborhood.isBlockedByBuilding?.(cx, cz)) {
            sx = cx; sz = cz; break;
          }
        }
      }
      room.setBuildingFloor?.('1F');
      const gy = (sx >= 6.5 && sx <= 40 && sz >= -29.5 && sz <= 18)
        ? -27.8
        : (neighborhood.getGroundY?.(sx, sz) ?? -27.8) + 0.55;
      p2Pos.set(sx, gy + P2_EYE_HEIGHT, sz);
    } else {
      // Fallback: spawn at the clay character's current location (or keep last p2Pos)
      const cp = chars.playerGroup.position;
      p2Pos.set(cp.x, cp.y + P2_EYE_HEIGHT, cp.z);
    }
    if (Math.hypot(lookDir.x, lookDir.z) > 0.05) {
      p2Yaw = Math.atan2(-lookDir.x, -lookDir.z);
    }
    p2VelY = 0;
    p2OnGround = true;
    camTween = null;
    controls.enabled = false;
    // Independent visitor camera — NEVER takes over or hides the clay character!
    camera.fov = 84;
    document.body.classList.add("fp-active");
    camera.updateProjectionMatrix();
    camera.position.copy(p2Pos);
    p2Pitch = -0.05;
    camera.rotation.order = 'YXZ';
    camera.rotation.set(p2Pitch, p2Yaw, 0);
    fpCrosshair.style.display = 'block';
    if (isTouchDevice) {
      fpJoyWrap.style.display = 'block';
      fpJumpBtn.style.display = 'block';
    }
    if (!isTouchDevice) renderer.domElement.requestPointerLock?.();
    fpAvatar.visible = true;
    p2FallTime = 0;
    showInfo('已進入 FPV 第一人稱視角', 'WASD 移動、空白鍵跳躍、滑鼠環顧四周，走進電梯還可在鏡子裡看到自己！');
  } else {
    if (p2Activity !== 'standing') exitP2Activity(true);
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }
    fpCrosshair.style.display = 'none';
    fpJoyWrap.style.display = 'none';
    fpJumpBtn.style.display = 'none';
    fpAvatar.visible = false;
    resetJoystick();
    camera.fov = 45;
    document.body.classList.remove("fp-active");
    camera.updateProjectionMatrix();
    controls.enabled = true;
    camera.rotation.order = 'XYZ';
    p2Keys.clear();
    // Stay right at the current FPV location & current floor (NEVER jump back to 10F!)
    const curBaseY = room.getFloorBaseY ? room.getFloorBaseY() : 0;
    const forward = new THREE.Vector3(-Math.sin(p2Yaw), 0, -Math.cos(p2Yaw));
    const stayTarget = new THREE.Vector3(p2Pos.x, Math.max(curBaseY + 0.85, p2Pos.y - 0.52), p2Pos.z);
    const stayPos = stayTarget.clone().addScaledVector(forward, -3.2).add(new THREE.Vector3(0, 1.85, 0));
    camera.position.copy(stayPos);
    controls.target.copy(stayTarget);
    controls.update();
    camTween = null;
    preP2Cam = null;
    showInfo('已切回第三人稱視角（停留原地）', '可繼續拖曳旋轉觀察目前所在的樓層與空間。');
  }
}

// ── FPV Character Avatar (Layer 1: reflected in elevator mirror, never blocks FPV camera!) ──
const fpAvatar = new THREE.Group();
const fpAvParts = {};
(function buildFpAvatar() {
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7d1b0, roughness: 0.65 });
  const hoodieMat = new THREE.MeshStandardMaterial({ color: 0x1f6f78, roughness: 0.8 }); // Subtle teal hoodie variation
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x262932, roughness: 0.85 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.68 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xf1e7d0, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.5 });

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

  const shL = new THREE.Group();
  shL.position.set(-0.15, 0.5, 0);
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.17, 6, 10), hoodieMat);
  armL.position.set(0, -0.1, 0);
  shL.add(armL);

  const shR = new THREE.Group();
  shR.position.set(0.15, 0.5, 0);
  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.17, 6, 10), hoodieMat);
  armR.position.set(0, -0.1, 0);
  shR.add(armR);

  // Cream scarf collar + tail
  const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.024, 8, 18), scarfMat);
  scarfCollar.rotation.x = Math.PI / 2;
  scarfCollar.position.set(0, 0.56, 0);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.14, 0.02), scarfMat);
  scarfTail.position.set(-0.05, 0.47, 0.1);

  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.7, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 16), skinMat);
  const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.138, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
  hairTop.position.set(0, 0.015, -0.01);
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.11), hairMat);
  hairBack.position.set(0, -0.02, -0.08);
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), eyeMat);
  eyeL.position.set(-0.044, 0.01, 0.12);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.044;
  // Subtle round glasses frames to differentiate FPV avatar slightly from main clay protagonist
  const rimL = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 16), glassMat);
  rimL.position.set(-0.044, 0.01, 0.128);
  const rimR = rimL.clone();
  rimR.position.x = 0.044;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.005, 0.005), glassMat);
  bridge.position.set(0, 0.012, 0.129);
  headGrp.add(head, hairTop, hairBack, eyeL, eyeR, rimL, rimR, bridge);

  const body = new THREE.Group();
  body.scale.setScalar(1.82); // Matches ~1.52m eye-height scale in FPV!
  body.add(hipL, hipR, torso, shL, shR, scarfCollar, scarfTail, headGrp);
  fpAvatar.add(body);
  fpAvatar.traverse((o) => o.layers.set(1));
  fpAvatar.visible = false;
  scene.add(fpAvatar);
  fpAvParts.hipL = hipL;
  fpAvParts.hipR = hipR;
  fpAvParts.shL = shL;
  fpAvParts.shR = shR;
})();
let p2FallTime = 0;

btnPlayer2?.addEventListener('click', () => togglePlayer2Mode());

window.addEventListener('keydown', (e) => {
  if (e.key === 'v' || e.key === 'V') {
    if (!guitarOverlay?.classList.contains('open')) togglePlayer2Mode();
    return;
  }
  if (e.key === 'Escape' && isPlayer2Mode) {
    // Never exit First-Person if any modal/overlay/phone is currently open
    if (
      phoneOpen ||
      appModal?.classList.contains('open') ||
      guitarOverlay?.classList.contains('open') ||
      document.getElementById('piano-overlay')?.classList.contains('open') ||
      switchOverlay?.classList.contains('open') ||
      roomTitleMenu?.classList.contains('open') ||
      pendingPlacement
    ) {
      return;
    }
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    } else if (p2Activity !== 'standing') {
      exitP2Activity();
    } else {
      togglePlayer2Mode(false);
    }
    return;
  }
  if (activeVehicle && !pendingPlacement) {
    if (e.key === 'f' || e.key === 'F') {
      dismountVehicle();
      return;
    }
    if (activeVehicle.type === 'scooter' && activeVehicle.gears) {
      if (e.key === '1') { setScooterGear(0); return; }
      if (e.key === '2') { setScooterGear(1); return; }
      if (e.key === '3') { setScooterGear(2); return; }
      if (e.key === '-' || e.key === '_') { setScooterGear(Math.max(0, (activeVehicle.gearIndex || 0) - 1)); return; }
      if (e.key === '=' || e.key === '+') { setScooterGear(Math.min(activeVehicle.gears.length - 1, (activeVehicle.gearIndex || 0) + 1)); return; }
    }
    if (activeVehicle.type === 'youbike' && activeVehicle.locked && (e.key === 'e' || e.key === 'E' || e.key === 'Enter')) {
      startYouBikeBorrowFlow(activeVehicle);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (activeVehicle.type === 'scooter') {
        SFX.scooterHorn?.();
        showInfo(activeVehicle.title, '叭—叭—！SYM JET SL 喇叭響起！');
      } else {
        SFX.bikeBell?.();
        showInfo(activeVehicle.title, '叮鈴～叮鈴！YouBike 2.0 金屬車鈴響起！');
      }
      return;
    }
    const lk = e.key.toLowerCase();
    if (lk === 'w' || lk === 'a' || lk === 's' || lk === 'd' || lk.startsWith('arrow')) {
      if (lk.startsWith('arrow')) e.preventDefault();
      p2Keys.add(lk);
      return;
    }
  }
  if (isPlayer2Mode && !pendingPlacement && !p2IsDead) {
    if (e.code === 'Space') {
      e.preventDefault();
      if (p2Activity !== 'standing') {
        exitP2Activity();
      } else if (p2OnGround && p2StandTransition === 0) {
        p2VelY = 6.6;
        p2OnGround = false;
      }
      return;
    }
    p2Keys.add(e.key.toLowerCase());
  }
});
window.addEventListener('keyup', (e) => {
  p2Keys.delete(e.key.toLowerCase());
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!isPlayer2Mode) return;
  if (!isTouchDevice && document.pointerLockElement !== renderer.domElement && e.button === 0) {
    renderer.domElement.requestPointerLock?.();
  }
  p2Dragging = true;
  p2LastX = e.clientX;
  p2LastY = e.clientY;
});
window.addEventListener('mousemove', (e) => {
  if (!isPlayer2Mode || p2IsDead) return;
  if (document.pointerLockElement === renderer.domElement) {
    // Higher mouse look amplitude for crisp, effortless turning
    p2Yaw -= e.movementX * 0.0044;
    p2Pitch = THREE.MathUtils.clamp(p2Pitch - e.movementY * 0.0044, -Math.PI * 0.47, Math.PI * 0.47);
  }
});
window.addEventListener('pointermove', (e) => {
  if (!isPlayer2Mode || p2IsDead || document.pointerLockElement === renderer.domElement || !p2Dragging) return;
  if (joyTouchId === e.pointerId) return;
  const dx = e.clientX - p2LastX;
  const dy = e.clientY - p2LastY;
  p2LastX = e.clientX;
  p2LastY = e.clientY;
  p2Yaw -= dx * 0.0072;
  p2Pitch = THREE.MathUtils.clamp(p2Pitch - dy * 0.0072, -Math.PI * 0.47, Math.PI * 0.47);
});
window.addEventListener('pointerup', () => {
  p2Dragging = false;
});

let p2WalkPhase = 0;
function updatePlayer2(dt, elapsed) {
  if (!isPlayer2Mode) return;
  if (p2IsDead) return;

  // Smooth continuous stand-up camera transition (no snap/flash!)
  if (p2StandTransition > 0) {
    p2StandTransition = Math.min(1, p2StandTransition + dt / 0.42);
    const ease = 1 - Math.pow(1 - p2StandTransition, 3); // smooth cubic ease-out
    camera.position.lerpVectors(p2StandStartPos, p2Pos, ease);
    // Subtle natural rising arc (head rises slightly up as you stand)
    camera.position.y += Math.sin(ease * Math.PI) * 0.06;
    p2Pitch = THREE.MathUtils.lerp(p2StandStartPitch, p2StandTargetPitch, ease);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(p2Pitch, p2Yaw, 0);
    if (p2StandTransition >= 1) {
      p2StandTransition = 0;
      camera.position.copy(p2Pos);
    }
    return;
  }

  camera.rotation.order = 'YXZ';
  camera.rotation.set(p2Pitch, p2Yaw, 0);

  const fwd = new THREE.Vector3(-Math.sin(p2Yaw), 0, -Math.cos(p2Yaw));
  const right = new THREE.Vector3(Math.cos(p2Yaw), 0, -Math.sin(p2Yaw));
  const move = new THREE.Vector3();
  if (p2Keys.has('w') || p2Keys.has('arrowup')) move.add(fwd);
  if (p2Keys.has('s') || p2Keys.has('arrowdown')) move.sub(fwd);
  if (p2Keys.has('d') || p2Keys.has('arrowright')) move.add(right);
  if (p2Keys.has('a') || p2Keys.has('arrowleft')) move.sub(right);
  if (Math.hypot(p2JoyVec.x, p2JoyVec.y) > 0.12) {
    move.addScaledVector(right, p2JoyVec.x);
    move.addScaledVector(fwd, -p2JoyVec.y);
  }

  // Pressing movement while sleeping/sitting/using toilet stands smoothly back up!
  if (p2Activity !== 'standing') {
    if (move.lengthSq() > 0.04) {
      exitP2Activity();
    } else if (p2TargetCamPos) {
      camera.position.lerp(p2TargetCamPos, Math.min(1, dt * 7));
      return;
    }
  }

  const baseY = room.getFloorBaseY ? room.getFloorBaseY() : 0;
  const eyeFloorY = baseY + P2_EYE_HEIGHT;
  const footY = Math.max(0, p2Pos.y - eyeFloorY);
  const speed = 2.75 * dt;
  if (move.lengthSq() > 0.0001) {
    move.normalize().multiplyScalar(speed);
    const nextPos = p2Pos.clone().add(move);
    nextPos.x = THREE.MathUtils.clamp(nextPos.x, -1180, 620);
    nextPos.z = THREE.MathUtils.clamp(nextPos.z, -620, 620);
    if (room.canMoveFirstPerson(p2Pos, nextPos, 0.17, footY)) {
      p2Pos.x = nextPos.x;
      p2Pos.z = nextPos.z;
    } else {
      const tryX = new THREE.Vector3(nextPos.x, p2Pos.y, p2Pos.z);
      const tryZ = new THREE.Vector3(p2Pos.x, p2Pos.y, nextPos.z);
      if (room.canMoveFirstPerson(p2Pos, tryX, 0.17, footY)) p2Pos.x = tryX.x;
      if (room.canMoveFirstPerson(p2Pos, tryZ, 0.17, footY)) p2Pos.z = tryZ.z;
    }
    if (p2OnGround) p2WalkPhase += dt * 11.5;
  }

  // Vertical jump, gravity, courtyard impact death (ONLY upon hitting courtyard floor from 10F!), & longer void fall!
  if (elevGlide && elevGlide.moveFpv) {
    camera.position.copy(p2Pos);
    fpAvatar.position.set(p2Pos.x, p2Pos.y - P2_EYE_HEIGHT, p2Pos.z);
    fpAvatar.rotation.y = p2Yaw + Math.PI;
    return;
  }
  const overRoomFloor = room.isOverSolidFloor ? room.isOverSolidFloor(p2Pos.x, p2Pos.z) : true;
  const overOutdoorTerrain = !overRoomFloor && neighborhood?.isInsideBounds?.(p2Pos.x, p2Pos.z);
  const outdoorGroundY = overOutdoorTerrain ? neighborhood.getGroundY(p2Pos.x, p2Pos.z) : null;
  const overFloor = overRoomFloor || (baseY < -1.0 && overOutdoorTerrain);
  const effectiveEyeFloorY = (!overRoomFloor && baseY < -1.0 && outdoorGroundY !== null)
    ? outdoorGroundY + P2_EYE_HEIGHT
    : eyeFloorY;

  if (!p2OnGround || !overFloor) {
    p2OnGround = false;
    p2VelY -= 18.0 * dt;
    p2Pos.y += p2VelY * dt;
    if (overFloor && p2VelY <= 0 && p2Pos.y <= effectiveEyeFloorY) {
      p2Pos.y = effectiveEyeFloorY;
      p2VelY = 0;
      p2OnGround = true;
      p2FallTime = 0;
    } else {
      if (p2VelY < 0) p2FallTime += dt;
      // If falling from 10F over the courtyard OR outdoor Zhongli street/park, fall all the way down and ONLY die when feet touch the ground!
      const cyGroundY = baseY >= -1.0 ? room.getCourtyardGroundY?.(p2Pos.x, p2Pos.z) : null;
      const impactGroundY = cyGroundY !== null && cyGroundY !== undefined ? cyGroundY : (baseY >= -1.0 ? outdoorGroundY : null);
      if (impactGroundY !== null && impactGroundY !== undefined) {
        if (p2Pos.y - P2_EYE_HEIGHT <= impactGroundY) {
          p2Pos.y = impactGroundY + P2_EYE_HEIGHT;
          camera.position.copy(p2Pos);
          p2FallTime = 0;
          const isCy = cyGroundY !== null && cyGroundY !== undefined;
          triggerVoidDeath(isCy ? '墜落中庭地板！' : '墜落戶外路面！', '從 10 樓高處撞擊地面，2 秒後自動復活...');
          return;
        }
      } else if (p2FallTime > 4.2 || p2Pos.y < baseY - 95) {
        p2FallTime = 0;
        triggerVoidDeath('你掉進無盡虛空了', '墜落邊界太久，2 秒後自動於房間復活...');
        return;
      }
    }
  } else {
    p2FallTime = 0;
    const targetEyeY = move.lengthSq() > 0.0001 ? effectiveEyeFloorY + Math.sin(p2WalkPhase) * 0.032 : effectiveEyeFloorY;
    p2Pos.y += (targetEyeY - p2Pos.y) * Math.min(1, dt * 12);
  }
  camera.position.copy(p2Pos);
  // Sync FPV Avatar (visible in elevator mirror!)
  fpAvatar.position.set(p2Pos.x, p2Pos.y - P2_EYE_HEIGHT, p2Pos.z);
  fpAvatar.rotation.y = p2Yaw + Math.PI;
  const swing = move.lengthSq() > 0.0001 && p2OnGround ? Math.sin(p2WalkPhase) * 0.45 : 0;
  if (fpAvParts.hipL) {
    fpAvParts.hipL.rotation.x = swing;
    fpAvParts.hipR.rotation.x = -swing;
    fpAvParts.shL.rotation.x = -swing * 0.7;
    fpAvParts.shR.rotation.x = swing * 0.7;
  }
}

// ── 3D ViewCube (Draggable Orbit + Zero-Skew Orthogonal Face Snap!) ───
const viewCubeWrap = document.getElementById('viewcube-wrap');
const viewCubeEl = document.getElementById('viewcube');
const viewCubeRotMat = new THREE.Matrix4();
// Strict orthogonal unit directions (y = 0 for side views so camera is 100% level, never skewed!)
const viewFaceDirs = {
  front: { dir: new THREE.Vector3(0, 0, 1), label: '前視角' },
  back: { dir: new THREE.Vector3(0, 0, -1), label: '後視角' },
  right: { dir: new THREE.Vector3(1, 0, 0), label: '右視角' },
  left: { dir: new THREE.Vector3(-1, 0, 0), label: '左視角' },
  top: { dir: new THREE.Vector3(0, 1, 0.0001), label: '俯視角（上）' },
  bottom: { dir: new THREE.Vector3(0, -1, 0.0001), label: '仰視角（下）' }
};

let vcDragging = false;
let vcMoved = false;
let vcStartX = 0;
let vcStartY = 0;
let vcLastX = 0;
let vcLastY = 0;
const _vcSpherical = new THREE.Spherical();
const _vcOffset = new THREE.Vector3();

if (viewCubeWrap) {
  viewCubeWrap.style.cursor = 'grab';
  viewCubeWrap.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (isPlayer2Mode) togglePlayer2Mode(false);
    vcDragging = true;
    vcMoved = false;
    vcStartX = vcLastX = e.clientX;
    vcStartY = vcLastY = e.clientY;
    viewCubeWrap.style.cursor = 'grabbing';
  });
  window.addEventListener('pointermove', (e) => {
    if (!vcDragging) return;
    const dx = e.clientX - vcLastX;
    const dy = e.clientY - vcLastY;
    if (Math.hypot(e.clientX - vcStartX, e.clientY - vcStartY) > 4) vcMoved = true;
    vcLastX = e.clientX;
    vcLastY = e.clientY;
    if (!vcMoved) return;
    camTween = null;
    _vcOffset.copy(camera.position).sub(controls.target);
    _vcSpherical.setFromVector3(_vcOffset);
    _vcSpherical.theta -= dx * 0.012;
    _vcSpherical.phi = THREE.MathUtils.clamp(_vcSpherical.phi - dy * 0.012, 0.04, Math.PI * 0.96);
    _vcOffset.setFromSpherical(_vcSpherical);
    camera.position.copy(controls.target).add(_vcOffset);
    camera.lookAt(controls.target);
  });
  window.addEventListener('pointerup', () => {
    if (!vcDragging) return;
    vcDragging = false;
    viewCubeWrap.style.cursor = 'grab';
  });
}

if (viewCubeEl) {
  viewCubeEl.querySelectorAll('.vc-face').forEach((faceEl) => {
    faceEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (vcMoved) return; // Ignore click if user was dragging the cube!
      if (isPlayer2Mode) togglePlayer2Mode(false);
      const key = faceEl.dataset.face;
      const spec = viewFaceDirs[key];
      if (!spec) return;
      SFX.click();
      document.querySelectorAll('.camera-bar .btn').forEach((b) => b.classList.remove('active'));
      const target = controls.target.clone();
      const dist = THREE.MathUtils.clamp(camera.position.distanceTo(target), 5.0, 18.0);
      const offset = spec.dir.clone().normalize().multiplyScalar(dist);
      camera.up.set(0, 1, 0);
      camTween = {
        pos: target.clone().add(offset),
        target
      };
      showInfo(`切換至${spec.label}`, '可按住方塊拖曳旋轉，或點擊其他面快速對齊。');
    });
  });
}

function syncViewCube() {
  if (!viewCubeEl) return;
  viewCubeRotMat.extractRotation(camera.matrixWorldInverse);
  const e = viewCubeRotMat.elements;
  viewCubeEl.style.transform = `matrix3d(${e[0]},${-e[1]},${e[2]},0,${-e[4]},${e[5]},${-e[6]},0,${e[8]},${-e[9]},${e[10]},0,0,0,0,1)`;
}

// ── Auntie Lin Context Tracker & RPG Choice Dialog System ──────────────
let lastPlayerZone = 'room_10f';
let auntieInteractCount = 0;
const rpgDialogEl = document.getElementById('rpg-dialog');
const rpgTextEl = document.getElementById('rpg-text');
const rpgChoicesEl = document.getElementById('rpg-choices');
document.getElementById('rpg-close')?.addEventListener('click', () => {
  if (rpgDialogEl) rpgDialogEl.style.display = 'none';
});

function updatePlayerZoneTracker() {
  const px = isPlayer2Mode ? p2Pos.x : chars.playerGroup.position.x;
  const py = isPlayer2Mode ? p2Pos.y : chars.playerGroup.position.y;
  const pz = isPlayer2Mode ? p2Pos.z : chars.playerGroup.position.z;
  if (py > -10) {
    lastPlayerZone = 'room_10f';
  } else if (Math.hypot(px + 625, pz + 305) < 95) {
    lastPlayerZone = 'from_sogo';
  } else if (px > 75 && pz > -65 && pz < 120) {
    lastPlayerZone = 'from_park';
  } else if (pz < -32.5 || px < -14 || px > 78) {
    if (lastPlayerZone !== 'from_sogo' && lastPlayerZone !== 'from_park') {
      lastPlayerZone = 'from_outside';
    }
  }
}

function getAuntieContextForPlayer(fallback = 'general') {
  if (lastPlayerZone === 'from_sogo') return 'from_sogo';
  if (lastPlayerZone === 'from_park') return 'from_park';
  if (lastPlayerZone === 'from_outside') return 'from_outside';
  if (lastPlayerZone === 'from_upstairs') return 'from_upstairs';
  return fallback;
}

function maybeOpenAuntieRpg(fromSofa) {
  auntieInteractCount++;
  // Trigger interactive RPG choice dialogue regularly (every 2nd chat or when sitting on sofa)
  if (!fromSofa && auntieInteractCount % 2 !== 0) return;
  const sc = neighborhood.getAuntieRpgScenario?.();
  if (!sc || !rpgDialogEl || !rpgTextEl || !rpgChoicesEl) return;
  rpgTextEl.textContent = sc.prompt;
  rpgChoicesEl.innerHTML = '';
  sc.choices.forEach((ch) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.style.cssText = 'justify-content:flex-start;text-align:left;height:auto;padding:8px 12px;font-size:12.5px;line-height:1.4;';
    b.textContent = `▸ ${ch.label}`;
    b.addEventListener('click', () => {
      SFX.auntieVoice?.(ch.mood || 'warm');
      rpgTextEl.textContent = `林阿姨：「${ch.reply}」`;
      rpgChoicesEl.innerHTML = '';
      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'btn active';
      okBtn.style.cssText = 'align-self:flex-end;height:30px;padding:0 14px;font-size:12px;';
      okBtn.textContent = '好的，謝謝林阿姨';
      okBtn.addEventListener('click', () => { rpgDialogEl.style.display = 'none'; });
      rpgChoicesEl.appendChild(okBtn);
    });
    rpgChoicesEl.appendChild(b);
  });
  rpgDialogEl.style.display = 'block';
}

// ── Rideable Vehicle System (SYM JET SL 125 & YouBike 2.0 Borrow/Return) ──
let activeVehicle = null;
let activeVehSteer = 0;
let youbikePhoneMesh = null;
const vehHudEl = document.getElementById('veh-hud');
const vehHudTitleEl = document.getElementById('veh-hud-title');
const vehHudSpeedEl = document.getElementById('veh-hud-speed');
const vehHudStatusEl = document.getElementById('veh-hud-status');
const vehHudActionsEl = document.getElementById('veh-hud-actions');

function ensureYouBikePhoneMesh() {
  if (youbikePhoneMesh) return youbikePhoneMesh;
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.165, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.6 })
  );
  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.15, 0.014),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.5 })
  );
  g.add(body, screen);
  g.visible = false;
  scene.add(g);
  youbikePhoneMesh = g;
  return g;
}

function setScooterGear(idx) {
  if (!activeVehicle || activeVehicle.type !== 'scooter' || !activeVehicle.gears) return;
  const clamped = Math.max(0, Math.min(activeVehicle.gears.length - 1, idx));
  activeVehicle.gearIndex = clamped;
  const g = activeVehicle.gears[clamped];
  activeVehicle.maxSpeed = g.maxSpeed;
  activeVehicle.accel = g.accel;
  SFX.click();
  refreshVehicleHud();
  showInfo(activeVehicle.title, `已切換至「${g.name}」（最高速 ${Math.round(g.maxSpeed * 3.6)} km/h）`);
}

function startYouBikeBorrowFlow(veh) {
  if (!veh || veh.type !== 'youbike' || !veh.locked || veh.borrowing) return;
  veh.borrowing = true;
  SFX.click();
  refreshVehicleHud();
  showInfo(veh.title, '已按下車機按鈕！請拿出手機靠近感應區，等待刷卡感應（1.5 秒）...');
  const phone = ensureYouBikePhoneMesh();
  phone.visible = true;
  setTimeout(() => {
    phone.visible = false;
    veh.borrowing = false;
    veh.locked = false;
    // Free the parking dock slot
    if (veh.dockId) {
      const docks = neighborhood.getYouBikeDocks?.() || [];
      const d = docks.find((item) => item.id === veh.dockId);
      if (d && d.occupiedBy === veh.id) d.occupiedBy = null;
      veh.dockId = null;
    }
    const ledMat = veh.mesh.userData?.vehParts?.statusLedMat;
    if (ledMat) {
      ledMat.color.setHex(0x22c55e);
      ledMat.emissive.setHex(0x22c55e);
    }
    SFX.youbikeBeep?.();
    refreshVehicleHud();
    showInfo(`${veh.title} 借車成功！`, '車鎖已解除！現在可以按 WASD / 方向鍵出發，騎回任一空停車柱旁就會自動卡入還車！');
  }, 1500);
}

function refreshVehicleHud() {
  if (!vehHudEl) return;
  if (!activeVehicle) {
    vehHudEl.style.display = 'none';
    return;
  }
  const veh = activeVehicle;
  vehHudEl.style.display = 'flex';
  vehHudTitleEl.textContent = veh.title;
  vehHudSpeedEl.textContent = `${Math.round(Math.abs(veh.speed) * 3.6)} km/h`;
  vehHudActionsEl.innerHTML = '';

  if (veh.type === 'scooter' && veh.gears) {
    const curG = veh.gears[veh.gearIndex || 0];
    vehHudStatusEl.textContent = `目前檔位：${curG.name}（1/2/3 或 -/+ 調速，F 下車）`;
    veh.gears.forEach((g, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = idx === veh.gearIndex ? 'btn active' : 'btn';
      btn.style.cssText = 'height:28px;padding:0 9px;font-size:11.5px;';
      btn.textContent = g.name;
      btn.addEventListener('click', () => setScooterGear(idx));
      vehHudActionsEl.appendChild(btn);
    });
  } else if (veh.type === 'youbike') {
    if (veh.borrowing) {
      vehHudStatusEl.textContent = '手機感應刷卡中，請稍候 1.5 秒...';
    } else if (veh.locked) {
      vehHudStatusEl.textContent = '車輛已鎖定於停車柱（尚未借車，暫無法移動）';
      const bBtn = document.createElement('button');
      bBtn.type = 'button';
      bBtn.className = 'btn active';
      bBtn.style.cssText = 'height:30px;padding:0 11px;font-size:12px;';
      bBtn.textContent = '按下車機按鈕（刷手機借車）';
      bBtn.addEventListener('click', () => startYouBikeBorrowFlow(veh));
      vehHudActionsEl.appendChild(bBtn);
    } else {
      vehHudStatusEl.textContent = '借車騎行中！騎靠近光明公園站或銀河廣場站空柱將自動還車';
    }
  }
  const hornBtn = document.createElement('button');
  hornBtn.type = 'button';
  hornBtn.className = 'btn';
  hornBtn.style.cssText = 'height:28px;padding:0 9px;font-size:11.5px;';
  hornBtn.textContent = veh.type === 'scooter' ? '按喇叭 (Space)' : '按車鈴 (Space)';
  hornBtn.addEventListener('click', () => {
    if (veh.type === 'scooter') {
      SFX.scooterHorn?.();
      showInfo(veh.title, '叭—叭—！SYM JET SL 喇叭響起！');
    } else {
      SFX.bikeBell?.();
      showInfo(veh.title, '叮鈴～叮鈴！YouBike 2.0 金屬車鈴響起！');
    }
  });
  vehHudActionsEl.appendChild(hornBtn);

  const disBtn = document.createElement('button');
  disBtn.type = 'button';
  disBtn.className = 'btn';
  disBtn.style.cssText = 'height:28px;padding:0 9px;font-size:11.5px;';
  disBtn.textContent = '下車 (F)';
  disBtn.addEventListener('click', () => dismountVehicle(false));
  vehHudActionsEl.appendChild(disBtn);
}

function dismountVehicle(silent = false) {
  if (!activeVehicle) return;
  const veh = activeVehicle;
  veh.speed = 0;
  veh.mesh.rotation.z = 0;
  if (youbikePhoneMesh) youbikePhoneMesh.visible = false;
  const parts = veh.mesh.userData?.vehParts;
  if (parts?.steerGrp) parts.steerGrp.rotation.y = 0;
  const yaw = veh.mesh.rotation.y;
  const sideX = veh.mesh.position.x - Math.cos(yaw) * 1.15;
  const sideZ = veh.mesh.position.z + Math.sin(yaw) * 1.15;
  const groundY = Math.max(neighborhood.getGroundY?.(sideX, sideZ) ?? -27.8, -27.96);
  if (isPlayer2Mode) {
    p2Pos.set(sideX, groundY + P2_EYE_HEIGHT, sideZ);
    camera.position.copy(p2Pos);
  } else {
    chars.playerGroup.position.set(sideX, groundY, sideZ);
  }
  if (veh.type === 'scooter') SFX.updateScooterEngine?.(0, 0, false);
  const title = veh.title;
  activeVehicle = null;
  activeVehSteer = 0;
  p2Keys.clear();
  refreshVehicleHud();
  if (!silent) {
    showInfo(`已下車停放：${title}`, '車輛已停妥在目前位置，隨時可再次點擊上車騎乘。');
  }
}

function mountOrToggleVehicle(veh) {
  if (!veh) return;
  if (activeVehicle && activeVehicle.id === veh.id) {
    dismountVehicle(false);
    return;
  }
  if (activeVehicle) dismountVehicle(true);
  activeVehicle = veh;
  activeVehicle.speed = 0;
  activeVehSteer = 0;
  const p = veh.mesh.position;
  const yaw = veh.mesh.rotation.y;
  chars.playerGroup.position.set(p.x, p.y + (veh.seatYOff || 0.9) - 0.62, p.z);
  chars.playerGroup.rotation.y = yaw;
  if (isPlayer2Mode) {
    p2Yaw = yaw + Math.PI;
    p2Pitch = -0.05;
    p2Pos.set(p.x, p.y + (veh.eyeYOff || 1.5), p.z);
    camera.position.copy(p2Pos);
  } else {
    const chaseDist = veh.type === 'scooter' ? 6.2 : 5.2;
    camTween = {
      pos: new THREE.Vector3(p.x - Math.sin(yaw) * chaseDist, p.y + 3.2, p.z - Math.cos(yaw) * chaseDist),
      target: new THREE.Vector3(p.x, p.y + 1.0, p.z)
    };
  }
  if (veh.type === 'scooter') SFX.scooterStart?.();
  refreshVehicleHud();
  if (veh.type === 'youbike' && veh.locked) {
    showInfo(
      `已跨坐上 ${veh.title}`,
      '目前車輛鎖在停車柱上無法移動！請點右下角「按下車機按鈕（刷手機借車）」或按 E 鍵完成刷卡解鎖！'
    );
  } else {
    const hornWord = veh.type === 'scooter' ? '喇叭' : '車鈴';
    const extra = veh.type === 'scooter' ? '，按 1/2/3 切換速度檔位' : '';
    showInfo(
      `已騎上 ${veh.title}`,
      `按 WASD / 方向鍵（或搖桿）騎乘${extra}，空白鍵按${hornWord}，按 F 下車！`
    );
  }
}

function updateActiveVehicle(dt) {
  updatePlayerZoneTracker();
  if (!activeVehicle) return;
  const veh = activeVehicle;

  // Position 3D smartphone near the YouBike on-board computer while scanning
  if (veh.type === 'youbike' && veh.borrowing && youbikePhoneMesh && youbikePhoneMesh.visible) {
    const yaw = veh.mesh.rotation.y;
    const bx = veh.mesh.position.x + Math.sin(yaw) * 0.44;
    const bz = veh.mesh.position.z + Math.cos(yaw) * 0.44;
    youbikePhoneMesh.position.set(bx, veh.mesh.position.y + 1.18 + Math.sin(performance.now() * 0.01) * 0.02, bz);
    youbikePhoneMesh.rotation.set(-0.45, yaw, 0);
  }

  // Locked YouBike cannot move until borrowed via on-board computer + phone tap!
  if (veh.type === 'youbike' && veh.locked) {
    veh.speed = 0;
    if (vehHudSpeedEl) vehHudSpeedEl.textContent = '已上鎖';
    return;
  }

  let throttle = 0;
  let steerIn = 0;
  if (p2Keys.has('w') || p2Keys.has('arrowup')) throttle += 1;
  if (p2Keys.has('s') || p2Keys.has('arrowdown')) throttle -= 1;
  if (p2Keys.has('a') || p2Keys.has('arrowleft')) steerIn += 1;
  if (p2Keys.has('d') || p2Keys.has('arrowright')) steerIn -= 1;
  if (Math.hypot(p2JoyVec.x, p2JoyVec.y) > 0.12) {
    throttle = THREE.MathUtils.clamp(throttle - p2JoyVec.y, -1, 1);
    steerIn = THREE.MathUtils.clamp(steerIn - p2JoyVec.x, -1, 1);
  }

  if (throttle > 0.05) {
    veh.speed = Math.min(veh.maxSpeed, veh.speed + veh.accel * throttle * dt);
  } else if (throttle < -0.05) {
    if (veh.speed > 0.3) {
      veh.speed = Math.max(0, veh.speed + veh.accel * 1.9 * throttle * dt);
    } else {
      veh.speed = Math.max(-veh.maxSpeed * 0.25, veh.speed + veh.accel * 0.55 * throttle * dt);
    }
  } else {
    const drag = Math.min(Math.abs(veh.speed), (veh.type === 'scooter' ? 7.5 : 6.0) * dt);
    veh.speed -= Math.sign(veh.speed) * drag;
  }

  activeVehSteer = THREE.MathUtils.lerp(activeVehSteer, steerIn, Math.min(1, dt * 10));
  const moveFactor = Math.min(1, Math.abs(veh.speed) / 2.2 + 0.18);
  const revSign = veh.speed >= -0.05 ? 1 : -1;
  if (Math.abs(activeVehSteer) > 0.01 && Math.abs(veh.speed) > 0.05) {
    const dYaw = activeVehSteer * veh.turnRate * moveFactor * revSign * dt;
    veh.mesh.rotation.y += dYaw;
    if (isPlayer2Mode) p2Yaw += dYaw;
  }

  const prevX = veh.mesh.position.x;
  const prevY = veh.mesh.position.y;
  const prevZ = veh.mesh.position.z;
  const yaw = veh.mesh.rotation.y;
  let nx = THREE.MathUtils.clamp(prevX + Math.sin(yaw) * veh.speed * dt, -1180, 1180);
  let nz = THREE.MathUtils.clamp(prevZ + Math.cos(yaw) * veh.speed * dt, -1180, 1180);
  // Prevent riding straight through buildings
  if (neighborhood.isBlockedByBuilding?.(nx, nz)) {
    nx = prevX;
    nz = prevZ;
    veh.speed *= -0.2;
  }
  const groundY = Math.max(neighborhood.getGroundY?.(nx, nz) ?? -27.8, -27.96);
  const targetY = groundY + 0.52;
  veh.mesh.position.set(nx, THREE.MathUtils.lerp(prevY, targetY, Math.min(1, dt * 14)), nz);

  // Auto-dock YouBike 2.0 when riding close to any empty parking pillar!
  if (veh.type === 'youbike' && !veh.locked && Math.abs(veh.speed) > 0.2) {
    const freeDock = neighborhood.getNearestFreeDock?.(nx, nz, 2.25);
    if (freeDock) {
      freeDock.occupiedBy = veh.id;
      veh.dockId = freeDock.id;
      veh.locked = true;
      veh.speed = 0;
      veh.mesh.position.set(freeDock.x, freeDock.y, freeDock.z);
      veh.mesh.rotation.set(0, freeDock.yaw, 0);
      const ledMat = veh.mesh.userData?.vehParts?.statusLedMat;
      if (ledMat) {
        ledMat.color.setHex(0xf59e0b);
        ledMat.emissive.setHex(0xf59e0b);
      }
      SFX.youbikeDock?.();
      dismountVehicle(true);
      showInfo(`YouBike 2.0 還車成功！`, `已自動卡入「${freeDock.stationTitle}」停車柱並完成鎖車扣款！`);
      return;
    }
  }

  if (veh.type === 'scooter') {
    SFX.updateScooterEngine?.(veh.speed, throttle, true);
  }
  if (vehHudSpeedEl) {
    vehHudSpeedEl.textContent = `${Math.round(Math.abs(veh.speed) * 3.6)} km/h`;
  }

  // Wheel spin, handlebar steer & sporty lean
  const parts = veh.mesh.userData?.vehParts;
  if (parts) {
    if (parts.frontWheel) parts.frontWheel.rotation.x += veh.speed * dt * 2.8;
    if (parts.rearWheel) parts.rearWheel.rotation.x += veh.speed * dt * 2.8;
    if (parts.steerGrp) parts.steerGrp.rotation.y = activeVehSteer * 0.42;
  }
  const leanTarget = -activeVehSteer * Math.min(1, Math.abs(veh.speed) / Math.max(1, veh.maxSpeed)) * (veh.type === 'scooter' ? 0.22 : 0.14);
  veh.mesh.rotation.z = THREE.MathUtils.lerp(veh.mesh.rotation.z, leanTarget, Math.min(1, dt * 8));

  const dx = veh.mesh.position.x - prevX;
  const dy = veh.mesh.position.y - prevY;
  const dz = veh.mesh.position.z - prevZ;

  // Keep player avatar seated on the vehicle
  chars.playerGroup.position.set(veh.mesh.position.x, veh.mesh.position.y + (veh.seatYOff || 0.9) - 0.62, veh.mesh.position.z);
  chars.playerGroup.rotation.y = yaw;

  if (isPlayer2Mode) {
    p2Pos.set(veh.mesh.position.x, veh.mesh.position.y + (veh.eyeYOff || 1.5), veh.mesh.position.z);
    camera.position.copy(p2Pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(p2Pitch, p2Yaw, 0);
  } else {
    controls.target.x += dx;
    controls.target.y += dy;
    controls.target.z += dz;
    camera.position.x += dx;
    camera.position.y += dy;
    camera.position.z += dz;
  }
}

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (isFanOn) {
    room.fanBlades.rotation.y += dt * 3.2;
  }

  if (isPlayer2Mode) {
    if (activeVehicle) {
      updateActiveVehicle(dt);
    } else {
      updatePlayer2(dt, elapsed);
    }
    // Subtle crosshair highlight when exact center (0, 0) aims at an interactive door/object
    if (!window._fpHoverT || elapsed - window._fpHoverT > 0.1) {
      window._fpHoverT = elapsed;
      raycaster.setFromCamera(CENTER_NDC, camera);
      const aimHits = raycaster.intersectObjects(room.interactables, true);
      const lockedOn = aimHits.length > 0 && aimHits[0].distance < 6.0;
      fpCrosshair.style.background = lockedOn
        ? 'linear-gradient(#38bdf8,#38bdf8) center/2px 16px no-repeat,linear-gradient(#38bdf8,#38bdf8) center/16px 2px no-repeat'
        : 'linear-gradient(#fff,#fff) center/2px 14px no-repeat,linear-gradient(#fff,#fff) center/14px 2px no-repeat';
      fpCrosshair.style.opacity = lockedOn ? '1' : '0.78';
    }
  } else {
    if (activeVehicle) {
      updateActiveVehicle(dt);
    }
    if (camTween) {
      camera.position.lerp(camTween.pos, 0.14);
      controls.target.lerp(camTween.target, 0.14);
      if (camera.position.distanceTo(camTween.pos) < 0.025) {
        camera.position.copy(camTween.pos);
        controls.target.copy(camTween.target);
        camTween = null;
      }
    }
    controls.update();
    // Anti-underground clamp: never allow the orbit camera to dip beneath ground/floor!
    const near10F =
      camera.position.x > -24 && camera.position.x < 34 &&
      camera.position.z > -24 && camera.position.z < 38 &&
      controls.target.y > -6.0;
    const minGroundY = near10F ? -0.15 : -27.15;
    if (camera.position.y < minGroundY) camera.position.y = minGroundY;
    if (controls.target.y < (near10F ? -0.5 : -27.8)) controls.target.y = near10F ? -0.5 : -27.8;

    // Performance boost in room-to-city transition & aerial view: disable live shadow-map rebuilds beyond 24m!
    const orbitDist = camera.position.distanceTo(controls.target);
    renderer.shadowMap.autoUpdate = orbitDist <= 75;
    window._lastOrbitDist = orbitDist;
  }

  // Pause heavy 3D rendering ONLY when interactive Phone/Computer iframe overlay is actually open (never during 3D pocket animation!)
  if (document.hidden || phoneOverlay?.classList.contains('open') || appModal?.classList.contains('open')) return;

  window._frameTick = (window._frameTick || 0) + 1;
  const distOut = isPlayer2Mode ? 0 : (window._lastOrbitDist || 0);
  updatePhonePocketAnim(dt);
  updateElevGlide(dt);
  // Throttle detailed indoor room & character animations when zoomed far out to city scale -> silky 60 FPS zoom!
  if (distOut <= 45) {
    room.update(dt);
    chars.update(dt, elapsed);
  } else if (distOut <= 130 && (window._frameTick % 3 === 0)) {
    room.update(dt * 3);
    chars.update(dt * 3, elapsed);
  }
  xmas.update(dt, elapsed, camera);
  neighborhood.update(dt, elapsed, camera);
  if (activePickupAnim) {
    activePickupAnim.t += dt;
    const u = Math.min(1, activePickupAnim.t / activePickupAnim.dur);
    const ease = 1 - Math.pow(1 - u, 3);
    activePickupAnim.obj.position.lerpVectors(activePickupAnim.startPos, activePickupAnim.endPos, ease);
    activePickupAnim.obj.position.y += Math.sin(u * Math.PI) * 0.12;
    activePickupAnim.obj.quaternion.slerpQuaternions(activePickupAnim.startQuat, activePickupAnim.endQuat, ease);
    activePickupAnim.obj.scale.lerpVectors(activePickupAnim.startScale, activePickupAnim.endScale, ease);
    if (u >= 1) activePickupAnim = null;
  }
  syncViewCube();
  renderer.render(scene, camera);
}

window.__roomDbg = { camera, controls, neighborhood, scene, clearTween: () => { camTween = null; } };
animate();


// ── Release / Immediately Restore Pointer Lock when opening/closing UI modals in FPV ──
function releasePointerLockForModal() {
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
  p2Keys.clear();
  p2Dragging = false;
}

function restoreFpvPointerLock() {
  if (
    isPlayer2Mode &&
    !isTouchDevice &&
    !p2IsDead &&
    !phoneOpen &&
    !appModal?.classList.contains('open') &&
    !guitarOverlay?.classList.contains('open') &&
    !switchOverlay?.classList.contains('open') &&
    !backpackOverlay?.classList.contains('open') &&
    !document.getElementById('piano-overlay')?.classList.contains('open')
  ) {
    try {
      const p = renderer.domElement.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }
}

document.getElementById('piano-close')?.addEventListener('click', () => {
  document.getElementById('piano-overlay')?.classList.remove('open');
  restoreFpvPointerLock();
});

// ── Universal ESC Handler (closes ANY open modal/overlay cleanly & restores FPV look immediately) ──
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const pianoOv = document.getElementById('piano-overlay');
  const switchOv = document.getElementById('switch-overlay');
  const consume = () => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };
  if (pianoOv?.classList.contains('open')) {
    pianoOv.classList.remove('open');
    restoreFpvPointerLock();
    consume();
    return;
  }
  if (guitarOverlay?.classList.contains('open')) {
    guitarOverlay.classList.remove('open');
    restoreFpvPointerLock();
    consume();
    return;
  }
  if (switchOv?.classList.contains('open')) {
    closeSwitch();
    consume();
    return;
  }
  if (appModal?.classList.contains('open')) {
    appModal.classList.remove('open');
    modalFrame.src = 'about:blank';
    restoreFpvPointerLock();
    consume();
    return;
  }
  if (phoneOpen) {
    closePhone();
    consume();
    return;
  }
  if (backpackOverlay?.classList.contains('open')) {
    closeBackpack();
    consume();
    return;
  }
  if (roomTitleMenu?.classList.contains('open')) {
    roomTitleMenu.classList.remove('open');
    restoreFpvPointerLock();
    consume();
    return;
  }
}, true);

// ── GarageBand-Style 6-String Chord & Fretboard UI (Zero Spotify Coupling) ──
(function initGarageBandGuitar() {
  const host = document.getElementById('guitar-notes');
  if (!host) return;
  const strings = [
    { name: 'e1', frets: [['E4', 329.63], ['F4', 349.23], ['G4', 392.00], ['A4', 440.00], ['B4', 493.88]] },
    { name: 'B2', frets: [['B3', 246.94], ['C4', 261.63], ['D4', 293.66], ['E4', 329.63], ['F#4', 369.99]] },
    { name: 'G3', frets: [['G3', 196.00], ['A3', 220.00], ['B3', 246.94], ['C4', 261.63], ['D4', 293.66]] },
    { name: 'D4', frets: [['D3', 146.83], ['E3', 164.81], ['F#3', 185.00], ['G3', 196.00], ['A3', 220.00]] },
    { name: 'A5', frets: [['A2', 110.00], ['B2', 123.47], ['C3', 130.81], ['D3', 146.83], ['E3', 164.81]] },
    { name: 'E6', frets: [['E2', 82.41], ['F2', 87.31], ['G2', 98.00], ['A2', 110.00], ['B2', 123.47]] }
  ];
  function pluckFreq(freq) {
    unlockAudio?.();
    playGuitarFreq(freq);
  }
  host.innerHTML = strings.map((s) => `
    <div class="gb-string-row">
      <div class="gb-str-label">${s.name}</div>
      ${s.frets.map(([lbl, hz]) => `<button type="button" class="gb-fret" data-hz="${hz}">${lbl}</button>`).join('')}
    </div>
  `).join('');
  host.querySelectorAll('.gb-fret').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      pluckFreq(Number(btn.dataset.hz));
      btn.classList.add('active');
      setTimeout(() => btn.classList.remove('active'), 160);
    });
  });
})();

// ── Playable Upright Piano Overlay (Unified Unlocked WebAudio Synth) ────────
(function initPlayablePiano() {
  const ov = document.getElementById('piano-overlay');
  const keysWrap = document.getElementById('piano-keys');
  document.getElementById('piano-close')?.addEventListener('click', () => ov?.classList.remove('open'));
  if (!keysWrap) return;
  const whites = [
    ['C4', 261.63], ['D4', 293.66], ['E4', 329.63], ['F4', 349.23],
    ['G4', 392.00], ['A4', 440.00], ['B4', 493.88],
    ['C5', 523.25], ['D5', 587.33], ['E5', 659.25], ['F5', 698.46], ['G5', 783.99]
  ];
  const blacks = [
    { label: 'C#', hz: 277.18, left: 5.4 }, { label: 'D#', hz: 311.13, left: 13.8 },
    { label: 'F#', hz: 369.99, left: 30.4 }, { label: 'G#', hz: 415.30, left: 38.8 }, { label: 'A#', hz: 466.16, left: 47.1 },
    { label: 'C#5', hz: 554.37, left: 63.8 }, { label: 'D#5', hz: 622.25, left: 72.1 },
    { label: 'F#5', hz: 739.99, left: 88.8 }
  ];
  function playPianoHz(hz) {
    unlockAudio?.();
    playPianoNote(hz);
  }
  keysWrap.innerHTML =
    whites.map(([l, hz]) => `<button type="button" class="p-white" data-hz="${hz}">${l}</button>`).join('') +
    `<div class="p-black-row">${blacks.map((b) => `<button type="button" class="p-black" style="left:${b.left}%" data-hz="${b.hz}">${b.label}</button>`).join('')}</div>`;
  keysWrap.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playPianoHz(Number(btn.dataset.hz));
      btn.classList.add('active');
      setTimeout(() => btn.classList.remove('active'), 180);
    });
  });
})();
