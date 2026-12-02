import { NextRequest, NextResponse } from 'next/server';
import { getSafeAccessToken } from '@/lib/encryption';
import { authorizeAndReservePublishRequest } from '@/lib/publishGuard';
import {
  normalizeThreadsOptions,
  getValidThreadsPollOptions,
  buildThreadsTextEntities,
  isValidHttpUrl,
  validateThreadsPost,
} from '@/lib/threadsConfig';
import { ThreadsOptions } from '@/types/social';

export const maxDuration = 60;

/**
 * Publishes content to Meta Threads using the official Meta Threads API.
 * Supports Phase 1 capabilities (threads_basic + threads_content_publish):
 * 1. Text Threads (up to 500 characters) & Ghost Posts (is_ghost_post=true)
 * 2. Native Polls (poll_attachment on text posts, 2-4 options)
 * 3. Link Attachments (link_attachment)
 * 4. Alt Text (alt_text) & Spoilers (is_spoiler_media + text_entities)
 * 5. Single Photo, Video, and Multi-Item Carousel Threads (2-10 items)
 */
interface ThreadsPublishResult {
  success: boolean;
  postId: string;
  threadId: string;
  url: string;
}

interface ThreadsPublishRequestBody {
  threadsUserId?: string;
  accessToken?: string;
  message?: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  postType?: string;
  username?: string;
  threadsOptions?: Partial<ThreadsOptions>;
  threads?: Partial<ThreadsOptions>;
  isGhostPost?: boolean;
  [key: string]: unknown;
}

const recentThreadsPublishes = new Map<string, { timestamp: number; result: ThreadsPublishResult }>();

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as ThreadsPublishRequestBody;
  const guard = await authorizeAndReservePublishRequest(req, body);
  if (!guard.ok) return guard.response;

  const response = await handleThreadsPublish(body);
  if (!response.ok) {
    await guard.releaseIfStandaloneFailure();
  }
  return response;
}

interface MetaThreadsApiError {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  is_transient?: boolean;
  error_user_title?: string;
  error_user_msg?: string;
  fbtrace_id?: string;
}

function formatMetaThreadsError(err: MetaThreadsApiError | undefined, fallback: string): string {
  if (!err) return fallback;
  const primary = (err.error_user_msg || err.message || fallback).trim();
  const isGenericUnknown = primary.toLowerCase().includes('unknown error');
  const details: string[] = [];
  if (typeof err.code === 'number') details.push(`code ${err.code}`);
  if (typeof err.error_subcode === 'number') details.push(`subcode ${err.error_subcode}`);
  if (isGenericUnknown && details.length > 0) {
    return `${primary} (${details.join(', ')} — try a <=1440px JPG/PNG image or retry shortly)`;
  }
  return primary;
}

function isTransientMetaError(err?: MetaThreadsApiError): boolean {
  if (!err) return false;
  const msgLower = (err.message || '').toLowerCase();
  return Boolean(
    err.is_transient ||
      err.code === 1 ||
      err.code === 2 ||
      msgLower.includes('unknown error') ||
      msgLower.includes('temporarily unavailable') ||
      msgLower.includes('please try again')
  );
}

async function createThreadsContainer(
  cleanUserId: string,
  params: URLSearchParams,
  fallbackError: string
): Promise<string> {
  const endpoint = `https://graph.threads.net/v1.0/${encodeURIComponent(cleanUserId)}/threads`;

  const attemptCreate = async (requestParams: URLSearchParams) => {
    let lastErrorObj: MetaThreadsApiError | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, 1500));
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: requestParams.toString(),
      });
      const data = (await res.json()) as { id?: string; error?: MetaThreadsApiError };
      if (res.ok && data.id) {
        return { ok: true as const, id: String(data.id) };
      }
      lastErrorObj = data.error;
      if (!isTransientMetaError(data.error)) {
        break;
      }
    }
    return { ok: false as const, error: lastErrorObj };
  };

  const firstAttempt = await attemptCreate(params);
  if (firstAttempt.ok) {
    return firstAttempt.id;
  }

  // Fallback once without alt_text if Meta rejects or fails container creation while alt_text is present
  if (params.has('alt_text')) {
    const errLower = (firstAttempt.error?.message || '').toLowerCase();
    const shouldRetryWithoutAlt =
      isTransientMetaError(firstAttempt.error) ||
      firstAttempt.error?.code === 100 ||
      errLower.includes('invalid parameter') ||
      errLower.includes('alt_text');

    if (shouldRetryWithoutAlt) {
      console.warn('[Threads Container] Retrying container creation without alt_text:', firstAttempt.error);
      const fallbackParams = new URLSearchParams(params.toString());
      fallbackParams.delete('alt_text');
      const retryWithoutAlt = await attemptCreate(fallbackParams);
      if (retryWithoutAlt.ok) {
        return retryWithoutAlt.id;
      }
      console.error('[Threads Container Error after alt_text fallback]:', retryWithoutAlt.error);
      throw new Error(formatMetaThreadsError(retryWithoutAlt.error, fallbackError));
    }
  }

  console.error('[Threads Container Error]:', firstAttempt.error);
  throw new Error(formatMetaThreadsError(firstAttempt.error, fallbackError));
}

async function handleThreadsPublish(body: ThreadsPublishRequestBody) {
  try {
    const {
      threadsUserId,
      accessToken,
      message,
      mediaUrl,
      mediaUrls: rawMediaUrls,
      postType,
      threadsOptions: rawThreadsOptions,
      threads: rawThreadsAlias,
      isGhostPost: legacyGhostFlag,
    } = body;

    const mediaUrls: string[] = Array.isArray(rawMediaUrls) && rawMediaUrls.length > 0
      ? rawMediaUrls.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : typeof mediaUrl === 'string' && mediaUrl ? [mediaUrl] : [];

    if (!threadsUserId || !accessToken) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing Threads User ID or Access Token.',
        },
        { status: 400 }
      );
    }

    const rawOpts: Partial<ThreadsOptions> | null =
      rawThreadsOptions || rawThreadsAlias || (legacyGhostFlag ? { mode: 'ghost' } : null);
    const opts = normalizeThreadsOptions(rawOpts);
    const isGhostPost = opts.mode === 'ghost';
    const validPollOptions = !isGhostPost ? getValidThreadsPollOptions(opts.pollOptions) : [];
    const hasPoll = validPollOptions.length >= 2;

    // Ghost Posts and Polls are strictly text-only on Meta Threads API
    const effectiveMediaUrls = isGhostPost || hasPoll ? [] : mediaUrls;
    const cleanMessage = typeof message === 'string' ? message.trim() : '';

    const validationErrors = validateThreadsPost(cleanMessage, effectiveMediaUrls.length, opts);
    if (validationErrors.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: validationErrors[0],
        },
        { status: 400 }
      );
    }

    const cleanUserId = threadsUserId.trim().replace(/^th_/, '');
    const token = getSafeAccessToken(accessToken);
    if (!token) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing Threads Access Token. Please reconnect Threads in Connections.',
        },
        { status: 400 }
      );
    }

    const altText = opts.altText?.replace(/\s+/g, ' ').trim().slice(0, 1000) || '';
    const linkAttachment =
      !isGhostPost && !hasPoll && isValidHttpUrl(opts.linkAttachment)
        ? opts.linkAttachment!.trim()
        : '';
    const isSpoilerMedia = !isGhostPost && !hasPoll && effectiveMediaUrls.length > 0 && Boolean(opts.isSpoilerMedia);
    const textEntities = buildThreadsTextEntities(cleanMessage, opts);

    // Idempotency: prevent accidental duplicate API dispatches within 30s
    const idempotencyKey = `${cleanUserId}:${cleanMessage}:${effectiveMediaUrls.join(',')}:${JSON.stringify({
      mode: opts.mode,
      poll: validPollOptions,
      link: linkAttachment,
      alt: altText,
      spoilerMedia: isSpoilerMedia,
      textEntities,
    })}`;
    const cached = recentThreadsPublishes.get(idempotencyKey);
    if (cached && Date.now() - cached.timestamp < 30000) {
      return NextResponse.json({
        ...cached.result,
        idempotent: true,
      });
    }

    const appendTextAndSpoilers = (params: URLSearchParams, includeMediaSpoiler: boolean) => {
      if (cleanMessage) {
        params.append('text', cleanMessage);
      }
      if (textEntities.length > 0) {
        params.append('text_entities', JSON.stringify(textEntities));
      }
      if (includeMediaSpoiler && isSpoilerMedia) {
        params.append('is_spoiler_media', 'true');
      }
    };

    const isCarousel = effectiveMediaUrls.length > 1;

    const runPublishPipeline = async (
      includeAltText: boolean,
      waitMaxAttempts = 18,
      publishMaxAttempts = 4
    ): Promise<string> => {
      let creationId = '';
      const activeAltText = includeAltText ? altText : '';

      // =========================================================================
      // CASE 1: MULTI-IMAGE / VIDEO CAROUSEL
      // =========================================================================
      if (isCarousel) {
        const childContainerIds: string[] = [];
        const slides = effectiveMediaUrls.slice(0, 10);

        for (let i = 0; i < slides.length; i++) {
          const slideUrl = slides[i];
          const isVideo = /\.(mp4|mov|webm|avi|m4v)$/i.test(slideUrl);

          const childParams = new URLSearchParams();
          childParams.append('access_token', token);
          childParams.append('is_carousel_item', 'true');

          if (isVideo) {
            childParams.append('media_type', 'VIDEO');
            childParams.append('video_url', slideUrl);
          } else {
            childParams.append('media_type', 'IMAGE');
            childParams.append('image_url', slideUrl);
          }

          if (activeAltText) {
            childParams.append('alt_text', activeAltText);
          }

          const childId = await createThreadsContainer(
            cleanUserId,
            childParams,
            `Failed to create carousel item ${i + 1} on Threads.`
          );

          childContainerIds.push(childId);

          // Ensure child item is finished processing on Meta servers before attaching to carousel parent
          await waitForContainerReady(childId, token, waitMaxAttempts);
        }

        const carouselParams = new URLSearchParams();
        carouselParams.append('access_token', token);
        carouselParams.append('media_type', 'CAROUSEL');
        carouselParams.append('children', childContainerIds.join(','));
        appendTextAndSpoilers(carouselParams, true);

        creationId = await createThreadsContainer(
          cleanUserId,
          carouselParams,
          'Failed to create carousel container on Threads.'
        );
        await waitForContainerReady(creationId, token, waitMaxAttempts);
      }
      // =========================================================================
      // CASE 2: SINGLE PHOTO
      // =========================================================================
      else if (
        effectiveMediaUrls.length === 1 &&
        postType !== 'video' &&
        postType !== 'reel' &&
        !/\.(mp4|mov|webm|avi|m4v)$/i.test(effectiveMediaUrls[0])
      ) {
        const photoParams = new URLSearchParams();
        photoParams.append('access_token', token);
        photoParams.append('media_type', 'IMAGE');
        photoParams.append('image_url', effectiveMediaUrls[0]);
        if (activeAltText) {
          photoParams.append('alt_text', activeAltText);
        }
        appendTextAndSpoilers(photoParams, true);

        creationId = await createThreadsContainer(
          cleanUserId,
          photoParams,
          'Failed to create photo container on Threads.'
        );
        await waitForContainerReady(creationId, token, waitMaxAttempts);
      }
      // =========================================================================
      // CASE 3: SINGLE VIDEO
      // =========================================================================
      else if (
        effectiveMediaUrls.length === 1 &&
        (postType === 'video' || postType === 'reel' || /\.(mp4|mov|webm|avi|m4v)$/i.test(effectiveMediaUrls[0]))
      ) {
        const videoParams = new URLSearchParams();
        videoParams.append('access_token', token);
        videoParams.append('media_type', 'VIDEO');
        videoParams.append('video_url', effectiveMediaUrls[0]);
        if (activeAltText) {
          videoParams.append('alt_text', activeAltText);
        }
        appendTextAndSpoilers(videoParams, true);

        creationId = await createThreadsContainer(
          cleanUserId,
          videoParams,
          'Failed to create video container on Threads.'
        );
        await waitForContainerReady(creationId, token, waitMaxAttempts);
      }
      // =========================================================================
      // CASE 4: TEXT THREAD / GHOST POST / NATIVE POLL / LINK POST
      // =========================================================================
      else {
        const textParams = new URLSearchParams();
        textParams.append('access_token', token);
        textParams.append('media_type', 'TEXT');
        appendTextAndSpoilers(textParams, false);

        if (isGhostPost) {
          textParams.append('is_ghost_post', 'true');
        } else if (hasPoll) {
          const pollPayload: Record<string, string> = {
            option_a: validPollOptions[0],
            option_b: validPollOptions[1],
          };
          if (validPollOptions[2]) pollPayload.option_c = validPollOptions[2];
          if (validPollOptions[3]) pollPayload.option_d = validPollOptions[3];
          textParams.append('poll_attachment', JSON.stringify(pollPayload));
        } else if (linkAttachment) {
          textParams.append('link_attachment', linkAttachment);
        }

        creationId = await createThreadsContainer(
          cleanUserId,
          textParams,
          isGhostPost
            ? 'Failed to create Ghost Post container on Threads.'
            : 'Failed to create text container on Threads.'
        );
      }

      // =========================================================================
      // FINAL STEP: PUBLISH THE CONTAINER (WITH RETRY FOR CLUSTER SYNC)
      // =========================================================================
      const publishParams = new URLSearchParams();
      publishParams.append('access_token', token);
      publishParams.append('creation_id', creationId);

      let publishData: {
        id?: string;
        error?: MetaThreadsApiError;
      } | null = null;
      let publishError: string = '';

      for (let attempt = 0; attempt < publishMaxAttempts; attempt++) {
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, 1500 + attempt * 1000));
        }

        const publishRes = await fetch(
          `https://graph.threads.net/v1.0/${encodeURIComponent(cleanUserId)}/threads_publish`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: publishParams.toString(),
          }
        );

        publishData = (await publishRes.json()) as {
          id?: string;
          error?: MetaThreadsApiError;
        };
        if (publishRes.ok && publishData?.id) {
          publishError = '';
          return String(publishData.id);
        }

        const metaErr = publishData?.error;
        publishError = formatMetaThreadsError(metaErr, 'Failed to publish container on Threads.');
        const errLower = publishError.toLowerCase();
        const isResourceNotReady =
          errLower.includes('resource does not exist') ||
          errLower.includes('not found') ||
          metaErr?.code === 24 ||
          metaErr?.error_subcode === 4279009;
        const shouldRetry = isResourceNotReady || isTransientMetaError(metaErr);

        console.warn(`[Threads Publish Attempt ${attempt + 1}] Error:`, metaErr);
        if (!shouldRetry) {
          break;
        }
      }

      throw new Error(publishError || 'Failed to publish container on Threads.');
    };

    let publishedId = '';
    const isLargeOrVideoPost =
      isCarousel ||
      postType === 'video' ||
      postType === 'reel' ||
      effectiveMediaUrls.some((u) => /\.(mp4|mov|webm|avi|m4v)$/i.test(u));
    try {
      publishedId = await runPublishPipeline(true, isLargeOrVideoPost ? 26 : 18, 4);
    } catch (primaryErr: unknown) {
      const msgLower =
        primaryErr instanceof Error ? primaryErr.message.toLowerCase() : '';
      const shouldRetryWithoutAlt =
        Boolean(altText) &&
        effectiveMediaUrls.length > 0 &&
        (msgLower.includes('unknown error') ||
          msgLower.includes('invalid parameter') ||
          msgLower.includes('alt_text'));

      if (shouldRetryWithoutAlt) {
        console.warn('[Threads Publish] Retrying without alt_text after error:', primaryErr);
        publishedId = await runPublishPipeline(false, 12, 2);
      } else {
        throw primaryErr;
      }
    }
    const cleanUsername = body.username ? String(body.username).replace(/^@/, '') : '';
    const postUrl = cleanUsername
      ? `https://www.threads.net/@${cleanUsername}/post/${publishedId}`
      : `https://www.threads.net/post/${publishedId}`;

    const result = {
      success: true,
      postId: publishedId,
      threadId: publishedId,
      url: postUrl,
    };

    recentThreadsPublishes.set(idempotencyKey, {
      timestamp: Date.now(),
      result,
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error('[Threads Publish Error]:', error);
    const errMsg = error instanceof Error ? error.message : 'Failed to publish to Threads.';
    return NextResponse.json(
      {
        success: false,
        error: errMsg,
      },
      { status: 500 }
    );
  }
}

/**
 * Polls container status until media (image/video/carousel) processing is FINISHED or fails/times out
 */
async function waitForContainerReady(containerId: string, accessToken: string, maxAttempts = 22) {
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    let data: { status?: string; error_message?: string } | null = null;
    try {
      const res = await fetch(
        `https://graph.threads.net/v1.0/${encodeURIComponent(
          containerId
        )}?fields=status,error_message&access_token=${encodeURIComponent(accessToken)}`
      );
      data = (await res.json()) as { status?: string; error_message?: string };
    } catch {
      continue;
    }

    if (data?.status === 'FINISHED') {
      return true;
    }
    if (data?.status === 'ERROR' || data?.status === 'EXPIRED') {
      throw new Error(
        data.error_message ||
          (data.status === 'EXPIRED'
            ? 'Media container expired on Threads before publishing.'
            : 'Media processing failed on Threads. Ensure images are JPG/PNG (<= 1440px wide, < 8 MB) and videos are MP4/MOV (<= 100 MB, <= 5 min).')
      );
    }
  }
  throw new Error('Threads media processing timed out. Please try again.');
}
