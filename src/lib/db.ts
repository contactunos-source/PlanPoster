import { supabase, getAuthHeaders } from '@/lib/supabase';
import { StorageService, INITIAL_ACCOUNTS, INITIAL_POSTS, INITIAL_WORKSPACES } from '@/lib/storage';
import { Post, SocialAccount, Workspace, PostMedia, PlatformPostMetrics } from '@/types/social';
import { encryptToken, decryptToken } from '@/lib/encryption';

// Default Workspace ID matching the seeded row in Supabase
export const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Maps Supabase PostgreSQL snake_case post row to Post TypeScript model
 */
export function mapDbPostToPost(row: any): Post {
  const supabasePublicBase = 'https://mdykqpqhuwfpondyqnms.supabase.co/storage/v1/object/public/postingtube-media/';
  return {
    id: row.id,
    userId: row.user_id || undefined,
    workspaceId: (row.workspace_id && UUID_REGEX.test(row.workspace_id)) ? row.workspace_id : DEFAULT_WORKSPACE_ID,
    content: row.content || '',
    media: (Array.isArray(row.media) ? [...row.media] : [])
      .sort((a: any, b: any) => {
        if (typeof a.order === 'number' && typeof b.order === 'number') {
          return a.order - b.order;
        }
        return 0;
      })
      .map((m: any, idx: number) => {
        let safeUrl = m.url || '';
        let safeThumb = m.thumbnailUrl || '';
        if (typeof safeUrl === 'string' && safeUrl.startsWith('blob:') && m.name) {
          safeUrl = `${supabasePublicBase}${encodeURIComponent(m.name)}`;
        }
        if (typeof safeThumb === 'string' && safeThumb.startsWith('blob:') && m.name) {
          safeThumb = `${supabasePublicBase}${encodeURIComponent(m.name)}`;
        }
        return {
          ...m,
          order: typeof m.order === 'number' ? m.order : idx,
          url: safeUrl,
          thumbnailUrl: safeThumb || safeUrl,
        };
      }),
    targetAccountIds: row.target_account_ids || [],
    postType: row.post_type || 'post',
    platformOverrides: row.platform_overrides || {},
    accountOverrides: row.platform_overrides?.account_overrides || row.platform_overrides || {},
    tags: row.tags || [],
    collaborators: row.collaborators || undefined,
    isAiGenerated: Boolean(row.is_ai_generated),
    musicTitle: row.platform_overrides?.music_title || row.music_title || undefined,
    productTags: row.platform_overrides?.product_tags || row.product_tags || [],
    stickers: row.platform_overrides?.stickers || row.stickers || [],
    publishMode: row.platform_overrides?.publish_mode || row.publish_mode || 'automatic',
    scheduledFor: row.scheduledFor || row.scheduled_for || undefined,
    publishedAt: row.publishedAt || row.published_at || undefined,
    status: row.status || 'draft',
    results: row.results || {},
    analytics: row.analytics || (row.results ? Object.fromEntries(
      Object.entries(row.results)
        .filter(([, r]: any) => r?.analytics)
        .map(([k, r]: any) => [k, r.analytics])
    ) : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: {
      id: 'usr_admin',
      name: 'Workspace Admin',
      avatar: '',
    },
  };
}

/**
 * Maps Post model to Supabase PostgreSQL row
 * Strictly avoids user_id column as it does not exist on public.posts
 */
export function mapPostToDbPost(post: Post, workspaceId: string = DEFAULT_WORKSPACE_ID): any {
  const validWorkspaceId = (workspaceId && UUID_REGEX.test(workspaceId))
    ? workspaceId
    : ((post.workspaceId && UUID_REGEX.test(post.workspaceId)) ? post.workspaceId : DEFAULT_WORKSPACE_ID);

  return {
    id: post.id,
    workspace_id: validWorkspaceId,
    content: post.content,
    media: (post.media || []).map((m: any, idx: number) => ({
      ...m,
      order: typeof m.order === 'number' ? m.order : idx,
      thumbnailUrl: (m.thumbnailUrl && !m.thumbnailUrl.startsWith('blob:')) ? m.thumbnailUrl : m.url,
    })),
    target_account_ids: post.targetAccountIds || [],
    post_type: post.postType || 'post',
    platform_overrides: {
      ...(post.platformOverrides || {}),
      ...(post.accountOverrides ? { account_overrides: post.accountOverrides, ...post.accountOverrides } : {}),
      music_title: post.musicTitle || null,
      product_tags: post.productTags || [],
      stickers: post.stickers || [],
      publish_mode: post.publishMode || 'automatic',
    },
    tags: post.tags || [],
    first_comment: null,
    collaborators: post.collaborators || null,
    is_ai_generated: Boolean(post.isAiGenerated),
    scheduled_for: post.scheduledFor || null,
    published_at: post.publishedAt || null,
    status: post.status,
    results: post.results || {},
    created_at: post.createdAt,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Resolves an authoritative, reliable profile picture URL for any connected account.
 * Eliminates generic Unsplash placeholders, resolves live Facebook page pictures,
 * and falls back to deterministic platform-branded high-res monograms.
 */
export function getAuthoritativeAvatar(account: {
  platform?: string;
  avatarUrl?: string | null;
  displayName?: string | null;
  username?: string | null;
  pageId?: string | null;
  id?: string | null;
}): string {
  const current = account.avatarUrl;
  // If permanent Supabase Storage URL, keep it!
  if (current && current.includes('supabase.co/storage')) {
    return current;
  }

  // If valid non-expiring image URL, keep it! (Exclude expiring Meta CDN links with oe=)
  if (
    current &&
    !current.includes('unsplash.com') &&
    current.startsWith('http') &&
    !current.includes('&oe=') &&
    !current.includes('?oe=')
  ) {
    return current;
  }

  // If account has an ID, route through the permanent avatar endpoint
  if (account.id) {
    return `/api/accounts/avatar/${encodeURIComponent(account.id)}`;
  }

  // For Facebook Page, official graph.facebook.com provides direct high-res avatar
  if (account.platform === 'facebook') {
    const rawId = (account.pageId || account.id || '').replace(/^fb_/, '');
    if (rawId && /^\d+$/.test(rawId)) {
      return `https://graph.facebook.com/${rawId}/picture?type=large`;
    }
  }

  return '/images/default-avatar.png';
}

/**
 * Maps Supabase account row to SocialAccount model
 */
export function mapDbAccountToAccount(row: any): SocialAccount {
  let accessToken = row.access_token || '';
  let refreshToken = row.refresh_token || '';
  let tokenExpiresAt = row.token_expires_at;

  // In the browser, tokens do not need client-side decryption.
  // Only decrypt on the server (Node.js) where encryption keys exist.
  if (accessToken && typeof window === 'undefined') {
    try {
      accessToken = decryptToken(accessToken);
    } catch {}
  }
  if (refreshToken && typeof window === 'undefined') {
    try {
      refreshToken = decryptToken(refreshToken);
    } catch {}
  }

  // Support packed JSON token bundles
  if (accessToken && accessToken.startsWith('{') && accessToken.includes('access_token')) {
    try {
      const parsed = JSON.parse(accessToken);
      accessToken = parsed.access_token || accessToken;
      if (!refreshToken && parsed.refresh_token) {
        refreshToken = parsed.refresh_token;
      }
      if (!tokenExpiresAt && parsed.expires_at) {
        tokenExpiresAt = parsed.expires_at;
      }
    } catch {}
  }

  let rawAvatar = row.avatar_url || '';
  if (rawAvatar && rawAvatar.includes('unsplash.com')) {
    rawAvatar = '';
  }

  const avatarUrl = getAuthoritativeAvatar({
    platform: row.platform,
    avatarUrl: rawAvatar,
    displayName: row.display_name,
    username: row.username,
    pageId: row.page_id,
    id: row.id,
  });

  return {
    id: row.id,
    userId: row.user_id || undefined,
    platform: row.platform,
    username: row.username,
    displayName: row.display_name,
    avatarUrl,
    accountType: row.account_type || (row.platform === 'youtube' ? 'channel' : 'page'),
    accessToken,
    refreshToken,
    tokenExpiresAt,
    pageId: row.page_id || undefined,
    status: row.status || 'connected',
    followersCount: row.followers_count || 0,
    externalId: row.page_id || row.id,
  };
}

/**
 * Maps SocialAccount to Supabase row
 * Strictly avoids user_id column as it does not exist on public.connected_accounts
 */
export function mapAccountToDbAccount(account: SocialAccount, workspaceId: string = DEFAULT_WORKSPACE_ID): any {
  let tokenPayload = account.accessToken || '';
  if (account.refreshToken || account.tokenExpiresAt) {
    tokenPayload = JSON.stringify({
      access_token: account.accessToken,
      refresh_token: account.refreshToken,
      expires_at: account.tokenExpiresAt,
    });
  }
  if (tokenPayload) {
    tokenPayload = encryptToken(tokenPayload);
  }

  const validWorkspaceId = (workspaceId && UUID_REGEX.test(workspaceId)) ? workspaceId : DEFAULT_WORKSPACE_ID;

  let safeAvatar = account.avatarUrl || null;
  if (safeAvatar && safeAvatar.includes('unsplash.com')) {
    safeAvatar = getAuthoritativeAvatar(account);
  }

  const row: any = {
    id: account.id,
    workspace_id: validWorkspaceId,
    platform: account.platform,
    username: account.username,
    display_name: account.displayName,
    avatar_url: safeAvatar,
    account_type: account.accountType || (account.platform === 'youtube' ? 'channel' : 'page'),
    access_token: tokenPayload,
    page_id: account.pageId || account.id,
    status: account.status || 'connected',
    followers_count: account.followersCount || 0,
    updated_at: new Date().toISOString(),
  };

  if (account.refreshToken) {
    row.refresh_token = encryptToken(account.refreshToken);
  }
  if (account.tokenExpiresAt) {
    row.token_expires_at = account.tokenExpiresAt;
  }

  return row;
}

/**
 * Resolves active authenticated user ID from argument, session, or guest identity.
 * Strictly prevents unauthenticated data leakage across users.
 */
export async function getResolvedUserId(userId?: string): Promise<string | null> {
  if (userId && typeof userId === 'string' && userId.trim()) {
    return userId.trim();
  }
  if (supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user?.id) {
        return session.user.id;
      }
    } catch {}
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('pb_guest_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.id) return parsed.id;
      }
    } catch {}
  }
  return null;
}

// High-performance in-memory caching with 3-minute TTL to eliminate repetitive network roundtrips
const CACHE_TTL_MS = 3 * 60 * 1000;
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const userPrimaryWorkspaceCache = new Map<string, CacheEntry<string>>();
const userAllWorkspacesCache = new Map<string, CacheEntry<string[]>>();
const userOwnerStatusCache = new Map<string, CacheEntry<boolean>>();

/**
 * Invalidates cached workspace metadata for a user or globally.
 */
export function invalidateUserWorkspaceCaches(userId?: string): void {
  if (userId) {
    userPrimaryWorkspaceCache.delete(userId);
    userAllWorkspacesCache.delete(userId);
    userOwnerStatusCache.delete(userId);
  } else {
    userPrimaryWorkspaceCache.clear();
    userAllWorkspacesCache.clear();
    userOwnerStatusCache.clear();
  }
}

/**
 * Determines whether a resolved user ID belongs to a designated platform owner.
 * Cached in-memory to avoid repeated profile lookups.
 */
async function isPlatformOwner(resolvedUser: string): Promise<boolean> {
  if (!resolvedUser) return false;

  const ownerCached = userOwnerStatusCache.get(resolvedUser);
  if (ownerCached && Date.now() < ownerCached.expiresAt) {
    return ownerCached.value;
  }

  let userEmail = '';
  if (supabase) {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user?.id === resolvedUser) {
        userEmail = session.user.email || '';
      }
    } catch {}

    if (!userEmail) {
      try {
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('email')
          .eq('id', resolvedUser)
          .maybeSingle();
        if (profile?.email) {
          userEmail = profile.email;
        }
      } catch {}
    }
  }

  const ownerEmails = [
    process.env.OWNER_EMAIL || '',
    'planposter.team@gmail.com',
    'noobsonu001@gmail.com',
    'admin@postingtube.com',
    ...(process.env.OWNER_EMAILS ? process.env.OWNER_EMAILS.split(',') : []),
    ...(process.env.NEXT_PUBLIC_OWNER_EMAIL ? [process.env.NEXT_PUBLIC_OWNER_EMAIL] : []),
  ]
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const isOwner = Boolean(userEmail && ownerEmails.includes(userEmail.toLowerCase()));
  userOwnerStatusCache.set(resolvedUser, { value: isOwner, expiresAt: Date.now() + CACHE_TTL_MS });
  return isOwner;
}

/**
 * Resolves or creates a dedicated workspace for the active user.
 * Ensures complete multi-tenant database isolation with 0ms in-memory cache hits.
 */
export async function getUserWorkspaceId(userId?: string): Promise<string> {
  const resolvedUser = await getResolvedUserId(userId);
  if (!resolvedUser) {
    return '';
  }

  const cached = userPrimaryWorkspaceCache.get(resolvedUser);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  const isOwner = await isPlatformOwner(resolvedUser);
  if (isOwner) {
    userPrimaryWorkspaceCache.set(resolvedUser, { value: DEFAULT_WORKSPACE_ID, expiresAt: Date.now() + CACHE_TTL_MS });
    return DEFAULT_WORKSPACE_ID;
  }

  if (supabase) {
    try {
      // 1. Check if this user already has an assigned personal workspace (strictly excluding shared DEFAULT_WORKSPACE_ID)
      const { data: wsRows, error: wsErr } = await supabase
        .from('workspaces')
        .select('id, user_id, role')
        .eq('user_id', resolvedUser)
        .neq('id', DEFAULT_WORKSPACE_ID)
        .limit(1);

      if (!wsErr && wsRows && wsRows.length > 0 && wsRows[0]?.id) {
        userPrimaryWorkspaceCache.set(resolvedUser, { value: wsRows[0].id, expiresAt: Date.now() + CACHE_TTL_MS });
        return wsRows[0].id;
      }

      // 2. If user is a valid UUID, provision a brand-new isolated workspace
      if (UUID_REGEX.test(resolvedUser)) {
        const newWsId = crypto.randomUUID();
        const { data: newWs, error: insertErr } = await supabase
          .from('workspaces')
          .insert({
            id: newWsId,
            user_id: resolvedUser,
            name: 'Personal Workspace',
            slug: `ws-${resolvedUser.slice(0, 8)}-${crypto.randomUUID().slice(0, 4)}`,
            role: 'owner',
            created_at: new Date().toISOString(),
          })
          .select('id')
          .maybeSingle();

        if (!insertErr && newWs?.id) {
          userPrimaryWorkspaceCache.set(resolvedUser, { value: newWs.id, expiresAt: Date.now() + CACHE_TTL_MS });
          return newWs.id;
        }
      }
    } catch (e) {
      console.warn('[DatabaseService] getUserWorkspaceId error:', e);
    }
  }

  // Never fall back to DEFAULT_WORKSPACE_ID for non-owners; keep isolated to user UUID
  const isolatedFallback = UUID_REGEX.test(resolvedUser) ? resolvedUser : '';
  if (isolatedFallback) {
    userPrimaryWorkspaceCache.set(resolvedUser, { value: isolatedFallback, expiresAt: Date.now() + CACHE_TTL_MS });
  }
  return isolatedFallback;
}

/**
 * Resolves only workspace IDs strictly owned by the user (or DEFAULT_WORKSPACE_ID for platform owners).
 * Never blindly trusts caller-supplied targetWsId without verifying ownership.
 */
export async function getUserAccessibleWorkspaceIds(resolvedUser: string, targetWsId?: string): Promise<string[]> {
  if (!resolvedUser) {
    return [];
  }

  const cacheKey = `${resolvedUser}:${targetWsId || ''}`;
  const cached = userAllWorkspacesCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  const ownedWsSet = new Set<string>();
  const isOwner = await isPlatformOwner(resolvedUser);

  if (isOwner) {
    ownedWsSet.add(DEFAULT_WORKSPACE_ID);
  }

  if (supabase) {
    try {
      const { data: userWsList } = await supabase
        .from('workspaces')
        .select('id')
        .eq('user_id', resolvedUser);

      if (userWsList && Array.isArray(userWsList)) {
        for (const w of userWsList) {
          if (w.id && (w.id !== DEFAULT_WORKSPACE_ID || isOwner)) {
            ownedWsSet.add(w.id);
          }
        }
      }
    } catch (e) {
      console.warn('[DatabaseService] getUserAccessibleWorkspaceIds notice:', e);
    }
  }

  // If caller explicitly passed a targetWsId, only scope to it when verified owned by this user
  const result =
    targetWsId && ownedWsSet.has(targetWsId)
      ? [targetWsId]
      : Array.from(ownedWsSet);

  userAllWorkspacesCache.set(cacheKey, { value: result, expiresAt: Date.now() + CACHE_TTL_MS });
  return result;
}

/**
 * Resolves an authorized workspace ID for write/ledger operations.
 * Rejects unauthorized requestedWsId values (e.g. shared DEFAULT_WORKSPACE_ID for non-owners).
 */
async function resolveAuthorizedWorkspaceId(resolvedUser: string | null, requestedWsId?: string): Promise<string> {
  if (!resolvedUser) {
    return '';
  }
  const cleanReq = (requestedWsId && UUID_REGEX.test(requestedWsId)) ? requestedWsId : undefined;
  const accessible = await getUserAccessibleWorkspaceIds(resolvedUser, cleanReq);
  if (cleanReq && accessible.includes(cleanReq)) {
    return cleanReq;
  }
  if (accessible.length > 0) {
    return accessible[0];
  }
  return getUserWorkspaceId(resolvedUser);
}

export const DatabaseService = {
  /**
   * Ensures the root default workspace exists in Supabase so foreign keys never fail.
   */
  async ensureDefaultWorkspace(): Promise<void> {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('workspaces')
        .select('id')
        .eq('id', DEFAULT_WORKSPACE_ID)
        .maybeSingle();

      if (!data || error) {
        await supabase.from('workspaces').upsert({
          id: DEFAULT_WORKSPACE_ID,
          name: 'Plan Poster',
          slug: 'plan-poster',
          role: 'owner',
          created_at: new Date().toISOString(),
        });
      }
    } catch (e) {
      console.warn('[DatabaseService] ensureDefaultWorkspace warning:', e);
    }
  },

  async getUserWorkspaces(user?: any): Promise<Workspace[]> {
    return INITIAL_WORKSPACES;
  },

  async getUserWorkspace(user: any): Promise<Workspace> {
    return INITIAL_WORKSPACES[0];
  },

  async createWorkspace(user: any, name: string): Promise<Workspace> {
    return INITIAL_WORKSPACES[0];
  },

  async updateWorkspace(workspace: Workspace, user?: any): Promise<void> {
    // No-op
  },

  /**
   * Fetch posts directly from Supabase with strict workspace & user isolation.
   */
  async getPosts(userId?: string, workspaceId?: string): Promise<Post[]> {
    const resolvedUser = await getResolvedUserId(userId);
    if (!resolvedUser) {
      return [];
    }

    const targetWsId = (workspaceId && UUID_REGEX.test(workspaceId))
      ? workspaceId
      : await getUserWorkspaceId(resolvedUser);

    if (supabase) {
      const wsIds = await getUserAccessibleWorkspaceIds(resolvedUser, targetWsId);
      if (wsIds.length === 0) {
        return [];
      }
      let query = supabase.from('posts').select('*').order('created_at', { ascending: false });

      if (wsIds.length === 1) {
        query = query.eq('workspace_id', wsIds[0]);
      } else {
        query = query.in('workspace_id', wsIds);
      }

      const { data, error } = await query;

      if (error) {
        console.warn('[DatabaseService] Supabase getPosts error:', error.message);
        throw new Error(`Failed to fetch posts from Supabase: ${error.message}`);
      }

      if (Array.isArray(data)) {
        const loadedPosts = data.map(mapDbPostToPost);
        StorageService.savePosts(loadedPosts, resolvedUser);
        return loadedPosts;
      }

      return [];
    }
    return StorageService.getPosts(resolvedUser);
  },

  /**
   * Persist a post directly to Supabase and cache with strict workspace isolation.
   */
  async savePost(post: Post, userId?: string, workspaceId?: string): Promise<void> {
    const resolvedUser = await getResolvedUserId(userId || post.userId);
    if (resolvedUser) {
      post.userId = resolvedUser;
    }

    const targetWsId = await resolveAuthorizedWorkspaceId(resolvedUser, workspaceId || post.workspaceId);

    post.workspaceId = targetWsId;

    await this.ensureDefaultWorkspace();

    // 1. Persist directly to Supabase with workspace_id
    if (supabase) {
      try {
        const dbPost = mapPostToDbPost(post, targetWsId);
        const { error: postErr } = await supabase.from('posts').upsert(dbPost);
        if (postErr) {
          console.error('Failed to upsert post to Supabase:', postErr);
          if (
            postErr.message?.includes('MONTHLY_POST_LIMIT_REACHED') ||
            postErr.message?.includes('UNAUTHORIZED_WORKSPACE') ||
            postErr.message?.includes('WORKSPACE_REQUIRED')
          ) {
            throw new Error(postErr.message);
          }
        } else {
          console.log('[Supabase] Post successfully persisted for workspace:', targetWsId, post.id);
        }

        // Record committed usage ledger event ONLY for active/successful posts; release failed slots immediately
        const usageUserId = resolvedUser || post.userId;
        if (usageUserId && (post.status === 'scheduled' || post.status === 'published' || post.status === 'partially_published' || post.status === 'publishing')) {
          try {
            const { SubscriptionService } = await import('@/lib/subscription');
            await SubscriptionService.recordUsageEvent({
              postId: post.id,
              accountIds: post.targetAccountIds || [],
              userId: usageUserId,
              workspaceId: targetWsId,
              actionType: post.status === 'published' ? 'publish' : 'schedule',
              targetDate: post.scheduledFor || post.publishedAt || post.createdAt,
            });
          } catch (ledgerErr) {
            console.warn('[UsageLedger] Error recording usage event on post save:', ledgerErr);
          }
        } else if (post.status === 'failed' && usageUserId) {
          try {
            const { SubscriptionService } = await import('@/lib/subscription');
            await SubscriptionService.releaseFailedPostQuota({
              postId: post.id,
              userId: usageUserId,
              targetDate: post.scheduledFor || post.publishedAt || post.createdAt,
            });
          } catch (releaseErr) {
            console.warn('[UsageLedger] Error releasing failed post quota on save:', releaseErr);
          }
        }
        if (post.status === 'scheduled' && post.scheduledFor) {
          const targetIds = post.targetAccountIds && post.targetAccountIds.length > 0
            ? post.targetAccountIds
            : [];
          const scheduledTimestamp = new Date(post.scheduledFor).getTime();

          for (const accId of targetIds) {
            const idempotencyKey = `job_${post.id}_${accId}_${scheduledTimestamp}`;
            const { error: jobErr } = await supabase.from('scheduled_jobs').upsert(
              {
                post_id: post.id,
                account_id: accId,
                scheduled_for: post.scheduledFor,
                status: 'pending',
                idempotency_key: idempotencyKey,
              },
              { onConflict: 'idempotency_key' }
            );
            if (jobErr) {
              console.error(`Failed to upsert scheduled_job (${idempotencyKey}) to Supabase:`, jobErr);
            }
          }
        }
      } catch (err) {
        console.error('Failed to sync post to Supabase:', err);
      }
    }

    // 2. Safely update user-scoped cache
    if (resolvedUser) {
      try {
        const currentPosts = StorageService.getPosts(resolvedUser);
        const index = currentPosts.findIndex((p) => p.id === post.id);
        let updatedPosts: Post[];
        if (index >= 0) {
          updatedPosts = currentPosts.map((p) => (p.id === post.id ? post : p));
        } else {
          updatedPosts = [post, ...currentPosts];
        }
        StorageService.savePosts(updatedPosts, resolvedUser);
      } catch (cacheErr) {
        console.warn('Cache write warning:', cacheErr);
      }
    }
  },

  /**
   * Delete a post from Supabase and cache with workspace isolation.
   * CRITICAL: Preserves immutable post_usage_ledger records so deleted posts NEVER restore monthly quota.
   */
  async deletePost(id: string, userId?: string, workspaceId?: string): Promise<void> {
    const resolvedUser = await getResolvedUserId(userId);
    const targetWsId = await resolveAuthorizedWorkspaceId(resolvedUser, workspaceId);

    // 1. Fetch post metadata before deletion to preserve its month and quota
    let postToDelete: any = null;
    if (resolvedUser) {
      postToDelete = StorageService.getPosts(resolvedUser).find((p) => p.id === id);
    }
    if (!postToDelete && supabase && targetWsId) {
      try {
        const { data } = await supabase.from('posts').select('*').eq('id', id).eq('workspace_id', targetWsId).single();
        if (data) postToDelete = data;
      } catch {}
    }

    // 2. Only retain quota when deleting an actually committed post (drafts & failed posts never count)
    const committedStatuses = new Set(['scheduled', 'published', 'partially_published', 'publishing']);
    const isCommittedQuotaPost = Boolean(postToDelete && committedStatuses.has(postToDelete.status));

    const targetDate = postToDelete?.scheduled_for || postToDelete?.scheduledFor || postToDelete?.published_at || postToDelete?.publishedAt || postToDelete?.created_at || postToDelete?.createdAt || new Date();
    const dateObj = new Date(targetDate);
    const validDate = isNaN(dateObj.getTime()) ? new Date() : dateObj;
    const year = validDate.getUTCFullYear();
    const month = String(validDate.getUTCMonth() + 1).padStart(2, '0');
    const monthKey = `${year}-${month}`;

    // 3. Burn post quota in memory and localStorage for this verified user only
    const ledgerOwner = resolvedUser || userId;
    if (isCommittedQuotaPost && ledgerOwner) {
      try {
        const { SubscriptionService } = await import('@/lib/subscription');
        SubscriptionService.burnPostQuota(id, monthKey, ledgerOwner);
      } catch {}
    }

    // 4. Ensure an immutable record exists in Supabase post_usage_ledger (never deleted)
    if (isCommittedQuotaPost && supabase && ledgerOwner && targetWsId) {
      try {
        await supabase.from('post_usage_ledger').upsert(
          [
            {
              post_id: id,
              user_id: ledgerOwner,
              workspace_id: targetWsId,
              month_key: monthKey,
              action_type: 'delete_retained',
              status: 'committed',
              idempotency_key: `burned_${monthKey}_${id}`,
            },
          ],
          { onConflict: 'post_id,account_id', ignoreDuplicates: true }
        );
      } catch (err) {
        console.warn('[UsageLedger] Error ensuring post_usage_ledger retention on delete:', err);
      }
    }

    // 5. Delete from scheduled_jobs and posts (NEVER delete from post_usage_ledger)
    if (supabase) {
      try {
        await supabase.from('scheduled_jobs').delete().eq('post_id', id);
        await supabase.from('posts').delete().eq('id', id).eq('workspace_id', targetWsId);
      } catch (err) {
        console.error('Failed to delete post from Supabase:', err);
      }
    }

    if (resolvedUser) {
      const currentPosts = StorageService.getPosts(resolvedUser).filter((p) => p.id !== id);
      StorageService.savePosts(currentPosts, resolvedUser);
    }
  },

  /**
   * Retrieves all distinct post IDs consumed from the immutable post_usage_ledger table in Supabase.
   * Merges Supabase remote records with local client cache to ensure deleted posts never restore quota.
   */
  async getLedgerPostIds(monthKey: string, userId?: string, workspaceId?: string): Promise<Set<string>> {
    const postIds = new Set<string>();
    const resolvedUser = await getResolvedUserId(userId);
    const ledgerOwner = resolvedUser || userId;
    if (!ledgerOwner) {
      return postIds;
    }
    const targetWsId = await resolveAuthorizedWorkspaceId(resolvedUser, workspaceId);

    // 1. Query Supabase post_usage_ledger table (never query unscoped without targetWsId or resolvedUser)
    if (supabase && (targetWsId || resolvedUser)) {
      try {
        let query = supabase
          .from('post_usage_ledger')
          .select('post_id, month_key, user_id, workspace_id, status')
          .eq('month_key', monthKey);

        if (targetWsId) {
          query = query.eq('workspace_id', targetWsId);
        } else if (resolvedUser) {
          query = query.eq('user_id', resolvedUser);
        }

        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            const rowStatus = String(row.status || 'committed').toLowerCase();
            if (rowStatus === 'failed' || rowStatus === 'draft') {
              continue;
            }
            if (row.post_id) {
              postIds.add(row.post_id);
              // Also sync to SubscriptionService in-memory & user-scoped local burned sets
              try {
                const { SubscriptionService } = await import('@/lib/subscription');
                SubscriptionService.burnPostQuota(row.post_id, monthKey, ledgerOwner);
              } catch {}
            }
          }
        }
      } catch (err) {
        console.warn('[UsageLedger] Failed to fetch post_usage_ledger from Supabase:', err);
      }
    }

    // 2. Merge with SubscriptionService user-isolated local ledger
    try {
      const { SubscriptionService } = await import('@/lib/subscription');
      const localIds = SubscriptionService.getLocalLedgerPostIds(monthKey, ledgerOwner);
      for (const id of localIds) {
        postIds.add(id);
      }
    } catch {}

    return postIds;
  },

  /**
   * Fetch accounts directly from Supabase with strict workspace isolation (single source of truth).
   */
  async getAccounts(userId?: string, workspaceId?: string): Promise<SocialAccount[]> {
    const resolvedUser = await getResolvedUserId(userId);
    if (!resolvedUser) {
      return [];
    }

    const targetWsId = (workspaceId && UUID_REGEX.test(workspaceId))
      ? workspaceId
      : await getUserWorkspaceId(resolvedUser);

    if (supabase) {
      const wsIds = await getUserAccessibleWorkspaceIds(resolvedUser, targetWsId);
      if (wsIds.length === 0) {
        return [];
      }
      let query = supabase.from('connected_accounts').select('*').order('created_at', { ascending: false });

      if (wsIds.length === 1) {
        query = query.eq('workspace_id', wsIds[0]);
      } else {
        query = query.in('workspace_id', wsIds);
      }

      const { data, error } = await query;

      if (error) {
        console.warn('[DatabaseService] Supabase getAccounts error:', error.message);
        throw new Error(`Failed to fetch connected accounts from Supabase: ${error.message}`);
      }

      if (Array.isArray(data)) {
        const loadedAccounts = data.map(mapDbAccountToAccount);
        StorageService.saveAccounts(loadedAccounts, resolvedUser);
        return loadedAccounts;
      }

      return [];
    }
    return StorageService.getAccounts(resolvedUser);
  },

  /**
   * Persist a connected account to Supabase with strict duplicate prevention and workspace isolation.
   */
  async saveAccount(
    account: SocialAccount,
    userId?: string,
    workspaceId?: string
  ): Promise<{
    success: boolean;
    isDuplicate?: boolean;
    limitReached?: boolean;
    limit?: number;
    current?: number;
    planId?: string;
    message?: string;
  }> {
    const resolvedUser = await getResolvedUserId(userId || account.userId);
    if (resolvedUser) {
      account.userId = resolvedUser;
    }

    const targetWsId = await resolveAuthorizedWorkspaceId(resolvedUser, workspaceId);
    if (!targetWsId) {
      return {
        success: false,
        message: 'Unable to resolve isolated workspace for this user.',
      };
    }

    await this.ensureDefaultWorkspace();

    // 1. Backend duplicate & reconnect management: query database strictly scoped to this workspace
    if (supabase) {
      try {
        const { data: existingRows, error: checkErr } = await supabase
          .from('connected_accounts')
          .select('id, platform, username, page_id')
          .eq('workspace_id', targetWsId)
          .eq('platform', account.platform);

        if (!checkErr && Array.isArray(existingRows)) {
          const existingMatch = existingRows.find((row) => {
            const sameId = row.id === account.id;
            const samePageId = Boolean(row.page_id && account.pageId && row.page_id === account.pageId);
            const sameUsername = Boolean(
              row.username &&
              account.username &&
              row.username.trim().toLowerCase() === account.username.trim().toLowerCase()
            );
            return sameId || samePageId || sameUsername;
          });

          if (existingMatch) {
            console.log(`[Account Refresh] Updating existing ${account.platform} account "${account.username}" (${existingMatch.id}) with fresh credentials.`);
            const updatedAccount: SocialAccount = {
              ...account,
              id: existingMatch.id,
              status: 'connected',
            };
            const dbAcc = mapAccountToDbAccount(updatedAccount, targetWsId);
            await supabase.from('connected_accounts').upsert(dbAcc);

            if (resolvedUser) {
              const currentAccounts = StorageService.getAccounts(resolvedUser);
              const updatedAccounts = currentAccounts.map((a) => (a.id === existingMatch.id ? updatedAccount : a));
              if (!updatedAccounts.some((a) => a.id === existingMatch.id)) {
                updatedAccounts.push(updatedAccount);
              }
              StorageService.saveAccounts(updatedAccounts, resolvedUser);
            }

            return {
              success: true,
              isDuplicate: false,
              message: 'Account connection refreshed and saved successfully!',
            };
          }
        }

        // New channel connection: enforce subscription channel capacity limit across user's accessible workspaces
        const wsIds = resolvedUser ? await getUserAccessibleWorkspaceIds(resolvedUser, targetWsId) : [targetWsId];
        let countQuery = supabase
          .from('connected_accounts')
          .select('id, platform, page_id');
        if (wsIds.length === 1) {
          countQuery = countQuery.eq('workspace_id', wsIds[0]);
        } else if (wsIds.length > 1) {
          countQuery = countQuery.in('workspace_id', wsIds);
        }
        const { data: wsAccountRows } = await countQuery;
        const validTotalChannels = (wsAccountRows || []).filter(
          (r) => r.id !== 'li_org_planposter' && r.page_id !== 'urn:li:organization:planposter' && r.platform !== 'pinterest'
        ).length;

        const { SubscriptionService } = await import('@/lib/subscription');
        const limitCheck = await SubscriptionService.checkCanConnectChannel(
          resolvedUser || undefined,
          undefined,
          validTotalChannels
        );

        if (!limitCheck.allowed) {
          console.warn('[Channel Limit Blocked]:', limitCheck.reason);
          return {
            success: false,
            isDuplicate: false,
            limitReached: true,
            limit: limitCheck.limit,
            current: limitCheck.current,
            planId: limitCheck.planId,
            message: limitCheck.reason,
          };
        }
      } catch (err) {
        console.error('Database duplicate check error:', err);
      }
    }

    // 2. User-scoped storage cache sync preparation
    if (resolvedUser) {
      const currentAccounts = StorageService.getAccounts(resolvedUser);
      const updated = currentAccounts.map((a) => (a.id === account.id || (a.pageId && a.pageId === account.pageId) ? account : a));
      if (!updated.some((a) => a.id === account.id)) {
        updated.push(account);
      }
      StorageService.saveAccounts(updated, resolvedUser);
    }

    // 3. In browser sessions, persist through server API so OAuth tokens use server AES-256-GCM encryption
    if (typeof window !== 'undefined') {
      try {
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
        if (headers['Authorization']) {
          const res = await fetch('/api/channels/save', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              account,
              userId: resolvedUser,
              workspaceId: targetWsId,
            }),
          });
          const data = await res.json().catch(() => null);
          if (res.ok && data?.success) {
            if (resolvedUser) {
              const currentAccounts = StorageService.getAccounts(resolvedUser);
              const updatedAccounts = [...currentAccounts.filter((a) => a.id !== account.id), account];
              StorageService.saveAccounts(updatedAccounts, resolvedUser);
            }
            return {
              success: true,
              isDuplicate: Boolean(data.isDuplicate),
              message: data.message || 'Account connected successfully!',
            };
          }
          if (data) {
            return {
              success: false,
              isDuplicate: Boolean(data.isDuplicate),
              limitReached: Boolean(data.limitReached),
              limit: data.limit,
              current: data.current,
              planId: data.planId,
              message: data.message || 'Failed to save connected account.',
            };
          }
        }
      } catch (apiErr) {
        console.warn('[DatabaseService] Browser /api/channels/save fallback notice:', apiErr);
      }
    }

    // 4. Server-side / fallback save to Supabase with targetWsId
    if (supabase) {
      try {
        const dbAcc = mapAccountToDbAccount(account, targetWsId);
        const { error: upsertErr } = await supabase.from('connected_accounts').upsert(dbAcc);
        if (upsertErr) {
          console.warn('[Supabase] Initial account upsert warning:', upsertErr.message);
          delete dbAcc.refresh_token;
          delete dbAcc.token_expires_at;
          const { error: retryErr } = await supabase.from('connected_accounts').upsert(dbAcc);
          if (retryErr) {
            console.error('[Supabase] Account upsert error:', retryErr);
            return {
              success: false,
              limitReached: retryErr.message?.includes('CHANNEL_LIMIT_REACHED'),
              message: `Database error: ${retryErr.message}`,
            };
          }
        }
      } catch (err) {
        console.error('Failed to sync account to Supabase:', err);
        return {
          success: false,
          message: 'Network error saving account to database.',
        };
      }
    }

    // 4. Update user-scoped cache
    if (resolvedUser) {
      const currentAccounts = StorageService.getAccounts(resolvedUser);
      const updatedAccounts = [...currentAccounts.filter((a) => a.id !== account.id), account];
      StorageService.saveAccounts(updatedAccounts, resolvedUser);
    }

    return {
      success: true,
      isDuplicate: false,
      message: 'Account connected successfully!',
    };
  },

  /**
   * Delete an account from Supabase and cache with workspace isolation.
   */
  async deleteAccount(id: string, userId?: string, workspaceId?: string): Promise<void> {
    const resolvedUser = await getResolvedUserId(userId);

    if (supabase) {
      try {
        const wsIds = resolvedUser ? await getUserAccessibleWorkspaceIds(resolvedUser, workspaceId) : [];
        if (resolvedUser && wsIds.length > 0) {
          const { error } = await supabase
            .from('connected_accounts')
            .delete()
            .eq('id', id)
            .in('workspace_id', wsIds);
          if (error) {
            console.error('[DatabaseService] Failed to delete account from Supabase:', error);
          } else {
            console.log('[DatabaseService] Successfully deleted account from Supabase:', id);
          }
        }
      } catch (err) {
        console.error('[DatabaseService] Exception deleting account from Supabase:', err);
      }
    }

    // Purge from both user-scoped cache and global/default cache
    if (resolvedUser) {
      const current = StorageService.getAccounts(resolvedUser).filter((a) => a.id !== id);
      StorageService.saveAccounts(current, resolvedUser);
    }
    const defaultAccs = StorageService.getAccounts().filter((a) => a.id !== id);
    StorageService.saveAccounts(defaultAccs);
    invalidateUserWorkspaceCaches(resolvedUser || undefined);
  },

  /**
   * Persist fresh post analytics into Supabase and local cache.
   */
  async savePostAnalytics(
    postId: string,
    metricsMap: Record<string, PlatformPostMetrics>,
    workspaceId: string = DEFAULT_WORKSPACE_ID
  ): Promise<Post | null> {
    let currentPost: Post | null = null;
    if (supabase) {
      try {
        const { data: row, error: selErr } = await supabase
          .from('posts')
          .select('*')
          .eq('id', postId)
          .single();
        if (!selErr && row) {
          currentPost = mapDbPostToPost(row);
        }
      } catch (err) {
        console.warn('[Analytics DB] Supabase post lookup warning:', err);
      }
    }

    if (!currentPost) {
      const posts = StorageService.getPosts();
      currentPost = posts.find((p) => p.id === postId) || null;
    }

    if (!currentPost) {
      console.warn(`[Analytics DB] Post #${postId} not found in DB or cache.`);
      return null;
    }

    let metricsChanged = false;
    const updatedResults = { ...(currentPost.results || {}) };
    for (const [accId, metrics] of Object.entries(metricsMap)) {
      const prevMetrics = updatedResults[accId]?.analytics;
      if (
        !prevMetrics ||
        prevMetrics.views !== metrics.views ||
        prevMetrics.likes !== metrics.likes ||
        prevMetrics.comments !== metrics.comments ||
        prevMetrics.shares !== metrics.shares
      ) {
        metricsChanged = true;
      }
      if (updatedResults[accId]) {
        updatedResults[accId] = {
          ...updatedResults[accId],
          analytics: metrics,
        };
      } else {
        metricsChanged = true;
        updatedResults[accId] = {
          status: 'success',
          platform: metrics.platform,
          externalPostId: metrics.externalPostId,
          analytics: metrics,
        };
      }
    }

    const updatedPost: Post = {
      ...currentPost,
      results: updatedResults,
      analytics: metricsMap,
      updatedAt: metricsChanged ? new Date().toISOString() : currentPost.updatedAt,
    };

    if (supabase && metricsChanged) {
      try {
        const { error: updErr } = await supabase
          .from('posts')
          .update({
            results: updatedResults,
            updated_at: new Date().toISOString(),
          })
          .eq('id', postId);

        if (updErr) {
          console.error('[Analytics DB] Failed to update post results in Supabase:', updErr);
        }
      } catch (err) {
        console.error('[Analytics DB] Error updating post results in Supabase:', err);
      }
    }

    if (!supabase) {
      try {
        const curPosts = StorageService.getPosts(currentPost.userId);
        const idx = curPosts.findIndex((p) => p.id === postId);
        if (idx >= 0) {
          curPosts[idx] = updatedPost;
        } else {
          curPosts.unshift(updatedPost);
        }
        StorageService.savePosts(curPosts, currentPost.userId);
      } catch (cacheErr) {
        console.warn('[Analytics DB] StorageService update warning:', cacheErr);
      }
    }

    return updatedPost;
  },
};
