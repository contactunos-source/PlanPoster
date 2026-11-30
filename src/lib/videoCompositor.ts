import {
  drawOverlaysOnCanvasContext,
  loadUntaintedImage,
  StoryLinkStickerConfig,
  StoryTextOverlayConfig,
} from './storyTextCanvas';

export function getSupportedMp4RecorderMimeType(): string | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return null;
  }
  const candidates = [
    'video/mp4; codecs="avc1.424028, mp4a.40.2"',
    'video/mp4; codecs="avc1.42E01E, mp4a.40.2"',
    'video/mp4; codecs="avc1, mp4a.40.2"',
    'video/mp4',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {}
  }
  return null;
}

/**
 * Composites an image (as a 6s Story/Reel video with audio) OR an existing video with
 * visual Text/Link overlays and optional custom audio track into a Meta-compatible H.264 MP4 Blob.
 * Returns null gracefully if the browser lacks native video/mp4 MediaRecorder encoding.
 */
export async function composeInstagramMp4Media(options: {
  sourceUrl: string;
  sourceType: 'image' | 'video';
  overlay?: StoryTextOverlayConfig;
  linkSticker?: StoryLinkStickerConfig;
  audioUrl?: string;
}): Promise<Blob | null> {
  const mimeType = getSupportedMp4RecorderMimeType();
  if (!mimeType || typeof window === 'undefined') {
    return null;
  }

  const hasText = Boolean(options.overlay?.text?.trim());
  const hasVisualLink = Boolean(options.linkSticker?.url?.trim() && options.linkSticker?.bakeVisual);
  const hasAudio = Boolean(options.audioUrl?.trim());
  if (!hasText && !hasVisualLink && !(options.sourceType === 'image' && hasAudio) && !(options.sourceType === 'video' && hasAudio)) {
    return null;
  }

  let audioCtx: AudioContext | null = null;
  let audioEl: HTMLAudioElement | null = null;
  let videoEl: HTMLVideoElement | null = null;
  let imageCleanup: (() => void) | null = null;
  let sourceVideoObjectUrl: string | null = null;
  let audioObjectUrl: string | null = null;

  try {
    const canvas = document.createElement('canvas');
    let width = 1080;
    let height = 1920;
    let durationSec = 6;
    let loadedImg: HTMLImageElement | null = null;

    if (options.sourceType === 'image') {
      const res = await loadUntaintedImage(options.sourceUrl);
      loadedImg = res.image;
      imageCleanup = res.cleanup;
      const scale = Math.min(1, 1080 / Math.max(loadedImg.naturalWidth || 1080, loadedImg.naturalHeight || 1920));
      width = Math.max(360, Math.round((loadedImg.naturalWidth || 1080) * scale));
      height = Math.max(360, Math.round((loadedImg.naturalHeight || 1920) * scale));
      // Ensure even dimensions required by H.264 encoders
      width = width % 2 === 0 ? width : width + 1;
      height = height % 2 === 0 ? height : height + 1;
    } else {
      const videoFetch = await fetch(options.sourceUrl, { mode: 'cors' });
      const videoBlob = videoFetch.ok ? await videoFetch.blob() : null;
      const srcToUse = videoBlob ? (sourceVideoObjectUrl = URL.createObjectURL(videoBlob)) : options.sourceUrl;

      videoEl = document.createElement('video');
      videoEl.crossOrigin = 'anonymous';
      videoEl.playsInline = true;
      videoEl.muted = Boolean(hasAudio); // Replace original audio cleanly when custom track is attached
      videoEl.src = srcToUse;

      await new Promise<void>((resolve, reject) => {
        if (!videoEl) return reject(new Error('Missing video element'));
        videoEl.onloadedmetadata = () => resolve();
        videoEl.onerror = () => reject(new Error('Unable to load video for overlay rendering.'));
      });

      const scale = Math.min(1, 1080 / Math.max(videoEl.videoWidth || 720, videoEl.videoHeight || 1280));
      width = Math.max(360, Math.round((videoEl.videoWidth || 720) * scale));
      height = Math.max(360, Math.round((videoEl.videoHeight || 1280) * scale));
      width = width % 2 === 0 ? width : width + 1;
      height = height % 2 === 0 ? height : height + 1;
      durationSec = Math.min(60, Math.max(1, videoEl.duration || 10));
    }

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const canvasStream = canvas.captureStream(30);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();

    if (hasAudio && options.audioUrl) {
      const audioRes = await fetch(options.audioUrl, { mode: 'cors' });
      const audioBlob = audioRes.ok ? await audioRes.blob() : null;
      const audioSrc = audioBlob ? (audioObjectUrl = URL.createObjectURL(audioBlob)) : options.audioUrl;

      audioEl = document.createElement('audio');
      audioEl.crossOrigin = 'anonymous';
      audioEl.src = audioSrc;
      audioEl.loop = true;

      await new Promise<void>((resolve, reject) => {
        if (!audioEl) return reject(new Error('Missing audio element'));
        audioEl.onloadedmetadata = () => resolve();
        audioEl.onerror = () => reject(new Error('Unable to decode uploaded audio track.'));
      });

      const audioSource = audioCtx.createMediaElementSource(audioEl);
      audioSource.connect(dest);
      combinedTracks.push(...dest.stream.getAudioTracks());
    } else if (videoEl) {
      // Preserve video's original audio track cleanly through AudioContext
      try {
        videoEl.muted = false;
        videoEl.volume = 0.0001; // Keep active audio pipeline without blasting speaker
        const vidSource = audioCtx.createMediaElementSource(videoEl);
        vidSource.connect(dest);
        combinedTracks.push(...dest.stream.getAudioTracks());
      } catch {}
    }

    const composedStream = new MediaStream(combinedTracks);
    const recorder = new MediaRecorder(composedStream, {
      mimeType,
      videoBitsPerSecond: 4_500_000,
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const recordedPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const finalBlob = new Blob(chunks, { type: 'video/mp4' });
        if (finalBlob.size === 0) {
          reject(new Error('Rendered MP4 output was empty.'));
        } else {
          resolve(finalBlob);
        }
      };
      recorder.onerror = () => reject(new Error('MP4 recording failed.'));
    });

    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    recorder.start(250);
    if (videoEl) await videoEl.play();
    if (audioEl) await audioEl.play();

    let stopped = false;
    const stopAll = () => {
      if (stopped) return;
      stopped = true;
      try {
        videoEl?.pause();
        audioEl?.pause();
      } catch {}
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    const startTime = performance.now();
    const maxMs = durationSec * 1000;

    const drawFrame = () => {
      if (stopped) return;
      if (videoEl) {
        if (videoEl.ended || performance.now() - startTime >= maxMs) {
          stopAll();
          return;
        }
        ctx.drawImage(videoEl, 0, 0, width, height);
      } else if (loadedImg) {
        if (performance.now() - startTime >= maxMs) {
          stopAll();
          return;
        }
        ctx.drawImage(loadedImg, 0, 0, width, height);
      }
      drawOverlaysOnCanvasContext(ctx, width, height, options.overlay, options.linkSticker);
      requestAnimationFrame(drawFrame);
    };

    requestAnimationFrame(drawFrame);
    return await recordedPromise;
  } catch (err) {
    console.warn('[VideoCompositor] Notice:', err);
    return null;
  } finally {
    imageCleanup?.();
    if (sourceVideoObjectUrl) URL.revokeObjectURL(sourceVideoObjectUrl);
    if (audioObjectUrl) URL.revokeObjectURL(audioObjectUrl);
    try {
      await audioCtx?.close();
    } catch {}
  }
}
