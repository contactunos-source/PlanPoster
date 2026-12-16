'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Calendar,
  Grid,
  Link2,
  Settings,
  ChevronDown,
  BarChart3,
  TrendingUp,
  X,

  LogOut,
  Building2,
  ShieldCheck,
  Sparkles,
  CreditCard,
} from 'lucide-react';
import { SocialAccount } from '@/types/social';
import { AuthUserLike } from '@/lib/organizationClient';
import { UserAvatar } from './UserAvatar';
import { PlatformLogo } from './SocialIcons';
import { PlanPosterLogo } from './PlanPosterLogo';
import { useClickOutside } from '@/hooks/useClickOutside';
import { signOutUser, getAuthHeaders } from '@/lib/supabase';
import { ORGANIZATION_UPDATED_EVENT } from '@/lib/organizationClient';

export type ActiveTab =
  | 'new-post'
  | 'create-composer'
  | 'calendar'
  | 'posts-all'
  | 'posts-scheduled'
  | 'posts-posted'
  | 'posts-drafts'
  | 'posts-failed'
  | 'connections'
  | 'analytics'
  | 'insights'
  | 'plans-billings'
  | 'settings'
  | 'worker-console';

interface SidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  openCreateModal: () => void;
  scheduledCount: number;
  draftCount: number;
  failedCount: number;
  totalPostsCount?: number;
  authUser?: (AuthUserLike & { user_metadata?: AuthUserLike['user_metadata'] & { picture?: string } }) | null;
  accounts?: SocialAccount[];
  workspaceId?: string;
  selectedInsightsAccountId?: string;
  onSelectInsightsAccount?: (accountId: string) => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  onLogoClick?: () => void;
  onUpgradeClick?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = React.memo(function Sidebar({
  activeTab,
  setActiveTab,
  openCreateModal,
  scheduledCount,
  draftCount,
  failedCount,
  totalPostsCount = 0,
  authUser,
  accounts = [],
  workspaceId,
  selectedInsightsAccountId = 'all',
  onSelectInsightsAccount,
  isMobileOpen = false,
  onCloseMobile,
  onLogoClick,
  onUpgradeClick,
}) {
  const connectedAccounts = accounts.filter((a) => a.status === 'connected' || !a.status);
  const displayName =
    authUser?.user_metadata?.full_name ||
    authUser?.user_metadata?.name ||
    authUser?.email?.split('@')[0] ||
    'Creator';
  const displaySub = authUser?.email || 'Creator Account';
  const avatarUrl = authUser?.user_metadata?.avatar_url || authUser?.user_metadata?.picture;

  // Profile Popover State
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLDivElement>(null);

  // Close profile menu on outside click or Escape key
  useClickOutside(profileMenuRef, () => setIsProfileMenuOpen(false), {
    enabled: isProfileMenuOpen,
    ignoreRefs: [profileTriggerRef],
  });

  // Dynamic user profile & subscription data from Supabase
  const [profileData, setProfileData] = useState({
    fullName: displayName,
    email: authUser?.email || '',
    avatarUrl: avatarUrl || '',
    organizationName:
      (typeof authUser?.user_metadata?.organization_name === 'string' &&
        authUser.user_metadata.organization_name.trim()) ||
      'My organization',
    planName: 'Free plan',
    planTier: 'Free',
    planStatus: 'active',
    channelsCount: connectedAccounts.length,
  });

  // Fetch verified profile, organization & subscription details cleanly (cached in sessionStorage per user)
  useEffect(() => {
    if (!authUser?.id && !authUser?.email) return;

    let active = true;
    const email = authUser.email || '';
    const userId = authUser.id || '';
    const cacheKey = `pb_profile_menu_v1_${userId || email}_${workspaceId || 'default'}`;

    try {
      const cachedRaw = sessionStorage.getItem(cacheKey);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (parsed?.profile && Date.now() - (parsed.ts || 0) < 2 * 60 * 1000) {
          queueMicrotask(() => {
            if (active) {
              setProfileData((prev) => ({ ...prev, ...parsed.profile }));
            }
          });
        }
      }
    } catch {}

    getAuthHeaders()
      .then((headers) =>
        fetch(
          `/api/user/profile-menu?userId=${encodeURIComponent(userId)}&email=${encodeURIComponent(
            email
          )}&workspaceId=${encodeURIComponent(workspaceId || '')}`,
          { headers }
        )
      )
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.success && data?.profile) {
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), profile: data.profile }));
          } catch {}
          setProfileData((prev) => ({
            ...prev,
            ...data.profile,
          }));
        }
      })
      .catch((e) => console.warn('[ProfileMenu] Notice fetching dynamic profile:', e));

    const handleOrgUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ organizationName?: string }>).detail;
      if (!detail?.organizationName) return;
      setProfileData((prev) => ({
        ...prev,
        organizationName: detail.organizationName || prev.organizationName,
      }));
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(ORGANIZATION_UPDATED_EVENT, handleOrgUpdated);
    }

    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener(ORGANIZATION_UPDATED_EVENT, handleOrgUpdated);
      }
    };
  }, [authUser?.id, authUser?.email, workspaceId]);

  const effectiveChannelsCount =
    connectedAccounts.length > 0 ? connectedAccounts.length : profileData.channelsCount || 0;

  const handleTabClick = (tab: ActiveTab) => {
    setActiveTab(tab);
    setIsProfileMenuOpen(false);
    onCloseMobile?.();
  };

  const handleOpenUpgrade = () => {
    setIsProfileMenuOpen(false);
    if (onUpgradeClick) {
      onUpgradeClick();
    } else {
      handleTabClick('plans-billings');
    }
  };

  const activeNavPillClass =
    'bg-white/95 text-gray-900 font-semibold border border-gray-200/80 ring-1 ring-[#386646]/[0.09] shadow-[0_3px_10px_rgba(15,23,42,0.05),0_1px_2px_rgba(15,23,42,0.03)]';
  const inactiveNavPillClass =
    'text-gray-600 border border-transparent hover:bg-white/80 hover:text-gray-950';

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/40 z-40 lg:hidden transition-opacity"
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 sm:w-80 lg:w-64 bg-white lg:bg-gradient-to-b lg:from-white lg:via-white lg:to-[#F6FAF7] border-r border-gray-200/80 lg:border lg:border-gray-200/80 lg:ring-1 lg:ring-slate-900/[0.04] lg:my-2.5 lg:ml-2.5 lg:h-[calc(100vh-1.25rem)] lg:rounded-3xl shadow-[0_8px_24px_rgba(15,23,42,0.05),0_2px_8px_rgba(15,23,42,0.03)] flex flex-col h-screen select-none shrink-0 font-sans transition-transform duration-150 ease-out will-change-transform lg:static lg:translate-x-0 ${
          isMobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-4 py-3.5 border-b border-gray-200/50 flex items-center justify-between">
          <PlanPosterLogo
            size="md"
            href="/dashboard"
            onClick={(e) => {
              if (onLogoClick) {
                e.preventDefault();
                onLogoClick();
                onCloseMobile?.();
              }
            }}
            className="cursor-pointer"
          />
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-white/80 transition-colors cursor-pointer shrink-0 ml-1"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 overflow-y-auto px-3 py-3.5 space-y-4 text-sm">
          {/* Main Navigation */}
          <div>
            <nav className="space-y-1">
              <button
                onClick={() => handleTabClick('new-post')}
                className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  activeTab === 'new-post' || activeTab === 'create-composer'
                    ? activeNavPillClass
                    : inactiveNavPillClass
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>New post</span>
              </button>
            </nav>
          </div>

          {/* Content */}
          <div>
            <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider px-3 mb-1.5 mt-1">
              Content
            </div>
            <nav className="space-y-1">
              <button
                onClick={() => handleTabClick('posts-all')}
                className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  activeTab.startsWith('posts-')
                    ? activeNavPillClass
                    : inactiveNavPillClass
                }`}
              >
                <Grid className="w-4 h-4 shrink-0" />
                <span>Posts</span>
              </button>
              <button
                onClick={() => handleTabClick('calendar')}
                className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  activeTab === 'calendar'
                    ? activeNavPillClass
                    : inactiveNavPillClass
                }`}
              >
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Calendar</span>
              </button>
            </nav>
          </div>

          {/* Analytics / Insights Tree */}
          <div>
            <button
              type="button"
              onClick={() => {
                handleTabClick('insights');
                if (onSelectInsightsAccount) onSelectInsightsAccount('all');
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                activeTab === 'insights'
                  ? activeNavPillClass
                  : inactiveNavPillClass
              }`}
            >
              <span className="flex items-center space-x-2.5">
                <TrendingUp className="w-4 h-4 shrink-0" />
                <span>Analytics</span>
              </span>
              {connectedAccounts.length > 0 && (
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                    activeTab === 'insights' ? 'text-gray-700' : 'text-gray-400'
                  }`}
                />
              )}
            </button>

            {connectedAccounts.length > 0 && (
              <nav className="relative ml-4 pl-3 mt-1.5 space-y-1">
                {/* Vertical tree guide line matching frosted sidebar design */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-1.5 bottom-1.5 w-[1.5px] rounded-full bg-gray-300/90"
                />
                {/* List of Connected Social Accounts */}
                {connectedAccounts.map((acc) => {
                  const isSelected = activeTab === 'insights' && selectedInsightsAccountId === acc.id;
                  return (
                    <button
                      key={acc.id}
                      onClick={() => {
                        handleTabClick('insights');
                        if (onSelectInsightsAccount) onSelectInsightsAccount(acc.id);
                      }}
                      className={`w-full flex items-center space-x-2.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all truncate cursor-pointer ${
                        isSelected
                          ? 'bg-white/95 text-gray-950 font-semibold shadow-[0_2px_10px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.04]'
                          : 'text-gray-600 hover:bg-white/70 hover:text-gray-950'
                      }`}
                      title={acc.displayName || acc.username}
                    >
                      <div className="w-4 h-4 rounded-full flex items-center justify-center shrink-0">
                        <PlatformLogo platform={acc.platform} className="w-3.5 h-3.5" />
                      </div>
                      <span className="truncate">{acc.displayName || acc.username}</span>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          {/* Workspace */}
          <div>
            <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider px-3 mb-1.5 mt-1">
              WORKSPACE
            </div>
            <nav className="space-y-1">
              <button
                onClick={() => handleTabClick('connections')}
                className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  activeTab === 'connections'
                    ? activeNavPillClass
                    : inactiveNavPillClass
                }`}
              >
                <Link2 className="w-4 h-4 shrink-0" />
                <span>Connections</span>
              </button>
              <button
                onClick={() => handleTabClick('analytics')}
                className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  activeTab === 'analytics'
                    ? activeNavPillClass
                    : inactiveNavPillClass
                }`}
              >
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span>Analytics</span>
              </button>
              <button
                onClick={() => handleTabClick('plans-billings')}
                className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  activeTab === 'plans-billings'
                    ? activeNavPillClass
                    : inactiveNavPillClass
                }`}
              >
                <CreditCard className="w-4 h-4 shrink-0" />
                <span>Plans and Billings</span>
              </button>
              <button
                onClick={() => handleTabClick('settings')}
                className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-full text-xs font-medium transition-colors duration-150 cursor-pointer ${
                  activeTab === 'settings'
                    ? activeNavPillClass
                    : inactiveNavPillClass
                }`}
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span>Settings</span>
              </button>
            </nav>
          </div>
        </div>

        {/* User Profile & Organization Footer */}
        <div className="p-3 border-t border-gray-200/50 relative">
          {/* Smooth Profile Popover Menu */}
          {isProfileMenuOpen && (
            <div
              ref={profileMenuRef}
              className="absolute bottom-full left-2 right-2 mb-2 bg-white border border-gray-200/90 rounded-2xl shadow-[0_12px_36px_rgba(0,0,0,0.12)] p-4 text-gray-900 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150 font-sans select-none"
            >
              {/* User Profile Picture, Name, and Gmail */}
              <div className="flex items-center space-x-3 pb-3 border-b border-gray-100">
                <UserAvatar
                  name={profileData.fullName || displayName}
                  avatarUrl={profileData.avatarUrl || avatarUrl}
                  size="md"
                  className="ring-2 ring-[#CAE6D1]/60 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-gray-900 truncate">
                    {profileData.fullName || displayName}
                  </div>
                  <div className="text-[11px] text-gray-500 truncate mt-0.5">
                    {profileData.email || displaySub}
                  </div>
                </div>
              </div>

              {/* Organization & Subscription Status */}
              <div className="pt-3 pb-1">
                <div className="text-[11px] text-gray-400 font-medium">Organization</div>
                <div className="text-sm font-bold text-gray-900 tracking-tight truncate mt-0.5">
                  {profileData.organizationName || 'My organization'}
                </div>

                <div className="text-xs text-gray-500 mt-1.5 flex items-center space-x-1.5 font-medium">
                  <span className="text-[#1F3A28] font-semibold bg-[#CAE6D1]/65 px-2 py-0.5 rounded-full border border-[#9CC7A8]/70 text-[11px]">
                    {profileData.planName}
                  </span>
                  <span>·</span>
                  <span>
                    {effectiveChannelsCount} {effectiveChannelsCount === 1 ? 'channel' : 'channels'}
                  </span>
                </div>
              </div>

              {/* Upgrade Plan / Plans and Billings CTA */}
              <button
                type="button"
                onClick={handleOpenUpgrade}
                className="w-full mt-3 py-2.5 px-3.5 rounded-xl bg-gray-900 hover:bg-black active:bg-gray-800 text-white text-xs font-semibold flex items-center justify-center shadow-xs transition-all cursor-pointer group"
              >
                <span>Upgrade Plan</span>
              </button>

              {/* Secondary Navigation Links */}
              <div className="mt-3 pt-2 border-t border-gray-100 space-y-0.5">
                <button
                  type="button"
                  onClick={() => handleTabClick('settings')}
                  className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-xl text-xs text-gray-700 hover:text-gray-900 hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-gray-400" />
                  <span>Account Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTabClick('connections')}
                  className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-xl text-xs text-gray-700 hover:text-gray-900 hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-gray-400" />
                  <span>Connected Channels</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setIsProfileMenuOpen(false);
                    await signOutUser();
                    window.location.href = '/login';
                  }}
                  className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-xl text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-500" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}

          {/* User Profile Card Button */}
          <div
            ref={profileTriggerRef}
            onClick={() => setIsProfileMenuOpen((prev) => !prev)}
            className={`flex items-center justify-between p-2 rounded-2xl transition-all cursor-pointer ${
              isProfileMenuOpen ? 'bg-white/95 shadow-2xs ring-1 ring-black/[0.05]' : 'hover:bg-white/80'
            }`}
            title="Open Profile & Organization menu"
          >
            <div className="flex items-center space-x-2.5 overflow-hidden">
              <UserAvatar
                name={profileData.fullName || displayName}
                avatarUrl={profileData.avatarUrl || avatarUrl}
                size="md"
                className="ring-1 ring-[#CAE6D1]/60"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-gray-800 leading-tight truncate">
                  {profileData.fullName || displayName}
                </div>
                <div className="text-[10px] text-[#386646] font-medium truncate">
                  {profileData.email || displaySub}
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-gray-400 shrink-0 ml-1 transition-transform duration-200 ${
                isProfileMenuOpen ? 'rotate-180 text-[#386646]' : ''
              }`}
            />
          </div>
        </div>
      </aside>
    </>
  );
});
