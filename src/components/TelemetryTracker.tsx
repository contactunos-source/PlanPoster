'use client';

import { useEffect, useRef } from 'react';
import { getAuthHeaders } from '@/lib/supabase';

const DEVICE_ID_KEY = 'pb_device_id_v1';
const SESSION_ID_KEY = 'pb_telemetry_sid_v1';
const HEARTBEAT_INTERVAL_MS = 30_000;

function getOrCreateIds(): { deviceId: string; sessionId: string } {
  let deviceId = 'dev_unknown';
  let sessionId = `sess_${Date.now()}`;

  try {
    const storedDev = localStorage.getItem(DEVICE_ID_KEY);
    if (storedDev && storedDev.trim()) {
      deviceId = storedDev;
    } else {
      deviceId = `dev_${crypto.randomUUID()}`;
      localStorage.setItem(DEVICE_ID_KEY, deviceId);
    }
  } catch {}

  try {
    const storedSess = sessionStorage.getItem(SESSION_ID_KEY);
    if (storedSess && storedSess.trim()) {
      sessionId = storedSess;
    } else {
      sessionId = `sess_${crypto.randomUUID()}`;
      sessionStorage.setItem(SESSION_ID_KEY, sessionId);
    }
  } catch {}

  return { deviceId, sessionId };
}

function resolveUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

export async function sendTelemetryPing(params: {
  userId?: string;
  eventType?: string;
  deltaSeconds?: number;
  path?: string;
  metadata?: Record<string, unknown>;
  keepalive?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined' || !params.userId || params.userId === 'usr_guest_demo') {
    return;
  }

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    if (!headers['Authorization']) return;

    const { deviceId, sessionId } = getOrCreateIds();
    await fetch('/api/telemetry/heartbeat', {
      method: 'POST',
      headers,
      keepalive: Boolean(params.keepalive),
      body: JSON.stringify({
        sessionId,
        deviceId,
        deltaSeconds: Math.max(0, Math.round(params.deltaSeconds || 0)),
        path: params.path || window.location.pathname,
        eventType: params.eventType || 'heartbeat',
        tz: resolveUserTimezone(),
        metadata: params.metadata || {},
      }),
    });
  } catch {
    // Non-blocking background telemetry
  }
}

interface TelemetryTrackerProps {
  userId?: string;
  activeTab?: string;
}

/**
 * Visibility-aware real-time session & engagement telemetry component.
 * Records genuine active seconds and product events for signed-in users only.
 */
export function TelemetryTracker({ userId, activeTab }: TelemetryTrackerProps) {
  const lastBeatMsRef = useRef<number>(0);
  const sessionStartedForUserRef = useRef<string | null>(null);
  const lastTabRef = useRef<string | undefined>(activeTab);
  const activeTabRef = useRef<string | undefined>(activeTab);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    if (!userId || userId === 'usr_guest_demo') return;

    lastBeatMsRef.current = Date.now();

    if (sessionStartedForUserRef.current !== userId) {
      sessionStartedForUserRef.current = userId;
      sendTelemetryPing({
        userId,
        eventType: 'session_start',
        deltaSeconds: 0,
        metadata: activeTabRef.current ? { tab: activeTabRef.current } : {},
      });
    }

    const flushActiveTime = (eventType: string, keepalive: boolean = false) => {
      const now = Date.now();
      const rawSecs = Math.round((now - lastBeatMsRef.current) / 1000);
      lastBeatMsRef.current = now;
      const clampedSecs = Math.min(90, Math.max(0, rawSecs));
      if (clampedSecs > 0 || eventType !== 'heartbeat') {
        sendTelemetryPing({
          userId,
          eventType,
          deltaSeconds: clampedSecs,
          keepalive,
          metadata: activeTabRef.current ? { tab: activeTabRef.current } : {},
        });
      }
    };

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        flushActiveTime('heartbeat', false);
      } else {
        lastBeatMsRef.current = Date.now();
      }
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushActiveTime('heartbeat', true);
      } else {
        lastBeatMsRef.current = Date.now();
        sendTelemetryPing({ userId, eventType: 'tab_resumed', deltaSeconds: 0 });
      }
    };

    const handlePageHide = () => {
      flushActiveTime('heartbeat', true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || userId === 'usr_guest_demo') return;
    if (activeTab && activeTab !== lastTabRef.current) {
      lastTabRef.current = activeTab;
      const timer = setTimeout(() => {
        sendTelemetryPing({
          userId,
          eventType: 'tab_view',
          deltaSeconds: 0,
          metadata: { tab: activeTab },
        });
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [userId, activeTab]);

  return null;
}
