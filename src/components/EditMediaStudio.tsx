'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { PostMedia } from '@/types/social';
import { SUPABASE_PUBLIC_URL, SUPABASE_PUBLIC_ANON_KEY, supabase } from '@/lib/supabase';
import {
  X,
  RotateCcw,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  Check,
  Crop as CropIcon,
  ZoomIn,
  ZoomOut,
  Move,
  Loader2,
  AlertCircle,
  Pencil,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

export interface EditMediaStudioProps {
  isOpen: boolean;
  mediaList: PostMedia[];
  initialIndex?: number;
  onSave: (updatedMedia: PostMedia[]) => Promise<void> | void;
  onCancel: () => void;
  onUpdatePermanentUrl?: (mediaId: string, permanentUrl: string) => void;
}

export type AspectRatioOption =
  | 'original'
  | 'freeform'
  | '1:1'
  | '4:5'
  | '3:4'
  | '9:16'
  | '1.91:1';

interface AspectRatioConfig {
  id: AspectRatioOption;
  title: string;
  subtitle: string;
  ratio: number | null; // width / height (null for freeform/original)
}

const ASPECT_RATIO_OPTIONS: AspectRatioConfig[] = [
  { id: 'original', title: 'Original', subtitle: 'Full image area', ratio: null },
  { id: 'freeform', title: 'Freeform', subtitle: 'Custom crop boundary', ratio: null },
  { id: '1:1', title: '1:1', subtitle: 'Square (Instagram Post)', ratio: 1 / 1 },
  { id: '4:5', title: '4:5', subtitle: 'Portrait (Instagram Feed)', ratio: 4 / 5 },
  { id: '3:4', title: '3:4', subtitle: 'Portrait (Standard)', ratio: 3 / 4 },
  { id: '9:16', title: '9:16', subtitle: 'Vertical (Stories & Reels)', ratio: 9 / 16 },
  { id: '1.91:1', title: '1.91:1', subtitle: 'Landscape (Feed)', ratio: 1.91 / 1 },
];

export interface CropRect {
  x: number; // 0..1 (fraction of image width)
  y: number; // 0..1 (fraction of image height)
  width: number; // 0..1 (fraction of image width)
  height: number; // 0..1 (fraction of image height)
}

export interface ItemEditState {
  aspectRatio: AspectRatioOption;
  cropNorm: CropRect;
  rotation: number; // 0, 90, 180, 270
  flipH: boolean;
  flipV: boolean;
  straighten: number; // -45 to 45
  zoom: number; // 0.5 to 3
  isModified: boolean;
}

const DEFAULT_ITEM_STATE: ItemEditState = {
  aspectRatio: 'original',
  cropNorm: { x: 0, y: 0, width: 1, height: 1 },
  rotation: 0,
  flipH: false,
  flipV: false,
  straighten: 0,
  zoom: 1,
  isModified: false,
};

/**
 * Calculates a centered crop box for a given target aspect ratio (width / height)
 * within an image of natural dimensions (nw, nh).
 */
function computeCenteredCrop(nw: number, nh: number, targetRatio: number | null): CropRect {
  if (!targetRatio || targetRatio <= 0 || nw <= 0 || nh <= 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  const imgRatio = nw / nh;

  if (imgRatio > targetRatio) {
    const normWidth = Math.min(1, Math.max(0.08, targetRatio / imgRatio));
    const normX = (1 - normWidth) / 2;
    return {
      x: Math.max(0, parseFloat(normX.toFixed(4))),
      y: 0,
      width: Math.min(1, parseFloat(normWidth.toFixed(4))),
      height: 1,
    };
  } else {
    const normHeight = Math.min(1, Math.max(0.08, imgRatio / targetRatio));
    const normY = (1 - normHeight) / 2;
    return {
      x: 0,
      y: Math.max(0, parseFloat(normY.toFixed(4))),
      width: 1,
      height: Math.min(1, parseFloat(normHeight.toFixed(4))),
    };
  }
}

/**
 * Uploads rendered JPEG edits directly to Supabase Storage CDN so edits >4.5MB succeed reliably.
 */
async function uploadEditedBlobToCloud(blob: Blob, cleanFileName: string): Promise<string | null> {
  const supabaseUrl = SUPABASE_PUBLIC_URL || 'https://mdykqpqhuwfpondyqnms.supabase.co';
  const bucketName = 'postingtube-media';
  const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${cleanFileName.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
  const encodedName = encodeURIComponent(uniqueName);
  const directUrl = `${supabaseUrl}/storage/v1/object/${bucketName}/${encodedName}`;

  let bearer = SUPABASE_PUBLIC_ANON_KEY;
  try {
    const sessionRes = await supabase?.auth?.getSession();
    const token = sessionRes?.data?.session?.access_token;
    if (token) bearer = token;
  } catch {}

  try {
    const directRes = await fetch(directUrl, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLIC_ANON_KEY,
        Authorization: `Bearer ${bearer}`,
        'Content-Type': 'image/jpeg',
        'x-upsert': 'true',
      },
      body: blob,
    });
    if (directRes.ok) {
      return `${supabaseUrl}/storage/v1/object/public/${bucketName}/${encodedName}`;
    }
  } catch {}

  if (blob.size <= 4.2 * 1024 * 1024) {
    try {
      const formData = new FormData();
      formData.append('file', blob, cleanFileName);
      const res = await fetch('/api/media/upload', { method: 'POST', body: formData });
      if (res.ok) {
        const data = await res.json();
        return data.url || data.file?.url || null;
      }
    } catch {}
  }
  return null;
}

/**
 * Visual SVG Wireframe Aspect Ratio Icon
 */
const RatioWireframeIcon: React.FC<{ id: AspectRatioOption; isSelected: boolean }> = ({
  id,
  isSelected,
}) => {
  const stroke = isSelected ? '#386646' : '#6b7280';
  const fill = isSelected ? '#CAE6D1' : '#f9fafb';

  switch (id) {
    case 'freeform':
      return (
        <svg width="20" height="20" viewBox="0 0 22 22" fill="none" className="shrink-0">
          <rect x="3" y="3" width="16" height="16" rx="2" stroke={stroke} strokeWidth="1.5" strokeDasharray="2 2" fill={fill} />
          <path d="M7 3V6M15 3V6M7 16V19M15 16V19M3 7H6M3 15H6M16 7H19M16 15H19" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 'original':
      return (
        <svg width="20" height="20" viewBox="0 0 22 22" fill="none" className="shrink-0">
          <rect x="2.5" y="3.5" width="17" height="15" rx="2" stroke={stroke} strokeWidth="1.5" fill={fill} />
          <path d="M6 7H9M6 7V10M16 15H13M16 15V12" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case '1:1':
      return (
        <svg width="20" height="20" viewBox="0 0 22 22" fill="none" className="shrink-0">
          <rect x="3.5" y="3.5" width="15" height="15" rx="2" stroke={stroke} strokeWidth="1.5" fill={fill} />
        </svg>
      );
    case '4:5':
      return (
        <svg width="20" height="20" viewBox="0 0 22 22" fill="none" className="shrink-0">
          <rect x="4.5" y="2.5" width="13" height="17" rx="2" stroke={stroke} strokeWidth="1.5" fill={fill} />
        </svg>
      );
    case '3:4':
      return (
        <svg width="20" height="20" viewBox="0 0 22 22" fill="none" className="shrink-0">
          <rect x="5" y="2.5" width="12" height="17" rx="2" stroke={stroke} strokeWidth="1.5" fill={fill} />
        </svg>
      );
    case '9:16':
      return (
        <svg width="20" height="20" viewBox="0 0 22 22" fill="none" className="shrink-0">
          <rect x="6" y="2" width="10" height="18" rx="2" stroke={stroke} strokeWidth="1.5" fill={fill} />
        </svg>
      );
    case '1.91:1':
      return (
        <svg width="20" height="20" viewBox="0 0 22 22" fill="none" className="shrink-0">
          <rect x="2" y="6" width="18" height="10" rx="2" stroke={stroke} strokeWidth="1.5" fill={fill} />
        </svg>
      );
    default:
      return null;
  }
};

export const EditMediaStudio: React.FC<EditMediaStudioProps> = ({
  isOpen,
  mediaList,
  initialIndex = 0,
  onSave,
  onCancel,
  onUpdatePermanentUrl,
}) => {
  const imageMediaList = useMemo(() => {
    return mediaList.filter(
      (m) =>
        m.type === 'image' ||
        /\.(png|jpe?g|webp|gif|svg)$/i.test(m.url || '') ||
        /\.(png|jpe?g|webp|gif|svg)$/i.test(m.name || '')
    );
  }, [mediaList]);

  const [itemsList, setItemsList] = useState<PostMedia[]>(() => [...imageMediaList]);
  const [activeIndex, setActiveIndex] = useState<number>(() => {
    return initialIndex >= 0 && initialIndex < imageMediaList.length ? initialIndex : 0;
  });

  // Track independent edit state per media item ID, seeded cleanly if edited previously
  const [editsMap, setEditsMap] = useState<Record<string, ItemEditState>>(() => {
    const seed: Record<string, ItemEditState> = {};
    imageMediaList.forEach((m) => {
      if (m.editMetadata) {
        seed[m.id] = {
          aspectRatio: (m.editMetadata.aspectRatio as AspectRatioOption) || 'original',
          cropNorm: m.editMetadata.cropRect || { x: 0, y: 0, width: 1, height: 1 },
          rotation: m.editMetadata.rotation || 0,
          flipH: Boolean(m.editMetadata.flipH),
          flipV: Boolean(m.editMetadata.flipV),
          straighten: m.editMetadata.straighten || 0,
          zoom: m.editMetadata.zoom || 1,
          isModified: false,
        };
      }
    });
    return seed;
  });

  const [isApplying, setIsApplying] = useState(false);
  const [showDiscardModal, setShowDiscardModal] = useState(false);

  // Carousel slide drag reorder state
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Per-URL natural dimensions cache so cached or switched slides never use stale 800x800 ratios
  const [dimensionsByUrl, setDimensionsByUrl] = useState<Record<string, { width: number; height: number }>>({});
  const [stageViewport, setStageViewport] = useState<{ width: number; height: number }>({
    width: 340,
    height: 340,
  });

  const canvasViewportRef = useRef<HTMLDivElement>(null);
  const imageWrapperRef = useRef<HTMLDivElement>(null);
  const activeImgRef = useRef<HTMLImageElement>(null);

  // Unified pointer drag state (supports touch + mouse smoothly)
  const [dragInteraction, setDragInteraction] = useState<{
    type: 'move' | 'handle';
    handle?: string;
    startX: number;
    startY: number;
    initialCrop: CropRect;
    containerWidth: number;
    containerHeight: number;
  } | null>(null);

  const moveItem = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex < 0 ||
      fromIndex >= itemsList.length ||
      toIndex < 0 ||
      toIndex >= itemsList.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    setItemsList((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next.map((item, idx) => ({ ...item, order: idx }));
    });
    setActiveIndex(toIndex);
  };

  const isMultiple = itemsList.length > 1;
  const activeMedia = itemsList[activeIndex] || itemsList[0];
  const activeMediaId = activeMedia?.id;
  const activeMediaUrl = activeMedia?.url;

  const naturalDimensions = useMemo(() => {
    if (activeMediaUrl && dimensionsByUrl[activeMediaUrl]) {
      return dimensionsByUrl[activeMediaUrl];
    }
    return { width: 900, height: 900 };
  }, [activeMediaUrl, dimensionsByUrl]);

  // Measure available canvas stage area accurately across mobile rotation / desktop resize
  useEffect(() => {
    const el = canvasViewportRef.current;
    if (!el || !isOpen) return;

    const measure = () => {
      const w = Math.max(180, el.clientWidth - 16);
      const h = Math.max(180, el.clientHeight - 16);
      setStageViewport((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [isOpen, isMultiple]);

  // Pre-measure natural dimensions whenever active image URL changes
  useEffect(() => {
    if (!activeMediaUrl) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const nw = img.naturalWidth || 900;
      const nh = img.naturalHeight || 900;
      setDimensionsByUrl((prev) =>
        prev[activeMediaUrl]?.width === nw && prev[activeMediaUrl]?.height === nh
          ? prev
          : { ...prev, [activeMediaUrl]: { width: nw, height: nh } }
      );
    };
    img.src = activeMediaUrl;
    return () => {
      cancelled = true;
    };
  }, [activeMediaUrl]);

  // Compute exact unclipped pixel box dimensions matching natural image aspect ratio inside canvasViewport
  const stageBox = useMemo(() => {
    const { width: nw, height: nh } = naturalDimensions;
    const safeRatio = nw > 0 && nh > 0 ? nw / nh : 1;
    let w = stageViewport.width;
    let h = w / safeRatio;
    if (h > stageViewport.height) {
      h = stageViewport.height;
      w = h * safeRatio;
    }
    return {
      width: Math.max(80, Math.round(w)),
      height: Math.max(80, Math.round(h)),
    };
  }, [naturalDimensions, stageViewport]);

  const currentEdit = useMemo<ItemEditState>(() => {
    if (!activeMediaId) return DEFAULT_ITEM_STATE;
    return editsMap[activeMediaId] || DEFAULT_ITEM_STATE;
  }, [editsMap, activeMediaId]);

  const updateCurrentEdit = useCallback(
    (updater: Partial<ItemEditState> | ((prev: ItemEditState) => ItemEditState)) => {
      if (!activeMediaId) return;
      setEditsMap((prev) => {
        const existing = prev[activeMediaId] || DEFAULT_ITEM_STATE;
        const next = typeof updater === 'function' ? updater(existing) : { ...existing, ...updater };
        return {
          ...prev,
          [activeMediaId]: {
            ...next,
            isModified: true,
          },
        };
      });
    },
    [activeMediaId]
  );

  const modifiedCount = useMemo(() => {
    return Object.values(editsMap).filter((e) => e.isModified).length;
  }, [editsMap]);

  // Aspect ratio selection handler
  const handleSelectAspectRatio = (ratioId: AspectRatioOption) => {
    const config = ASPECT_RATIO_OPTIONS.find((o) => o.id === ratioId);
    const nw = naturalDimensions.width || 900;
    const nh = naturalDimensions.height || 900;

    if (ratioId === 'original') {
      updateCurrentEdit({
        aspectRatio: 'original',
        cropNorm: { x: 0, y: 0, width: 1, height: 1 },
      });
    } else if (ratioId === 'freeform') {
      updateCurrentEdit((prev) => {
        const isFullFrame =
          prev.cropNorm.x <= 0.01 &&
          prev.cropNorm.y <= 0.01 &&
          prev.cropNorm.width >= 0.98 &&
          prev.cropNorm.height >= 0.98;
        return {
          ...prev,
          aspectRatio: 'freeform',
          cropNorm: isFullFrame
            ? { x: 0.06, y: 0.06, width: 0.88, height: 0.88 }
            : prev.cropNorm,
        };
      });
    } else if (config?.ratio) {
      const newCrop = computeCenteredCrop(nw, nh, config.ratio);
      updateCurrentEdit({
        aspectRatio: ratioId,
        cropNorm: newCrop,
      });
    }
  };

  const handleRotateLeft = () => {
    updateCurrentEdit((prev) => ({ ...prev, rotation: (prev.rotation - 90 + 360) % 360 }));
  };

  const handleRotateRight = () => {
    updateCurrentEdit((prev) => ({ ...prev, rotation: (prev.rotation + 90) % 360 }));
  };

  const handleFlipHorizontal = () => {
    updateCurrentEdit((prev) => ({ ...prev, flipH: !prev.flipH }));
  };

  const handleFlipVertical = () => {
    updateCurrentEdit((prev) => ({ ...prev, flipV: !prev.flipV }));
  };

  const handleStraightenChange = (val: number) => {
    const clamped = Math.max(-45, Math.min(45, val));
    updateCurrentEdit((prev) => ({ ...prev, straighten: clamped }));
  };

  const handleCenter = () => {
    updateCurrentEdit((prev) => {
      const w = prev.cropNorm.width;
      const h = prev.cropNorm.height;
      return {
        ...prev,
        cropNorm: {
          x: Math.max(0, (1 - w) / 2),
          y: Math.max(0, (1 - h) / 2),
          width: w,
          height: h,
        },
      };
    });
  };

  const handleResetToOriginal = () => {
    if (!activeMediaId) return;
    setEditsMap((prev) => ({
      ...prev,
      [activeMediaId]: {
        ...DEFAULT_ITEM_STATE,
        isModified: false,
      },
    }));
  };

  const handleZoom = (delta: number) => {
    const nextZoom = Math.max(0.5, Math.min(3, currentEdit.zoom + delta));
    updateCurrentEdit({ zoom: parseFloat(nextZoom.toFixed(2)) });
  };

  // Unified Pointer Drag Handlers (60 FPS on Touch Screens AND Laptop Trackpad/Mouse)
  const startDragMove = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    if (!imageWrapperRef.current) return;
    const rect = imageWrapperRef.current.getBoundingClientRect();

    setDragInteraction({
      type: 'move',
      startX: e.clientX,
      startY: e.clientY,
      initialCrop: { ...currentEdit.cropNorm },
      containerWidth: rect.width,
      containerHeight: rect.height,
    });
  };

  const startDragHandle = (e: React.PointerEvent, handle: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    if (!imageWrapperRef.current) return;
    const rect = imageWrapperRef.current.getBoundingClientRect();

    // If user drags a crop handle directly from Original mode, unlock Freeform automatically
    if (currentEdit.aspectRatio === 'original') {
      updateCurrentEdit((prev) => ({ ...prev, aspectRatio: 'freeform' }));
    }

    setDragInteraction({
      type: 'handle',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      initialCrop: { ...currentEdit.cropNorm },
      containerWidth: rect.width,
      containerHeight: rect.height,
    });
  };

  useEffect(() => {
    if (!dragInteraction) return;

    const onPointerMove = (e: PointerEvent) => {
      const { type, handle, startX, startY, initialCrop, containerWidth, containerHeight } =
        dragInteraction;
      if (containerWidth <= 0 || containerHeight <= 0) return;

      const deltaX = (e.clientX - startX) / containerWidth;
      const deltaY = (e.clientY - startY) / containerHeight;

      if (type === 'move') {
        const maxX = Math.max(0, 1 - initialCrop.width);
        const maxY = Math.max(0, 1 - initialCrop.height);
        const nextX = Math.max(0, Math.min(maxX, initialCrop.x + deltaX));
        const nextY = Math.max(0, Math.min(maxY, initialCrop.y + deltaY));

        updateCurrentEdit({
          cropNorm: {
            x: parseFloat(nextX.toFixed(4)),
            y: parseFloat(nextY.toFixed(4)),
            width: initialCrop.width,
            height: initialCrop.height,
          },
        });
      } else if (type === 'handle' && handle) {
        let newX = initialCrop.x;
        let newY = initialCrop.y;
        let newW = initialCrop.width;
        let newH = initialCrop.height;

        const isFreeform = currentEdit.aspectRatio === 'freeform' || currentEdit.aspectRatio === 'original';

        if (isFreeform) {
          if (handle.includes('e')) {
            newW = Math.max(0.08, Math.min(1 - initialCrop.x, initialCrop.width + deltaX));
          }
          if (handle.includes('s')) {
            newH = Math.max(0.08, Math.min(1 - initialCrop.y, initialCrop.height + deltaY));
          }
          if (handle.includes('w')) {
            const clampedX = Math.max(0, Math.min(initialCrop.x + initialCrop.width - 0.08, initialCrop.x + deltaX));
            newW = initialCrop.x + initialCrop.width - clampedX;
            newX = clampedX;
          }
          if (handle.includes('n')) {
            const clampedY = Math.max(0, Math.min(initialCrop.y + initialCrop.height - 0.08, initialCrop.y + deltaY));
            newH = initialCrop.y + initialCrop.height - clampedY;
            newY = clampedY;
          }
        } else {
          const activeCfg = ASPECT_RATIO_OPTIONS.find((o) => o.id === currentEdit.aspectRatio);
          const targetRatio = activeCfg?.ratio || 1;
          const nw = naturalDimensions.width || 900;
          const nh = naturalDimensions.height || 900;
          const ratioFactor = nw / (nh * targetRatio);

          if (handle === 'se' || handle === 'e' || handle === 's') {
            if (handle === 's') {
              newH = Math.max(0.08, Math.min(1 - initialCrop.y, initialCrop.height + deltaY));
              newW = newH / ratioFactor;
              if (initialCrop.x + newW > 1) {
                newW = 1 - initialCrop.x;
                newH = newW * ratioFactor;
              }
            } else {
              newW = Math.max(0.08, Math.min(1 - initialCrop.x, initialCrop.width + deltaX));
              newH = newW * ratioFactor;
              if (initialCrop.y + newH > 1) {
                newH = 1 - initialCrop.y;
                newW = newH / ratioFactor;
              }
            }
          } else if (handle === 'sw' || handle === 'w') {
            const clampedX = Math.max(0, Math.min(initialCrop.x + initialCrop.width - 0.08, initialCrop.x + deltaX));
            newW = initialCrop.x + initialCrop.width - clampedX;
            newH = newW * ratioFactor;
            if (initialCrop.y + newH > 1) {
              newH = 1 - initialCrop.y;
              newW = newH / ratioFactor;
              newX = initialCrop.x + (initialCrop.width - newW);
            } else {
              newX = clampedX;
            }
          } else if (handle === 'ne' || handle === 'n') {
            if (handle === 'n') {
              const clampedY = Math.max(0, Math.min(initialCrop.y + initialCrop.height - 0.08, initialCrop.y + deltaY));
              newH = initialCrop.y + initialCrop.height - clampedY;
              newW = newH / ratioFactor;
              if (initialCrop.x + newW > 1) {
                newW = 1 - initialCrop.x;
                newH = newW * ratioFactor;
                newY = initialCrop.y + (initialCrop.height - newH);
              } else {
                newY = clampedY;
              }
            } else {
              newW = Math.max(0.08, Math.min(1 - initialCrop.x, initialCrop.width + deltaX));
              newH = newW * ratioFactor;
              const potentialY = initialCrop.y + (initialCrop.height - newH);
              if (potentialY >= 0) {
                newY = potentialY;
              } else {
                newY = 0;
                newH = initialCrop.y + initialCrop.height;
                newW = newH / ratioFactor;
              }
            }
          } else if (handle === 'nw') {
            const clampedX = Math.max(0, Math.min(initialCrop.x + initialCrop.width - 0.08, initialCrop.x + deltaX));
            newW = initialCrop.x + initialCrop.width - clampedX;
            newH = newW * ratioFactor;
            const potentialY = initialCrop.y + (initialCrop.height - newH);
            if (potentialY >= 0) {
              newX = clampedX;
              newY = potentialY;
            } else {
              newY = 0;
              newH = initialCrop.y + initialCrop.height;
              newW = newH / ratioFactor;
              newX = initialCrop.x + (initialCrop.width - newW);
            }
          }
        }

        const safeW = Math.min(1, Math.max(0.08, parseFloat(newW.toFixed(4))));
        const safeH = Math.min(1, Math.max(0.08, parseFloat(newH.toFixed(4))));
        const safeX = Math.max(0, Math.min(1 - safeW, parseFloat(newX.toFixed(4))));
        const safeY = Math.max(0, Math.min(1 - safeH, parseFloat(newY.toFixed(4))));

        updateCurrentEdit({
          aspectRatio: currentEdit.aspectRatio === 'original' ? 'freeform' : currentEdit.aspectRatio,
          cropNorm: {
            x: safeX,
            y: safeY,
            width: safeW,
            height: safeH,
          },
        });
      }
    };

    const onPointerUp = () => {
      setDragInteraction(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [dragInteraction, currentEdit.aspectRatio, naturalDimensions, updateCurrentEdit]);

  const handleAttemptCancel = useCallback(() => {
    if (modifiedCount > 0) {
      setShowDiscardModal(true);
    } else {
      onCancel();
    }
  }, [modifiedCount, onCancel]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        handleAttemptCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleAttemptCancel]);

  const handleApplyChanges = async () => {
    try {
      setIsApplying(true);

      const optimisticMediaList: PostMedia[] = [];
      const uploadsToRun: Array<{
        targetItemId: string;
        localBlobUrl: string;
        blob: Blob;
        cleanFileName: string;
      }> = [];

      for (let i = 0; i < itemsList.length; i++) {
        const item = itemsList[i];
        const editState = editsMap[item.id];

        if (!editState || !editState.isModified) {
          optimisticMediaList.push({
            ...item,
            order: i,
          });
          continue;
        }

        const sourceUrl = item.url;
        const domImage =
          i === activeIndex && activeImgRef.current && activeImgRef.current.complete
            ? activeImgRef.current
            : null;

        const renderedBlob = await renderTransformedImageBlob(sourceUrl, editState, domImage);

        if (renderedBlob) {
          const localBlobUrl = URL.createObjectURL(renderedBlob);
          const cleanFileName = (item.name || 'image.jpg').replace(/\.[^.]+$/, '') + '-edited.jpg';

          uploadsToRun.push({
            targetItemId: item.id,
            localBlobUrl,
            blob: renderedBlob,
            cleanFileName,
          });

          optimisticMediaList.push({
            ...item,
            url: localBlobUrl,
            originalUrl: localBlobUrl,
            thumbnailUrl: localBlobUrl,
            size: renderedBlob.size,
            aspectRatio: editState.aspectRatio,
            order: i,
            editMetadata: {
              aspectRatio: editState.aspectRatio,
              rotation: editState.rotation,
              flipH: editState.flipH,
              flipV: editState.flipV,
              straighten: editState.straighten,
              zoom: editState.zoom,
              cropRect: editState.cropNorm,
            },
          });
        } else {
          optimisticMediaList.push({
            ...item,
            order: i,
          });
        }
      }

      onSave(optimisticMediaList);

      if (uploadsToRun.length > 0) {
        Promise.all(
          uploadsToRun.map(async ({ targetItemId, localBlobUrl, blob, cleanFileName }) => {
            try {
              const permanentUrl = await uploadEditedBlobToCloud(blob, cleanFileName);
              if (permanentUrl && onUpdatePermanentUrl) {
                onUpdatePermanentUrl(targetItemId, permanentUrl);
                setTimeout(() => {
                  try {
                    URL.revokeObjectURL(localBlobUrl);
                  } catch {}
                }, 3000);
              }
            } catch (upErr) {
              console.warn('[EditMediaStudio] Background upload notice:', upErr);
            }
          })
        );
      }
    } catch (err) {
      console.error('[EditMediaStudio] Apply changes failed:', err);
      alert('Failed to apply edits. Please retry.');
    } finally {
      setIsApplying(false);
    }
  };

  if (!isOpen || itemsList.length === 0) return null;

  const totalRotation = currentEdit.rotation + currentEdit.straighten;
  const scaleX = (currentEdit.flipH ? -1 : 1) * currentEdit.zoom;
  const scaleY = (currentEdit.flipV ? -1 : 1) * currentEdit.zoom;
  const isDragging = dragInteraction !== null;

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col select-none overflow-hidden animate-in fade-in duration-150 font-sans">
      {/* 1. TOP HEADER */}
      <header className="h-14 sm:h-16 px-4 sm:px-6 border-b border-gray-200/90 flex items-center justify-between shrink-0 bg-white z-30">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#CAE6D1]/65 border border-[#9CC7A8]/80 flex items-center justify-center text-[#1F3A28] shadow-2xs shrink-0">
            <Pencil className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <h1 className="text-sm sm:text-base font-extrabold text-gray-900 tracking-tight truncate">
                Edit Media
              </h1>
              <span className="text-[10px] font-bold text-[#182B1E] bg-[#CAE6D1]/65 border border-[#9CC7A8]/80 px-2 py-0.5 rounded-full shrink-0">
                Instant Studio
              </span>
            </div>
            <p className="text-[11px] text-gray-500 font-medium truncate">
              {isMultiple
                ? `Slide ${activeIndex + 1} of ${itemsList.length} · ${activeMedia?.name || 'Image'}`
                : activeMedia?.name || 'Adjust crop, aspect ratio and orientation'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAttemptCancel}
          className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
          title="Close (Esc)"
          aria-label="Close Edit Media"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* 2. MAIN WORKSPACE: SCROLLABLE ON MOBILE, SPLIT SIDEBAR ON DESKTOP */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden relative bg-gray-50/70">
        {/* LEFT / TOP: INTERACTIVE EDITING CANVAS */}
        <main className="h-[44vh] min-h-[280px] sm:min-h-[340px] lg:h-auto lg:flex-1 shrink-0 flex flex-col items-center justify-between p-3 sm:p-5 relative overflow-hidden">
          {/* Non-overlapping Zoom Control Strip */}
          <div className="w-full flex items-center justify-between sm:justify-center gap-2 shrink-0 pb-2 z-20">
            <div className="inline-flex items-center bg-white rounded-xl border border-gray-200/90 shadow-xs p-1 gap-1">
              <button
                type="button"
                onClick={() => handleZoom(-0.2)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600 transition-colors cursor-pointer"
                title="Zoom Out"
                aria-label="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <span className="text-[11px] font-mono font-bold text-gray-800 px-1.5 min-w-[42px] text-center">
                {Math.round(currentEdit.zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => handleZoom(0.2)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600 transition-colors cursor-pointer"
                title="Zoom In"
                aria-label="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              {currentEdit.zoom !== 1 && (
                <>
                  <div className="w-px h-4 bg-gray-200 mx-0.5" />
                  <button
                    type="button"
                    onClick={() => updateCurrentEdit({ zoom: 1 })}
                    className="py-1 px-2 rounded-lg hover:bg-gray-100 text-gray-600 transition-colors cursor-pointer text-[10px] font-semibold"
                  >
                    Reset
                  </button>
                </>
              )}
            </div>

            <span className="text-[10px] font-semibold text-gray-500 bg-white border border-gray-200/80 px-2.5 py-1 rounded-lg sm:hidden">
              {naturalDimensions.width}×{naturalDimensions.height}
            </span>
          </div>

          {/* Measured Canvas Viewport Frame (Guarantees 100% Full 9:16 / 16:9 / 4:5 Display Without Clipping) */}
          <div
            ref={canvasViewportRef}
            className="flex-1 w-full min-h-0 flex items-center justify-center overflow-hidden p-2"
          >
            <div
              ref={imageWrapperRef}
              className="relative select-none shadow-xl rounded-sm overflow-hidden touch-none bg-neutral-900"
              style={{
                width: `${stageBox.width}px`,
                height: `${stageBox.height}px`,
                touchAction: 'none',
              }}
            >
              <img
                ref={activeImgRef}
                src={activeMediaUrl}
                crossOrigin="anonymous"
                alt={activeMedia?.name || 'Editable media'}
                draggable={false}
                onLoad={(e) => {
                  const nw = e.currentTarget.naturalWidth || 900;
                  const nh = e.currentTarget.naturalHeight || 900;
                  if (activeMediaUrl) {
                    setDimensionsByUrl((prev) =>
                      prev[activeMediaUrl]?.width === nw && prev[activeMediaUrl]?.height === nh
                        ? prev
                        : { ...prev, [activeMediaUrl]: { width: nw, height: nh } }
                    );
                  }
                }}
                className="w-full h-full object-contain block pointer-events-none select-none"
                style={{
                  transform: `rotate(${totalRotation}deg) scale(${scaleX}, ${scaleY})`,
                  transition: isDragging ? 'none' : 'transform 0.15s ease-out',
                }}
              />

              {/* Interactive Touch & Mouse Crop Box */}
              <div
                onPointerDown={startDragMove}
                className="absolute z-20 cursor-move border-2 border-white ring-1 ring-black/40 touch-none"
                style={{
                  left: `${currentEdit.cropNorm.x * 100}%`,
                  top: `${currentEdit.cropNorm.y * 100}%`,
                  width: `${currentEdit.cropNorm.width * 100}%`,
                  height: `${currentEdit.cropNorm.height * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.52)',
                  touchAction: 'none',
                  transition: isDragging ? 'none' : 'all 0.14s cubic-bezier(0.4, 0, 0.2, 1)',
                }}
              >
                {/* Rule of Thirds 3x3 Guide Grid */}
                <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 z-10">
                  <div className="border-r border-b border-white/45" />
                  <div className="border-r border-b border-white/45" />
                  <div className="border-b border-white/45" />
                  <div className="border-r border-b border-white/45" />
                  <div className="border-r border-b border-white/45" />
                  <div className="border-b border-white/45" />
                  <div className="border-r border-white/45" />
                  <div className="border-r border-white/45" />
                  <div />
                </div>

                {/* 4 Corner Handles with Enlarged Touch Hitboxes */}
                <div
                  onPointerDown={(e) => startDragHandle(e, 'nw')}
                  className="absolute -top-4 -left-4 w-8 h-8 flex items-center justify-center cursor-nwse-resize z-30 touch-none"
                  title="Resize top-left"
                >
                  <span className="w-3.5 h-3.5 bg-white border border-gray-900 shadow-md rounded-xs" />
                </div>
                <div
                  onPointerDown={(e) => startDragHandle(e, 'ne')}
                  className="absolute -top-4 -right-4 w-8 h-8 flex items-center justify-center cursor-nesw-resize z-30 touch-none"
                  title="Resize top-right"
                >
                  <span className="w-3.5 h-3.5 bg-white border border-gray-900 shadow-md rounded-xs" />
                </div>
                <div
                  onPointerDown={(e) => startDragHandle(e, 'sw')}
                  className="absolute -bottom-4 -left-4 w-8 h-8 flex items-center justify-center cursor-nesw-resize z-30 touch-none"
                  title="Resize bottom-left"
                >
                  <span className="w-3.5 h-3.5 bg-white border border-gray-900 shadow-md rounded-xs" />
                </div>
                <div
                  onPointerDown={(e) => startDragHandle(e, 'se')}
                  className="absolute -bottom-4 -right-4 w-8 h-8 flex items-center justify-center cursor-nwse-resize z-30 touch-none"
                  title="Resize bottom-right"
                >
                  <span className="w-3.5 h-3.5 bg-white border border-gray-900 shadow-md rounded-xs" />
                </div>

                {/* 4 Edge Handles with Enlarged Touch Hitboxes */}
                <div
                  onPointerDown={(e) => startDragHandle(e, 'n')}
                  className="absolute -top-3 left-1/2 -translate-x-1/2 w-10 h-6 flex items-center justify-center cursor-ns-resize z-30 touch-none"
                  title="Resize top"
                >
                  <span className="w-6 h-2 bg-white border border-gray-900 shadow-md rounded-xs" />
                </div>
                <div
                  onPointerDown={(e) => startDragHandle(e, 's')}
                  className="absolute -bottom-3 left-1/2 -translate-x-1/2 w-10 h-6 flex items-center justify-center cursor-ns-resize z-30 touch-none"
                  title="Resize bottom"
                >
                  <span className="w-6 h-2 bg-white border border-gray-900 shadow-md rounded-xs" />
                </div>
                <div
                  onPointerDown={(e) => startDragHandle(e, 'w')}
                  className="absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-10 flex items-center justify-center cursor-ew-resize z-30 touch-none"
                  title="Resize left"
                >
                  <span className="w-2 h-6 bg-white border border-gray-900 shadow-md rounded-xs" />
                </div>
                <div
                  onPointerDown={(e) => startDragHandle(e, 'e')}
                  className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-10 flex items-center justify-center cursor-ew-resize z-30 touch-none"
                  title="Resize right"
                >
                  <span className="w-2 h-6 bg-white border border-gray-900 shadow-md rounded-xs" />
                </div>
              </div>
            </div>
          </div>

          {/* Carousel Thumbnail Strip (Docked cleanly below stage, never overlapping photo) */}
          {isMultiple && (
            <div className="w-full flex items-center justify-center pt-2 shrink-0 z-20">
              <div className="bg-white/95 px-3 py-2 rounded-2xl border border-gray-200/90 shadow-md flex flex-col gap-1.5 max-w-full">
                <div className="flex items-center justify-between text-[11px] font-semibold text-gray-700 gap-3">
                  <div className="flex items-center space-x-1.5 min-w-0">
                    <span className="text-gray-400 font-normal">Slide:</span>
                    <span className="font-bold text-gray-900 truncate">
                      {activeIndex + 1} / {itemsList.length}
                    </span>
                  </div>
                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      type="button"
                      disabled={activeIndex === 0}
                      onClick={() => moveItem(activeIndex, activeIndex - 1)}
                      className="p-1 px-2 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-30 text-gray-700 text-[10px] font-bold flex items-center space-x-0.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-3 h-3" />
                      <span>Left</span>
                    </button>
                    <button
                      type="button"
                      disabled={activeIndex === itemsList.length - 1}
                      onClick={() => moveItem(activeIndex, activeIndex + 1)}
                      className="p-1 px-2 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-30 text-gray-700 text-[10px] font-bold flex items-center space-x-0.5 cursor-pointer"
                    >
                      <span>Right</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto py-0.5">
                  {itemsList.map((media, idx) => {
                    const isCur = idx === activeIndex;
                    const hasEdits = editsMap[media.id]?.isModified;
                    const isDragOver = dragOverIndex === idx;
                    const isBeingDragged = draggedIndex === idx;

                    return (
                      <button
                        key={media.id || idx}
                        type="button"
                        draggable={isMultiple}
                        onDragStart={(e) => {
                          setDraggedIndex(idx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(idx));
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverIndex !== idx) setDragOverIndex(idx);
                        }}
                        onDragLeave={() => {
                          if (dragOverIndex === idx) setDragOverIndex(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggedIndex !== null && draggedIndex !== idx) {
                            moveItem(draggedIndex, idx);
                          }
                          setDraggedIndex(null);
                          setDragOverIndex(null);
                        }}
                        onDragEnd={() => {
                          setDraggedIndex(null);
                          setDragOverIndex(null);
                        }}
                        onClick={() => setActiveIndex(idx)}
                        className={`relative w-11 h-11 sm:w-13 sm:h-13 rounded-xl overflow-hidden shrink-0 transition-all cursor-pointer select-none ${
                          isCur
                            ? 'ring-2 ring-[#7AAE8A] ring-offset-1 border-2 border-[#6FA581]'
                            : 'border border-gray-200/90 opacity-75 hover:opacity-100'
                        } ${isDragOver ? 'ring-2 ring-amber-500 scale-105' : ''} ${
                          isBeingDragged ? 'opacity-35 scale-95' : ''
                        }`}
                      >
                        <img
                          src={media.thumbnailUrl || media.url}
                          alt={`Slide ${idx + 1}`}
                          className="w-full h-full object-cover pointer-events-none"
                        />
                        <span className="absolute bottom-0.5 right-1 text-[9px] font-bold text-white bg-black/60 px-1 rounded-sm pointer-events-none">
                          {idx + 1}
                        </span>
                        {hasEdits && (
                          <div className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#5A916B] ring-1 ring-white pointer-events-none" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT / BOTTOM EDITING PANEL */}
        <aside className="w-full lg:w-[360px] bg-white border-t lg:border-t-0 lg:border-l border-gray-200/90 flex flex-col justify-between shrink-0 lg:h-full lg:overflow-y-auto z-20">
          <div className="p-4 sm:p-5 space-y-5">
            <div className="border-b border-gray-200/80 pb-2.5 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-[#182B1E] uppercase tracking-wider bg-[#CAE6D1]/65 border border-[#9CC7A8]/80 px-2.5 py-1 rounded-lg">
                  Edit
                </span>
                <span className="text-xs text-gray-500 font-medium">Crop &amp; Transform</span>
              </div>
              <span className="text-[11px] font-mono text-gray-400">
                {currentEdit.aspectRatio === 'original' ? 'Original' : currentEdit.aspectRatio}
              </span>
            </div>

            {/* A. ASPECT RATIO SELECTOR (Compact 2-Column Grid on Mobile so ALL 7 Ratios + Controls Stay Accessible) */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center space-x-1.5">
                <CropIcon className="w-3.5 h-3.5 text-gray-500" />
                <span>Aspect Ratio</span>
              </h3>

              <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
                {ASPECT_RATIO_OPTIONS.map((opt) => {
                  const isSelected = currentEdit.aspectRatio === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectAspectRatio(opt.id)}
                      className={`w-full flex items-center justify-between p-2 sm:p-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer active:scale-[0.98] ${
                        isSelected
                          ? 'border-[#7AAE8A] bg-[#CAE6D1]/55 text-[#182B1E] ring-1 ring-[#CAE6D1]/70 shadow-2xs'
                          : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50/80 text-gray-700'
                      }`}
                    >
                      <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
                        <RatioWireframeIcon id={opt.id} isSelected={isSelected} />
                        <div className="text-left min-w-0">
                          <span className="font-bold block leading-tight truncate">{opt.title}</span>
                          <span className="text-[10px] text-gray-400 block leading-tight mt-0.5 truncate">
                            {opt.subtitle}
                          </span>
                        </div>
                      </div>

                      {isSelected && (
                        <div className="w-4 h-4 rounded-full bg-[#CAE6D1] text-[#182B1E] border border-[#9CC7A8] flex items-center justify-center shrink-0 ml-1">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* B. ROTATE & FLIP */}
            <div className="space-y-2.5 pt-3 border-t border-gray-100">
              <span className="text-xs font-bold text-gray-900 uppercase tracking-wider block">
                Rotate &amp; Flip
              </span>
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={handleRotateLeft}
                  className="py-2.5 px-2 rounded-xl border border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-gray-700 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95"
                >
                  <RotateCcw className="w-4 h-4 text-gray-600" />
                  <span className="text-[10px] font-medium">-90°</span>
                </button>
                <button
                  type="button"
                  onClick={handleRotateRight}
                  className="py-2.5 px-2 rounded-xl border border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-gray-700 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95"
                >
                  <RotateCw className="w-4 h-4 text-gray-600" />
                  <span className="text-[10px] font-medium">+90°</span>
                </button>
                <button
                  type="button"
                  onClick={handleFlipHorizontal}
                  className={`py-2.5 px-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95 ${
                    currentEdit.flipH
                      ? 'border-[#7AAE8A] bg-[#CAE6D1]/65 text-[#182B1E] font-bold'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-gray-700'
                  }`}
                >
                  <FlipHorizontal className="w-4 h-4" />
                  <span className="text-[10px] font-medium">Flip H</span>
                </button>
                <button
                  type="button"
                  onClick={handleFlipVertical}
                  className={`py-2.5 px-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95 ${
                    currentEdit.flipV
                      ? 'border-[#7AAE8A] bg-[#CAE6D1]/65 text-[#182B1E] font-bold'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-gray-700'
                  }`}
                >
                  <FlipVertical className="w-4 h-4" />
                  <span className="text-[10px] font-medium">Flip V</span>
                </button>
              </div>
            </div>

            {/* C. STRAIGHTEN */}
            <div className="space-y-2 pt-3 border-t border-gray-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-900 uppercase tracking-wider block">
                  Straighten
                </span>
                <span className="font-mono text-xs font-bold text-[#1F3A28]">
                  {currentEdit.straighten > 0 ? `+${currentEdit.straighten}°` : `${currentEdit.straighten}°`}
                </span>
              </div>
              <div className="flex items-center space-x-3">
                <span className="text-[10px] text-gray-400 font-mono">-45°</span>
                <input
                  type="range"
                  min="-45"
                  max="45"
                  step="1"
                  value={currentEdit.straighten}
                  onChange={(e) => handleStraightenChange(parseInt(e.target.value, 10))}
                  className="w-full accent-[#386646] cursor-pointer"
                />
                <span className="text-[10px] text-gray-400 font-mono">+45°</span>
              </div>
              {currentEdit.straighten !== 0 && (
                <button
                  type="button"
                  onClick={() => handleStraightenChange(0)}
                  className="text-[10px] font-bold text-[#386646] hover:underline cursor-pointer block text-right w-full"
                >
                  Reset angle
                </button>
              )}
            </div>

            {/* D. CENTER & RESET */}
            <div className="pt-3 border-t border-gray-100 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCenter}
                className="py-2 px-3 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center space-x-1.5 active:scale-95"
              >
                <Move className="w-3.5 h-3.5 text-gray-500" />
                <span>Center</span>
              </button>
              <button
                type="button"
                onClick={handleResetToOriginal}
                className="py-2 px-3 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center space-x-1.5 active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* DESKTOP ACTION FOOTER */}
          <div className="hidden lg:block p-5 border-t border-gray-200/90 bg-white shrink-0">
            <div className="flex items-center justify-end space-x-2.5">
              <button
                type="button"
                disabled={isApplying}
                onClick={handleAttemptCancel}
                className="px-4 py-2.5 rounded-xl border border-gray-200 hover:bg-gray-100 text-gray-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isApplying}
                onClick={handleApplyChanges}
                className="px-5 py-2.5 rounded-xl bg-[#CAE6D1] hover:bg-[#B5D9BF] text-[#182B1E] border border-[#9CC7A8] text-xs font-bold transition-all shadow-md flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 active:scale-95"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#182B1E]" />
                    <span>Applying...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>{isMultiple ? 'Apply Changes' : 'Apply Changes'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* MOBILE STICKY BOTTOM ACTION BAR (Always Visible & Never Cut Off!) */}
      <footer className="lg:hidden shrink-0 border-t border-gray-200/90 bg-white px-4 py-3 flex items-center justify-between gap-2.5 z-30 shadow-[0_-4px_16px_rgba(0,0,0,0.05)]">
        <button
          type="button"
          disabled={isApplying}
          onClick={handleAttemptCancel}
          className="flex-1 py-2.5 px-4 rounded-xl border border-gray-200 hover:bg-gray-100 text-gray-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={isApplying}
          onClick={handleApplyChanges}
          className="flex-[1.5] py-2.5 px-4 rounded-xl bg-[#CAE6D1] hover:bg-[#B5D9BF] text-[#182B1E] border border-[#9CC7A8] text-xs font-bold transition-all shadow-xs flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50 active:scale-95"
        >
          {isApplying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#182B1E]" />
              <span>Applying...</span>
            </>
          ) : (
            <>
              <Check className="w-4 h-4 stroke-[3]" />
              <span>Apply Changes</span>
            </>
          )}
        </button>
      </footer>

      {/* DISCARD CHANGES GUARD MODAL */}
      {showDiscardModal && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 max-w-sm w-full shadow-2xl space-y-4">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">Discard unsaved edits?</h3>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                You have active edits on your image. If you leave now, these adjustments will be discarded.
              </p>
            </div>
            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowDiscardModal(false);
                  onCancel();
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
              >
                Discard Changes
              </button>
              <button
                type="button"
                onClick={() => setShowDiscardModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#182B1E] bg-[#CAE6D1] hover:bg-[#B5D9BF] border border-[#9CC7A8] transition-colors shadow-2xs cursor-pointer"
              >
                Keep Editing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

async function renderTransformedImageBlob(
  imageUrl: string,
  state: ItemEditState,
  domImage?: HTMLImageElement | null
): Promise<Blob | null> {
  const getLoadedImage = (): Promise<HTMLImageElement | null> => {
    if (domImage && domImage.complete && domImage.naturalWidth > 0) {
      return Promise.resolve(domImage);
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = imageUrl;
    });
  };

  const img = await getLoadedImage();
  if (!img) return null;

  try {
    const nw = img.naturalWidth || 900;
    const nh = img.naturalHeight || 900;

    const cropX = Math.max(0, Math.min(nw - 10, Math.round(state.cropNorm.x * nw)));
    const cropY = Math.max(0, Math.min(nh - 10, Math.round(state.cropNorm.y * nh)));
    const cropW = Math.max(10, Math.min(nw - cropX, Math.round(state.cropNorm.width * nw)));
    const cropH = Math.max(10, Math.min(nh - cropY, Math.round(state.cropNorm.height * nh)));

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = cropW;
    cropCanvas.height = cropH;
    const cropCtx = cropCanvas.getContext('2d');
    if (!cropCtx) return null;

    cropCtx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    const totalRot = (state.rotation + state.straighten) % 360;
    const isOrthogonal = totalRot === 90 || totalRot === 270 || totalRot === -90 || totalRot === -270;

    const outCanvas = document.createElement('canvas');
    if (isOrthogonal && state.straighten === 0) {
      outCanvas.width = cropH;
      outCanvas.height = cropW;
    } else {
      outCanvas.width = cropW;
      outCanvas.height = cropH;
    }

    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return null;

    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);

    outCtx.save();
    outCtx.translate(outCanvas.width / 2, outCanvas.height / 2);

    if (totalRot !== 0) {
      outCtx.rotate((totalRot * Math.PI) / 180);
    }

    const sX = state.flipH ? -1 : 1;
    const sY = state.flipV ? -1 : 1;
    if (sX !== 1 || sY !== 1) {
      outCtx.scale(sX, sY);
    }

    outCtx.drawImage(cropCanvas, -cropW / 2, -cropH / 2);
    outCtx.restore();

    return new Promise((resolve) => {
      outCanvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.9);
    });
  } catch (err) {
    console.error('[renderTransformedImageBlob] Canvas export failed:', err);
    return null;
  }
}
