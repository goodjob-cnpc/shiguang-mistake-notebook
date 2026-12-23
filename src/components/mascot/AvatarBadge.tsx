import type { AccountThemeId, Gender } from '../../types/schema';
import { ACCOUNT_THEME_MAP } from '../../utils/userIdentity';
import { XiaoSiFox } from './XiaoSiFox';

interface AvatarBadgeProps {
  gender: Gender;
  themeId?: AccountThemeId;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-10 h-10 rounded-2xl', svg: 28 },
  md: { box: 'w-12 h-12 rounded-2xl', svg: 34 },
  lg: { box: 'w-16 h-16 rounded-3xl', svg: 46 },
};

/** 性别 + 账号主题色联动的卡通探险家头像（同年级同性别账号亦有清晰配色区分） */
export function AvatarBadge({
  gender,
  themeId,
  size = 'md',
  className = '',
}: AvatarBadgeProps) {
  const cfg = SIZE_MAP[size];
  const theme = themeId ? ACCOUNT_THEME_MAP[themeId] : null;
  const accent = theme?.accentHex ?? (gender === 'girl' ? '#8B5CF6' : '#3B82F6');
  const accentDark = theme?.accentDarkHex ?? (gender === 'girl' ? '#6D28D9' : '#1D4ED8');
  const pinColor = themeId === 'emerald' ? '#FACC15' : themeId === 'amber' ? '#2563EB' : '#F59E0B';

  const bgClass = theme
    ? theme.avatarBgClass
    : gender === 'girl'
      ? 'bg-gradient-to-br from-rose-100 to-purple-100 border-purple-300 border-b-advanced'
      : gender === 'secret'
        ? 'bg-gradient-to-br from-amber-100 to-orange-100 border-amber-300 border-b-pending'
        : 'bg-gradient-to-br from-sky-100 to-blue-100 border-blue-300 border-b-brand';

  return (
    <div
      className={[
        'inline-flex items-center justify-center shrink-0 border-2 border-b-4 overflow-hidden select-none',
        cfg.box,
        bgClass,
        className,
      ].join(' ')}
    >
      {gender === 'secret' ? (
        <XiaoSiFox size={cfg.svg} mood="happy" />
      ) : gender === 'girl' ? (
        <svg
          width={cfg.svg}
          height={cfg.svg}
          viewBox="0 0 64 64"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="女孩探险家头像"
        >
          {/* 双丸子头 */}
          <circle cx="15" cy="20" r="8" fill="#4B3621" />
          <circle cx="49" cy="20" r="8" fill="#4B3621" />
          {/* 发带蝴蝶结 */}
          <circle cx="21" cy="18" r="3" fill={accent} />
          <circle cx="43" cy="18" r="3" fill={accent} />
          {/* 脸蛋 */}
          <circle cx="32" cy="34" r="19" fill="#FDE4C8" stroke="#7C4D2B" strokeWidth="2" />
          {/* 刘海 */}
          <path d="M13 30 Q20 14 32 14 Q44 14 51 30 Q43 22 32 25 Q21 22 13 30 Z" fill="#4B3621" />
          {/* 眼睛 */}
          <circle cx="24.5" cy="35" r="2.6" fill="#1E293B" />
          <circle cx="39.5" cy="35" r="2.6" fill="#1E293B" />
          <circle cx="23.5" cy="34" r="0.9" fill="#FFFFFF" />
          <circle cx="38.5" cy="34" r="0.9" fill="#FFFFFF" />
          {/* 腮红 */}
          <ellipse cx="19" cy="40" rx="3.4" ry="1.9" fill="#FDA4AF" opacity="0.75" />
          <ellipse cx="45" cy="40" rx="3.4" ry="1.9" fill="#FDA4AF" opacity="0.75" />
          {/* 微笑 */}
          <path d="M27 42 Q32 47 37 42" fill="none" stroke="#9A3412" strokeWidth="2.2" strokeLinecap="round" />
          {/* 探险披风 */}
          <path d="M16 58 Q32 48 48 58" fill={accent} stroke={accentDark} strokeWidth="2" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg
          width={cfg.svg}
          height={cfg.svg}
          viewBox="0 0 64 64"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="男孩探险家头像"
        >
          {/* 探险棒球帽 */}
          <path d="M13 28 Q16 11 32 11 Q48 11 51 28 Z" fill={accent} stroke={accentDark} strokeWidth="2" />
          <path d="M11 27 Q32 23 55 28 L53 31 Q32 27 11 30 Z" fill={accentDark} />
          <circle cx="32" cy="18" r="3" fill={pinColor} />
          {/* 脸蛋 */}
          <circle cx="32" cy="36" r="18" fill="#FDE4C8" stroke="#7C4D2B" strokeWidth="2" />
          {/* 头发 */}
          <path d="M14 32 Q19 26 26 29 Q32 24 39 29 Q45 26 50 32" fill="#3F2E1E" />
          {/* 眼睛 */}
          <circle cx="25" cy="37" r="2.6" fill="#1E293B" />
          <circle cx="39" cy="37" r="2.6" fill="#1E293B" />
          <circle cx="24" cy="36" r="0.9" fill="#FFFFFF" />
          <circle cx="38" cy="36" r="0.9" fill="#FFFFFF" />
          {/* 腮红 */}
          <ellipse cx="19.5" cy="42" rx="3.2" ry="1.8" fill="#FCA5A5" opacity="0.65" />
          <ellipse cx="44.5" cy="42" rx="3.2" ry="1.8" fill="#FCA5A5" opacity="0.65" />
          {/* 微笑 */}
          <path d="M26.5 44 Q32 49 37.5 44" fill="none" stroke="#9A3412" strokeWidth="2.2" strokeLinecap="round" />
          {/* 探险领巾 */}
          <path d="M17 58 Q32 49 47 58" fill={accent} stroke={accentDark} strokeWidth="2" strokeLinejoin="round" />
          <polygon points="32,51 28,58 36,58" fill={pinColor} />
        </svg>
      )}
    </div>
  );
}
