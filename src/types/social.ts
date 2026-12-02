export type SocialPlatform =
  | 'bluesky'
  | 'facebook'
  | 'instagram'
  | 'linkedin'
  | 'pinterest'
  | 'threads'
  | 'tiktok'
  | 'twitter'
  | 'youtube';

export type PostType = 'post' | 'reel' | 'story' | 'video' | 'short' | 'carousel';

export type PostStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'needs_approval' | 'partially_published';

export interface SocialAccount {
  id: string;
  userId?: string;
  platform: SocialPlatform;
  username: string;
  displayName: string;
  avatarUrl: string;
  accountType?: 'page' | 'profile' | 'creator' | 'business' | 'channel';
  tokenExpiresAt?: string;
  status: 'connected' | 'expired' | 'rate_limited' | 'error';
  followersCount?: number;
  externalId?: string;
  accessToken?: string;
  refreshToken?: string;
  pageId?: string;
}

export interface ThreadsOptions {
  mode: 'thread' | 'ghost';
  linkAttachment?: string;
  altText?: string;
  pollOptions?: string[];
  isSpoilerMedia?: boolean;
  spoilerText?: string;
  spoilerAllText?: boolean;
}

export interface PlatformCaptionOverride {
  caption: string;
  title?: string; // For YouTube
  collaborator?: string; // For IG
  isAiGenerated?: boolean;
  media?: PostMedia[]; // Per-platform customized media assets
  postType?: string; // Per-platform format (post, reel, story, video, short)
  aspectRatio?: '1:1' | '4:5' | '9:16' | '16:9';
  music?: { title: string; artist?: string; audioUrl?: string; audioName?: string; audioId?: string };
  textOverlay?: { text: string; position?: string; style?: string };
  topics?: string[];
  productTags?: string[];
  linkSticker?: { url: string; text?: string; bakeVisual?: boolean };
  mentions?: string[];
  threads?: ThreadsOptions;
  // YouTube Studio specific metadata
  thumbnailUrl?: string;
  tags?: string[];
  categoryId?: string;
  madeForKids?: boolean; // COPPA compliance (selfDeclaredMadeForKids)
  privacyStatus?: 'public' | 'unlisted' | 'private';
  playlistId?: string;
  commentModeration?: 'allow_all' | 'hold_inappropriate' | 'disable';
  recordingDate?: string;
  videoLocation?: string;
}

export interface ImageEditMetadata {
  aspectRatio: 'freeform' | 'original' | '3:4' | '4:5' | '1:1' | '9:16' | '1.91:1';
  rotation: number; // 0, 90, 180, 270
  flipH: boolean;
  flipV: boolean;
  straighten: number; // -45 to +45
  zoom: number;
  cropRect?: { x: number; y: number; width: number; height: number };
}

export interface PostMedia {
  id: string;
  url: string;
  name: string;
  type: 'image' | 'video';
  thumbnailUrl?: string;
  size?: number; // bytes
  aspectRatio?: string;
  duration?: number; // seconds
  order?: number; // 0-based slide order for carousels
  originalUrl?: string; // pristine unedited image source URL
  editMetadata?: ImageEditMetadata;
}

export interface PlatformPostMetrics {
  views?: number | null;
  impressions?: number | null;
  reach?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saved?: number | null;
  clicks?: number | null;
  engagementRate?: number | null;
  lastFetchedAt: string;
  fetchStatus: 'success' | 'rate_limited' | 'permission_error' | 'not_supported' | 'failed';
  errorMessage?: string;
  externalPostId: string;
  platform: SocialPlatform;
  rawDetails?: Record<string, unknown>;
}

export interface Post {
  id: string;
  userId?: string;
  workspaceId: string;
  content: string; // Main caption
  media: PostMedia[];
  targetAccountIds: string[];
  postType: PostType;
  platformOverrides: Record<string, PlatformCaptionOverride>;
  accountOverrides?: Record<string, PlatformCaptionOverride>;
  tags: string[];
  collaborators?: string;
  isAiGenerated?: boolean;
  musicTitle?: string;
  productTags?: string[];
  stickers?: string[];
  publishMode?: string;
  scheduledFor?: string; // ISO string
  publishedAt?: string;
  status: PostStatus;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    name: string;
    avatar: string;
  };
  analytics?: Record<string, PlatformPostMetrics>;
  results?: Record<
    string,
    {
      status: 'success' | 'failed' | 'pending' | 'action_required';
      platform?: string;
      accountName?: string;
      externalPostId?: string;
      externalPostUrl?: string;
      errorMessage?: string;
      actionType?: string;
      publishedAt?: string;
      timestamp?: string;
      analytics?: PlatformPostMetrics;
    }
  >;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  avatar?: string;
  role: 'owner' | 'admin' | 'editor' | 'viewer';
  connectedAccounts: SocialAccount[];
}

export interface AnalyticsMetric {
  date: string;
  impressions: number;
  engagements: number;
  clicks: number;
  followersGained: number;
}

export interface PlatformConfig {
  name: string;
  color: string;
  icon: string;
  charLimit: number;
  supportsVideo: boolean;
  supportsImages: boolean;
  supportsReels: boolean;
  supportsStories: boolean;
  aspectRatioGuidelines: string;
  apiDocsUrl: string;
}
