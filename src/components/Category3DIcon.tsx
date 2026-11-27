import React from 'react';
import { CollectionCategoryKey } from '../data/perfumes';

/**
 * Frameless 3D Layered Category Icons (Icon Only — No Background Box or Frame)
 */
export const Category3DIcon: React.FC<{
  id: CollectionCategoryKey;
  sizeClass?: string;
  idPrefix?: string;
}> = ({ id, sizeClass = 'w-5 h-5', idPrefix = 'col' }) => {
  switch (id) {
    case 'daily_fresh':
      return (
        <svg
          viewBox="0 0 32 32"
          className={`${sizeClass} shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-dfDrop`} x1="15%" y1="5%" x2="85%" y2="95%">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="35%" stopColor="#38bdf8" />
              <stop offset="75%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#0369a1" />
            </linearGradient>
          </defs>
          <path
            d="M16 4.2C16 4.2 7.4 14.5 7.4 20.1C7.4 24.8 11.2 28.4 16 28.4C20.8 28.4 24.6 24.8 24.6 20.1C24.6 14.5 16 4.2 16 4.2Z"
            fill={`url(#${idPrefix}-dfDrop)`}
          />
          <path
            d="M11.8 16.8C10.9 19.0 11.6 22.0 13.7 23.6"
            stroke="#ffffff"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
            opacity="0.88"
          />
          <circle cx="13.2" cy="13.5" r="1.35" fill="#ffffff" opacity="0.92" />
        </svg>
      );

    case 'professional':
      return (
        <svg
          viewBox="0 0 32 32"
          className={`${sizeClass} shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-proCase`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E39752" />
              <stop offset="52%" stopColor="#A65822" />
              <stop offset="100%" stopColor="#5E2C0C" />
            </linearGradient>
            <linearGradient id={`${idPrefix}-proTop`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#F0AC6A" />
              <stop offset="100%" stopColor="#8A4517" />
            </linearGradient>
            <linearGradient id={`${idPrefix}-proHandle`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF4CE" />
              <stop offset="100%" stopColor="#C89B42" />
            </linearGradient>
          </defs>
          <path
            d="M12 9.5V7.6C12 6.6 12.8 5.8 13.8 5.8H18.2C19.2 5.8 20 6.6 20 7.6V9.5"
            stroke={`url(#${idPrefix}-proHandle)`}
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="4.5" y="9.5" width="23" height="16.5" rx="3.5" fill={`url(#${idPrefix}-proCase)`} />
          <path
            d="M4.5 13C4.5 11.067 6.067 9.5 8 9.5H24C25.933 9.5 27.5 11.067 27.5 13V15.6C20.2 17.5 11.8 17.5 4.5 15.6V13Z"
            fill={`url(#${idPrefix}-proTop)`}
            opacity="0.96"
          />
          <rect x="14" y="14" width="4" height="4.2" rx="1" fill="#3B1A06" />
          <rect x="14.8" y="14.8" width="2.4" height="2.6" rx="0.5" fill="#FFE6A3" />
        </svg>
      );

    case 'attraction':
      return (
        <svg
          viewBox="0 0 32 32"
          className={`${sizeClass} shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-attHeart`} x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#fda4af" />
              <stop offset="45%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#9f1239" />
            </linearGradient>
          </defs>
          <path
            d="M15.2 25.6C14.8 25.6 14.4 25.45 14.05 25.2C8.7 21.4 4.8 17.2 4.8 12.6C4.8 9.2 7.4 6.6 10.6 6.6C12.6 6.6 14.3 7.6 15.2 9.1C16.1 7.6 17.8 6.6 19.8 6.6C23.0 6.6 25.6 9.2 25.6 12.6C25.6 17.2 21.7 21.4 16.35 25.2C16.0 25.45 15.6 25.6 15.2 25.6Z"
            fill={`url(#${idPrefix}-attHeart)`}
          />
          <path
            d="M8.3 11.6C8.3 10.1 9.5 9.0 10.9 9.0"
            stroke="#ffffff"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
            opacity="0.85"
          />
          <path
            d="M25 4.8L25.8 7.3L28.3 8.1L25.8 8.9L25 11.4L24.2 8.9L21.7 8.1L24.2 7.3L25 4.8Z"
            fill="#F3E6C8"
          />
        </svg>
      );

    case 'luxury':
      return (
        <svg
          viewBox="0 0 32 32"
          className={`${sizeClass} shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-luxCrown`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF8E7" />
              <stop offset="45%" stopColor="#DFB76C" />
              <stop offset="100%" stopColor="#9A742F" />
            </linearGradient>
          </defs>
          <path
            d="M5 21.5L3.2 10.2L10.3 14.8L16 7L21.7 14.8L28.8 10.2L27 21.5H5Z"
            fill={`url(#${idPrefix}-luxCrown)`}
          />
          <rect x="5" y="22.8" width="22" height="3.1" rx="1.3" fill={`url(#${idPrefix}-luxCrown)`} />
          <circle cx="16" cy="6" r="1.7" fill="#FFFBEB" />
          <circle cx="3.5" cy="9.2" r="1.4" fill="#F3E6C8" />
          <circle cx="28.5" cy="9.2" r="1.4" fill="#F3E6C8" />
          <polygon points="16,14 18.1,17 16,20 13.9,17" fill="#FFFBEB" />
        </svg>
      );

    case 'viral_hits':
      return (
        <svg
          viewBox="0 0 32 32"
          className={`${sizeClass} shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-vfOuter`} x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#DC2626" />
            </linearGradient>
            <linearGradient id={`${idPrefix}-vfInner`} x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#FDE047" />
            </linearGradient>
          </defs>
          <path
            d="M17 3.8C17.6 8.3 14.3 11.1 14.3 11.1C14.3 11.1 20 9.6 22.3 14.2C24.3 18.2 22.4 23.6 18.3 25.9C14.2 28.1 8.6 26.1 7.3 21.1C6.3 17.0 8.9 12.9 11.4 11.1C11.0 13.2 12.1 14.6 12.1 14.6C11.5 10.0 14.0 6.0 17 3.8Z"
            fill={`url(#${idPrefix}-vfOuter)`}
          />
          <path
            d="M16 14.2C17.9 16.1 18.8 19.0 17.5 21.7C16.4 24.0 13.5 24.6 11.9 22.5C10.6 20.8 11.5 18.1 13.5 16.8C13.5 18.0 14.3 18.8 14.3 18.8C14.1 16.9 14.8 15.4 16 14.2Z"
            fill={`url(#${idPrefix}-vfInner)`}
          />
        </svg>
      );

    case 'new_trending':
      return (
        <svg
          viewBox="0 0 32 32"
          className={`${sizeClass} shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-ntBolt`} x1="15%" y1="0%" x2="85%" y2="100%">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="38%" stopColor="#60a5fa" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
          </defs>
          <path
            d="M18.6 3.8L7.2 17.8H14.8L12.6 28.2L24.8 13.8H17.2L18.6 3.8Z"
            fill={`url(#${idPrefix}-ntBolt)`}
            stroke="#bae6fd"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <path
            d="M17.2 6.2L10.4 16.0H15.4"
            stroke="#ffffff"
            strokeWidth="1.4"
            strokeLinecap="round"
            fill="none"
            opacity="0.72"
          />
        </svg>
      );
  }
};
