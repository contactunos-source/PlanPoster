'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  BUILTIN_AUDIO_PRESETS,
  getBuiltInAudioBlobUrl,
} from '@/lib/audioPresets';
import {
  Music2,
  Play,
  Square,
  Upload,
  Search,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';

export interface InstagramMusicState {
  title: string;
  artist: string;
  audioUrl?: string;
  audioId?: string;
}

interface MetaAudioTrack {
  audioId: string;
  title: string;
  artist: string;
  durationMs?: number;
  coverUrl?: string;
}

interface InstagramAudioEditorProps {
  value: InstagramMusicState;
  onChange: (next: InstagramMusicState) => void;
  accountId: string;
  workspaceId?: string;
  activeFormat: 'post' | 'reel' | 'story' | string;
  onUploadAudioFile: (file: File) => Promise<void>;
  isUploadingAudio?: boolean;
  onSwitchToReel?: () => void;
}

export const InstagramMusicEditor: React.FC<InstagramAudioEditorProps> = ({
  value,
  onChange,
  accountId,
  workspaceId,
  activeFormat,
  onUploadAudioFile,
  isUploadingAudio = false,
  onSwitchToReel,
}) => {
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const [metaSearchQuery, setMetaSearchQuery] = useState('');
  const [metaLoading, setMetaLoading] = useState(false);
  const [metaAvailable, setMetaAvailable] = useState<boolean | null>(null);
  const [metaNote, setMetaNote] = useState<string>('');
  const [metaTracks, setMetaTracks] = useState<MetaAudioTrack[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isPlaying = Boolean(value.audioUrl && playingUrl === value.audioUrl);

  useEffect(() => {
    return () => {
      try {
        audioRef.current?.pause();
      } catch {}
    };
  }, []);

  // Pause external audio element if the selected track changes
  useEffect(() => {
    try {
      audioRef.current?.pause();
    } catch {}
  }, [value.audioUrl]);

  // Probe official Meta /ig_audio capability if workspace uses Facebook Login IG
  useEffect(() => {
    if (activeFormat !== 'reel') {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setMetaLoading(true);
      try {
        const params = new URLSearchParams({ accountId });
        if (workspaceId) params.set('workspaceId', workspaceId);
        if (metaSearchQuery.trim()) params.set('q', metaSearchQuery.trim());

        const res = await fetch(`/api/instagram/audio/search?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (data) {
          setMetaAvailable(Boolean(data.available));
          setMetaTracks(Array.isArray(data.tracks) ? data.tracks : []);
          setMetaNote(data.note || '');
        }
      } catch {
        // Ignore aborts
      } finally {
        if (!controller.signal.aborted) {
          setMetaLoading(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [accountId, workspaceId, activeFormat, metaSearchQuery]);

  const togglePlayback = () => {
    const activeUrl = value.audioUrl;
    if (!activeUrl) return;
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setPlayingUrl(null);
      return;
    }
    try {
      if (!audioRef.current || audioRef.current.src !== activeUrl) {
        audioRef.current?.pause();
        const el = new Audio(activeUrl);
        el.onended = () => setPlayingUrl(null);
        el.onerror = () => setPlayingUrl(null);
        audioRef.current = el;
      }
      audioRef.current.currentTime = 0;
      audioRef.current
        .play()
        .then(() => setPlayingUrl(activeUrl))
        .catch(() => setPlayingUrl(null));
    } catch {
      setPlayingUrl(null);
    }
  };

  const hasTypedTitleWithoutAudio = Boolean(value.title.trim()) && !value.audioUrl && !value.audioId;

  return (
    <div className="p-3.5 bg-white rounded-2xl border border-gray-200/90 shadow-xs space-y-2.5 animate-in fade-in duration-150">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-1.5">
          <Music2 className="w-4 h-4 text-gray-700" />
          <span className="text-xs font-bold text-gray-900">Audio Track & Music</span>
        </div>
        {(value.title || value.artist || value.audioUrl || value.audioId) && (
          <button
            type="button"
            onClick={() => {
              audioRef.current?.pause();
              setPlayingUrl(null);
              onChange({ title: '', artist: '', audioUrl: undefined, audioId: undefined });
            }}
            className="text-[10px] text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      {/* Meta Official /ig_audio Search (active only on Reels connected via Facebook Login) */}
      {activeFormat === 'reel' && metaAvailable && (
        <div className="space-y-1.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={metaSearchQuery}
              onChange={(e) => setMetaSearchQuery(e.target.value)}
              placeholder="Search Meta licensed Instagram Reel audio..."
              className="w-full text-xs border border-gray-200 rounded-xl pl-8 pr-8 py-2 focus:outline-none focus:border-gray-900 bg-gray-50/50"
            />
            {metaLoading && (
              <Loader2 className="w-3.5 h-3.5 text-gray-500 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
            )}
          </div>
          {metaTracks.length > 0 && (
            <div className="max-h-36 overflow-y-auto divide-y divide-gray-100 rounded-xl border border-gray-200 bg-gray-50/40">
              {metaTracks.map((t) => (
                <button
                  key={t.audioId}
                  type="button"
                  onClick={() =>
                    onChange({
                      title: t.title,
                      artist: t.artist,
                      audioId: t.audioId,
                      audioUrl: undefined,
                    })
                  }
                  className="w-full px-2.5 py-2 flex items-center justify-between text-left hover:bg-white transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-gray-900 truncate">{t.title}</div>
                    <div className="text-[10px] text-gray-500 truncate">{t.artist}</div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#5F8651] text-[#F4F6E8] shrink-0 ml-2">
                    {value.audioId === t.audioId ? 'Selected' : 'Select'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Track Title + Artist Inputs */}
      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          value={value.title || ''}
          onChange={(e) =>
            onChange({
              ...value,
              title: e.target.value,
              audioId: undefined,
            })
          }
          placeholder="Track Title"
          className="text-xs border border-gray-200 rounded-xl p-2.5 focus:outline-none focus:border-gray-900 bg-gray-50/50"
        />
        <input
          type="text"
          value={value.artist || ''}
          onChange={(e) =>
            onChange({
              ...value,
              artist: e.target.value,
              audioId: undefined,
            })
          }
          placeholder="Artist Name"
          className="text-xs border border-gray-200 rounded-xl p-2.5 focus:outline-none focus:border-gray-900 bg-gray-50/50"
        />
      </div>

      {/* Playable Built-in Royalty-Free Audio Presets */}
      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
        <span className="text-[10px] text-gray-400 font-semibold flex items-center gap-1">
          <Sparkles className="w-3 h-3" />
          Built-in Playable Audio:
        </span>
        {BUILTIN_AUDIO_PRESETS.map((preset) => {
          const isSelected = value.title === preset.title && Boolean(value.audioUrl);
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                const wavUrl = getBuiltInAudioBlobUrl(preset.id);
                if (wavUrl) {
                  onChange({
                    title: preset.title,
                    artist: preset.artist,
                    audioUrl: wavUrl,
                    audioId: undefined,
                  });
                }
              }}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#5F8651] text-[#F4F6E8]'
                  : 'bg-[#f0f1f3] hover:bg-[#e4e6ea] text-gray-700'
              }`}
            >
              {preset.title} ({preset.mood})
            </button>
          );
        })}
      </div>

      {/* Custom MP3/M4A/WAV Upload + Live Audio Preview Player */}
      {(activeFormat === 'reel' || activeFormat === 'story') && (
        <div className="pt-1.5 border-t border-gray-100 flex items-center justify-between gap-2 flex-wrap">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#f0f1f3] hover:bg-[#e4e6ea] text-gray-700 text-[11px] font-semibold cursor-pointer border border-gray-200/80 transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>
              {isUploadingAudio
                ? 'Uploading audio...'
                : value.audioUrl
                ? 'Replace Audio File'
                : 'Upload MP3 / M4A / WAV'}
            </span>
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) {
                  await onUploadAudioFile(file);
                }
              }}
            />
          </label>

          {value.audioUrl && (
            <button
              type="button"
              onClick={togglePlayback}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#5F8651] hover:bg-[#4E7042] text-[#F4F6E8] text-[11px] font-semibold cursor-pointer transition-colors"
            >
              {isPlaying ? <Square className="w-3 h-3 fill-white" /> : <Play className="w-3 h-3 fill-white" />}
              <span>{isPlaying ? 'Stop Preview' : 'Play Audio'}</span>
            </button>
          )}
        </div>
      )}

      {/* Honest Per-Format & API Limitations Feedback */}
      {hasTypedTitleWithoutAudio && (
        <div className="p-2 rounded-xl bg-amber-50/90 border border-amber-200/80 flex items-start gap-1.5 text-[10px] text-amber-800 leading-snug">
          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>
            {activeFormat === 'story'
              ? 'Typing a song name alone only updates preview: Meta\'s Stories API does not have access to Instagram\'s Music Library. Select a Built-in Track above or upload an MP3/M4A file so real audio renders into your Story.'
              : activeFormat === 'reel'
              ? 'Instagram\'s API uses Track Title to label your video\'s existing original audio (audio_name). If your video has no sound or you want background music, select a Built-in Track or upload an MP3/M4A file.'
              : 'Meta\'s API does not play music on static Feed Photo Posts (IMAGE). Only Reels & Video Stories support playable audio on Instagram.'}
          </span>
        </div>
      )}

      {!hasTypedTitleWithoutAudio && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] text-gray-400 leading-tight">
            {activeFormat === 'reel'
              ? metaNote ||
                'Mixes Built-in or uploaded MP3/M4A audio into your Reel MP4 and sends Track Title to Meta\'s official audio_name parameter.'
              : activeFormat === 'story'
              ? 'Mixes Built-in or uploaded MP3/M4A audio onto your Story image/video as an MP4 Story so sound plays on Instagram.'
              : 'Static Feed Photo Posts cannot carry audio in Meta\'s Graph API; switch format to Reel or Story to embed real playable audio.'}
          </p>
          {activeFormat === 'post' && onSwitchToReel && (
            <button
              type="button"
              onClick={onSwitchToReel}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-[#f0f1f3] hover:bg-[#e4e6ea] text-[10px] font-bold text-gray-800 cursor-pointer"
            >
              Switch to Reel
            </button>
          )}
        </div>
      )}
    </div>
  );
};
