import { ThreadsOptions } from '@/types/social';

export const THREADS_MAX_CHARS = 500;
export const THREADS_MAX_ALT_TEXT = 1000;
export const THREADS_MAX_POLL_OPTION_CHARS = 25;
export const THREADS_MAX_TEXT_SPOILERS = 10;

export interface ThreadsTextEntity {
  entity_type: 'SPOILER';
  offset: number;
  length: number;
}

export function normalizeThreadsOptions(input?: Partial<ThreadsOptions> | null): ThreadsOptions {
  const mode: 'thread' | 'ghost' = input?.mode === 'ghost' ? 'ghost' : 'thread';
  const rawPoll = Array.isArray(input?.pollOptions) ? input.pollOptions : [];
  const pollOptions = rawPoll
    .map((opt) => (typeof opt === 'string' ? opt.slice(0, THREADS_MAX_POLL_OPTION_CHARS) : ''))
    .slice(0, 4);

  return {
    mode,
    linkAttachment: typeof input?.linkAttachment === 'string' ? input.linkAttachment : '',
    altText: typeof input?.altText === 'string' ? input.altText.slice(0, THREADS_MAX_ALT_TEXT) : '',
    pollOptions,
    isSpoilerMedia: Boolean(input?.isSpoilerMedia),
    spoilerText: typeof input?.spoilerText === 'string' ? input.spoilerText : '',
    spoilerAllText: Boolean(input?.spoilerAllText),
  };
}

export function isValidHttpUrl(url?: string): boolean {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getValidThreadsPollOptions(pollOptions?: string[]): string[] {
  if (!Array.isArray(pollOptions)) return [];
  return pollOptions
    .map((o) => o.trim().slice(0, THREADS_MAX_POLL_OPTION_CHARS))
    .filter((o) => o.length > 0)
    .slice(0, 4);
}

/**
 * Computes Meta Threads API `text_entities` spoiler spans matching the post text.
 */
export function buildThreadsTextEntities(
  text: string,
  options?: Partial<ThreadsOptions> | null
): ThreadsTextEntity[] {
  const trimmed = text || '';
  if (!trimmed.trim() || !options) return [];

  if (options.spoilerAllText) {
    return [
      {
        entity_type: 'SPOILER',
        offset: 0,
        length: trimmed.length,
      },
    ];
  }

  const phrase = (options.spoilerText || '').trim();
  if (!phrase) return [];

  const entities: ThreadsTextEntity[] = [];
  const lowerText = trimmed.toLowerCase();
  const lowerPhrase = phrase.toLowerCase();
  let searchFrom = 0;

  while (entities.length < THREADS_MAX_TEXT_SPOILERS) {
    const idx = lowerText.indexOf(lowerPhrase, searchFrom);
    if (idx === -1) break;
    entities.push({
      entity_type: 'SPOILER',
      offset: idx,
      length: phrase.length,
    });
    searchFrom = idx + phrase.length;
  }

  return entities;
}

export function validateThreadsPost(
  text: string,
  mediaCount: number,
  options?: Partial<ThreadsOptions> | null
): string[] {
  const errors: string[] = [];
  const cleanText = (text || '').trim();
  const opts = normalizeThreadsOptions(options);
  const validPollOptions = getValidThreadsPollOptions(opts.pollOptions);

  if (cleanText.length > THREADS_MAX_CHARS) {
    errors.push(`Threads limit is ${THREADS_MAX_CHARS} characters (Current: ${cleanText.length}).`);
  }

  if (opts.mode === 'ghost') {
    if (!cleanText) {
      errors.push('Threads Ghost Posts require text content (max 500 characters).');
    }
  } else {
    if (!cleanText && mediaCount === 0 && !isValidHttpUrl(opts.linkAttachment)) {
      errors.push('Threads posts require text, media, or a valid link attachment.');
    }
    if ((opts.pollOptions?.length || 0) > 0 && validPollOptions.length < 2) {
      errors.push('Threads polls require at least 2 filled options (1-25 characters each).');
    }
    if (validPollOptions.length >= 2 && mediaCount > 0) {
      errors.push('Threads polls are text-only and cannot be combined with media.');
    }
    if (opts.linkAttachment?.trim() && !isValidHttpUrl(opts.linkAttachment)) {
      errors.push('Threads link attachment must be a valid https:// or http:// URL.');
    }
  }

  if (opts.altText && opts.altText.length > THREADS_MAX_ALT_TEXT) {
    errors.push(`Threads alt text must be ${THREADS_MAX_ALT_TEXT} characters or fewer.`);
  }

  return errors;
}
