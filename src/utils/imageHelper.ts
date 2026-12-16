import { CARD_DIMENSIONS } from '../defaults';
import { CardTemplateConfig, StudentRecord } from '../types';

export async function compressImageFile(
  file: File,
  maxDimension = 640,
  outputType: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.86
): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please upload a PNG, JPG, or WebP image.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Image file must be smaller than 10 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await loadImage(dataUrl);
  const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const targetW = Math.max(1, Math.round(img.width * ratio));
  const targetH = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable.');
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return canvas.toDataURL(outputType, quality);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function getQrBits(seedText: string, size = 13): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const placeFinder = (ox: number, oy: number) => {
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const border = x === 0 || x === 4 || y === 0 || y === 4;
        const center = x === 2 && y === 2;
        grid[oy + y][ox + x] = border || center;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(size - 5, 0);
  placeFinder(0, size - 5);

  let state = hash >>> 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inTL = x < 6 && y < 6;
      const inTR = x >= size - 6 && y < 6;
      const inBL = x < 6 && y >= size - 6;
      if (inTL || inTR || inBL) continue;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      grid[y][x] = (state & 1) === 1;
    }
  }
  return grid;
}

export async function renderCardToPngDataUrl(
  template: CardTemplateConfig,
  student: StudentRecord
): Promise<string> {
  const dim = CARD_DIMENSIONS[template.sizePreset];
  const scale = 3; // 300+ DPI crisp export
  const W = dim.width;
  const H = dim.height;

  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.scale(scale, scale);

  // Clip rounded card
  ctx.save();
  drawRoundedRect(ctx, 0, 0, W, H, template.background.cornerRadius);
  ctx.clip();

  // 1. Background base
  if (template.background.mode === 'gradient') {
    const rad = (template.background.gradientAngle * Math.PI) / 180;
    const x1 = W / 2 - (Math.cos(rad) * W) / 2;
    const y1 = H / 2 - (Math.sin(rad) * H) / 2;
    const x2 = W / 2 + (Math.cos(rad) * W) / 2;
    const y2 = H / 2 + (Math.sin(rad) * H) / 2;
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, template.background.gradientStart);
    grad.addColorStop(1, template.background.gradientEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = template.background.solidColor;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Background Image (with subtle zoom so studio paper edges crop cleanly)
  if (template.background.mode === 'image' && template.background.imageUrl) {
    try {
      const bgImg = await loadImage(template.background.imageUrl);
      ctx.save();
      ctx.globalAlpha = template.background.imageOpacity;
      const isPresetStudioPaper = template.background.imageUrl.includes('/src/assets/images/card_bg_');
      const zoom = isPresetStudioPaper ? 1.24 : 1.0;
      const imgAspect = bgImg.width / bgImg.height;
      const cardAspect = W / H;
      let drawW = W * zoom;
      let drawH = H * zoom;
      if (imgAspect > cardAspect) {
        drawH = H * zoom;
        drawW = drawH * imgAspect;
      } else {
        drawW = W * zoom;
        drawH = drawW / imgAspect;
      }
      ctx.drawImage(bgImg, (W - drawW) / 2, (H - drawH) / 2, drawW, drawH);
      ctx.restore();
    } catch {
      // Fallback gracefully to solid color
    }
  }

  // Overlay tint
  if (template.background.overlayOpacity > 0) {
    ctx.save();
    ctx.globalAlpha = template.background.overlayOpacity;
    ctx.fillStyle = template.background.overlayColor;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 3. Security pattern
  if (template.background.pattern !== 'none' && template.background.patternOpacity > 0) {
    ctx.save();
    ctx.globalAlpha = template.background.patternOpacity;
    ctx.strokeStyle = '#64748B';
    ctx.fillStyle = '#64748B';
    ctx.lineWidth = 0.7;
    if (template.background.pattern === 'grid') {
      for (let x = 0; x < W; x += 18) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += 18) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
    } else if (template.background.pattern === 'diagonal') {
      for (let i = -H; i < W + H; i += 14) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + H, H);
        ctx.stroke();
      }
    } else if (template.background.pattern === 'dots') {
      for (let y = 10; y < H; y += 16) {
        for (let x = 10; x < W; x += 16) {
          ctx.beginPath();
          ctx.arc(x, y, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (template.background.pattern === 'guilloche' || template.background.pattern === 'waves') {
      const amp = template.background.pattern === 'waves' ? 7 : 5;
      const freq = template.background.pattern === 'waves' ? 3 : 4;
      const stepY = template.background.pattern === 'waves' ? 16 : 22;
      for (let y = 16; y < H; y += stepY) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 4) {
          const wave = Math.sin((x / W) * Math.PI * freq) * amp;
          if (x === 0) ctx.moveTo(x, y + wave);
          else ctx.lineTo(x, y + wave);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 4. Watermark Copyright (if placement === 'watermark')
  if (template.copyright.enabled && template.copyright.placement === 'watermark') {
    ctx.save();
    ctx.globalAlpha = Math.min(0.28, template.copyright.opacity);
    ctx.fillStyle = template.copyright.color;
    ctx.font = `600 ${Math.max(8, template.copyright.fontSize + 1)}px "Plus Jakarta Sans", sans-serif`;
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 6);
    ctx.textAlign = 'center';
    for (let y = -H; y <= H; y += 64) {
      ctx.fillText(template.copyright.text, 0, y);
    }
    ctx.restore();
  }

  const isLandscape = template.sizePreset === 'cr80_landscape';
  const headerH = template.header.visible ? (isLandscape ? Math.min(68, template.header.height) : template.header.height) : 0;
  const footerH = template.footer.visible ? (isLandscape ? Math.min(44, template.footer.height) : template.footer.height) : 0;

  // 5. Header
  if (template.header.visible) {
    ctx.fillStyle = template.header.bgColor;
    ctx.fillRect(0, 0, W, headerH);
    ctx.fillStyle = template.header.accentBorderColor;
    ctx.fillRect(0, headerH - 3, W, 3);

    const padX = 14;
    let logoImg: HTMLImageElement | null = null;
    if (template.elements.schoolLogo.visible && template.header.logoUrl) {
      try {
        logoImg = await loadImage(template.header.logoUrl);
      } catch {
        logoImg = null;
      }
    }

    const logoSz = isLandscape ? Math.min(36, template.header.logoSize) : template.header.logoSize;
    const logoAlign = template.header.logoAlign;
    let textStartX = padX;
    let textWidth = W - padX * 2;

    if (logoImg) {
      const ly = (headerH - 3 - logoSz) / 2;
      let lx = padX;
      if (logoAlign === 'right') {
        lx = W - padX - logoSz;
        textWidth = W - padX * 2 - logoSz - 10;
      } else if (logoAlign === 'center') {
        lx = (W - logoSz) / 2;
      } else {
        textStartX = padX + logoSz + 10;
        textWidth = W - textStartX - padX;
      }
      ctx.save();
      drawRoundedRect(ctx, lx, ly, logoSz, logoSz, 6);
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(lx, ly, logoSz, logoSz);
      ctx.drawImage(logoImg, lx, ly, logoSz, logoSz);
      ctx.restore();
    }

    const drawStyledText = (
      text: string,
      styleKey: keyof CardTemplateConfig['elements'],
      boxX: number,
      boxY: number,
      boxW: number
    ) => {
      const st = template.elements?.[styleKey];
      if (!st || !st.visible || !text) return;
      const content = st.uppercase ? text.toUpperCase() : text;
      ctx.save();
      ctx.font = `${st.italic ? 'italic ' : ''}${st.fontWeight} ${st.fontSize}px ${st.fontFamily}`;
      ctx.fillStyle = st.color;
      ctx.textBaseline = 'top';
      let drawX = boxX + st.offsetX;
      if (st.align === 'center') {
        ctx.textAlign = 'center';
        drawX = boxX + boxW / 2 + st.offsetX;
      } else if (st.align === 'right') {
        ctx.textAlign = 'right';
        drawX = boxX + boxW + st.offsetX;
      } else {
        ctx.textAlign = 'left';
      }
      ctx.fillText(content, drawX, boxY + st.offsetY, boxW);
      if (st.underline) {
        const metrics = ctx.measureText(content);
        const lineW = Math.min(metrics.width, boxW);
        let ux = drawX;
        if (st.align === 'center') ux = drawX - lineW / 2;
        if (st.align === 'right') ux = drawX - lineW;
        ctx.fillRect(ux, boxY + st.offsetY + st.fontSize + 1, lineW, 1);
      }
      ctx.restore();
    };

    const titleY = logoImg && logoAlign === 'center' ? headerH - 28 : (headerH - 3) / 2 - 14;
    drawStyledText(template.header.title, 'headerTitle', textStartX, Math.max(8, titleY), textWidth);
    drawStyledText(
      template.header.subtitle,
      'headerSubtitle',
      textStartX,
      Math.max(26, titleY + template.elements.headerTitle.fontSize + 4),
      textWidth
    );
  }

  // 6. Body Content
  const bodyTop = headerH + 12;
  const bodyBottom = H - footerH - 10;

  const isRtl = template.language === 'ar';

  const drawTextRow = (
    label: string,
    val: string,
    styleKey: keyof CardTemplateConfig['elements'],
    x: number,
    y: number,
    w: number
  ): number => {
    const st = template.elements?.[styleKey];
    if (!st || !st.visible || !val) return y;
    const prefix = template.showFieldLabels && label ? `${label}: ` : '';
    const full = st.uppercase ? `${prefix}${val}`.toUpperCase() : `${prefix}${val}`;
    ctx.save();
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.font = `${st.italic ? 'italic ' : ''}${st.fontWeight} ${st.fontSize}px ${st.fontFamily}`;
    ctx.fillStyle = st.color;
    ctx.textBaseline = 'top';
    const effectiveAlign = isRtl && st.align === 'left' ? 'right' : st.align;
    let dx = x + st.offsetX;
    if (effectiveAlign === 'center') {
      ctx.textAlign = 'center';
      dx = x + w / 2 + st.offsetX;
    } else if (effectiveAlign === 'right') {
      ctx.textAlign = 'right';
      dx = x + w + st.offsetX;
    } else {
      ctx.textAlign = 'left';
    }
    ctx.fillText(full, dx, y + st.offsetY, w);
    if (st.underline) {
      const tw = Math.min(ctx.measureText(full).width, w);
      let ux = dx;
      if (effectiveAlign === 'center') ux = dx - tw / 2;
      if (effectiveAlign === 'right') ux = dx - tw;
      ctx.fillRect(ux, y + st.offsetY + st.fontSize + 1, tw, 1);
    }
    ctx.restore();
    return y + st.fontSize + 6;
  };

  const drawPhotoAt = async (px: number, py: number, pw: number, ph: number) => {
    ctx.save();
    const r =
      template.photo.shape === 'circle'
        ? Math.min(pw, ph) / 2
        : template.photo.shape === 'rounded'
          ? 10
          : 2;
    drawRoundedRect(ctx, px, py, pw, ph, r);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();
    ctx.clip();

    if (student.photoUrl) {
      try {
        const pImg = await loadImage(student.photoUrl);
        const ratio = Math.max(pw / pImg.width, ph / pImg.height);
        const dw = pImg.width * ratio;
        const dh = pImg.height * ratio;
        ctx.drawImage(pImg, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
      } catch {
        // placeholder
      }
    } else {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = '#64748B';
      ctx.font = '600 18px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const initials = student.fullName
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();
      ctx.fillText(initials || 'ID', px + pw / 2, py + ph / 2);
    }
    ctx.restore();

    if (template.photo.borderWidth > 0) {
      ctx.save();
      drawRoundedRect(ctx, px, py, pw, ph, r);
      ctx.strokeStyle = template.photo.borderColor;
      ctx.lineWidth = template.photo.borderWidth;
      ctx.stroke();
      ctx.restore();
    }
  };

  const drawQrAt = (qx: number, qy: number, qSize: number) => {
    const bits = getQrBits(`${student.rollNumber}|${student.fullName}|${template.header.title}`, 13);
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, qx - 3, qy - 3, qSize + 6, qSize + 6, 4);
    ctx.fill();
    const cell = qSize / bits.length;
    ctx.fillStyle = '#0F172A';
    for (let y = 0; y < bits.length; y++) {
      for (let x = 0; x < bits.length; x++) {
        if (bits[y][x]) {
          ctx.fillRect(qx + x * cell, qy + y * cell, cell + 0.2, cell + 0.2);
        }
      }
    }
    ctx.restore();
  };

  if (isLandscape) {
    const padX = 16;
    const pw = Math.min(96, template.photo.width);
    const ph = Math.min(116, template.photo.height);
    const photoX = template.photo.align === 'right' ? W - padX - pw : padX;
    const infoX = template.photo.align === 'right' ? padX : padX + pw + 16;
    const infoW = W - padX * 2 - pw - 16 - (template.qrCode.visible ? template.qrCode.size + 10 : 0);

    if (template.elements.studentPhoto.visible) {
      await drawPhotoAt(photoX, bodyTop + 4, pw, ph);
    }

    let cy = bodyTop;
    cy = drawTextRow('', student.fullName, 'studentName', infoX, cy, infoW);
    cy = drawTextRow(template.fieldLabels.className, student.className, 'className', infoX, cy, infoW);
    cy = drawTextRow(template.fieldLabels.rollNumber, student.rollNumber, 'rollNumber', infoX, cy, infoW);
    cy = drawTextRow(template.fieldLabels.fatherName, student.fatherName, 'fatherName', infoX, cy, infoW);
    cy = drawTextRow(template.fieldLabels.motherName, student.motherName, 'motherName', infoX, cy, infoW);
    cy = drawTextRow(template.fieldLabels.dob, student.dob, 'dob', infoX, cy, infoW);
    cy = drawTextRow(template.fieldLabels.bloodGroup, student.bloodGroup, 'bloodGroup', infoX, cy, infoW);
    cy = drawTextRow(template.fieldLabels.phone, student.phone, 'phone', infoX, cy, infoW);
    drawTextRow(template.fieldLabels.address, student.address, 'address', infoX, cy, infoW);

    if (template.qrCode.visible && template.elements.qrCode.visible) {
      const qs = Math.min(54, template.qrCode.size);
      drawQrAt(W - padX - qs, bodyBottom - qs - 4, qs);
    }
  } else {
    const padX = 18;
    const pw = template.photo.width;
    const ph = template.photo.height;
    let px = (W - pw) / 2;
    if (template.photo.align === 'left') px = padX;
    if (template.photo.align === 'right') px = W - padX - pw;

    let cy = bodyTop;
    if (template.elements.studentPhoto.visible) {
      await drawPhotoAt(px, cy, pw, ph);
      cy += ph + 10;
    }

    cy = drawTextRow('', student.fullName, 'studentName', padX, cy, W - padX * 2);
    cy = drawTextRow(template.fieldLabels.className, student.className, 'className', padX, cy, W - padX * 2);
    cy = drawTextRow(template.fieldLabels.rollNumber, student.rollNumber, 'rollNumber', padX, cy, W - padX * 2);
    cy += 3;

    const detailsW =
      template.qrCode.visible && template.elements.qrCode.visible
        ? W - padX * 2 - template.qrCode.size - 12
        : W - padX * 2;
    const detailsX =
      template.qrCode.visible && template.elements.qrCode.visible && template.qrCode.align === 'left'
        ? padX + template.qrCode.size + 12
        : padX;
    const detailStartY = cy;

    cy = drawTextRow(template.fieldLabels.fatherName, student.fatherName, 'fatherName', detailsX, cy, detailsW);
    cy = drawTextRow(template.fieldLabels.motherName, student.motherName, 'motherName', detailsX, cy, detailsW);
    cy = drawTextRow(template.fieldLabels.dob, student.dob, 'dob', detailsX, cy, detailsW);
    cy = drawTextRow(template.fieldLabels.bloodGroup, student.bloodGroup, 'bloodGroup', detailsX, cy, detailsW);
    cy = drawTextRow(template.fieldLabels.phone, student.phone, 'phone', detailsX, cy, detailsW);
    drawTextRow(template.fieldLabels.address, student.address, 'address', detailsX, cy, detailsW);

    if (template.qrCode.visible && template.elements.qrCode.visible) {
      const qs = template.qrCode.size;
      let qx = W - padX - qs;
      if (template.qrCode.align === 'left') qx = padX;
      if (template.qrCode.align === 'center') qx = (W - qs) / 2;
      drawQrAt(qx, Math.min(detailStartY + 2, bodyBottom - qs - 2), qs);
    }
  }

  // 7. Edge Copyright (if placement === 'edge')
  if (template.copyright.enabled && template.copyright.placement === 'edge') {
    ctx.save();
    ctx.globalAlpha = template.copyright.opacity;
    ctx.fillStyle = template.copyright.color;
    ctx.font = `500 ${template.copyright.fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.translate(8, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText(template.copyright.text, 0, 0);
    ctx.restore();
  }

  // 8. Footer
  if (template.footer.visible) {
    const fy = H - footerH;
    ctx.fillStyle = template.footer.bgColor;
    ctx.fillRect(0, fy, W, footerH);

    if (template.elements.signatureImage.visible && template.footer.signatureUrl) {
      try {
        const sigImg = await loadImage(template.footer.signatureUrl);
        ctx.drawImage(sigImg, W - 78, fy + 4, 62, 20);
      } catch {
        // skip
      }
    }

    const fTitleSt = template.elements.footerTitle;
    if (fTitleSt.visible && template.footer.authorityTitle) {
      ctx.save();
      ctx.font = `${fTitleSt.italic ? 'italic ' : ''}${fTitleSt.fontWeight} ${fTitleSt.fontSize}px ${fTitleSt.fontFamily}`;
      ctx.fillStyle = fTitleSt.color;
      ctx.textAlign = fTitleSt.align;
      const tx = fTitleSt.align === 'center' ? W / 2 : fTitleSt.align === 'right' ? W - 14 : 14;
      ctx.fillText(template.footer.authorityTitle, tx, fy + 16, W - 28);
      ctx.restore();
    }

    const fContactSt = template.elements.footerContact;
    if (fContactSt.visible && template.footer.contactLine) {
      ctx.save();
      ctx.font = `${fContactSt.italic ? 'italic ' : ''}${fContactSt.fontWeight} ${fContactSt.fontSize}px ${fContactSt.fontFamily}`;
      ctx.fillStyle = fContactSt.color;
      ctx.textAlign = fContactSt.align;
      const cx = fContactSt.align === 'center' ? W / 2 : fContactSt.align === 'right' ? W - 14 : 14;
      ctx.fillText(template.footer.contactLine, cx, fy + 29, W - 28);
      ctx.restore();
    }

    if (template.copyright.enabled && template.copyright.placement === 'footer') {
      ctx.save();
      ctx.globalAlpha = template.copyright.opacity;
      ctx.fillStyle = template.copyright.color;
      ctx.font = `500 ${template.copyright.fontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(template.copyright.text, W / 2, H - 7, W - 20);
      ctx.restore();
    }
  }

  // Border
  if (template.background.borderWidth > 0) {
    drawRoundedRect(ctx, 0.5, 0.5, W - 1, H - 1, template.background.cornerRadius);
    ctx.strokeStyle = template.background.borderColor;
    ctx.lineWidth = template.background.borderWidth;
    ctx.stroke();
  }

  ctx.restore();
  return canvas.toDataURL('image/png');
}
