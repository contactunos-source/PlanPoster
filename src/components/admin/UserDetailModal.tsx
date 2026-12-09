'use client';

import React, { useMemo, useState } from 'react';
import {
  X,
  User,
  Calendar,
  Clock,
  Share2,
  Send,
  CreditCard,
  Lock,
  RefreshCw,
  Activity,
  Flame,
} from 'lucide-react';
import { AdminCustomerProfile } from '@/lib/admin/service';
import { PlatformLogo } from '@/components/SocialIcons';

interface UserDetailModalProps {
  user: AdminCustomerProfile | null;
  onClose: () => void;
  onUpdateStatus: (userId: string, newStatus: 'active' | 'suspended') => Promise<void>;
  onUpdatePlan?: (userId: string, newPlan: string) => Promise<void>;
  onRefresh?: () => void;
}

function getLast30Days(): Array<{ iso: string; label: string }> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  const fmtIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const fmtLbl = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    month: 'short',
    day: 'numeric',
  });
  const out: Array<{ iso: string; label: string }> = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    out.push({ iso: fmtIso.format(d), label: fmtLbl.format(d) });
  }
  return out;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const UserDetailModal: React.FC<UserDetailModalProps> = ({
  user,
  onClose,
  onUpdateStatus,
  onUpdatePlan,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'info' | 'activity' | 'accounts' | 'posts' | 'billing'>('info');
  const [isUpdating, setIsUpdating] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<string>(user?.plan || 'free');
  const [isPlanUpdating, setIsPlanUpdating] = useState(false);
  const [planSuccessMsg, setPlanSuccessMsg] = useState('');

  const last30Days = useMemo(() => getLast30Days(), []);
  const activeDateSet = useMemo(() => new Set(user?.activeDates || []), [user?.activeDates]);

  if (!user) return null;

  const isGoogle = user.authProvider === 'google' || user.email?.toLowerCase().endsWith('@gmail.com');

  const handleToggleStatus = async () => {
    const nextStatus = user.status === 'active' ? 'suspended' : 'active';
    const confirmMsg =
      nextStatus === 'suspended'
        ? `Are you sure you want to suspend access for ${user.email}? They will be blocked from logging in.`
        : `Reactivate access for ${user.email}?`;

    if (!confirm(confirmMsg)) return;

    setIsUpdating(true);
    try {
      await onUpdateStatus(user.id, nextStatus);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-white rounded-3xl border border-gray-200/90 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="p-6 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-gray-50/50">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-linear-to-tr from-gray-900 to-gray-700 text-white font-black text-lg flex items-center justify-center shrink-0 shadow-sm">
              {user.fullName ? user.fullName.charAt(0).toUpperCase() : user.email.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-gray-900">{user.fullName || 'Customer Profile'}</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                    user.status === 'active'
                      ? 'bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#A4CEB0]'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {user.status}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 uppercase">
                  {isGoogle ? 'Google Gmail Sign-In' : 'Email Sign-In'}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5 font-mono">{user.email}</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="p-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 transition-colors cursor-pointer shadow-2xs"
                title="Refresh customer profile & statistics"
              >
                <RefreshCw className="w-4 h-4 text-[#386646]" />
              </button>
            )}

            <button
              type="button"
              disabled={isUpdating}
              onClick={handleToggleStatus}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer border ${
                user.status === 'active'
                  ? 'bg-white hover:bg-rose-50 text-rose-600 border-rose-200'
                  : 'bg-[#CAE6D1] hover:bg-[#B5D9BF] text-[#182B1E] border border-[#9CC7A8]'
              }`}
            >
              {user.status === 'active' ? 'Suspend Account' : 'Reactivate Account'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Navigation Tabs */}
        <div className="flex items-center space-x-2 px-6 pt-3 border-b border-gray-100 bg-white overflow-x-auto">
          {[
            { id: 'info', label: 'Account & Dates', icon: User },
            { id: 'activity', label: `Daily Usage (${user.totalActiveDays ?? 1}d)`, icon: Activity },
            { id: 'accounts', label: `Connected Channels (${user.connectedAccountsCount})`, icon: Share2 },
            { id: 'posts', label: `Posts (${user.postsCount.total})`, icon: Send },
            { id: 'billing', label: 'Plan & Mode', icon: CreditCard },
          ].map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as typeof activeTab)}
                className={`flex items-center space-x-1.5 py-2.5 px-3 border-b-2 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'border-gray-900 text-gray-900 font-bold'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {/* TAB 1: Account & Exact Join/Login Dates */}
          {activeTab === 'info' && (
            <div className="space-y-4 animate-fade-in">
              {/* Quick 4 Engagement Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80">
                  <div className="text-[10px] font-bold text-emerald-700 uppercase">Active Days (7d)</div>
                  <div className="text-xl font-black text-gray-900 mt-0.5 tabular-nums">
                    {user.activeDays7d ?? 0} / 7
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80">
                  <div className="text-[10px] font-bold text-gray-500 uppercase">Total Active Days</div>
                  <div className="text-xl font-black text-gray-900 mt-0.5 tabular-nums">
                    {user.totalActiveDays ?? 1}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80">
                  <div className="text-[10px] font-bold text-gray-500 uppercase">Daily Streak</div>
                  <div className="text-xl font-black text-gray-900 mt-0.5 flex items-center gap-1 tabular-nums">
                    <Flame className="w-4 h-4 text-amber-500" />
                    <span>{user.dailyStreak ?? 0}d</span>
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80">
                  <div className="text-[10px] font-bold text-gray-500 uppercase">Time in App</div>
                  <div className="text-xl font-black text-gray-900 mt-0.5 flex items-center gap-1 tabular-nums">
                    <Clock className="w-4 h-4 text-gray-400" />
                    <span>{(user.totalActiveMinutes || 0).toFixed(1)}m</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-2">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    Registration &amp; Login Timestamps
                  </span>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between py-1 border-b border-gray-200/50 gap-2">
                      <span className="text-gray-500">Gmail / Auth Method</span>
                      <span className="font-bold text-gray-900">
                        {isGoogle ? 'Google OAuth (Gmail)' : 'Email & Password'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-200/50 gap-2">
                      <span className="text-gray-500">Joined PlanPoster</span>
                      <span className="font-semibold text-gray-900">{formatDateTime(user.registeredAt)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-200/50 gap-2">
                      <span className="text-gray-500">Last Login</span>
                      <span className="font-semibold text-gray-900">{formatDateTime(user.lastSignInAt || user.lastActiveAt)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-200/50 gap-2">
                      <span className="text-gray-500">Last Active in App</span>
                      <span className="font-semibold text-emerald-700">{formatDateTime(user.lastActiveAt)}</span>
                    </div>
                    <div className="flex justify-between py-1 gap-2">
                      <span className="text-gray-500">User ID</span>
                      <span className="font-mono text-gray-700 text-[10px] truncate max-w-[200px]">{user.id}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-2">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    Device &amp; Workspace Summary
                  </span>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between py-1 border-b border-gray-200/50">
                      <span className="text-gray-500">Location</span>
                      <span className="text-gray-800">{user.country || 'India'} {user.city ? `(${user.city})` : ''}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-200/50">
                      <span className="text-gray-500">Device Category</span>
                      <span className="text-gray-800 capitalize">{user.device || 'Desktop'}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-200/50">
                      <span className="text-gray-500">Browser / OS</span>
                      <span className="text-gray-800">{user.browser || 'Chrome'} · {user.os || 'Windows'}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-gray-200/50">
                      <span className="text-gray-500">Sessions Recorded</span>
                      <span className="font-bold text-gray-900">{user.sessionsCount ?? 0}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-gray-500">Account Status</span>
                      <span className="font-bold capitalize text-[#386646]">{user.status}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-2xl flex items-center space-x-2.5 text-xs text-amber-900">
                <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Security Notice:</strong> OAuth access tokens, refresh tokens, and user credentials remain encrypted and hidden from admin views.
                </span>
              </div>
            </div>
          )}

          {/* TAB 2: Daily Usage Calendar & Exact Actions Timeline */}
          {activeTab === 'activity' && (
            <div className="space-y-5 animate-fade-in">
              {/* Last 30 Calendar Days Login Matrix */}
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-700" />
                    <span className="text-xs font-black text-gray-900">Last 30 Calendar Days Presence</span>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700">
                    {user.activeDays30d ?? 0} active days in last 30d
                  </span>
                </div>

                <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
                  {last30Days.map((d) => {
                    const active = activeDateSet.has(d.iso);
                    return (
                      <div
                        key={d.iso}
                        title={`${d.label} (${d.iso}): ${active ? 'Logged in / Active' : 'No activity'}`}
                        className={`px-1.5 py-2 rounded-lg text-center border text-[10px] font-bold ${
                          active
                            ? 'bg-[#B9EE3C] border-[#8AD110] text-gray-950'
                            : 'bg-white border-gray-200/80 text-gray-400'
                        }`}
                      >
                        {d.label}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Features Used */}
              <div className="space-y-2">
                <h4 className="text-xs font-black text-gray-900">What This User Uses in PlanPoster</h4>
                {!user.featuresUsed || user.featuresUsed.length === 0 ? (
                  <div className="p-4 rounded-xl bg-gray-50 text-xs text-gray-400 border border-gray-200/70">
                    No feature tab navigation recorded for this user yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {user.featuresUsed.map((f) => (
                      <div
                        key={f.name}
                        className="p-3 rounded-xl bg-white border border-gray-200 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-gray-900">{f.name}</div>
                          <div className="text-[10px] text-gray-400">
                            Last used {formatDateTime(f.lastUsedAt)}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-black tabular-nums">
                          {f.count}x
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Chronological Actions Timeline */}
              <div className="space-y-2">
                <h4 className="text-xs font-black text-gray-900">Recent User Actions &amp; Logins</h4>
                {!user.recentEvents || user.recentEvents.length === 0 ? (
                  <div className="p-4 rounded-xl bg-gray-50 text-xs text-gray-400 border border-gray-200/70">
                    No detailed page actions logged yet (older sign-ins prior to Dec 2 only store signup &amp; last login timestamps).
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100 border border-gray-200/80 rounded-2xl overflow-hidden bg-white max-h-64 overflow-y-auto">
                    {user.recentEvents.map((ev) => (
                      <div key={ev.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-800 font-bold text-[10px]">
                            {ev.label}
                          </span>
                          {ev.detail && <span className="text-gray-500 text-[11px]">{ev.detail}</span>}
                        </div>
                        <span className="text-[11px] text-gray-400 tabular-nums">
                          {formatDateTime(ev.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Connected Social Accounts with Exact Connected Timestamps */}
          {activeTab === 'accounts' && (
            <div className="space-y-3 animate-fade-in">
              {user.connectedAccounts.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-400 bg-gray-50 rounded-2xl border border-gray-200/70">
                  No social channels connected by this customer yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {user.connectedAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="p-4 rounded-2xl border border-gray-200/90 bg-white shadow-2xs space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2.5">
                          <PlatformLogo platform={acc.platform as never} className="w-5 h-5" />
                          <div>
                            <div className="text-xs font-bold text-gray-900">{acc.displayName}</div>
                            <div className="text-[10px] text-gray-400">@{acc.username}</div>
                          </div>
                        </div>

                        <span
                          className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase ${
                            acc.status === 'connected'
                              ? 'bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#A4CEB0]'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {acc.status}
                        </span>
                      </div>

                      <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500">
                        <span>Connected: <strong className="text-gray-800">{formatDateTime(acc.connectedAt)}</strong></span>
                        <span className="font-semibold text-gray-700">{acc.tokenExpiry}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Posts Activity */}
          {activeTab === 'posts' && (
            <div className="space-y-4 animate-fade-in">
              <div className="grid grid-cols-4 gap-3 text-center">
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-200/70">
                  <div className="text-xs text-gray-500">Total</div>
                  <div className="text-lg font-black text-gray-900">{user.postsCount.total}</div>
                </div>
                <div className="p-3 bg-[#CAE6D1]/65 rounded-xl border border-[#B5D9BF]">
                  <div className="text-xs text-[#1F3A28]">Published</div>
                  <div className="text-lg font-black text-[#1F3A28]">{user.postsCount.published}</div>
                </div>
                <div className="p-3 bg-blue-50 rounded-xl border border-blue-100">
                  <div className="text-xs text-blue-700">Scheduled</div>
                  <div className="text-lg font-black text-blue-700">{user.postsCount.scheduled}</div>
                </div>
                <div className="p-3 bg-rose-50 rounded-xl border border-rose-100">
                  <div className="text-xs text-rose-700">Failed</div>
                  <div className="text-lg font-black text-rose-700">{user.postsCount.failed}</div>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-bold text-gray-700">Recent Posts</span>
                {user.recentPosts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gray-400 bg-gray-50 rounded-xl">No posts created yet.</div>
                ) : (
                  <div className="divide-y divide-gray-100 border border-gray-200/80 rounded-2xl overflow-hidden bg-white">
                    {user.recentPosts.map((post) => (
                      <div key={post.id} className="p-3.5 flex items-center justify-between text-xs hover:bg-gray-50/50">
                        <div className="min-w-0 pr-4">
                          <p className="font-medium text-gray-900 truncate max-w-md">{post.content || '[No text caption]'}</p>
                          <span className="text-[10px] text-gray-400 block mt-0.5">
                            Created {formatDateTime(post.createdAt)}
                          </span>
                        </div>

                        <span
                          className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 ${
                            post.status === 'published'
                              ? 'bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#A4CEB0]'
                              : post.status === 'scheduled'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : post.status === 'failed'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {post.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: Plan & Mode (Free Launch Aware) */}
          {activeTab === 'billing' && (
            <div className="space-y-4 animate-fade-in">
              <div className="p-5 rounded-2xl border border-gray-200/90 bg-linear-to-br from-gray-50 to-white shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Current Access Tier</span>
                    <h3 className="text-base font-black text-gray-900 capitalize">
                      {user.subscription?.planName || `${user.plan.replace('_', ' ')} Plan`}
                    </h3>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                    Free Launch Mode (No Payment Gateway)
                  </span>
                </div>
              </div>

              {onUpdatePlan && (
                <div className="p-5 rounded-2xl border border-gray-200/90 bg-white shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-gray-900">Manual Tier Override</h4>
                      <p className="text-[11px] text-gray-500">Assign channel capacity limits manually without payment checkout.</p>
                    </div>
                    {planSuccessMsg && (
                      <span className="text-xs font-semibold text-[#386646] animate-fade-in">{planSuccessMsg}</span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    {[
                      { id: 'free', name: 'Free', desc: '3 channels' },
                      { id: 'starter', name: 'Starter', desc: '5 channels' },
                      { id: 'pro', name: 'Pro', desc: '10 channels' },
                      { id: 'growth', name: 'Growth', desc: '15 channels' },
                      { id: 'agency', name: 'Agency', desc: '30 channels' },
                    ].map((planOption) => (
                      <button
                        key={planOption.id}
                        type="button"
                        onClick={() => setSelectedPlan(planOption.id)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          selectedPlan === planOption.id
                            ? 'border-gray-900 bg-gray-50/80 shadow-2xs'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <div className="text-xs font-bold text-gray-900">{planOption.name}</div>
                        <span className="text-[10px] text-gray-400 block mt-0.5">{planOption.desc}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      disabled={isPlanUpdating || selectedPlan === user.plan}
                      onClick={async () => {
                        setIsPlanUpdating(true);
                        setPlanSuccessMsg('');
                        try {
                          await onUpdatePlan(user.id, selectedPlan);
                          setPlanSuccessMsg('Tier updated successfully!');
                          setTimeout(() => setPlanSuccessMsg(''), 3000);
                        } finally {
                          setIsPlanUpdating(false);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-gray-900 hover:bg-black text-white text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isPlanUpdating ? 'Saving...' : 'Save Tier'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
