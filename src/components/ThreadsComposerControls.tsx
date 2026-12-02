'use client';

import React, { useState } from 'react';
import {
  Smile,
  Hash,
  Link2,
  BarChart2,
  EyeOff,
  Ghost,
  MessageSquareText,
  Plus,
  X,
  Clock,
  Info,
  AlertTriangle,
} from 'lucide-react';
import { ThreadsOptions } from '@/types/social';
import {
  THREADS_MAX_CHARS,
  THREADS_MAX_ALT_TEXT,
  THREADS_MAX_POLL_OPTION_CHARS,
  normalizeThreadsOptions,
  getValidThreadsPollOptions,
  isValidHttpUrl,
} from '@/lib/threadsConfig';

type ActiveToolTray = 'none' | 'emoji' | 'link' | 'poll' | 'spoiler' | 'alt';

interface ThreadsComposerControlsProps {
  value?: Partial<ThreadsOptions> | null;
  captionText: string;
  hasMedia: boolean;
  onChange: (next: ThreadsOptions) => void;
  onAppendToCaption: (snippet: string) => void;
  compact?: boolean;
}

const QUICK_EMOJIS = ['✨', '🔥', '🚀', '💡', '👀', '👇', '💬', '✅', '❤️', '🎯'];

export const ThreadsComposerControls: React.FC<ThreadsComposerControlsProps> = ({
  value,
  captionText,
  hasMedia,
  onChange,
  onAppendToCaption,
  compact = false,
}) => {
  const opts = normalizeThreadsOptions(value);
  const isGhost = opts.mode === 'ghost';
  const remainingChars = THREADS_MAX_CHARS - (captionText || '').length;
  const pollOptions = opts.pollOptions || [];
  const validPollOptions = getValidThreadsPollOptions(pollOptions);
  const hasPollActive = !isGhost && pollOptions.length > 0;
  const hasLink = !isGhost && !hasPollActive && Boolean(opts.linkAttachment?.trim());
  const hasAltText = !isGhost && hasMedia && Boolean(opts.altText?.trim());
  const hasSpoiler =
    Boolean(opts.spoilerAllText) ||
    Boolean(opts.spoilerText?.trim()) ||
    (!isGhost && hasMedia && Boolean(opts.isSpoilerMedia));

  const [openTray, setOpenTray] = useState<ActiveToolTray>('none');

  const toggleTray = (tray: ActiveToolTray) => {
    setOpenTray((prev) => (prev === tray ? 'none' : tray));
  };

  const handleModeChange = (mode: 'thread' | 'ghost') => {
    if (mode === opts.mode) return;
    if (mode === 'ghost' && (openTray === 'poll' || openTray === 'link' || openTray === 'alt')) {
      setOpenTray('none');
    }
    onChange({
      ...opts,
      mode,
    });
  };

  const handleTogglePollTray = () => {
    if (isGhost) return;
    if (openTray === 'poll') {
      setOpenTray('none');
      return;
    }
    // Initialize 2 empty options on first open
    if (pollOptions.length === 0) {
      onChange({
        ...opts,
        pollOptions: ['', ''],
        linkAttachment: '', // Polls cannot combine with link attachments on Threads
      });
    }
    setOpenTray('poll');
  };

  const handlePollOptionChange = (index: number, nextVal: string) => {
    const updated = [...pollOptions];
    updated[index] = nextVal.slice(0, THREADS_MAX_POLL_OPTION_CHARS);
    onChange({
      ...opts,
      pollOptions: updated,
      linkAttachment: '',
    });
  };

  const handleAddPollOption = () => {
    if (pollOptions.length >= 4) return;
    onChange({
      ...opts,
      pollOptions: [...pollOptions, ''],
    });
  };

  const handleClearPoll = () => {
    onChange({
      ...opts,
      pollOptions: [],
    });
    setOpenTray('none');
  };

  const countBadgeClass =
    remainingChars < 0
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : remainingChars <= 50
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-gray-100 text-gray-700 border-gray-200/80';

  return (
    <div className={`space-y-2.5 ${compact ? '' : 'pt-1'}`}>
      {/* 1. BUFFER-STYLE MODE TOGGLE: Thread vs Ghost Post */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-50/90 border border-gray-200/90 rounded-2xl p-1.5">
        <div className="flex items-center gap-1.5 flex-1">
          <button
            type="button"
            onClick={() => handleModeChange('thread')}
            className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
              !isGhost
                ? 'bg-white text-gray-950 shadow-2xs ring-1 ring-black/[0.05]'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full transition-colors ${
                !isGhost ? 'bg-[#386646]' : 'bg-gray-300'
              }`}
            />
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>Thread</span>
          </button>

          <button
            type="button"
            onClick={() => handleModeChange('ghost')}
            className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
              isGhost
                ? 'bg-[#CAE6D1]/70 text-[#182B1E] shadow-2xs border border-[#9CC7A8]'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full transition-colors ${
                isGhost ? 'bg-[#386646]' : 'bg-gray-300'
              }`}
            />
            <Ghost className="w-3.5 h-3.5" />
            <span>Ghost Post</span>
          </button>
        </div>
      </div>

      {/* Ghost Post Mode Info Banner */}
      {isGhost && (
        <div className="bg-[#CAE6D1]/35 border border-[#9CC7A8]/80 text-[#1F3A28] rounded-xl px-3 py-2 flex items-start space-x-2 text-[11px] leading-snug animate-in fade-in duration-150">
          <Clock className="w-3.5 h-3.5 text-[#386646] shrink-0 mt-0.5" />
          <span>
            <strong>Ghost Post active:</strong> Text-only (no media or polls). Automatically archives after{' '}
            <strong>24 hours</strong>, and replies go straight to your DMs.
          </span>
        </div>
      )}

      {/* 2. BUFFER-STYLE COMPOSER TOOLBAR (Emoji, #, Link, Poll, Spoilers, Alt Text + 500 Counter) */}
      <div className="flex items-center justify-between gap-2 bg-white border border-gray-200/90 rounded-2xl px-2.5 py-2 shadow-2xs">
        <div className="flex items-center gap-1 flex-wrap">
          {/* Emoji */}
          <button
            type="button"
            onClick={() => toggleTray('emoji')}
            title="Insert Emoji"
            className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
              openTray === 'emoji'
                ? 'bg-gray-900 text-white'
                : 'text-gray-600 hover:text-gray-950 hover:bg-gray-100'
            }`}
          >
            <Smile className="w-3.5 h-3.5" />
          </button>

          {/* Hashtag # */}
          <button
            type="button"
            onClick={() => onAppendToCaption(captionText && !captionText.endsWith(' ') && !captionText.endsWith('\n') ? ' #' : '#')}
            title="Insert #hashtag"
            className="p-1.5 rounded-lg text-xs text-gray-600 hover:text-gray-950 hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <Hash className="w-3.5 h-3.5" />
          </button>

          {/* Link Attachment (Disabled in Ghost Post or active Poll) */}
          {!isGhost && (
            <button
              type="button"
              disabled={hasPollActive || hasMedia}
              onClick={() => toggleTray('link')}
              title={
                hasMedia
                  ? 'Link attachment is available on text-only Threads'
                  : hasPollActive
                  ? 'Clear Poll first to attach a Link'
                  : 'Attach Link Card'
              }
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center space-x-1 transition-colors ${
                hasPollActive || hasMedia
                  ? 'text-gray-300 cursor-not-allowed'
                  : openTray === 'link' || hasLink
                  ? 'bg-[#CAE6D1]/70 text-[#182B1E] border border-[#9CC7A8] cursor-pointer'
                  : 'text-gray-600 hover:text-gray-950 hover:bg-gray-100 cursor-pointer'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Link</span>
            </button>
          )}

          {/* Poll (Disabled in Ghost Post; text-only per Meta rules) */}
          {!isGhost && (
            <button
              type="button"
              onClick={handleTogglePollTray}
              title="Add Interactive Poll (text-only Threads)"
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center space-x-1 transition-colors cursor-pointer ${
                openTray === 'poll' || validPollOptions.length >= 2
                  ? 'bg-[#CAE6D1]/70 text-[#182B1E] border border-[#9CC7A8]'
                  : 'text-gray-600 hover:text-gray-950 hover:bg-gray-100'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>Poll</span>
              {validPollOptions.length >= 2 && (
                <span className="text-[10px] font-bold">({validPollOptions.length})</span>
              )}
            </button>
          )}

          {/* Spoilers */}
          <button
            type="button"
            onClick={() => toggleTray('spoiler')}
            title="Mark Spoilers (text phrase or media blur)"
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center space-x-1 transition-colors cursor-pointer ${
              openTray === 'spoiler' || hasSpoiler
                ? 'bg-[#CAE6D1]/70 text-[#182B1E] border border-[#9CC7A8]'
                : 'text-gray-600 hover:text-gray-950 hover:bg-gray-100'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Spoiler</span>
          </button>

          {/* Alt Text (when media is attached and not Ghost Post/Poll) */}
          {!isGhost && hasMedia && !hasPollActive && (
            <button
              type="button"
              onClick={() => toggleTray('alt')}
              title="Add image or video Alt Text (accessibility)"
              className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                openTray === 'alt' || hasAltText
                  ? 'bg-gray-900 text-white'
                  : 'text-gray-600 hover:text-gray-950 hover:bg-gray-100 border border-gray-200/80'
              }`}
            >
              ALT
            </button>
          )}
        </div>

        {/* Buffer-style Remaining Characters Pill */}
        <span
          title={`${Math.max(0, remainingChars)} characters remaining out of ${THREADS_MAX_CHARS}`}
          className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold border shrink-0 ${countBadgeClass}`}
        >
          {remainingChars}
        </span>
      </div>

      {/* Over 500-char warning */}
      {remainingChars < 0 && (
        <div className="flex items-center space-x-1.5 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            Threads allows up to 500 characters ({Math.abs(remainingChars)} over limit).
          </span>
        </div>
      )}

      {/* 3. EXPANDABLE TOOL TRAYS */}

      {/* Emoji Quick Picker */}
      {openTray === 'emoji' && (
        <div className="bg-gray-50/90 border border-gray-200/90 rounded-2xl p-2.5 flex items-center justify-between gap-2 animate-in fade-in duration-150">
          <div className="flex items-center gap-1 flex-wrap">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => onAppendToCaption(em)}
                className="w-7 h-7 rounded-lg hover:bg-white hover:shadow-2xs flex items-center justify-center text-sm transition-all cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setOpenTray('none')}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Link Attachment Tray */}
      {openTray === 'link' && !isGhost && !hasPollActive && !hasMedia && (
        <div className="bg-white border border-gray-200/90 rounded-2xl p-3 space-y-2 shadow-2xs animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-900 flex items-center space-x-1.5">
              <Link2 className="w-3.5 h-3.5 text-[#386646]" />
              <span>Link Attachment</span>
            </span>
            {opts.linkAttachment && (
              <button
                type="button"
                onClick={() => onChange({ ...opts, linkAttachment: '' })}
                className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <input
            type="url"
            value={opts.linkAttachment || ''}
            onChange={(e) => onChange({ ...opts, linkAttachment: e.target.value })}
            placeholder="https://example.com/your-article"
            className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 bg-gray-50/70 focus:bg-white focus:outline-hidden focus:border-[#5A916B]"
          />
          {opts.linkAttachment?.trim() && !isValidHttpUrl(opts.linkAttachment) && (
            <p className="text-[10px] text-rose-600 font-medium">
              Enter a full URL starting with https:// or http://
            </p>
          )}
        </div>
      )}

      {/* Native Poll Tray */}
      {openTray === 'poll' && !isGhost && (
        <div className="bg-white border border-gray-200/90 rounded-2xl p-3.5 space-y-2.5 shadow-2xs animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-gray-900 flex items-center space-x-1.5">
                <BarChart2 className="w-3.5 h-3.5 text-[#386646]" />
                <span>Threads Poll (24h duration)</span>
              </span>
              <span className="text-[10px] text-gray-400 block">
                Add 2-4 choices (max 25 characters each)
              </span>
            </div>
            <button
              type="button"
              onClick={handleClearPoll}
              className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              Remove Poll
            </button>
          </div>

          {hasMedia && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-2.5 py-2 text-[11px] flex items-start space-x-1.5">
              <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Threads polls are text-only. Meta will publish this poll without media unless you remove the poll.
              </span>
            </div>
          )}

          <div className="space-y-2">
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    maxLength={THREADS_MAX_POLL_OPTION_CHARS}
                    value={opt}
                    onChange={(e) => handlePollOptionChange(idx, e.target.value)}
                    placeholder={`Choice ${idx + 1}${idx < 2 ? ' (required)' : ' (optional)'}`}
                    className="w-full px-3 py-2 pr-10 text-xs rounded-xl border border-gray-200 bg-gray-50/70 focus:bg-white focus:outline-hidden focus:border-[#5A916B]"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-gray-400">
                    {opt.length}/{THREADS_MAX_POLL_OPTION_CHARS}
                  </span>
                </div>
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = pollOptions.filter((_, i) => i !== idx);
                      onChange({ ...opts, pollOptions: next });
                    }}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Remove choice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {pollOptions.length < 4 && (
            <button
              type="button"
              onClick={handleAddPollOption}
              className="inline-flex items-center space-x-1 text-[11px] font-bold text-[#386646] hover:text-[#182B1E] px-2.5 py-1 rounded-lg bg-[#CAE6D1]/45 hover:bg-[#CAE6D1]/70 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add Choice ({pollOptions.length}/4)</span>
            </button>
          )}
        </div>
      )}

      {/* Spoilers Tray (Media blur + Text SPOILER entities) */}
      {openTray === 'spoiler' && (
        <div className="bg-white border border-gray-200/90 rounded-2xl p-3.5 space-y-3 shadow-2xs animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-900 flex items-center space-x-1.5">
              <EyeOff className="w-3.5 h-3.5 text-[#386646]" />
              <span>Spoiler Controls</span>
            </span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...opts,
                  isSpoilerMedia: false,
                  spoilerText: '',
                  spoilerAllText: false,
                })
              }
              className="text-[11px] font-semibold text-gray-500 hover:text-gray-800 cursor-pointer"
            >
              Reset
            </button>
          </div>

          {!isGhost && hasMedia && !hasPollActive && (
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50 border border-gray-200/80">
              <div>
                <span className="text-xs font-semibold text-gray-800 block">
                  Hide media behind spoiler blur
                </span>
                <span className="text-[10px] text-gray-500">
                  Applies Meta&apos;s is_spoiler_media screen on photo/video/carousel
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(opts.isSpoilerMedia)}
                onClick={() => onChange({ ...opts, isSpoilerMedia: !opts.isSpoilerMedia })}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                  opts.isSpoilerMedia ? 'bg-[#386646]' : 'bg-gray-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ${
                    opts.isSpoilerMedia ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-gray-700">
                Hide caption text as spoiler
              </span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...opts,
                    spoilerAllText: !opts.spoilerAllText,
                  })
                }
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                  opts.spoilerAllText
                    ? 'bg-[#CAE6D1] text-[#182B1E] border-[#9CC7A8]'
                    : 'bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-200'
                }`}
              >
                {opts.spoilerAllText ? 'All text masked' : 'Mask entire caption'}
              </button>
            </div>

            {!opts.spoilerAllText && (
              <input
                type="text"
                value={opts.spoilerText || ''}
                onChange={(e) => onChange({ ...opts, spoilerText: e.target.value })}
                placeholder="Exact word or phrase in caption to mask (optional)"
                className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 bg-gray-50/70 focus:bg-white focus:outline-hidden focus:border-[#5A916B]"
              />
            )}
          </div>
        </div>
      )}

      {/* Alt Text Tray */}
      {openTray === 'alt' && !isGhost && hasMedia && !hasPollActive && (
        <div className="bg-white border border-gray-200/90 rounded-2xl p-3.5 space-y-2 shadow-2xs animate-in fade-in duration-150">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-900">Alt Text (Accessibility)</span>
            <span className="text-[10px] font-mono text-gray-400">
              {(opts.altText || '').length}/{THREADS_MAX_ALT_TEXT}
            </span>
          </div>
          <textarea
            maxLength={THREADS_MAX_ALT_TEXT}
            value={opts.altText || ''}
            onChange={(e) => onChange({ ...opts, altText: e.target.value })}
            placeholder="Describe your photo or video for people using screen readers..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-gray-200 bg-gray-50/70 focus:bg-white focus:outline-hidden focus:border-[#5A916B] resize-none h-20"
          />
        </div>
      )}
    </div>
  );
};
