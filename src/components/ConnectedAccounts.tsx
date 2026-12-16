'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useClickOutside } from '@/hooks/useClickOutside';
import { SocialAccount, SocialPlatform } from '@/types/social';
import { PlatformLogo } from './SocialIcons';
import {
  X,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  ExternalLink,
  Plus,
  Flag,
  ChevronDown,
  ArrowLeft,
  Check,
  AlertCircle,
  HelpCircle,
  Zap,
  Trash2,
  Sparkles,
  Link2,
  Info,
  Calendar,
  Layers,
  ArrowUpRight,
  Radio,
  User,
  Loader2,
} from 'lucide-react';
import { PLATFORM_CONFIGS } from '@/lib/constants';
import { DeleteChannelModal } from './DeleteChannelModal';
import { UpgradePlanModal } from '@/components/UpgradePlanModal';
import { SubscriptionService } from '@/lib/subscription';
import { OFFICIAL_PLANS, FREE_MONTHLY_POST_LIMIT, PlanId } from '@/lib/pricing-config';
import { getAuthHeaders, getGuestUser, supabase } from '@/lib/supabase';
import { getUserWorkspaceId } from '@/lib/dbClient';
import type { ActiveTab } from './Sidebar';

interface ConnectedAccountsProps {
  accounts: SocialAccount[];
  posts?: Array<{ id?: string; status?: string; publishedAt?: string; scheduledFor?: string; createdAt?: string; updatedAt?: string }>;
  currentWorkspaceId?: string;
  onAddAccount: (account: SocialAccount) => Promise<{
    success: boolean;
    isDuplicate?: boolean;
    limitReached?: boolean;
    limit?: number;
    current?: number;
    planId?: string;
    message?: string;
  } | void> | void;
  onRemoveAccount: (id: string) => void;
  onRefreshAccount: (id: string) => void;
  onNavigateToTab?: (tab: ActiveTab) => void;
  onShowSuccessToast?: (message: string) => void;
  pendingOAuthSearch?: string;
  onConsumeOAuthSearch?: () => void;
  authUser?: { id?: string; email?: string; user_metadata?: Record<string, unknown> } | null;
}

interface DetectedPage {
  id: string;
  name: string;
  avatarUrl: string;
  accessToken: string;
  platform?: 'facebook' | 'instagram' | 'youtube' | 'linkedin';
  username?: string;
  refreshToken?: string;
  tokenExpiresAt?: string;
  followersCount?: number;
  accountType?: 'profile' | 'business' | 'page' | 'channel';
  subtitle?: string;
}

export const ConnectedAccounts: React.FC<ConnectedAccountsProps> = ({
  accounts,
  posts = [],
  currentWorkspaceId,
  onAddAccount,
  onRemoveAccount,
  onRefreshAccount,
  onNavigateToTab,
  onShowSuccessToast,
  pendingOAuthSearch,
  onConsumeOAuthSearch,
  authUser,
}) => {
  // Modal state
  const [connectingPlatform, setConnectingPlatform] = useState<SocialPlatform | null>(null);
  const [channelToDelete, setChannelToDelete] = useState<SocialAccount | null>(null);

  // Facebook Connection Flow Steps:
  // 1: 'select_type' (Page vs Group)
  // 2: 'auth' (OAuth or API Token)
  // 3: 'confirm' (Confirm your Account / Pages list)
  const [fbStep, setFbStep] = useState<'select_type' | 'auth' | 'confirm'>('select_type');

  // Instagram Connection Flow Steps (Matching Buffer Screenshots):
  // 1: 'select_type' (Image 1: Professional vs Personal)
  // 2: 'check_account' (Image 2: First, Check Your Instagram Account)
  // 3: 'convert_guide' (Image 3: Change to professional account?)
  // 4: 'confirm' (Confirm your Account / Discovered Instagram Accounts)
  const [igStep, setIgStep] = useState<'select_type' | 'check_account' | 'convert_guide' | 'confirm'>('select_type');
  const [liStep, setLiStep] = useState<'auth' | 'confirm'>('auth');


  // Facebook Token and Form state
  const [fbPageId, setFbPageId] = useState('122149488525072386');
  const [fbAccessToken, setFbAccessToken] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  // Discovered Facebook Pages & Instagram Profiles from Meta
  const [discoveredPages, setDiscoveredPages] = useState<DetectedPage[]>([]);
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>([]);
  const [noInstagramFound, setNoInstagramFound] = useState(false);

  // Instagram custom handle & manual API overrides
  const [customIgHandle, setCustomIgHandle] = useState('');
  const [manualIgToken, setManualIgToken] = useState('');
  const [manualIgId, setManualIgId] = useState('');
  const [showManualIg, setShowManualIg] = useState(false);

  // Other platform states
  const [genericHandle, setGenericHandle] = useState('');
  const [genericToken, setGenericToken] = useState('');
  const [includeLinkedInOrg, setIncludeLinkedInOrg] = useState(false);

  // Fast OAuth Redirect in-flight state that always guarantees user_id + workspace_id before OAuth navigation
  const [redirectingPlatform, setRedirectingPlatform] = useState<string | null>(null);

  const resolveOAuthIdentity = async (): Promise<{ userId: string; workspaceId: string }> => {
    let uid = authUser?.id || '';
    if (!uid && supabase) {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.id) uid = session.user.id;
      } catch {}
    }
    if (!uid) {
      const guest = getGuestUser();
      if (guest?.id) uid = guest.id;
    }

    let wsId = currentWorkspaceId || '';
    if (!wsId && uid) {
      try {
        wsId = await getUserWorkspaceId(uid);
      } catch {}
    }
    return { userId: uid, workspaceId: wsId };
  };

  const handleOAuthRedirect = async (platform: string, rawPathOrUrl: string) => {
    setRedirectingPlatform(platform);
    try {
      const targetUrl = new URL(rawPathOrUrl, window.location.origin);
      const { userId, workspaceId } = await resolveOAuthIdentity();
      if (!targetUrl.searchParams.get('workspace_id') && workspaceId) {
        targetUrl.searchParams.set('workspace_id', workspaceId);
      }
      if (!targetUrl.searchParams.get('user_id') && userId) {
        targetUrl.searchParams.set('user_id', userId);
      }
      window.location.assign(targetUrl.pathname + targetUrl.search);
    } catch {
      window.location.assign(rawPathOrUrl);
    }
  };

  // Subscription and Limit Enforcement State (strictly keyed to current user + workspace)
  const currentOwnerKey = `${authUser?.id || ''}:${authUser?.email || ''}:${currentWorkspaceId || ''}`;
  const [subState, setSubState] = useState<{
    ownerKey: string;
    subscription: { planId: string; channelsCount: number; channelsLimit?: number } | null;
    ledgerPostIds: string[];
  }>({ ownerKey: '', subscription: null, ledgerPostIds: [] });
  const [subRefreshNonce, setSubRefreshNonce] = useState(0);
  const subscriptionData = subState.ownerKey === currentOwnerKey ? subState.subscription : null;
  const ledgerPostIds = subState.ownerKey === currentOwnerKey ? subState.ledgerPostIds : [];
  const fetchSubscription = () => setSubRefreshNonce((n) => n + 1);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [channelLimitModal, setChannelLimitModal] = useState<{
    isOpen: boolean;
    limit: number;
    current: number;
    planId: string;
  } | null>(null);

  const [, setUsageTick] = useState(0);

  const validConnectedAccounts = accounts.filter(
    (a) => a.id !== 'li_org_planposter' && a.pageId !== 'urn:li:organization:planposter' && a.platform !== 'pinterest'
  );

  const resolveChannelLimit = (): { planId: PlanId; limit: number } => {
    const normalizedPlan = SubscriptionService.normalizePlanId(subscriptionData?.planId);
    const planConfig = OFFICIAL_PLANS[normalizedPlan] || OFFICIAL_PLANS.free;
    const limit =
      normalizedPlan === 'free'
        ? OFFICIAL_PLANS.free.channelsLimit
        : subscriptionData?.channelsLimit || subscriptionData?.channelsCount || planConfig.channelsLimit;
    return { planId: normalizedPlan, limit };
  };

  useEffect(() => {
    const uId = authUser?.id || '';
    const uEmail = authUser?.email || '';
    const ownerKey = `${uId}:${uEmail}:${currentWorkspaceId || ''}`;
    if (!uId && !uEmail) return;

    const controller = new AbortController();
    getAuthHeaders()
      .then((headers) =>
        fetch(
          `/api/billing/subscription?userId=${encodeURIComponent(uId)}&email=${encodeURIComponent(uEmail)}&workspaceId=${encodeURIComponent(currentWorkspaceId || '')}`,
          { headers, signal: controller.signal }
        )
      )
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.subscription) {
          const ids = Array.isArray(d.usage?.monthlyPosts?.burnedPostIds)
            ? d.usage.monthlyPosts.burnedPostIds.filter(
                (pid: unknown): pid is string => typeof pid === 'string' && Boolean(pid)
              )
            : [];
          if (uId && ids.length > 0) {
            const { monthKey } = SubscriptionService.getMonthWindow(new Date());
            for (const pid of ids) {
              SubscriptionService.burnPostQuota(pid, monthKey, uId);
            }
          }
          setSubState({
            ownerKey,
            subscription: {
              ...d.subscription,
              channelsLimit: d.usage?.channels?.limit || d.planConfig?.channelsLimit || d.subscription.channelsLimit,
            },
            ledgerPostIds: ids,
          });
          setUsageTick((t) => t + 1);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          // Non-fatal background usage refresh failure
        }
      });

    return () => controller.abort();
  }, [authUser?.id, authUser?.email, currentWorkspaceId, subRefreshNonce]);

  useEffect(() => {
    const handleUsageUpdated = () => {
      setUsageTick((t) => t + 1);
    };
    window.addEventListener('pb_usage_updated', handleUsageUpdated);
    window.addEventListener('storage', handleUsageUpdated);
    return () => {
      window.removeEventListener('pb_usage_updated', handleUsageUpdated);
      window.removeEventListener('storage', handleUsageUpdated);
    };
  }, []);

  // UI Feedback
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [failedAvatarUrls, setFailedAvatarUrls] = useState<Record<string, boolean>>({});

  const markAvatarFailed = (url?: string) => {
    if (!url) return;
    setFailedAvatarUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  // Social Account Connection Result Modal State
  const [resultModal, setResultModal] = useState<{
    isOpen: boolean;
    status: 'success' | 'already_connected' | 'error';
    platform: SocialPlatform;
    accountName?: string;
    accountUsername?: string;
    avatarUrl?: string;
    errorMessage?: string;
  } | null>(null);

  const resultModalRef = useRef<HTMLDivElement>(null);
  const connectModalRef = useRef<HTMLDivElement>(null);

  // Close result modal on outside click or Escape key
  useClickOutside(resultModalRef, () => setResultModal(null), {
    enabled: !!(resultModal && resultModal.isOpen),
  });

  // Close connecting platform modal on outside click or Escape key
  useClickOutside(connectModalRef, () => setConnectingPlatform(null), {
    enabled: !!connectingPlatform,
  });

  const renderPlatformCornerBadge = (platform: SocialPlatform) => {
    if (platform === 'youtube') {
      return (
        <div className="w-6 h-6 rounded-full bg-red-600 flex items-center justify-center shadow-md border-2 border-white">
          <PlatformLogo platform="youtube" className="w-3.5 h-3.5 text-white" />
        </div>
      );
    }
    if (platform === 'instagram') {
      return (
        <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center shadow-md border-2 border-white">
          <PlatformLogo platform="instagram" className="w-3.5 h-3.5 text-white" />
        </div>
      );
    }
    if (platform === 'facebook') {
      return (
        <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center shadow-md border-2 border-white">
          <PlatformLogo platform="facebook" className="w-3.5 h-3.5 text-white" />
        </div>
      );
    }
    if (platform === 'linkedin') {
      return (
        <div className="w-6 h-6 rounded-full bg-[#0A66C2] flex items-center justify-center shadow-md border-2 border-white">
          <PlatformLogo platform="linkedin" className="w-3.5 h-3.5 text-white" />
        </div>
      );
    }
    return (
      <div className="w-6 h-6 rounded-full bg-black flex items-center justify-center shadow-md border-2 border-white">
        <PlatformLogo platform={platform} className="w-3.5 h-3.5 text-white" />
      </div>
    );
  };

  const platforms: SocialPlatform[] = [
    'facebook',
    'instagram',
    'linkedin',
    'threads',
  ];

  // Clean up any legacy synthetic, invalid, or deprecated accounts
  useEffect(() => {
    const invalidAccounts = accounts.filter(
      (a) => a.id === 'li_org_planposter' || a.pageId === 'urn:li:organization:planposter' || a.platform === 'pinterest'
    );
    if (invalidAccounts.length > 0) {
      invalidAccounts.forEach((inv) => {
        onRemoveAccount(inv.id);
      });
    }
  }, [accounts, onRemoveAccount]);

  const lastProcessedOAuthRef = useRef<string | null>(null);

  // Load saved environment Facebook config once on mount
  useEffect(() => {
    getAuthHeaders()
      .then((headers) => fetch('/api/facebook/saved-config', { headers }))
      .then((res) => res.json())
      .then((data) => {
        if (data.envPageId && !fbPageId) {
          setFbPageId(data.envPageId);
        }
      })
      .catch(() => {});
  }, []);

  // Process OAuth redirect feedback (including preserved search params when Dashboard cleans the URL before mount)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const getStoredPendingSearch = (): string => {
      try {
        return sessionStorage.getItem('pb_pending_oauth_return') || '';
      } catch {
        return '';
      }
    };

    const rawSearch = window.location.search || pendingOAuthSearch || getStoredPendingSearch();
    if (!rawSearch) return;
    if (lastProcessedOAuthRef.current === rawSearch) return;

    const safeDecode = (val: string | null): string => {
      if (!val) return '';
      try {
        return decodeURIComponent(val.replace(/\+/g, ' '));
      } catch {
        return val;
      }
    };

    const urlParams = new URLSearchParams(rawSearch);
    const isFbSuccess = urlParams.get('fb_connect_success') === 'true';
    const isIgSuccess = urlParams.get('ig_connect_success') === 'true';
    const isLiSuccess = urlParams.get('li_connect_success') === 'true';
    const isThSuccess = urlParams.get('th_connect_success') === 'true';
    const isYtSuccess = urlParams.get('youtube_connect_success') === 'true';
    const isLiSelect = urlParams.get('li_select_accounts') === 'true';
    const isAlreadyConnected = urlParams.get('already_connected') === 'true';
    const isLimitReached = urlParams.get('limit_reached') === 'true';
    const limitParam = parseInt(urlParams.get('limit') || '', 10);
    const currentParam = parseInt(urlParams.get('current') || '', 10);
    const planIdParam = urlParams.get('plan_id') || '';
    const rawConnectedName = safeDecode(urlParams.get('connected_account_name'));
    const rawConnectedAvatar = safeDecode(urlParams.get('connected_account_avatar'));
    const noIgFound = urlParams.get('no_instagram_found') === 'true';
    const discoveredJson = urlParams.get('discovered_pages');
    const returningPlatform =
      (urlParams.get('platform') as SocialPlatform) ||
      (isIgSuccess || noIgFound
        ? 'instagram'
        : isThSuccess
        ? 'threads'
        : isYtSuccess
        ? 'youtube'
        : isLiSuccess || isAlreadyConnected || isLiSelect
        ? 'linkedin'
        : 'facebook');
    const authError = urlParams.get('error');
    const authNotice = urlParams.get('notice');

    const hasRecognizedFeedback = Boolean(
      isFbSuccess ||
        isIgSuccess ||
        isLiSuccess ||
        isThSuccess ||
        isYtSuccess ||
        isLiSelect ||
        isAlreadyConnected ||
        isLimitReached ||
        noIgFound ||
        authError ||
        authNotice
    );
    if (!hasRecognizedFeedback) return;

    lastProcessedOAuthRef.current = rawSearch;

    const matchedAccount =
      accounts.find(
        (a) =>
          a.platform === returningPlatform &&
          rawConnectedName &&
          a.displayName?.toLowerCase() === rawConnectedName.toLowerCase()
      ) || accounts.find((a) => a.platform === returningPlatform);

    const platformFallbackName =
      returningPlatform === 'facebook'
        ? 'Facebook Page'
        : returningPlatform === 'instagram'
        ? 'Instagram Account'
        : returningPlatform === 'threads'
        ? 'Threads Profile'
        : returningPlatform === 'youtube'
        ? 'YouTube Channel'
        : 'LinkedIn Account';

    const connectedName = rawConnectedName || matchedAccount?.displayName || platformFallbackName;
    const connectedAvatar = rawConnectedAvatar || matchedAccount?.avatarUrl || '';

    const applyOAuthFeedback = () => {
      if (isLimitReached) {
        const { planId: fallbackPlan, limit: fallbackLimit } = resolveChannelLimit();
        setChannelLimitModal({
          isOpen: true,
          limit: Number.isFinite(limitParam) && limitParam > 0 ? limitParam : fallbackLimit,
          current: Number.isFinite(currentParam) && currentParam >= 0 ? currentParam : validConnectedAccounts.length,
          planId: planIdParam || fallbackPlan,
        });
        setConnectingPlatform(null);
      } else if (isLiSelect && discoveredJson) {
        try {
          const parsed = JSON.parse(discoveredJson);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setDiscoveredPages(parsed);
            setSelectedPageIds([]);
            setLiStep('confirm');
            setConnectingPlatform('linkedin');
            if (!matchedAccount && onRefreshAccount) onRefreshAccount('all');
          }
        } catch {}
      } else if (isAlreadyConnected) {
        setResultModal({
          isOpen: true,
          status: 'already_connected',
          platform: returningPlatform,
          accountName: connectedName,
          accountUsername: matchedAccount?.username,
          avatarUrl: connectedAvatar,
        });
        setConnectingPlatform(null);
        if (!matchedAccount && onRefreshAccount) {
          onRefreshAccount('all');
        }
      } else if (isLiSuccess || isFbSuccess || isIgSuccess || isThSuccess || isYtSuccess) {
        setResultModal({
          isOpen: true,
          status: 'success',
          platform: returningPlatform,
          accountName: connectedName,
          accountUsername: matchedAccount?.username,
          avatarUrl: connectedAvatar,
        });
        setConnectingPlatform(null);
        fetchSubscription();
        if (!matchedAccount && onRefreshAccount) {
          onRefreshAccount('all');
        }
      } else if (authError) {
        const decodedError = safeDecode(authError);
        setVerifyError(decodedError);
        setResultModal({
          isOpen: true,
          status: 'error',
          platform: returningPlatform,
          errorMessage: decodedError,
        });
        setConnectingPlatform(null);
      } else if (authNotice) {
        const decodedNotice = safeDecode(authNotice);
        setToastMessage(decodedNotice);
        setTimeout(() => setToastMessage(null), 4500);
      } else if (noIgFound) {
        setResultModal({
          isOpen: true,
          status: 'error',
          platform: 'instagram',
          errorMessage:
            'No Instagram Business or Creator account found linked to your Facebook account. Please ensure your Instagram is converted to a Professional account and linked to a Facebook Page, then try connecting again.',
        });
        setConnectingPlatform(null);
        setDiscoveredPages([]);
      }

      onConsumeOAuthSearch?.();
    };

    try {
      sessionStorage.removeItem('pb_pending_oauth_return');
    } catch {}

    if (window.location.search) {
      try {
        window.history.replaceState({}, '', '/connections');
      } catch {}
    }

    queueMicrotask(applyOAuthFeedback);
  }, [pendingOAuthSearch]);

  // Reset any redirecting states on page back/forward navigation
  useEffect(() => {
    const handleReset = () => {
      setRedirectingPlatform(null);
    };
    window.addEventListener('pageshow', handleReset);
    window.addEventListener('focus', handleReset);
    return () => {
      window.removeEventListener('pageshow', handleReset);
      window.removeEventListener('focus', handleReset);
    };
  }, []);

  // Duplicate Account Guard (enforced on UI before sending)
  const isAccountDuplicate = (accountToCheck: SocialAccount): boolean => {
    return accounts.some((a) => {
      if (a.platform !== accountToCheck.platform) return false;
      const sameId = a.id === accountToCheck.id;
      const samePageId = Boolean(a.pageId && accountToCheck.pageId && a.pageId === accountToCheck.pageId);
      const sameUsername = Boolean(
        a.username &&
        accountToCheck.username &&
        a.username.trim().toLowerCase() === accountToCheck.username.trim().toLowerCase()
      );
      return sameId || samePageId || sameUsername;
    });
  };

  const handleStartConnect = async (platform: SocialPlatform) => {
    // Strictly enforce total connected channel limit across ALL platforms (Facebook, Instagram, LinkedIn, Threads)
    let { planId, limit } = resolveChannelLimit();
    if (!subscriptionData && authUser?.id) {
      try {
        const headers = await getAuthHeaders();
        const subRes = await fetch(
          `/api/billing/subscription?userId=${encodeURIComponent(authUser.id)}&email=${encodeURIComponent(authUser.email || '')}&workspaceId=${encodeURIComponent(currentWorkspaceId || '')}`,
          { headers }
        );
        const subJson = await subRes.json().catch(() => null);
        if (subJson?.success && subJson?.subscription) {
          planId = SubscriptionService.normalizePlanId(subJson.subscription.planId);
          limit = subJson.usage?.channels?.limit || subJson.planConfig?.channelsLimit || subJson.subscription.channelsLimit || limit;
        }
      } catch {}
    }

    if (validConnectedAccounts.length >= limit) {
      setChannelLimitModal({
        isOpen: true,
        limit,
        current: validConnectedAccounts.length,
        planId,
      });
      return;
    }

    // Direct OAuth redirect for LinkedIn (bypass intermediate rules modal, go straight to official sign-in)
    if (platform === 'linkedin') {
      await handleOAuthRedirect(
        'linkedin',
        `/api/auth/linkedin?workspace_id=${encodeURIComponent(currentWorkspaceId || '')}&user_id=${encodeURIComponent(authUser?.id || '')}`
      );
      return;
    }

    // Direct OAuth redirect for Threads (bypass intermediate rules modal, go straight to official sign-in)
    if (platform === 'threads') {
      await handleOAuthRedirect(
        'threads',
        `/api/auth/threads?workspace_id=${encodeURIComponent(currentWorkspaceId || '')}&user_id=${encodeURIComponent(authUser?.id || '')}`
      );
      return;
    }

    setConnectingPlatform(platform);
    setVerifyError(null);
    setShowHelp(false);
    setDiscoveredPages([]);
    setSelectedPageIds([]);
    setNoInstagramFound(false);
    setCustomIgHandle('');
    setManualIgId('');
    setManualIgToken('');
    setGenericHandle('');
    setGenericToken('');

    // Single check pop-up for Instagram connection inspired by Buffer
    if (platform === 'instagram') {
      setConnectingPlatform('instagram');
      setIgStep('check_account');
      return;
    }

    if (platform === 'facebook') {
      setFbStep('select_type');
    }
  };

  // Facebook Manual Verify
  const handleVerifyFacebookPages = async () => {
    if (!fbAccessToken.trim()) {
      setVerifyError('Please enter your Facebook Access Token.');
      return;
    }

    setIsVerifying(true);
    setVerifyError(null);

    try {
      const res = await fetch('/api/facebook/verify', {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          accessToken: fbAccessToken.trim(),
          pageId: fbPageId.trim() || undefined,
        }),
      });

      const data = await res.json();

      if (!data.success) {
        setVerifyError(data.error || 'Failed to authenticate with Facebook Graph API.');
        setIsVerifying(false);
        return;
      }

      const pages: DetectedPage[] = data.pages || (data.page ? [data.page] : []);
      if (pages.length === 0) {
        setVerifyError('No Facebook Pages found associated with this token.');
        setIsVerifying(false);
        return;
      }

      setDiscoveredPages(pages);
      setSelectedPageIds(pages.map((p) => p.id));
      setFbStep('confirm');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error verifying Facebook token';
      setVerifyError(msg);
    } finally {
      setIsVerifying(false);
    }
  };

  // Finish Connection: Save selected accounts with duplicate prevention, stay on Connections, show success message
  const handleFinishConnection = async () => {
    // 1. If connecting Instagram
    if (connectingPlatform === 'instagram') {
      const selected = discoveredPages.filter((p) => selectedPageIds.includes(p.id));
      const targetPage = selected[0] || discoveredPages[0];

      const manualId = manualIgId.trim();
      const finalIgId = manualId || targetPage?.id;

      if (!finalIgId && !customIgHandle.trim()) {
        setVerifyError('No Instagram account detected or entered. Please connect an account or enter your username.');
        return;
      }

      const rawHandle = customIgHandle.trim() || targetPage?.name?.replace(/^@/, '') || 'instagram_account';
      const cleanHandle = rawHandle.replace(/^@/, '').toLowerCase().replace(/\s+/g, '');
      const igId = finalIgId || cleanHandle;
      const token = manualIgToken.trim() || targetPage?.accessToken || fbAccessToken.trim();

      const newAcc: SocialAccount = {
        id: `ig_${igId}`,
        userId: authUser?.id,
        platform: 'instagram',
        username: cleanHandle,
        displayName: `@${cleanHandle}`,
        avatarUrl:
          targetPage?.avatarUrl ||
          `https://ui-avatars.com/api/?name=${encodeURIComponent(cleanHandle || 'Instagram')}&background=E1306C&color=fff&size=256&bold=true`,
        accountType: 'business',
        status: 'connected',
        followersCount: 0,
        externalId: igId,
        accessToken: token,
        pageId: targetPage?.id || igId,
      };

      // Duplicate check: do not create another record if already connected
      if (isAccountDuplicate(newAcc)) {
        setResultModal({
          isOpen: true,
          status: 'already_connected',
          platform: 'instagram',
          accountName: newAcc.displayName || newAcc.username,
          avatarUrl: newAcc.avatarUrl,
        });
        setConnectingPlatform(null);
        return;
      }

      const result = await onAddAccount(newAcc);
      if (result && result.limitReached) {
        const { planId: fallbackPlan, limit: fallbackLimit } = resolveChannelLimit();
        setConnectingPlatform(null);
        setChannelLimitModal({
          isOpen: true,
          limit: result.limit || fallbackLimit,
          current: result.current ?? validConnectedAccounts.length,
          planId: result.planId || fallbackPlan,
        });
        return;
      }
      if (result && result.isDuplicate) {
        setResultModal({
          isOpen: true,
          status: 'already_connected',
          platform: 'instagram',
          accountName: newAcc.displayName || newAcc.username,
          avatarUrl: newAcc.avatarUrl,
        });
        setConnectingPlatform(null);
        return;
      }
      if (result && !result.success) {
        setResultModal({
          isOpen: true,
          status: 'error',
          platform: 'instagram',
          accountName: newAcc.displayName || newAcc.username,
          errorMessage: result.message || 'Unable to save Instagram account to database.',
        });
        setConnectingPlatform(null);
        return;
      }

      setConnectingPlatform(null);
      setDiscoveredPages([]);
      setSelectedPageIds([]);
      setNoInstagramFound(false);

      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', '/channels');
      }

      setResultModal({
        isOpen: true,
        status: 'success',
        platform: 'instagram',
        accountName: newAcc.displayName || newAcc.username,
        avatarUrl: newAcc.avatarUrl,
      });

      if (onNavigateToTab) {
        onNavigateToTab('connections');
      }
      return;
    }

    // 2. LinkedIn Multi-Account Selector Flow (Buffer Style)
    if (connectingPlatform === 'linkedin') {
      const selected = discoveredPages.filter((p) => selectedPageIds.includes(p.id));
      if (selected.length === 0) {
        setVerifyError('Please select at least one LinkedIn account or page to connect.');
        return;
      }

      let addedLinkedIn = 0;
      let duplicateLinkedIn = 0;
      let lastLinkedInError = '';

      for (const target of selected) {
        const isOrg = target.accountType === 'business' || target.id.startsWith('li_org_');
        const cleanUsername = (target.username || target.name || 'linkedin_account').replace(/^@/, '').toLowerCase().replace(/\s+/g, '');
        const newAcc: SocialAccount = {
          id: target.id,
          userId: authUser?.id,
          platform: 'linkedin',
          username: cleanUsername,
          displayName: target.name,
          avatarUrl: target.avatarUrl || `/api/accounts/avatar/${encodeURIComponent(target.id)}`,
          accountType: isOrg ? 'business' : 'profile',
          status: 'connected',
          followersCount: target.followersCount || 0,
          externalId: target.id.replace('li_', '').replace('li_org_', ''),
          accessToken: target.accessToken,
          refreshToken: target.refreshToken,
          tokenExpiresAt: target.tokenExpiresAt,
          pageId: isOrg ? `urn:li:organization:${target.id.replace('li_org_', '')}` : `urn:li:person:${target.id.replace('li_', '')}`,
        };

        const addRes = await onAddAccount(newAcc);
        if (addRes && addRes.limitReached) {
          const { planId: fallbackPlan, limit: fallbackLimit } = resolveChannelLimit();
          setConnectingPlatform(null);
          setLiStep('auth');
          setDiscoveredPages([]);
          setSelectedPageIds([]);
          setChannelLimitModal({
            isOpen: true,
            limit: addRes.limit || fallbackLimit,
            current: addRes.current ?? validConnectedAccounts.length,
            planId: addRes.planId || fallbackPlan,
          });
          return;
        }
        if (addRes && addRes.isDuplicate) {
          duplicateLinkedIn++;
        } else if (!addRes || addRes.success) {
          addedLinkedIn++;
        } else if (addRes.message) {
          lastLinkedInError = addRes.message;
        }
      }

      setConnectingPlatform(null);
      setLiStep('auth');
      setDiscoveredPages([]);
      setSelectedPageIds([]);

      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', '/connections');
      }

      if (addedLinkedIn === 0 && duplicateLinkedIn === 0) {
        setResultModal({
          isOpen: true,
          status: 'error',
          platform: 'linkedin',
          errorMessage: lastLinkedInError || 'Unable to save LinkedIn account to your workspace.',
        });
        return;
      }

      setResultModal({
        isOpen: true,
        status: duplicateLinkedIn > 0 && addedLinkedIn === 0 ? 'already_connected' : 'success',
        platform: 'linkedin',
        accountName: selected.length === 1 ? selected[0].name : `${selected.length} LinkedIn Accounts`,
        avatarUrl: selected[0]?.avatarUrl || '',
      });

      if (onRefreshAccount) {
        onRefreshAccount('all');
      }
      return;
    }

    // 4. Facebook Flow
    const selected = discoveredPages.filter((p) => selectedPageIds.includes(p.id));
    if (selected.length === 0) {
      setVerifyError('Please select at least one Account or Page to connect.');
      return;
    }

    let addedCount = 0;
    let duplicateCount = 0;
    let lastFbSaveError = '';
    const firstSelected = selected[0];

    for (const page of selected) {
      const cleanUsername = page.name.replace(/^@/, '').toLowerCase().replace(/\s+/g, '');
      const newAcc: SocialAccount = {
        id: `fb_${page.id}`,
        userId: authUser?.id,
        platform: 'facebook',
        username: cleanUsername,
        displayName: page.name,
        avatarUrl:
          page.avatarUrl ||
          `https://graph.facebook.com/${page.id}/picture?type=large`,
        accountType: 'page',
        status: 'connected',
        followersCount: 0,
        externalId: page.id,
        accessToken: page.accessToken || fbAccessToken.trim(),
        pageId: page.id,
      };

      if (isAccountDuplicate(newAcc)) {
        duplicateCount++;
      } else {
        const res = await onAddAccount(newAcc);
        if (res && res.limitReached) {
          const { planId: fallbackPlan, limit: fallbackLimit } = resolveChannelLimit();
          setConnectingPlatform(null);
          setDiscoveredPages([]);
          setSelectedPageIds([]);
          setChannelLimitModal({
            isOpen: true,
            limit: res.limit || fallbackLimit,
            current: res.current ?? validConnectedAccounts.length,
            planId: res.planId || fallbackPlan,
          });
          return;
        }
        if (res && res.isDuplicate) {
          duplicateCount++;
        } else if (!res || res.success) {
          addedCount++;
        } else if (res.message) {
          lastFbSaveError = res.message;
        }
      }
    }

    setConnectingPlatform(null);
    setDiscoveredPages([]);
    setSelectedPageIds([]);

    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/connections');
    }

    if (addedCount === 0 && duplicateCount === 0) {
      setResultModal({
        isOpen: true,
        status: 'error',
        platform: 'facebook',
        accountName: firstSelected?.name,
        errorMessage: lastFbSaveError || 'Unable to save Facebook Page to your workspace.',
      });
    } else if (duplicateCount > 0 && addedCount === 0) {
      setResultModal({
        isOpen: true,
        status: 'already_connected',
        platform: 'facebook',
        accountName: firstSelected?.name,
        avatarUrl: firstSelected?.avatarUrl,
      });
    } else {
      setResultModal({
        isOpen: true,
        status: 'success',
        platform: 'facebook',
        accountName: firstSelected?.name,
        avatarUrl: firstSelected?.avatarUrl,
      });
    }

    // Strictly stay on Connections page
    if (onNavigateToTab) {
      onNavigateToTab('connections');
    }
  };

  const handleConnectOtherPlatform = async () => {
    if (!connectingPlatform) return;
    if (!genericHandle.trim()) {
      setVerifyError('Please enter account handle or username.');
      return;
    }

    const clean = genericHandle.replace(/^@/, '').trim();
    const newAcc: SocialAccount = {
      id: `${connectingPlatform}_${clean.toLowerCase()}`,
      userId: authUser?.id,
      platform: connectingPlatform,
      username: clean,
      displayName: clean,
      avatarUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(clean)}&background=2E573B&color=fff&size=256&bold=true`,
      status: 'connected',
      accessToken: genericToken.trim() || undefined,
      followersCount: 0,
    };

    if (isAccountDuplicate(newAcc)) {
      setResultModal({
        isOpen: true,
        status: 'already_connected',
        platform: connectingPlatform,
        accountName: newAcc.displayName,
        avatarUrl: newAcc.avatarUrl,
      });
      setConnectingPlatform(null);
      return;
    }

    const res = await onAddAccount(newAcc);
    if (res && res.limitReached) {
      const { planId: fallbackPlan, limit: fallbackLimit } = resolveChannelLimit();
      setConnectingPlatform(null);
      setChannelLimitModal({
        isOpen: true,
        limit: res.limit || fallbackLimit,
        current: res.current ?? validConnectedAccounts.length,
        planId: res.planId || fallbackPlan,
      });
      return;
    }
    if (res && res.isDuplicate) {
      setResultModal({
        isOpen: true,
        status: 'already_connected',
        platform: connectingPlatform,
        accountName: newAcc.displayName,
        avatarUrl: newAcc.avatarUrl,
      });
      setConnectingPlatform(null);
      return;
    }
    if (res && !res.success) {
      setResultModal({
        isOpen: true,
        status: 'error',
        platform: connectingPlatform,
        accountName: newAcc.displayName,
        errorMessage: res.message || 'Unable to save channel to your workspace.',
      });
      setConnectingPlatform(null);
      return;
    }

    setConnectingPlatform(null);
    setGenericHandle('');
    setGenericToken('');

    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/channels');
    }

    setResultModal({
      isOpen: true,
      status: 'success',
      platform: connectingPlatform,
      accountName: newAcc.displayName,
      avatarUrl: newAcc.avatarUrl,
    });

    if (onNavigateToTab) {
      onNavigateToTab('connections');
    }
  };

  const handleRefreshAll = async () => {
    if (isRefreshingAll) return;
    setIsRefreshingAll(true);
    try {
      if (onRefreshAccount) {
        await onRefreshAccount('all');
      }
      setToastMessage('All connected accounts and channel profiles refreshed successfully.');
      setTimeout(() => setToastMessage(null), 3500);
    } catch {
      setToastMessage('Failed to refresh accounts. Please check your connection.');
      setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setIsRefreshingAll(false);
    }
  };

  return (
    <div className="p-3 sm:p-6 md:p-8 max-w-[1680px] mx-auto font-sans w-full overflow-hidden">
      {/* Toast Success Popup */}
      {toastMessage && (
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:right-8 sm:top-8 bg-gray-900 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center space-x-3 text-xs z-50 animate-in fade-in slide-in-from-top-4 border border-gray-800">
          <div className="w-6 h-6 rounded-full bg-[#CAE6D1]/20 text-[#CAE6D1] flex items-center justify-center font-bold shrink-0">
            ✓
          </div>
          <div className="min-w-0">
            <div className="font-bold text-[#CAE6D1]">Successful!</div>
            <div className="text-gray-200 mt-0.5 break-words">{toastMessage}</div>
          </div>
        </div>
      )}

      {/* Social Account Connection Result Modal (Prominent Medium Popup on PlanPoster White Theme) */}
      {resultModal && resultModal.isOpen && (() => {
        const liveMatchedAccount =
          accounts.find(
            (a) =>
              a.platform === resultModal.platform &&
              resultModal.accountName &&
              a.displayName?.toLowerCase() === resultModal.accountName.toLowerCase()
          ) || accounts.find((a) => a.platform === resultModal.platform);

        const preferredAvatar =
          liveMatchedAccount?.avatarUrl && liveMatchedAccount.avatarUrl.includes('supabase.co/storage')
            ? liveMatchedAccount.avatarUrl
            : resultModal.avatarUrl || liveMatchedAccount?.avatarUrl || '';

        const avatarSrc =
          preferredAvatar &&
          !preferredAvatar.includes('name=user_') &&
          !preferredAvatar.includes('ui-avatars.com') &&
          !failedAvatarUrls[preferredAvatar]
            ? preferredAvatar
            : null;

        const displayHandle = resultModal.accountUsername || liveMatchedAccount?.username;
        const platformTitle = PLATFORM_CONFIGS[resultModal.platform]?.name || resultModal.platform;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
            onClick={(e) => {
              if (e.target === e.currentTarget) setResultModal(null);
            }}
          >
            <div
              ref={resultModalRef}
              className="bg-white border border-gray-200 text-gray-900 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl relative animate-in zoom-in-95 duration-200"
            >
              {/* Top Close Button 'X' */}
              <button
                type="button"
                onClick={() => setResultModal(null)}
                className="absolute top-5 right-5 text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer z-10"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Modal Body */}
              <div className="p-8 sm:p-10 text-center">
                {/* Centered Account Logo/Avatar with Corner Platform Badge */}
                <div className="relative inline-block mx-auto mb-5">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-gray-50 border-2 border-gray-200 shadow-md flex items-center justify-center">
                    {avatarSrc ? (
                      <img
                        src={avatarSrc}
                        alt={resultModal.accountName || 'Channel avatar'}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                        onError={() => markAvatarFailed(avatarSrc)}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gray-100 text-gray-500">
                        <User className="w-10 h-10 text-gray-400" />
                      </div>
                    )}
                  </div>

                  {/* Corner Platform Badge */}
                  <div className="absolute -bottom-1.5 -right-1.5">
                    {resultModal.status === 'error' ? (
                      <div className="w-6 h-6 rounded-full bg-rose-600 flex items-center justify-center shadow-md border-2 border-white">
                        <AlertCircle className="w-3.5 h-3.5 text-white" />
                      </div>
                    ) : (
                      renderPlatformCornerBadge(resultModal.platform)
                    )}
                  </div>
                </div>

                {/* Title / Heading */}
                {resultModal.status === 'already_connected' ? (
                  <h2 className="text-xl sm:text-2xl font-extrabold text-gray-950 tracking-tight mb-3">
                    &apos;{resultModal.accountName || 'This channel'}&apos; is already connected
                  </h2>
                ) : resultModal.status === 'success' ? (
                  <>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#CAE6D1]/65 border border-[#A4CEB0] text-[#1F3A28] text-xs font-bold mb-3">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{platformTitle} Verified</span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-gray-950 tracking-tight mb-2">
                      Successfully Connected to PlanPoster!
                    </h2>
                    {resultModal.accountName && (
                      <div className="mb-2">
                        <p className="text-base font-bold text-gray-900">
                          {resultModal.accountName}
                        </p>
                        {displayHandle && (
                          <p className="text-xs font-medium text-gray-500 mt-0.5">
                            {displayHandle.startsWith('@') ? displayHandle : `@${displayHandle}`}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-gray-950 tracking-tight mb-2">
                      Connection Failed
                    </h2>
                    {resultModal.accountName && (
                      <p className="text-sm font-bold text-rose-600 mb-2">
                        &apos;{resultModal.accountName}&apos;
                      </p>
                    )}
                  </>
                )}

                {/* Short Description */}
                {resultModal.status === 'already_connected' ? (
                  <p className="text-xs sm:text-sm text-gray-600 max-w-sm mx-auto leading-relaxed">
                    Your {platformTitle} account is already linked to PlanPoster. To connect a different account, make sure you are signed into that account on{' '}
                    <strong className="text-gray-900 font-semibold">{platformTitle}</strong> and try again.
                  </p>
                ) : resultModal.status === 'success' ? (
                  <p className="text-xs sm:text-sm text-gray-600 max-w-sm mx-auto leading-relaxed">
                    Your {platformTitle} account is now connected to PlanPoster and ready for publishing and analytics.
                  </p>
                ) : (
                  <div className="space-y-3 max-w-sm mx-auto text-left">
                    {resultModal.errorMessage?.includes('PERSONAL_ACCOUNT_DETECTED') ||
                    resultModal.errorMessage?.toLowerCase().includes('personal account') ? (
                      <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-2.5">
                        <div className="flex items-center space-x-2 text-amber-900 font-bold text-xs sm:text-sm">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Professional Account Required</span>
                        </div>
                        <p className="text-xs text-amber-800 leading-relaxed">
                          Meta APIs require an <strong>Instagram Professional (Business or Creator)</strong> account. Personal accounts cannot connect or publish.
                        </p>
                        <div className="bg-white rounded-xl p-3 border border-amber-200/80 text-xs text-gray-700 space-y-1 font-medium shadow-2xs">
                          <div className="font-bold text-amber-950 text-[11px] uppercase tracking-wider">
                            Switch in 10s (100% Free):
                          </div>
                          <ol className="list-decimal list-inside space-y-1 text-gray-600 pl-0.5 text-[11px] leading-relaxed">
                            <li>Open Instagram app &gt; Profile</li>
                            <li>Menu (☰) &gt; Settings and privacy</li>
                            <li>Account type and tools &gt; Switch to professional</li>
                            <li>Return here and tap Try Again!</li>
                          </ol>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs sm:text-sm text-gray-600 text-center leading-relaxed">
                        {resultModal.errorMessage ||
                          'Unable to connect your account. Please check your account permissions and try again.'}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Bottom Footer Separator & Action Buttons */}
              <div className="px-8 py-4 border-t border-gray-100 bg-gray-50/80 flex items-center justify-end">
                {resultModal.status === 'already_connected' ? (
                  <button
                    type="button"
                    onClick={() => setResultModal(null)}
                    className="px-6 py-2.5 rounded-xl bg-gray-900 hover:bg-black text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-xs"
                  >
                    Back to Channels
                  </button>
                ) : resultModal.status === 'success' ? (
                  <button
                    type="button"
                    onClick={() => setResultModal(null)}
                    className="px-6 py-2.5 rounded-xl bg-[#CAE6D1] hover:bg-[#B5D9BF] active:bg-[#A0CAA9] text-[#182B1E] border border-[#9CC7A8] font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-xs"
                  >
                    Continue
                  </button>
                ) : (
                  <div className="flex items-center space-x-3">
                    <button
                      type="button"
                      onClick={() => setResultModal(null)}
                      className="px-4 py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-700 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      Back to Channels
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const plat = resultModal.platform;
                        setResultModal(null);
                        handleStartConnect(plat);
                      }}
                      className="px-6 py-2.5 rounded-xl bg-[#CAE6D1] hover:bg-[#B5D9BF] active:bg-[#A0CAA9] text-[#182B1E] border border-[#9CC7A8] font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-xs"
                    >
                      Try Again
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Top Header & Quotas Overview Ribbon */}
      <div className="space-y-6 mb-8 font-sans">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">Connected Accounts</h1>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                subscriptionData?.planId && subscriptionData.planId !== 'free'
                  ? 'bg-purple-50 text-purple-700 border border-purple-200'
                  : 'bg-[#CAE6D1]/65 text-[#182B1E] border border-[#A4CEB0]'
              }`}>
                {subscriptionData?.planId && subscriptionData.planId !== 'free' ? `★ ${subscriptionData.planId.toUpperCase()} Plan` : 'Free Plan (10 Shared Posts / Mo)'}
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1.5 max-w-2xl leading-relaxed">
              Manage your authorized social publishing channels, monitor live OAuth connections, and keep track of your monthly publishing quota.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {subscriptionData?.planId !== 'agency' && (
              <button
                type="button"
                onClick={() => setIsUpgradeModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-[#CAE6D1] hover:bg-[#B5D9BF] active:bg-[#A0CAA9] text-[#182B1E] border border-[#9CC7A8] text-xs font-bold flex items-center space-x-1.5 transition-all shadow-xs cursor-pointer group"
              >
                <Zap className="w-3.5 h-3.5 fill-[#182B1E] group-hover:scale-110 transition-transform" />
                <span>Upgrade Plan</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={isRefreshingAll}
              className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 active:bg-gray-100 text-xs font-semibold text-gray-700 flex items-center space-x-2 transition-all cursor-pointer shadow-2xs disabled:opacity-50"
              title="Re-synchronize connected accounts and channel profiles directly from database"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#386646] ${isRefreshingAll ? 'animate-spin' : ''}`} />
              <span>{isRefreshingAll ? 'Refreshing...' : 'Refresh Status'}</span>
            </button>
          </div>
        </div>

        {/* Quotas & Capacity Ribbon */}
        {(() => {
          const { planId: activePlanId, limit: maxChannels } = resolveChannelLimit();
          const isFreePlan = activePlanId === 'free';
          const monthlyUsage = SubscriptionService.calculateMonthlyUsage(posts, validConnectedAccounts, isFreePlan ? 'free' : 'pro', {
            userId: authUser?.id,
            ledgerPostIds: new Set(ledgerPostIds),
          });
          const channelUsagePercent = Math.min(100, Math.round((validConnectedAccounts.length / maxChannels) * 100));
          const postsUsagePercent = isFreePlan ? Math.min(100, Math.round((monthlyUsage.totalPostsUsed / FREE_MONTHLY_POST_LIMIT) * 100)) : 0;

          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Card 1: Channel Slot Capacity */}
              <div className="bg-white border border-gray-200/80 rounded-2xl p-4 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Connected Channels</span>
                  <span className="text-xs font-bold text-gray-900 bg-gray-100 px-2 py-0.5 rounded-full">
                    {validConnectedAccounts.length} / {maxChannels} slots
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-baseline justify-between mb-1.5">
                    <span className="text-lg font-extrabold text-gray-900">{validConnectedAccounts.length} <span className="text-xs font-medium text-gray-500">active</span></span>
                    <span className="text-[11px] text-gray-500 font-medium">{Math.max(0, maxChannels - validConnectedAccounts.length)} slots free</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-1.5 rounded-full transition-all duration-500 ${
                        channelUsagePercent >= 100 ? 'bg-amber-500' : 'bg-[#5A916B]'
                      }`}
                      style={{ width: `${channelUsagePercent}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Card 2: Monthly Post Quota */}
              <div className="bg-white border border-gray-200/80 rounded-2xl p-4 shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Total Monthly Post Allowance</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isFreePlan ? 'bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#9CC7A8]/60' : 'bg-purple-50 text-purple-700'
                  }`}>
                    {isFreePlan ? 'Shared Across All Platforms' : 'Unlimited Posts'}
                  </span>
                </div>
                <div className="mt-3">
                  <div className="flex items-baseline justify-between mb-1.5">
                    <span className="text-lg font-extrabold text-gray-900">{isFreePlan ? `${monthlyUsage.totalPostsUsed} / ${FREE_MONTHLY_POST_LIMIT} posts` : 'Unlimited'}</span>
                    <span className="text-[11px] text-gray-500 font-medium">{isFreePlan ? `${Math.max(0, FREE_MONTHLY_POST_LIMIT - monthlyUsage.totalPostsUsed)} remaining this month` : 'Resets 1st of month'}</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-1.5 rounded-full transition-all duration-500 ${
                        postsUsagePercent >= 90 ? 'bg-rose-500' : postsUsagePercent >= 60 ? 'bg-amber-500' : 'bg-[#5A916B]'
                      }`}
                      style={{ width: isFreePlan ? `${postsUsagePercent}%` : '100%' }}
                    />
                  </div>
                </div>
              </div>


            </div>
          );
        })()}
      </div>

      {/* SECTION 1: Active Connected Channels */}
      <div className="mb-10 font-sans">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2">
            <h2 className="text-base font-bold text-gray-900 tracking-tight">Active Connected Channels</h2>
            <span className="text-xs font-bold text-[#182B1E] bg-[#CAE6D1]/65 border border-[#9CC7A8]/80 px-2 py-0.5 rounded-full">
              {accounts.length}
            </span>
          </div>
          {accounts.length > 0 && (
            <span className="text-xs text-gray-400 hidden sm:inline">
              Channels ready for automated scheduling and instant publishing
            </span>
          )}
        </div>

        {(() => {
          const validAccounts = accounts.filter(
            (a) => a.id !== 'li_org_planposter' && a.pageId !== 'urn:li:organization:planposter'
          );

          if (validAccounts.length === 0) {
            return (
              /* Empty State */
              <div className="bg-white border border-gray-200/80 rounded-2xl p-8 sm:p-12 text-center shadow-2xs">
                <div className="w-16 h-16 bg-[#CAE6D1]/65 text-[#386646] rounded-2xl flex items-center justify-center mx-auto mb-4 border border-[#B5D9BF] shadow-2xs">
                  <Sparkles className="w-8 h-8" />
                </div>
                <h3 className="text-base font-bold text-gray-900 mb-1">No channels connected yet</h3>
                <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto mb-6">
                  Connect your Facebook Page, Instagram account, or LinkedIn profile/company page below to start scheduling and publishing high-performing content.
                </p>
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#1F3A28] bg-[#CAE6D1]/65 px-3.5 py-1.5 rounded-xl border border-[#A4CEB0]">
                  <ShieldCheck className="w-4 h-4 text-[#386646]" />
                  <span>Free Plan includes up to 3 connected channels (10 shared successful/scheduled posts/mo)</span>
                </div>
              </div>
            );
          }

          const { planId: activePlanId } = resolveChannelLimit();
          const isFreePlan = activePlanId === 'free';
          const monthlyUsage = SubscriptionService.calculateMonthlyUsage(posts, validAccounts, isFreePlan ? 'free' : 'pro', {
            userId: authUser?.id,
            ledgerPostIds: new Set(ledgerPostIds),
          });

          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 max-w-6xl">
              {validAccounts.map((account) => {
                  const config = PLATFORM_CONFIGS[account.platform];
                  const accUsage = monthlyUsage.accounts[account.id] || {
                    usedCount: 0,
                    limit: isFreePlan ? FREE_MONTHLY_POST_LIMIT : -1,
                    remaining: isFreePlan ? FREE_MONTHLY_POST_LIMIT : 999999,
                    isExceeded: false,
                  };
                  const usagePercent = isFreePlan ? Math.min(100, Math.round((monthlyUsage.totalPostsUsed / FREE_MONTHLY_POST_LIMIT) * 100)) : 0;
                  const isExpired = account.status === 'expired' || account.status === 'error';

                  return (
                    <div
                      key={account.id}
                      className="bg-white border border-gray-200/90 hover:border-gray-300 rounded-2xl p-4 sm:p-4.5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between group"
                    >
                      {/* Top Row: Avatar with platform corner badge + Info + Status */}
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center space-x-3 min-w-0">
                            {/* Profile Picture with Platform Overlay */}
                            <div className="relative shrink-0">
                              {(() => {
                                const avatarSrc =
                                  account.avatarUrl &&
                                  !account.avatarUrl.includes('name=user_') &&
                                  !account.avatarUrl.includes('ui-avatars.com') &&
                                  !failedAvatarUrls[account.avatarUrl]
                                    ? account.avatarUrl
                                    : null;

                                if (avatarSrc) {
                                  return (
                                    <img
                                      src={avatarSrc}
                                      alt={account.displayName}
                                      referrerPolicy="no-referrer"
                                      className="w-12 h-12 rounded-full object-cover ring-2 ring-gray-100 shadow-2xs"
                                      onError={() => markAvatarFailed(avatarSrc)}
                                    />
                                  );
                                }

                                return (
                                  <div className="w-12 h-12 rounded-full bg-gray-100 border border-gray-200 text-gray-500 flex items-center justify-center shadow-2xs">
                                    <User className="w-6 h-6 text-gray-500" />
                                  </div>
                                );
                              })()}
                              {/* Corner Platform Logo Badge */}
                              <div
                                className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-white ring-2 ring-white shadow-xs"
                                style={{ backgroundColor: config.color }}
                              >
                                <PlatformLogo platform={account.platform} className="w-3 h-3" />
                              </div>
                            </div>

                            {/* Name & Username/Handle */}
                            <div className="min-w-0 flex-1">
                              <h4
                                className="text-sm font-bold text-gray-950 truncate tracking-tight group-hover:text-[#182B1E] transition-colors"
                                title={account.displayName}
                              >
                                {account.displayName}
                              </h4>
                              <p className="text-xs text-gray-400 truncate mt-0.5">
                                {account.username
                                  ? account.username.startsWith('@')
                                    ? account.username
                                    : `@${account.username}`
                                  : account.platform === 'facebook'
                                  ? 'Facebook Page'
                                  : `@${account.displayName}`}
                              </p>
                              <div className="mt-1.5">
                                <span className="inline-flex items-center text-[10px] font-semibold text-gray-600 bg-gray-100 px-2 py-0.5 rounded-md">
                                  {account.platform === 'youtube'
                                    ? 'YouTube Shorts'
                                    : account.platform === 'instagram'
                                    ? 'Instagram Professional'
                                    : account.platform === 'facebook'
                                    ? 'Facebook Page'
                                    : account.platform === 'linkedin'
                                    ? 'LinkedIn Profile'
                                    : config.name}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Status Indicator */}
                          <div className="shrink-0">
                            {isExpired ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                Re-auth
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#A4CEB0]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#5A916B] animate-pulse"></span>
                                Active
                              </span>
                            )}
                          </div>
                        </div>


                      </div>

                      {/* Card Footer Actions */}
                      <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartConnect(account.platform)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors flex items-center gap-1.5 cursor-pointer"
                          title="Reconnect or re-authenticate this account"
                        >
                          <RefreshCw className="w-3 h-3 text-gray-400" />
                          <span>Reconnect</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setChannelToDelete(account)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 transition-colors flex items-center gap-1.5 cursor-pointer"
                          title="Disconnect account from Plan Poster"
                        >
                          <Trash2 className="w-3 h-3 text-rose-500" />
                          <span>Disconnect</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
      </div>

      {/* SECTION 2: Available Platforms Integration Hub */}
      <div className="font-sans">
        <div className="mb-4">
          <h2 className="text-base font-bold text-gray-900 tracking-tight">Available Platforms & Integrations</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Connect your official social media channels with direct OAuth 2.0 authorization.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {platforms.map((platform) => {
            const config = PLATFORM_CONFIGS[platform];
            const platformAccounts = accounts.filter(
              (a) => a.platform === platform && a.id !== 'li_org_planposter' && a.pageId !== 'urn:li:organization:planposter'
            );
            const isConnected = platformAccounts.length > 0;

            const formatSummary =
              platform === 'instagram'
                ? 'Reels, Stories & Feed posts'
                : platform === 'facebook'
                ? 'Page feed posts, Reels & videos'
                : platform === 'linkedin'
                ? 'Company Pages & Personal Profiles'
                : platform === 'threads'
                ? 'Text updates, photos & videos'
                : 'Pins, boards & rich links';

            return (
              <div
                key={platform}
                className="bg-white border border-gray-200/80 hover:border-gray-300 rounded-2xl p-4 sm:p-5 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-3">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs"
                        style={{ backgroundColor: config.color }}
                      >
                        <PlatformLogo platform={platform} className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-gray-950">{config.name}</h4>
                        <span className="text-[10px] font-semibold text-[#1F3A28] bg-[#CAE6D1]/65 px-1.5 py-0.5 rounded border border-[#A4CEB0]">
                          Direct API
                        </span>
                      </div>
                    </div>

                    {isConnected && (
                      <span className="text-[11px] font-bold text-[#182B1E] bg-[#CAE6D1]/65 border border-[#9CC7A8]/80 px-2 py-0.5 rounded-full">
                        {platformAccounts.length} Connected
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-gray-500 leading-relaxed mb-4">
                    {formatSummary}
                  </p>
                </div>

                <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-[11px] text-gray-400 font-medium">
                    {isConnected ? `${platformAccounts.length} active channel${platformAccounts.length > 1 ? 's' : ''}` : 'Ready to connect'}
                  </span>

                  <button
                    type="button"
                    onClick={() => handleStartConnect(platform)}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-gray-900 hover:bg-black active:bg-gray-800 text-white transition-all flex items-center space-x-1.5 cursor-pointer shadow-2xs hover:shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isConnected ? `Add ${config.name}` : `Connect ${config.name}`}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      
      {/* Buffer-Style Step-by-Step Connection Modal (White Theme) */}
      {connectingPlatform && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConnectingPlatform(null);
          }}
        >
          <div
            ref={connectModalRef}
            className="bg-white text-gray-900 rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-gray-200/90 animate-in fade-in zoom-in-95"
          >
            {/* Top Navigation Bar */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-white">
              {/* Back navigation */}
              {connectingPlatform === 'instagram' ? (
                <button
                  type="button"
                  onClick={() => setConnectingPlatform(null)}
                  className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                  aria-label="Back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : connectingPlatform === 'facebook' ? (
                fbStep === 'confirm' ? (
                  <button
                    type="button"
                    disabled={redirectingPlatform !== null}
                    onClick={() => {
                      handleOAuthRedirect(
                        'facebook',
                        `/api/auth/facebook?workspace_id=${encodeURIComponent(currentWorkspaceId || "")}&user_id=${encodeURIComponent(authUser?.id || "")}`
                      );
                    }}
                    className="text-xs text-gray-500 hover:text-gray-900 transition-colors cursor-pointer font-medium disabled:opacity-50"
                  >
                    {redirectingPlatform === 'facebook' ? 'Redirecting...' : 'Switch Account'}
                  </button>
                ) : fbStep === 'auth' ? (
                  <button
                    type="button"
                    onClick={() => setFbStep('select_type')}
                    className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                    aria-label="Back"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConnectingPlatform(null)}
                    className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                    aria-label="Back"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )
              ) : connectingPlatform === 'linkedin' ? (
                liStep === 'confirm' ? (
                  <button
                    type="button"
                    disabled={redirectingPlatform !== null}
                    onClick={() => {
                      handleOAuthRedirect(
                        'linkedin',
                        `/api/auth/linkedin?workspace_id=${encodeURIComponent(currentWorkspaceId || "")}&user_id=${encodeURIComponent(authUser?.id || "")}`
                      );
                    }}
                    className="text-xs text-gray-500 hover:text-gray-900 transition-colors cursor-pointer font-medium disabled:opacity-50"
                  >
                    {redirectingPlatform === 'linkedin' ? 'Redirecting...' : 'Switch Account'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConnectingPlatform(null)}
                    className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                    aria-label="Back"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => setConnectingPlatform(null)}
                  className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                  aria-label="Back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}

              {/* Centered Logo Interchange: Official PlanPoster Bird ⇄ Platform Logo (Balanced Size) */}
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-white border border-gray-200/90 flex items-center justify-center p-1.5 shadow-2xs shrink-0">
                  <img
                    src="/images/plan-poster-bird-black.png"
                    alt="Plan Poster"
                    width={22}
                    height={22}
                    loading="eager"
                    decoding="sync"
                    className="w-5.5 h-5.5 object-contain select-none dark:hidden"
                    draggable={false}
                  />
                  <img
                    src="/images/plan-poster-bird-white.png"
                    alt="Plan Poster"
                    width={22}
                    height={22}
                    loading="eager"
                    decoding="sync"
                    className="w-5.5 h-5.5 object-contain select-none hidden dark:block"
                    draggable={false}
                  />
                </div>
                <span className="text-gray-400 font-bold text-sm mx-1 select-none">⇄</span>
                {connectingPlatform && (
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs ${
                      connectingPlatform === 'instagram'
                        ? 'bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888]'
                        : connectingPlatform === 'facebook'
                        ? 'bg-[#1877F2]'
                        : connectingPlatform === 'youtube'
                        ? 'bg-[#FF0000]'
                        : connectingPlatform === 'linkedin'
                        ? 'bg-[#0A66C2]'
                        : connectingPlatform === 'threads' || connectingPlatform === 'tiktok' || connectingPlatform === 'twitter'
                        ? 'bg-black border border-gray-200'
                        : 'bg-[#0085ff]'
                    }`}
                  >
                    <PlatformLogo platform={connectingPlatform} className="w-5 h-5 text-white" />
                  </div>
                )}
              </div>

              {/* Close Button */}
              <button
                type="button"
                onClick={() => setConnectingPlatform(null)}
                className="text-gray-400 hover:text-gray-700 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* INSTAGRAM WORKFLOW (Clean White Single Pop-up Matching Inspiration) */}
            {connectingPlatform === 'instagram' ? (
              <div className="p-6 sm:p-7">
                {/* Title & Subtitle */}
                <div className="text-center pb-5">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-gray-950 tracking-tight">
                    First, Check Your Instagram Account
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-500 mt-1 max-w-sm mx-auto">
                    Make sure you&apos;re signed in to the Instagram account you want to connect
                  </p>
                </div>

                {/* 3-Point Card */}
                <div className="bg-gray-50/90 border border-gray-200/90 rounded-2xl p-5 sm:p-6 space-y-5 text-left">
                  {/* Point 1: Open Instagram */}
                  <div className="flex items-start space-x-3.5">
                    <div className="w-6 h-6 rounded-full bg-[#CAE6D1] text-[#182B1E] flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 shadow-2xs">
                      1
                    </div>
                    <div className="space-y-2.5 flex-1">
                      <p className="text-xs sm:text-sm text-gray-800 font-medium leading-relaxed">
                        Open Instagram and check which account you&apos;re signed in to.
                      </p>
                      <div>
                        <a
                          href="https://www.instagram.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-[#CAE6D1] hover:bg-[#B5D9BF] active:bg-[#A0CAA9] text-[#182B1E] border border-[#9CC7A8] font-semibold text-xs transition-colors shadow-2xs cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Instagram</span>
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Point 2: Professional Account Requirement */}
                  <div className="flex items-start space-x-3.5">
                    <div className="w-6 h-6 rounded-full bg-[#CAE6D1] text-[#182B1E] flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 shadow-2xs">
                      2
                    </div>
                    <div className="space-y-1 flex-1">
                      <p className="text-xs sm:text-sm text-gray-800 font-medium leading-relaxed">
                        Make sure it is a <strong className="text-gray-950 font-bold">Professional (Business or Creator)</strong> account.
                      </p>
                      <p className="text-xs text-gray-500 leading-relaxed">
                        Only professional accounts can be connected. Personal accounts are not supported by the Meta API. If needed, switch to a free professional account in your Instagram settings.
                      </p>
                    </div>
                  </div>

                  {/* Point 3: Return & Continue */}
                  <div className="flex items-start space-x-3.5">
                    <div className="w-6 h-6 rounded-full bg-[#CAE6D1] text-[#182B1E] flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 shadow-2xs">
                      3
                    </div>
                    <p className="text-xs sm:text-sm text-gray-800 font-medium leading-relaxed mt-0.5 flex-1">
                      Come back and click <strong className="text-gray-950 font-bold">&apos;Continue to Instagram&apos;</strong> below.
                    </p>
                  </div>
                </div>

                {/* Bottom Bar: Help on Left, Continue to Instagram on Right */}
                <div className="pt-5 mt-2 border-t border-gray-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowHelp(!showHelp)}
                    className="flex items-center space-x-1 text-xs text-gray-500 hover:text-gray-900 transition-colors font-medium cursor-pointer py-1"
                  >
                    <span>Help</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showHelp ? 'rotate-180' : ''}`} />
                  </button>

                  <button
                    type="button"
                    disabled={redirectingPlatform !== null}
                    onClick={() => {
                      handleOAuthRedirect(
                        'instagram',
                        `/api/auth/instagram?workspace_id=${encodeURIComponent(currentWorkspaceId || "")}&user_id=${encodeURIComponent(authUser?.id || "")}`
                      );
                    }}
                    className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-[#CAE6D1] hover:bg-[#B5D9BF] active:bg-[#A0CAA9] disabled:opacity-75 disabled:cursor-not-allowed text-[#182B1E] border border-[#9CC7A8] transition-all shadow-sm flex items-center space-x-1.5 cursor-pointer"
                  >
                    {redirectingPlatform === 'instagram' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-[#182B1E]" />
                        <span>Redirecting to Instagram...</span>
                      </>
                    ) : (
                      <>
                        <span>Continue to Instagram</span>
                        <ArrowUpRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>

                {/* Collapsible Help Guide */}
                {showHelp && (
                  <div className="mt-3 p-4 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-700 space-y-2 animate-in fade-in duration-150">
                    <div className="font-bold text-gray-900 flex items-center gap-1.5">
                      <HelpCircle className="w-4 h-4 text-[#386646]" />
                      <span>How to switch to a free Professional account in 30 seconds:</span>
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-gray-600 pl-1 text-[11px] leading-relaxed">
                      <li>Open the Instagram app on your phone and tap your profile.</li>
                      <li>Tap the menu (☰) in the top right &rarr; <strong>Settings and privacy</strong>.</li>
                      <li>Scroll down to <strong>Account type and tools</strong> &rarr; <strong>Switch to professional account</strong>.</li>
                      <li>Select <strong>Creator</strong> or <strong>Business</strong> (100% free, no credit card required).</li>
                    </ol>
                  </div>
                )}
              </div>
            ) : connectingPlatform === 'facebook' ? (
              /* FACEBOOK WORKFLOW */
              <div className="p-6">
                {/* STEP 1: Select Facebook Account Type */}
                {fbStep === 'select_type' && (
                  <div className="space-y-6">
                    <div className="text-center">
                      <h2 className="text-xl font-extrabold text-gray-950 tracking-tight">
                        Select Facebook Account Type
                      </h2>
                      <p className="text-xs text-gray-500 mt-1">
                        Connect Facebook Pages for automated publishing and post scheduling.
                      </p>
                    </div>

                    {verifyError && (
                      <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start justify-between">
                        <div className="flex items-start space-x-2.5">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                          <div className="flex-1">
                            <div className="font-semibold text-rose-900">Connection Notice</div>
                            <div className="mt-0.5 leading-relaxed text-[11px] text-rose-700">{verifyError}</div>
                          </div>
                        </div>
                        <button
                          onClick={() => setVerifyError(null)}
                          className="text-rose-500 hover:text-rose-800 p-1 rounded-sm cursor-pointer shrink-0 ml-2"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="space-y-3">
                      {/* Option 1: Page */}
                      <div className="p-4 rounded-xl border transition-all cursor-pointer flex items-start justify-between border-[#7AAE8A] bg-[#CAE6D1]/50 ring-1 ring-[#CAE6D1]/70">
                        <div className="flex items-start space-x-3.5">
                          <div className="w-9 h-9 rounded-lg bg-[#CAE6D1] flex items-center justify-center text-[#1F3A28] shrink-0">
                            <Flag className="w-4 h-4 text-[#1F3A28]" />
                          </div>
                          <div>
                            <div className="text-sm font-bold text-gray-950">Facebook Page</div>
                            <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                              A page is for businesses, brands, organizations, and public figures. Connecting to personal Facebook profiles is not supported by Meta.
                            </p>
                          </div>
                        </div>

                        <div className="ml-3 shrink-0 pt-1">
                          <div className="w-4 h-4 rounded-full border border-[#5A916B] bg-[#5A916B] flex items-center justify-center">
                            <div className="w-1.5 h-1.5 rounded-full bg-white"></div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Bar */}
                    <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                      <button
                        type="button"
                        onClick={() => setConnectingPlatform(null)}
                        className="text-xs text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>

                      <button
                        type="button"
                        disabled={redirectingPlatform !== null}
                        onClick={() => {
                          handleOAuthRedirect(
                            'facebook',
                            `/api/auth/facebook?workspace_id=${encodeURIComponent(currentWorkspaceId || "")}&user_id=${encodeURIComponent(authUser?.id || "")}`
                          );
                        }}
                        className="px-6 py-2.5 rounded-xl text-xs font-bold bg-[#CAE6D1] hover:bg-[#B5D9BF] active:bg-[#A0CAA9] disabled:opacity-75 disabled:cursor-not-allowed text-[#182B1E] border border-[#9CC7A8] transition-colors cursor-pointer shadow-sm flex items-center space-x-1.5"
                      >
                        {redirectingPlatform === 'facebook' ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-[#182B1E]" />
                            <span>Redirecting to Facebook...</span>
                          </>
                        ) : (
                          <span>Continue to Facebook</span>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 2: Authenticate Screen (Developer manual fallback) */}
                {fbStep === 'auth' && (
                  <div className="space-y-5">
                    <div className="text-center">
                      <h2 className="text-xl font-bold text-gray-950 tracking-tight">
                        Connect Facebook Page
                      </h2>
                      <p className="text-xs text-gray-500 mt-1">
                        Connect directly via official Facebook login with zero manual tokens.
                      </p>
                    </div>

                    {verifyError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start space-x-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                        <span className="leading-relaxed">{verifyError}</span>
                      </div>
                    )}

                    <div className="space-y-4">
                      {/* Primary 1-Click Button */}
                      <button
                        disabled={redirectingPlatform !== null}
                        onClick={() => {
                          handleOAuthRedirect(
                            'facebook',
                            `/api/auth/facebook?workspace_id=${encodeURIComponent(currentWorkspaceId || "")}&user_id=${encodeURIComponent(authUser?.id || "")}`
                          );
                        }}
                        className="w-full py-3 px-4 rounded-xl font-bold bg-[#1877F2] hover:bg-[#166fe5] active:bg-[#1464cf] disabled:opacity-75 disabled:cursor-not-allowed text-white flex items-center justify-center space-x-2 text-sm shadow-sm transition-all cursor-pointer"
                      >
                        {redirectingPlatform === 'facebook' ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin text-white" />
                            <span>Connecting to Facebook...</span>
                          </>
                        ) : (
                          <>
                            <PlatformLogo platform="facebook" className="w-5 h-5 text-white" />
                            <span>Continue with Facebook</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center my-3 text-gray-400 text-xs">
                        <div className="flex-1 border-t border-gray-200"></div>
                        <span className="px-3 uppercase font-semibold text-[10px] text-gray-500">
                          or enter Page Access Token / ID
                        </span>
                        <div className="flex-1 border-t border-gray-200"></div>
                      </div>

                      <div className="space-y-3 bg-gray-50 p-4 rounded-xl border border-gray-200">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-semibold text-gray-700">
                              Facebook Page Access Token
                            </label>
                            <a
                              href="https://developers.facebook.com/tools/explorer/"
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] text-blue-600 hover:underline"
                            >
                              Explorer ↗
                            </a>
                          </div>
                          <textarea
                            rows={2}
                            value={fbAccessToken}
                            onChange={(e) => setFbAccessToken(e.target.value)}
                            placeholder="EAA... (Paste Page Token if testing without App OAuth)"
                            className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-gray-300 bg-white text-gray-900 placeholder:text-gray-400 focus:outline-hidden focus:border-blue-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Facebook Page ID
                          </label>
                          <input
                            type="text"
                            value={fbPageId}
                            onChange={(e) => setFbPageId(e.target.value)}
                            placeholder="e.g. 122149488525072386"
                            className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-gray-300 bg-white text-gray-900 placeholder:text-gray-400 focus:outline-hidden focus:border-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Bar */}
                    <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                      <button
                        onClick={() => setFbStep('select_type')}
                        className="text-xs text-gray-500 hover:text-gray-800 cursor-pointer"
                      >
                        Back
                      </button>

                      <button
                        onClick={handleVerifyFacebookPages}
                        disabled={isVerifying || !fbAccessToken.trim()}
                        className="px-6 py-2.5 rounded-xl text-xs font-semibold bg-gray-900 hover:bg-black text-white transition-colors flex items-center space-x-1.5 disabled:opacity-40 cursor-pointer"
                      >
                        {isVerifying && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                        <span>{isVerifying ? 'Verifying...' : 'Find & Select Account'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 3: Confirm your Account */}
                {fbStep === 'confirm' && (
                  <div className="space-y-6">
                    <div className="text-center">
                      <h2 className="text-xl font-bold text-gray-950 tracking-tight">
                        Confirm your Account
                      </h2>
                    </div>

                    <div className="space-y-3">
                      {discoveredPages.map((page) => {
                        const isChecked = selectedPageIds.includes(page.id);
                        return (
                          <div
                            key={page.id}
                            onClick={() => {
                              if (isChecked) {
                                setSelectedPageIds(selectedPageIds.filter((id) => id !== page.id));
                              } else {
                                setSelectedPageIds([...selectedPageIds, page.id]);
                              }
                            }}
                            className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                              isChecked
                                ? 'border-[#7AAE8A] bg-[#CAE6D1]/45 ring-1 ring-[#CAE6D1] shadow-xs'
                                : 'border-gray-200 bg-white hover:bg-gray-50'
                            }`}
                          >
                            <div className="flex items-center space-x-3.5">
                              {page.avatarUrl ? (
                                <img referrerPolicy="no-referrer"
                                  src={page.avatarUrl}
                                  alt={page.name}
                                  className="w-11 h-11 rounded-xl object-cover ring-1 ring-gray-200"
                                />
                              ) : (
                                <div className="w-11 h-11 rounded-xl bg-blue-600 text-white font-bold flex items-center justify-center text-sm">
                                  {page.name.charAt(0)}
                                </div>
                              )}
                              <div>
                                <div className="text-sm font-bold text-gray-950 leading-tight flex items-center space-x-1.5">
                                  <span>{page.name}</span>
                                  <PlatformLogo platform="facebook" className="w-3.5 h-3.5 text-gray-500" />
                                </div>
                                <div className="text-xs text-gray-500 mt-0.5">
                                  Facebook Page
                                </div>
                              </div>
                            </div>

                            {/* Checkbox */}
                            <div
                              className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                                isChecked
                                  ? 'border-[#8AB898] bg-[#CAE6D1] text-[#182B1E] font-bold'
                                  : 'border-gray-300'
                              }`}
                            >
                              {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Bottom Action Bar */}
                    <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                      <button
                        onClick={() => setShowHelp(!showHelp)}
                        className="flex items-center space-x-1 text-xs text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
                      >
                        <span>Need Help</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showHelp ? 'rotate-180' : ''}`} />
                      </button>

                      <button
                        onClick={handleFinishConnection}
                        disabled={selectedPageIds.length === 0}
                        className="px-7 py-2.5 rounded-xl text-xs font-bold bg-[#1877F2] hover:bg-[#166fe5] active:bg-[#1464cf] text-white transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                      >
                        Save Facebook Page
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : connectingPlatform === 'linkedin' ? (
              /* LINKEDIN DEDICATED FLOW (BUFFER-STYLE MULTI-ACCOUNT SELECTOR) */
              <div className="p-6 space-y-5">
                {liStep === 'confirm' && discoveredPages.length > 0 ? (
                  <div className="space-y-5">
                    <div className="text-center">
                      <div className="w-12 h-12 rounded-2xl bg-[#0A66C2]/10 text-[#0A66C2] flex items-center justify-center mx-auto mb-2 border border-[#0A66C2]/20 shadow-xs">
                        <PlatformLogo platform="linkedin" className="w-6 h-6 text-[#0A66C2]" />
                      </div>
                      <h2 className="text-xl font-bold text-gray-950 tracking-tight">Select accounts</h2>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Choose the LinkedIn Profile and Company Pages you want to connect to PlanPoster.
                      </p>
                    </div>

                    {/* Blue Info Notice (Buffer Standard) */}
                    <div className="p-3.5 bg-[#004182]/10 border border-[#004182]/20 rounded-xl flex items-start space-x-2.5 text-xs text-[#004182]">
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">
                        Make sure you&apos;re signing in with the LinkedIn account that has <strong>Super Admin permissions</strong> for the Pages you&apos;re looking to connect.
                      </span>
                    </div>

                    {/* Selection Header Ribbon */}
                    <div className="flex items-center justify-between text-xs text-gray-600 px-1 font-medium">
                      <span>{selectedPageIds.length} selected</span>
                      <label className="flex items-center space-x-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={discoveredPages.length > 0 && selectedPageIds.length === discoveredPages.length}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPageIds(discoveredPages.map((p) => p.id));
                            } else {
                              setSelectedPageIds([]);
                            }
                          }}
                          className="w-4 h-4 rounded border-gray-300 text-[#0A66C2] focus:ring-0 cursor-pointer"
                        />
                        <span>Select All</span>
                      </label>
                    </div>

                    {/* Accounts Cards List */}
                    <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                      {discoveredPages.map((acc) => {
                        const isChecked = selectedPageIds.includes(acc.id);
                        const isPage = acc.accountType === 'business' || acc.id.startsWith('li_org_');
                        return (
                          <div
                            key={acc.id}
                            onClick={() => {
                              if (isChecked) {
                                setSelectedPageIds(selectedPageIds.filter((id) => id !== acc.id));
                              } else {
                                setSelectedPageIds([...selectedPageIds, acc.id]);
                              }
                            }}
                            className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                              isChecked
                                ? 'border-[#0A66C2] bg-[#0A66C2]/5 ring-1 ring-[#0A66C2]/50 shadow-xs'
                                : 'border-gray-200 bg-white hover:bg-gray-50'
                            }`}
                          >
                            <div className="flex items-center space-x-3.5">
                              <div className="w-11 h-11 rounded-xl bg-[#0A66C2]/15 border border-[#0A66C2]/25 overflow-hidden flex items-center justify-center shrink-0">
                                {acc.avatarUrl &&
                                !acc.avatarUrl.includes('plan-poster-avatar.png') &&
                                !acc.avatarUrl.includes('ui-avatars.com') &&
                                !failedAvatarUrls[acc.avatarUrl] ? (
                                  <img
                                    src={acc.avatarUrl}
                                    alt={acc.name}
                                    className="w-full h-full object-cover"
                                    referrerPolicy="no-referrer"
                                    onError={() => markAvatarFailed(acc.avatarUrl)}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <User className="w-5 h-5 text-[#0A66C2]" />
                                  </div>
                                )}
                              </div>
                              <div>
                                <div className="text-sm font-bold text-gray-950 leading-tight">
                                  {acc.name}
                                </div>
                                <div className="text-xs text-gray-500 mt-0.5 font-medium">
                                  {isPage ? 'Page' : 'Profile'}
                                </div>
                              </div>
                            </div>

                            {/* Checkbox */}
                            <div
                              className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                                isChecked
                                  ? 'border-[#0A66C2] bg-[#0A66C2] text-white font-bold'
                                  : 'border-gray-300 bg-white'
                              }`}
                            >
                              {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Bottom Actions */}
                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setConnectingPlatform(null);
                          setLiStep('auth');
                        }}
                        className="text-xs text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleFinishConnection}
                        disabled={selectedPageIds.length === 0}
                        className="px-6 py-2.5 rounded-xl text-xs font-bold bg-[#0A66C2] hover:bg-[#08529c] text-white transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                      >
                        Connect {selectedPageIds.length > 0 ? `${selectedPageIds.length} ` : ''}Account{selectedPageIds.length > 1 ? 's' : ''}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      )}


      {/* Delete Channel Modal with required DELETE CHANNEL text */}
      {channelToDelete && (
        <DeleteChannelModal
          isOpen={Boolean(channelToDelete)}
          account={channelToDelete}
          workspaceId={currentWorkspaceId}
          userId={authUser?.id}
          onClose={() => setChannelToDelete(null)}
          onConfirmDelete={async (accountId) => {
            onRemoveAccount(accountId);
            if (onShowSuccessToast) {
              onShowSuccessToast('Channel disconnected successfully.');
            }
          }}
        />
      )}

      {/* Channel Limit Reached Alert Modal */}
      {channelLimitModal?.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <AlertCircle className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-black text-gray-950">
                Channel Limit Reached ({channelLimitModal.current}/{channelLimitModal.limit})
              </h3>
              <p className="text-xs text-gray-600 leading-relaxed">
                {channelLimitModal.planId === 'free'
                  ? 'You have reached the Free plan limit of 3 connected social channels. Upgrade to Starter (5 channels), Pro (10 channels), Growth (15 channels), or Agency (30 channels) for more channels and unlimited scheduled posts.'
                  : `You have connected all ${channelLimitModal.limit} channels in your current plan. Upgrade to a higher plan to connect more channels.`}
              </p>
            </div>

            <div className="bg-gray-50 rounded-xl p-3 border border-gray-100 flex items-center justify-between text-xs">
              <span className="text-gray-500 font-medium">Connected Channels</span>
              <span className="font-bold text-gray-900">{validConnectedAccounts.length} / {channelLimitModal.limit} channels</span>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setChannelLimitModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setChannelLimitModal(null);
                  setIsUpgradeModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#182B1E] bg-[#CAE6D1] hover:bg-[#B5D9BF] border border-[#9CC7A8] transition-colors flex items-center space-x-1.5 shadow-sm cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 fill-[#182B1E]" />
                <span>Upgrade Plan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upgrade Plan Modal */}
      <UpgradePlanModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        currentPlan={OFFICIAL_PLANS[resolveChannelLimit().planId]?.name || 'Free'}
        channelsCount={resolveChannelLimit().limit}
        onPlanUpdated={fetchSubscription}
      />
    </div>
  );
};
