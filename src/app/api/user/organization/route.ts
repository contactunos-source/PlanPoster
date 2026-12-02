import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { authenticateApiRequest } from '@/lib/publishGuard';
import { SUPABASE_PUBLIC_URL, SUPABASE_PUBLIC_ANON_KEY } from '@/lib/supabase';

function createScopedUserClient(jwt: string) {
  return createClient(SUPABASE_PUBLIC_URL, SUPABASE_PUBLIC_ANON_KEY, {
    auth: { persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
    },
  });
}

function extractBearerJwt(req: NextRequest): string {
  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || '';
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateApiRequest(req);
    if (!auth.ok || !auth.userId) {
      return NextResponse.json(
        { success: false, error: auth.ok ? 'User session required' : auth.error },
        { status: auth.ok ? 401 : auth.status }
      );
    }

    const jwt = extractBearerJwt(req);
    if (!jwt) {
      return NextResponse.json(
        { success: false, error: 'Authenticated Bearer token required' },
        { status: 401 }
      );
    }

    const userClient = createScopedUserClient(jwt);
    const { data, error } = await userClient.rpc('get_my_organization_profile');

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message || 'Failed to load organization profile' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      organizationName: data?.organizationName || 'My organization',
      createdAt: data?.createdAt || null,
      email: data?.email || auth.email || '',
      fullName: data?.fullName || '',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch organization details';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

async function handleUpdateOrganization(req: NextRequest) {
  try {
    const auth = await authenticateApiRequest(req);
    if (!auth.ok || !auth.userId) {
      return NextResponse.json(
        { success: false, error: auth.ok ? 'User session required' : auth.error },
        { status: auth.ok ? 401 : auth.status }
      );
    }

    const jwt = extractBearerJwt(req);
    if (!jwt) {
      return NextResponse.json(
        { success: false, error: 'Authenticated Bearer token required' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawName = typeof body?.organizationName === 'string' ? body.organizationName : '';
    const trimmedName = rawName.trim();

    if (!trimmedName) {
      return NextResponse.json(
        { success: false, error: 'Organization name cannot be blank.' },
        { status: 400 }
      );
    }
    if (trimmedName.length > 80) {
      return NextResponse.json(
        { success: false, error: 'Organization name must be 80 characters or fewer.' },
        { status: 400 }
      );
    }

    const userClient = createScopedUserClient(jwt);
    const { data, error } = await userClient.rpc('update_my_organization_name', {
      p_organization_name: trimmedName,
    });

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message || 'Failed to update organization name' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      organizationName: data?.organizationName || trimmedName,
      createdAt: data?.createdAt || null,
      updatedAt: data?.updatedAt || new Date().toISOString(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update organization name';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  return handleUpdateOrganization(req);
}

export async function POST(req: NextRequest) {
  return handleUpdateOrganization(req);
}
