'use client';

import React, { useSyncExternalStore } from 'react';
import { Type, Image as ImageIcon, Video as VideoIcon, Lightbulb } from 'lucide-react';
import { PlatformLogo } from './SocialIcons';
import { SocialPlatform } from '@/types/social';
import { getActiveTheme, setAppTheme, THEME_EVENT_NAME, ThemeMode } from '@/lib/theme';

interface NewPostLaunchpadProps {
  onSelectType: (type: 'text' | 'image' | 'video') => void;
  onGoToConnections?: () => void;
  connectedCount?: number;
}

const subscribeTheme = (onStoreChange: () => void) => {
  window.addEventListener(THEME_EVENT_NAME, onStoreChange);
  return () => window.removeEventListener(THEME_EVENT_NAME, onStoreChange);
};

export const NewPostLaunchpad: React.FC<NewPostLaunchpadProps> = ({
  onSelectType,
}) => {
  const theme = useSyncExternalStore<ThemeMode>(
    subscribeTheme,
    getActiveTheme,
    () => 'light'
  );

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setAppTheme(next);
  };

  const textPlatforms: SocialPlatform[] = ['facebook', 'linkedin', 'threads'];
  const imagePlatforms: SocialPlatform[] = ['facebook', 'instagram', 'linkedin', 'threads'];
  const videoPlatforms: SocialPlatform[] = ['facebook', 'instagram', 'linkedin', 'threads'];

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {/* Header with Single Dashboard Theme Bulb Toggle */}
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">Create a New Post</h1>
          <p className="text-sm text-gray-500 mt-1">
            Select post format to open the multi-platform composer with circular channel selectors and independent platform captions.
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleTheme}
          data-keep-dark="true"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className={`w-9 h-9 rounded-full flex items-center justify-center border transition-all duration-200 cursor-pointer shrink-0 select-none ${
            theme === 'dark'
              ? 'bg-[#03045E] border-[#0077B6] text-[#CAF0F8] hover:bg-[#0077B6] shadow-[0_0_18px_rgba(0,180,216,0.35)]'
              : 'bg-[#CAF0F8]/70 border-[#90E0EF] text-[#03045E] hover:bg-[#90E0EF]/70 shadow-2xs'
          }`}
        >
          <Lightbulb
            className={`w-4 h-4 transition-transform duration-200 ${
              theme === 'dark' ? 'fill-[#00B4D8] text-[#CAF0F8] scale-105' : 'text-[#03045E]'
            }`}
          />
        </button>
      </div>

      {/* 3 Main Choice Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Text Post */}
        <div
          onClick={() => onSelectType('text')}
          className="group relative flex flex-col items-center justify-center p-8 bg-white border border-gray-200 rounded-2xl hover:border-[#0077B6] dark:hover:border-[#00B4D8] hover:shadow-md transition-all cursor-pointer text-center min-h-[260px]"
        >
          <div className="w-16 h-16 rounded-2xl bg-[#CAF0F8]/65 group-hover:bg-[#03045E] dark:bg-[#03045E]/60 dark:group-hover:bg-[#00B4D8] flex items-center justify-center text-[#03045E] dark:text-[#90E0EF] group-hover:text-white dark:group-hover:text-[#03045E] transition-colors mb-4">
            <Type className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-gray-900 group-hover:text-[#03045E] dark:group-hover:text-[#CAF0F8] transition-colors">
            Text Post
          </h3>
          <p className="text-xs text-gray-500 mt-1 mb-6">Short updates, questions, links and thoughts</p>

          {/* Social circular logos strip */}
          <div className="flex items-center space-x-2">
            {textPlatforms.map((p) => (
              <div key={p} className="w-6 h-6 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center shadow-2xs">
                <PlatformLogo platform={p} className="w-3.5 h-3.5 text-gray-700" />
              </div>
            ))}
          </div>
        </div>

        {/* Image Post */}
        <div
          onClick={() => onSelectType('image')}
          className="group relative flex flex-col items-center justify-center p-8 bg-white border border-gray-200 rounded-2xl hover:border-[#0077B6] dark:hover:border-[#00B4D8] hover:shadow-md transition-all cursor-pointer text-center min-h-[260px]"
        >
          <div className="w-16 h-16 rounded-2xl bg-[#CAF0F8]/65 group-hover:bg-[#03045E] dark:bg-[#03045E]/60 dark:group-hover:bg-[#00B4D8] flex items-center justify-center text-[#03045E] dark:text-[#90E0EF] group-hover:text-white dark:group-hover:text-[#03045E] transition-colors mb-4">
            <ImageIcon className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-gray-900 group-hover:text-[#03045E] dark:group-hover:text-[#CAF0F8] transition-colors">
            Image Post
          </h3>
          <p className="text-xs text-gray-500 mt-1 mb-6">Photos, graphics, infographics and carousels</p>

          <div className="flex items-center space-x-2">
            {imagePlatforms.map((p) => (
              <div key={p} className="w-6 h-6 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center shadow-2xs">
                <PlatformLogo platform={p} className="w-3.5 h-3.5 text-gray-700" />
              </div>
            ))}
          </div>
        </div>

        {/* Video Post */}
        <div
          onClick={() => onSelectType('video')}
          className="group relative flex flex-col items-center justify-center p-8 bg-white border border-gray-200 rounded-2xl hover:border-[#0077B6] dark:hover:border-[#00B4D8] hover:shadow-md transition-all cursor-pointer text-center min-h-[260px]"
        >
          <div className="w-16 h-16 rounded-2xl bg-[#CAF0F8]/65 group-hover:bg-[#03045E] dark:bg-[#03045E]/60 dark:group-hover:bg-[#00B4D8] flex items-center justify-center text-[#03045E] dark:text-[#90E0EF] group-hover:text-white dark:group-hover:text-[#03045E] transition-colors mb-4">
            <VideoIcon className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-gray-900 group-hover:text-[#03045E] dark:group-hover:text-[#CAF0F8] transition-colors">
            Video Post
          </h3>
          <p className="text-xs text-gray-500 mt-1 mb-6">Reels, Shorts, and widescreen HD videos</p>

          <div className="flex items-center space-x-2">
            {videoPlatforms.map((p) => (
              <div key={p} className="w-6 h-6 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center shadow-2xs">
                <PlatformLogo platform={p} className="w-3.5 h-3.5 text-gray-700" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
