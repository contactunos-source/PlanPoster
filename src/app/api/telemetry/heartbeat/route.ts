import { NextRequest, NextResponse } from 'next/server';
import { getServerSupabaseClient } from '@/lib/publishGuard';

function parseUaInfo(req: NextRequest) {
  const ua = req.headers.get('user-agent') || '';
  let deviceCategory = 'desktop';
  if (/ipad|tablet/i.test(ua)) deviceCategory = 'tablet';
  else if (/mobile|android|iphone|ipod/i.test(ua)) deviceCategory = 'mobile';

  let os = 'Windows';
  if (/windows/i.test(ua)) os = 'Windows';
  else if (/macintosh|mac os x/i.test(ua)) os = 'macOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Chrome';
  if (/edg/i.test(ua)) browser = 'Edge';
  else if (/opr|opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios/i.test(ua)) browser = deviceCategory === 'mobile' ? 'Chrome Mobile' : 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = deviceCategory === 'mobile' ? 'Safari Mobile' : 'Safari';

  return { deviceCategory, os, browser };
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const jwt = match?.[1]?.trim();

    if (!jwt) {
      return NextResponse.json({ recorded: false, reason: 'auth_required' }, { status: 401 });
    }

    const client = getServerSupabaseClient();
    if (!client) {
      return NextResponse.json({ recorded: false, reason: 'db_unconfigured' }, { status: 500 });
    }

    // Cryptographically verify active session identity — never trust arbitrary client userId
    const { data: userData, error: authErr } = await client.auth.getUser(jwt);
    const verifiedUserId = userData?.user?.id;
    if (authErr || !verifiedUserId) {
      return NextResponse.json({ recorded: false, reason: 'invalid_session' }, { status: 401 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      sessionId?: string;
      deviceId?: string;
      deltaSeconds?: number;
      path?: string;
      eventType?: string;
      tz?: string;
      metadata?: Record<string, unknown>;
    };

    const sessionId =
      typeof body.sessionId === 'string' && body.sessionId.trim()
        ? body.sessionId.trim().slice(0, 128)
        : `sess_${verifiedUserId.slice(0, 8)}`;

    const deviceId =
      typeof body.deviceId === 'string' && body.deviceId.trim()
        ? body.deviceId.trim().slice(0, 128)
        : null;

    const deltaSeconds = Math.min(90, Math.max(0, Math.round(Number(body.deltaSeconds) || 0)));
    const { deviceCategory, browser, os } = parseUaInfo(req);

    const { data, error } = await client.rpc('record_user_heartbeat', {
      p_user_id: verifiedUserId,
      p_session_id: sessionId,
      p_device_id: deviceId,
      p_device_category: deviceCategory,
      p_browser: browser,
      p_os: os,
      p_delta_seconds: deltaSeconds,
      p_path: typeof body.path === 'string' ? body.path.slice(0, 200) : null,
      p_event_type: typeof body.eventType === 'string' ? body.eventType.slice(0, 64) : 'heartbeat',
      p_tz: typeof body.tz === 'string' && body.tz.trim() ? body.tz.trim().slice(0, 64) : 'Asia/Kolkata',
      p_metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : {},
    });

    if (error) {
      return NextResponse.json({ recorded: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      ...(typeof data === 'object' && data ? data : { recorded: true }),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Telemetry heartbeat error';
    return NextResponse.json({ recorded: false, error: msg }, { status: 500 });
  }
}
