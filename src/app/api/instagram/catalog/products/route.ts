import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getSafeAccessToken } from '@/lib/encryption';
import { DEFAULT_WORKSPACE_ID, mapDbAccountToAccount } from '@/lib/db';

export interface CatalogProductResult {
  id: string;
  name: string;
  retailerId?: string;
  price?: string;
  imageUrl?: string;
  url?: string;
  reviewStatus?: string;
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
    const query = (url.searchParams.get('q') || '').trim();

    if (!supabase) {
      return NextResponse.json({
        available: false,
        products: [],
        note: 'Supabase is not configured for catalog lookup.',
      });
    }

    let effectiveWsId = workspaceIdParam || DEFAULT_WORKSPACE_ID;
    if (!workspaceIdParam && accountId) {
      const { data: srcRow } = await supabase
        .from('connected_accounts')
        .select('workspace_id')
        .eq('id', accountId)
        .maybeSingle();
      if (srcRow?.workspace_id) {
        effectiveWsId = srcRow.workspace_id;
      }
    }

    const { data: rows, error } = await supabase
      .from('connected_accounts')
      .select('*')
      .eq('workspace_id', effectiveWsId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const accounts = (rows || []).map(mapDbAccountToAccount);
    const targetIgAcc =
      accounts.find((a) => a.platform === 'instagram' && a.id === accountId) ||
      accounts.find((a) => a.platform === 'instagram');

    if (!targetIgAcc) {
      return NextResponse.json({
        available: false,
        products: [],
        note: 'No connected Instagram Business account found in this workspace.',
      });
    }

    let igBusinessId = (targetIgAcc.pageId || targetIgAcc.id || '').replace(/^ig_/, '');
    let fbToken = normalizeToken(targetIgAcc.accessToken || '');

    // Meta catalog endpoints (available_catalogs / catalog_product_search) require EAA Page/User token on graph.facebook.com
    if (!fbToken || fbToken.startsWith('IG')) {
      const fbPages = accounts.filter((a) => a.platform === 'facebook' && a.accessToken);
      let linkedFound = false;
      for (const fb of fbPages) {
        const pageTok = normalizeToken(fb.accessToken || '');
        const pageId = (fb.pageId || fb.id || '').replace(/^fb_/, '');
        if (!pageTok || !pageId) continue;
        try {
          const linkRes = await fetch(
            `https://graph.facebook.com/v20.0/${encodeURIComponent(pageId)}?fields=instagram_business_account&access_token=${encodeURIComponent(pageTok)}`,
            { next: { revalidate: 0 } }
          );
          const linkData = await linkRes.json().catch(() => null);
          if (linkData?.instagram_business_account?.id) {
            igBusinessId = linkData.instagram_business_account.id;
            fbToken = pageTok;
            linkedFound = true;
            break;
          }
        } catch {}
      }

      if (!linkedFound) {
        return NextResponse.json({
          available: false,
          products: [],
          note: 'Live Meta Catalog search requires a Facebook-linked Instagram Business account with an approved Instagram Shop and catalog permissions (instagram_shopping_tag_products). You can still add a numeric Meta Catalog Product ID manually below.',
        });
      }
    }

    // 1. Query connected catalogs on Meta
    const catRes = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(igBusinessId)}/available_catalogs?fields=catalog_id,catalog_name,shop_name,product_count&access_token=${encodeURIComponent(fbToken)}`,
      { next: { revalidate: 0 } }
    );
    const catData = await catRes.json().catch(() => null);

    if (catData?.error) {
      return NextResponse.json({
        available: false,
        products: [],
        note: `Meta Catalog API unavailable on current token (${catData.error.message}). Approved Instagram Shop + instagram_shopping_tag_products permission are required for live catalog browsing.`,
      });
    }

    const catalogs = Array.isArray(catData?.data) ? catData.data : [];
    if (catalogs.length === 0) {
      return NextResponse.json({
        available: false,
        products: [],
        note: 'No active Meta Commerce Catalog is linked to this Instagram Business account yet. Connect an Instagram Shop Catalog in Meta Commerce Manager, or enter a numeric Catalog Product ID manually below.',
      });
    }

    const primaryCatalog = catalogs[0];
    const catalogId = String(primaryCatalog.catalog_id || primaryCatalog.id || '');
    const searchUrl = new URL(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(igBusinessId)}/catalog_product_search`
    );
    searchUrl.searchParams.set('catalog_id', catalogId);
    if (query) {
      searchUrl.searchParams.set('q', query);
    }
    searchUrl.searchParams.set('access_token', fbToken);

    const prodRes = await fetch(searchUrl.toString(), { next: { revalidate: 0 } });
    const prodData = await prodRes.json().catch(() => null);

    if (prodData?.error) {
      return NextResponse.json({
        available: false,
        catalogId,
        catalogName: primaryCatalog.catalog_name || primaryCatalog.shop_name,
        products: [],
        note: `Meta product search notice: ${prodData.error.message}`,
      });
    }

    const products: CatalogProductResult[] = (Array.isArray(prodData?.data) ? prodData.data : []).map(
      (item: {
        product_id?: string | number;
        product_name?: string;
        retailer_id?: string;
        price?: string;
        image_url?: string;
        product_url?: string;
        review_status?: string;
      }) => ({
        id: String(item.product_id || ''),
        name: String(item.product_name || 'Catalog Product'),
        retailerId: item.retailer_id ? String(item.retailer_id) : undefined,
        price: item.price ? String(item.price) : undefined,
        imageUrl: item.image_url ? String(item.image_url) : undefined,
        url: item.product_url ? String(item.product_url) : undefined,
        reviewStatus: item.review_status ? String(item.review_status) : undefined,
      })
    );

    return NextResponse.json({
      available: true,
      catalogId,
      catalogName: primaryCatalog.catalog_name || primaryCatalog.shop_name || 'Meta Shop Catalog',
      products,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to inspect Meta product catalog' },
      { status: 500 }
    );
  }
}
