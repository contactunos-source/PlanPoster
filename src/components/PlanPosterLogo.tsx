'use client';

import React from 'react';
import Link from 'next/link';

export interface PlanPosterIconProps {
  size?: number | string;
  className?: string;
  theme?: 'light' | 'dark' | 'auto';
  variant?: 'silhouette' | 'boxed';
}

/**
 * Plan Poster Bird Icon
 * Distinctive flying bird silhouette representing swift dispatch, elevation, and multi-channel scheduling.
 */
export const PlanPosterIcon: React.FC<PlanPosterIconProps> = ({
  size = 36,
  className = '',
  theme = 'light',
  variant = 'silhouette',
}) => {
  const numericSize = typeof size === 'number' ? size : parseInt(String(size), 10) || 36;

  if (variant === 'boxed') {
    return (
      <div
        className={`rounded-xl bg-black border border-gray-800/80 flex items-center justify-center shrink-0 shadow-xs ${className}`}
        style={{ width: numericSize, height: numericSize }}
      >
        <img
          src="/images/plan-poster-bird-white.png"
          alt="Plan Poster"
          width={Math.round(numericSize * 0.78)}
          height={Math.round(numericSize * 0.78)}
          loading="eager"
          decoding="sync"
          className="w-[78%] h-[78%] object-contain select-none"
          draggable={false}
        />
      </div>
    );
  }

  if (theme === 'dark') {
    return (
      <img
        src="/images/plan-poster-bird-white.png"
        alt="Plan Poster"
        width={numericSize}
        height={numericSize}
        loading="eager"
        decoding="sync"
        draggable={false}
        style={{ width: numericSize, height: numericSize }}
        className={`object-contain select-none shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: numericSize, height: numericSize }}
    >
      <img
        src="/images/plan-poster-bird-black.png"
        alt="Plan Poster"
        width={numericSize}
        height={numericSize}
        loading="eager"
        decoding="sync"
        draggable={false}
        style={{ width: numericSize, height: numericSize }}
        className="object-contain select-none shrink-0 dark:hidden"
      />
      <img
        src="/images/plan-poster-bird-white.png"
        alt="Plan Poster"
        width={numericSize}
        height={numericSize}
        loading="eager"
        decoding="sync"
        draggable={false}
        style={{ width: numericSize, height: numericSize }}
        className="object-contain select-none shrink-0 hidden dark:block"
      />
    </span>
  );
};

export interface PlanPosterLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'full' | 'icon' | 'wordmark';
  theme?: 'dark' | 'light';
  href?: string;
  badge?: string;
  className?: string;
  iconVariant?: 'silhouette' | 'boxed';
  onClick?: (e: React.MouseEvent) => void;
}

/**
 * Plan Poster Complete Brand Logo
 * Combines the bird emblem and official wordmark: "Plan Poster"
 */
export const PlanPosterLogo: React.FC<PlanPosterLogoProps> = ({
  size = 'md',
  variant = 'full',
  theme = 'light',
  href,
  badge,
  className = '',
  iconVariant = 'silhouette',
  onClick,
}) => {
  const iconSizes = {
    sm: 30,
    md: 40,
    lg: 50,
    xl: 60,
  };

  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-xl',
    xl: 'text-2xl',
  };

  const isInteractive = Boolean(href || onClick);

  const content = (
    <div
      className={`inline-flex items-center space-x-2.5 select-none ${
        isInteractive ? 'cursor-pointer group' : ''
      } ${className}`}
    >
      {variant !== 'wordmark' && (
        <PlanPosterIcon
          size={iconSizes[size]}
          theme={theme}
          variant={iconVariant}
          className={`${isInteractive ? 'group-hover:scale-105 transition-transform' : ''}`}
        />
      )}

      {variant !== 'icon' && (
        <div className="flex items-center space-x-1.5">
          <span
            className={`font-bold tracking-tight whitespace-nowrap ${textSizes[size]} ${
              theme === 'dark' ? 'text-white' : 'text-gray-950 dark:text-white'
            } ${isInteractive ? 'group-hover:text-black dark:group-hover:text-gray-200 transition-colors' : ''}`}
          >
            Plan <span className="text-[#54A673]">Poster</span>
          </span>

          {badge && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#9CC7A8]/80 leading-none">
              {badge}
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        onClick={onClick}
        className="inline-flex items-center group cursor-pointer focus:outline-none"
        title="Plan Poster"
      >
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center group cursor-pointer text-left bg-transparent border-0 p-0 focus:outline-none"
        title="Plan Poster"
      >
        {content}
      </button>
    );
  }

  return content;
};

// Aliases for seamless backward compatibility
export const PostingTubeIcon = PlanPosterIcon;
export const PostingTubeLogo = PlanPosterLogo;

export default PlanPosterLogo;
