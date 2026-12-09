import { NextRequest, NextResponse } from 'next/server';
import { verifyOwnerRequest } from '@/lib/admin/auth';
import { getServerSupabaseClient } from '@/lib/publishGuard';

export interface GrowthKpis {
  accountsCreated: number;
  accountsAllTime: number;
  accountsWithChannel: number;
  allTimeWithChannel: number;
  channelConnectedPct: number;
  allTimeChannelConnectedPct: number;
  peakDau: number;
  peakDauDate: string | null;
  peakDayDevices: number;
  day1RetentionPct: number;
  day1RetainedCount: number;
  day1EligibleCount: number;
  largestCohortSize: number;
  largestCohortDate: string | null;
  latestDayLabel: string;
  latestReturningPct: number;
  latestReturningCount: number;
  latestTotalActives: number;
  medianSessionMinutes: number;
  avgPeakMinutes: number;
  peakDurationDate: string | null;
  timedSessionsCount: number;
  accountsPosted: number;
  accountsPostedPct: number;
  postersReturnPct: number;
  nonPostersReturnPct: number;
  totalPosts: number;
  publishedPosts: number;
  scheduledPosts: number;
  failedPosts: number;
  draftPosts: number;
  channelDispatches: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalViews: number;
  totalImpressions: number;
  totalEngagement: number;
}

export interface GrowthDailyActiveUser {
  id: string;
  email: string;
  fullName: string;
  authProvider: string;
  isNew: boolean;
}

export interface GrowthDailyPoint {
  date: string;
  label: string;
  newAccounts: number;
  dau: number;
  returningUsers: number;
  devices: number;
  postsCreated: number;
  avgMinutes: number;
  activeUsers?: GrowthDailyActiveUser[];
}

export interface GrowthCohortUser {
  id: string;
  email: string;
  fullName: string;
  authProvider: string;
  joinedAt: string;
  lastActiveAt: string;
  lastActiveDate: string | null;
  totalActiveDays: number;
  activeDays7d: number;
  totalActiveMinutes: number;
  hasChannel: boolean;
}

export interface GrowthCohortRow {
  cohortDate: string;
  label: string;
  shortLabel?: string;
  accounts: number;
  day1Count: number | null;
  day1Pct: number | null;
  day2Count: number | null;
  day2Pct: number | null;
  day3Count: number | null;
  day3Pct: number | null;
  week1Count?: number | null;
  week1Pct?: number | null;
  week2Count?: number | null;
  week2Pct?: number | null;
  monthPlusCount?: number | null;
  monthPlusPct?: number | null;
  recent7dCount?: number;
  recent7dPct?: number;
  lastActiveLabel?: string | null;
  lastActiveDate?: string | null;
  users?: GrowthCohortUser[];
}

export interface GrowthUserRetentionProfile {
  id: string;
  email: string;
  fullName: string;
  authProvider: string;
  joinedAt: string;
  signupDate: string;
  lastSignInAt: string | null;
  lastActiveAt: string;
  lastActiveDate: string | null;
  totalActiveDays: number;
  activeDays7d: number;
  activeDays30d: number;
  totalActiveMinutes: number;
  activeDates: string[];
  channels: Array<{
    platform: string;
    username: string;
    displayName: string;
    connectedAt: string;
    status: string;
  }>;
  topFeatures: Array<{
    tab: string;
    count: number;
  }>;
  deviceCategory: string;
}

export interface GrowthTelemetryPayload {
  window: {
    startDate: string;
    endDate: string;
    todayDate?: string;
    startLabel: string;
    endLabel: string;
    daysCount: number;
    earliestSignupDate: string;
    timezone: string;
    cutoffTime: string;
    preset: string;
  };
  kpis: GrowthKpis;
  dailySeries: GrowthDailyPoint[];
  cohorts: GrowthCohortRow[];
  userRetentionProfiles?: GrowthUserRetentionProfile[];
  footer: {
    verifiedAccounts: number;
    connectedChannels: number;
    platformBreakdown: Record<string, number>;
    mobileSharePct: number;
    activeWorkspaces: number;
    paidSubscriptions: number;
    totalRevenue: number;
  };
  recentEvents: Array<{
    id: string;
    userId?: string;
    eventType: string;
    actorEmail: string;
    actorName?: string;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
}

function getTodayInTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function addDaysIso(dateIso: string, deltaDays: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const auth = verifyOwnerRequest(req);
  if (!auth.valid) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized: Owner access required' },
      { status: 401 }
    );
  }

  const client = getServerSupabaseClient();
  if (!client) {
    return NextResponse.json(
      { success: false, error: 'Supabase client is not configured' },
      { status: 500 }
    );
  }

  try {
    const url = new URL(req.url);
    const preset = (url.searchParams.get('preset') || 'all').toLowerCase();
    const tz = (url.searchParams.get('tz') || 'Asia/Kolkata').trim() || 'Asia/Kolkata';
    const customStart = url.searchParams.get('startDate') || '';
    const customEnd = url.searchParams.get('endDate') || '';

    const todayIso = getTodayInTz(tz);
    let pStart: string | null = null;
    let pEnd: string | null = todayIso;

    if (preset === 'custom' && ISO_DATE_RE.test(customStart) && ISO_DATE_RE.test(customEnd)) {
      pStart = customStart <= customEnd ? customStart : customEnd;
      pEnd = customEnd >= customStart ? customEnd : customStart;
    } else if (preset === 'today') {
      pStart = todayIso;
    } else if (preset === '6d') {
      pStart = addDaysIso(todayIso, -5);
    } else if (preset === '7d') {
      pStart = addDaysIso(todayIso, -6);
    } else if (preset === '14d') {
      pStart = addDaysIso(todayIso, -13);
    } else if (preset === '30d') {
      pStart = addDaysIso(todayIso, -29);
    } else if (preset === '90d') {
      pStart = addDaysIso(todayIso, -89);
    } else if (preset === 'launch6d') {
      pStart = '2020-01-01';
    } else {
      // 'all': NULL lets Postgres resolve exact earliestSignupDate -> todayIso in 1 single RPC call
      pStart = null;
    }

    const initial = await client.rpc('get_admin_growth_metrics', {
      p_start_date: pStart,
      p_end_date: pEnd,
      p_tz: tz,
    });

    if (initial.error) {
      return NextResponse.json(
        { success: false, error: initial.error.message || 'Failed to compute growth telemetry' },
        { status: 500 }
      );
    }

    let data = initial.data;
    const payload = data as GrowthTelemetryPayload | null;
    if (payload && preset === 'launch6d' && payload.window?.earliestSignupDate) {
      const exactStart = payload.window.earliestSignupDate;
      const exactEnd = addDaysIso(exactStart, 5);
      const clampedEnd = exactEnd > todayIso ? todayIso : exactEnd;

      const refined = await client.rpc('get_admin_growth_metrics', {
        p_start_date: exactStart,
        p_end_date: clampedEnd,
        p_tz: tz,
      });

      if (!refined.error && refined.data) {
        data = refined.data;
      }
    }

    const finalPayload = data as GrowthTelemetryPayload;

    return NextResponse.json({
      success: true,
      data: {
        ...finalPayload,
        window: {
          ...finalPayload.window,
          preset,
        },
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load growth analytics';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
