import { NextRequest } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getSafeAccessToken, decryptToken, createInternalDispatchToken } from '@/lib/encryption';
import {
  INTERNAL_DISPATCH_HEADER,
  enforceServerPublishQuota,
  releasePostQuotaOnFailure,
} from '@/lib/publishGuard';
import { PostStatus, ThreadsOptions } from '@/types/social';
import { POST as publishFacebookPOST } from '@/app/api/facebook/publish/route';
import { POST as publishInstagramPOST } from '@/app/api/instagram/publish/route';
import { POST as publishThreadsPOST } from '@/app/api/threads/publish/route';
import { POST as publishLinkedinPOST } from '@/app/api/linkedin/publish/route';
import { POST as publishYoutubePOST } from '@/app/api/youtube/publish/route';

const STALE_PUBLISHING_THRESHOLD_MS = 90 * 1000;
const MANUAL_RETRY_PUBLISHING_COOLDOWN_MS = 30 * 1000;
const CHANNEL_TIMEOUT_MS = 52 * 1000;
const MAX_STALE_RECOVERY_ATTEMPTS = 2;

export interface ServerChannelResult {
  status: 'success' | 'failed' | 'pending' | 'action_required';
  platform?: string;
  accountName?: string;
  externalPostId?: string;
  externalPostUrl?: string;
  errorMessage?: string;
  actionType?: string;
  publishedAt?: string;
  timestamp: string;
  latencyMs?: number;
}

export interface ServerDispatchResult {
  success: boolean;
  postId: string;
  executed: boolean;
  reason?: string;
  status?: PostStatus;
  publishedCount: number;
  failedCount: number;
  results?: Record<string, ServerChannelResult>;
  post?: Record<string, unknown>;
  logs: string[];
}

export interface CronSweepResult {
  success: boolean;
  timestamp: string;
  publishedCount: number;
  failedCount: number;
  recoveredCount: number;
  processedPostIds: string[];
  logs: string[];
  error?: string;
}

interface DbMediaItem {
  id?: string;
  url?: string;
  type?: 'image' | 'video' | string;
  thumbnailUrl?: string;
  order?: number;
}

interface DbPlatformOverride {
  caption?: string;
  title?: string;
  collaborator?: string;
  isAiGenerated?: boolean;
  media?: DbMediaItem[];
  postType?: string;
  music?: { title?: string; artist?: string; audioName?: string; audioId?: string };
  thumbnailUrl?: string;
  tags?: string[];
  categoryId?: string;
  madeForKids?: boolean;
  privacyStatus?: string;
  playlistId?: string;
  recordingDate?: string;
  videoLocation?: string;
  threads?: ThreadsOptions;
}

interface DbPostRow {
  id: string;
  workspace_id?: string | null;
  content?: string | null;
  media?: DbMediaItem[] | null;
  target_account_ids?: string[] | null;
  post_type?: string | null;
  platform_overrides?: (Record<string, DbPlatformOverride | undefined> & {
    account_overrides?: Record<string, DbPlatformOverride | undefined>;
    youtube?: DbPlatformOverride;
    threads?: DbPlatformOverride;
  }) | null;
  tags?: string[] | null;
  collaborators?: string | string[] | null;
  is_ai_generated?: boolean | null;
  scheduled_for?: string | null;
  published_at?: string | null;
  status: PostStatus;
  results?: Record<string, ServerChannelResult> | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface DbAccountRow {
  id: string;
  platform: string;
  display_name?: string | null;
  username?: string | null;
  page_id?: string | null;
  account_type?: string | null;
  access_token?: string | null;
  refresh_token?: string | null;
}

interface DbScheduledJobRow {
  id: string;
  account_id: string;
  attempts?: number | null;
  status?: string | null;
}

function extractTokens(account: DbAccountRow): { accessToken: string; refreshToken?: string } {
  const rawAccess = (account.access_token || '').trim();
  const decryptedAccess = rawAccess ? decryptToken(rawAccess) : '';
  let accessToken = getSafeAccessToken(rawAccess);
  let refreshToken = account.refresh_token ? decryptToken(account.refresh_token.trim()) : undefined;

  if (decryptedAccess.startsWith('{')) {
    try {
      const parsed = JSON.parse(decryptedAccess) as {
        access_token?: string;
        refresh_token?: string;
      };
      if (parsed.access_token) accessToken = parsed.access_token;
      if (!refreshToken && parsed.refresh_token) refreshToken = parsed.refresh_token;
    } catch {
      // Keep getSafeAccessToken fallback
    }
  }

  return { accessToken, refreshToken };
}

async function invokeJsonRoute(
  handler: (req: NextRequest) => Promise<Response>,
  internalPath: string,
  payload: Record<string, unknown>,
  meta?: { postId?: string; workspaceId?: string | null }
): Promise<Record<string, unknown>> {
  const internalToken = createInternalDispatchToken({
    postId: meta?.postId,
    workspaceId: meta?.workspaceId || undefined,
  });
  const bodyPayload = {
    ...payload,
    ...(meta?.postId ? { postId: meta.postId } : {}),
    ...(meta?.workspaceId ? { workspaceId: meta.workspaceId } : {}),
  };
  const req = new NextRequest(`http://localhost${internalPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [INTERNAL_DISPATCH_HEADER]: internalToken,
    },
    body: JSON.stringify(bodyPayload),
  });

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`Publishing request timed out after ${Math.round(CHANNEL_TIMEOUT_MS / 1000)}s`));
    }, CHANNEL_TIMEOUT_MS);
  });

  try {
    const res = await Promise.race([handler(req), timeoutPromise]);
    const text = await res.text();
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      return {
        success: false,
        error: text ? text.slice(0, 240) : `HTTP ${res.status} from ${internalPath}`,
      };
    }
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

function isMediaVideo(media: DbMediaItem[], postType?: string | null): boolean {
  if (postType === 'video' || postType === 'reel' || postType === 'short') return true;
  return media.some((m) => {
    if (m.type === 'video') return true;
    const url = (m.url || '').toLowerCase();
    return /\.(mp4|mov|webm|m4v|avi|mkv)(\?|$)/i.test(url) || url.startsWith('data:video/');
  });
}

function resolveAccountOverride(post: DbPostRow, account: DbAccountRow): DbPlatformOverride {
  const overrides = post.platform_overrides;
  if (!overrides || typeof overrides !== 'object') return {};

  const directAcc = overrides[account.id];
  if (directAcc && typeof directAcc === 'object') return directAcc;

  const nestedAcc = overrides.account_overrides?.[account.id];
  if (nestedAcc && typeof nestedAcc === 'object') return nestedAcc;

  const byPlatform = overrides[account.platform];
  if (byPlatform && typeof byPlatform === 'object') return byPlatform;

  return {};
}

async function finalizePostFailure(
  post: DbPostRow,
  postResults: Record<string, ServerChannelResult>,
  publishedCount: number,
  failedCount: number,
  errorMessage: string
): Promise<{ status: PostStatus; post: Record<string, unknown> | null }> {
  const finishedAt = new Date().toISOString();
  const status: PostStatus =
    publishedCount > 0 && failedCount > 0
      ? 'partially_published'
      : publishedCount > 0
      ? 'published'
      : 'failed';

  const finalResults: Record<string, ServerChannelResult> =
    Object.keys(postResults).length > 0
      ? postResults
      : {
          _system: {
            status: 'failed',
            errorMessage,
            timestamp: finishedAt,
          },
        };

  let updatedPostRow: Record<string, unknown> | null = null;
  if (supabase) {
    const { data } = await supabase
      .from('posts')
      .update({
        status,
        published_at: publishedCount > 0 ? post.published_at || finishedAt : null,
        results: finalResults,
        updated_at: finishedAt,
      })
      .eq('id', post.id)
      .select('*')
      .maybeSingle();
    updatedPostRow = (data as Record<string, unknown> | null) ?? null;

    await supabase
      .from('scheduled_jobs')
      .update({
        status: publishedCount > 0 ? 'completed' : 'failed',
        last_error: errorMessage,
        updated_at: finishedAt,
      })
      .eq('post_id', post.id);
  }

  if (status === 'failed') {
    await releasePostQuotaOnFailure({ postId: post.id });
  }

  return { status, post: updatedPostRow };
}

/**
 * Executes server-side multi-platform publishing for an already-locked post row.
 * Persists incremental per-channel progress so crashes/timeouts never lose completed channels.
 */
async function executeLockedPost(
  lockedPost: DbPostRow,
  logs: string[]
): Promise<ServerDispatchResult> {
  if (!supabase) {
    return {
      success: false,
      postId: lockedPost.id,
      executed: false,
      reason: 'supabase_unconfigured',
      publishedCount: 0,
      failedCount: 0,
      logs,
    };
  }

  const client = supabase;
  const targetIds = Array.from(new Set((lockedPost.target_account_ids || []).filter(Boolean)));
  let accounts: DbAccountRow[] = [];

  if (targetIds.length > 0) {
    const { data: accs } = await client
      .from('connected_accounts')
      .select('*')
      .in('id', targetIds);
    if (accs && accs.length > 0) {
      accounts = accs as DbAccountRow[];
    }
  }

  // Only allow fb_default fallback when explicitly targeted as fb_default
  if (accounts.length === 0 && targetIds.includes('fb_default') && process.env.FACEBOOK_PAGE_ACCESS_TOKEN) {
    accounts.push({
      id: 'fb_default',
      platform: 'facebook',
      page_id: process.env.FACEBOOK_PAGE_ID || '868941086292404',
      access_token: process.env.FACEBOOK_PAGE_ACCESS_TOKEN,
      display_name: process.env.FACEBOOK_PAGE_NAME || 'U NOS Digital marketing',
    });
  }

  // Preserve exact target ordering & deduplicate by platform + external destination
  const orderedAccounts: DbAccountRow[] = [];
  for (const id of targetIds) {
    const found = accounts.find((a) => a.id === id);
    if (found) orderedAccounts.push(found);
  }
  for (const acc of accounts) {
    if (!orderedAccounts.some((o) => o.id === acc.id)) {
      orderedAccounts.push(acc);
    }
  }

  const seenDestinations = new Set<string>();
  const uniqueAccounts: DbAccountRow[] = [];
  for (const acc of orderedAccounts) {
    const destKey = `${acc.platform}_${acc.page_id || acc.id}`;
    if (seenDestinations.has(destKey)) continue;
    seenDestinations.add(destKey);
    uniqueAccounts.push(acc);
  }

  const postResults: Record<string, ServerChannelResult> = { ...(lockedPost.results || {}) };

  if (uniqueAccounts.length === 0) {
    const msg = 'No connected target accounts found for this post. Please check Connections and retry.';
    logs.push(`Failed post #${lockedPost.id}: ${msg}`);
    const finalized = await finalizePostFailure(lockedPost, postResults, 0, 1, msg);
    return {
      success: false,
      postId: lockedPost.id,
      executed: true,
      status: finalized.status,
      publishedCount: 0,
      failedCount: 1,
      results: postResults,
      post: finalized.post || undefined,
      logs,
    };
  }

  let postSuccessCount = 0;
  let postFailCount = 0;
  const fallbackMediaUrl =
    lockedPost.media && lockedPost.media.length > 0 ? lockedPost.media[0]?.url : undefined;

  // Serialize incremental progress writes so parallel platform completions never clobber each other
  let persistChain: Promise<void> = Promise.resolve();
  const queueIncrementalPersist = (accountId: string, result: ServerChannelResult) => {
    persistChain = persistChain.then(async () => {
      postResults[accountId] = result;
      try {
        await client
          .from('posts')
          .update({
            results: { ...postResults },
            updated_at: new Date().toISOString(),
          })
          .eq('id', lockedPost.id);
      } catch (err) {
        console.warn(`[ServerPublisher] Incremental persist note for #${lockedPost.id}:`, err);
      }
    });
    return persistChain;
  };

  await Promise.allSettled(
    uniqueAccounts.map(async (account) => {
      // Strict idempotency: never double-post to an already-published destination
      if (postResults[account.id]?.status === 'success') {
        postSuccessCount++;
        return;
      }

      const startTime = Date.now();
      const accountOverride = resolveAccountOverride(lockedPost, account);
      const rawMedia = Array.isArray(accountOverride.media)
        ? accountOverride.media
        : lockedPost.media || [];
      const effectiveMedia = [...rawMedia].sort((a, b) => {
        if (typeof a.order === 'number' && typeof b.order === 'number') return a.order - b.order;
        return 0;
      });
      const mediaUrls = effectiveMedia.map((m) => m.url).filter((u): u is string => Boolean(u));
      const hasExplicitEmptyMedia =
        Array.isArray(accountOverride.media) && accountOverride.media.length === 0;
      const overrideMediaUrl = hasExplicitEmptyMedia ? undefined : (mediaUrls[0] || fallbackMediaUrl);
      const effectivePostType = accountOverride.postType || lockedPost.post_type || 'post';
      const isCarousel =
        effectivePostType !== 'story' && (effectivePostType === 'carousel' || mediaUrls.length > 1);
      const caption = accountOverride.caption || lockedPost.content || '';
      const isAiGenerated = Boolean(accountOverride.isAiGenerated ?? lockedPost.is_ai_generated);
      const accountName = account.display_name || account.username || account.id;
      const { accessToken, refreshToken } = extractTokens(account);

      try {
        if (account.platform === 'facebook') {
          const data = await invokeJsonRoute(
            publishFacebookPOST,
            '/api/facebook/publish',
            {
              pageId: account.page_id || account.id,
              accessToken,
              message: caption,
              mediaUrl: overrideMediaUrl,
              mediaUrls,
              postType: isCarousel ? 'carousel' : effectivePostType,
              isAiGenerated,
            },
            { postId: lockedPost.id, workspaceId: lockedPost.workspace_id }
          );
          const latency = Date.now() - startTime;
          const nowIso = new Date().toISOString();

          if (data.success) {
            postSuccessCount++;
            await queueIncrementalPersist(account.id, {
              status: 'success',
              platform: 'facebook',
              accountName,
              externalPostId: typeof data.postId === 'string' ? data.postId : undefined,
              externalPostUrl: typeof data.postUrl === 'string' ? data.postUrl : undefined,
              publishedAt: nowIso,
              timestamp: nowIso,
              latencyMs: latency,
            });
            logs.push(`Published post #${lockedPost.id} to Facebook (${String(data.postId || '')}) in ${latency}ms`);
          } else {
            postFailCount++;
            const errMsg = typeof data.error === 'string' ? data.error : 'Failed to publish to Facebook';
            await queueIncrementalPersist(account.id, {
              status: 'failed',
              platform: 'facebook',
              accountName,
              errorMessage: errMsg,
              timestamp: nowIso,
              latencyMs: latency,
            });
            logs.push(`Failed post #${lockedPost.id} on Facebook: ${errMsg}`);
          }
        } else if (account.platform === 'instagram') {
          const isIgStory = effectivePostType === 'story';
          const data = await invokeJsonRoute(
            publishInstagramPOST,
            '/api/instagram/publish',
            {
              igUserId: account.page_id || account.id,
              accessToken,
              caption,
              mediaUrl: overrideMediaUrl,
              mediaUrls,
              postType: isIgStory ? 'story' : isCarousel ? 'carousel' : effectivePostType,
              isAiGenerated,
              collaborators: isIgStory ? undefined : (accountOverride.collaborator ?? lockedPost.collaborators),
              audioName:
                !isIgStory && accountOverride.music?.title
                  ? `${accountOverride.music.title}${accountOverride.music.artist ? ` - ${accountOverride.music.artist}` : ''}`
                  : accountOverride.music?.audioName,
              audioId: !isIgStory ? accountOverride.music?.audioId : undefined,
            },
            { postId: lockedPost.id, workspaceId: lockedPost.workspace_id }
          );
          const latency = Date.now() - startTime;
          const nowIso = new Date().toISOString();

          if (data.success) {
            postSuccessCount++;
            await queueIncrementalPersist(account.id, {
              status: 'success',
              platform: 'instagram',
              accountName,
              externalPostId: typeof data.postId === 'string' ? data.postId : undefined,
              externalPostUrl: typeof data.postUrl === 'string' ? data.postUrl : undefined,
              publishedAt: nowIso,
              timestamp: nowIso,
              latencyMs: latency,
            });
            logs.push(`Published post #${lockedPost.id} to Instagram (${String(data.postId || '')}) in ${latency}ms`);
          } else {
            postFailCount++;
            const errMsg = typeof data.error === 'string' ? data.error : 'Failed to publish to Instagram';
            await queueIncrementalPersist(account.id, {
              status: 'failed',
              platform: 'instagram',
              accountName,
              errorMessage: errMsg,
              timestamp: nowIso,
              latencyMs: latency,
            });
            logs.push(`Failed post #${lockedPost.id} on Instagram: ${errMsg}`);
          }
        } else if (account.platform === 'youtube') {
          const hasVideo = isMediaVideo(effectiveMedia, effectivePostType);
          const nowIso = new Date().toISOString();

          if (!hasVideo) {
            postFailCount++;
            const msg =
              'Official YouTube Data API v3 does not permit direct 3rd-party image publishing. Use YouTube Studio or the manual Community tab.';
            await queueIncrementalPersist(account.id, {
              status: 'failed',
              platform: 'youtube',
              accountName,
              errorMessage: msg,
              actionType: 'community_assist',
              timestamp: nowIso,
            });
            logs.push(`Skipped non-video YouTube upload for post #${lockedPost.id}`);
            return;
          }

          const ytOverrides = lockedPost.platform_overrides?.youtube;
          const data = await invokeJsonRoute(
            publishYoutubePOST,
            '/api/youtube/publish',
            {
              channelId: account.page_id || account.id,
              accessToken,
              refreshToken,
              title:
                accountOverride.title ||
                ytOverrides?.title ||
                (lockedPost.content || '').split('\n')[0] ||
                'Scheduled Video',
              description: accountOverride.caption || ytOverrides?.caption || lockedPost.content || '',
              tags: accountOverride.tags || ytOverrides?.tags || lockedPost.tags || [],
              mediaUrl: overrideMediaUrl,
              thumbnailUrl:
                accountOverride.thumbnailUrl ||
                ytOverrides?.thumbnailUrl ||
                effectiveMedia[0]?.thumbnailUrl,
              postType: effectivePostType,
              categoryId: accountOverride.categoryId || ytOverrides?.categoryId || '22',
              madeForKids: accountOverride.madeForKids ?? ytOverrides?.madeForKids ?? false,
              privacyStatus: accountOverride.privacyStatus || ytOverrides?.privacyStatus || 'public',
              playlistId: accountOverride.playlistId || ytOverrides?.playlistId,
              recordingDate: accountOverride.recordingDate || ytOverrides?.recordingDate,
              videoLocation: accountOverride.videoLocation || ytOverrides?.videoLocation,
              containsSyntheticMedia: isAiGenerated,
              isAiGenerated,
            },
            { postId: lockedPost.id, workspaceId: lockedPost.workspace_id }
          );
          const latency = Date.now() - startTime;
          const doneIso = new Date().toISOString();

          if (data.success) {
            postSuccessCount++;
            await queueIncrementalPersist(account.id, {
              status: 'success',
              platform: 'youtube',
              accountName,
              externalPostId: typeof data.videoId === 'string' ? data.videoId : undefined,
              externalPostUrl: typeof data.videoUrl === 'string' ? data.videoUrl : undefined,
              publishedAt: doneIso,
              timestamp: doneIso,
              latencyMs: latency,
            });
            logs.push(`Published post #${lockedPost.id} to YouTube (${String(data.videoId || '')}) in ${latency}ms`);
          } else {
            postFailCount++;
            const errMsg = typeof data.error === 'string' ? data.error : 'Failed to publish to YouTube';
            await queueIncrementalPersist(account.id, {
              status: 'failed',
              platform: 'youtube',
              accountName,
              errorMessage: errMsg,
              timestamp: doneIso,
              latencyMs: latency,
            });
            logs.push(`Failed post #${lockedPost.id} on YouTube: ${errMsg}`);
          }
        } else if (account.platform === 'threads') {
          const threadsOptions =
            accountOverride.threads ||
            lockedPost.platform_overrides?.threads?.threads ||
            undefined;
          const isThreadsGhost = threadsOptions?.mode === 'ghost';
          const isThreadsPoll =
            !isThreadsGhost &&
            Array.isArray(threadsOptions?.pollOptions) &&
            threadsOptions.pollOptions.filter((o: string) => typeof o === 'string' && o.trim().length > 0).length >= 2;
          const isThreadsTextOnly = isThreadsGhost || isThreadsPoll;
          const threadsMediaUrls = isThreadsTextOnly ? [] : mediaUrls;
          const threadsMediaUrl = isThreadsTextOnly ? undefined : overrideMediaUrl;
          const threadsPostType = isThreadsTextOnly
            ? 'text'
            : threadsMediaUrls.length > 1
            ? 'carousel'
            : effectivePostType;

          const data = await invokeJsonRoute(
            publishThreadsPOST,
            '/api/threads/publish',
            {
              threadsUserId: (account.page_id || account.id).replace(/^th_/, ''),
              accessToken,
              message: caption,
              mediaUrl: threadsMediaUrl,
              mediaUrls: threadsMediaUrls,
              postType: threadsPostType,
              username: account.username,
              threadsOptions,
            },
            { postId: lockedPost.id, workspaceId: lockedPost.workspace_id }
          );
          const latency = Date.now() - startTime;
          const nowIso = new Date().toISOString();

          if (data.success) {
            postSuccessCount++;
            await queueIncrementalPersist(account.id, {
              status: 'success',
              platform: 'threads',
              accountName,
              externalPostId: typeof data.postId === 'string' ? data.postId : undefined,
              externalPostUrl: typeof data.url === 'string' ? data.url : undefined,
              publishedAt: nowIso,
              timestamp: nowIso,
              latencyMs: latency,
            });
            logs.push(`Published post #${lockedPost.id} to Threads (${String(data.postId || '')}) in ${latency}ms`);
          } else {
            postFailCount++;
            const errMsg = typeof data.error === 'string' ? data.error : 'Failed to publish to Threads';
            await queueIncrementalPersist(account.id, {
              status: 'failed',
              platform: 'threads',
              accountName,
              errorMessage: errMsg,
              timestamp: nowIso,
              latencyMs: latency,
            });
            logs.push(`Failed post #${lockedPost.id} on Threads: ${errMsg}`);
          }
        } else if (account.platform === 'linkedin') {
          const authorUrn =
            account.page_id ||
            (account.account_type === 'profile'
              ? `urn:li:person:${account.id.replace(/^li_/, '')}`
              : `urn:li:organization:${account.id.replace(/^li_org_/, '')}`);
          const data = await invokeJsonRoute(
            publishLinkedinPOST,
            '/api/linkedin/publish',
            {
              authorUrn,
              accessToken,
              message: caption,
              mediaUrl: overrideMediaUrl,
              mediaUrls,
              postType: effectivePostType,
              title: accountOverride.title || (lockedPost.content || '').split('\n')[0]?.substring(0, 80),
            },
            { postId: lockedPost.id, workspaceId: lockedPost.workspace_id }
          );
          const latency = Date.now() - startTime;
          const nowIso = new Date().toISOString();

          if (data.success) {
            postSuccessCount++;
            await queueIncrementalPersist(account.id, {
              status: 'success',
              platform: 'linkedin',
              accountName,
              externalPostId: typeof data.postId === 'string' ? data.postId : undefined,
              externalPostUrl: typeof data.postUrl === 'string' ? data.postUrl : undefined,
              publishedAt: nowIso,
              timestamp: nowIso,
              latencyMs: latency,
            });
            logs.push(`Published post #${lockedPost.id} to LinkedIn (${String(data.postId || '')}) in ${latency}ms`);
          } else {
            postFailCount++;
            const errMsg = typeof data.error === 'string' ? data.error : 'Failed to publish to LinkedIn';
            await queueIncrementalPersist(account.id, {
              status: 'failed',
              platform: 'linkedin',
              accountName,
              errorMessage: errMsg,
              timestamp: nowIso,
              latencyMs: latency,
            });
            logs.push(`Failed post #${lockedPost.id} on LinkedIn: ${errMsg}`);
          }
        } else {
          postFailCount++;
          const msg = `Unsupported platform for automated publishing: ${account.platform}`;
          await queueIncrementalPersist(account.id, {
            status: 'failed',
            platform: account.platform,
            accountName,
            errorMessage: msg,
            timestamp: new Date().toISOString(),
          });
        }
      } catch (channelErr: unknown) {
        postFailCount++;
        const msg = channelErr instanceof Error ? channelErr.message : 'Channel publish failed';
        await queueIncrementalPersist(account.id, {
          status: 'failed',
          platform: account.platform,
          accountName,
          errorMessage: msg,
          timestamp: new Date().toISOString(),
          latencyMs: Date.now() - startTime,
        });
        logs.push(`Error on post #${lockedPost.id} (${account.platform}): ${msg}`);
      }
    })
  );

  await persistChain;

  const finishedAt = new Date().toISOString();
  const overallStatus: PostStatus =
    postSuccessCount > 0 && postFailCount > 0
      ? 'partially_published'
      : postSuccessCount > 0
      ? 'published'
      : 'failed';

  const firstFailureError =
    Object.values(postResults).find((r) => r.status === 'failed')?.errorMessage || null;

  const { data: finalPostRow } = await client
    .from('posts')
    .update({
      status: overallStatus,
      published_at: postSuccessCount > 0 ? lockedPost.published_at || finishedAt : null,
      results: postResults,
      updated_at: finishedAt,
    })
    .eq('id', lockedPost.id)
    .select('*')
    .maybeSingle();

  await client
    .from('scheduled_jobs')
    .update({
      status: postSuccessCount > 0 ? 'completed' : 'failed',
      last_error: postFailCount > 0 ? firstFailureError || 'Publishing failure recorded in post results' : null,
      updated_at: finishedAt,
    })
    .eq('post_id', lockedPost.id);

  // Never let failed posts permanently consume a user's monthly post allowance
  if (overallStatus === 'failed') {
    await releasePostQuotaOnFailure({ postId: lockedPost.id });
  }

  return {
    success: postSuccessCount > 0,
    postId: lockedPost.id,
    executed: true,
    status: overallStatus,
    publishedCount: postSuccessCount,
    failedCount: postFailCount,
    results: postResults,
    post: (finalPostRow as Record<string, unknown> | null) || undefined,
    logs,
  };
}

/**
 * Atomically claims a single post and executes server-side publishing.
 * Automatically handles stale 'publishing' lock recovery without double-posting completed channels.
 */
export async function dispatchPostOnServer(
  postId: string,
  options?: {
    force?: boolean;
    ignoreScheduleTime?: boolean;
    staleThresholdMs?: number;
  }
): Promise<ServerDispatchResult> {
  const logs: string[] = [];
  if (!supabase) {
    return {
      success: false,
      postId,
      executed: false,
      reason: 'supabase_unconfigured',
      publishedCount: 0,
      failedCount: 0,
      logs,
    };
  }

  const client = supabase;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const staleMs =
    options?.staleThresholdMs ??
    (options?.force ? MANUAL_RETRY_PUBLISHING_COOLDOWN_MS : STALE_PUBLISHING_THRESHOLD_MS);

  const { data: currentRow, error: fetchErr } = await client
    .from('posts')
    .select('*')
    .eq('id', postId)
    .maybeSingle();

  if (fetchErr || !currentRow) {
    return {
      success: false,
      postId,
      executed: false,
      reason: fetchErr?.message || 'post_not_found',
      publishedCount: 0,
      failedCount: 0,
      logs,
    };
  }

  const postRow = currentRow as DbPostRow;

  if (postRow.status === 'published') {
    return {
      success: true,
      postId,
      executed: false,
      reason: 'already_published',
      status: 'published',
      publishedCount: 0,
      failedCount: 0,
      results: postRow.results || {},
      post: postRow as unknown as Record<string, unknown>,
      logs,
    };
  }

  if (
    !options?.force &&
    postRow.status === 'scheduled' &&
    !options?.ignoreScheduleTime &&
    postRow.scheduled_for &&
    new Date(postRow.scheduled_for).getTime() > nowMs
  ) {
    return {
      success: true,
      postId,
      executed: false,
      reason: 'not_due_yet',
      status: postRow.status,
      publishedCount: 0,
      failedCount: 0,
      post: postRow as unknown as Record<string, unknown>,
      logs,
    };
  }

  const isStalePublishing =
    postRow.status === 'publishing' &&
    Boolean(postRow.updated_at) &&
    nowMs - new Date(postRow.updated_at as string).getTime() >= staleMs;

  if (postRow.status === 'publishing' && !isStalePublishing) {
    return {
      success: true,
      postId,
      executed: false,
      reason: 'currently_publishing',
      status: 'publishing',
      publishedCount: 0,
      failedCount: 0,
      post: postRow as unknown as Record<string, unknown>,
      logs,
    };
  }

  const allowedManualStatuses: PostStatus[] = ['scheduled', 'draft', 'failed', 'partially_published'];
  if (!options?.force && postRow.status !== 'scheduled' && !isStalePublishing) {
    return {
      success: false,
      postId,
      executed: false,
      reason: `status_${postRow.status}_not_eligible`,
      status: postRow.status,
      publishedCount: 0,
      failedCount: 0,
      post: postRow as unknown as Record<string, unknown>,
      logs,
    };
  }

  if (options?.force && !allowedManualStatuses.includes(postRow.status) && !isStalePublishing) {
    return {
      success: false,
      postId,
      executed: false,
      reason: `status_${postRow.status}_not_eligible`,
      status: postRow.status,
      publishedCount: 0,
      failedCount: 0,
      post: postRow as unknown as Record<string, unknown>,
      logs,
    };
  }

  // Enforce atomic server quota wall BEFORE claiming or dispatching the post
  const quotaCheck = await enforceServerPublishQuota({
    workspaceId: postRow.workspace_id,
    postId: postRow.id,
    actionType: 'publish',
    targetDate: postRow.published_at || postRow.scheduled_for || postRow.created_at,
  });

  if (!quotaCheck.allowed) {
    logs.push(`Blocked post #${postRow.id} by server quota wall: ${quotaCheck.reason || 'Monthly limit reached'}`);
    return {
      success: false,
      postId,
      executed: false,
      reason: 'monthly_post_limit_reached',
      status: postRow.status,
      publishedCount: 0,
      failedCount: 0,
      post: postRow as unknown as Record<string, unknown>,
      logs,
    };
  }

  // Acquire atomic DB lock
  let lockQuery = client
    .from('posts')
    .update({ status: 'publishing', updated_at: nowIso })
    .eq('id', postId)
    .eq('status', postRow.status);

  if (isStalePublishing && postRow.updated_at) {
    lockQuery = lockQuery.eq('updated_at', postRow.updated_at);
  }

  const { data: lockedRows, error: lockErr } = await lockQuery.select('*');

  if (lockErr || !lockedRows || lockedRows.length === 0) {
    return {
      success: true,
      postId,
      executed: false,
      reason: 'already_claimed',
      publishedCount: 0,
      failedCount: 0,
      logs,
    };
  }

  const lockedPost = lockedRows[0] as DbPostRow;

  // Check & increment scheduled_jobs attempt counter
  const { data: jobRows } = await client
    .from('scheduled_jobs')
    .select('id, account_id, attempts, status')
    .eq('post_id', postId);

  const jobs = (jobRows || []) as DbScheduledJobRow[];
  const maxAttempts = jobs.reduce((max, j) => Math.max(max, j.attempts || 0), 0);

  if (!options?.force && isStalePublishing && maxAttempts >= MAX_STALE_RECOVERY_ATTEMPTS) {
    const existingResults = { ...(lockedPost.results || {}) };
    const existingSuccessCount = Object.values(existingResults).filter(
      (r) => r.status === 'success'
    ).length;
    const msg =
      'Publishing timed out after multiple attempts. Please inspect channel settings and click Retry.';
    logs.push(`Recovered stuck post #${postId} to failed after ${maxAttempts} attempts.`);
    const finalized = await finalizePostFailure(
      lockedPost,
      existingResults,
      existingSuccessCount,
      1,
      msg
    );
    return {
      success: existingSuccessCount > 0,
      postId,
      executed: true,
      reason: 'stale_max_attempts_reached',
      status: finalized.status,
      publishedCount: existingSuccessCount,
      failedCount: 1,
      results: existingResults,
      post: finalized.post || undefined,
      logs,
    };
  }

  // Increment scheduled_jobs attempts and mark processing
  for (const job of jobs) {
    await client
      .from('scheduled_jobs')
      .update({
        status: 'processing',
        attempts: (job.attempts || 0) + 1,
        updated_at: nowIso,
      })
      .eq('id', job.id);
  }

  if (isStalePublishing) {
    logs.push(`Recovered stale publishing lock on post #${postId}; resuming dispatch.`);
  }

  try {
    return await executeLockedPost(lockedPost, logs);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unexpected server publish exception';
    logs.push(`Fatal exception on post #${postId}: ${msg}`);
    const existingResults = { ...(lockedPost.results || {}) };
    const existingSuccessCount = Object.values(existingResults).filter(
      (r) => r.status === 'success'
    ).length;
    const finalized = await finalizePostFailure(
      lockedPost,
      existingResults,
      existingSuccessCount,
      1,
      msg
    );
    return {
      success: existingSuccessCount > 0,
      postId,
      executed: true,
      status: finalized.status,
      publishedCount: existingSuccessCount,
      failedCount: 1,
      results: existingResults,
      post: finalized.post || undefined,
      logs,
    };
  }
}

/**
 * Queries all scheduled posts that are due AND any posts stuck in 'publishing' past the stale threshold,
 * executing them cleanly on the server.
 */
export async function dispatchDuePostsOnServer(options?: {
  maxPosts?: number;
  staleThresholdMs?: number;
}): Promise<CronSweepResult> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const maxPosts = options?.maxPosts ?? 10;
  const staleMs = options?.staleThresholdMs ?? STALE_PUBLISHING_THRESHOLD_MS;
  const staleCutoffIso = new Date(nowMs - staleMs).toISOString();
  const logs: string[] = [];

  if (!supabase) {
    return {
      success: true,
      timestamp: nowIso,
      publishedCount: 0,
      failedCount: 0,
      recoveredCount: 0,
      processedPostIds: [],
      logs,
    };
  }

  const { data: dueScheduled, error: dueErr } = await supabase
    .from('posts')
    .select('id')
    .eq('status', 'scheduled')
    .lte('scheduled_for', nowIso)
    .order('scheduled_for', { ascending: true })
    .limit(maxPosts);

  if (dueErr) {
    return {
      success: false,
      timestamp: nowIso,
      publishedCount: 0,
      failedCount: 0,
      recoveredCount: 0,
      processedPostIds: [],
      logs,
      error: dueErr.message,
    };
  }

  const { data: stalePublishing } = await supabase
    .from('posts')
    .select('id')
    .eq('status', 'publishing')
    .lte('updated_at', staleCutoffIso)
    .order('updated_at', { ascending: true })
    .limit(maxPosts);

  const staleIds = new Set((stalePublishing || []).map((r) => String(r.id)));
  const candidateIds = Array.from(
    new Set([
      ...(dueScheduled || []).map((r) => String(r.id)),
      ...Array.from(staleIds),
    ])
  ).slice(0, maxPosts);

  let publishedCount = 0;
  let failedCount = 0;
  let recoveredCount = 0;
  const processedPostIds: string[] = [];

  for (const postId of candidateIds) {
    const res = await dispatchPostOnServer(postId, {
      staleThresholdMs: staleMs,
    });
    if (res.executed) {
      processedPostIds.push(postId);
      if (staleIds.has(postId)) recoveredCount++;
      publishedCount += res.publishedCount;
      failedCount += res.failedCount;
    }
    logs.push(...res.logs);
  }

  return {
    success: true,
    timestamp: nowIso,
    publishedCount,
    failedCount,
    recoveredCount,
    processedPostIds,
    logs,
  };
}
