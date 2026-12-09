'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AdminSidebar, AdminTab } from '@/components/admin/AdminSidebar';
import { AdminLoginGate } from '@/components/admin/AdminLoginGate';
import { OverviewView } from '@/components/admin/OverviewView';
import { UsersView } from '@/components/admin/UsersView';
import { BillingView } from '@/components/admin/BillingView';
import { DevicesView } from '@/components/admin/DevicesView';
import { ActivityLogsView } from '@/components/admin/ActivityLogsView';
import { SystemHealthView } from '@/components/admin/SystemHealthView';
import { SecuritySettingsView } from '@/components/admin/SecuritySettingsView';
import { FeedbackAdminView } from '@/components/admin/FeedbackAdminView';
import { GrowthTelemetryView, GrowthPreset } from '@/components/admin/GrowthTelemetryView';
import type { GrowthTelemetryPayload } from '@/app/api/admin/growth/route';
import { UserDetailModal } from '@/components/admin/UserDetailModal';
import { AdminOverviewStats, AdminCustomerProfile } from '@/lib/admin/service';
import { Loader2 } from 'lucide-react';

const VALID_ADMIN_TABS: AdminTab[] = [
  'overview',
  'growth',
  'users',
  'billing',
  'devices',
  'feedback',
  'activity',
  'system',
  'security',
];

const ADMIN_SHELL_CACHE_KEY = 'pb_admin_shell_cache_v1';
const TAB_STALE_MS = 30_000;
const SHELL_CACHE_MAX_AGE_MS = 90_000;

type BillingViewData = React.ComponentProps<typeof BillingView>['billingData'];
type DevicesViewData = React.ComponentProps<typeof DevicesView>['deviceData'];
type ActivityLogsData = React.ComponentProps<typeof ActivityLogsView>['logs'];
type SystemHealthData = React.ComponentProps<typeof SystemHealthView>['health'];

interface AdminShellCache {
  ts: number;
  overviewStats?: AdminOverviewStats | null;
  growthData?: GrowthTelemetryPayload | null;
  users?: AdminCustomerProfile[];
  usersTotal?: number;
  billingData?: BillingViewData;
  devicesData?: DevicesViewData;
  activityLogs?: ActivityLogsData;
  systemHealth?: SystemHealthData;
}

function readAdminShellCache(): AdminShellCache | null {
  try {
    const raw = sessionStorage.getItem(ADMIN_SHELL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminShellCache;
    if (!parsed?.ts || Date.now() - parsed.ts > SHELL_CACHE_MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function patchAdminShellCache(partial: Partial<AdminShellCache>) {
  try {
    const existing = readAdminShellCache() || { ts: Date.now() };
    sessionStorage.setItem(
      ADMIN_SHELL_CACHE_KEY,
      JSON.stringify({ ...existing, ...partial, ts: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export default function AdminPage() {
  // Auth state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [ownerEmail, setOwnerEmail] = useState<string>('planposter.team@gmail.com');

  // Navigation state with URL & localStorage persistence across page refresh
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab') as AdminTab;
      if (tab && VALID_ADMIN_TABS.includes(tab)) return tab;
      try {
        const stored = (sessionStorage.getItem('postingtube_admin_tab') ||
          localStorage.getItem('postingtube_admin_tab')) as AdminTab;
        if (stored && VALID_ADMIN_TABS.includes(stored)) return stored;
      } catch {
        // Ignore storage access errors
      }
    }
    return 'overview';
  });
  const [visitedTabs, setVisitedTabs] = useState<Set<AdminTab>>(() => new Set([activeTab]));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const handleAdminTabChange = useCallback((tab: AdminTab) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
    try {
      localStorage.setItem('postingtube_admin_tab', tab);
      sessionStorage.setItem('postingtube_admin_tab', tab);
    } catch {
      // Ignore storage access errors
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (tab === 'overview') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', tab);
      }
      window.history.pushState(null, '', url.pathname + (url.search ? url.search : ''));
    }
  }, []);

  // Browser history listener
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab') as AdminTab;
      const nextTab = tab && VALID_ADMIN_TABS.includes(tab) ? tab : 'overview';
      setActiveTab(nextTab);
      setVisitedTabs((prev) => {
        if (prev.has(nextTab)) return prev;
        const next = new Set(prev);
        next.add(nextTab);
        return next;
      });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Data states
  const [overviewStats, setOverviewStats] = useState<AdminOverviewStats | null>(null);
  const [isOverviewLoading, setIsOverviewLoading] = useState(false);

  // Users state
  const [users, setUsers] = useState<AdminCustomerProfile[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersPage, setUsersPage] = useState(1);
  const [isUsersLoading, setIsUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('search') || '';
    }
    return '';
  });
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [userPlanFilter, setUserPlanFilter] = useState('all');

  // Selected user profile for modal view across tabs
  const [selectedUserForModal, setSelectedUserForModal] = useState<AdminCustomerProfile | null>(null);

  const handleOpenUserProfile = useCallback(
    async (userEmailOrId: string) => {
      if (!userEmailOrId) return;
      const lower = userEmailOrId.toLowerCase();
      const found = users.find((u) => u.id === userEmailOrId || u.email.toLowerCase() === lower);
      if (found) {
        setSelectedUserForModal(found);
        return;
      }

      try {
        const res = await fetch(
          `/api/admin/users?search=${encodeURIComponent(userEmailOrId)}&limit=10`
        );
        const json = await res.json();
        if (json.success && Array.isArray(json.users) && json.users.length > 0) {
          const exact = (json.users as AdminCustomerProfile[]).find(
            (u) => u.id === userEmailOrId || u.email.toLowerCase() === lower
          );
          setSelectedUserForModal(exact || json.users[0]);
          return;
        }
      } catch (e) {
        console.warn('Lookup user profile error:', e);
      }

      const displayName = userEmailOrId.includes('@')
        ? userEmailOrId.split('@')[0]
        : 'Customer';

      setSelectedUserForModal({
        id: userEmailOrId,
        email: userEmailOrId.includes('@') ? userEmailOrId : `${userEmailOrId}@customer.com`,
        fullName: displayName,
        status: 'active',
        plan: 'free',
        billingCycle: 'monthly',
        paymentStatus: 'free',
        registeredAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        connectedAccountsCount: 0,
        connectedAccounts: [],
        postsCount: { total: 0, published: 0, scheduled: 0, drafts: 0, failed: 0 },
        recentPosts: [],
        billingHistory: [],
      });
    },
    [users]
  );

  // Billing state
  const [billingData, setBillingData] = useState<BillingViewData>(null);
  const [isBillingLoading, setIsBillingLoading] = useState(false);

  // Devices state
  const [devicesData, setDevicesData] = useState<DevicesViewData>(null);
  const [isDevicesLoading, setIsDevicesLoading] = useState(false);

  // Activity logs state
  const [activityLogs, setActivityLogs] = useState<ActivityLogsData>([]);
  const [isActivityLoading, setIsActivityLoading] = useState(false);
  const [activityEventFilter, setActivityEventFilter] = useState('all');
  const [activitySearch, setActivitySearch] = useState('');

  // System health state
  const [systemHealth, setSystemHealth] = useState<SystemHealthData>(null);
  const [isHealthLoading, setIsHealthLoading] = useState(false);

  // Growth & cohort telemetry state
  const [growthData, setGrowthData] = useState<GrowthTelemetryPayload | null>(null);
  const [isGrowthLoading, setIsGrowthLoading] = useState(false);
  const [growthPreset, setGrowthPreset] = useState<GrowthPreset>('all');
  const [growthCustomStart, setGrowthCustomStart] = useState<string>('');
  const [growthCustomEnd, setGrowthCustomEnd] = useState<string>('');
  const [growthAutoRefresh, setGrowthAutoRefresh] = useState<boolean>(true);

  const tabLastFetchedRef = useRef<Partial<Record<AdminTab, number>>>({});
  const prewarmStartedRef = useRef(false);
  const growthPresetRef = useRef<GrowthPreset>('all');
  const growthCustomStartRef = useRef<string>('');
  const growthCustomEndRef = useRef<string>('');
  const prevUsersFilterKeyRef = useRef(`${usersPage}|${userSearch}|${userStatusFilter}|${userPlanFilter}`);
  const prevActivityFilterKeyRef = useRef(`${activityEventFilter}|${activitySearch}`);

  // 1. Hydrate instant client cache & verify owner session upon initial mount
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const cached = readAdminShellCache();
      if (cached) {
        if (cached.overviewStats) setOverviewStats(cached.overviewStats);
        if (cached.growthData) {
          setGrowthData(cached.growthData);
          if (cached.growthData.window?.startDate) {
            growthCustomStartRef.current = cached.growthData.window.startDate;
            setGrowthCustomStart(cached.growthData.window.startDate);
          }
          if (cached.growthData.window?.endDate) {
            growthCustomEndRef.current = cached.growthData.window.endDate;
            setGrowthCustomEnd(cached.growthData.window.endDate);
          }
        }
        if (cached.users && !userSearch) {
          setUsers(cached.users);
          setUsersTotal(cached.usersTotal || cached.users.length);
        }
        if (cached.billingData) setBillingData(cached.billingData);
        if (cached.devicesData) setDevicesData(cached.devicesData);
        if (cached.activityLogs) setActivityLogs(cached.activityLogs);
        if (cached.systemHealth) setSystemHealth(cached.systemHealth);
      }
    });

    async function checkAuth() {
      try {
        const res = await fetch('/api/admin/auth/me');
        const data = await res.json();
        if (!active) return;
        if (res.ok && data.authenticated) {
          setIsAuthenticated(true);
          if (data.email) setOwnerEmail(data.email);
        } else {
          setIsAuthenticated(false);
        }
      } catch {
        if (active) setIsAuthenticated(false);
      }
    }
    void checkAuth();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Fetchers
  const [overviewTimeframe, setOverviewTimeframe] = useState<'7d' | '30d' | '90d' | 'all'>('30d');

  const fetchOverview = useCallback(async (timeframe: string = '30d', forceFresh = false) => {
    setIsOverviewLoading(true);
    try {
      const res = await fetch(
        `/api/admin/overview?timeframe=${encodeURIComponent(timeframe)}${forceFresh ? '&fresh=1' : ''}`
      );
      const json = await res.json();
      if (json.success && json.data) {
        setOverviewStats(json.data);
        tabLastFetchedRef.current.overview = Date.now();
        if (timeframe === '30d') {
          patchAdminShellCache({ overviewStats: json.data });
        }
      }
    } catch (e) {
      console.warn('Overview fetch error:', e);
    } finally {
      setIsOverviewLoading(false);
    }
  }, []);

  const fetchUsers = useCallback(
    async (forceFresh = false) => {
      setIsUsersLoading(true);
      try {
        const params = new URLSearchParams({
          page: usersPage.toString(),
          limit: '20',
          ...(userSearch ? { search: userSearch } : {}),
          ...(userStatusFilter !== 'all' ? { status: userStatusFilter } : {}),
          ...(userPlanFilter !== 'all' ? { plan: userPlanFilter } : {}),
          ...(forceFresh ? { fresh: '1' } : {}),
        });
        const res = await fetch(`/api/admin/users?${params}`);
        const json = await res.json();
        if (json.success) {
          setUsers(json.users || []);
          setUsersTotal(json.total || 0);
          tabLastFetchedRef.current.users = Date.now();
          if (usersPage === 1 && !userSearch && userStatusFilter === 'all' && userPlanFilter === 'all') {
            patchAdminShellCache({ users: json.users || [], usersTotal: json.total || 0 });
          }
        }
      } catch (e) {
        console.warn('Users fetch error:', e);
      } finally {
        setIsUsersLoading(false);
      }
    },
    [usersPage, userSearch, userStatusFilter, userPlanFilter]
  );

  const fetchBilling = useCallback(async () => {
    setIsBillingLoading(true);
    try {
      const res = await fetch('/api/admin/billing');
      const json = await res.json();
      if (json.success) {
        setBillingData(json);
        tabLastFetchedRef.current.billing = Date.now();
        patchAdminShellCache({ billingData: json });
      }
    } catch (e) {
      console.warn('Billing fetch error:', e);
    } finally {
      setIsBillingLoading(false);
    }
  }, []);

  const fetchDevices = useCallback(async () => {
    setIsDevicesLoading(true);
    try {
      const res = await fetch('/api/admin/devices');
      const json = await res.json();
      if (json.success) {
        setDevicesData(json);
        tabLastFetchedRef.current.devices = Date.now();
        patchAdminShellCache({ devicesData: json });
      }
    } catch (e) {
      console.warn('Devices fetch error:', e);
    } finally {
      setIsDevicesLoading(false);
    }
  }, []);

  const fetchActivity = useCallback(async () => {
    setIsActivityLoading(true);
    try {
      const params = new URLSearchParams({
        limit: '50',
        ...(activityEventFilter !== 'all' ? { eventType: activityEventFilter } : {}),
        ...(activitySearch ? { search: activitySearch } : {}),
      });
      const res = await fetch(`/api/admin/activity?${params}`);
      const json = await res.json();
      if (json.success) {
        setActivityLogs(json.logs || []);
        tabLastFetchedRef.current.activity = Date.now();
        if (activityEventFilter === 'all' && !activitySearch) {
          patchAdminShellCache({ activityLogs: json.logs || [] });
        }
      }
    } catch (e) {
      console.warn('Activity fetch error:', e);
    } finally {
      setIsActivityLoading(false);
    }
  }, [activityEventFilter, activitySearch]);

  const fetchSystemHealth = useCallback(async () => {
    setIsHealthLoading(true);
    try {
      const res = await fetch('/api/admin/system');
      const json = await res.json();
      if (json.success) {
        setSystemHealth(json.health);
        tabLastFetchedRef.current.system = Date.now();
        patchAdminShellCache({ systemHealth: json.health });
      }
    } catch (e) {
      console.warn('Health fetch error:', e);
    } finally {
      setIsHealthLoading(false);
    }
  }, []);

  const fetchGrowth = useCallback(
    async (
      targetPreset: GrowthPreset = growthPresetRef.current,
      start: string = growthCustomStartRef.current,
      end: string = growthCustomEndRef.current
    ) => {
      setIsGrowthLoading(true);
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
        const params = new URLSearchParams({ preset: targetPreset, tz });
        if (targetPreset === 'custom' && start && end) {
          params.set('startDate', start);
          params.set('endDate', end);
        }
        const res = await fetch(`/api/admin/growth?${params.toString()}`);
        const json = await res.json();
        if (json.success && json.data) {
          const payload = json.data as GrowthTelemetryPayload;
          setGrowthData(payload);
          tabLastFetchedRef.current.growth = Date.now();
          if (targetPreset === 'all') {
            patchAdminShellCache({ growthData: payload });
          }
          if (!growthCustomStartRef.current && payload.window?.startDate) {
            growthCustomStartRef.current = payload.window.startDate;
            setGrowthCustomStart(payload.window.startDate);
          }
          if (!growthCustomEndRef.current && payload.window?.endDate) {
            growthCustomEndRef.current = payload.window.endDate;
            setGrowthCustomEnd(payload.window.endDate);
          }
        }
      } catch (e) {
        console.warn('Growth telemetry fetch error:', e);
      } finally {
        setIsGrowthLoading(false);
      }
    },
    []
  );

  // 3. Smart tab-based data trigger (reuses fresh <30s tab data for 0ms instant tab switches)
  useEffect(() => {
    if (!isAuthenticated) return;

    const usersFilterKey = `${usersPage}|${userSearch}|${userStatusFilter}|${userPlanFilter}`;
    const usersFiltersChanged = prevUsersFilterKeyRef.current !== usersFilterKey;
    prevUsersFilterKeyRef.current = usersFilterKey;

    const activityFilterKey = `${activityEventFilter}|${activitySearch}`;
    const activityFiltersChanged = prevActivityFilterKeyRef.current !== activityFilterKey;
    prevActivityFilterKeyRef.current = activityFilterKey;

    const now = Date.now();
    const isStale = (tab: AdminTab) => {
      const last = tabLastFetchedRef.current[tab] || 0;
      return now - last > TAB_STALE_MS;
    };

    if (activeTab === 'overview' && isStale('overview')) {
      void fetchOverview(overviewTimeframe);
    } else if (activeTab === 'growth' && isStale('growth')) {
      void fetchGrowth(
        growthPresetRef.current,
        growthCustomStartRef.current,
        growthCustomEndRef.current
      );
    } else if (activeTab === 'users' && (usersFiltersChanged || isStale('users'))) {
      void fetchUsers();
    } else if (activeTab === 'billing' && isStale('billing')) {
      void fetchBilling();
    } else if (activeTab === 'devices' && isStale('devices')) {
      void fetchDevices();
    } else if (activeTab === 'activity' && (activityFiltersChanged || isStale('activity'))) {
      void fetchActivity();
    } else if (activeTab === 'system' && isStale('system')) {
      void fetchSystemHealth();
    }
  }, [
    isAuthenticated,
    activeTab,
    overviewTimeframe,
    usersPage,
    userSearch,
    userStatusFilter,
    userPlanFilter,
    activityEventFilter,
    activitySearch,
    fetchOverview,
    fetchGrowth,
    fetchUsers,
    fetchBilling,
    fetchDevices,
    fetchActivity,
    fetchSystemHealth,
  ]);

  // Background idle pre-warming for key tabs so subsequent tab clicks feel instantaneous
  useEffect(() => {
    if (!isAuthenticated || prewarmStartedRef.current) return;
    prewarmStartedRef.current = true;
    const timer = setTimeout(() => {
      if (activeTab !== 'overview' && !tabLastFetchedRef.current.overview) {
        void fetchOverview(overviewTimeframe);
      }
      if (activeTab !== 'growth' && !tabLastFetchedRef.current.growth) {
        void fetchGrowth('all', '', '');
      }
      if (activeTab !== 'users' && !tabLastFetchedRef.current.users) {
        void fetchUsers();
      }
      if (activeTab !== 'devices' && !tabLastFetchedRef.current.devices) {
        void fetchDevices();
      }
      if (activeTab !== 'billing' && !tabLastFetchedRef.current.billing) {
        void fetchBilling();
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [isAuthenticated, activeTab, overviewTimeframe, fetchOverview, fetchGrowth, fetchUsers, fetchDevices, fetchBilling]);

  // 30s live auto-refresh while inspecting Growth & Retention tab
  useEffect(() => {
    if (!isAuthenticated || activeTab !== 'growth' || !growthAutoRefresh) return;
    const id = setInterval(() => {
      void fetchGrowth(
        growthPresetRef.current,
        growthCustomStartRef.current,
        growthCustomEndRef.current
      );
    }, 30_000);
    return () => clearInterval(id);
  }, [isAuthenticated, activeTab, growthAutoRefresh, fetchGrowth]);

  // Actions
  const handleLogout = async () => {
    try {
      await fetch('/api/admin/auth/logout', { method: 'POST' });
    } finally {
      setIsAuthenticated(false);
    }
  };

  const handleUpdateUserStatus = async (userId: string, newStatus: 'active' | 'suspended') => {
    const res = await fetch(`/api/admin/users/${userId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) {
      if (selectedUserForModal && selectedUserForModal.id === userId) {
        setSelectedUserForModal((prev) => (prev ? { ...prev, status: newStatus } : null));
      }
      void fetchUsers(true);
    }
  };

  const handleUpdateUserPlan = async (userId: string, newPlan: string) => {
    const res = await fetch(`/api/admin/users/${userId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        plan: newPlan,
        paymentStatus: newPlan === 'free' ? 'free' : 'paid',
      }),
    });
    if (res.ok) {
      if (selectedUserForModal && selectedUserForModal.id === userId) {
        setSelectedUserForModal((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            plan: newPlan,
            paymentStatus: newPlan === 'free' ? 'free' : 'paid',
            subscription: {
              id: `sub_${userId}`,
              planName:
                newPlan === 'creator_pro'
                  ? 'Creator Pro Plan'
                  : newPlan === 'agency_scale'
                  ? 'Agency Scale Plan'
                  : 'Free Plan',
              amount: newPlan === 'creator_pro' ? 29 : newPlan === 'agency_scale' ? 79 : 0,
              currency: 'USD',
              billingInterval: 'monthly',
              status: 'active',
              provider: 'manual',
              currentPeriodStart: new Date().toISOString(),
              currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
              cancelAtPeriodEnd: false,
            },
          };
        });
      }
      void fetchUsers(true);
      void fetchOverview(overviewTimeframe, true);
    }
  };

  // Initial loading state
  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center text-xs text-gray-500 space-y-3">
        <Loader2 className="w-6 h-6 animate-spin text-gray-900" />
        <span>Verifying Owner Authorization...</span>
      </div>
    );
  }

  // If unauthenticated: Render Private Owner Login Gate
  if (!isAuthenticated) {
    return (
      <AdminLoginGate
        onSuccess={(email) => {
          setOwnerEmail(email);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  // Authenticated Owner Super Admin Dashboard
  return (
    <div className="flex h-screen bg-[#f8fafc] overflow-hidden font-sans">
      {/* Sidebar */}
      <AdminSidebar
        activeTab={activeTab}
        onTabChange={handleAdminTabChange}
        ownerEmail={ownerEmail}
        onLogout={handleLogout}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      {/* Main Content Pane (visited tabs stay mounted for 0ms instant switching) */}
      <main className="flex-1 h-screen overflow-y-auto">
        <div className="p-6 sm:p-8 max-w-7xl mx-auto">
          {visitedTabs.has('overview') && (
            <div className={activeTab === 'overview' ? 'block' : 'hidden'}>
              <OverviewView
                stats={overviewStats}
                isLoading={isOverviewLoading}
                currentTimeframe={overviewTimeframe}
                onTimeframeChange={(tf) => {
                  setOverviewTimeframe(tf);
                  void fetchOverview(tf);
                }}
                onRefresh={() => void fetchOverview(overviewTimeframe, true)}
                onNavigateTab={handleAdminTabChange}
              />
            </div>
          )}

          {visitedTabs.has('growth') && (
            <div className={activeTab === 'growth' ? 'block' : 'hidden'}>
              <GrowthTelemetryView
                data={growthData}
                isLoading={isGrowthLoading}
                preset={growthPreset}
                customStart={growthCustomStart}
                customEnd={growthCustomEnd}
                autoRefresh={growthAutoRefresh}
                onToggleAutoRefresh={() => setGrowthAutoRefresh((v) => !v)}
                onPresetChange={(nextPreset) => {
                  growthPresetRef.current = nextPreset;
                  setGrowthPreset(nextPreset);
                  if (nextPreset !== 'custom') {
                    void fetchGrowth(nextPreset, '', '');
                  }
                }}
                onCustomRangeApply={(s, e) => {
                  growthCustomStartRef.current = s;
                  growthCustomEndRef.current = e;
                  growthPresetRef.current = 'custom';
                  setGrowthCustomStart(s);
                  setGrowthCustomEnd(e);
                  setGrowthPreset('custom');
                  void fetchGrowth('custom', s, e);
                }}
                onRefresh={() =>
                  void fetchGrowth(
                    growthPresetRef.current,
                    growthCustomStartRef.current,
                    growthCustomEndRef.current
                  )
                }
                onOpenUserProfile={handleOpenUserProfile}
              />
            </div>
          )}

          {visitedTabs.has('users') && (
            <div className={activeTab === 'users' ? 'block' : 'hidden'}>
              <UsersView
                users={users}
                total={usersTotal}
                page={usersPage}
                limit={20}
                isLoading={isUsersLoading}
                onPageChange={setUsersPage}
                onSearchChange={(q) => {
                  setUsersPage(1);
                  setUserSearch(q);
                }}
                onStatusFilterChange={(st) => {
                  setUsersPage(1);
                  setUserStatusFilter(st);
                }}
                onPlanFilterChange={(pl) => {
                  setUsersPage(1);
                  setUserPlanFilter(pl);
                }}
                onUpdateUserStatus={handleUpdateUserStatus}
                onUpdateUserPlan={handleUpdateUserPlan}
                onRefresh={() => void fetchUsers(true)}
              />
            </div>
          )}

          {visitedTabs.has('billing') && (
            <div className={activeTab === 'billing' ? 'block' : 'hidden'}>
              <BillingView
                billingData={billingData}
                isLoading={isBillingLoading}
                onRefresh={fetchBilling}
              />
            </div>
          )}

          {visitedTabs.has('devices') && (
            <div className={activeTab === 'devices' ? 'block' : 'hidden'}>
              <DevicesView
                deviceData={devicesData}
                isLoading={isDevicesLoading}
                onRefresh={fetchDevices}
              />
            </div>
          )}

          {visitedTabs.has('feedback') && (
            <div className={activeTab === 'feedback' ? 'block' : 'hidden'}>
              <FeedbackAdminView />
            </div>
          )}

          {visitedTabs.has('activity') && (
            <div className={activeTab === 'activity' ? 'block' : 'hidden'}>
              <ActivityLogsView
                logs={activityLogs}
                isLoading={isActivityLoading}
                onRefresh={fetchActivity}
                onEventTypeFilter={setActivityEventFilter}
                onSearch={setActivitySearch}
              />
            </div>
          )}

          {visitedTabs.has('system') && (
            <div className={activeTab === 'system' ? 'block' : 'hidden'}>
              <SystemHealthView
                health={systemHealth}
                isLoading={isHealthLoading}
                onRefresh={fetchSystemHealth}
              />
            </div>
          )}

          {visitedTabs.has('security') && (
            <div className={activeTab === 'security' ? 'block' : 'hidden'}>
              <SecuritySettingsView
                ownerEmail={ownerEmail}
                onLogout={handleLogout}
              />
            </div>
          )}
        </div>
      </main>

      {/* Global Customer Profile Detail Modal */}
      {selectedUserForModal && (
        <UserDetailModal
          user={selectedUserForModal}
          onClose={() => setSelectedUserForModal(null)}
          onUpdateStatus={handleUpdateUserStatus}
          onUpdatePlan={handleUpdateUserPlan}
          onRefresh={() => void fetchUsers(true)}
        />
      )}
    </div>
  );
}
