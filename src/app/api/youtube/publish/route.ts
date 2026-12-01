import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import { supabase } from '@/lib/supabase';
import { getSafeAccessToken, decryptToken, encryptToken } from '@/lib/encryption';
import { authorizeAndReservePublishRequest } from '@/lib/publishGuard';

export const maxDuration = 60;

/**
 * YouTube Video Publishing Endpoint using YouTube Data API v3
 * Supports:
 * 1. Resumable Upload protocol to upload video binary
 * 2. Title, Description, Tags, Category, and Privacy status (Public, Unlisted, Private)
 * 3. Native YouTube scheduled publishing via status.publishAt
 * 4. Automatic token refresh using refresh_token if access_token is expired
 * 5. Optional custom thumbnail upload
 */

async function refreshGoogleAccessToken(refreshToken: string): Promise<string | null> {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.YOUTUBE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.YOUTUBE_CLIENT_SECRET;

  if (!clientId || !clientSecret || !refreshToken) return null;

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    const data = await res.json();
    if (data.access_token) {
      console.log('[YouTube Publish] Access token refreshed successfully');
      return data.access_token;
    }
  } catch (err) {
    console.warn('[YouTube Publish] Token refresh warning:', err);
  }
  return null;
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const guard = await authorizeAndReservePublishRequest(req, body);
  if (!guard.ok) return guard.response;

  const response = await handleYouTubePublish(body);
  if (!response.ok) {
    await guard.releaseIfStandaloneFailure();
  }
  return response;
}

async function handleYouTubePublish(body: Record<string, any>) {
  try {
    let {
      channelId,
      accessToken,
      refreshToken,
      title,
      description,
      tags = [],
      mediaUrl,
      thumbnailUrl,
      privacyStatus = 'public',
      scheduledTimestamp,
      categoryId = '22',
      madeForKids = false,
      playlistId,
      recordingDate,
      videoLocation,
      containsSyntheticMedia,
      isAiGenerated,
    } = body;

    // 1. Content Validation: YouTube ONLY supports video files
    if (!mediaUrl) {
      return NextResponse.json(
        {
          success: false,
          error: 'YouTube requires a video file. Text-only posts cannot be published to YouTube.',
        },
        { status: 400 }
      );
    }

    const isVideo =
      /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(mediaUrl) ||
      mediaUrl.startsWith('data:video/') ||
      body.postType === 'video' ||
      body.postType === 'reel' ||
      body.postType === 'short';

    if (!isVideo) {
      return NextResponse.json(
        {
          success: false,
          error:
            'YouTube only supports video uploads (MP4, MOV, WEBM). Images and photo carousels cannot be published to YouTube.',
        },
        { status: 400 }
      );
    }

    // 2. Token Extraction, Decryption & Unpacking
    let currentToken = getSafeAccessToken(accessToken);
    let currentRefreshToken = refreshToken ? decryptToken(String(refreshToken).trim()) : undefined;

    if (!currentRefreshToken && accessToken) {
      const decryptedRaw = decryptToken(String(accessToken).trim());
      if (decryptedRaw.startsWith('{')) {
        try {
          const parsed = JSON.parse(decryptedRaw);
          if (parsed.refresh_token) {
            currentRefreshToken = parsed.refresh_token;
          }
        } catch {}
      }
    }

    if (!currentToken) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing YouTube access token. Please connect a valid YouTube channel.',
        },
        { status: 400 }
      );
    }

    // 3. Format Title & Description
    const videoTitle = (title || description?.split('\n')[0] || 'Scheduled Video').trim().slice(0, 100);
    const videoDescription = description || '';

    // 4. Video Buffer Resolution
    let videoBuffer: Buffer;
    let contentType = 'video/mp4';

    if (mediaUrl.startsWith('/uploads/')) {
      const localPath = path.join(process.cwd(), 'public', mediaUrl);
      videoBuffer = await readFile(localPath);
      if (mediaUrl.endsWith('.webm')) contentType = 'video/webm';
      if (mediaUrl.endsWith('.mov')) contentType = 'video/quicktime';
    } else if (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://')) {
      const fetchRes = await fetch(mediaUrl);
      if (!fetchRes.ok) {
        throw new Error(`Failed to fetch video asset from URL: ${fetchRes.statusText}`);
      }
      const arrayBuf = await fetchRes.arrayBuffer();
      videoBuffer = Buffer.from(arrayBuf);
      const ctHeader = fetchRes.headers.get('content-type');
      if (ctHeader) contentType = ctHeader;
    } else if (mediaUrl.startsWith('data:video/')) {
      const commaIdx = mediaUrl.indexOf(',');
      const meta = mediaUrl.slice(0, commaIdx);
      const mime = meta.split(';')[0].replace('data:', '');
      if (mime) contentType = mime;
      videoBuffer = Buffer.from(mediaUrl.slice(commaIdx + 1), 'base64');
    } else {
      throw new Error('Unsupported video media format.');
    }

    // Helper to perform YouTube Resumable Upload
    async function executeUpload(token: string) {
      // Configure snippet and status
      const isScheduled =
        scheduledTimestamp && new Date(scheduledTimestamp).getTime() > Date.now() + 60 * 1000;

      const videoMetadata: any = {
        snippet: {
          title: videoTitle,
          description: videoDescription,
          tags: Array.isArray(tags) ? tags.map((t: string) => String(t).trim()).filter(Boolean) : [],
          categoryId: String(categoryId || '22'),
        },
        status: {
          privacyStatus: isScheduled ? 'private' : (privacyStatus || 'public'),
          selfDeclaredMadeForKids: Boolean(madeForKids),
          containsSyntheticMedia: Boolean(containsSyntheticMedia ?? isAiGenerated),
        },
      };

      if (recordingDate) {
        videoMetadata.recordingDetails = {
          recordingDate: new Date(recordingDate).toISOString(),
        };
      }

      if (videoLocation) {
        videoMetadata.recordingDetails = {
          ...(videoMetadata.recordingDetails || {}),
          locationDescription: String(videoLocation).trim(),
        };
      }

      if (isScheduled) {
        videoMetadata.status.publishAt = new Date(scheduledTimestamp).toISOString();
      }

      // Step 1: Initiate Resumable Upload Session
      const parts = ['snippet', 'status'];
      if (videoMetadata.recordingDetails) parts.push('recordingDetails');
      const initUrl = `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=${parts.join(',')}`;

      const initRes = await fetch(initUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': contentType,
          'X-Upload-Content-Length': String(videoBuffer.length),
        },
        body: JSON.stringify(videoMetadata),
      });

      if (!initRes.ok) {
        const errJson = await initRes.json().catch(() => ({}));
        return {
          ok: false,
          status: initRes.status,
          error: errJson.error?.message || `YouTube initiation failed with status ${initRes.status}`,
        };
      }

      const uploadLocation = initRes.headers.get('location');
      if (!uploadLocation) {
        return { ok: false, error: 'YouTube did not return a valid upload location header.' };
      }

      // Step 2: Upload Video Binary to Resumable Location
      const uploadRes = await fetch(uploadLocation, {
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(videoBuffer.length),
        },
        body: new Uint8Array(videoBuffer),
      });

      const videoData = await uploadRes.json();
      if (!uploadRes.ok || !videoData.id) {
        return {
          ok: false,
          status: uploadRes.status,
          error: videoData.error?.message || `YouTube video upload failed (${uploadRes.status})`,
        };
      }

      let thumbnailApplied = false;
      let thumbnailWarning: string | undefined = undefined;

      // Step 3: Optional Custom Thumbnail Upload via YouTube thumbnails.set API
      if (thumbnailUrl && videoData.id) {
        try {
          let thumbBuf: Buffer | null = null;
          let thumbMime = 'image/jpeg';

          if (thumbnailUrl.startsWith('/uploads/')) {
            const localThumbPath = path.join(process.cwd(), 'public', thumbnailUrl);
            thumbBuf = await readFile(localThumbPath);
            if (thumbnailUrl.toLowerCase().endsWith('.png')) thumbMime = 'image/png';
            if (thumbnailUrl.toLowerCase().endsWith('.webp')) thumbMime = 'image/webp';
            if (thumbnailUrl.toLowerCase().endsWith('.gif')) thumbMime = 'image/gif';
          } else if (thumbnailUrl.startsWith('data:image/')) {
            const commaIdx = thumbnailUrl.indexOf(',');
            const meta = thumbnailUrl.slice(0, commaIdx);
            thumbMime = meta.split(';')[0].replace('data:', '') || 'image/jpeg';
            thumbBuf = Buffer.from(thumbnailUrl.slice(commaIdx + 1), 'base64');
          } else if (thumbnailUrl.startsWith('http://') || thumbnailUrl.startsWith('https://')) {
            const tRes = await fetch(thumbnailUrl);
            if (tRes.ok) {
              const ct = tRes.headers.get('content-type');
              if (ct) thumbMime = ct;
              thumbBuf = Buffer.from(await tRes.arrayBuffer());
            }
          }

          if (thumbBuf) {
            const thumbRes = await fetch(
              `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoData.id}`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': thumbMime,
                },
                body: new Uint8Array(thumbBuf),
              }
            );

            if (thumbRes.ok) {
              thumbnailApplied = true;
              console.log(`[YouTube Publish] Custom thumbnail applied successfully to video ${videoData.id}`);
            } else {
              const thumbErrJson = await thumbRes.json().catch(() => ({}));
              console.warn('[YouTube Publish] Thumbnail upload response:', thumbRes.status, thumbErrJson);
              thumbnailWarning =
                thumbErrJson.error?.message ||
                'Custom thumbnail upload was not accepted by YouTube. Your channel must be phone verified at youtube.com/verify to use custom thumbnails.';
            }
          }
        } catch (tErr: unknown) {
          const tMsg = tErr instanceof Error ? tErr.message : 'Thumbnail upload failed';
          console.warn('[YouTube Publish] Thumbnail upload warning:', tMsg);
          thumbnailWarning = tMsg;
        }
      }

      // Step 4: Optional Add to Channel Playlist via playlistItems.insert
      let playlistAdded = false;
      if (playlistId && videoData.id) {
        try {
          const plRes = await fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              snippet: {
                playlistId,
                resourceId: {
                  kind: 'youtube#video',
                  videoId: videoData.id,
                },
              },
            }),
          });
          if (plRes.ok) {
            playlistAdded = true;
            console.log(`[YouTube Publish] Video ${videoData.id} added to playlist ${playlistId}`);
          } else {
            const plErr = await plRes.json().catch(() => ({}));
            console.warn('[YouTube Publish] Playlist insert warning:', plErr);
          }
        } catch (plErr) {
          console.warn('[YouTube Publish] Playlist assignment error:', plErr);
        }
      }

      return {
        ok: true,
        data: videoData,
        thumbnailApplied,
        thumbnailWarning,
        playlistAdded,
      };
    }

    // Attempt upload with current token
    let result = await executeUpload(currentToken);

    // If 401 Unauthorized, look up database for refresh_token and attempt automatic refresh
    if (!result.ok && result.status === 401) {
      console.log('[YouTube Publish] Token expired (401), attempting automatic refresh...');
      
      if (!currentRefreshToken && supabase && channelId) {
        try {
          const { data: dbAcc } = await supabase
            .from('connected_accounts')
            .select('*')
            .or(`id.eq.${channelId},external_id.eq.${channelId},page_id.eq.${channelId}`)
            .maybeSingle();

          if (dbAcc?.refresh_token) {
            currentRefreshToken = decryptToken(dbAcc.refresh_token);
          } else if (dbAcc?.access_token) {
            const decAcc = decryptToken(dbAcc.access_token);
            if (decAcc.includes('refresh_token')) {
              try {
                const parsed = JSON.parse(decAcc);
                currentRefreshToken = parsed.refresh_token;
              } catch {}
            }
          }
        } catch (dbErr) {
          console.warn('[YouTube Publish] Failed to fetch refresh token from DB:', dbErr);
        }
      }

      if (currentRefreshToken) {
        const newToken = await refreshGoogleAccessToken(currentRefreshToken);
        if (newToken) {
          currentToken = newToken;
          result = await executeUpload(newToken);

          // Persist encrypted fresh access token to Supabase connected_accounts
          if (supabase && channelId) {
            try {
              const tokenBundle = JSON.stringify({
                access_token: newToken,
                refresh_token: currentRefreshToken,
                expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
              });
              await supabase
                .from('connected_accounts')
                .update({
                  access_token: encryptToken(tokenBundle),
                  token_expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
                })
                .or(`id.eq.${channelId},page_id.eq.${channelId}`);
            } catch (saveErr) {
              console.warn('[YouTube Publish] Failed to persist refreshed token:', saveErr);
            }
          }
        }
      }
    }

    if (!result.ok) {
      let friendlyError = result.error || 'Failed to publish video to YouTube.';
      if (
        result.status === 401 ||
        friendlyError.includes('invalid authentication credentials') ||
        friendlyError.includes('OAuth 2')
      ) {
        friendlyError =
          'YouTube session expired or missing valid authorization. Please reconnect your YouTube channel in Channels / Connections to refresh permissions.';
      }

      return NextResponse.json(
        {
          success: false,
          error: friendlyError,
        },
        { status: 400 }
      );
    }

    const videoId = result.data.id;
    const videoUrl = `https://youtu.be/${videoId}`;

    return NextResponse.json({
      success: true,
      videoId,
      videoUrl,
      channelId,
      title: result.data.snippet?.title || videoTitle,
      publishedAt: new Date().toISOString(),
      thumbnailApplied: result.thumbnailApplied,
      thumbnailWarning: result.thumbnailWarning,
      playlistAdded: result.playlistAdded,
      details: {
        id: videoId,
        url: videoUrl,
        privacyStatus: result.data.status?.privacyStatus || privacyStatus,
        publishAt: result.data.status?.publishAt,
        kind: result.data.kind,
        thumbnailApplied: result.thumbnailApplied,
        thumbnailWarning: result.thumbnailWarning,
      },
    });
  } catch (err: unknown) {
    console.error('[YouTube Publish] Unexpected error:', err);
    const msg = err instanceof Error ? err.message : 'Internal server error while publishing to YouTube';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
