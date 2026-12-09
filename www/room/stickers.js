import * as THREE from 'three';

export function createStickerSystem(scene, stickerTargets, showInfo) {
  const placedStickers = [];
  let pendingTexture = null;
  let liftedSticker = null;
  let previewSticker = null; // Live preview mesh on surface before user confirms scale!
  let previewScale = 1.0;

  const modal = document.getElementById('crop-modal');
  const cropCanvas = document.getElementById('crop-canvas');
  const cropCtx = cropCanvas.getContext('2d');
  const zoomSlider = document.getElementById('crop-zoom');
  const shapeBtn = document.getElementById('crop-shape');
  const discardBtn = document.getElementById('btn-discard-sticker');

  // Floating Sticker Scale & Confirm Bar (hides bottom dock while active!)
  const stickerBar = document.createElement('div');
  stickerBar.id = 'sticker-confirm-bar';
  stickerBar.style.cssText =
    'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:920;display:none;align-items:center;gap:10px;' +
    'padding:10px 14px;border-radius:14px;background:rgba(15,23,42,0.94);border:1px solid rgba(245,197,66,0.6);' +
    'color:#f8fafc;font:600 13px/1.2 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,0.5);' +
    'backdrop-filter:blur(12px);white-space:nowrap;max-width:94vw;';
  stickerBar.innerHTML =
    '<span style="color:#fde047;">貼紙大小</span>' +
    '<input id="sticker-scale-slider" type="range" min="0.4" max="3.0" step="0.05" value="1.0" style="width:110px;accent-color:#f5c542;cursor:pointer;" />' +
    '<span id="sticker-scale-val" style="min-width:36px;text-align:right;font-size:12px;color:#cbd5e1;">1.0x</span>' +
    '<button id="sticker-confirm-btn" style="padding:6px 12px;border-radius:8px;border:none;background:#f5c542;color:#0f172a;font-weight:700;cursor:pointer;white-space:nowrap;">確認貼上</button>' +
    '<button id="sticker-cancel-btn" style="padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.22);background:transparent;color:#cbd5e1;cursor:pointer;white-space:nowrap;">取消</button>';
  document.body.appendChild(stickerBar);

  const scaleSliderEl = stickerBar.querySelector('#sticker-scale-slider');
  const scaleValEl = stickerBar.querySelector('#sticker-scale-val');

  function syncPlacementUiState() {
    const active = Boolean(liftedSticker || pendingTexture || previewSticker);
    if (discardBtn) discardBtn.classList.toggle('visible', Boolean(liftedSticker || pendingTexture) && !previewSticker);
    stickerBar.style.display = previewSticker ? 'flex' : 'none';
    document.body.classList.toggle('sticker-placing', active);
  }

  function clearPreviewSticker(disposeMesh = true) {
    if (!previewSticker) return;
    if (disposeMesh && previewSticker !== liftedSticker) {
      scene.remove(previewSticker);
      previewSticker.geometry?.dispose();
      previewSticker.material?.dispose();
    }
    previewSticker = null;
    syncPlacementUiState();
  }

  scaleSliderEl?.addEventListener('input', (e) => {
    e.stopPropagation();
    previewScale = parseFloat(e.target.value) || 1.0;
    if (scaleValEl) scaleValEl.textContent = `${previewScale.toFixed(1)}x`;
    if (previewSticker) {
      previewSticker.scale.setScalar(previewScale);
    }
  });

  stickerBar.querySelector('#sticker-confirm-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!previewSticker) return;
    previewSticker.material.opacity = 1;
    if (liftedSticker) {
      liftedSticker = null;
      previewSticker = null;
      syncPlacementUiState();
      showInfo('貼紙已重新貼上！', '長按任何貼紙 0.5 秒可再次撕起移位或丟棄。');
    } else {
      placedStickers.push(previewSticker);
      previewSticker = null;
      pendingTexture = null;
      syncPlacementUiState();
      showInfo('貼紙已貼上！', '長按貼紙 0.5 秒即可撕起來換位置或丟棄。');
    }
  });

  stickerBar.querySelector('#sticker-cancel-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (liftedSticker && previewSticker === liftedSticker) {
      liftedSticker.material.opacity = 1;
      liftedSticker = null;
      previewSticker = null;
      syncPlacementUiState();
      showInfo('已取消移動貼紙', '貼紙保留在原本的位置。');
      return;
    }
    clearPreviewSticker(true);
    if (pendingTexture) {
      pendingTexture.dispose();
      pendingTexture = null;
    }
    syncPlacementUiState();
    showInfo('已取消貼上貼紙', '你可以隨時再重新選擇貼紙。');
  });

  if (discardBtn) {
    discardBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (liftedSticker) {
        scene.remove(liftedSticker);
        const idx = placedStickers.indexOf(liftedSticker);
        if (idx >= 0) placedStickers.splice(idx, 1);
        liftedSticker.geometry?.dispose();
        liftedSticker.material?.dispose();
        liftedSticker = null;
      }
      clearPreviewSticker(true);
      if (pendingTexture) {
        pendingTexture.dispose();
        pendingTexture = null;
      }
      syncPlacementUiState();
      showInfo('已丟棄貼紙', '貼紙已從房間移除。');
    });
  }

  let sourceImg = null;
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;
  let isCircle = false;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  function drawCropPreview() {
    if (!sourceImg) return;
    const size = cropCanvas.width;
    cropCtx.clearRect(0, 0, size, size);
    cropCtx.save();
    if (isCircle) {
      cropCtx.beginPath();
      cropCtx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
      cropCtx.clip();
    }
    const baseScale = Math.max(size / sourceImg.width, size / sourceImg.height) * scale;
    const dw = sourceImg.width * baseScale;
    const dh = sourceImg.height * baseScale;
    cropCtx.drawImage(sourceImg, (size - dw) / 2 + offsetX, (size - dh) / 2 + offsetY, dw, dh);
    cropCtx.restore();

    cropCtx.strokeStyle = 'rgba(245, 197, 66, 0.85)';
    cropCtx.lineWidth = 3;
    if (isCircle) {
      cropCtx.beginPath();
      cropCtx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
      cropCtx.stroke();
    } else {
      cropCtx.strokeRect(2, 2, size - 4, size - 4);
    }
  }

  cropCanvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    offsetX += e.clientX - lastX;
    offsetY += e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    drawCropPreview();
  });
  window.addEventListener('pointerup', () => (dragging = false));

  zoomSlider.addEventListener('input', () => {
    scale = parseFloat(zoomSlider.value);
    drawCropPreview();
  });

  shapeBtn.addEventListener('click', () => {
    isCircle = !isCircle;
    shapeBtn.textContent = isCircle ? '圓形裁切' : '方形裁切';
    drawCropPreview();
  });

  document.getElementById('crop-cancel').addEventListener('click', () => {
    modal.classList.remove('open');
  });

  document.getElementById('crop-confirm').addEventListener('click', () => {
    const outCanvas = document.createElement('canvas');
    outCanvas.width = 256;
    outCanvas.height = 256;
    const oCtx = outCanvas.getContext('2d');
    if (isCircle) {
      oCtx.beginPath();
      oCtx.arc(128, 128, 124, 0, Math.PI * 2);
      oCtx.clip();
    }
    oCtx.drawImage(cropCanvas, 0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(outCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    pendingTexture = tex;
    previewScale = 1.0;
    if (scaleSliderEl) scaleSliderEl.value = '1.0';
    if (scaleValEl) scaleValEl.textContent = '1.0x';
    modal.classList.remove('open');
    syncPlacementUiState();
    showInfo('請點擊牆面或家具預覽貼紙位置', '點擊表面後可用下方滑桿調整縮放大小，滿意再按「確認貼上」！');
  });

  function openCropper(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      sourceImg = img;
      offsetX = 0;
      offsetY = 0;
      scale = 1;
      zoomSlider.value = '1';
      modal.classList.add('open');
      drawCropPreview();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function placeStickerAtHit(hit) {
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize() : new THREE.Vector3(0, 0, 1);
    const pos = hit.point.clone().addScaledVector(normal, 0.008);

    if (liftedSticker) {
      liftedSticker.position.copy(pos);
      liftedSticker.lookAt(pos.clone().add(normal));
      previewSticker = liftedSticker;
      previewScale = liftedSticker.scale.x || 1.0;
      if (scaleSliderEl) scaleSliderEl.value = String(previewScale);
      if (scaleValEl) scaleValEl.textContent = `${previewScale.toFixed(1)}x`;
      syncPlacementUiState();
      showInfo('調整貼紙大小並確認', '拖動下方縮放滑桿調整大小，點其他位置可移動，按「確認貼上」完成！');
      return true;
    }

    if (pendingTexture) {
      if (!previewSticker) {
        const mat = new THREE.MeshBasicMaterial({
          map: pendingTexture,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        previewSticker = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), mat);
        previewSticker.scale.setScalar(previewScale);
        scene.add(previewSticker);
      }
      previewSticker.position.copy(pos);
      previewSticker.lookAt(pos.clone().add(normal));
      syncPlacementUiState();
      showInfo('調整貼紙大小並確認', '拖動下方縮放滑桿調整大小，點其他表面可換位置，按「確認貼上」完成！');
      return true;
    }
    return false;
  }

  function tryLiftSticker(raycaster) {
    const hits = raycaster.intersectObjects(placedStickers, false);
    if (hits.length > 0) {
      liftedSticker = hits[0].object;
      liftedSticker.material.opacity = 0.55;
      previewSticker = null;
      syncPlacementUiState();
      showInfo('已撕起貼紙！', '點擊新牆面重新貼上並調整大小，或按「丟棄貼紙」刪除。');
      return true;
    }
    return false;
  }

  function hasActivePlacement() {
    return Boolean(pendingTexture || liftedSticker || previewSticker);
  }

  return {
    openCropper,
    placeStickerAtHit,
    tryLiftSticker,
    hasActivePlacement,
    stickerTargets
  };
}
