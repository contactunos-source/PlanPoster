'use client';

import React, { useState, useEffect, useRef } from 'react';
import { SocialAccount } from '@/types/social';
import { useClickOutside } from '@/hooks/useClickOutside';
import { Search, Users, X, CheckCircle2, AlertCircle, Loader2, Plus } from 'lucide-react';

interface CollaboratorProfile {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  followersCount?: number;
  source: 'connected_account' | 'meta_me' | 'meta_business_discovery';
  verified: boolean;
  isSelf?: boolean;
}

interface InstagramCollaboratorPickerProps {
  value: string;
  onChange: (nextValue: string) => void;
  workspaceId?: string;
  sourceAccountId: string;
  sourceUsername?: string;
  accounts: SocialAccount[];
}

function parseCollaboratorList(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim().replace(/^@+/, '').toLowerCase())
    .filter(Boolean);
}

export const InstagramCollaboratorPicker: React.FC<InstagramCollaboratorPickerProps> = ({
  value,
  onChange,
  workspaceId,
  sourceAccountId,
  sourceUsername,
  accounts,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [remoteResults, setRemoteResults] = useState<CollaboratorProfile[]>([]);
  const [lookupNote, setLookupNote] = useState<string>('');
  const [selectedProfilesMap, setSelectedProfilesMap] = useState<Record<string, CollaboratorProfile>>({});

  const containerRef = useRef<HTMLDivElement>(null);
  useClickOutside(containerRef, () => setIsOpen(false), { enabled: isOpen });

  const selectedUsernames = parseCollaboratorList(value);
  const normalizedSelf = (sourceUsername || '').replace(/^@+/, '').trim().toLowerCase();

  // Instant local matches from workspace-connected Instagram accounts
  const localIgProfiles: CollaboratorProfile[] = accounts
    .filter((a) => a.platform === 'instagram')
    .map((a) => ({
      id: a.id,
      username: (a.username || '').replace(/^@+/, '').toLowerCase(),
      name: a.displayName || a.username || 'Instagram Profile',
      avatarUrl: a.avatarUrl || `/api/accounts/avatar/${encodeURIComponent(a.id)}`,
      followersCount: a.followersCount,
      source: 'connected_account' as const,
      verified: true,
      isSelf: a.id === sourceAccountId,
    }))
    .filter((p) => Boolean(p.username));

  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      setLookupNote('');
      try {
        const params = new URLSearchParams({
          q: searchQuery.trim(),
          sourceAccountId,
        });
        if (workspaceId) {
          params.set('workspaceId', workspaceId);
        }

        const res = await fetch(`/api/instagram/collaborators/search?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (data && Array.isArray(data.results)) {
          setRemoteResults(data.results);
          setSelectedProfilesMap((prev) => {
            const next = { ...prev };
            for (const prof of data.results as CollaboratorProfile[]) {
              if (prof.username) {
                next[prof.username.toLowerCase()] = prof;
              }
            }
            return next;
          });
          if (data.lookupNote) {
            setLookupNote(data.lookupNote);
          }
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          console.warn('[CollaboratorPicker] Search notice:', err);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, isOpen, workspaceId, sourceAccountId]);

  const cleanTypedQuery = searchQuery.trim().replace(/^@+/, '').toLowerCase();

  // Merge instant workspace matches + live Meta API results cleanly without duplicates
  const mergedResults: CollaboratorProfile[] = (() => {
    const byUsername = new Map<string, CollaboratorProfile>();
    for (const p of remoteResults) {
      byUsername.set(p.username.toLowerCase(), p);
    }
    for (const p of localIgProfiles) {
      const key = p.username.toLowerCase();
      if (
        !cleanTypedQuery ||
        key.includes(cleanTypedQuery) ||
        p.name.toLowerCase().includes(cleanTypedQuery)
      ) {
        if (!byUsername.has(key)) {
          byUsername.set(key, p);
        }
      }
    }
    return Array.from(byUsername.values());
  })();

  const addCollaborator = (username: string, profile?: CollaboratorProfile) => {
    const clean = username.trim().replace(/^@+/, '').toLowerCase();
    if (!clean) return;
    if (clean === normalizedSelf) return;
    if (selectedUsernames.includes(clean) || selectedUsernames.length >= 5) return;

    if (profile) {
      setSelectedProfilesMap((prev) => ({ ...prev, [clean]: profile }));
    }
    const nextList = [...selectedUsernames, clean];
    onChange(nextList.join(', '));
    setSearchQuery('');
    setIsOpen(false);
  };

  const removeCollaborator = (username: string) => {
    const nextList = selectedUsernames.filter((u) => u !== username);
    onChange(nextList.join(', '));
  };

  const showManualAddOption =
    Boolean(cleanTypedQuery) &&
    /^[a-z0-9._]{1,30}$/.test(cleanTypedQuery) &&
    cleanTypedQuery !== normalizedSelf &&
    !selectedUsernames.includes(cleanTypedQuery) &&
    !mergedResults.some((r) => r.username.toLowerCase() === cleanTypedQuery);

  return (
    <div ref={containerRef} className="space-y-2 relative">
      {/* Selected Collaborator Chips */}
      {selectedUsernames.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedUsernames.map((uname) => {
            const prof =
              selectedProfilesMap[uname] ||
              localIgProfiles.find((p) => p.username.toLowerCase() === uname);

            return (
              <div
                key={uname}
                className="inline-flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-900 text-[11px] font-semibold shadow-2xs"
              >
                {prof?.avatarUrl ? (
                  <img
                    src={prof.avatarUrl}
                    alt={uname}
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover border border-emerald-200 shrink-0"
                  />
                ) : (
                  <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                    {uname.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span>@{uname}</span>
                {prof?.verified && (
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                )}
                <button
                  type="button"
                  onClick={() => removeCollaborator(uname)}
                  className="text-emerald-600 hover:text-rose-600 transition-colors cursor-pointer ml-0.5"
                  aria-label={`Remove @${uname}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Search Input */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && cleanTypedQuery) {
              e.preventDefault();
              const exactMatch = mergedResults.find(
                (r) => r.username.toLowerCase() === cleanTypedQuery && !r.isSelf
              );
              if (exactMatch) {
                addCollaborator(exactMatch.username, exactMatch);
              } else if (showManualAddOption) {
                addCollaborator(cleanTypedQuery);
              }
            }
          }}
          disabled={selectedUsernames.length >= 5}
          placeholder={
            selectedUsernames.length >= 5
              ? 'Maximum 5 collaborators selected'
              : 'Search Instagram name or @username to invite...'
          }
          className="w-full text-xs border border-gray-200 rounded-xl pl-8 pr-8 py-2 focus:outline-hidden focus:border-emerald-500 bg-gray-50/70 transition-colors disabled:opacity-60"
        />
        {isLoading && (
          <Loader2 className="w-3.5 h-3.5 text-emerald-600 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {/* Live Dropdown Results */}
      {isOpen && (
        <div className="absolute left-0 right-0 z-40 mt-1 bg-white rounded-2xl border border-gray-200 shadow-xl overflow-hidden max-h-64 overflow-y-auto">
          <div className="px-3 py-1.5 bg-gray-50/80 border-b border-gray-100 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1">
              <Users className="w-3 h-3 text-emerald-600" />
              Instagram Profiles
            </span>
            <span className="text-[10px] text-gray-400">Up to 5 public Business/Creator</span>
          </div>

          {mergedResults.length > 0 && (
            <div className="divide-y divide-gray-100">
              {mergedResults.map((prof) => {
                const alreadyAdded = selectedUsernames.includes(prof.username.toLowerCase());
                const disabled = prof.isSelf || alreadyAdded || selectedUsernames.length >= 5;
                return (
                  <button
                    key={`${prof.source}:${prof.username}`}
                    type="button"
                    disabled={disabled}
                    onClick={() => addCollaborator(prof.username, prof)}
                    className={`w-full px-3 py-2.5 flex items-center justify-between text-left transition-colors ${
                      disabled
                        ? 'opacity-60 cursor-not-allowed bg-gray-50/50'
                        : 'hover:bg-emerald-50/50 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {prof.avatarUrl ? (
                        <img
                          src={prof.avatarUrl}
                          alt={prof.name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover border border-gray-200 shrink-0 bg-gray-100"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {prof.username.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-gray-900 truncate">{prof.name}</span>
                          {prof.verified && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-gray-500 truncate">
                          @{prof.username}
                          {typeof prof.followersCount === 'number' && prof.followersCount > 0
                            ? ` · ${prof.followersCount.toLocaleString()} followers`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ml-2 bg-gray-100 text-gray-700">
                      {prof.isSelf
                        ? 'Posting Account'
                        : alreadyAdded
                        ? 'Selected'
                        : prof.source === 'meta_business_discovery'
                        ? 'Verified IG'
                        : 'Connected'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {showManualAddOption && (
            <button
              type="button"
              onClick={() => addCollaborator(cleanTypedQuery)}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-emerald-50/60 transition-colors cursor-pointer border-t border-gray-100"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900 truncate">
                    Invite @{cleanTypedQuery}
                  </div>
                  <div className="text-[10px] text-gray-500 truncate">
                    Exact lowercase Instagram username
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                Add
              </span>
            </button>
          )}

          {mergedResults.length === 0 && !showManualAddOption && !isLoading && (
            <div className="px-3 py-3 text-[11px] text-gray-500 text-center">
              Type an Instagram @username to search or invite.
            </div>
          )}

          {lookupNote && (
            <div className="px-3 py-2 bg-amber-50/80 border-t border-amber-100 flex items-start gap-1.5 text-[10px] text-amber-800 leading-snug">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>{lookupNote}</span>
            </div>
          )}
        </div>
      )}

      <p className="text-[10px] text-gray-400 leading-tight">
        Meta only allows public Instagram Business or Creator usernames that permit collaborator tagging. Invites appear in their Instagram notifications after publishing.
      </p>
    </div>
  );
};
