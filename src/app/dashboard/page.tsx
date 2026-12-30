'use client';

import { getLocalDateString, formatLocalToUtcIso } from '@/lib/dateUtils';
import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { Sidebar, ActiveTab } from '@/components/Sidebar';
import { NewPostLaunchpad } from '@/components/NewPostLaunchpad';
import { PlanPosterLogo } from '@/components/PlanPosterLogo';
import { DashboardSkeletonLoader } from '@/components/DashboardSkeletonLoader';
import {
  INITIAL_WORKSPACES,
  StorageService,
} from '@/lib/storage';
import { DatabaseService, DEFAULT_WORKSPACE_ID, getUserWorkspaceId, invalidateUserWorkspaceCaches } from '@/lib/dbClient';
import { Post, SocialAccount, Workspace, PostMedia, PostType, SocialPlatform } from '@/types/social';
import { supabase, signInWithGoogle, signOutUser, getGuestUser, signInAsGuest, getAuthHeaders } from '@/lib/supabase';
import type { PublishProgressCallback } from '@/lib/publisher';
import { syncUserProfile } from '@/lib/userSync';
import { TelemetryTracker } from '@/components/TelemetryTracker';
import {
  Globe,
  ArrowLeft,
  LogOut,
  ShieldCheck,
  Sparkles,
  Loader2,
  Layers,
  CheckCircle2,
  X,
  Menu,
  Grid,
  Calendar,
  TrendingUp,
  Plus,
  MessageSquareHeart,
} from 'lucide-react';
import Link from 'next/link';
import { FeedbackModal } from '@/components/FeedbackModal';

const ViewLoadingSkeleton = () => <DashboardSkeletonLoader fullPage={false} message="" />;

/**
 * Sync browser address bar directly via native History.prototype methods so tab switches
 * never trigger Next.js App Router reconciliation or synchronous layout re-evaluation.
 */
function syncBrowserUrl(targetPath: string, replace = false) {
  if (typeof window === 'undefined') return;
  try {
    const proto = window.History?.prototype;
    if (replace) {
      if (proto?.replaceState) {
        proto.replaceState.call(window.history, null, '', targetPath);
      } else {
        window.history.replaceState(null, '', targetPath);
      }
    } else if (proto?.pushState) {
      proto.pushState.call(window.history, null, '', targetPath);
    } else {
      window.history.pushState(null, '', targetPath);
    }
  } catch {
    if (replace) {
      window.history.replaceState(null, '', targetPath);
    } else {
      window.history.pushState(null, '', targetPath);
    }
  }
}

/**
 * Keep-alive panel isolation: skips React reconciliation for already-mounted hidden tabs
 * so switching tabs feels instantaneous across both mobile and desktop.
 */
const KeepAliveSlot = React.memo(
  function KeepAliveSlot({ isActive, children }: { isActive: boolean; children: React.ReactNode }) {
    return (
      <div className={isActive ? 'block' : 'hidden'} aria-hidden={!isActive}>
        {children}
      </div>
    );
  },
  (prev, next) => !prev.isActive && !next.isActive
);

// Code-split heavy views for massive performance & fast initial load on mobile/desktop
const CalendarView = dynamic(() => import('@/components/CalendarView').then((m) => m.CalendarView), {
  loading: () => <ViewLoadingSkeleton />,
});
const PostsManager = dynamic(() => import('@/components/PostsManager').then((m) => m.PostsManager), {
  loading: () => <ViewLoadingSkeleton />,
});
const InsightsView = dynamic(() => import('@/components/InsightsView').then((m) => m.InsightsView), {
  loading: () => <ViewLoadingSkeleton />,
});
const ConnectedAccounts = dynamic(
  () => import('@/components/ConnectedAccounts').then((m) => m.ConnectedAccounts),
  { loading: () => <ViewLoadingSkeleton /> }
);
const SettingsView = dynamic(() => import('@/components/SettingsView').then((m) => m.SettingsView), {
  loading: () => <ViewLoadingSkeleton />,
});
const CreatePostDashboard = dynamic(
  () => import('@/components/CreatePostDashboard').then((m) => m.CreatePostDashboard),
  { loading: () => <ViewLoadingSkeleton /> }
);
const BackgroundWorkerSimulator = dynamic(
  () => import('@/components/BackgroundWorkerSimulator').then((m) => m.BackgroundWorkerSimulator),
  { loading: () => <ViewLoadingSkeleton /> }
);
const AnalyticsView = dynamic(() => import('@/components/AnalyticsView').then((m) => m.AnalyticsView), {
  loading: () => <ViewLoadingSkeleton />,
});
const PlansAndBillingsView = dynamic(
  () => import('@/components/PlansAndBillingsView').then((m) => m.PlansAndBillingsView),
  { loading: () => <ViewLoadingSkeleton /> }
);

// Canonical Buffer-style pathname mappings
export const tabToPathMap: Record<ActiveTab, string> = {
  'new-post': '/dashboard',
  'create-composer': '/dashboard',
  'posts-all': '/posts',
  'posts-scheduled': '/posts',
  'posts-posted': '/posts',
  'posts-drafts': '/posts',
  'posts-failed': '/posts',
  'calendar': '/calendar',
  'analytics': '/analytics',
  'insights': '/analytics',
  'plans-billings': '/plans-and-billings',
  'connections': '/connections',
  'settings': '/settings',
  'worker-console': '/dashboard',
};

// Canonical Buffer-style browser tab titles
export const tabToTitleMap: Record<ActiveTab, string> = {
  'new-post': 'Dashboard | Plan Poster',
  'create-composer': 'Create Post | Plan Poster',
  'posts-all': 'Posts Management | Plan Poster',
  'posts-scheduled': 'Scheduled Posts | Plan Poster',
  'posts-posted': 'Published Posts | Plan Poster',
  'posts-drafts': 'Drafts | Plan Poster',
  'posts-failed': 'Failed Alerts | Plan Poster',
  'calendar': 'Content Calendar | Plan Poster',
  'analytics': 'Analytics & Performance | Plan Poster',
  'insights': 'Analytics & Insights | Plan Poster',
  'plans-billings': 'Plans and Billings | Plan Poster',
  'connections': 'Connected Channels | Plan Poster',
  'settings': 'Settings | Plan Poster',
  'worker-console': 'Worker Console | Plan Poster',
};

export const pathToTabMap: Record<string, ActiveTab> = {
  '/dashboard': 'new-post',
  '/home': 'new-post',
  '/posts': 'posts-all',
  '/calendar': 'calendar',
  '/analytics': 'insights',
  '/insights': 'insights',
  '/plans-and-billings': 'plans-billings',
  '/billing': 'plans-billings',
  '/channels': 'connections',
  '/connections': 'connections',
  '/settings': 'settings',
};

export default function DashboardPage({ initialTab }: { initialTab?: ActiveTab } = {}) {
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [mediaItems, setMediaItems] = useState<PostMedia[]>([]);
  const [currentWorkspaceId, setCurrentWorkspaceId] = useState<string>('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [authUser, setAuthUser] = useState<{ id?: string; email?: string; user_metadata?: Record<string, unknown> } | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [pendingOAuthSearch, setPendingOAuthSearch] = useState<string>('');
  const currentUserIdRef = React.useRef<string | null>(null);
  const initializingUserIdRef = React.useRef<string | null>(null);
  const postsRequestVersionRef = React.useRef<number>(0);
  const refreshDebounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const mainScrollRef = React.useRef<HTMLElement>(null);

  const mergeSyncedAvatars = (syncedAccounts: Array<{ id: string; avatarUrl?: string }>) => {
    if (!Array.isArray(syncedAccounts) || syncedAccounts.length === 0) return;
    setAccounts((prev) => {
      let hasChanges = false;
      const next = prev.map((acc) => {
        const matched = syncedAccounts.find((a) => a.id === acc.id);
        if (!matched?.avatarUrl || matched.avatarUrl === acc.avatarUrl) return acc;
        // Keep already-mirrored permanent Supabase Storage avatars stable to prevent image flashing
        if (
          acc.avatarUrl &&
          acc.avatarUrl.includes('supabase.co/storage') &&
          !matched.avatarUrl.includes('supabase.co/storage')
        ) {
          return acc;
        }
        hasChanges = true;
        return { ...acc, avatarUrl: matched.avatarUrl };
      });
      return hasChanges ? next : prev;
    });
  };

  const mergeUpdatedPostsIntoState = (updatedSubset: Post[]) => {
    if (!Array.isArray(updatedSubset) || updatedSubset.length === 0) return;
    const updatedById = new Map(updatedSubset.map((p) => [p.id, p]));
    setPosts((prev) => {
      const next = prev.map((existing) => {
        const fresh = updatedById.get(existing.id);
        if (!fresh) return existing;
        return {
          ...existing,
          analytics: fresh.analytics ?? existing.analytics,
          results: fresh.results ?? existing.results,
        };
      });
      if (currentUserIdRef.current) {
        StorageService.savePosts(next, currentUserIdRef.current);
      }
      return next;
    });
  };

  // User Initialization: cache-first 0ms boot + silent Supabase sync
  const initUserData = async (user: { id?: string; email?: string; user_metadata?: Record<string, unknown> } | null) => {
    if (!user || !user.id) {
      currentUserIdRef.current = null;
      initializingUserIdRef.current = null;
      setAccounts([]);
      setPosts([]);
      setMediaItems([]);
      setIsLoaded(true);
      return;
    }

    // Prevent overlapping duplicate initialization for the same user
    if (initializingUserIdRef.current === user.id) {
      return;
    }
    initializingUserIdRef.current = user.id;

    const isDifferentUser = currentUserIdRef.current !== null && currentUserIdRef.current !== user.id;
    const isInitialLoad = currentUserIdRef.current === null;
    currentUserIdRef.current = user.id;

    if (isDifferentUser) {
      invalidateUserWorkspaceCaches();
      setAccounts([]);
      setPosts([]);
      setMediaItems([]);
      setCurrentWorkspaceId('');
    }

    // 0ms Instant Cache Hydration for returning devices (eliminates blank spinner on mobile & laptop)
    const hasWarmCache = !isDifferentUser && StorageService.hasUserCache(user.id);
    if (hasWarmCache) {
      const cachedAccounts = StorageService.getAccounts(user.id);
      const cachedPosts = StorageService.getPosts(user.id);
      const cachedMedia = StorageService.getMedia(user.id);
      setAccounts(cachedAccounts);
      setPosts(cachedPosts);
      setMediaItems(cachedMedia);
      setIsLoaded(true);
      setAuthChecking(false);
    } else if (isInitialLoad || isDifferentUser) {
      setIsLoaded(false);
    }

    // Non-blocking profile sync on background
    syncUserProfile(user).catch(() => {});

    const requestVersion = ++postsRequestVersionRef.current;

    try {
      const userWs = await getUserWorkspaceId(user.id);
      if (requestVersion !== postsRequestVersionRef.current) return;
      setCurrentWorkspaceId(userWs);

      const now = new Date();
      const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

      const [dbAccounts, dbPosts] = await Promise.all([
        DatabaseService.getAccounts(user.id, userWs),
        DatabaseService.getPosts(user.id, userWs),
      ]);

      if (requestVersion !== postsRequestVersionRef.current) return;

      setAccounts(dbAccounts);
      setPosts(dbPosts);
      setMediaItems(StorageService.getMedia(user.id));
      setIsLoaded(true);
      setAuthChecking(false);

      // Warm immutable usage ledger + purge legacy keys lazily without blocking render
      setTimeout(() => {
        import('@/lib/subscription')
          .then(({ SubscriptionService }) => {
            SubscriptionService.purgeLegacyQuotaStorage();
            if (isDifferentUser) {
              SubscriptionService.clearInMemoryUsage();
            }
          })
          .catch(() => {});
        DatabaseService.getLedgerPostIds(monthKey, user.id, userWs).catch(() => {});
      }, 300);

      // Cooldown-gated background avatar sync (at most once per 15 min per session)
      let shouldSyncAvatars = true;
      try {
        const lastSyncRaw = sessionStorage.getItem(`pb_avatar_sync_at_${userWs}`);
        if (lastSyncRaw && Date.now() - Number(lastSyncRaw) < 15 * 60 * 1000) {
          shouldSyncAvatars = false;
        } else {
          sessionStorage.setItem(`pb_avatar_sync_at_${userWs}`, String(Date.now()));
        }
      } catch {}

      if (shouldSyncAvatars && dbAccounts.length > 0) {
        setTimeout(() => {
          getAuthHeaders({ 'Content-Type': 'application/json' })
            .then((headers) =>
              fetch('/api/accounts/sync-avatars', {
                method: 'POST',
                headers,
                body: JSON.stringify({ workspaceId: userWs, userId: user.id }),
              })
            )
            .then((r) => r.json())
            .then((res) => {
              if (res?.success && Array.isArray(res.accounts)) {
                mergeSyncedAvatars(res.accounts);
              }
            })
            .catch(() => {});
        }, 1200);
      }
    } catch (err) {
      console.error('Failed to initialize user data:', err);
      if (isDifferentUser) {
        setAccounts([]);
        setPosts([]);
      }
    } finally {
      if (initializingUserIdRef.current === user.id) {
        initializingUserIdRef.current = null;
      }
      setIsLoaded(true);
    }
  };

  // Helper to resolve active tab from clean pathname, initialTab prop, or persisted storage across refresh
  const resolveInitialTab = React.useCallback((): ActiveTab => {
    if (typeof window === 'undefined') return initialTab || 'new-post';

    const pathname = window.location.pathname.replace(/\/$/, '') || '/dashboard';
    const params = new URLSearchParams(window.location.search);

    // OAuth return callbacks always route to connections
    if (
      params.get('fb_connect_success') === 'true' ||
      params.get('ig_connect_success') === 'true' ||
      params.get('youtube_connect_success') === 'true' ||
      params.get('li_connect_success') === 'true' ||
      params.get('th_connect_success') === 'true' ||
      params.get('li_select_accounts') === 'true' ||
      params.get('no_instagram_found') === 'true' ||
      params.get('already_connected') === 'true' ||
      params.get('limit_reached') === 'true' ||
      params.get('tab') === 'connections' ||
      params.get('error')
    ) {
      return 'connections';
    }

    // Direct pathname mapping (Buffer standard: /calendar, /posts, /analytics, /channels, /settings)
    if (pathToTabMap[pathname]) {
      return pathToTabMap[pathname];
    }

    if (initialTab) {
      return initialTab;
    }

    const tabParam = params.get('tab');
    const validTabs: Record<string, ActiveTab> = {
      'new-post': 'new-post',
      'create': 'new-post',
      'launchpad': 'new-post',
      'create-composer': 'create-composer',
      'composer': 'create-composer',
      'calendar': 'calendar',
      'posts': 'posts-all',
      'posts-all': 'posts-all',
      'posts-scheduled': 'posts-scheduled',
      'scheduled': 'posts-scheduled',
      'posts-posted': 'posts-posted',
      'posted': 'posts-posted',
      'published': 'posts-posted',
      'posts-drafts': 'posts-drafts',
      'drafts': 'posts-drafts',
      'posts-failed': 'posts-failed',
      'failed': 'posts-failed',
      'connections': 'connections',
      'channels': 'connections',
      'accounts': 'connections',
      'analytics': 'analytics',
      'insights': 'insights',
      'plans-billings': 'plans-billings',
      'plans-and-billings': 'plans-billings',
      'billing': 'plans-billings',
      'plans': 'plans-billings',
      'settings': 'settings',
      'worker-console': 'worker-console',
      'worker': 'worker-console',
    };

    if (tabParam && validTabs[tabParam]) {
      return validTabs[tabParam];
    }

    // On browser refresh, preserve current tab from session/local storage if URL query was omitted
    try {
      const stored = sessionStorage.getItem('postingtube_active_tab') || localStorage.getItem('postingtube_active_tab');
      if (stored && validTabs[stored]) {
        return validTabs[stored];
      }
    } catch (e) {}

    return 'new-post';
  }, [initialTab]);

  // Active tab state: Preserves current page across browser refresh (F5/Ctrl+R)
  const [activeTab, setActiveTab] = useState<ActiveTab>(resolveInitialTab);
  // Keep visited view groups mounted for 0ms instant tab switching after first visit
  const [visitedViewGroups, setVisitedViewGroups] = useState<Set<string>>(() => {
    const init = resolveInitialTab();
    return new Set([init.startsWith('posts-') ? 'posts' : init]);
  });
  const markTabVisited = (tab: ActiveTab) => {
    const key = tab.startsWith('posts-') ? 'posts' : tab;
    setVisitedViewGroups((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  // Track previous tab to guarantee intelligent, safe Back navigation to Dashboard
  const [previousTab, setPreviousTab] = useState<ActiveTab>('new-post');
  const [createDashboardType, setCreateDashboardType] = useState<'text' | 'image' | 'video'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const typeParam = params.get('type');
      if (typeParam === 'text' || typeParam === 'image' || typeParam === 'video') {
        return typeParam;
      }
      try {
        const stored = sessionStorage.getItem('postingtube_composer_type') || localStorage.getItem('postingtube_composer_type');
        if (stored === 'text' || stored === 'image' || stored === 'video') {
          return stored;
        }
      } catch {}
    }
    return 'text';
  });
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<Partial<Post> | null>(null);
  const publishingPostIdsRef = React.useRef<Set<string>>(new Set());
  const handleRefreshUserDataRef = React.useRef<((options?: { skipAvatarSync?: boolean }) => Promise<void>) | null>(null);
  const handlePublishNowRef = React.useRef<((post: Post, options?: { isAutoSchedule?: boolean; force?: boolean }) => Promise<void>) | null>(null);
  const [selectedInsightsAccountId, setSelectedInsightsAccountId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('postingtube_insights_account');
        if (stored) return stored;
      } catch (e) {}
    }
    return 'all';
  });

  // Success Toast Notification state
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Auto-dismiss success toast after 5s
  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => setSuccessToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [successToast]);

  // Auth State Guard: Preserves session on OAuth return and protects routes
  useEffect(() => {
    let isMounted = true;
    let authSubscription: { unsubscribe: () => void } | null = null;

    async function checkAuth() {
      const isOAuthReturn = typeof window !== 'undefined' && (
        new URLSearchParams(window.location.search).get('fb_connect_success') === 'true' ||
        new URLSearchParams(window.location.search).get('ig_connect_success') === 'true' ||
        new URLSearchParams(window.location.search).get('youtube_connect_success') === 'true' ||
        new URLSearchParams(window.location.search).get('li_connect_success') === 'true' ||
        new URLSearchParams(window.location.search).get('th_connect_success') === 'true' ||
        new URLSearchParams(window.location.search).get('li_select_accounts') === 'true' ||
        new URLSearchParams(window.location.search).get('no_instagram_found') === 'true' ||
        new URLSearchParams(window.location.search).get('already_connected') === 'true' ||
        new URLSearchParams(window.location.search).get('limit_reached') === 'true' ||
        new URLSearchParams(window.location.search).get('tab') === 'connections'
      );
      const hasAuthCookie = typeof document !== 'undefined' && document.cookie.includes('pb_auth_session=1');

      // 1. Check Supabase authenticated session FIRST (Single Source of Truth)
      if (supabase) {
        // Register single auth state listener with proper cleanup
        const { data: listener } = supabase.auth.onAuthStateChange(async (event, session) => {
          if (!isMounted) return;
          if (session?.user) {
            if (typeof window !== 'undefined') {
              localStorage.removeItem('pb_guest_session');
            }
            if (
              session.user.id !== currentUserIdRef.current &&
              initializingUserIdRef.current !== session.user.id
            ) {
              setAuthUser(session.user);
              await initUserData(session.user);
            }
            setAuthChecking(false);
          } else if (event === 'SIGNED_OUT') {
            currentUserIdRef.current = null;
            initializingUserIdRef.current = null;
            invalidateUserWorkspaceCaches();
            StorageService.clearAllUserCaches();
            import('@/lib/subscription')
              .then(({ SubscriptionService }) => {
                SubscriptionService.purgeLegacyQuotaStorage();
                SubscriptionService.clearInMemoryUsage();
              })
              .catch(() => {});
            setAuthUser(null);
            setAccounts([]);
            setPosts([]);
            window.location.href = '/login?redirectTo=/dashboard';
          }
        });
        authSubscription = listener.subscription;

        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user) {
            if (typeof window !== 'undefined') {
              localStorage.removeItem('pb_guest_session');
            }
            if (isMounted) {
              setAuthUser(session.user);
              await initUserData(session.user);
              setAuthChecking(false);
            }
            return;
          }
        } catch (e) {
          console.warn('Session check warning:', e);
        }

        // Check current session via getUser
        try {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            if (typeof window !== 'undefined') {
              localStorage.removeItem('pb_guest_session');
            }
            if (isMounted) {
              setAuthUser(user);
              await initUserData(user);
              setAuthChecking(false);
            }
            return;
          }
        } catch {}

        // If returning from OAuth callback, wait briefly for auth cookie
        if (isOAuthReturn || hasAuthCookie) {
          const { data: { session: retSession } } = await supabase.auth.getSession();
          if (retSession?.user) {
            if (typeof window !== 'undefined') {
              localStorage.removeItem('pb_guest_session');
            }
            if (isMounted) {
              setAuthUser(retSession.user);
              await initUserData(retSession.user);
              setAuthChecking(false);
            }
            return;
          }
        }
      }

      // 2. Check guest demo session only if explicitly saved AND no Supabase session exists
      const guest = getGuestUser();
      if (guest) {
        if (isMounted) {
          setAuthUser(guest);
          await initUserData(guest);
          setAuthChecking(false);
        }
        return;
      }

      // 3. If unauthenticated, redirect to login
      if (isMounted) {
        setAuthChecking(false);
        if (typeof window !== 'undefined') {
          window.location.href = '/login?redirectTo=/dashboard';
        }
      }
    }

    checkAuth();

    return () => {
      isMounted = false;
      authSubscription?.unsubscribe();
    };
  }, []);

  // Listen for OAuth callbacks or URL navigation params
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const rawSearch = window.location.search;
      const params = new URLSearchParams(rawSearch);
      const hasOauthFeedback =
        params.get('fb_connect_success') === 'true' ||
        params.get('ig_connect_success') === 'true' ||
        params.get('youtube_connect_success') === 'true' ||
        params.get('li_connect_success') === 'true' ||
        params.get('th_connect_success') === 'true' ||
        params.get('li_select_accounts') === 'true' ||
        params.get('no_instagram_found') === 'true' ||
        params.get('already_connected') === 'true' ||
        params.get('limit_reached') === 'true' ||
        Boolean(params.get('error')) ||
        Boolean(params.get('notice'));
      const isOauthReturn = hasOauthFeedback || params.get('tab') === 'connections';

      if (hasOauthFeedback && rawSearch) {
        try {
          sessionStorage.setItem('pb_pending_oauth_return', rawSearch);
        } catch {}
        queueMicrotask(() => {
          setPendingOAuthSearch(rawSearch);
        });
      }

      if (isOauthReturn) {
        try {
          localStorage.setItem('postingtube_active_tab', 'connections');
          sessionStorage.setItem('postingtube_active_tab', 'connections');
          localStorage.removeItem('postingtube_composer_type');
          sessionStorage.removeItem('postingtube_composer_type');
        } catch {}

        queueMicrotask(() => {
          markTabVisited('connections');
          setActiveTab('connections');
          document.title = tabToTitleMap.connections;

          if (params.get('fb_connect_success') === 'true') {
            setSuccessToast('Facebook page connected successfully!');
          } else if (params.get('ig_connect_success') === 'true') {
            setSuccessToast('Instagram account connected successfully!');
          } else if (params.get('youtube_connect_success') === 'true') {
            setSuccessToast('YouTube channel connected successfully!');
          } else if (params.get('li_connect_success') === 'true') {
            setSuccessToast('LinkedIn account connected successfully!');
          } else if (params.get('th_connect_success') === 'true') {
            setSuccessToast('Threads profile connected successfully!');
          }
        });

        // Refresh connected accounts immediately if user session is already idle (otherwise initUserData loads them cleanly)
        if (currentUserIdRef.current && !initializingUserIdRef.current) {
          DatabaseService.getAccounts(currentUserIdRef.current, currentWorkspaceId)
            .then((fresh) => {
              if (Array.isArray(fresh)) {
                setAccounts(fresh);
              }
            })
            .catch((err) => console.warn('Failed to refresh accounts on OAuth return:', err));
        }
      } else if (params.get('payment') === 'success') {
        const upgradedPlan = params.get('plan');
        queueMicrotask(() => {
          setSuccessToast(
            upgradedPlan
              ? `Plan upgraded to ${upgradedPlan.toUpperCase()}! Ready to connect channels.`
              : 'Plan upgraded successfully! Ready to connect channels.'
          );
        });
      }

      // Buffer Clean URL Enforcement: Purge any query parameters from address bar immediately
      if (rawSearch) {
        const cleanPath = window.location.pathname.replace(/\/$/, '') || '/dashboard';
        const targetCleanPath = isOauthReturn
          ? '/connections'
          : pathToTabMap[cleanPath]
          ? cleanPath
          : tabToPathMap[resolveInitialTab()] || '/dashboard';
        syncBrowserUrl(targetCleanPath, true);
      }
    }
  }, [resolveInitialTab]);

  // Centralized Browser Back / Forward History Navigation Listener
  useEffect(() => {
    const handlePopState = () => {
      const pathname = window.location.pathname.replace(/\/$/, '') || '/dashboard';
      const targetTab = pathToTabMap[pathname] || resolveInitialTab();
      if (targetTab !== 'create-composer') {
        setEditingPost(null);
      }
      markTabVisited(targetTab);
      setActiveTab(targetTab);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [resolveInitialTab]);

  // Preload interactive route chunks right after dashboard hydration so tab switches happen with 0ms download lag
  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;
    let cancelled = false;
    const warmChunks = () => {
      if (cancelled) return;
      import('@/components/PostsManager').catch(() => {});
      import('@/components/CalendarView').catch(() => {});
      import('@/components/InsightsView').catch(() => {});
      import('@/components/AnalyticsView').catch(() => {});
      import('@/components/ConnectedAccounts').catch(() => {});
      import('@/components/CreatePostDashboard').catch(() => {});
      import('@/components/SettingsView').catch(() => {});
      import('@/components/PlansAndBillingsView').catch(() => {});
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(warmChunks, { timeout: 350 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }
    const timer = setTimeout(warmChunks, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isLoaded]);

  // Realtime subscription on Supabase `posts` table (debounced so rapid multi-row updates never cause UI flicker)
  useEffect(() => {
    if (!supabase || !authUser?.id) return;
    const client = supabase;

    const channel = client
      .channel(`realtime:posts:${authUser.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'posts',
        },
        () => {
          if (refreshDebounceTimerRef.current) {
            clearTimeout(refreshDebounceTimerRef.current);
          }
          refreshDebounceTimerRef.current = setTimeout(() => {
            handleRefreshUserDataRef.current?.({ skipAvatarSync: true });
          }, 800);
        }
      )
      .subscribe();

    return () => {
      if (refreshDebounceTimerRef.current) {
        clearTimeout(refreshDebounceTimerRef.current);
      }
      client.removeChannel(channel);
    };
  }, [authUser?.id]);

  // Automatically monitors due scheduled posts & recovers stale 'publishing' posts without idle CPU polling
  useEffect(() => {
    if (!isLoaded || accounts.length === 0) return;

    const hasPendingPosts = posts.some(
      (p) => p.status === 'scheduled' || p.status === 'publishing'
    );
    if (!hasPendingPosts) return;

    let isExecuting = false;
    const STALE_CLIENT_RECOVERY_MS = 90 * 1000;

    const checkAndDispatchPosts = async () => {
      if (isExecuting) return;
      const nowMs = Date.now();
      const dueOrStalePosts = posts.filter((p) => {
        if (publishingPostIdsRef.current.has(p.id)) return false;
        if (p.status === 'scheduled' && p.scheduledFor) {
          const targetMs = new Date(p.scheduledFor).getTime();
          return !Number.isNaN(targetMs) && targetMs <= nowMs;
        }
        if (p.status === 'publishing' && p.updatedAt) {
          const updatedMs = new Date(p.updatedAt).getTime();
          return !Number.isNaN(updatedMs) && nowMs - updatedMs >= STALE_CLIENT_RECOVERY_MS;
        }
        return false;
      });

      if (dueOrStalePosts.length === 0) return;

      isExecuting = true;
      try {
        await Promise.allSettled(
          dueOrStalePosts.map(async (targetPost) => {
            if (!publishingPostIdsRef.current.has(targetPost.id)) {
              await handlePublishNowRef.current?.(targetPost, { isAutoSchedule: true });
            }
          })
        );
      } finally {
        isExecuting = false;
      }
    };

    const schedulerTimer = setInterval(checkAndDispatchPosts, 5000);
    // Run an immediate check as soon as posts/accounts finish loading so overdue posts fire right away
    checkAndDispatchPosts();

    return () => clearInterval(schedulerTimer);
  }, [isLoaded, posts, accounts]);

  // Counts
  const scheduledCount = posts.filter((p) => p.status === 'scheduled').length;
  const draftCount = posts.filter((p) => p.status === 'draft').length;
  const failedCount = posts.filter((p) => p.status === 'failed').length;

  // Real-time Document Title & Browser Address Bar Synchronization
  useEffect(() => {
    if (typeof document !== 'undefined') {
      const pageTitle = tabToTitleMap[activeTab] || 'Plan Poster - Social Media Management & Intelligence';
      document.title = pageTitle;
    }
    if (typeof window !== 'undefined') {
      const targetPath = tabToPathMap[activeTab] || '/dashboard';
      if (window.location.pathname !== targetPath) {
        syncBrowserUrl(targetPath, true);
      }
    }
  }, [activeTab]);

  // Centralized tab changer: Synchronizes clean Buffer-style URL and localStorage across refresh
  const handleTabChange = useCallback((tab: ActiveTab) => {
    setActiveTab((prev) => {
      if (prev !== tab) {
        setPreviousTab(prev);
      }
      return tab;
    });
    markTabVisited(tab);

    if (mainScrollRef.current && mainScrollRef.current.scrollTop > 0) {
      mainScrollRef.current.scrollTop = 0;
    }

    const targetPath = tabToPathMap[tab] || '/dashboard';
    const pageTitle = tabToTitleMap[tab] || 'Plan Poster - Social Media Management & Intelligence';

    try {
      localStorage.setItem('postingtube_active_tab', tab);
      sessionStorage.setItem('postingtube_active_tab', tab);
      if (tab !== 'create-composer') {
        localStorage.removeItem('postingtube_composer_type');
        sessionStorage.removeItem('postingtube_composer_type');
      }
    } catch (e) {}

    if (typeof window !== 'undefined') {
      if (window.location.pathname !== targetPath) {
        syncBrowserUrl(targetPath, false);
      }
      document.title = pageTitle;
    }
  }, []);

  // Plan Poster Logo Click Navigation: Always routes directly to main dashboard / Create Post launchpad
  const handleLogoClick = useCallback(() => {
    setEditingPost(null);
    setPreviousTab('new-post');
    markTabVisited('new-post');
    setActiveTab('new-post');
    setIsMobileMenuOpen(false);
    if (mainScrollRef.current && mainScrollRef.current.scrollTop > 0) {
      mainScrollRef.current.scrollTop = 0;
    }

    try {
      localStorage.setItem('postingtube_active_tab', 'new-post');
      sessionStorage.setItem('postingtube_active_tab', 'new-post');
      localStorage.removeItem('postingtube_composer_type');
      sessionStorage.removeItem('postingtube_composer_type');
    } catch (e) {}

    if (typeof window !== 'undefined') {
      if (window.location.pathname !== '/dashboard') {
        syncBrowserUrl('/dashboard', false);
      }
      document.title = tabToTitleMap['new-post'];
    }
  }, []);

  const handleCreateTypeSelected = (type: 'text' | 'image' | 'video') => {
    setPreviousTab('new-post');
    setCreateDashboardType(type);
    let pType: PostType = 'post';
    if (type === 'video') pType = 'reel';
    setEditingPost({
      postType: pType,
      targetAccountIds: accounts.slice(0, 4).map((a) => a.id),
      media: [],
      content: '',
      platformOverrides: {},
      tags: [],
    });
    setActiveTab('create-composer');

    try {
      localStorage.setItem('postingtube_active_tab', 'create-composer');
      sessionStorage.setItem('postingtube_active_tab', 'create-composer');
      localStorage.setItem('postingtube_composer_type', type);
      sessionStorage.setItem('postingtube_composer_type', type);
    } catch (e) {}

    if (typeof window !== 'undefined') {
      syncBrowserUrl('/dashboard', false);
    }
  };

  const handleOpenCreateModal = useCallback((type: 'text' | 'image' | 'video' = 'image') => {
    setActiveTab((prev) => {
      setPreviousTab(prev);
      return 'create-composer';
    });
    setEditingPost(null);
    setCreateDashboardType(type);

    try {
      localStorage.setItem('postingtube_active_tab', 'create-composer');
      sessionStorage.setItem('postingtube_active_tab', 'create-composer');
      localStorage.setItem('postingtube_composer_type', type);
      sessionStorage.setItem('postingtube_composer_type', type);
    } catch (e) {}

    if (typeof window !== 'undefined') {
      syncBrowserUrl('/dashboard', false);
    }
  }, []);

  const handleOpenDefaultCreateModal = useCallback(() => {
    handleOpenCreateModal('image');
  }, [handleOpenCreateModal]);

  const handleCloseMobileMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  const handleSelectInsightsAccount = useCallback((accId: string) => {
    setSelectedInsightsAccountId(accId);
    try {
      sessionStorage.setItem('postingtube_insights_account', accId);
    } catch {}
    if (typeof window !== 'undefined' && window.location.pathname !== '/analytics') {
      syncBrowserUrl('/analytics', true);
    }
  }, []);

  const handleBackFromComposer = () => {
    setEditingPost(null);
    const target = previousTab && previousTab !== 'create-composer' ? previousTab : 'new-post';
    handleTabChange(target);
  };

  const handleSavePost = async (
    postData: Partial<Post>,
    action: 'schedule' | 'publish-now' | 'draft',
    onProgress?: PublishProgressCallback
  ) => {
    // 1. Monthly limit enforcement for Free plan (10 shared successful/scheduled posts per month; failed posts excluded)
    // Applies to both immediate publishing and scheduling. Drafts are exempt.
    if (action === 'schedule' || action === 'publish-now') {
      const { SubscriptionService } = await import('@/lib/subscription');
      const targetDate = action === 'schedule' && postData.scheduledFor ? new Date(postData.scheduledFor) : new Date();
      const { monthKey } = SubscriptionService.getMonthWindow(
        isNaN(targetDate.getTime()) ? new Date() : targetDate
      );
      const ledgerPostIds = authUser?.id
        ? await DatabaseService.getLedgerPostIds(monthKey, authUser.id, currentWorkspaceId)
        : new Set<string>();
      const check = await SubscriptionService.checkCanPublishOrSchedulePosts({
        userId: authUser?.id,
        email: authUser?.email,
        targetAccountIds: postData.targetAccountIds || [],
        existingPosts: posts,
        accounts,
        excludePostId: editingPost?.id,
        scheduledFor: action === 'schedule' ? postData.scheduledFor : undefined,
        ledgerPostIds,
      });

      if (!check.allowed) {
        alert(
          check.reason ||
            'Monthly post limit reached (10 successful or scheduled posts per calendar month on Free plan; failed posts are excluded). Upgrade to a paid plan for unlimited posting.'
        );
        return;
      }
    }

    if (action === 'publish-now') {
      const tempPost: Post = {
        id: editingPost?.id || `post_${Date.now()}`,
        userId: authUser?.id,
        workspaceId: currentWorkspaceId,
        content: postData.content || '',
        media: postData.media || [],
        targetAccountIds: postData.targetAccountIds || [],
        postType: postData.postType || 'post',
        platformOverrides: postData.platformOverrides || {},
        accountOverrides: postData.accountOverrides || {},
        tags: postData.tags || [],
        collaborators: postData.collaborators,
        isAiGenerated: postData.isAiGenerated,
        musicTitle: postData.musicTitle,
        productTags: postData.productTags,
        stickers: postData.stickers,
        publishMode: postData.publishMode,
        status: 'publishing',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        author: {
          id: 'usr_admin',
          name: 'Plan Poster Admin',
          avatar: '',
        },
      };

      const { executePostPublish } = await import('@/lib/publisher');
      const summary = await executePostPublish(tempPost, accounts, onProgress);
      const finalPost: Post = {
        ...tempPost,
        status: summary.overallStatus,
        publishedAt: summary.overallStatus === 'published' ? new Date().toISOString() : undefined,
        results: summary.results,
      };

      if (editingPost?.id) {
        setPosts((prev) => prev.map((p) => (p.id === editingPost.id ? finalPost : p)));
      } else {
        setPosts((prev) => [finalPost, ...prev]);
      }
      try {
        await DatabaseService.savePost(finalPost, authUser?.id, currentWorkspaceId);
      } catch (saveErr: unknown) {
        if (saveErr instanceof Error && saveErr.message?.includes('MONTHLY_POST_LIMIT_REACHED')) {
          alert('Monthly post limit reached (10 posts/month on Free plan). Please upgrade for unlimited posts.');
        }
      }
      if (authUser?.id) {
        const refreshed = await DatabaseService.getPosts(authUser.id, currentWorkspaceId);
        setPosts(refreshed);
      }
      return summary;
    } else {
      const newPost: Post = {
        id: editingPost?.id || `post_${Date.now()}`,
        userId: authUser?.id,
        workspaceId: currentWorkspaceId,
        content: postData.content || '',
        media: postData.media || [],
        targetAccountIds: postData.targetAccountIds || [],
        postType: postData.postType || 'post',
        platformOverrides: postData.platformOverrides || {},
        accountOverrides: postData.accountOverrides || {},
        tags: postData.tags || [],
        collaborators: postData.collaborators,
        isAiGenerated: postData.isAiGenerated,
        musicTitle: postData.musicTitle,
        productTags: postData.productTags,
        stickers: postData.stickers,
        publishMode: postData.publishMode,
        scheduledFor: action === 'schedule' ? postData.scheduledFor : undefined,
        status: action === 'schedule' ? 'scheduled' : 'draft',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        author: {
          id: 'usr_admin',
          name: 'Workspace Admin',
          avatar: '',
        },
      };

      if (editingPost?.id) {
        setPosts((prev) => prev.map((p) => (p.id === editingPost.id ? newPost : p)));
      } else {
        setPosts((prev) => [newPost, ...prev]);
      }
      try {
        await DatabaseService.savePost(newPost, authUser?.id, currentWorkspaceId);
      } catch (saveErr: unknown) {
        if (authUser?.id) {
          const refreshed = await DatabaseService.getPosts(authUser.id, currentWorkspaceId);
          setPosts(refreshed);
        }
        if (saveErr instanceof Error && saveErr.message?.includes('MONTHLY_POST_LIMIT_REACHED')) {
          alert('Monthly post limit reached (10 successful or scheduled posts per month on Free plan). Upgrade to a paid plan for unlimited posting.');
          return;
        }
        throw saveErr;
      }
      if (authUser?.id) {
        const refreshed = await DatabaseService.getPosts(authUser.id, currentWorkspaceId);
        setPosts(refreshed);
      }
    }

    setIsComposerOpen(false);
    setEditingPost(null);
  };

  const handleEditExistingPost = (post: Post) => {
    setPreviousTab(activeTab);
    setEditingPost(post);
    const pType = post.postType === 'reel' ? 'video' : post.media && post.media.length > 0 ? 'image' : 'text';
    setCreateDashboardType(pType);
    setActiveTab('create-composer');

    try {
      localStorage.setItem('postingtube_active_tab', 'create-composer');
      sessionStorage.setItem('postingtube_active_tab', 'create-composer');
      localStorage.setItem('postingtube_composer_type', pType);
      sessionStorage.setItem('postingtube_composer_type', pType);
    } catch (e) {}

    if (typeof window !== 'undefined') {
      syncBrowserUrl('/dashboard', false);
    }
  };

  const handleDeletePost = async (id: string) => {
    // 1. Only retain quota when deleting a committed post (never burn drafts or failed posts)
    const committedStatuses = new Set(['scheduled', 'published', 'partially_published', 'publishing']);
    const postToDelete = posts.find((p) => p.id === id);
    if (postToDelete && authUser?.id && committedStatuses.has(postToDelete.status)) {
      const ts = postToDelete.publishedAt || postToDelete.scheduledFor || postToDelete.createdAt || new Date();
      const { SubscriptionService } = await import('@/lib/subscription');
      const { monthKey } = SubscriptionService.getMonthWindow(new Date(ts));

      // Permanently burn post ID in user-scoped local and memory ledger so quota NEVER decreases
      SubscriptionService.burnPostQuota(id, monthKey, authUser.id);
    }

    // 2. Remove from active UI state
    setPosts((prev) => prev.filter((p) => p.id !== id));

    // 3. Delete from Supabase posts and scheduled_jobs tables (post_usage_ledger is strictly preserved)
    await DatabaseService.deletePost(id, authUser?.id, currentWorkspaceId);
  };

  const handlePublishNow = async (
    post: Post,
    options?: { isAutoSchedule?: boolean; force?: boolean }
  ) => {
    // 1. Idempotency lock: avoid duplicate execution in current browser session
    if (publishingPostIdsRef.current.has(post.id)) {
      console.warn(`[Duplicate Prevention] Post ${post.id} is already publishing. Skipping duplicate call.`);
      return;
    }
    publishingPostIdsRef.current.add(post.id);

    // 2. Show immediate optimistic 'publishing' badge in React state without mutating DB lock ahead of server
    const inProgressPost: Post = {
      ...post,
      status: 'publishing',
      updatedAt: new Date().toISOString(),
    };
    setPosts((prev) => prev.map((p) => (p.id === post.id ? inProgressPost : p)));

    try {
      // 3. Hand execution off to durable server endpoint (keepalive ensures browser reload/close never aborts publish)
      const shouldForce =
        options?.force ?? (!options?.isAutoSchedule && post.status !== 'scheduled');

      const res = await fetch('/api/posts/dispatch', {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        keepalive: true,
        body: JSON.stringify({
          postId: post.id,
          force: shouldForce,
          ignoreScheduleTime: !options?.isAutoSchedule,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.status === 403 && data?.reason === 'monthly_post_limit_reached') {
        alert(data?.error || 'Monthly post limit reached (10 posts/month on Free plan). Upgrade to a paid plan for unlimited posting.');
      }
      if (data?.mappedPost) {
        const updated = data.mappedPost as Post;
        setPosts((prev) => {
          const next = prev.map((p) => (p.id === post.id ? updated : p));
          if (authUser?.id) {
            StorageService.savePosts(next, authUser.id);
          }
          return next;
        });
        return;
      }

      // Sync from database if server deferred to an already-active worker or skipped
      if (authUser?.id) {
        const refreshed = await DatabaseService.getPosts(authUser.id, currentWorkspaceId);
        setPosts(refreshed);
      }
    } catch (err) {
      console.error('[Server Dispatch Error]', err);
      // Do not falsely mark 'failed' if server took over; refresh authoritative state from Supabase
      if (authUser?.id) {
        try {
          const refreshed = await DatabaseService.getPosts(authUser.id, currentWorkspaceId);
          setPosts(refreshed);
        } catch {}
      }
    } finally {
      publishingPostIdsRef.current.delete(post.id);
    }
  };

  const handleReschedulePost = async (postId: string, newScheduledFor: string): Promise<boolean> => {
    try {
      const target = posts.find((p) => p.id === postId);
      if (!target) return false;
      // Do not allow published posts to be moved as if scheduled
      if (target.status === 'published') return false;

      // Enforce Free plan 10-post quota before activating or rescheduling across months
      const { SubscriptionService } = await import('@/lib/subscription');
      const parsedDate = new Date(newScheduledFor);
      const { monthKey } = SubscriptionService.getMonthWindow(
        isNaN(parsedDate.getTime()) ? new Date() : parsedDate
      );
      const ledgerPostIds = authUser?.id
        ? await DatabaseService.getLedgerPostIds(monthKey, authUser.id, currentWorkspaceId)
        : new Set<string>();
      const check = await SubscriptionService.checkCanPublishOrSchedulePosts({
        userId: authUser?.id,
        email: authUser?.email,
        targetAccountIds: target.targetAccountIds || [],
        existingPosts: posts,
        accounts,
        excludePostId: postId,
        scheduledFor: newScheduledFor,
        ledgerPostIds,
      });

      if (!check.allowed) {
        alert(
          check.reason ||
            'Monthly post limit reached (10 successful or scheduled posts per month on Free plan). Upgrade to a paid plan for unlimited scheduling.'
        );
        return false;
      }

      const updated: Post = {
        ...target,
        scheduledFor: newScheduledFor,
        status: 'scheduled',
        updatedAt: new Date().toISOString(),
      };

      setPosts((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      await DatabaseService.savePost(updated, authUser?.id, currentWorkspaceId);
      setSuccessToast(`Post successfully rescheduled to ${new Date(newScheduledFor).toLocaleDateString()}`);
      return true;
    } catch (err) {
      console.error('Failed to reschedule post:', err);
      return false;
    }
  };

  const handleRetryPost = async (post: Post) => {
    await handlePublishNow(post, { force: true });
  };

  const handleAddAccount = async (
    account: SocialAccount
  ): Promise<{
    success: boolean;
    isDuplicate?: boolean;
    limitReached?: boolean;
    limit?: number;
    current?: number;
    planId?: string;
    message?: string;
  }> => {
    const userId = authUser?.id;
    account.userId = userId;

    // 1. Enforce backend / database duplicate and channel quota protection scoped to this user
    const result = await DatabaseService.saveAccount(account, userId, currentWorkspaceId);

    if (!result.success) {
      if (result.isDuplicate) {
        setSuccessToast(result.message || 'This account is already connected.');
      }
      return result;
    }

    if (result.isDuplicate) {
      setSuccessToast(result.message || 'This account is already connected.');
      return result;
    }

    // 2. Immediately refresh Connected Accounts list from database for this user
    const refreshed = await DatabaseService.getAccounts(userId, currentWorkspaceId);
    setAccounts(refreshed);

    // 3. Keep user on Connections page & display clear success message
    handleTabChange('connections');
    setSuccessToast('Account connected successfully!');
    return result;
  };

  const handleRemoveAccount = async (id: string) => {
    setAccounts((prev) => prev.filter((a) => a.id !== id));
    await DatabaseService.deleteAccount(id, authUser?.id, currentWorkspaceId);
  };

  const handleRefreshUserData = async (options?: { skipAvatarSync?: boolean }) => {
    const activeUserId = currentUserIdRef.current || authUser?.id;
    if (!activeUserId) return;
    if (initializingUserIdRef.current === activeUserId) {
      // Initial Supabase hydration is already in-flight; avoid bumping version and dropping its fresh accounts result
      return;
    }

    const requestVersion = ++postsRequestVersionRef.current;

    try {
      const userWs = await getUserWorkspaceId(activeUserId);
      if (requestVersion !== postsRequestVersionRef.current) return;
      setCurrentWorkspaceId(userWs);

      const { SubscriptionService } = await import('@/lib/subscription');
      const { monthKey } = SubscriptionService.getMonthWindow(new Date());

      const [dbAccounts, dbPosts] = await Promise.all([
        DatabaseService.getAccounts(activeUserId, userWs),
        DatabaseService.getPosts(activeUserId, userWs),
        DatabaseService.getLedgerPostIds(monthKey, activeUserId, userWs),
      ]);

      // Ignore stale responses if a newer fetch has started
      if (requestVersion !== postsRequestVersionRef.current) return;

      setAccounts(dbAccounts);
      setPosts(dbPosts);

      if (!options?.skipAvatarSync) {
        // Trigger official avatar sync in the background without blocking the UI
        getAuthHeaders({ 'Content-Type': 'application/json' })
          .then((headers) =>
            fetch('/api/accounts/sync-avatars', {
              method: 'POST',
              headers,
              body: JSON.stringify({ workspaceId: userWs, userId: activeUserId }),
            })
          )
          .then((res) => res.json())
          .then((syncData) => {
            if (syncData?.success && Array.isArray(syncData.accounts)) {
              mergeSyncedAvatars(syncData.accounts);
            }
          })
          .catch((e) => console.warn('Avatar sync background notice:', e));
      }
    } catch (err) {
      console.warn('Failed to refresh user data:', err);
    }
  };

  useEffect(() => {
    handleRefreshUserDataRef.current = handleRefreshUserData;
    handlePublishNowRef.current = handlePublishNow;
  });

  const handleRefreshAccount = async (id: string) => {
    if (id === 'all') {
      await handleRefreshUserData();
      return;
    }
    const updatedAccounts = accounts.map((a) =>
      a.id === id ? { ...a, tokenExpiresAt: new Date(Date.now() + 60 * 86400 * 1000).toISOString() } : a
    );
    setAccounts(updatedAccounts);
    const updatedAcc = updatedAccounts.find((a) => a.id === id);
    if (updatedAcc) {
      await DatabaseService.saveAccount(updatedAcc, authUser?.id);
    }
  };

  // Modern SaaS Skeleton loading screen (on page refresh / initial load / OAuth return)
  if (authChecking || !isLoaded) {
    return <DashboardSkeletonLoader message="Loading your Plan Poster session..." />;
  }

  return (
    <div className="flex h-screen bg-[#F9FAFB] overflow-hidden font-sans text-gray-900">
      <TelemetryTracker userId={authUser?.id} activeTab={activeTab} />
      {/* Plan Poster Sidebar (Responsive Drawer on Mobile, Fixed on Desktop) */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        openCreateModal={handleOpenDefaultCreateModal}
        scheduledCount={scheduledCount}
        draftCount={draftCount}
        failedCount={failedCount}
        totalPostsCount={posts.length}
        authUser={authUser}
        accounts={accounts}
        workspaceId={currentWorkspaceId}
        selectedInsightsAccountId={selectedInsightsAccountId}
        onSelectInsightsAccount={handleSelectInsightsAccount}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={handleCloseMobileMenu}
        onLogoClick={handleLogoClick}
      />

      {/* Main View Area */}
      <main ref={mainScrollRef} className="flex-1 overflow-y-auto flex flex-col relative pb-20 lg:pb-0 min-w-0">
        {/* Dynamic Success Toast Popup */}
        {successToast && (
          <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 flex items-center space-x-3 px-4 sm:px-5 py-3 rounded-2xl bg-white text-gray-900 border border-gray-200 shadow-[0_16px_40px_rgba(0,0,0,0.12)] max-w-[92vw] sm:max-w-md animate-in fade-in slide-in-from-top-4 duration-300">
            <div className="w-7 h-7 rounded-full bg-[#CAE6D1] text-[#182B1E] flex items-center justify-center shrink-0 shadow-sm">
              <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
            </div>
            <span className="text-xs font-bold text-gray-900 truncate">{successToast}</span>
            <button
              onClick={() => setSuccessToast(null)}
              className="text-gray-400 hover:text-black p-1 transition-colors ml-2 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Top Mobile Header Bar (Only visible on mobile screens for navigation) */}
        <div className="bg-white border-b border-gray-200/80 px-3 sm:px-6 py-2.5 flex items-center justify-between shrink-0 font-sans gap-2 lg:hidden">
          <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
            {/* Hamburger Button on Mobile */}
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 rounded-xl text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Mobile Brand */}
            <div className="shrink-0">
              <PlanPosterLogo
                size="sm"
                href="/dashboard"
                onClick={(e) => {
                  e.preventDefault();
                  handleLogoClick();
                }}
                className="cursor-pointer"
              />
            </div>
          </div>

          {activeTab !== 'settings' && activeTab !== 'new-post' && (
            <button
              type="button"
              onClick={() => setIsFeedbackOpen(true)}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-white hover:bg-gray-50 text-gray-700 hover:text-[#23402C] border border-gray-200 shadow-2xs active:bg-gray-100 transition-colors cursor-pointer"
              title="Share feedback or report an issue"
              aria-label="Share Feedback"
            >
              <MessageSquareHeart className="w-4 h-4 text-[#386646]" />
            </button>
          )}
        </div>

        {/* Top Desktop Floating Action Bar for Feedback (All views except Settings & New Post Launchpad) */}
        {activeTab !== 'settings' && activeTab !== 'new-post' && (
          <div className="hidden lg:flex absolute top-4 right-6 sm:right-8 z-30 items-center">
            <button
              type="button"
              onClick={() => setIsFeedbackOpen(true)}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-white/95 hover:bg-white text-gray-600 hover:text-[#23402C] hover:scale-105 active:scale-95 backdrop-blur-xs border border-gray-200/90 hover:border-gray-300 shadow-2xs hover:shadow-xs transition-all cursor-pointer select-none group"
              title="Share feedback or report an issue"
              aria-label="Share Feedback"
            >
              <MessageSquareHeart className="w-4 h-4 text-[#386646] group-hover:scale-110 transition-transform" />
            </button>
          </div>
        )}

        <div className="flex-1">
          {(activeTab === 'new-post' || visitedViewGroups.has('new-post')) && (
            <KeepAliveSlot isActive={activeTab === 'new-post'}>
              <NewPostLaunchpad
                onSelectType={handleCreateTypeSelected}
                onGoToConnections={() => handleTabChange('connections')}
                connectedCount={accounts.length}
              />
            </KeepAliveSlot>
          )}

          {activeTab === 'create-composer' && (
            <CreatePostDashboard
              postType={createDashboardType}
              accounts={accounts}
              allPosts={posts}
              workspaceId={currentWorkspaceId}
              initialPost={editingPost || undefined}
              authUser={authUser}
              onSave={async (postData, action, onProgress) => {
                const res = await handleSavePost(postData, action, onProgress);
                if (action !== 'publish-now') {
                  handleTabChange('posts-all');
                }
                return res;
              }}
              onBack={handleBackFromComposer}
              onGoToConnections={() => handleTabChange('connections')}
            />
          )}

          {(activeTab === 'connections' || visitedViewGroups.has('connections')) && (
            <KeepAliveSlot isActive={activeTab === 'connections'}>
              <ConnectedAccounts
                accounts={accounts}
                posts={posts}
                currentWorkspaceId={currentWorkspaceId}
                onAddAccount={handleAddAccount}
                onRemoveAccount={handleRemoveAccount}
                onRefreshAccount={handleRefreshAccount}
                onNavigateToTab={handleTabChange}
                onShowSuccessToast={(msg) => setSuccessToast(msg)}
                pendingOAuthSearch={pendingOAuthSearch}
                onConsumeOAuthSearch={() => {
                  setPendingOAuthSearch('');
                  try {
                    sessionStorage.removeItem('pb_pending_oauth_return');
                  } catch {}
                }}
                authUser={authUser}
              />
            </KeepAliveSlot>
          )}

          {(activeTab === 'calendar' || visitedViewGroups.has('calendar')) && (
            <KeepAliveSlot isActive={activeTab === 'calendar'}>
              <CalendarView
                posts={posts}
                accounts={accounts}
                workspaceName="Plan Poster"
                onSelectPost={handleEditExistingPost}
                onReschedulePost={handleReschedulePost}
                onPublishNow={(post) => handlePublishNow(post, { force: true })}
                onRetryPost={handleRetryPost}
                onNavigateToTab={(tab) => handleTabChange(tab as ActiveTab)}
                openCreateModal={handleOpenDefaultCreateModal}
                onRefreshData={() => handleRefreshUserData({ skipAvatarSync: true })}
                onCreateAtDate={(d) => {
                  setPreviousTab('calendar');
                  const dayStr = getLocalDateString(d);
                  const targetHour = typeof d.getHours === 'function' ? d.getHours() : 14;
                  const targetMinute = typeof d.getMinutes === 'function' ? d.getMinutes() : 0;
                  const hh = String(targetHour).padStart(2, '0');
                  const mm = String(targetMinute).padStart(2, '0');
                  const utcIso = formatLocalToUtcIso(dayStr, `${hh}:${mm}`);

                  setEditingPost({
                    scheduledFor: utcIso,
                    targetAccountIds: accounts.map((a) => a.id),
                    content: '',
                    media: [],
                    tags: [],
                    postType: 'post',
                    status: 'draft',
                    platformOverrides: {},
                    accountOverrides: {},
                  } as Partial<Post>);
                  setCreateDashboardType('image');
                  setActiveTab('create-composer');
                  try {
                    localStorage.setItem('postingtube_active_tab', 'create-composer');
                    sessionStorage.setItem('postingtube_active_tab', 'create-composer');
                  } catch (e) {}
                  if (typeof window !== 'undefined') {
                    syncBrowserUrl('/dashboard', false);
                  }
                }}
                onDeletePost={handleDeletePost}
              />
            </KeepAliveSlot>
          )}

          {(activeTab.startsWith('posts-') || visitedViewGroups.has('posts')) && (
            <KeepAliveSlot isActive={activeTab.startsWith('posts-')}>
              <PostsManager
                posts={posts}
                accounts={accounts}
                workspaceId={currentWorkspaceId}
                onRefreshData={() => handleRefreshUserData({ skipAvatarSync: true })}
                onPostsUpdated={(updated) => {
                  setTimeout(() => {
                    mergeUpdatedPostsIntoState(updated);
                  }, 0);
                }}
                initialStatusFilter={
                  activeTab === 'posts-scheduled'
                    ? 'scheduled'
                    : activeTab === 'posts-posted'
                    ? 'published'
                    : activeTab === 'posts-drafts'
                    ? 'draft'
                    : activeTab === 'posts-failed'
                    ? 'failed'
                    : 'all'
                }
                onEditPost={handleEditExistingPost}
                onDeletePost={handleDeletePost}
                onPublishNow={handlePublishNow}
                onRetryPost={handleRetryPost}
                openCreateModal={handleOpenDefaultCreateModal}
              />
            </KeepAliveSlot>
          )}

          {(activeTab === 'analytics' || visitedViewGroups.has('analytics')) && (
            <KeepAliveSlot isActive={activeTab === 'analytics'}>
              <AnalyticsView
                accounts={accounts}
                posts={posts}
                workspaceId={currentWorkspaceId}
                onRefreshData={() => handleRefreshUserData({ skipAvatarSync: true })}
                onPostsUpdated={(updated) => {
                  setTimeout(() => {
                    mergeUpdatedPostsIntoState(updated);
                  }, 0);
                }}
              />
            </KeepAliveSlot>
          )}

          {(activeTab === 'insights' || visitedViewGroups.has('insights')) && (
            <KeepAliveSlot isActive={activeTab === 'insights'}>
              <InsightsView
                posts={posts}
                accounts={accounts}
                workspaceId={currentWorkspaceId}
                initialSelectedAccountId={selectedInsightsAccountId}
                onRefreshData={() => handleRefreshUserData({ skipAvatarSync: true })}
                onPostsUpdated={(updated) => {
                  queueMicrotask(() => mergeUpdatedPostsIntoState(updated));
                }}
                onSelectPost={handleEditExistingPost}
              />
            </KeepAliveSlot>
          )}

          {(activeTab === 'plans-billings' || visitedViewGroups.has('plans-billings')) && (
            <KeepAliveSlot isActive={activeTab === 'plans-billings'}>
              <PlansAndBillingsView
                authUser={authUser}
                accounts={accounts}
                workspaceId={currentWorkspaceId}
              />
            </KeepAliveSlot>
          )}

          {(activeTab === 'settings' || visitedViewGroups.has('settings')) && (
            <KeepAliveSlot isActive={activeTab === 'settings'}>
              <SettingsView
                currentWorkspace={{
                  ...INITIAL_WORKSPACES[0],
                  id: currentWorkspaceId,
                }}
                authUser={authUser}
                accounts={accounts}
                onRemoveAccount={handleRemoveAccount}
                onUpdateWorkspace={() => {}}
              />
            </KeepAliveSlot>
          )}
        </div>
        {/* Mobile Native Bottom Navigation Bar */}
        <nav
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-gray-200/90 px-2 py-1 flex items-center justify-around shadow-[0_-4px_16px_rgba(0,0,0,0.06)]"
          aria-label="Mobile Navigation"
        >
          <button
            onClick={() => {
              handleTabChange('new-post');
              setIsMobileMenuOpen(false);
            }}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-semibold transition-colors cursor-pointer ${
                activeTab === 'new-post' || activeTab === 'create-composer'
                ? 'text-[#386646] font-bold'
                : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <div
              className={`p-1 rounded-lg ${
                activeTab === 'new-post' || activeTab === 'create-composer' ? 'bg-[#CAE6D1]/65 text-[#386646]' : ''
              }`}
            >
              <Plus className="w-4 h-4" />
            </div>
            <span className="mt-0.5 leading-none">Create</span>
          </button>

          <button
            onClick={() => {
              handleTabChange('posts-all');
              setIsMobileMenuOpen(false);
            }}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-semibold transition-colors cursor-pointer ${
              activeTab.startsWith('posts-') ? 'text-[#386646] font-bold' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <div className={`p-1 rounded-lg ${activeTab.startsWith('posts-') ? 'bg-[#CAE6D1]/65 text-[#386646]' : ''}`}>
              <Grid className="w-4 h-4" />
            </div>
            <span className="mt-0.5 leading-none">Posts</span>
          </button>

          <button
            onClick={() => {
              handleTabChange('calendar');
              setIsMobileMenuOpen(false);
            }}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'calendar' ? 'text-[#386646] font-bold' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <div className={`p-1 rounded-lg ${activeTab === 'calendar' ? 'bg-[#CAE6D1]/65 text-[#386646]' : ''}`}>
              <Calendar className="w-4 h-4" />
            </div>
            <span className="mt-0.5 leading-none">Calendar</span>
          </button>

          <button
            onClick={() => {
              handleTabChange('insights');
              setIsMobileMenuOpen(false);
            }}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'insights' ? 'text-[#386646] font-bold' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <div className={`p-1 rounded-lg ${activeTab === 'insights' ? 'bg-[#CAE6D1]/65 text-[#386646]' : ''}`}>
              <TrendingUp className="w-4 h-4" />
            </div>
            <span className="mt-0.5 leading-none">Insights</span>
          </button>

          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl text-[10px] font-semibold transition-colors cursor-pointer ${
              isMobileMenuOpen ? 'text-[#386646] font-bold' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <div className={`p-1 rounded-lg ${isMobileMenuOpen ? 'bg-[#CAE6D1]/65 text-[#386646]' : ''}`}>
              <Menu className="w-4 h-4" />
            </div>
            <span className="mt-0.5 leading-none">Menu</span>
          </button>
        </nav>

        {/* Buffer-Style White Feedback Modal */}
        <FeedbackModal
          isOpen={isFeedbackOpen}
          onClose={() => setIsFeedbackOpen(false)}
          authUser={authUser}
          currentPageName={activeTab}
        />
      </main>
    </div>
  );
}
