'use client';

import React, { useState, useEffect } from 'react';
import { InstagramProductTagItem } from '@/types/social';
import { ShoppingBag, Search, Plus, X, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';

interface CatalogProduct {
  id: string;
  name: string;
  retailerId?: string;
  price?: string;
  imageUrl?: string;
  url?: string;
  reviewStatus?: string;
}

interface InstagramTaggedProductsPickerProps {
  items: InstagramProductTagItem[];
  onChange: (next: InstagramProductTagItem[]) => void;
  accountId: string;
  workspaceId?: string;
  isReel?: boolean;
}

export const InstagramTaggedProductsPicker: React.FC<InstagramTaggedProductsPickerProps> = ({
  items,
  onChange,
  accountId,
  workspaceId,
  isReel = false,
}) => {
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogAvailable, setCatalogAvailable] = useState<boolean | null>(null);
  const [catalogName, setCatalogName] = useState<string>('');
  const [catalogNote, setCatalogNote] = useState<string>('');
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);

  const [manualName, setManualName] = useState('');
  const [manualProductId, setManualProductId] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [manualX, setManualX] = useState('50');
  const [manualY, setManualY] = useState('50');

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCatalogLoading(true);
      try {
        const params = new URLSearchParams({ accountId });
        if (workspaceId) params.set('workspaceId', workspaceId);
        if (catalogQuery.trim()) params.set('q', catalogQuery.trim());

        const res = await fetch(`/api/instagram/catalog/products?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (data) {
          setCatalogAvailable(Boolean(data.available));
          setCatalogName(data.catalogName || '');
          setCatalogNote(data.note || '');
          if (Array.isArray(data.products)) {
            setCatalogProducts(data.products);
          }
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setCatalogNote('Unable to check Meta Commerce Catalog right now.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setCatalogLoading(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [accountId, workspaceId, catalogQuery]);

  const maxTags = isReel ? 30 : 20;

  const addCatalogProduct = (prod: CatalogProduct) => {
    if (items.length >= maxTags) return;
    if (items.some((it) => it.productId && it.productId === prod.id)) return;
    onChange([
      ...items,
      {
        productId: prod.id,
        name: prod.name,
        sku: prod.retailerId,
        url: prod.url,
        x: 0.5,
        y: 0.5,
      },
    ]);
  };

  const addManualProduct = () => {
    const cleanName = manualName.trim();
    const cleanId = manualProductId.trim();
    const cleanUrl = manualUrl.trim();
    if (!cleanName && !cleanId) return;
    if (items.length >= maxTags) return;

    const xPct = Math.min(100, Math.max(0, Number(manualX) || 50)) / 100;
    const yPct = Math.min(100, Math.max(0, Number(manualY) || 50)) / 100;

    onChange([
      ...items,
      {
        productId: cleanId,
        name: cleanName || `Product #${cleanId}`,
        url: cleanUrl || undefined,
        x: Number(xPct.toFixed(2)),
        y: Number(yPct.toFixed(2)),
      },
    ]);
    setManualName('');
    setManualProductId('');
    setManualUrl('');
  };

  return (
    <div className="space-y-3">
      {/* Live Meta Catalog Search */}
      <div className="space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={catalogQuery}
            onChange={(e) => setCatalogQuery(e.target.value)}
            placeholder={
              catalogAvailable
                ? `Search ${catalogName || 'Meta Shop Catalog'} products...`
                : 'Search Meta Commerce Catalog by product name or SKU...'
            }
            className="w-full text-xs border border-gray-200 rounded-xl pl-8 pr-8 py-2 focus:outline-none focus:border-gray-900 bg-gray-50/50"
          />
          {catalogLoading && (
            <Loader2 className="w-3.5 h-3.5 text-gray-500 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
          )}
        </div>

        {catalogProducts.length > 0 && (
          <div className="max-h-40 overflow-y-auto divide-y divide-gray-100 rounded-xl border border-gray-200 bg-gray-50/40">
            {catalogProducts.map((prod) => {
              const added = items.some((it) => it.productId === prod.id);
              return (
                <button
                  key={prod.id}
                  type="button"
                  disabled={added || items.length >= maxTags}
                  onClick={() => addCatalogProduct(prod)}
                  className="w-full px-2.5 py-2 flex items-center justify-between text-left hover:bg-white transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {prod.imageUrl ? (
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-lg object-cover border border-gray-200 shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-lg bg-gray-200 flex items-center justify-center shrink-0">
                        <ShoppingBag className="w-3.5 h-3.5 text-gray-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-gray-900 truncate">{prod.name}</div>
                      <div className="text-[10px] text-gray-500 font-mono truncate">
                        ID: {prod.id}
                        {prod.price ? ` · ${prod.price}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-900 text-white shrink-0 ml-2">
                    {added ? 'Added' : '+ Tag'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Manual Meta Catalog ID + Position Form */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          value={manualName}
          onChange={(e) => setManualName(e.target.value)}
          placeholder="Product Name"
          className="text-xs border border-gray-200 rounded-xl p-2 bg-gray-50/50 focus:outline-none focus:border-gray-900"
        />
        <input
          type="text"
          value={manualProductId}
          onChange={(e) => setManualProductId(e.target.value)}
          placeholder="Meta Catalog Product ID (digits)"
          className="text-xs border border-gray-200 rounded-xl p-2 bg-gray-50/50 focus:outline-none focus:border-gray-900"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <input
          type="url"
          value={manualUrl}
          onChange={(e) => setManualUrl(e.target.value)}
          placeholder="Optional Product URL"
          className="sm:col-span-2 text-xs border border-gray-200 rounded-xl p-2 bg-gray-50/50 focus:outline-none focus:border-gray-900"
        />
        {!isReel && (
          <div className="flex items-center gap-1.5 text-[10px] text-gray-500">
            <span className="font-semibold shrink-0">Pos:</span>
            <input
              type="number"
              min={0}
              max={100}
              value={manualX}
              onChange={(e) => setManualX(e.target.value)}
              title="Horizontal X position (%)"
              className="w-12 text-xs border border-gray-200 rounded-lg p-1.5 text-center bg-gray-50/50"
            />
            <span>,</span>
            <input
              type="number"
              min={0}
              max={100}
              value={manualY}
              onChange={(e) => setManualY(e.target.value)}
              title="Vertical Y position (%)"
              className="w-12 text-xs border border-gray-200 rounded-lg p-1.5 text-center bg-gray-50/50"
            />
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={addManualProduct}
        disabled={(!manualName.trim() && !manualProductId.trim()) || items.length >= maxTags}
        className="w-full py-1.5 px-3 bg-gray-900 hover:bg-black disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Add Product Tag</span>
      </button>

      {/* Tagged Product List */}
      {items.length > 0 && (
        <div className="space-y-1.5">
          {items.map((item, idx) => {
            const isValidMetaId = /^\d+$/.test((item.productId || '').trim());
            return (
              <div
                key={`${item.productId || item.name}-${idx}`}
                className="flex items-center justify-between p-2 rounded-xl bg-gray-50 border border-gray-200 text-xs"
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-gray-900 truncate">{item.name}</span>
                    {isValidMetaId ? (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Catalog ID
                      </span>
                    ) : (
                      <span className="inline-flex items-center text-[9px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">
                        Missing Numeric Catalog ID
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-gray-500 font-mono truncate">
                    {item.productId ? `ID: ${item.productId}` : 'No Meta ID'}
                    {!isReel && typeof item.x === 'number' && typeof item.y === 'number'
                      ? ` · (${Math.round(item.x * 100)}%, ${Math.round(item.y * 100)}%)`
                      : ''}
                    {item.url ? ` · ${item.url}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onChange(items.filter((_, i) => i !== idx))}
                  className="text-gray-400 hover:text-rose-600 p-1 cursor-pointer shrink-0"
                  aria-label="Remove product tag"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {catalogNote && (
        <div className="p-2 rounded-xl bg-gray-50 border border-gray-200/80 flex items-start gap-1.5 text-[10px] text-gray-500 leading-snug">
          <AlertCircle className="w-3.5 h-3.5 text-gray-400 shrink-0 mt-0.5" />
          <span>{catalogNote}</span>
        </div>
      )}
    </div>
  );
};
