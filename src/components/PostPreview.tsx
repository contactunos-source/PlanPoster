'use client';

import React, { useState } from 'react';
import { Post, SocialAccount, SocialPlatform, PostType, PostMedia } from '@/types/social';
import { PlatformLogo } from './SocialIcons';
import {
  Heart,
  MessageCircle,
  Repeat2,
  Send,
  Bookmark,
  MoreHorizontal,
  Share2,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  Globe,
  Play,
  Volume2,
  Music2,
  Check,
  ExternalLink,
  Info,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  Ghost,
  Mail,
  Clock,
  EyeOff,
  BarChart2,
  Link2,
} from 'lucide-react';
import { PLATFORM_CONFIGS } from '@/lib/constants';
import {
  normalizeThreadsOptions,
  getValidThreadsPollOptions,
  buildThreadsTextEntities,
  isValidHttpUrl,
} from '@/lib/threadsConfig';

interface PreviewMediaImgProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
}

const PreviewMediaImg: React.FC<PreviewMediaImgProps> = ({
  src,
  fallbackSrc,
  alt,
  className = '',
}) => {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const primaryFailed = Boolean(failedUrls[src]);
  const activeSrc =
    primaryFailed && fallbackSrc && fallbackSrc !== src && !failedUrls[fallbackSrc]
      ? fallbackSrc
      : src;
  const bothFailed = Boolean(failedUrls[activeSrc]);

  if (!activeSrc || bothFailed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-gray-100 text-gray-500 p-4 text-center">
        <Info className="w-5 h-5 text-gray-400 mb-1.5" />
        <span className="text-[11px] font-semibold">Image preview loading or unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      className={className}
      onError={() => {
        setFailedUrls((prev) => ({ ...prev, [activeSrc]: true }));
      }}
    />
  );
};

interface PostPreviewProps {
  post: Partial<Post>;
  selectedPlatform: SocialPlatform;
  activeAccount?: SocialAccount;
  previewType?: PostType;
  aspectRatio?: 'original' | '1:1' | '4:5' | '9:16' | '16:9';
  mediaFitMode?: 'contain' | 'cover';
}

export const PostPreview: React.FC<PostPreviewProps> = ({
  post,
  selectedPlatform,
  activeAccount,
  previewType = 'post',
  aspectRatio = 'original',
  mediaFitMode = 'contain',
}) => {
  const [isDescExpanded, setIsDescExpanded] = useState(false);
  const [previewSlide, setPreviewSlide] = useState(0);
  const [revealThreadsSpoiler, setRevealThreadsSpoiler] = useState(false);
  const [showAltPreview, setShowAltPreview] = useState(false);

  const override =
    (activeAccount && post.accountOverrides?.[activeAccount.id]) ||
    (activeAccount && post.platformOverrides?.[activeAccount.id]) ||
    post.platformOverrides?.[selectedPlatform];
  const caption = override?.caption || post.content || '';
  const isAiGenerated = Boolean(override?.isAiGenerated ?? post.isAiGenerated);
  const collaborator = override?.collaborator || post.collaborators;
  const mediaList: PostMedia[] = (override?.media && override.media.length > 0) ? override.media : (post.media && post.media.length > 0 ? post.media : []);
  const safeSlide = Math.min(previewSlide, Math.max(0, mediaList.length - 1));
  const media = mediaList[safeSlide] || null;
  const threadsOpts =
    selectedPlatform === 'threads'
      ? normalizeThreadsOptions(override?.threads || post.platformOverrides?.threads?.threads)
      : null;

  const username = activeAccount?.username || 'your_channel';
  const displayName = activeAccount?.displayName || 'Your Channel';
  const cleanDisplayName = (displayName || 'Channel').replace(/^@/, '');
  const avatar =
    activeAccount?.avatarUrl && !activeAccount.avatarUrl.includes('unsplash.com')
      ? activeAccount.avatarUrl
      : activeAccount?.id
      ? `/api/accounts/avatar/${encodeURIComponent(activeAccount.id)}`
      : activeAccount?.platform === 'facebook' && (activeAccount?.pageId || activeAccount?.id)
      ? `https://graph.facebook.com/${(activeAccount.pageId || activeAccount.id || '').replace(/^fb_/, '')}/picture?type=large`
      : '/images/default-avatar.png';

  const effectiveRatio = override?.aspectRatio || aspectRatio;

  // Compute container aspect ratio class based on user choice
  const getMediaAspectClass = () => {
    switch (effectiveRatio) {
      case '1:1':
        return 'aspect-square';
      case '4:5':
        return 'aspect-[4/5]';
      case '9:16':
        return 'aspect-[9/16]';
      case '16:9':
        return 'aspect-video';
      case 'original':
      default:
        return media?.type === 'video' ? 'aspect-video' : 'aspect-square';
    }
  };

  const isReel = previewType === 'reel';
  const isStory = previewType === 'story';
  const isShort = previewType === 'short';
  const fitClass = mediaFitMode === 'cover' ? 'object-cover' : 'object-contain';

  return (
    <div className="w-full max-w-sm mx-auto select-none font-sans space-y-3">
      {/* 1. INSTAGRAM PREVIEW */}
      {selectedPlatform === 'instagram' && (
        isStory ? (
          /* Instagram Story Preview (Authentic 9:16 Story Canvas) */
          <div className="relative bg-black rounded-3xl overflow-hidden aspect-[9/16] text-white shadow-xl border border-gray-800 flex flex-col justify-between">
            {/* Top Segmented Story Progress Bar */}
            <div className="absolute top-2.5 left-3 right-3 z-30 flex gap-1.5">
              <div className="h-0.5 flex-1 bg-white rounded-full shadow-xs" />
              <div className="h-0.5 flex-1 bg-white/40 rounded-full" />
            </div>

            {/* Story Header */}
            <div className="relative z-30 pt-5 px-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center space-x-2">
                <div className="p-0.5 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600">
                  <img src={avatar} alt={username} className="w-7 h-7 rounded-full object-cover border border-black" />
                </div>
                <span className="font-bold text-white text-xs">{username}</span>
                <span className="text-[10px] text-white/60">Just now</span>
              </div>
              <div className="flex items-center space-x-2 text-white/80">
                <MoreHorizontal className="w-4 h-4 cursor-pointer" />
                <X className="w-4 h-4 cursor-pointer" />
              </div>
            </div>

            {/* Background Story Media */}
            <div className="absolute inset-0 z-0 bg-black flex items-center justify-center">
              {media ? (
                media.type === 'video' ? (
                  <video src={media.url} className={`w-full h-full ${fitClass}`} controls playsInline preload="metadata" />
                ) : (
                  <PreviewMediaImg src={media.thumbnailUrl || media.url} fallbackSrc={media.url} alt="Story frame" className={`w-full h-full ${fitClass}`} />
                )
              ) : (
                <div className="text-gray-500 text-xs text-center p-4">Story media placeholder</div>
              )}
            </div>

            {/* Story Music Bar (matches native Instagram Story audio bar) */}
            {override?.music?.title && (
              <div className="relative z-20 mx-3.5 mt-1">
                <div className="inline-flex items-center gap-1.5 bg-black/55 backdrop-blur-md text-white text-[11px] font-semibold px-2.5 py-1 rounded-full border border-white/15 max-w-full shadow-sm">
                  <Music2 className="w-3 h-3 text-white shrink-0" />
                  <span className="truncate">
                    {override.music.title}
                    {override.music.artist ? ` · ${override.music.artist}` : ''}
                  </span>
                </div>
              </div>
            )}

            {/* Story Text Overlay (rendered & baked onto Story image at publish) */}
            {override?.textOverlay?.text && (
              <div className={`absolute z-20 left-4 right-4 ${
                override.textOverlay.position === 'top' ? 'top-20' : override.textOverlay.position === 'bottom' ? 'bottom-20' : 'top-1/2 -translate-y-1/2'
              } text-center`}>
                <span className="inline-block bg-black/65 text-white font-bold text-sm px-4 py-2 rounded-2xl backdrop-blur-xs shadow-lg border border-white/10">
                  {override.textOverlay.text}
                </span>
              </div>
            )}

            {/* Bottom Story Interaction Bar */}
            <div className="relative z-30 p-3 pb-3.5 flex items-center space-x-2.5">
              <div className="flex-1 bg-white/20 backdrop-blur-md rounded-full px-4 py-2 text-white/70 text-xs border border-white/20">
                Send message...
              </div>
              <Heart className="w-5 h-5 text-white cursor-pointer hover:scale-110 transition-transform" />
              <Send className="w-5 h-5 text-white cursor-pointer hover:scale-110 transition-transform" />
            </div>
          </div>
        ) : isReel ? (
          /* Instagram Reels Preview */
          <div className="relative bg-black rounded-3xl overflow-hidden aspect-[9/16] text-white shadow-xl border border-gray-800 flex flex-col justify-between">
            {/* Background Media */}
            <div className="absolute inset-0 z-0 bg-black flex items-center justify-center">
              {media ? (
                media.type === 'video' ? (
                  <video src={media.url} className={`w-full h-full ${fitClass}`} autoPlay loop muted playsInline />
                ) : (
                  <PreviewMediaImg src={media.thumbnailUrl || media.url} fallbackSrc={media.url} alt="Reel media" className={`w-full h-full ${fitClass}`} />
                )
              ) : (
                <div className="text-gray-500 text-xs text-center p-4">No media attached</div>
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/80 pointer-events-none" />

              {/* Reel Visual Text Overlay */}
              {override?.textOverlay?.text && (
                <div
                  className={`absolute z-20 left-4 right-4 ${
                    override.textOverlay.position === 'top'
                      ? 'top-16'
                      : override.textOverlay.position === 'bottom'
                      ? 'bottom-24'
                      : 'top-1/2 -translate-y-1/2'
                  } text-center pointer-events-none select-none`}
                >
                  <span className="inline-block bg-black/70 text-white font-bold text-xs sm:text-sm px-3.5 py-1.5 rounded-2xl backdrop-blur-xs shadow-lg border border-white/10">
                    {override.textOverlay.text}
                  </span>
                </div>
              )}
            </div>

            {/* Top Reel Bar */}
            <div className="relative z-10 p-3.5 flex items-center justify-between text-xs font-bold">
              <span>Reels</span>
              <div className="w-6 h-6 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                <Volume2 className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Right Action Icons Column */}
            <div className="relative z-10 self-end p-3 flex flex-col items-center space-y-4 mb-2">
              <div className="flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center hover:scale-110 transition-transform">
                  <Heart className="w-5 h-5 fill-white text-white" />
                </div>
                <span className="text-[10px] font-bold mt-1">14.2K</span>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                  <MessageCircle className="w-5 h-5 text-white" />
                </div>
                <span className="text-[10px] font-bold mt-1">386</span>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                  <Send className="w-4 h-4 text-white" />
                </div>
                <span className="text-[10px] font-bold mt-1">Share</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                <MoreHorizontal className="w-4 h-4 text-white" />
              </div>
              {/* Audio Disc */}
              <div className="w-7 h-7 rounded-full border-2 border-white/60 bg-gray-900 flex items-center justify-center animate-spin">
                <div className="w-2.5 h-2.5 rounded-full bg-white" />
              </div>
            </div>

            {/* Bottom Caption & Profile Overlay */}
            <div className="relative z-10 p-3.5 space-y-2">
              <div className="flex items-center space-x-2">
                <img src={avatar} referrerPolicy="no-referrer" alt={username} className="w-7 h-7 rounded-full object-cover ring-2 ring-white/60" />
                <span className="text-xs font-bold text-white">@{username}{collaborator ? ` & @${collaborator.replace(/^@/, '')}` : ''}</span>
                {isAiGenerated && (
                  <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-white bg-black/50 border border-white/20 px-1.5 py-0.5 rounded-full backdrop-blur-xs">
                    <Sparkles className="w-2.5 h-2.5 text-purple-300" />AI
                  </span>
                )}
                <button type="button" className="text-[10px] font-bold bg-white/20 hover:bg-white/30 px-2 py-0.5 rounded-full backdrop-blur-xs">
                  Follow
                </button>
              </div>
              <p className="text-xs text-white/90 line-clamp-2 leading-relaxed">
                {caption || 'Add your Instagram Reel caption in the editor...'}
              </p>
              <div className="flex items-center space-x-1.5 text-[10px] text-white/80">
                <Music2 className="w-3 h-3" />
                <span className="truncate">
                  {override?.music?.title
                    ? `${override.music.title}${override.music.artist ? ` • ${override.music.artist}` : ''}`
                    : `Original audio • ${displayName}`}
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* Instagram Feed Post Preview */
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
            {/* Header */}
            <div className="flex items-center justify-between p-3 border-b border-gray-100">
              <div className="flex items-center space-x-2.5">
                <img src={avatar} referrerPolicy="no-referrer" alt={username} className="w-8 h-8 rounded-full object-cover ring-1 ring-gray-200" />
                <div>
                  <div className="flex items-center space-x-1.5">
                    <div className="text-xs font-bold text-gray-900 leading-tight">{collaborator ? `${username} and @${collaborator.replace(/^@/, '')}` : username}</div>
                    {isAiGenerated && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-purple-700 bg-purple-50 border border-purple-100 px-1.5 py-0.5 rounded-full">
                        <Sparkles className="w-2.5 h-2.5 text-purple-600" />AI
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-gray-500 flex items-center gap-1 max-w-[200px]">
                    {override?.music?.title ? (
                      <>
                        <Music2 className="w-2.5 h-2.5 text-gray-700 shrink-0" />
                        <span className="truncate font-medium text-gray-700">
                          {override.music.title}
                          {override.music.artist ? ` · ${override.music.artist}` : ''}
                        </span>
                      </>
                    ) : (
                      <span>Original Audio</span>
                    )}
                  </div>
                </div>
              </div>
              <MoreHorizontal className="w-4 h-4 text-gray-400 cursor-pointer" />
            </div>

            {/* Media Canvas */}
            <div className={`relative bg-neutral-950 ${getMediaAspectClass()} flex items-center justify-center overflow-hidden`}>
              {media ? (
                media.type === 'video' ? (
                  <video src={media.url} className={`w-full h-full ${fitClass}`} autoPlay loop muted playsInline />
                ) : (
                  <PreviewMediaImg src={media.thumbnailUrl || media.url} fallbackSrc={media.url} alt="Instagram Media" className={`w-full h-full ${fitClass}`} />
                )
              ) : (
                <div className="flex flex-col items-center justify-center text-gray-400 text-xs">
                  <span>No media attached</span>
                </div>
              )}

              {/* Carousel Navigation Overlays for Instagram */}
              {mediaList.length > 1 && (
                <>
                  <div className="absolute top-2.5 right-2.5 bg-black/65 backdrop-blur-xs text-white text-[10px] font-semibold px-2 py-0.5 rounded-full shadow-md z-20 pointer-events-none">
                    {safeSlide + 1}/{mediaList.length}
                  </div>
                  {safeSlide > 0 && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setPreviewSlide((s) => Math.max(0, s - 1)); }}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-xs shadow-md transition-all cursor-pointer z-20"
                      title="Previous slide"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  {safeSlide < mediaList.length - 1 && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setPreviewSlide((s) => Math.min(mediaList.length - 1, s + 1)); }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-xs shadow-md transition-all cursor-pointer z-20"
                      title="Next slide"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Actions Bar */}
            <div className="p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center space-x-3.5 text-gray-700">
                  <Heart className="w-5 h-5 hover:text-rose-500 cursor-pointer transition-colors" />
                  <MessageCircle className="w-5 h-5 cursor-pointer" />
                  <Send className="w-5 h-5 cursor-pointer" />
                </div>
                {mediaList.length > 1 && (
                  <div className="flex items-center space-x-1.5">
                    {mediaList.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setPreviewSlide(idx); }}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          idx === safeSlide ? 'w-3.5 bg-sky-500' : 'w-1.5 bg-gray-300 hover:bg-gray-400'
                        }`}
                        title={`Slide ${idx + 1}`}
                      />
                    ))}
                  </div>
                )}
                <Bookmark className="w-5 h-5 text-gray-700 cursor-pointer" />
              </div>

              <div className="text-xs font-bold text-gray-900 mb-1">Liked by social_creator and 1,842 others</div>

              {/* Caption */}
              <div className="text-xs text-gray-800 leading-snug break-words">
                <strong className="font-bold mr-1.5">{username}</strong>
                <span className="whitespace-pre-line">{caption || 'Write your Instagram caption in the composer...'}</span>
              </div>

              <div className="text-[10px] text-gray-400 mt-2 uppercase tracking-wider">Just now</div>
            </div>
          </div>
        )
      )}

      {/* 2. FACEBOOK PAGE PREVIEW */}
      {selectedPlatform === 'facebook' && (
        isStory ? (
          /* Facebook Story Preview */
          <div className="relative bg-black rounded-3xl overflow-hidden aspect-[9/16] text-white shadow-xl border border-gray-800 flex flex-col justify-between">
            {/* Top Facebook Story Bar */}
            <div className="absolute top-2.5 left-3 right-3 z-30 flex gap-1.5">
              <div className="h-0.5 flex-1 bg-white rounded-full" />
              <div className="h-0.5 flex-1 bg-white/40 rounded-full" />
            </div>
            <div className="relative z-30 pt-5 px-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center space-x-2">
                <div className="p-0.5 rounded-full bg-blue-600">
                  <img src={avatar} alt={displayName} className="w-7 h-7 rounded-full object-cover border border-black" />
                </div>
                <span className="font-bold text-white text-xs">{displayName}</span>
                <span className="text-[10px] text-white/60">Facebook Story</span>
              </div>
              <X className="w-4 h-4 text-white/80" />
            </div>

            {/* Story Media */}
            <div className="absolute inset-0 z-0 bg-black flex items-center justify-center">
              {media ? (
                media.type === 'video' ? (
                  <video src={media.url} className={`w-full h-full ${fitClass}`} autoPlay loop muted playsInline />
                ) : (
                  <PreviewMediaImg src={media.thumbnailUrl || media.url} fallbackSrc={media.url} alt="Facebook Story frame" className={`w-full h-full ${fitClass}`} />
                )
              ) : (
                <div className="text-gray-500 text-xs">Facebook Story media</div>
              )}
            </div>

            {/* Bottom reply to Story */}
            <div className="relative z-30 p-3 pb-3.5 flex items-center space-x-2">
              <div className="flex-1 bg-white/20 backdrop-blur-md rounded-full px-4 py-2 text-white/70 text-xs border border-white/20">
                Reply to {displayName}...
              </div>
              <ThumbsUp className="w-5 h-5 text-blue-500 fill-blue-500" />
            </div>
          </div>
        ) : isReel ? (
          /* Facebook Reel Preview */
          <div className="relative bg-black rounded-3xl overflow-hidden aspect-[9/16] text-white shadow-xl border border-gray-800 flex flex-col justify-between">
            <div className="absolute inset-0 z-0 bg-black flex items-center justify-center">
              {media ? (
                media.type === 'video' ? (
                  <video src={media.url} className={`w-full h-full ${fitClass}`} autoPlay loop muted playsInline />
                ) : (
                  <PreviewMediaImg src={media.thumbnailUrl || media.url} fallbackSrc={media.url} alt="Facebook Reel frame" className={`w-full h-full ${fitClass}`} />
                )
              ) : (
                <div className="text-gray-500 text-xs">Facebook Reel media</div>
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/80 pointer-events-none" />
            </div>

            <div className="relative z-10 p-3.5 flex items-center justify-between text-xs font-bold">
              <span>Facebook Reel</span>
              <Volume2 className="w-3.5 h-3.5" />
            </div>

            <div className="relative z-10 self-end p-3 flex flex-col items-center space-y-4 mb-2">
              <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                <ThumbsUp className="w-5 h-5 text-white" />
              </div>
              <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                <MessageCircle className="w-5 h-5 text-white" />
              </div>
              <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                <Share2 className="w-4 h-4 text-white" />
              </div>
            </div>

            <div className="relative z-10 p-3.5 space-y-1.5">
              <div className="flex items-center space-x-2">
                <img src={avatar} alt={displayName} className="w-7 h-7 rounded-full object-cover border border-white" />
                <span className="text-xs font-bold text-white">{displayName}</span>
              </div>
              <p className="text-xs text-white/90 line-clamp-2 leading-relaxed">
                {caption || 'Facebook Reel description...'}
              </p>
            </div>
          </div>
        ) : (
          /* Facebook Feed Post Preview */
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
            {/* Header */}
            <div className="p-3.5 flex items-center justify-between border-b border-gray-100">
              <div className="flex items-center space-x-2.5">
                <img src={avatar} referrerPolicy="no-referrer" alt={displayName} className="w-10 h-10 rounded-full object-cover border border-gray-200" />
                <div>
                  <div className="flex items-center space-x-1.5">
                    <div className="text-xs font-bold text-gray-900 leading-tight">{displayName}</div>
                    {isAiGenerated && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-purple-700 bg-purple-50 border border-purple-100 px-1.5 py-0.5 rounded-full">
                        <Sparkles className="w-2.5 h-2.5 text-purple-600" />AI info
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-gray-500 flex items-center space-x-1 mt-0.5">
                    <span>Just now</span>
                    <span>·</span>
                    <Globe className="w-3 h-3 text-gray-400" />
                  </div>
                </div>
              </div>
              <MoreHorizontal className="w-4 h-4 text-gray-400 cursor-pointer" />
            </div>

            {/* Caption text */}
            <div className="px-3.5 py-2.5 text-xs text-gray-900 whitespace-pre-line leading-relaxed break-words">
              {caption || 'Add your Facebook post description here...'}
            </div>

            {/* Media Asset */}
            {media && (
              <div className={`relative bg-neutral-950 ${getMediaAspectClass()} flex items-center justify-center overflow-hidden border-y border-gray-100 group`}>
                {media.type === 'video' ? (
                  <video src={media.url} className={`w-full h-full ${fitClass}`} controls playsInline />
                ) : (
                  <PreviewMediaImg src={media.thumbnailUrl || media.url} fallbackSrc={media.url} alt="Facebook Post Media" className={`w-full h-full ${fitClass}`} />
                )}
                {mediaList.length > 1 && (
                  <>
                    <div className="absolute top-2.5 right-2.5 bg-black/65 backdrop-blur-xs text-white text-[10px] font-semibold px-2 py-0.5 rounded-full shadow-md z-10 pointer-events-none">
                      {safeSlide + 1}/{mediaList.length}
                    </div>
                    {safeSlide > 0 && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setPreviewSlide((s) => Math.max(0, s - 1)); }}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-xs shadow-md transition-all cursor-pointer z-10"
                        title="Previous photo"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    )}
                    {safeSlide < mediaList.length - 1 && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setPreviewSlide((s) => Math.min(mediaList.length - 1, s + 1)); }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-xs shadow-md transition-all cursor-pointer z-10"
                        title="Next photo"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                    <div className="absolute bottom-2.5 inset-x-0 flex justify-center items-center gap-1.5 z-10">
                      {mediaList.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setPreviewSlide(idx); }}
                          className={`rounded-full transition-all cursor-pointer ${
                            idx === safeSlide ? 'w-2 h-2 bg-blue-500 ring-2 ring-white/50' : 'w-1.5 h-1.5 bg-white/60 hover:bg-white'
                          }`}
                          title={`Photo ${idx + 1}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Social Stats Summary */}
            <div className="px-3.5 py-2 flex items-center justify-between text-[11px] text-gray-500 border-b border-gray-100">
              <div className="flex items-center space-x-1">
                <span className="text-sm">👍💙</span>
                <span className="font-semibold text-gray-700">482</span>
              </div>
              <span>34 comments • 12 shares</span>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-3 p-1 text-xs text-gray-600 font-semibold text-center">
              <button type="button" className="flex items-center justify-center space-x-1.5 py-2 hover:bg-gray-50 rounded-lg transition-colors cursor-pointer">
                <ThumbsUp className="w-4 h-4 text-gray-500" />
                <span>Like</span>
              </button>
              <button type="button" className="flex items-center justify-center space-x-1.5 py-2 hover:bg-gray-50 rounded-lg transition-colors cursor-pointer">
                <MessageCircle className="w-4 h-4 text-gray-500" />
                <span>Comment</span>
              </button>
              <button type="button" className="flex items-center justify-center space-x-1.5 py-2 hover:bg-gray-50 rounded-lg transition-colors cursor-pointer">
                <Share2 className="w-4 h-4 text-gray-500" />
                <span>Share</span>
              </button>
            </div>
          </div>
        )
      )}

      {/* 3. YOUTUBE PREVIEW (Watch Card or Shorts or Community Post) */}
      {selectedPlatform === 'youtube' && (
        isShort ? (
          /* YouTube Shorts Preview */
          <div className="relative bg-black rounded-3xl overflow-hidden aspect-[9/16] text-white shadow-xl border border-gray-800 flex flex-col justify-between">
            <div className="absolute inset-0 z-0 bg-black flex items-center justify-center">
              {media ? (
                media.type === 'video' ? (
                  <video src={media.url} className={`w-full h-full ${fitClass}`} autoPlay loop muted playsInline />
                ) : (
                  <img src={media.thumbnailUrl || media.url} alt="Shorts frame" className={`w-full h-full ${fitClass}`} />
                )
              ) : (
                <div className="text-gray-500 text-xs">Attach video for Shorts</div>
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/80 pointer-events-none" />
            </div>

            <div className="relative z-10 p-3.5 flex items-center justify-between">
              <div className="flex items-center space-x-1 bg-red-600 px-2 py-0.5 rounded text-[10px] font-black tracking-wider uppercase">
                <span>Shorts</span>
              </div>
              <div className="flex items-center space-x-3 text-white">
                <Volume2 className="w-4 h-4" />
                <MoreHorizontal className="w-4 h-4" />
              </div>
            </div>

            <div className="relative z-10 self-end p-3 flex flex-col items-center space-y-4 mb-2">
              <div className="flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                  <ThumbsUp className="w-5 h-5 text-white" />
                </div>
                <span className="text-[10px] font-bold mt-1">28K</span>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                  <ThumbsDown className="w-5 h-5 text-white" />
                </div>
                <span className="text-[10px] font-bold mt-1">Dislike</span>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                  <MessageCircle className="w-5 h-5 text-white" />
                </div>
                <span className="text-[10px] font-bold mt-1">1.2K</span>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-xs flex items-center justify-center">
                  <Share2 className="w-4 h-4 text-white" />
                </div>
                <span className="text-[10px] font-bold mt-1">Share</span>
              </div>
              <div className="w-8 h-8 rounded-lg bg-gray-900 border border-white/40 flex items-center justify-center">
                <Music2 className="w-4 h-4 text-white" />
              </div>
            </div>

            <div className="relative z-10 p-3.5 space-y-2">
              <div className="flex items-center space-x-2">
                <img src={avatar} referrerPolicy="no-referrer" alt={displayName} className="w-7 h-7 rounded-full object-cover" />
                <span className="text-xs font-bold text-white">@{username}</span>
                <span className="bg-red-600 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                  Subscribe
                </span>
              </div>
              {isAiGenerated && (
                <div className="mb-1 inline-flex items-center gap-1 text-[9px] font-semibold text-white bg-black/60 border border-white/20 px-2 py-0.5 rounded-full backdrop-blur-xs">
                  <Sparkles className="w-2.5 h-2.5 text-blue-300" />Altered content
                </div>
              )}
              <h4 className="text-xs font-bold text-white leading-snug line-clamp-2">
                {override?.title || post.platformOverrides?.youtube?.title || caption.split('\n')[0] || 'Shorts Video Title'}
              </h4>
            </div>
          </div>
        ) : (
          /* YouTube Standard Post / Video Watch Card */
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
            <div className="p-3.5 pb-2.5 flex items-center justify-between border-b border-gray-100">
              <div className="flex items-center space-x-2.5 min-w-0">
                <img src={avatar} referrerPolicy="no-referrer" alt={displayName} className="w-8 h-8 rounded-full object-cover shrink-0" />
                <div className="min-w-0">
                  <h5 className="text-xs font-bold text-gray-900 truncate">{displayName}</h5>
                  <span className="text-[10px] text-gray-400 block">{previewType === 'post' ? 'YouTube Community Post' : 'YouTube Video'}</span>
                </div>
              </div>
              <button type="button" className="px-3 py-1 rounded-full bg-red-600 text-white text-xs font-bold shrink-0">
                Subscribe
              </button>
            </div>

            {isAiGenerated && (
              <div className="mx-3.5 mt-2.5 px-2.5 py-1.5 rounded-lg bg-gray-50 border border-gray-200/80 flex items-center space-x-1.5 text-[11px] text-gray-600">
                <Sparkles className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <span>Altered or synthetic content disclosed</span>
              </div>
            )}
            <div className="px-3.5 pt-3 pb-2 text-xs text-gray-800 leading-relaxed whitespace-pre-line">
              {caption || 'Enter your post caption in the composer...'}
            </div>

            {media && (
              <div className="px-3.5 pb-3">
                {media.type === 'video' ? (
                  <div className={`relative ${getMediaAspectClass()} bg-black rounded-xl overflow-hidden flex items-center justify-center`}>
                    <video src={media.url} className="w-full h-full object-contain" controls />
                  </div>
                ) : (
                  <div className={`rounded-xl overflow-hidden border border-gray-100 bg-gray-50 ${getMediaAspectClass()} flex items-center justify-center`}>
                    <img src={media.thumbnailUrl || media.url} alt="YouTube post media" className={`w-full h-full ${fitClass}`} />
                  </div>
                )}
              </div>
            )}

            <div className="px-3.5 py-2.5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
              <div className="flex items-center space-x-2">
                <div className="flex items-center bg-gray-100 rounded-full px-3 py-1 font-semibold space-x-1.5">
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span>Like</span>
                  <span className="text-gray-300">|</span>
                  <ThumbsDown className="w-3.5 h-3.5" />
                </div>
                <div className="flex items-center bg-gray-100 rounded-full px-3 py-1 font-semibold space-x-1">
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </div>
              </div>
              <span className="text-[10px] text-gray-400">Public</span>
            </div>
          </div>
        )
      )}

      {/* 4. THREADS PREVIEW */}
      {selectedPlatform === 'threads' && (() => {
        const isGhost = threadsOpts?.mode === 'ghost';
        const validPoll = !isGhost ? getValidThreadsPollOptions(threadsOpts?.pollOptions) : [];
        const hasPoll = validPoll.length >= 2;
        const activeThreadsMedia = !isGhost && !hasPoll ? media : null;
        const hasLink = !isGhost && !hasPoll && !activeThreadsMedia && isValidHttpUrl(threadsOpts?.linkAttachment);
        const spoilerEntities = buildThreadsTextEntities(caption, threadsOpts);
        const hasTextSpoilers = spoilerEntities.length > 0;
        const hasSpoilerMedia = Boolean(threadsOpts?.isSpoilerMedia) && Boolean(activeThreadsMedia);
        const hasAltText = Boolean(threadsOpts?.altText?.trim()) && Boolean(activeThreadsMedia);

        let linkHost = '';
        if (hasLink && threadsOpts?.linkAttachment) {
          try {
            linkHost = new URL(threadsOpts.linkAttachment.trim()).hostname.replace(/^www\./, '');
          } catch {
            linkHost = threadsOpts.linkAttachment.trim();
          }
        }

        const renderThreadsCaption = () => {
          if (!caption) {
            return <span className="text-gray-400">Start a thread...</span>;
          }
          if (!hasTextSpoilers || revealThreadsSpoiler) {
            return (
              <>
                {caption}
                {hasTextSpoilers && (
                  <button
                    type="button"
                    onClick={() => setRevealThreadsSpoiler(false)}
                    className="ml-2 inline-flex items-center gap-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600 hover:bg-gray-200 transition-colors"
                  >
                    <EyeOff className="w-2.5 h-2.5" />
                    Hide spoiler
                  </button>
                )}
              </>
            );
          }

          const segments: React.ReactNode[] = [];
          let cursor = 0;
          spoilerEntities.forEach((entity, idx) => {
            if (entity.offset > cursor) {
              segments.push(<span key={`plain-${idx}`}>{caption.slice(cursor, entity.offset)}</span>);
            }
            const end = Math.min(caption.length, entity.offset + entity.length);
            segments.push(
              <button
                key={`spoiler-${idx}`}
                type="button"
                onClick={() => setRevealThreadsSpoiler(true)}
                title="Click to reveal spoiler"
                className="inline-block align-baseline rounded bg-gray-200/90 px-1.5 py-0.5 text-gray-900 blur-[4px] hover:blur-[2px] transition-all cursor-pointer select-none"
              >
                {caption.slice(entity.offset, end)}
              </button>
            );
            cursor = end;
          });
          if (cursor < caption.length) {
            segments.push(<span key="plain-tail">{caption.slice(cursor)}</span>);
          }
          return segments;
        };

        return (
          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm text-gray-900 space-y-3">
            {isGhost && (
              <div className="flex items-center justify-between rounded-xl bg-[#CAE6D1]/35 border border-[#9CC7A8]/50 px-2.5 py-1.5 text-[11px] font-medium text-[#182B1E]">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Ghost className="w-3.5 h-3.5 text-[#386646]" />
                  Ghost Post
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#386646]">
                  <Clock className="w-3 h-3" />
                  24h left · Replies to DMs
                </span>
              </div>
            )}

            <div className="flex items-start space-x-3">
              <div className="relative">
                <img
                  src={avatar}
                  referrerPolicy="no-referrer"
                  alt={username}
                  className="w-9 h-9 rounded-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/images/default-avatar.png';
                  }}
                />
                <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-black text-white text-[10px] flex items-center justify-center font-bold">
                  +
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-gray-900">{username}</span>
                  <span className="text-[11px] text-gray-400">{isGhost ? 'Ghost · 24h' : '3m'}</span>
                </div>

                {isGhost ? (
                  <div className="mt-2 rounded-2xl rounded-tl-md border-2 border-dashed border-gray-300 bg-gray-50/80 px-3.5 py-2.5">
                    <p className="text-xs text-gray-900 whitespace-pre-line leading-relaxed">
                      {renderThreadsCaption()}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-gray-900 mt-1.5 whitespace-pre-line leading-relaxed">
                    {renderThreadsCaption()}
                  </p>
                )}

                {hasTextSpoilers && !revealThreadsSpoiler && (
                  <button
                    type="button"
                    onClick={() => setRevealThreadsSpoiler(true)}
                    className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#386646] hover:underline"
                  >
                    <EyeOff className="w-3 h-3" />
                    Tap blurred text to preview spoiler
                  </button>
                )}

                {/* Interactive Threads Poll Preview */}
                {hasPoll && (
                  <div className="mt-3 space-y-1.5 rounded-2xl border border-gray-200 bg-gray-50/70 p-2.5">
                    {validPoll.map((opt, idx) => (
                      <div
                        key={`poll-opt-${idx}`}
                        className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-800 shadow-2xs"
                      >
                        <span className="truncate">{opt}</span>
                        <span className="text-[10px] font-semibold text-gray-400">0%</span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-1 px-1 text-[10px] font-medium text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <BarChart2 className="w-3 h-3 text-[#386646]" />
                        24h poll
                      </span>
                      <span>0 votes</span>
                    </div>
                  </div>
                )}

                {/* Rich Link Attachment Preview */}
                {hasLink && threadsOpts?.linkAttachment && (
                  <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50/80 px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-[#CAE6D1]/50 text-[#386646] flex items-center justify-center shrink-0">
                        <Link2 className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-gray-900 truncate">{linkHost}</p>
                        <p className="text-[10px] text-gray-500 truncate">{threadsOpts.linkAttachment.trim()}</p>
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  </div>
                )}

                {/* Media Preview (Hidden on Ghost Posts or Polls) */}
                {activeThreadsMedia && (
                  <div className={`mt-3 relative rounded-2xl overflow-hidden border border-gray-200 bg-neutral-950 ${getMediaAspectClass()} flex items-center justify-center`}>
                    {activeThreadsMedia.type === 'video' ? (
                      <video src={activeThreadsMedia.url} className={`w-full h-full ${fitClass}`} controls />
                    ) : (
                      <PreviewMediaImg src={activeThreadsMedia.thumbnailUrl || activeThreadsMedia.url} fallbackSrc={activeThreadsMedia.url} alt={threadsOpts?.altText || 'Threads media'} className={`w-full h-full ${fitClass}`} />
                    )}

                    {hasSpoilerMedia && !revealThreadsSpoiler && (
                      <button
                        type="button"
                        onClick={() => setRevealThreadsSpoiler(true)}
                        className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-black/65 backdrop-blur-md text-white px-4 text-center cursor-pointer"
                      >
                        <EyeOff className="w-5 h-5" />
                        <span className="text-xs font-bold">Spoiler</span>
                        <span className="text-[10px] text-white/80">Tap to reveal media</span>
                      </button>
                    )}

                    {hasSpoilerMedia && revealThreadsSpoiler && (
                      <button
                        type="button"
                        onClick={() => setRevealThreadsSpoiler(false)}
                        className="absolute top-2 right-2 z-10 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-black"
                      >
                        <EyeOff className="w-2.5 h-2.5" />
                        Hide spoiler
                      </button>
                    )}

                    {hasAltText && (
                      <>
                        {showAltPreview && (
                          <div className="absolute bottom-9 left-2 right-2 z-20 rounded-xl bg-black/85 backdrop-blur-sm text-white p-2.5 text-[11px] leading-snug shadow-lg border border-white/15">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-bold text-[10px] uppercase tracking-wider text-[#CAE6D1]">
                                Image description (ALT)
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowAltPreview(false)}
                                className="text-white/70 hover:text-white cursor-pointer"
                                aria-label="Close ALT preview"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                            <p className="text-white/95 break-words">{threadsOpts?.altText}</p>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowAltPreview((prev) => !prev)}
                          title={threadsOpts?.altText}
                          className="absolute bottom-2 left-2 z-10 rounded bg-black/80 hover:bg-black px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white cursor-pointer transition-colors"
                        >
                          ALT
                        </button>
                      </>
                    )}

                    {mediaList.length > 1 && (
                      <>
                        <span className="absolute top-2 left-2 z-10 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
                          {safeSlide + 1} / {mediaList.length}
                        </span>
                        {safeSlide > 0 && (
                          <button
                            type="button"
                            onClick={() => setPreviewSlide((prev) => Math.max(0, prev - 1))}
                            aria-label="Previous slide"
                            className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {safeSlide < mediaList.length - 1 && (
                          <button
                            type="button"
                            onClick={() => setPreviewSlide((prev) => Math.min(mediaList.length - 1, prev + 1))}
                            aria-label="Next slide"
                            className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}

                {isGhost ? (
                  <div className="flex items-center justify-between text-gray-500 text-xs mt-3 pt-1">
                    <div className="flex items-center space-x-4">
                      <Heart className="w-4 h-4 hover:text-rose-500 cursor-pointer" />
                      <Mail className="w-4 h-4 text-[#386646] cursor-pointer" />
                    </div>
                    <span className="text-[10px] text-gray-400">Replies go to DM</span>
                  </div>
                ) : (
                  <div className="flex items-center space-x-4 text-gray-700 text-xs mt-3 pt-1">
                    <Heart className="w-4 h-4 hover:text-rose-500 cursor-pointer" />
                    <MessageCircle className="w-4 h-4 cursor-pointer" />
                    <Repeat2 className="w-4 h-4 cursor-pointer" />
                    <Send className="w-4 h-4 cursor-pointer" />
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 5. LINKEDIN PREVIEW */}
      {selectedPlatform === 'linkedin' && (
        <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm text-gray-900 space-y-3">
          <div className="flex items-start justify-between">
            <div className="flex items-center space-x-2.5">
              <img
                src={avatar}
                referrerPolicy="no-referrer"
                alt={displayName}
                className="w-10 h-10 rounded-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/images/default-avatar.png';
                }}
              />
              <div>
                <h4 className="text-xs font-bold text-gray-900">{displayName}</h4>
                <p className="text-[10px] text-gray-500">Creator & Agency Lead • 1st</p>
                <p className="text-[10px] text-gray-400">Just now • 🌐</p>
              </div>
            </div>
            <button type="button" className="text-xs font-bold text-[#0A66C2] hover:bg-blue-50 px-2 py-1 rounded-lg">
              + Follow
            </button>
          </div>

          <p className="text-xs text-gray-800 whitespace-pre-line leading-relaxed">
            {caption || 'Share your insights with your professional network...'}
          </p>

          {media && (
            <div className={`rounded-xl overflow-hidden border border-gray-200 bg-neutral-950 ${getMediaAspectClass()} flex items-center justify-center`}>
              {media.type === 'video' ? (
                <video src={media.url} className={`w-full h-full ${fitClass}`} controls />
              ) : (
                <PreviewMediaImg src={media.thumbnailUrl || media.url} fallbackSrc={media.url} alt="LinkedIn media" className={`w-full h-full ${fitClass}`} />
              )}
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-b border-gray-100 pb-2">
            <span>👍💡❤️ 128</span>
            <span>24 comments • 6 reposts</span>
          </div>

          <div className="grid grid-cols-4 gap-1 text-xs font-semibold text-gray-600 text-center">
            <div className="flex items-center justify-center space-x-1 py-1.5 hover:bg-gray-50 rounded cursor-pointer">
              <ThumbsUp className="w-3.5 h-3.5" />
              <span>Like</span>
            </div>
            <div className="flex items-center justify-center space-x-1 py-1.5 hover:bg-gray-50 rounded cursor-pointer">
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Comment</span>
            </div>
            <div className="flex items-center justify-center space-x-1 py-1.5 hover:bg-gray-50 rounded cursor-pointer">
              <Repeat2 className="w-3.5 h-3.5" />
              <span>Repost</span>
            </div>
            <div className="flex items-center justify-center space-x-1 py-1.5 hover:bg-gray-50 rounded cursor-pointer">
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </div>
          </div>
        </div>
      )}

      {/* Preview Accuracy Disclaimer */}
      <div className="text-[10px] text-gray-400 text-center leading-relaxed px-2 flex items-center justify-center space-x-1">
        <Info className="w-3 h-3 text-gray-400 shrink-0" />
        <span>Simulated layout preview. Real presentation may adapt by device and platform app version.</span>
      </div>
    </div>
  );
};
