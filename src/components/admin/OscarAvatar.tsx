import React from 'react';
import { cn } from '../../lib/utils';

export type OscarState = 'idle' | 'listening' | 'thinking' | 'responding';

interface OscarAvatarProps {
  state?: OscarState;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<OscarAvatarProps['size']>, string> = {
  xs: 'w-7 h-7',
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-20 h-20',
  xl: 'w-28 h-28',
};

const STATE_ACCENT: Record<OscarState, { primary: string; secondary: string; glow: string }> = {
  idle: { primary: '#3B82F6', secondary: '#60A5FA', glow: 'rgba(59, 130, 246, 0.28)' },
  listening: { primary: '#10B981', secondary: '#34D399', glow: 'rgba(16, 185, 129, 0.36)' },
  thinking: { primary: '#8B5CF6', secondary: '#A78BFA', glow: 'rgba(139, 92, 246, 0.38)' },
  responding: { primary: '#2563EB', secondary: '#38BDF8', glow: 'rgba(56, 189, 248, 0.42)' },
};

export function OscarAvatar({ state = 'idle', size = 'md', className }: OscarAvatarProps) {
  const accent = STATE_ACCENT[state];
  const uid = React.useId().replace(/:/g, '');

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center shrink-0 select-none',
        SIZE_MAP[size],
        state === 'idle' && 'oscar-float',
        className,
      )}
      aria-label={`OSCAR status: ${state}`}
    >
      {/* Subtle outer status halo */}
      <div
        className={cn(
          'absolute inset-0 rounded-full transition-colors duration-300',
          (state === 'listening' || state === 'thinking' || state === 'responding') && 'oscar-ring',
        )}
        style={{
          background: `radial-gradient(circle, ${accent.glow} 0%, transparent 72%)`,
        }}
      />

      <svg
        viewBox="0 0 96 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative w-full h-full drop-shadow-[0_6px_16px_rgba(11,15,25,0.22)]"
      >
        <defs>
          <linearGradient id={`chassis-${uid}`} x1="16" y1="12" x2="80" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="48%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
          <linearGradient id={`visor-${uid}`} x1="20" y1="30" x2="76" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F172A" />
            <stop offset="50%" stopColor="#0B1120" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
          <linearGradient id={`rim-${uid}`} x1="18" y1="22" x2="78" y2="74" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#334155" stopOpacity="0.4" />
          </linearGradient>
        </defs>

        {/* Subtle acoustic side rings */}
        <rect x="7" y="40" width="7" height="18" rx="3.5" fill="#475569" />
        <rect x="82" y="40" width="7" height="18" rx="3.5" fill="#475569" />
        <rect x="9" y="44" width="2.5" height="10" rx="1.25" fill={accent.primary} opacity="0.85" />
        <rect x="84.5" y="44" width="2.5" height="10" rx="1.25" fill={accent.primary} opacity="0.85" />

        {/* Minimalist dorsal sensor crest */}
        <path d="M44 19L48 11L52 19" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="48" cy="10" r="3" fill={accent.primary} />

        {/* Outer sculpted titanium chassis */}
        <rect
          x="14"
          y="20"
          width="68"
          height="58"
          rx="22"
          fill={`url(#chassis-${uid})`}
          stroke={`url(#rim-${uid})`}
          strokeWidth="1.5"
        />

        {/* Lower subtle bevel collar */}
        <rect x="31" y="74" width="34" height="5" rx="2.5" fill="#475569" opacity="0.5" />

        {/* Recessed sapphire optical visor */}
        <rect
          x="21"
          y="30"
          width="54"
          height="32"
          rx="13"
          fill={`url(#visor-${uid})`}
          stroke={accent.primary}
          strokeOpacity="0.45"
          strokeWidth="1.25"
        />

        {/* Subtle specular visor reflection */}
        <path
          d="M28 34.5C36 32.5 58 32.5 68 34.5"
          stroke="#FFFFFF"
          strokeOpacity="0.18"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Eyes / State-driven optical telemetry */}
        {state === 'thinking' ? (
          <g>
            <circle cx="37" cy="46" r="3.5" fill={accent.secondary} className="oscar-ring" />
            <circle cx="48" cy="46" r="3.5" fill={accent.primary} className="oscar-ring" style={{ animationDelay: '0.2s' }} />
            <circle cx="59" cy="46" r="3.5" fill={accent.secondary} className="oscar-ring" style={{ animationDelay: '0.4s' }} />
          </g>
        ) : state === 'responding' ? (
          <g>
            {/* Eyes steady + crisp voice equalizer bars */}
            <rect x="31" y="40" width="9" height="4" rx="2" fill={accent.secondary} />
            <rect x="56" y="40" width="9" height="4" rx="2" fill={accent.secondary} />
            <rect x="38" y="48" width="3.5" height="9" rx="1.75" fill={accent.primary} className="oscar-bar-1" />
            <rect x="44" y="46" width="3.5" height="11" rx="1.75" fill={accent.secondary} className="oscar-bar-2" />
            <rect x="50" y="48" width="3.5" height="9" rx="1.75" fill={accent.primary} className="oscar-bar-3" />
            <rect x="56" y="50" width="3" height="7" rx="1.5" fill={accent.secondary} className="oscar-bar-1" />
          </g>
        ) : state === 'listening' ? (
          <g>
            <ellipse cx="36" cy="45" rx="5.5" ry="6" fill={accent.secondary} />
            <ellipse cx="60" cy="45" rx="5.5" ry="6" fill={accent.secondary} />
            <circle cx="36" cy="45" r="2.2" fill="#ECFDF5" />
            <circle cx="60" cy="45" r="2.2" fill="#ECFDF5" />
            <rect x="41" y="54" width="14" height="2" rx="1" fill={accent.primary} className="oscar-ring" />
          </g>
        ) : (
          <g className="oscar-blink" style={{ transformOrigin: '48px 46px' }}>
            <rect x="30" y="42" width="12" height="7" rx="3.5" fill={accent.primary} />
            <rect x="54" y="42" width="12" height="7" rx="3.5" fill={accent.primary} />
            <circle cx="34" cy="44.2" r="1.4" fill="#E0F2FE" />
            <circle cx="58" cy="44.2" r="1.4" fill="#E0F2FE" />
          </g>
        )}

        {/* Micro status bar along chin */}
        <rect x="41" y="67" width="14" height="2" rx="1" fill={accent.primary} opacity="0.7" />
      </svg>
    </div>
  );
}
