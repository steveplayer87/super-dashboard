import * as THREE from 'three';

export function createStickerSystem(scene, stickerTargets, showInfo) {
  const placedStickers = [];
  let pendingTexture = null;
  let liftedSticker = null;

  const modal = document.getElementById('crop-modal');
  const cropCanvas = document.getElementById('crop-canvas');
  const cropCtx = cropCanvas.getContext('2d');
  const zoomSlider = document.getElementById('crop-zoom');
  const shapeBtn = document.getElementById('crop-shape');
  const discardBtn = document.getElementById('btn-discard-sticker');

  function syncDiscardBtn() {
    if (!discardBtn) return;
    discardBtn.classList.toggle('visible', Boolean(liftedSticker || pendingTexture));
  }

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
      if (pendingTexture) {
        pendingTexture.dispose();
        pendingTexture = null;
      }
      syncDiscardBtn();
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
    modal.classList.remove('open');
    syncDiscardBtn();
    showInfo('請點擊房間任意位置貼上貼紙', '支援牆壁、書桌與櫃子邊緣浮貼！貼好後長按可撕起移位或丟棄。');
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
      liftedSticker.material.opacity = 1;
      liftedSticker = null;
      syncDiscardBtn();
      showInfo('貼紙已重新貼上！', '長按任何貼紙 0.5 秒可再次撕起移位或丟棄。');
      return true;
    }

    if (pendingTexture) {
      const mat = new THREE.MeshBasicMaterial({
        map: pendingTexture,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), mat);
      mesh.position.copy(pos);
      mesh.lookAt(pos.clone().add(normal));
      scene.add(mesh);
      placedStickers.push(mesh);
      pendingTexture = null;
      syncDiscardBtn();
      showInfo('貼紙已貼上！', '長按貼紙 0.5 秒即可撕起來換位置或丟棄。');
      return true;
    }
    return false;
  }

  function tryLiftSticker(raycaster) {
    const hits = raycaster.intersectObjects(placedStickers, false);
    if (hits.length > 0) {
      liftedSticker = hits[0].object;
      liftedSticker.material.opacity = 0.55;
      syncDiscardBtn();
      showInfo('已撕起貼紙！', '點擊新牆面重新貼上，或按下方「丟棄貼紙」按鈕刪除。');
      return true;
    }
    return false;
  }

  function hasActivePlacement() {
    return Boolean(pendingTexture || liftedSticker);
  }

  return {
    openCropper,
    placeStickerAtHit,
    tryLiftSticker,
    hasActivePlacement,
    stickerTargets
  };
}
