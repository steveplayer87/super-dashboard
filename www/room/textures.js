import * as THREE from 'three';

const loader = new THREE.TextureLoader();

export function loadImageTexture(path, repeatX = 1, repeatY = 1) {
  const tex = loader.load(path);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

function makeCanvasTex(width, height, drawFn, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

export function createRoomTextures() {
  const floorTileTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f2f1ed';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d8d5ce';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.025)';
    for (let i = 0; i < 160; i++) {
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  }, 6, 7);

  // Interlocking Brown Foam Puzzle Mat Texture (with real puzzle tooth joints!)
  const foamPuzzleTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#82624c';
    ctx.fillRect(0, 0, w, h);
    const cols = 3, rows = 4;
    const cw = w / cols, ch = h / rows;
    ctx.strokeStyle = '#3f2a1d';
    ctx.lineWidth = 3;

    const drawToothLine = (x1, y1, x2, y2, horizontal) => {
      const steps = 6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 0.35) / steps;
        const t2 = (i + 0.65) / steps;
        const t3 = (i + 1) / steps;
        const dir = i % 2 === 0 ? 1 : -1;
        const tab = 8 * dir;
        if (horizontal) {
          const lx0 = x1 + (x2 - x1) * t0;
          const lx1 = x1 + (x2 - x1) * t1;
          const lx2 = x1 + (x2 - x1) * t2;
          const lx3 = x1 + (x2 - x1) * t3;
          ctx.lineTo(lx1, y1);
          ctx.lineTo(lx1, y1 + tab);
          ctx.lineTo(lx2, y1 + tab);
          ctx.lineTo(lx2, y1);
          ctx.lineTo(lx3, y1);
        } else {
          const ly1 = y1 + (y2 - y1) * t1;
          const ly2 = y1 + (y2 - y1) * t2;
          const ly3 = y1 + (y2 - y1) * t3;
          ctx.lineTo(x1, ly1);
          ctx.lineTo(x1 + tab, ly1);
          ctx.lineTo(x1 + tab, ly2);
          ctx.lineTo(x1, ly2);
          ctx.lineTo(x1, ly3);
        }
      }
      ctx.stroke();
    };

    for (let r = 1; r < rows; r++) drawToothLine(0, r * ch, w, r * ch, true);
    for (let c = 1; c < cols; c++) drawToothLine(c * cw, 0, c * cw, h, false);
    ctx.strokeRect(2, 2, w - 4, h - 4);
  });

  const woodTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c89d6c';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(138, 92, 46, 0.14)' : 'rgba(235, 200, 155, 0.14)';
      ctx.lineWidth = 2 + Math.random() * 4;
      const y = (i / 90) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.33, y + (Math.random() - 0.5) * 14, w * 0.66, y + (Math.random() - 0.5) * 14, w, y);
      ctx.stroke();
    }
  });

  const tatamiTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b4a977';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, y, w, 2);
    }
    ctx.strokeStyle = '#5c6b45';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
  }, 2, 1);

  const alcoveWallTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#b9b09f';
    ctx.fillRect(0, 0, w, h);
    const cols = 4, rows = 4;
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const shade = 175 + Math.floor(Math.random() * 18);
        ctx.fillStyle = `rgb(${shade}, ${shade - 8}, ${shade - 22})`;
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
      }
    }
  }, 2, 2);

  const cartoonRugTex = makeCanvasTex(512, 320, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f8f7f2';
    ctx.strokeStyle = '#2c2c2c';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.52, w * 0.44, h * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w * 0.24, h * 0.26, 22, 0, Math.PI * 2);
    ctx.arc(w * 0.36, h * 0.22, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2c2c2c';
    ctx.beginPath();
    ctx.arc(w * 0.26, h * 0.46, 5, 0, Math.PI * 2);
    ctx.arc(w * 0.34, h * 0.44, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f3a6a6';
    ctx.beginPath();
    ctx.ellipse(w * 0.23, h * 0.52, 8, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(w * 0.37, h * 0.5, 8, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(w * 0.54, h * 0.6);
    ctx.rotate(-0.2);
    ctx.fillStyle = '#89a78c';
    ctx.strokeStyle = '#2c2c2c';
    ctx.lineWidth = 6;
    ctx.fillRect(-38, -36, 76, 72);
    ctx.strokeRect(-38, -36, 76, 72);
    ctx.fillStyle = '#f5d491';
    ctx.beginPath();
    ctx.arc(-14, -42, 12, 0, Math.PI * 2);
    ctx.arc(8, -46, 13, 0, Math.PI * 2);
    ctx.arc(24, -38, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  const sealTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#dde4ea';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7e8b99';
    for (let i = 0; i < 48; i++) {
      const r = 3 + Math.random() * 6;
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  const limeTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2;
    ctx.fillStyle = '#73b848';
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f3f7e8';
    ctx.beginPath();
    ctx.arc(cx, cy, 112, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a4d96c';
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2 + 0.08;
      const a1 = ((i + 1) / 8) * Math.PI * 2 - 0.08;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, 100, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
  });

  // Taiwanese Red Mesh Laundry Basket Texture
  const redMeshTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d63333';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-out';
    for (let y = 18; y < h - 18; y += 22) {
      for (let x = 18; x < w - 18; x += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  });

  const curtainTex = loadImageTexture('./assets/textures/curtain_clean.jpg');
  const wallCollageTex = loadImageTexture('./assets/textures/wall_collage_tex.jpg');
  const gooseAvatarTex = loadImageTexture('./assets/goose_avatar.jpg');
  const outsideWallTex = loadImageTexture('./assets/textures/outside_wall.jpg');
  const outerWallTileTex = loadImageTexture('./assets/textures/outer_wall_tile.jpg');
  outerWallTileTex.wrapS = THREE.RepeatWrapping;
  outerWallTileTex.wrapT = THREE.RepeatWrapping;
  outerWallTileTex.anisotropy = 8;
  const deskShelvesTex = loadImageTexture('./assets/textures/desk_shelves_real.jpg');
  // Reference-photo textures use the same image loader and color-space handling as the wall poster.
  const displayCabinetTex = loadImageTexture('./assets/textures/display_cabinet_real.jpg');
  const dragonTex = loadImageTexture('./assets/textures/dragon_plush_cutout.png');
  const clothesTextures = [
    loadImageTexture('./assets/clothes/cloth1.png'),
    loadImageTexture('./assets/clothes/cloth2.png'),
    loadImageTexture('./assets/clothes/cloth3.png'),
    loadImageTexture('./assets/clothes/cloth4.png')
  ];

  // Printed LEGO / Star Wars Collector Box Textures
  const drawLegoBadge = (ctx, x, y, s) => {
    ctx.fillStyle = '#d01012';
    ctx.fillRect(x, y, s, s);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.5, s * 0.06);
    ctx.strokeRect(x + 2, y + 2, s - 4, s - 4);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(s * 0.34)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LEGO', x + s / 2, y + s / 2 + 1);
  };

  const legoStarWarsTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0b1020');
    grad.addColorStop(1, '#1e293b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Stars
    ctx.fillStyle = '#e2e8f0';
    for (let i = 0; i < 45; i++) {
      ctx.fillRect((i * 53) % w, (i * 97) % h, 2, 2);
    }
    // Top stripe & badge
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, 52);
    drawLegoBadge(ctx, 12, 10, 34);
    ctx.fillStyle = '#facc15';
    ctx.font = '900 22px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STAR WARS', 58, 35);
    // Spaceship silhouette
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.ellipse(135, 142, 68, 44, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(135, 142, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(62, 134, 24, 10);
    // Bottom 18+ collector band
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, h - 38, w, 38);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('18+  75375', 14, h - 14);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, h - 41, w, 3);
  });

  const legoBlueBoxTex = makeCanvasTex(256, 192, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1d4ed8');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    drawLegoBadge(ctx, 12, 12, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 18px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STAR WARS', 56, 36);
    // Fighter graphic
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(64, 88, 130, 14);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(92, 84, 58, 22);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(156, 86, 22, 12);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('9+  75301', 14, h - 14);
  });

  const legoClassicTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, w, 46);
    drawLegoBadge(ctx, 10, 6, 34);
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 18px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CREATOR', 54, 30);
    // Brick stack illustration
    [
      { x: 52, y: 120, bw: 70, bh: 38, c: '#f59e0b' },
      { x: 124, y: 120, bw: 70, bh: 38, c: '#10b981' },
      { x: 86, y: 80, bw: 74, bh: 38, c: '#3b82f6' }
    ].forEach((b) => {
      ctx.fillStyle = b.c;
      ctx.fillRect(b.x, b.y, b.bw, b.bh);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.strokeRect(b.x, b.y, b.bw, b.bh);
    });
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('10277  COLLECTOR', 14, h - 16);
  });

  // Elevator Lobby Wall Texture (matches IMG_5197.MOV: cream plaster upper wall + warm beige stone wainscoting + dark brown trim rail)
  const elevLobbyWallTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    // Upper cream plaster wall
    ctx.fillStyle = '#f2ece0';
    ctx.fillRect(0, 0, w, h * 0.64);
    ctx.fillStyle = 'rgba(180,165,140,0.06)';
    for (let i = 0; i < 220; i++) ctx.fillRect(Math.random() * w, Math.random() * h * 0.64, 3, 2);
    // Horizontal dark brown stone/wood chair rail trim
    ctx.fillStyle = '#6f4c36';
    ctx.fillRect(0, h * 0.64, w, h * 0.045);
    ctx.fillStyle = '#4e3322';
    ctx.fillRect(0, h * 0.68, w, 4);
    // Lower beige/tan marble wainscoting tiles
    ctx.fillStyle = '#d8c7af';
    ctx.fillRect(0, h * 0.685, w, h * 0.275);
    ctx.strokeStyle = 'rgba(120,100,80,0.22)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, h * 0.685); ctx.lineTo(x, h * 0.96); ctx.stroke();
    }
    // Subtle marble veining on lower wainscoting
    ctx.strokeStyle = 'rgba(255,250,240,0.25)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 12; i++) {
      const y0 = h * 0.7 + Math.random() * h * 0.22;
      ctx.beginPath(); ctx.moveTo(0, y0); ctx.bezierCurveTo(w * 0.35, y0 - 12, w * 0.7, y0 + 12, w, y0 - 4); ctx.stroke();
    }
    // Dark baseboard
    ctx.fillStyle = '#3b332d';
    ctx.fillRect(0, h * 0.96, w, h * 0.04);
  });

  // Beige & Black Marble Floor Texture (matches IMG_5197.MOV lobby & elevator cabin floor)
  const elevMarbleFloorTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    // Cream-beige marble base
    ctx.fillStyle = '#ede6d8';
    ctx.fillRect(0, 0, w, h);
    // Subtle beige marble veins
    for (let i = 0; i < 24; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(185,170,148,0.28)' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1 + Math.random() * 2.5;
      const y = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (Math.random() - 0.5) * 40, w * 0.7, y + (Math.random() - 0.5) * 40, w, y + (Math.random() - 0.5) * 20);
      ctx.stroke();
    }
    // Tile grout lines (2x2 large marble slabs)
    ctx.strokeStyle = '#c9bfb0';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
    ctx.stroke();
    // Bold charcoal-black marble border/inlay strip matching reference lobby
    ctx.fillStyle = '#25282e';
    ctx.fillRect(0, h * 0.42, w, h * 0.16);
    ctx.fillRect(w * 0.42, 0, w * 0.16, h);
    // Subtle light quartz veins inside black marble strips
    ctx.strokeStyle = 'rgba(220,225,235,0.18)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, h * 0.44 + i * 9);
      ctx.lineTo(w, h * 0.46 + ((i * 13) % 60));
      ctx.stroke();
    }
  }, 2, 2);

  return {
    floorTileTex,
    foamPuzzleTex,
    woodTex,
    tatamiTex,
    alcoveWallTex,
    cartoonRugTex,
    sealTex,
    limeTex,
    redMeshTex,
    curtainTex,
    wallCollageTex,
    gooseAvatarTex,
    outsideWallTex,
    outerWallTileTex,
    deskShelvesTex,
    displayCabinetTex,
    dragonTex,
    clothesTextures,
    legoStarWarsTex,
    legoBlueBoxTex,
    legoClassicTex,
    elevLobbyWallTex,
    elevMarbleFloorTex
  };
}
