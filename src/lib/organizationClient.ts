'use client';

import { supabase, getAuthHeaders } from '@/lib/supabase';

export const ORGANIZATION_UPDATED_EVENT = 'planposter:organization-updated';

export interface OrganizationProfileState {
  organizationName: string;
  createdAt: string | null;
}

export function formatOrganizationCreationDate(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

export function formatShortCreationDate(isoDate?: string | null): string {
  if (!isoDate) return '';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

export interface AuthUserLike {
  id?: string;
  email?: string | null;
  created_at?: string | null;
  user_metadata?: {
    organization_name?: string;
    full_name?: string;
    name?: string;
    avatar_url?: string;
  } | null;
}

export async function fetchOrganizationProfile(authUser?: AuthUserLike | null): Promise<OrganizationProfileState> {
  const fallbackName =
    (typeof authUser?.user_metadata?.organization_name === 'string' &&
      authUser.user_metadata.organization_name.trim()) ||
    'My organization';
  const fallbackCreatedAt = authUser?.created_at || null;

  try {
    const headers = await getAuthHeaders();
    if (headers['Authorization']) {
      const res = await fetch('/api/user/organization', { headers });
      if (res.ok) {
        const data = await res.json();
        if (data?.success) {
          return {
            organizationName: (data.organizationName || fallbackName).trim() || 'My organization',
            createdAt: data.createdAt || fallbackCreatedAt,
          };
        }
      }
    }
  } catch (err) {
    console.warn('[OrganizationClient] Notice fetching organization via API:', err);
  }

  if (supabase && authUser?.id && authUser.id !== 'usr_guest_demo') {
    try {
      const { data, error } = await supabase.rpc('get_my_organization_profile');
      if (!error && data) {
        return {
          organizationName: (data.organizationName || fallbackName).trim() || 'My organization',
          createdAt: data.createdAt || fallbackCreatedAt,
        };
      }
    } catch {}
  }

  return {
    organizationName: fallbackName,
    createdAt: fallbackCreatedAt,
  };
}

export async function saveOrganizationName(
  nextName: string,
  authUser?: AuthUserLike | null
): Promise<{ success: boolean; organizationName: string; createdAt?: string | null; error?: string }> {
  const cleaned = nextName.trim();
  if (!cleaned) {
    return { success: false, organizationName: '', error: 'Organization name cannot be blank.' };
  }
  if (cleaned.length > 80) {
    return { success: false, organizationName: '', error: 'Organization name must be 80 characters or fewer.' };
  }

  // 1. Primary hardened server endpoint backed by Supabase RLS + RPC
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    if (headers['Authorization']) {
      const res = await fetch('/api/user/organization', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ organizationName: cleaned }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        // Keep Supabase Auth metadata aligned in the background
        if (supabase && authUser?.id && authUser.id !== 'usr_guest_demo') {
          supabase.auth.updateUser({ data: { organization_name: data.organizationName } }).catch(() => {});
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent(ORGANIZATION_UPDATED_EVENT, {
              detail: {
                organizationName: data.organizationName,
                createdAt: data.createdAt || null,
              },
            })
          );
        }
        return {
          success: true,
          organizationName: data.organizationName,
          createdAt: data.createdAt || null,
        };
      }
      if (data?.error) {
        return { success: false, organizationName: cleaned, error: data.error };
      }
    }
  } catch (err: unknown) {
    console.warn('[OrganizationClient] API update notice:', err);
  }

  // 2. Fallback direct RPC + user_metadata update if needed
  if (supabase && authUser?.id && authUser.id !== 'usr_guest_demo') {
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('update_my_organization_name', {
        p_organization_name: cleaned,
      });
      if (!rpcErr && rpcData?.success) {
        await supabase.auth.updateUser({ data: { organization_name: rpcData.organizationName } }).catch(() => {});
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent(ORGANIZATION_UPDATED_EVENT, {
              detail: {
                organizationName: rpcData.organizationName,
                createdAt: rpcData.createdAt || null,
              },
            })
          );
        }
        return {
          success: true,
          organizationName: rpcData.organizationName,
          createdAt: rpcData.createdAt || null,
        };
      }
      if (rpcErr) {
        return { success: false, organizationName: cleaned, error: rpcErr.message };
      }
    } catch (rpcException: unknown) {
      return {
        success: false,
        organizationName: cleaned,
        error: rpcException instanceof Error ? rpcException.message : 'Failed to save organization name.',
      };
    }
  }

  return {
    success: false,
    organizationName: cleaned,
    error: 'Please sign in with an active session to save your organization name.',
  };
}
