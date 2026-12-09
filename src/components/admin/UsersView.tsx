'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Flame,
  Clock,
  Mail,
  Users,
  Share2,
} from 'lucide-react';
import { AdminCustomerProfile } from '@/lib/admin/service';
import { UserDetailModal } from './UserDetailModal';
import { PlatformLogo } from '@/components/SocialIcons';

interface UsersViewProps {
  users: AdminCustomerProfile[];
  total: number;
  page: number;
  limit: number;
  isLoading: boolean;
  onPageChange: (newPage: number) => void;
  onSearchChange: (search: string) => void;
  onStatusFilterChange: (status: string) => void;
  onPlanFilterChange: (plan: string) => void;
  onUpdateUserStatus: (userId: string, newStatus: 'active' | 'suspended') => Promise<void>;
  onUpdateUserPlan?: (userId: string, newPlan: string) => Promise<void>;
  onRefresh?: () => void;
}

function getLastNDayIsos(n: number): string[] {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    days.push(fmt.format(d));
  }
  return days;
}

function formatExactDateTime(iso?: string | null): string {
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

function formatRelativeDayBadge(lastDateIso: string | undefined, todayIso: string, yesterdayIso: string): {
  label: string;
  tone: string;
} {
  if (!lastDateIso) {
    return { label: 'Never active', tone: 'bg-gray-100 text-gray-500 border-gray-200' };
  }
  if (lastDateIso === todayIso) {
    return { label: 'Active Today', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (lastDateIso === yesterdayIso) {
    return { label: 'Active Yesterday', tone: 'bg-[#EEF9CE] text-[#284708] border-[#C9E774]' };
  }
  const diffDays = Math.max(
    1,
    Math.round((new Date(`${todayIso}T00:00:00Z`).getTime() - new Date(`${lastDateIso}T00:00:00Z`).getTime()) / (24 * 60 * 60 * 1000))
  );
  if (diffDays <= 7) {
    return { label: `${diffDays}d ago`, tone: 'bg-blue-50 text-blue-700 border-blue-200' };
  }
  return { label: `${diffDays}d ago`, tone: 'bg-gray-100 text-gray-600 border-gray-200' };
}

export const UsersView: React.FC<UsersViewProps> = ({
  users,
  total,
  page,
  limit,
  isLoading,
  onPageChange,
  onSearchChange,
  onStatusFilterChange,
  onPlanFilterChange,
  onUpdateUserStatus,
  onUpdateUserPlan,
  onRefresh,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [activityScope, setActivityScope] = useState<'all' | 'today' | '7d' | 'daily'>('all');
  const [selectedUser, setSelectedUser] = useState<AdminCustomerProfile | null>(null);

  const last14Days = useMemo(() => getLastNDayIsos(14), []);
  const todayIso = last14Days[last14Days.length - 1];
  const yesterdayIso = last14Days[last14Days.length - 2];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchChange(searchInput);
  };

  const displayedUsers = useMemo(() => {
    if (activityScope === 'today') {
      return users.filter((u) => (u.activeDates || []).includes(todayIso));
    }
    if (activityScope === '7d') {
      return users.filter((u) => (u.activeDays7d || 0) > 0);
    }
    if (activityScope === 'daily') {
      return users.filter((u) => (u.activeDays7d || 0) >= 2 || (u.dailyStreak || 0) >= 2);
    }
    return users;
  }, [users, activityScope, todayIso]);

  const activeTodayCount = useMemo(
    () => users.filter((u) => (u.activeDates || []).includes(todayIso)).length,
    [users, todayIso]
  );
  const active7dCount = useMemo(
    () => users.filter((u) => (u.activeDays7d || 0) > 0).length,
    [users]
  );
  const googleCount = useMemo(
    () => users.filter((u) => u.authProvider === 'google' || u.email?.toLowerCase().endsWith('@gmail.com')).length,
    [users]
  );
  const channelsTotal = useMemo(
    () => users.reduce((sum, u) => sum + (u.connectedAccountsCount || 0), 0),
    [users]
  );

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-5">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-gray-900 tracking-tight">Users &amp; Daily Usage Tracking</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Track when users joined with Gmail/Email, daily login streaks, channel connection dates, and exact features used up to today ({todayIso}).
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 flex items-center space-x-1.5 transition-colors cursor-pointer shadow-2xs w-fit"
              title="Refresh customer usage and logins from Supabase"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-gray-500 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{isLoading ? 'Syncing...' : 'Refresh Users'}</span>
            </button>
          )}

          <a
            href="/api/admin/export?type=users"
            download
            className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 flex items-center space-x-1.5 transition-colors cursor-pointer shadow-2xs w-fit"
          >
            <Download className="w-3.5 h-3.5 text-gray-500" />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      {/* Quick Live Activity Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-gray-200/90 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">Total Users</span>
            <span className="text-xl font-black text-gray-900 tabular-nums">{total}</span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-gray-100 text-gray-700 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200/90 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">Active Today / 7d</span>
            <span className="text-xl font-black text-emerald-700 tabular-nums">
              {activeTodayCount} <span className="text-xs font-semibold text-gray-400">/ {active7dCount} in 7d</span>
            </span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Flame className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200/90 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">Gmail / Google Signups</span>
            <span className="text-xl font-black text-gray-900 tabular-nums">{googleCount}</span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Mail className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-200/90 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">Connected Channels</span>
            <span className="text-xl font-black text-gray-900 tabular-nums">{channelsTotal}</span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#EEF9CE] text-[#284708] flex items-center justify-center">
            <Share2 className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-gray-200/90 shadow-2xs flex flex-wrap items-center gap-3">
        <form onSubmit={handleSearchSubmit} className="flex-1 min-w-[220px]">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (!e.target.value) onSearchChange('');
              }}
              placeholder="Search by name, Gmail/email, or user ID..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-gray-200 bg-gray-50/50 focus:bg-white focus:outline-hidden focus:border-gray-900 transition-all text-gray-800 placeholder:text-gray-400"
            />
          </div>
        </form>

        {/* Daily Activity Quick Filter Chips */}
        <div className="bg-gray-100 p-1 rounded-xl flex flex-wrap items-center gap-1 border border-gray-200/70">
          {[
            { id: 'all', label: 'All Users' },
            { id: 'today', label: 'Active Today' },
            { id: '7d', label: 'Active 7d' },
            { id: 'daily', label: 'Returning (2+ Days)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActivityScope(tab.id as typeof activityScope)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                activityScope === tab.id
                  ? 'bg-white text-gray-900 shadow-2xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center space-x-2">
          <span className="text-xs text-gray-400 font-medium">Status:</span>
          <select
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-gray-200 bg-white text-gray-700 focus:outline-hidden cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        <div className="flex items-center space-x-2">
          <span className="text-xs text-gray-400 font-medium">Plan:</span>
          <select
            onChange={(e) => onPlanFilterChange(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-gray-200 bg-white text-gray-700 focus:outline-hidden cursor-pointer"
          >
            <option value="all">All Plans</option>
            <option value="free">Free</option>
            <option value="starter">Starter</option>
            <option value="pro">Pro</option>
            <option value="growth">Growth</option>
            <option value="agency">Agency</option>
          </select>
        </div>
      </div>

      {/* Users Data Table */}
      <div className="bg-white rounded-2xl border border-gray-200/90 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50/70 text-gray-400 text-[10px] font-bold uppercase tracking-wider">
                <th className="py-3 px-4">User &amp; Gmail / Auth</th>
                <th className="py-3 px-4">Joined PlanPoster</th>
                <th className="py-3 px-4">Daily Usage (Last 14d)</th>
                <th className="py-3 px-4">Last Login &amp; Time</th>
                <th className="py-3 px-4">Connected Channels</th>
                <th className="py-3 px-4">Features &amp; Posts</th>
                <th className="py-3 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {isLoading && users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-gray-400 animate-pulse">
                    Loading user usage records from Supabase...
                  </td>
                </tr>
              ) : displayedUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-gray-400">
                    No users match the selected filters.
                  </td>
                </tr>
              ) : (
                displayedUsers.map((u) => {
                  const activeDateSet = new Set(u.activeDates || []);
                  const lastActiveDate = u.activeDates?.[0];
                  const rel = formatRelativeDayBadge(lastActiveDate, todayIso, yesterdayIso);
                  const isGoogle = u.authProvider === 'google' || u.email?.toLowerCase().endsWith('@gmail.com');

                  return (
                    <tr
                      key={u.id}
                      onClick={() => setSelectedUser(u)}
                      className="hover:bg-gray-50/70 transition-colors cursor-pointer group"
                    >
                      {/* Customer Name, Gmail/Email & Auth Method */}
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-8 h-8 rounded-full bg-linear-to-tr from-gray-900 to-gray-700 text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {u.fullName ? u.fullName.charAt(0).toUpperCase() : u.email.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-gray-900 truncate group-hover:text-[#182B1E] transition-colors">
                                {u.fullName || 'Customer'}
                              </span>
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase shrink-0 ${
                                  isGoogle
                                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                    : 'bg-gray-100 text-gray-600 border border-gray-200'
                                }`}
                              >
                                {isGoogle ? 'Google Gmail' : 'Email'}
                              </span>
                            </div>
                            <div className="text-[11px] text-gray-500 truncate">{u.email}</div>
                          </div>
                        </div>
                      </td>

                      {/* Exact Joined Date & Time */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-[11px] font-semibold text-gray-800">
                          {formatExactDateTime(u.registeredAt)}
                        </div>
                        <div className="text-[10px] text-gray-400">
                          Plan: <span className="capitalize font-semibold text-gray-600">{u.plan}</span>
                        </div>
                      </td>

                      {/* Last 14 Days Activity Spark Bar + Total Active Days */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-0.5 mb-1" title="Last 14 calendar days ending today">
                          {last14Days.map((iso) => {
                            const active = activeDateSet.has(iso);
                            return (
                              <span
                                key={iso}
                                title={`${iso}: ${active ? 'Active' : 'Inactive'}`}
                                className={`w-2 h-4 rounded-xs transition-colors ${
                                  active ? 'bg-[#65C41D]' : 'bg-gray-100'
                                }`}
                              />
                            );
                          })}
                        </div>
                        <div className="text-[10px] text-gray-500 font-semibold tabular-nums">
                          {u.activeDays7d ?? 0}/7d · {u.totalActiveDays ?? 1} total days
                          {(u.dailyStreak || 0) >= 2 && (
                            <span className="ml-1 text-emerald-700 font-bold">· {u.dailyStreak}d streak</span>
                          )}
                        </div>
                      </td>

                      {/* Last Seen & Time Spent */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${rel.tone}`}>
                          {rel.label}
                        </span>
                        <div className="text-[10px] text-gray-500 mt-1">
                          {formatExactDateTime(u.lastActiveAt)}
                        </div>
                        <div className="text-[10px] text-gray-400 flex items-center gap-1 mt-0.5 tabular-nums">
                          <Clock className="w-2.5 h-2.5" />
                          <span>{(u.totalActiveMinutes || 0).toFixed(1)} min total</span>
                        </div>
                      </td>

                      {/* Connected Channels + Exact Connected Dates */}
                      <td className="py-3 px-4">
                        {u.connectedAccounts && u.connectedAccounts.length > 0 ? (
                          <div className="space-y-1">
                            {u.connectedAccounts.slice(0, 2).map((acc) => (
                              <div key={acc.id} className="flex items-center gap-1.5 text-[11px]">
                                <PlatformLogo platform={acc.platform as never} className="w-3.5 h-3.5 shrink-0" />
                                <span className="font-semibold text-gray-800 truncate max-w-[110px]">
                                  @{acc.username}
                                </span>
                                <span className="text-[10px] text-gray-400 shrink-0">
                                  ({new Date(acc.connectedAt).toLocaleDateString()})
                                </span>
                              </div>
                            ))}
                            {u.connectedAccounts.length > 2 && (
                              <span className="text-[10px] font-bold text-gray-500">
                                +{u.connectedAccounts.length - 2} more
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-400">No channels yet</span>
                        )}
                      </td>

                      {/* Features Used & Posts */}
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1 max-w-[180px] mb-1">
                          {(u.featuresUsed || []).slice(0, 3).map((f) => (
                            <span
                              key={f.name}
                              className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 text-[9px] font-semibold"
                            >
                              {f.name} ({f.count})
                            </span>
                          ))}
                        </div>
                        <div className="text-[10px] text-gray-500">
                          <strong className="text-[#386646]">{u.postsCount.published} pub</strong> ·{' '}
                          <strong className="text-blue-600">{u.postsCount.scheduled} sched</strong>{' '}
                          <span className="text-gray-400">({u.postsCount.total} total)</span>
                        </div>
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        <span className="text-xs font-bold text-gray-500 group-hover:text-gray-900 inline-flex items-center transition-colors">
                          Inspect
                          <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-3.5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
          <div>
            Showing <strong className="text-gray-900">{displayedUsers.length}</strong> of{' '}
            <strong className="text-gray-900">{total}</strong> users
          </div>

          <div className="flex items-center space-x-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="p-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-bold text-gray-700">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="p-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Customer Detail Profile Modal */}
      {selectedUser && (
        <UserDetailModal
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
          onUpdateStatus={onUpdateUserStatus}
          onUpdatePlan={onUpdateUserPlan}
          onRefresh={onRefresh}
        />
      )}
    </div>
  );
};
