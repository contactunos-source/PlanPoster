import { NextRequest, NextResponse } from 'next/server';
import { getServerSupabaseClient } from '@/lib/publishGuard';
import { getSafeAccessToken } from '@/lib/encryption';
import { mapDbAccountToAccount } from '@/lib/db';

export interface MetaAudioSearchResult {
  audioId: string;
  title: string;
  artist: string;
  durationMs?: number;
  coverUrl?: string;
}

function normalizeToken(raw: string): string {
  let clean = (raw || '').trim();
  if (clean.startsWith('enc:v1:')) {
    clean = getSafeAccessToken(clean);
  }
  if (clean.startsWith('{') && clean.includes('access_token')) {
    try {
      const parsed = JSON.parse(clean);
      clean = (parsed.access_token || clean).trim();
    } catch {}
  }
  return clean;
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const accountId = (url.searchParams.get('accountId') || '').trim();
    const workspaceIdParam = (url.searchParams.get('workspaceId') || '').trim();
    const q = (url.searchParams.get('q') || '').trim();

    const authHeader = req.headers.get('authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim() || undefined;
    const db = getServerSupabaseClient(jwt);
    if (!db) {
      return NextResponse.json({ available: false, tracks: [] });
    }

    let effectiveWsId = workspaceIdParam;
    if (!workspaceIdParam && accountId) {
      const { data: srcRow } = await db
        .from('connected_accounts')
        .select('workspace_id')
        .eq('id', accountId)
        .maybeSingle();
      if (srcRow?.workspace_id) {
        effectiveWsId = srcRow.workspace_id;
      }
    }

    if (!effectiveWsId) {
      return NextResponse.json({
        available: false,
        tracks: [],
        note: 'Connect an Instagram account to inspect Meta audio capabilities.',
      });
    }

    const { data: rows } = await db
      .from('connected_accounts')
      .select('*')
      .eq('workspace_id', effectiveWsId);

    const accounts = (rows || []).map(mapDbAccountToAccount);
    const targetIg =
      accounts.find((a) => a.platform === 'instagram' && a.id === accountId) ||
      accounts.find((a) => a.platform === 'instagram');

    if (!targetIg) {
      return NextResponse.json({
        available: false,
        tracks: [],
        note: 'Connect an Instagram account to inspect Meta audio capabilities.',
      });
    }

    let igId = (targetIg.pageId || targetIg.id || '').replace(/^ig_/, '');
    let fbToken = normalizeToken(targetIg.accessToken || '');

    // Meta /ig_audio search only supports Facebook-linked tokens (EAA...), never IGAA Instagram Login
    if (!fbToken || fbToken.startsWith('IG')) {
      const fbPages = accounts.filter((a) => a.platform === 'facebook' && a.accessToken);
      let linked = false;
      for (const fb of fbPages) {
        const tok = normalizeToken(fb.accessToken || '');
        const pgId = (fb.pageId || fb.id || '').replace(/^fb_/, '');
        if (!tok || !pgId) continue;
        try {
          const linkRes = await fetch(
            `https://graph.facebook.com/v20.0/${encodeURIComponent(pgId)}?fields=instagram_business_account&access_token=${encodeURIComponent(tok)}`,
            { next: { revalidate: 0 } }
          );
          const linkData = await linkRes.json().catch(() => null);
          if (linkData?.instagram_business_account?.id) {
            igId = linkData.instagram_business_account.id;
            fbToken = tok;
            linked = true;
            break;
          }
        } catch {}
      }

      if (!linked) {
        return NextResponse.json({
          available: false,
          tracks: [],
          note: 'Direct Instagram Login does not support Meta Music Library search. Use Built-in Soundtracks or upload an MP3/M4A audio file to embed real audio into Reels & Stories.',
        });
      }
    }

    const searchUrl = new URL('https://graph.facebook.com/v20.0/ig_audio');
    searchUrl.searchParams.set('audio_type', 'music');
    searchUrl.searchParams.set('user_id', igId);
    if (q) searchUrl.searchParams.set('q', q);
    searchUrl.searchParams.set('access_token', fbToken);

    const audioRes = await fetch(searchUrl.toString(), { next: { revalidate: 0 } });
    const audioData = await audioRes.json().catch(() => null);

    if (audioData?.error || !Array.isArray(audioData?.data)) {
      return NextResponse.json({
        available: false,
        tracks: [],
        note: 'Meta Music Library (/ig_audio) requires Facebook Business authorization. Built-in soundtracks and custom MP3/M4A audio files embed directly into your Reels & Stories.',
      });
    }

    const tracks: MetaAudioSearchResult[] = audioData.data
      .map((item: {
        audio_id?: string | number;
        id?: string | number;
        title?: string;
        display_artist?: string;
        duration_in_ms?: number;
        cover_artwork_thumbnail_uri?: string;
      }) => ({
        audioId: String(item.audio_id || item.id || ''),
        title: String(item.title || 'Licensed Track'),
        artist: String(item.display_artist || ''),
        durationMs: typeof item.duration_in_ms === 'number' ? item.duration_in_ms : undefined,
        coverUrl: item.cover_artwork_thumbnail_uri,
      }))
      .filter((t: MetaAudioSearchResult) => Boolean(t.audioId));

    return NextResponse.json({
      available: true,
      tracks,
    });
  } catch (err) {
    return NextResponse.json(
      {
        available: false,
        tracks: [],
        error: err instanceof Error ? err.message : 'Failed to search Instagram Audio API',
      },
      { status: 500 }
    );
  }
}
