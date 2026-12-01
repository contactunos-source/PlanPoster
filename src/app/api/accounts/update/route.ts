import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateApiRequest,
  getServerSupabaseClient,
  resolveAndAuthorizeWorkspace,
  sanitizePublicAccount,
} from '@/lib/publishGuard';

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateApiRequest(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json();
    const { id, username, displayName, avatarUrl } = body;

    if (!id) {
      return NextResponse.json({ error: 'Missing account id' }, { status: 400 });
    }

    const client = getServerSupabaseClient();
    if (!client) {
      return NextResponse.json({ error: 'Supabase client not initialized' }, { status: 500 });
    }

    // Verify ownership of the target connected account before updating
    const { data: existing } = await client
      .from('connected_accounts')
      .select('id, workspace_id')
      .eq('id', id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }

    const wsAuth = await resolveAndAuthorizeWorkspace(auth, existing.workspace_id);
    if (!wsAuth.ok) {
      return NextResponse.json({ error: wsAuth.error }, { status: wsAuth.status });
    }

    const updates: Record<string, string> = {
      updated_at: new Date().toISOString(),
    };

    if (username) {
      updates.username = username.replace(/^@/, '').trim().toLowerCase();
    }
    if (displayName) {
      updates.display_name = displayName.trim();
    }
    if (avatarUrl) {
      updates.avatar_url = avatarUrl.trim();
    }

    const { data, error } = await client
      .from('connected_accounts')
      .update(updates)
      .eq('id', id)
      .eq('workspace_id', existing.workspace_id)
      .select()
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      account: data ? sanitizePublicAccount(data as Record<string, unknown>) : null,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
