/**
 * Normalizes and optimizes raster images on the client before uploading to cloud storage so
 * social platform crawlers (Meta Threads, Instagram, Facebook, LinkedIn) never reject
 * oversized (>1440px) photos, RGBA PNGs, WebP, or heavy multi-megabyte mobile camera files.
 */
async function decodeImageSource(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, targetW: number, targetH: number) => void;
  cleanup: () => void;
} | null> {
  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image element decode failed'));
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (width > 0 && height > 0) {
      return {
        width,
        height,
        draw: (ctx, targetW, targetH) => ctx.drawImage(img, 0, 0, targetW, targetH),
        cleanup: () => {
          if (objectUrl) {
            try {
              URL.revokeObjectURL(objectUrl);
            } catch {}
          }
        },
      };
    }
  } catch {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }
  }

  // Fallback for mobile camera photos / Bitmaps where HTMLImageElement fails
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: (ctx, targetW, targetH) => ctx.drawImage(bitmap, 0, 0, targetW, targetH),
          cleanup: () => {
            try {
              bitmap.close();
            } catch {}
          },
        };
      }
      bitmap.close();
    } catch {
      // Un-decodable format (e.g., unsupported raw/HEIC without codec)
    }
  }

  return null;
}

export async function normalizeImageForSocialUpload(file: File): Promise<File> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }

  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const isImage =
    mime.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'avif', 'heic', 'heif'].includes(ext);

  if (!isImage || mime === 'image/gif' || mime === 'image/svg+xml' || ext === 'gif' || ext === 'svg') {
    return file;
  }

  const decoded = await decodeImageSource(file);
  if (!decoded) {
    return file;
  }

  try {
    const { width: srcW, height: srcH } = decoded;
    const MAX_WIDTH = 1440;
    const MAX_HEIGHT = 2560;
    const needsResize = srcW > MAX_WIDTH || srcH > MAX_HEIGHT;
    const isJpeg = mime === 'image/jpeg' || mime === 'image/jpg' || ext === 'jpg' || ext === 'jpeg';
    const isPng = mime === 'image/png' || ext === 'png';

    // Only bypass re-encoding for already compact JPEG/PNG files so heavy 2-10 MB mobile photos upload fast
    const isCompactJpeg = isJpeg && !needsResize && file.size <= 1.2 * 1024 * 1024;
    const isCompactPng = isPng && !needsResize && file.size <= 700 * 1024;
    if (isCompactJpeg || isCompactPng) {
      return file;
    }

    const scale = Math.min(1, MAX_WIDTH / srcW, MAX_HEIGHT / srcH);
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }

    // Flatten RGBA/transparent backgrounds to solid white sRGB for social channels
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    decoded.draw(ctx, targetW, targetH);

    const quality = file.size > 3 * 1024 * 1024 ? 0.88 : 0.91;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );
    if (!blob) {
      return file;
    }

    // If re-encoding didn't reduce a compliant non-resized JPEG/PNG, keep original
    if (!needsResize && (isJpeg || isPng) && blob.size >= file.size && file.size <= 1.5 * 1024 * 1024) {
      return file;
    }

    const baseName = file.name.replace(/\.[^/.]+$/, '') || 'image';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    decoded.cleanup();
  }
}
