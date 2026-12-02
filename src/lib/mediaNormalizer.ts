/**
 * Normalizes raster images on the client before uploading to cloud storage so
 * social platform crawlers (Meta Threads, Instagram, Facebook, LinkedIn) never
 * reject oversized (>1440px) Canva PNG exports, RGBA transparency issues, or WebP files.
 */
export async function normalizeImageForSocialUpload(file: File): Promise<File> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }

  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const isImage =
    mime.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'avif'].includes(ext);

  if (!isImage || mime === 'image/gif' || mime === 'image/svg+xml' || ext === 'gif' || ext === 'svg') {
    return file;
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image dimensions'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return file;
    }

    const MAX_WIDTH = 1440;
    const MAX_HEIGHT = 2560;
    const needsResize = srcW > MAX_WIDTH || srcH > MAX_HEIGHT;
    const isJpeg = mime === 'image/jpeg' || mime === 'image/jpg' || ext === 'jpg' || ext === 'jpeg';
    const isSmallJpeg = isJpeg && !needsResize && file.size <= 7 * 1024 * 1024;
    const isSmallPng = (mime === 'image/png' || ext === 'png') && !needsResize && file.size <= 900 * 1024;

    if (!needsResize && (isSmallJpeg || isSmallPng)) {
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

    // Flatten RGBA/transparent backgrounds to solid white sRGB for Meta APIs
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
    );
    if (!blob) {
      return file;
    }

    // If re-encoding didn't shrink a non-resized file, keep original if JPEG/PNG <= 1440px
    if (!needsResize && (isJpeg || mime === 'image/png') && blob.size >= file.size && file.size <= 900 * 1024) {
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
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }
  }
}
