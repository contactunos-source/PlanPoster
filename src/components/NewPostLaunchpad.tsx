'use client';

import React from 'react';
import { Type, Image as ImageIcon, Video as VideoIcon } from 'lucide-react';
import { PlatformLogo } from './SocialIcons';
import { SocialPlatform } from '@/types/social';

interface NewPostLaunchpadProps {
  onSelectType: (type: 'text' | 'image' | 'video') => void;
  onGoToConnections?: () => void;
  connectedCount?: number;
}

export const NewPostLaunchpad: React.FC<NewPostLaunchpadProps> = ({
  onSelectType,
}) => {
  const textPlatforms: SocialPlatform[] = ['facebook', 'linkedin', 'threads'];
  const imagePlatforms: SocialPlatform[] = ['facebook', 'instagram', 'linkedin', 'threads'];
  const videoPlatforms: SocialPlatform[] = ['facebook', 'instagram', 'linkedin', 'threads'];

  return (
    <div className="p-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">Create a New Post</h1>
        <p className="text-sm text-gray-500 mt-1">
          Select post format to open the multi-platform composer with circular channel selectors and independent platform captions.
        </p>
      </div>

      {/* 3 Main Choice Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Text Post */}
        <div
          onClick={() => onSelectType('text')}
          className="group relative flex flex-col items-center justify-center p-8 bg-white border border-gray-200 rounded-2xl hover:border-emerald-500 hover:shadow-md transition-all cursor-pointer text-center min-h-[260px]"
        >
          <div className="w-16 h-16 rounded-2xl bg-gray-50 group-hover:bg-emerald-50 flex items-center justify-center text-gray-400 group-hover:text-emerald-600 transition-colors mb-4">
            <Type className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-gray-800 group-hover:text-emerald-600 transition-colors">
            Text Post
          </h3>
          <p className="text-xs text-gray-400 mt-1 mb-6">Short updates, questions, links and thoughts</p>

          {/* Social circular logos strip */}
          <div className="flex items-center space-x-2">
            {textPlatforms.map((p) => (
              <div key={p} className="w-6 h-6 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center shadow-2xs">
                <PlatformLogo platform={p} className="w-3.5 h-3.5 text-gray-600" />
              </div>
            ))}
          </div>
        </div>

        {/* Image Post */}
        <div
          onClick={() => onSelectType('image')}
          className="group relative flex flex-col items-center justify-center p-8 bg-white border border-gray-200 rounded-2xl hover:border-emerald-500 hover:shadow-md transition-all cursor-pointer text-center min-h-[260px]"
        >
          <div className="w-16 h-16 rounded-2xl bg-gray-50 group-hover:bg-emerald-50 flex items-center justify-center text-gray-400 group-hover:text-emerald-600 transition-colors mb-4">
            <ImageIcon className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-gray-800 group-hover:text-emerald-600 transition-colors">
            Image Post
          </h3>
          <p className="text-xs text-gray-400 mt-1 mb-6">Photos, graphics, infographics and carousels</p>

          <div className="flex items-center space-x-2">
            {imagePlatforms.map((p) => (
              <div key={p} className="w-6 h-6 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center shadow-2xs">
                <PlatformLogo platform={p} className="w-3.5 h-3.5 text-gray-600" />
              </div>
            ))}
          </div>
        </div>

        {/* Video Post */}
        <div
          onClick={() => onSelectType('video')}
          className="group relative flex flex-col items-center justify-center p-8 bg-white border border-gray-200 rounded-2xl hover:border-emerald-500 hover:shadow-md transition-all cursor-pointer text-center min-h-[260px]"
        >
          <div className="w-16 h-16 rounded-2xl bg-gray-50 group-hover:bg-emerald-50 flex items-center justify-center text-gray-400 group-hover:text-emerald-600 transition-colors mb-4">
            <VideoIcon className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-gray-800 group-hover:text-emerald-600 transition-colors">
            Video Post
          </h3>
          <p className="text-xs text-gray-400 mt-1 mb-6">Reels, Shorts, and widescreen HD videos</p>

          <div className="flex items-center space-x-2">
            {videoPlatforms.map((p) => (
              <div key={p} className="w-6 h-6 rounded-full bg-gray-50 border border-gray-200 flex items-center justify-center shadow-2xs">
                <PlatformLogo platform={p} className="w-3.5 h-3.5 text-gray-600" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
