export interface BuiltInAudioPreset {
  id: string;
  title: string;
  artist: string;
  mood: string;
  chords: number[][];
  bpm: number;
}

export const BUILTIN_AUDIO_PRESETS: BuiltInAudioPreset[] = [
  {
    id: 'warm_horizon',
    title: 'Warm Horizon',
    artist: 'PlanPoster Sound',
    mood: 'Chill Ambient',
    bpm: 84,
    chords: [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 349.23], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G6
    ],
  },
  {
    id: 'midnight_lofi',
    title: 'Midnight Lo-Fi',
    artist: 'PlanPoster Sound',
    mood: 'Lo-Fi Beat',
    bpm: 76,
    chords: [
      [293.66, 349.23, 440.0, 523.25], // Dm7
      [196.0, 246.94, 349.23, 440.0], // G9
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 440.0], // Am
    ],
  },
  {
    id: 'morning_spark',
    title: 'Morning Spark',
    artist: 'PlanPoster Sound',
    mood: 'Upbeat Synth',
    bpm: 108,
    chords: [
      [293.66, 369.99, 440.0], // D
      [246.94, 293.66, 369.99], // Bm
      [196.0, 246.94, 293.66], // G
      [220.0, 277.18, 329.63], // A
    ],
  },
];

const cachedPresetUrls = new Map<string, string>();

function encodeWavFromFloat32(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([view], { type: 'audio/wav' });
}

/**
 * Generates and caches a playable 8-second royalty-free WAV audio Blob URL in the browser.
 * Gives Reel & Story compositions genuine audible audio rather than silent text labels.
 */
export function getBuiltInAudioBlobUrl(presetId: string): string | null {
  if (typeof window === 'undefined') return null;

  const existing = cachedPresetUrls.get(presetId);
  if (existing) return existing;

  const preset = BUILTIN_AUDIO_PRESETS.find((p) => p.id === presetId);
  if (!preset) return null;

  const sampleRate = 22050;
  const durationSec = 8;
  const totalSamples = sampleRate * durationSec;
  const samples = new Float32Array(totalSamples);
  const chordDuration = durationSec / preset.chords.length;
  const beatPeriod = 60 / preset.bpm;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(preset.chords.length - 1, Math.floor(t / chordDuration));
    const chordLocalT = t - chordIdx * chordDuration;
    const chord = preset.chords[chordIdx];

    // Smooth fade-in and fade-out envelope per chord to avoid clicking
    const fadeIn = Math.min(1, chordLocalT / 0.15);
    const fadeOut = Math.min(1, Math.max(0, (chordDuration - chordLocalT) / 0.15));
    const env = fadeIn * fadeOut;

    let pad = 0;
    for (let n = 0; n < chord.length; n++) {
      const freq = chord[n];
      pad += Math.sin(2 * Math.PI * freq * t) * 0.16;
      pad += Math.sin(2 * Math.PI * (freq * 2) * t) * 0.04;
    }

    // Soft rhythmic pulse synchronized to BPM
    const beatPos = (t % beatPeriod) / beatPeriod;
    const pulse = Math.exp(-beatPos * 7) * 0.14;
    const bassFreq = chord[0] / 2;
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * pulse;

    // Gentle fade at start & end of 8-second loop
    const loopFade = Math.min(1, t / 0.25) * Math.min(1, (durationSec - t) / 0.25);
    samples[i] = (pad * env + bass) * loopFade * 0.72;
  }

  const blob = encodeWavFromFloat32(samples, sampleRate);
  const url = URL.createObjectURL(blob);
  cachedPresetUrls.set(presetId, url);
  return url;
}
