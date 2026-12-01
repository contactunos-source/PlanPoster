'use client';

import React, { useState, useRef } from 'react';
import { useClickOutside } from '@/hooks/useClickOutside';
import { SocialAccount } from '@/types/social';
import { PlatformLogo } from './SocialIcons';
import { PLATFORM_CONFIGS } from '@/lib/constants';
import { supabase, getAuthHeaders } from '@/lib/supabase';
import { RefreshCw, Trash2, X, Loader2 } from 'lucide-react';

interface DeleteChannelModalProps {
  account: SocialAccount;
  workspaceId?: string;
  userId?: string;
  isOpen: boolean;
  onClose: () => void;
  onConfirmDelete: (accountId: string) => Promise<void> | void;
}

const OAUTH_REFRESH_PLATFORMS = new Set([
  'facebook',
  'instagram',
  'linkedin',
  'threads',
  'youtube',
  'twitter',
]);

export const DeleteChannelModal: React.FC<DeleteChannelModalProps> = ({
  account,
  workspaceId,
  userId,
  isOpen,
  onClose,
  onConfirmDelete,
}) => {
  const [confirmationInput, setConfirmationInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const modalBoxRef = useRef<HTMLDivElement>(null);

  const isBusy = isDeleting || isRefreshing;

  useClickOutside(modalBoxRef, () => {
    if (!isBusy) onClose();
  }, {
    enabled: isOpen,
  });

  if (!isOpen) return null;

  const REQUIRED_TEXT = 'DELETE CHANNEL';
  const isMatch = confirmationInput.trim() === REQUIRED_TEXT;
  const platformConfig = PLATFORM_CONFIGS[account.platform];

  const handleRefreshConnection = async () => {
    if (isBusy) return;
    setError(null);
    setIsRefreshing(true);

    try {
      let resolvedUserId = userId || account.userId || '';
      if (!resolvedUserId) {
        const { data } = await supabase.auth.getUser();
        resolvedUserId = data.user?.id || '';
      }

      if (OAUTH_REFRESH_PLATFORMS.has(account.platform)) {
        window.location.href = `/api/auth/${account.platform}?workspace_id=${encodeURIComponent(
          workspaceId || ''
        )}&user_id=${encodeURIComponent(resolvedUserId)}&reconnect=true`;
        return;
      }

      window.location.href = '/dashboard?tab=connections';
    } catch (err) {
      console.error('Failed to initiate connection refresh:', err);
      setIsRefreshing(false);
      setError('Could not start connection refresh. Please try again.');
    }
  };

  const handleDelete = async () => {
    if (!isMatch || isBusy) return;
    setIsDeleting(true);
    setError(null);

    try {
      // 1. Call channel deletion API to disconnect channel and clean up queued jobs
      const res = await fetch('/api/channels/delete', {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          accountId: account.id,
          workspaceId,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to disconnect channel on server');
      }

      // 2. Trigger parent callback to update local state and database
      await onConfirmDelete(account.id);
      onClose();
    } catch (err: unknown) {
      console.error('Channel deletion failed:', err);
      const msg = err instanceof Error ? err.message : 'Failed to disconnect channel. Please try again.';
      setError(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const platformLabel =
    account.platform === 'facebook'
      ? 'Facebook Page'
      : account.platform === 'instagram'
      ? 'Instagram Professional Account'
      : account.platform === 'linkedin'
      ? 'LinkedIn Account'
      : account.platform === 'threads'
      ? 'Threads Profile'
      : account.platform === 'youtube'
      ? 'YouTube Channel'
      : platformConfig?.name || account.platform.charAt(0).toUpperCase() + account.platform.slice(1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
    >
      <div
        ref={modalBoxRef}
        className="bg-white rounded-2xl max-w-md w-full border border-gray-200 shadow-2xl overflow-hidden animate-scale-in"
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-4 flex items-start justify-between border-b border-gray-100">
          <div className="min-w-0 pr-3">
            <h3 className="text-base font-bold text-gray-900 truncate">
              Disconnect {account.displayName || 'Channel'}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Remove this connected channel from PlanPoster
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close dialog"
            className="text-gray-400 hover:text-gray-600 p-1 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {/* Target Account Badge */}
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 flex items-center space-x-3">
            <div className="relative shrink-0">
              {account.avatarUrl && !avatarFailed ? (
                <img
                  src={account.avatarUrl}
                  alt={account.displayName}
                  className="w-10 h-10 rounded-full object-cover ring-2 ring-white shadow-2xs"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-gray-200 text-gray-700 font-bold text-sm flex items-center justify-center">
                  {account.displayName.charAt(0).toUpperCase()}
                </div>
              )}
              {platformConfig && (
                <div
                  className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full flex items-center justify-center text-white ring-2 ring-white shadow-2xs"
                  style={{ backgroundColor: platformConfig.color }}
                >
                  <PlatformLogo platform={account.platform} className="w-2.5 h-2.5" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-gray-900 truncate">{account.displayName}</div>
              <div className="text-[11px] text-gray-500 flex items-center space-x-1.5">
                <span className="font-medium text-gray-700">{platformLabel}</span>
                {account.username && (
                  <span className="truncate">
                    {account.username.startsWith('@') ? account.username : `@${account.username}`}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Calm Non-Technical Description + Refresh Connection Action */}
          <div className="space-y-3 text-[13px] text-gray-600 leading-relaxed">
            <p>
              You will no longer be able to publish or schedule new posts to this{' '}
              <span className="font-medium text-gray-900">{platformLabel}</span>. Upcoming
              scheduled posts for this channel will be paused, while your past posts and analytics
              stay saved in your dashboard.{' '}
              <span className="font-semibold text-gray-900">This cannot be undone.</span>
            </p>
            <p className="text-gray-700">
              Having issues with your connection? Try{' '}
              <button
                type="button"
                onClick={handleRefreshConnection}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-[#CAE6D1]/65 border border-gray-200 hover:border-[#8AB898] text-xs font-bold text-gray-900 hover:text-[#182B1E] transition-colors cursor-pointer disabled:opacity-50 align-middle"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Connecting...' : 'Refresh Connection'}</span>
              </button>{' '}
              first.
            </p>
          </div>

          {error && (
            <div className="p-3 bg-gray-50 border border-gray-300 rounded-xl text-xs text-gray-800 font-medium">
              {error}
            </div>
          )}

          {/* Confirmation Input (Preserved DELETE CHANNEL contract) */}
          <div className="space-y-2 pt-1">
            <label className="block text-xs font-semibold text-gray-700">
              To confirm, type <span className="font-mono font-bold text-gray-900">{REQUIRED_TEXT}</span> below:
            </label>
            <input
              type="text"
              value={confirmationInput}
              onChange={(e) => setConfirmationInput(e.target.value)}
              placeholder="Type DELETE CHANNEL"
              disabled={isBusy}
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-gray-300 focus:outline-hidden focus:border-gray-900 focus:ring-1 focus:ring-gray-900/15 font-mono text-gray-900 placeholder:text-gray-400"
              autoFocus
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-end space-x-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-700 hover:bg-gray-200 transition-colors cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={!isMatch || isBusy}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center space-x-1.5 shadow-xs cursor-pointer"
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Disconnecting...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm & Delete Channel</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
