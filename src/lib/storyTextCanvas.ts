export interface StoryTextOverlayConfig {
  text: string;
  position: 'top' | 'center' | 'bottom';
  style?: 'classic' | 'bold' | 'neon';
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let currentLine = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${currentLine} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
  }

  return lines.length > 0 ? lines : [text];
}

export async function loadUntaintedImage(imageUrl: string): Promise<{
  image: HTMLImageElement;
  cleanup: () => void;
}> {
  try {
    const res = await fetch(imageUrl, { mode: 'cors' });
    if (res.ok) {
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode fetched image.'));
        el.src = objectUrl;
      });
      return { image: img, cleanup: () => URL.revokeObjectURL(objectUrl) };
    }
  } catch {
    // Fall back to direct crossOrigin load below
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load image for overlay rendering.'));
    el.src = imageUrl;
  });

  return { image: img, cleanup: () => {} };
}

/**
 * Draws configured Text Overlay onto a 2D canvas.
 * Shared across static PNG export and animated video frame compositing.
 */
export function drawOverlaysOnCanvasContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  overlay?: StoryTextOverlayConfig
) {
  const trimmedText = overlay?.text?.trim() || '';
  if (!trimmedText) return;

  const fontSize = Math.max(22, Math.round(width * 0.044));
  const lineHeight = Math.round(fontSize * 1.32);
  const padX = Math.round(fontSize * 1.05);
  const padY = Math.round(fontSize * 0.58);
  const maxPillWidth = Math.round(width * 0.86);
  const maxTextWidth = Math.max(120, maxPillWidth - padX * 2);

  ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = wrapTextLines(ctx, trimmedText, maxTextWidth);
  const widestLine = lines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0);
  const boxWidth = Math.min(maxPillWidth, Math.ceil(widestLine + padX * 2));
  const boxHeight = lines.length * lineHeight + padY * 2;
  const boxX = Math.round((width - boxWidth) / 2);

  let boxY: number;
  if (overlay?.position === 'top') {
    boxY = Math.round(height * 0.12);
  } else if (overlay?.position === 'bottom') {
    boxY = Math.max(Math.round(height * 0.1), Math.round(height * 0.82 - boxHeight));
  } else {
    boxY = Math.round((height - boxHeight) / 2);
  }

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = Math.round(fontSize * 0.7);
  ctx.shadowOffsetY = Math.round(fontSize * 0.18);
  drawRoundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, Math.round(fontSize * 0.72));
  ctx.fillStyle = 'rgba(0, 0, 0, 0.74)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, Math.round(fontSize * 0.72));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = Math.max(1.5, fontSize * 0.05);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  const firstLineCenterY = boxY + padY + lineHeight / 2;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], width / 2, firstLineCenterY + i * lineHeight, maxTextWidth);
  }
}

/**
 * Renders configured Story text overlay onto an untainted PNG Blob.
 */
export async function renderStoryImageWithTextOverlay(
  imageUrl: string,
  overlay?: StoryTextOverlayConfig
): Promise<Blob | null> {
  if (typeof window === 'undefined' || !overlay?.text?.trim()) {
    return null;
  }

  const { image, cleanup } = await loadUntaintedImage(imageUrl);
  try {
    const maxDim = 2160;
    const rawW = image.naturalWidth || 1080;
    const rawH = image.naturalHeight || 1920;
    const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
    const width = Math.max(1, Math.round(rawW * scale));
    const height = Math.max(1, Math.round(rawH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(image, 0, 0, width, height);
    drawOverlaysOnCanvasContext(ctx, width, height, overlay);

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 0.95);
    });
  } finally {
    cleanup();
  }
}
