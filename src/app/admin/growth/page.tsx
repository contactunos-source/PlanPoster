'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { AdminLoginGate } from '@/components/admin/AdminLoginGate';
import { GrowthTelemetryView, GrowthPreset } from '@/components/admin/GrowthTelemetryView';
import type { GrowthTelemetryPayload } from '@/app/api/admin/growth/route';
import { ArrowLeft, Crown, Loader2, LogOut } from 'lucide-react';

export default function AdminGrowthPage() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [ownerEmail, setOwnerEmail] = useState<string>('planposter.team@gmail.com');
  const [preset, setPreset] = useState<GrowthPreset>('all');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [data, setData] = useState<GrowthTelemetryPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch('/api/admin/auth/me');
        const json = await res.json();
        if (res.ok && json.authenticated) {
          setIsAuthenticated(true);
          if (json.email) setOwnerEmail(json.email);
        } else {
          setIsAuthenticated(false);
        }
      } catch {
        setIsAuthenticated(false);
      }
    }
    checkAuth();
  }, []);

  const fetchGrowth = useCallback(
    async (
      targetPreset: GrowthPreset = preset,
      start: string = customStart,
      end: string = customEnd
    ) => {
      setIsLoading(true);
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
        const params = new URLSearchParams({
          preset: targetPreset,
          tz,
        });
        if (targetPreset === 'custom' && start && end) {
          params.set('startDate', start);
          params.set('endDate', end);
        }
        const res = await fetch(`/api/admin/growth?${params.toString()}`);
        const json = await res.json();
        if (json.success && json.data) {
          setData(json.data as GrowthTelemetryPayload);
          if (!customStart && json.data.window?.startDate) setCustomStart(json.data.window.startDate);
          if (!customEnd && json.data.window?.endDate) setCustomEnd(json.data.window.endDate);
        }
      } catch (err) {
        console.warn('[AdminGrowthPage] Fetch error:', err);
      } finally {
        setIsLoading(false);
      }
    },
    [preset, customStart, customEnd]
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void fetchGrowth(preset, customStart, customEnd);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, preset, customStart, customEnd, fetchGrowth]);

  useEffect(() => {
    if (!isAuthenticated || !autoRefresh) return;
    const id = setInterval(() => {
      fetchGrowth(preset, customStart, customEnd);
    }, 30_000);
    return () => clearInterval(id);
  }, [isAuthenticated, autoRefresh, preset, customStart, customEnd, fetchGrowth]);

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/auth/logout', { method: 'POST' });
    } finally {
      setIsAuthenticated(false);
    }
  };

  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="flex flex-col items-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-gray-900" />
          <span className="text-xs font-semibold text-gray-500">
            Verifying Owner Security Session...
          </span>
        </div>
      </div>
    );
  }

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

  return (
    <div className="min-h-screen bg-[#F5F7FA] font-sans text-gray-900">
      {/* Slim Top Admin Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-200/80 px-5 sm:px-8 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Admin Console</span>
            </Link>
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-gray-500">
              <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span>Dedicated Launch &amp; Retention Analytics</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden md:inline text-xs font-semibold text-gray-500">{ownerEmail}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 hover:bg-rose-50 hover:text-rose-600 text-xs font-semibold text-gray-700 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
        <GrowthTelemetryView
          data={data}
          isLoading={isLoading}
          preset={preset}
          customStart={customStart}
          customEnd={customEnd}
          autoRefresh={autoRefresh}
          onToggleAutoRefresh={() => setAutoRefresh((v) => !v)}
          onPresetChange={(nextPreset) => {
            setPreset(nextPreset);
            if (nextPreset !== 'custom') {
              fetchGrowth(nextPreset, '', '');
            }
          }}
          onCustomRangeApply={(s, e) => {
            setCustomStart(s);
            setCustomEnd(e);
            setPreset('custom');
            fetchGrowth('custom', s, e);
          }}
          onRefresh={() => fetchGrowth(preset, customStart, customEnd)}
          isStandalonePage
        />
      </main>
    </div>
  );
}
