'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AdminLoginGate } from '@/components/admin/AdminLoginGate';
import { GrowthTelemetryView, GrowthPreset } from '@/components/admin/GrowthTelemetryView';
import type { GrowthTelemetryPayload } from '@/app/api/admin/growth/route';
import { ArrowLeft, Crown, Loader2, LogOut } from 'lucide-react';

const GROWTH_CACHE_KEY = 'pb_admin_growth_cache_v1';
const GROWTH_CACHE_MAX_AGE_MS = 60_000;

interface CachedGrowthEntry {
  ts: number;
  preset: GrowthPreset;
  data: GrowthTelemetryPayload;
}

function readGrowthCache(): CachedGrowthEntry | null {
  try {
    const raw = sessionStorage.getItem(GROWTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedGrowthEntry;
    if (!parsed?.data || !parsed?.ts) return null;
    if (Date.now() - parsed.ts > GROWTH_CACHE_MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeGrowthCache(preset: GrowthPreset, data: GrowthTelemetryPayload) {
  try {
    sessionStorage.setItem(
      GROWTH_CACHE_KEY,
      JSON.stringify({ ts: Date.now(), preset, data })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export default function AdminGrowthPage() {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [ownerEmail, setOwnerEmail] = useState<string>('planposter.team@gmail.com');
  const [preset, setPreset] = useState<GrowthPreset>('all');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [data, setData] = useState<GrowthTelemetryPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const initialFetchDoneRef = useRef(false);
  const presetRef = useRef<GrowthPreset>('all');
  const customStartRef = useRef<string>('');
  const customEndRef = useRef<string>('');

  const fetchGrowth = useCallback(
    async (
      targetPreset: GrowthPreset = presetRef.current,
      start: string = customStartRef.current,
      end: string = customEndRef.current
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
          const payload = json.data as GrowthTelemetryPayload;
          setData(payload);
          writeGrowthCache(targetPreset, payload);
          if (!customStartRef.current && payload.window?.startDate) {
            customStartRef.current = payload.window.startDate;
            setCustomStart(payload.window.startDate);
          }
          if (!customEndRef.current && payload.window?.endDate) {
            customEndRef.current = payload.window.endDate;
            setCustomEnd(payload.window.endDate);
          }
        }
      } catch (err) {
        console.warn('[AdminGrowthPage] Fetch error:', err);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const cached = readGrowthCache();
      if (cached) {
        presetRef.current = cached.preset;
        setPreset(cached.preset);
        setData(cached.data);
        if (cached.data.window?.startDate) {
          customStartRef.current = cached.data.window.startDate;
          setCustomStart(cached.data.window.startDate);
        }
        if (cached.data.window?.endDate) {
          customEndRef.current = cached.data.window.endDate;
          setCustomEnd(cached.data.window.endDate);
        }
      }
    });

    async function checkAuth() {
      try {
        const res = await fetch('/api/admin/auth/me');
        const json = await res.json();
        if (!active) return;
        if (res.ok && json.authenticated) {
          setIsAuthenticated(true);
          if (json.email) setOwnerEmail(json.email);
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
  }, []);

  useEffect(() => {
    if (!isAuthenticated || initialFetchDoneRef.current) return;
    initialFetchDoneRef.current = true;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        void fetchGrowth(presetRef.current, customStartRef.current, customEndRef.current);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, fetchGrowth]);

  useEffect(() => {
    if (!isAuthenticated || !autoRefresh) return;
    const id = setInterval(() => {
      void fetchGrowth(presetRef.current, customStartRef.current, customEndRef.current);
    }, 30_000);
    return () => clearInterval(id);
  }, [isAuthenticated, autoRefresh, fetchGrowth]);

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
            presetRef.current = nextPreset;
            setPreset(nextPreset);
            if (nextPreset !== 'custom') {
              void fetchGrowth(nextPreset, '', '');
            }
          }}
          onCustomRangeApply={(s, e) => {
            customStartRef.current = s;
            customEndRef.current = e;
            presetRef.current = 'custom';
            setCustomStart(s);
            setCustomEnd(e);
            setPreset('custom');
            void fetchGrowth('custom', s, e);
          }}
          onRefresh={() => void fetchGrowth(presetRef.current, customStartRef.current, customEndRef.current)}
          onOpenUserProfile={(userEmailOrId) => {
            router.push(`/admin?tab=users&search=${encodeURIComponent(userEmailOrId)}`);
          }}
          isStandalonePage
        />
      </main>
    </div>
  );
}
