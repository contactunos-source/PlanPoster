'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Post, SocialAccount, SocialPlatform, PlatformPostMetrics } from '@/types/social';
import { PlatformLogo } from './SocialIcons';
import { useClickOutside } from '@/hooks/useClickOutside';
import {
  TrendingUp,
  Users,
  Eye,
  CheckCircle2,
  Calendar,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  Share2,
  Heart,
  MessageCircle,
  ExternalLink,
  RefreshCw,
  Search,
  Filter,
  BarChart3,
  Play,
  Clock,
  Sparkles,
  Info,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  format,
  subDays,
  isWithinInterval,
  eachDayOfInterval,
  isSameDay,
} from 'date-fns';
import {
  parseDateSafe,
  formatDateFullSafe,
  formatTimeSafe,
} from '@/lib/dateUtils';
import {
  computeDateRangeIntervals,
  DateRangePreset,
  toYmdString,
} from '@/lib/analyticsDateRange';
import { AnalyticsDateRangePicker } from './AnalyticsDateRangePicker';
import { PostPlatformCaptionsView } from './PostPlatformCaptionsView';

interface InsightsViewProps {
  posts: Post[];
  accounts: SocialAccount[];
  workspaceId?: string;
  initialSelectedAccountId?: string;
  onRefreshData?: () => Promise<void> | void;
  onPostsUpdated?: (updated: Post[]) => void;
  onSelectPost?: (post: Post) => void;
}

type DateRangeFilter = DateRangePreset;
type ChartMetricType = 'views' | 'engagement' | 'posts';
type TableSortType = 'recent' | 'top' | 'views' | 'engagement';

function formatRelativeTime(date: Date | null): string {
  if (!date) return 'never';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

const MediaThumbnail: React.FC<{
  media?: any;
  post?: Post;
  className?: string;
}> = ({ media, post, className = 'w-10 h-10' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (!media) {
    return (
      <div className={`${className} rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-400 shrink-0`}>
        <span className="text-[10px] font-bold">TXT</span>
      </div>
    );
  }

  // Detect video by type, extension, or filename
  const isVideo =
    media.type === 'video' ||
    /\.(mp4|webm|mov|m4v|avi|mkv)($|\?)/i.test(media.url || '') ||
    /\.(mp4|webm|mov|m4v|avi|mkv)$/i.test(media.name || '');

  // YouTube high-res thumbnail fallback if published to YouTube
  let ytThumb: string | null = null;
  if (post?.results) {
    for (const r of Object.values(post.results)) {
      if (r?.platform === 'youtube' && r.externalPostId && /^[a-zA-Z0-9_-]{11}$/.test(r.externalPostId)) {
        ytThumb = `https://img.youtube.com/vi/${r.externalPostId}/hqdefault.jpg`;
        break;
      }
    }
  }

  // An image thumbnail is valid only if it does NOT point to a video file
  const hasRealImageThumb =
    Boolean(media.thumbnailUrl) &&
    !/\.(mp4|webm|mov|m4v|avi|mkv)($|\?)/i.test(media.thumbnailUrl || '');

  const imageSrc = ytThumb || (hasRealImageThumb ? media.thumbnailUrl : (!isVideo ? media.url : null));

  return (
    <div className={`${className} rounded-lg overflow-hidden shrink-0 bg-gray-950 border border-gray-200 relative`}>
      {isVideo ? (
        <div className="w-full h-full relative flex items-center justify-center bg-gray-950">
          {imageSrc && !imgFailed ? (
            <img
              src={imageSrc}
              alt={media.name || 'Video cover'}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <video
              src={`${media.url}#t=0.001`}
              preload="metadata"
              muted
              playsInline
              className="w-full h-full object-cover pointer-events-none"
            />
          )}
          {/* Video play overlay indicator */}
          <div className="absolute inset-0 bg-black/25 flex items-center justify-center pointer-events-none">
            <div className="w-4 h-4 rounded-full bg-black/60 flex items-center justify-center shadow-xs">
              <Play className="w-2 h-2 text-white fill-white ml-0.5" />
            </div>
          </div>
        </div>
      ) : imgFailed ? (
        <div className="w-full h-full flex items-center justify-center bg-gray-100 text-gray-400">
          <span className="text-[10px] font-semibold">IMG</span>
        </div>
      ) : (
        <img
          src={media.thumbnailUrl || media.url}
          alt={media.name || 'Post image'}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      )}
    </div>
  );
};

export const InsightsView: React.FC<InsightsViewProps> = ({
  posts,
  accounts,
  workspaceId,
  initialSelectedAccountId = 'all',
  onRefreshData,
  onPostsUpdated,
  onSelectPost,
}) => {
  // Account selection state ('all' or specific accountId)
  const [selectedAccountId, setSelectedAccountId] = useState<string>(initialSelectedAccountId);

  useEffect(() => {
    if (initialSelectedAccountId) {
      setSelectedAccountId(initialSelectedAccountId);
    }
  }, [initialSelectedAccountId]);

  // Date Range filter states
  const [dateRange, setDateRange] = useState<DateRangeFilter>('30d');
  const [customStartDate, setCustomStartDate] = useState<string>(() =>
    toYmdString(subDays(new Date(), 29))
  );
  const [customEndDate, setCustomEndDate] = useState<string>(() =>
    toYmdString(new Date())
  );

  // Chart Metric state
  const [chartMetric, setChartMetric] = useState<ChartMetricType>('views');
  const [hoveredChartPoint, setHoveredChartPoint] = useState<any | null>(null);

  // Table states — default to Most Recent so latest published posts always appear first
  const [tableSearch, setTableSearch] = useState<string>('');
  const [tableSort, setTableSort] = useState<TableSortType>('recent');
  const [inspectedPost, setInspectedPost] = useState<Post | null>(null);

  // Refresh states
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(new Date());
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const inspectedModalRef = useRef<HTMLDivElement>(null);
  useClickOutside(inspectedModalRef, () => setInspectedPost(null), {
    enabled: inspectedPost !== null,
  });

  // Filter connected accounts only
  const connectedAccounts = useMemo(() => {
    return accounts.filter((a) => a.status === 'connected' || !a.status);
  }, [accounts]);

  // Determine current & matched comparison intervals safely (all presets & custom ranges)
  const { currentInterval, previousInterval, dayCount } = useMemo(() => {
    return computeDateRangeIntervals({
      preset: dateRange,
      customStartDate,
      customEndDate,
    });
  }, [dateRange, customStartDate, customEndDate]);

  // Filter published posts based on selected account and date interval
  const publishedPosts = useMemo(() => {
    return posts.filter((p) => {
      if (p.status !== 'published') return false;

      // Filter by account if specific account selected
      if (selectedAccountId !== 'all') {
        const matchesTarget = (p.targetAccountIds || []).includes(selectedAccountId);
        const matchesResults = p.results && Object.keys(p.results).includes(selectedAccountId);
        if (!matchesTarget && !matchesResults) return false;
      }

      const postDate = parseDateSafe(p.publishedAt || p.scheduledFor || p.createdAt);
      if (!postDate) return false;

      return isWithinInterval(postDate, {
        start: currentInterval.start,
        end: currentInterval.end,
      });
    });
  }, [posts, selectedAccountId, currentInterval]);

  // Posts in the previous interval for trend comparisons
  const previousPeriodPosts = useMemo(() => {
    return posts.filter((p) => {
      if (p.status !== 'published') return false;

      if (selectedAccountId !== 'all') {
        const matchesTarget = (p.targetAccountIds || []).includes(selectedAccountId);
        const matchesResults = p.results && Object.keys(p.results).includes(selectedAccountId);
        if (!matchesTarget && !matchesResults) return false;
      }

      const postDate = parseDateSafe(p.publishedAt || p.scheduledFor || p.createdAt);
      if (!postDate) return false;

      return isWithinInterval(postDate, {
        start: previousInterval.start,
        end: previousInterval.end,
      });
    });
  }, [posts, selectedAccountId, previousInterval]);

  // Calculate Real Aggregated Metrics
  const currentMetrics = useMemo(() => {
    let totalViews = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;
    let hasViews = false;
    let hasLikes = false;
    let hasComments = false;
    let hasShares = false;

    publishedPosts.forEach((post) => {
      const resultsEntries = post.results ? Object.entries(post.results) : [];

      resultsEntries.forEach(([accId, res]) => {
        if (selectedAccountId !== 'all' && accId !== selectedAccountId) {
          return;
        }

        const metrics = res.analytics || (post.analytics ? post.analytics[accId] : undefined);
        if (metrics) {
          if (typeof metrics.views === 'number') {
            totalViews += metrics.views;
            hasViews = true;
          }
          if (typeof metrics.likes === 'number') {
            totalLikes += metrics.likes;
            hasLikes = true;
          }
          if (typeof metrics.comments === 'number') {
            totalComments += metrics.comments;
            hasComments = true;
          }
          if (typeof metrics.shares === 'number') {
            totalShares += metrics.shares;
            hasShares = true;
          }
        }
      });
    });

    const totalInteractions = totalLikes + totalComments + totalShares;
    const engagementRate = hasViews && totalViews > 0
      ? ((totalInteractions / totalViews) * 100)
      : null;

    return {
      postCount: publishedPosts.length,
      views: hasViews ? totalViews : null,
      likes: hasLikes ? totalLikes : 0,
      comments: hasComments ? totalComments : 0,
      shares: hasShares ? totalShares : 0,
      totalInteractions,
      engagementRate,
    };
  }, [publishedPosts, selectedAccountId]);

  // Calculate Previous Period Metrics for Trends
  const previousMetrics = useMemo(() => {
    let totalViews = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;
    let hasViews = false;

    previousPeriodPosts.forEach((post) => {
      const resultsEntries = post.results ? Object.entries(post.results) : [];

      resultsEntries.forEach(([accId, res]) => {
        if (selectedAccountId !== 'all' && accId !== selectedAccountId) return;
        const metrics = res.analytics || (post.analytics ? post.analytics[accId] : undefined);
        if (metrics) {
          if (typeof metrics.views === 'number') {
            totalViews += metrics.views;
            hasViews = true;
          }
          if (typeof metrics.likes === 'number') totalLikes += metrics.likes;
          if (typeof metrics.comments === 'number') totalComments += metrics.comments;
          if (typeof metrics.shares === 'number') totalShares += metrics.shares;
        }
      });
    });

    return {
      postCount: previousPeriodPosts.length,
      views: hasViews ? totalViews : null,
      interactions: totalLikes + totalComments + totalShares,
    };
  }, [previousPeriodPosts, selectedAccountId]);

  // Calculate Percentage Change
  const getChangePercent = (current: number | null, prev: number | null) => {
    if (current === null || prev === null || prev === 0) return null;
    const change = ((current - prev) / prev) * 100;
    return Math.round(change * 10) / 10;
  };

  const viewsChange = getChangePercent(currentMetrics.views, previousMetrics.views);
  const postsChange = getChangePercent(currentMetrics.postCount, previousMetrics.postCount);
  const interactionsChange = getChangePercent(
    currentMetrics.totalInteractions,
    previousMetrics.interactions
  );

  // Generate Daily Trend Data for Chart
  const dailyChartData = useMemo(() => {
    const days = eachDayOfInterval({
      start: currentInterval.start,
      end: currentInterval.end,
    });

    return days.map((day) => {
      let dayViews = 0;
      let dayLikes = 0;
      let dayComments = 0;
      let dayShares = 0;
      let dayPostCount = 0;
      let dayHasViews = false;

      publishedPosts.forEach((post) => {
        const postDate = parseDateSafe(post.publishedAt || post.scheduledFor || post.createdAt);
        if (!postDate || !isSameDay(postDate, day)) return;

        dayPostCount++;
        const resultsEntries = post.results ? Object.entries(post.results) : [];

        resultsEntries.forEach(([accId, res]) => {
          if (selectedAccountId !== 'all' && accId !== selectedAccountId) return;
          const metrics = res.analytics || (post.analytics ? post.analytics[accId] : undefined);
          if (metrics) {
            if (typeof metrics.views === 'number') {
              dayViews += metrics.views;
              dayHasViews = true;
            }
            if (typeof metrics.likes === 'number') dayLikes += metrics.likes;
            if (typeof metrics.comments === 'number') dayComments += metrics.comments;
            if (typeof metrics.shares === 'number') dayShares += metrics.shares;
          }
        });
      });

      return {
        dateStr: format(day, 'MMM d'),
        fullDateStr: format(day, 'MMMM d, yyyy'),
        views: dayViews,
        likes: dayLikes,
        comments: dayComments,
        shares: dayShares,
        engagement: dayLikes + dayComments + dayShares,
        posts: dayPostCount,
        hasViews: dayHasViews,
      };
    });
  }, [currentInterval, publishedPosts, selectedAccountId]);

  // Refresh Analytics Directly from Official Platform APIs & Supabase
  const handleRefreshAnalytics = async () => {
    setIsRefreshing(true);
    setRefreshError(null);

    try {
      if (onRefreshData) {
        await onRefreshData();
      }

      const res = await fetch('/api/analytics/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: workspaceId || undefined,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setLastRefreshedAt(new Date());
        if (onPostsUpdated && data.refreshedPosts && Array.isArray(data.refreshedPosts)) {
          onPostsUpdated(data.refreshedPosts);
        }
      } else {
        setRefreshError(data.error || 'Failed to refresh analytics from platform APIs');
      }
    } catch (err: any) {
      setRefreshError(err?.message || 'Network error refreshing analytics');
    } finally {
      setIsRefreshing(false);
    }
  };

  // Background auto-refresh: trigger sync on mount and periodically every 5 minutes
  useEffect(() => {
    const timer = setTimeout(() => {
      handleRefreshAnalytics();
    }, 1500);

    const interval = setInterval(() => {
      handleRefreshAnalytics();
    }, 5 * 60 * 1000);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, []);

  // Sort and Filter Table Posts (precomputing metrics & timestamps for deterministic sorting)
  const sortedTablePosts = useMemo(() => {
    let list = [...publishedPosts];

    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase();
      list = list.filter((p) => p.content.toLowerCase().includes(q));
    }

    const metricsById = new Map<string, { views: number; engagement: number; rate: number; time: number }>();
    for (const post of list) {
      let v = 0;
      let eng = 0;
      const res = post.results ? Object.entries(post.results) : [];
      for (const [accId, r] of res) {
        if (selectedAccountId !== 'all' && accId !== selectedAccountId) continue;
        const m = r.analytics || (post.analytics ? post.analytics[accId] : undefined);
        if (m) {
          if (typeof m.views === 'number') v += m.views;
          if (typeof m.likes === 'number') eng += m.likes;
          if (typeof m.comments === 'number') eng += m.comments;
          if (typeof m.shares === 'number') eng += m.shares;
        }
      }
      const rate = v > 0 ? (eng / v) * 100 : eng;
      const time = parseDateSafe(post.publishedAt || post.scheduledFor || post.createdAt)?.getTime() || 0;
      metricsById.set(post.id, { views: v, engagement: eng, rate, time });
    }

    list.sort((a, b) => {
      const mA = metricsById.get(a.id)!;
      const mB = metricsById.get(b.id)!;

      if (tableSort === 'views') {
        const diff = mB.views - mA.views;
        if (diff !== 0) return diff;
      } else if (tableSort === 'engagement') {
        const diff = mB.engagement - mA.engagement;
        if (diff !== 0) return diff;
      } else if (tableSort === 'top') {
        const rateDiff = mB.rate - mA.rate;
        if (rateDiff !== 0) return rateDiff;
        const engDiff = mB.engagement - mA.engagement;
        if (engDiff !== 0) return engDiff;
      }

      // Always default / break ties with most recent post first
      return mB.time - mA.time;
    });

    return list;
  }, [publishedPosts, tableSearch, tableSort, selectedAccountId]);

  // Selected Account details
  const activeAccount = useMemo(() => {
    if (selectedAccountId === 'all') return null;
    return accounts.find((a) => a.id === selectedAccountId);
  }, [selectedAccountId, accounts]);

  return (
    <div className="p-3 sm:p-6 md:p-8 max-w-[1680px] mx-auto font-sans space-y-6 w-full overflow-x-clip">
      {/* Top Header: Title, Real Time Indicator & Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#CAE6D1]/65 border border-[#A4CEB0] flex items-center justify-center text-[#386646] shadow-2xs shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl md:text-2xl font-bold text-gray-900 tracking-tight truncate">
                Insights &amp; Performance
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Official API metrics verified across connected channels. Zero mock data.
              </p>
            </div>
          </div>
        </div>

        {/* Right Side: Refresh Button & Last Updated Time */}
        <div className="flex items-center justify-between sm:justify-end space-x-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-100">
          <div className="text-left sm:text-right">
            <span className="text-[11px] font-medium text-gray-400 block">Last Synced</span>
            <span className="text-xs font-semibold text-gray-700">
              {formatRelativeTime(lastRefreshedAt)}
            </span>
          </div>

          <button
            onClick={handleRefreshAnalytics}
            disabled={isRefreshing}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-gray-900 hover:bg-black text-white transition-all shadow-xs flex items-center space-x-2 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#CAE6D1]' : ''}`} />
            <span>{isRefreshing ? 'Fetching...' : 'Refresh Insights'}</span>
          </button>
        </div>
      </div>

      {refreshError && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{refreshError}</span>
        </div>
      )}

      {/* Account Selection Tabs (All Channels vs Specific Connected Accounts) */}
      <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          onClick={() => setSelectedAccountId('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 flex items-center space-x-2 cursor-pointer ${
            selectedAccountId === 'all'
              ? 'bg-[#CAE6D1] text-[#182B1E] shadow-xs'
              : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>All Channels ({connectedAccounts.length})</span>
        </button>

        {connectedAccounts.map((account) => {
          const isSelected = selectedAccountId === account.id;
          return (
            <button
              key={account.id}
              onClick={() => setSelectedAccountId(account.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 flex items-center space-x-2 cursor-pointer ${
                isSelected
                  ? 'bg-[#CAE6D1] text-[#182B1E] shadow-xs'
                  : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
              }`}
            >
              <PlatformLogo platform={account.platform} className="w-3.5 h-3.5" />
              <span className="truncate max-w-[140px]">{account.displayName || account.username}</span>
            </button>
          );
        })}
      </div>

      {/* Active Account Connection Health Banner */}
      {activeAccount && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center shrink-0">
              <PlatformLogo platform={activeAccount.platform} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <span className="font-bold text-gray-900 text-sm truncate">
                  {activeAccount.displayName || activeAccount.username}
                </span>
                <span className="text-[10px] bg-[#CAE6D1] text-[#182B1E] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0">
                  Live &amp; Connected
                </span>
              </div>
              <p className="text-gray-500 text-xs mt-0.5">
                Official {activeAccount.platform.toUpperCase()} Integration • Direct API Metrics Active
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2 text-xs text-gray-500 font-medium ml-auto sm:ml-0">
            <CheckCircle2 className="w-4 h-4 text-[#386646] shrink-0" />
            <span>Automatic Sync Active</span>
          </div>
        </div>
      )}

      {/* Date Range Filter Bar & Interactive Dual-Month Range Calendar */}
      <AnalyticsDateRangePicker
        preset={dateRange}
        startDate={currentInterval.start}
        endDate={currentInterval.end}
        dayCount={dayCount}
        onSelectPreset={(nextPreset) => setDateRange(nextPreset)}
        onApplyCustomRange={(startYmd, endYmd) => {
          setCustomStartDate(startYmd);
          setCustomEndDate(endYmd);
          setDateRange('custom');
        }}
      />

      {/* SUMMARY KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Posts Published */}
        <div className="bg-white border border-gray-200/90 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-gray-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Posts Published</span>
            <CheckCircle2 className="w-4 h-4 text-[#386646]" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900">
            {currentMetrics.postCount}
          </div>
          <div className="text-xs text-gray-500 flex items-center justify-between pt-1 border-t border-gray-100">
            <span>In selected window</span>
            {postsChange !== null && (
              <span
                className={`font-semibold flex items-center space-x-0.5 ${
                  postsChange >= 0 ? 'text-[#386646]' : 'text-rose-600'
                }`}
              >
                {postsChange >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                <span>{Math.abs(postsChange)}%</span>
              </span>
            )}
          </div>
        </div>

        {/* Card 2: Total Views */}
        <div className="bg-white border border-gray-200/90 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-gray-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Views / Reach</span>
            <Eye className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900">
            {currentMetrics.views !== null ? currentMetrics.views.toLocaleString() : 'Not available'}
          </div>
          <div className="text-xs text-gray-500 flex items-center justify-between pt-1 border-t border-gray-100">
            <span>Verified impressions</span>
            {viewsChange !== null && (
              <span
                className={`font-semibold flex items-center space-x-0.5 ${
                  viewsChange >= 0 ? 'text-[#386646]' : 'text-rose-600'
                }`}
              >
                {viewsChange >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                <span>{Math.abs(viewsChange)}%</span>
              </span>
            )}
          </div>
        </div>

        {/* Card 3: Total Reactions & Engagements */}
        <div className="bg-white border border-gray-200/90 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-gray-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Engagements</span>
            <Heart className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900">
            {currentMetrics.totalInteractions.toLocaleString()}
          </div>
          <div className="text-xs text-gray-500 flex items-center justify-between pt-1 border-t border-gray-100">
            <span>Likes + Comments + Shares</span>
            {interactionsChange !== null && (
              <span
                className={`font-semibold flex items-center space-x-0.5 ${
                  interactionsChange >= 0 ? 'text-[#386646]' : 'text-rose-600'
                }`}
              >
                {interactionsChange >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                <span>{Math.abs(interactionsChange)}%</span>
              </span>
            )}
          </div>
        </div>

        {/* Card 4: Engagement Rate */}
        <div className="bg-white border border-gray-200/90 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-gray-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Engagement Rate</span>
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-gray-900">
            {currentMetrics.engagementRate !== null
              ? `${currentMetrics.engagementRate.toFixed(2)}%`
              : currentMetrics.totalInteractions > 0
              ? `${currentMetrics.totalInteractions} interactions`
              : '0.00%'}
          </div>
          <div className="text-xs text-gray-500 flex items-center justify-between pt-1 border-t border-gray-100">
            <span>Per viewed audience</span>
            <span className="text-[#386646] font-semibold">Active</span>
          </div>
        </div>
      </div>

      {/* PERFORMANCE CHART OVER TIME (Interactive SVG Chart) */}
      <div className="bg-white border border-gray-200/90 rounded-2xl p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-gray-900">Performance Over Time</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Daily trajectory of verified performance metrics
            </p>
          </div>

          {/* Metric Selector for Chart */}
          <div className="flex flex-wrap items-center gap-1 bg-gray-100 p-1 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setChartMetric('views')}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                chartMetric === 'views'
                  ? 'bg-white text-gray-900 shadow-2xs font-bold'
                  : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              Views / Reach
            </button>
            <button
              onClick={() => setChartMetric('engagement')}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                chartMetric === 'engagement'
                  ? 'bg-white text-gray-900 shadow-2xs font-bold'
                  : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              Engagements
            </button>
            <button
              onClick={() => setChartMetric('posts')}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                chartMetric === 'posts'
                  ? 'bg-white text-gray-900 shadow-2xs font-bold'
                  : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              Posts
            </button>
          </div>
        </div>

        {/* SVG Chart Area */}
        <div className="relative h-64 w-full" onMouseLeave={() => setHoveredChartPoint(null)}>
          {dailyChartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-gray-400">
              No data available for this range.
            </div>
          ) : (() => {
            const values = dailyChartData.map((d) =>
              chartMetric === 'views' ? d.views : chartMetric === 'engagement' ? d.engagement : d.posts
            );
            const maxVal = Math.max(1, ...values);
            const width = 800;
            const height = 228;
            const paddingX = 44;
            const paddingTop = 18;
            const paddingBottom = 28;
            const plotHeight = height - paddingTop - paddingBottom;
            const baselineY = height - paddingBottom;
            const isSingleDay = dailyChartData.length === 1;

            const points = dailyChartData.map((d, idx) => {
              const val = chartMetric === 'views' ? d.views : chartMetric === 'engagement' ? d.engagement : d.posts;
              const x = isSingleDay
                ? width / 2
                : paddingX + (idx / (dailyChartData.length - 1)) * (width - 2 * paddingX);
              const y = baselineY - (val / maxVal) * plotHeight;
              return { x, y, data: d, value: val };
            });

            const pathD = points.reduce((acc, p, idx) => {
              return idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`;
            }, '');

            const areaD = !isSingleDay
              ? `${pathD} L ${points[points.length - 1].x} ${baselineY} L ${points[0].x} ${baselineY} Z`
              : '';

            // Pick up to 6 evenly spaced X-axis date ticks
            const maxTicks = Math.min(6, points.length);
            const tickIndices = new Set<number>();
            if (isSingleDay) {
              tickIndices.add(0);
            } else {
              for (let i = 0; i < maxTicks; i++) {
                tickIndices.add(Math.round((i / Math.max(1, maxTicks - 1)) * (points.length - 1)));
              }
            }

            const stepW = isSingleDay
              ? width - 2 * paddingX
              : (width - 2 * paddingX) / Math.max(1, points.length - 1);

            return (
              <div className="w-full h-full relative">
                <svg
                  viewBox={`0 0 ${width} ${height}`}
                  className="w-full h-full overflow-visible"
                  preserveAspectRatio="none"
                >
                  <defs>
                    <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#CAE6D1" stopOpacity="0.4" />
                      <stop offset="100%" stopColor="#CAE6D1" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Grid lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
                    const y = baselineY - pct * plotHeight;
                    const labelVal = Math.round(pct * maxVal);
                    return (
                      <g key={pct}>
                        <line
                          x1={paddingX}
                          y1={y}
                          x2={width - paddingX}
                          y2={y}
                          stroke="#f3f4f6"
                          strokeWidth="1"
                        />
                        <text
                          x={paddingX - 10}
                          y={y + 3}
                          textAnchor="end"
                          fontSize="9"
                          fill="#9ca3af"
                        >
                          {labelVal.toLocaleString()}
                        </text>
                      </g>
                    );
                  })}

                  {/* Multi-day area & line vs centered single-day pillar (e.g. Month to Date on the 1st) */}
                  {isSingleDay ? (
                    <g>
                      <line
                        x1={points[0].x}
                        y1={paddingTop}
                        x2={points[0].x}
                        y2={baselineY}
                        stroke="#E5E7EB"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <rect
                        x={points[0].x - 22}
                        y={points[0].y}
                        width={44}
                        height={Math.max(4, baselineY - points[0].y)}
                        rx={8}
                        fill="url(#chartGradient)"
                        stroke="#7AAE8A"
                        strokeWidth="1.5"
                      />
                    </g>
                  ) : (
                    <>
                      <path d={areaD} fill="url(#chartGradient)" />
                      <path d={pathD} fill="none" stroke="#386646" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    </>
                  )}

                  {/* X-axis date labels */}
                  {points.map((p, idx) =>
                    tickIndices.has(idx) ? (
                      <text
                        key={`tick-${idx}`}
                        x={p.x}
                        y={height - 6}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#9ca3af"
                      >
                        {p.data.dateStr}
                      </text>
                    ) : null
                  )}

                  {/* Data points + wide hover columns */}
                  {points.map((p, idx) => (
                    <g key={idx}>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={hoveredChartPoint?.fullDateStr === p.data.fullDateStr ? 5.5 : isSingleDay ? 5 : 3}
                        className="pointer-events-none transition-all fill-[#386646] stroke-[#CAE6D1] stroke-2"
                      />
                      <rect
                        x={Math.max(paddingX - 8, p.x - stepW / 2)}
                        y={paddingTop}
                        width={Math.max(16, stepW)}
                        height={plotHeight}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredChartPoint(p.data)}
                      />
                    </g>
                  ))}
                </svg>

                {/* Hover Tooltip Card */}
                {hoveredChartPoint && (
                  <div className="absolute top-2 right-4 bg-gray-900 text-white rounded-xl p-3 shadow-xl text-xs space-y-1.5 z-20 pointer-events-none">
                    <div className="font-bold text-gray-200 border-b border-gray-800 pb-1">
                      {hoveredChartPoint.fullDateStr}
                    </div>
                    <div className="space-y-0.5 text-[11px]">
                      <div className="flex items-center justify-between space-x-3">
                        <span className="text-gray-400">Views:</span>
                        <span className="font-bold">{hoveredChartPoint.views.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between space-x-3">
                        <span className="text-gray-400">Likes:</span>
                        <span className="font-bold">{hoveredChartPoint.likes.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between space-x-3">
                        <span className="text-gray-400">Comments:</span>
                        <span className="font-bold">{hoveredChartPoint.comments.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between space-x-3">
                        <span className="text-gray-400">Posts Dispatched:</span>
                        <span className="font-bold text-[#CAE6D1]">{hoveredChartPoint.posts}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* POST PERFORMANCE TABLE */}
      <div className="bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
        {/* Table Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-gray-900">Post Performance Table</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Verified metric breakdowns across published posts
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            {/* Search Input */}
            <div className="relative flex-1 sm:w-48">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search caption..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-gray-200 text-gray-800 focus:outline-hidden focus:border-[#5A916B] w-full"
              />
            </div>

            {/* Sort Dropdown */}
            <select
              value={tableSort}
              onChange={(e) => setTableSort(e.target.value as TableSortType)}
              className="px-3 py-1.5 text-xs font-semibold text-gray-700 border border-gray-200 rounded-xl bg-gray-50 focus:outline-hidden focus:border-[#5A916B] cursor-pointer"
            >
              <option value="recent">Most Recent</option>
              <option value="top">Top Performing</option>
              <option value="views">Most Views</option>
              <option value="engagement">Most Engagement</option>
            </select>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
          <table className="w-full text-left text-xs min-w-[760px]">
            <thead>
              <tr className="border-b border-gray-100 text-gray-400 uppercase font-semibold text-[11px]">
                <th className="pb-3 pl-2">Post</th>
                <th className="pb-3">Platform</th>
                <th className="pb-3">Published At</th>
                <th className="pb-3 text-right">Views</th>
                <th className="pb-3 text-right">Likes</th>
                <th className="pb-3 text-right">Comments</th>
                <th className="pb-3 text-right">Shares</th>
                <th className="pb-3 text-right">Eng. Rate</th>
                <th className="pb-3 text-right pr-2">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sortedTablePosts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-gray-400">
                    No published posts found in the selected date interval.
                  </td>
                </tr>
              ) : (
                sortedTablePosts.map((post) => {
                  const media = post.media && post.media.length > 0 ? post.media[0] : null;
                  const resultsEntries = post.results ? Object.entries(post.results) : [];

                  let postViews: number | null = null;
                  let likes: number | null = null;
                  let comments: number | null = null;
                  let shares: number | null = null;
                  let hasAnyMetrics = false;
                  let fetchStatus: string = 'success';
                  let errorMessage: string | null = null;

                  for (const [accId, r] of resultsEntries) {
                    if (selectedAccountId !== 'all' && accId !== selectedAccountId) continue;
                    const m = r.analytics || (post.analytics ? post.analytics[accId] : undefined);
                    if (m) {
                      hasAnyMetrics = true;
                      if (m.fetchStatus && m.fetchStatus !== 'success') {
                        fetchStatus = m.fetchStatus;
                        errorMessage = m.errorMessage || null;
                      }
                      if (typeof m.views === 'number') {
                        postViews = (postViews ?? 0) + m.views;
                      }
                      if (typeof m.likes === 'number') {
                        likes = (likes ?? 0) + m.likes;
                      }
                      if (typeof m.comments === 'number') {
                        comments = (comments ?? 0) + m.comments;
                      }
                      if (typeof m.shares === 'number') {
                        shares = (shares ?? 0) + m.shares;
                      }
                    }
                  }

                  const totalInteractions = (likes ?? 0) + (comments ?? 0) + (shares ?? 0);
                  const rate = postViews && postViews > 0 ? (totalInteractions / postViews) * 100 : null;

                  const targetAccounts = accounts.filter((a) => (post.targetAccountIds || []).includes(a.id));
                  const primaryAcc = targetAccounts[0];

                  return (
                    <tr
                      key={post.id}
                      className="hover:bg-gray-50/60 transition-colors cursor-pointer group"
                      onClick={() => setInspectedPost(post)}
                    >
                      {/* Post Thumbnail & Caption */}
                      <td className="py-3 pl-2">
                        <div className="flex items-center space-x-3 max-w-xs">
                          <MediaThumbnail media={media} post={post} className="w-10 h-10" />

                          <span className="line-clamp-2 text-xs font-medium text-gray-800 leading-snug">
                            {post.content || '(Media Post)'}
                          </span>
                        </div>
                      </td>

                      {/* Platform */}
                      <td className="py-3">
                        {activeAccount ? (
                          <div className="flex items-center space-x-1.5">
                            <PlatformLogo platform={activeAccount.platform} className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-semibold text-gray-700 capitalize truncate max-w-[140px]">
                              {activeAccount.displayName || activeAccount.username}
                            </span>
                          </div>
                        ) : targetAccounts.length > 1 ? (
                          <div className="flex items-center space-x-1 flex-wrap gap-y-1">
                            {targetAccounts.map((acc) => (
                              <span
                                key={acc.id}
                                className="inline-flex items-center space-x-1 bg-gray-100 hover:bg-gray-200/80 px-2 py-0.5 rounded-md text-[11px] font-medium text-gray-700 transition-colors"
                                title={acc.displayName || acc.username}
                              >
                                <PlatformLogo platform={acc.platform} className="w-3 h-3" />
                                <span className="capitalize">{acc.platform}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="flex items-center space-x-1.5">
                            <PlatformLogo platform={primaryAcc?.platform || 'facebook'} className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-semibold text-gray-700 capitalize truncate max-w-[140px]">
                              {primaryAcc?.displayName || primaryAcc?.username || 'Channel'}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Published At */}
                      <td className="py-3 text-gray-500 whitespace-nowrap">
                        <div className="font-medium text-gray-700">
                          {formatDateFullSafe(post.publishedAt || post.scheduledFor || post.createdAt)}
                        </div>
                        <div className="text-[11px] text-gray-400">
                          {formatTimeSafe(post.publishedAt || post.scheduledFor || post.createdAt)}
                        </div>
                      </td>

                      {/* Views */}
                      <td className="py-3 text-right font-medium text-gray-900">
                        {postViews !== null ? (
                          postViews.toLocaleString()
                        ) : !hasAnyMetrics ? (
                          <span className="text-gray-400 italic">Sync pending</span>
                        ) : fetchStatus === 'permission_error' ? (
                          <span className="text-amber-600 text-[11px] font-semibold" title={errorMessage || 'Permission needed'}>Permission needed</span>
                        ) : (
                          <span className="text-gray-400">Not available</span>
                        )}
                      </td>

                      {/* Likes */}
                      <td className="py-3 text-right font-medium text-gray-900">
                        {likes !== null ? (
                          likes.toLocaleString()
                        ) : !hasAnyMetrics ? (
                          <span className="text-gray-400">—</span>
                        ) : (
                          <span className="text-gray-400">Not available</span>
                        )}
                      </td>

                      {/* Comments */}
                      <td className="py-3 text-right font-medium text-gray-900">
                        {comments !== null ? (
                          comments.toLocaleString()
                        ) : !hasAnyMetrics ? (
                          <span className="text-gray-400">—</span>
                        ) : (
                          <span className="text-gray-400">Not available</span>
                        )}
                      </td>

                      {/* Shares */}
                      <td className="py-3 text-right font-medium text-gray-900">
                        {shares !== null ? (
                          shares.toLocaleString()
                        ) : !hasAnyMetrics ? (
                          <span className="text-gray-400">—</span>
                        ) : (
                          <span className="text-gray-400">Not available</span>
                        )}
                      </td>

                      {/* Engagement Rate */}
                      <td className="py-3 text-right font-semibold text-[#1F3A28]">
                        {rate !== null ? `${rate.toFixed(2)}%` : totalInteractions > 0 ? `${totalInteractions} actions` : '—'}
                      </td>

                      {/* Action */}
                      <td className="py-3 text-right pr-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedPost(post);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-gray-200 hover:border-[#6FA581] hover:bg-[#CAE6D1]/65 text-gray-700 hover:text-[#182B1E] text-[11px] font-semibold transition-all cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* INSPECT POST DETAILS MODAL */}
      {inspectedPost && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            ref={inspectedModalRef}
            className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-gray-200 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-[#182B1E] bg-[#CAE6D1] px-2.5 py-0.5 rounded-full">
                  PUBLISHED
                </span>
                <span className="text-xs text-gray-500">
                  {formatDateFullSafe(inspectedPost.publishedAt || inspectedPost.createdAt)}
                </span>
              </div>
              <button
                onClick={() => setInspectedPost(null)}
                className="p-1 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Media Asset Preview */}
            {inspectedPost.media && inspectedPost.media.length > 0 && (() => {
              const med = inspectedPost.media[0];
              const isVid = med.type === 'video' || /\.(mp4|webm|mov|m4v|avi|mkv)($|\?)/i.test(med.url || '');
              return (
                <div className="w-full h-56 rounded-xl overflow-hidden bg-black relative border border-gray-100">
                  {isVid ? (
                    <video
                      src={med.url}
                      controls
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={med.url}
                      alt="Post media preview"
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
              );
            })()}

            {/* Platform-Specific Captions & AI Features */}
            <PostPlatformCaptionsView
              post={inspectedPost}
              accounts={accounts}
            />

            {/* Platform Analytics Breakdown */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                Platform Breakdown
              </span>
              <div className="space-y-2">
                {inspectedPost.results &&
                  Object.entries(inspectedPost.results).map(([accId, res]) => {
                    const acc = accounts.find((a) => a.id === accId);
                    const metrics = res.analytics || (inspectedPost.analytics ? inspectedPost.analytics[accId] : undefined);

                    return (
                      <div
                        key={accId}
                        className="p-3 rounded-xl border border-gray-200 bg-gray-50/70 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center space-x-2 font-bold text-gray-900">
                            <PlatformLogo platform={acc?.platform || (res.platform as any) || 'facebook'} className="w-3.5 h-3.5" />
                            <span>{acc?.displayName || res.accountName || 'Channel'}</span>
                          </div>
                          {res.externalPostUrl && (
                            <a
                              href={res.externalPostUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#386646] hover:text-[#182B1E] font-semibold flex items-center space-x-1"
                            >
                              <span>View live</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>

                        {metrics?.fetchStatus === 'permission_error' && (
                          <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800 font-medium">
                            ⚠️ {metrics.errorMessage || 'Account requires re-authentication or official API read permissions.'}
                          </div>
                        )}
                        {metrics?.fetchStatus === 'failed' && (
                          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-[11px] text-rose-800 font-medium">
                            ⚠️ {metrics.errorMessage || 'Sync attempt failed. Will retry on next sync.'}
                          </div>
                        )}

                        <div className="grid grid-cols-4 gap-2 pt-1 border-t border-gray-200/80 text-center text-xs">
                          <div>
                            <span className="text-[10px] text-gray-400 block">Views</span>
                            <span className="font-bold text-gray-800">
                              {metrics?.views !== null && metrics?.views !== undefined ? metrics.views.toLocaleString() : 'Not available'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-400 block">Likes</span>
                            <span className="font-bold text-gray-800">
                              {metrics?.likes !== null && metrics?.likes !== undefined ? metrics.likes.toLocaleString() : 'Not available'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-400 block">Comments</span>
                            <span className="font-bold text-gray-800">
                              {metrics?.comments !== null && metrics?.comments !== undefined ? metrics.comments.toLocaleString() : 'Not available'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-400 block">Shares</span>
                            <span className="font-bold text-gray-800">
                              {metrics?.shares !== null && metrics?.shares !== undefined ? metrics.shares.toLocaleString() : 'Not available'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="pt-2 border-t border-gray-100 flex justify-end">
              <button
                onClick={() => setInspectedPost(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-800 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
