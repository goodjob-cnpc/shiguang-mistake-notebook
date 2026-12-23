import type { AccountThemeId, AuthUser, UserProfile } from '../types/schema';

export interface AccountIdentityTheme {
  id: AccountThemeId;
  label: string;
  teamTag: string;
  emblem: string;
  accentHex: string;
  accentDarkHex: string;
  /** 侧边栏名片渐变 + 描边 */
  cardGradientClass: string;
  cardBorderClass: string;
  /** 顶部身份区分横条 */
  ribbonBgClass: string;
  ribbonBorderClass: string;
  ribbonTextClass: string;
  /** 徽章与角标 */
  badgeClass: string;
  dotClass: string;
  /** 头像底座背景 */
  avatarBgClass: string;
  /** 顶部强调细线 */
  topBarClass: string;
}

export const ACCOUNT_THEME_MAP: Record<AccountThemeId, AccountIdentityTheme> = {
  ocean: {
    id: 'ocean',
    label: '冒险海蓝',
    teamTag: '海蓝队',
    emblem: '🚀',
    accentHex: '#2563EB',
    accentDarkHex: '#1D4ED8',
    cardGradientClass: 'bg-gradient-to-br from-sky-100 via-blue-50 to-white',
    cardBorderClass: 'border-blue-400 hover:border-blue-500',
    ribbonBgClass: 'bg-sky-50',
    ribbonBorderClass: 'border-blue-300',
    ribbonTextClass: 'text-blue-900',
    badgeClass: 'bg-blue-600 text-white',
    dotClass: 'bg-blue-600',
    avatarBgClass: 'bg-gradient-to-br from-sky-100 to-blue-200 border-blue-400 border-b-blue-600',
    topBarClass: 'bg-blue-600',
  },
  emerald: {
    id: 'emerald',
    label: '活力翠绿',
    teamTag: '翠绿队',
    emblem: '⚡',
    accentHex: '#059669',
    accentDarkHex: '#047857',
    cardGradientClass: 'bg-gradient-to-br from-emerald-100 via-teal-50 to-white',
    cardBorderClass: 'border-emerald-400 hover:border-emerald-500',
    ribbonBgClass: 'bg-emerald-50',
    ribbonBorderClass: 'border-emerald-300',
    ribbonTextClass: 'text-emerald-900',
    badgeClass: 'bg-emerald-600 text-white',
    dotClass: 'bg-emerald-600',
    avatarBgClass: 'bg-gradient-to-br from-emerald-100 to-teal-200 border-emerald-400 border-b-emerald-600',
    topBarClass: 'bg-emerald-600',
  },
  violet: {
    id: 'violet',
    label: '星耀星紫',
    teamTag: '星紫队',
    emblem: '🌟',
    accentHex: '#7C3AED',
    accentDarkHex: '#6D28D9',
    cardGradientClass: 'bg-gradient-to-br from-violet-100 via-fuchsia-50 to-white',
    cardBorderClass: 'border-violet-400 hover:border-violet-500',
    ribbonBgClass: 'bg-violet-50',
    ribbonBorderClass: 'border-violet-300',
    ribbonTextClass: 'text-violet-900',
    badgeClass: 'bg-violet-600 text-white',
    dotClass: 'bg-violet-600',
    avatarBgClass: 'bg-gradient-to-br from-fuchsia-100 to-violet-200 border-violet-400 border-b-violet-600',
    topBarClass: 'bg-violet-600',
  },
  amber: {
    id: 'amber',
    label: '暖阳琥珀',
    teamTag: '暖阳队',
    emblem: '☀️',
    accentHex: '#D97706',
    accentDarkHex: '#B45309',
    cardGradientClass: 'bg-gradient-to-br from-amber-100 via-orange-50 to-white',
    cardBorderClass: 'border-amber-400 hover:border-amber-500',
    ribbonBgClass: 'bg-amber-50',
    ribbonBorderClass: 'border-amber-300',
    ribbonTextClass: 'text-amber-950',
    badgeClass: 'bg-amber-600 text-white',
    dotClass: 'bg-amber-500',
    avatarBgClass: 'bg-gradient-to-br from-amber-100 to-orange-200 border-amber-400 border-b-amber-600',
    topBarClass: 'bg-amber-500',
  },
  rose: {
    id: 'rose',
    label: '元气珊瑚',
    teamTag: '珊瑚队',
    emblem: '🎯',
    accentHex: '#E11D48',
    accentDarkHex: '#BE123C',
    cardGradientClass: 'bg-gradient-to-br from-rose-100 via-pink-50 to-white',
    cardBorderClass: 'border-rose-400 hover:border-rose-500',
    ribbonBgClass: 'bg-rose-50',
    ribbonBorderClass: 'border-rose-300',
    ribbonTextClass: 'text-rose-900',
    badgeClass: 'bg-rose-600 text-white',
    dotClass: 'bg-rose-600',
    avatarBgClass: 'bg-gradient-to-br from-rose-100 to-pink-200 border-rose-400 border-b-rose-600',
    topBarClass: 'bg-rose-600',
  },
};

export const ACCOUNT_THEME_LIST: AccountIdentityTheme[] = [
  ACCOUNT_THEME_MAP.ocean,
  ACCOUNT_THEME_MAP.emerald,
  ACCOUNT_THEME_MAP.violet,
  ACCOUNT_THEME_MAP.amber,
  ACCOUNT_THEME_MAP.rose,
];

const THEME_ORDER: AccountThemeId[] = ['ocean', 'emerald', 'violet', 'amber', 'rose'];

/**
 * 为每个账号解析强区分的视觉主题（头像配色 / 主题色 / 徽章）：
 * - 显式映射 xixi(海蓝) / xiaoshuai(翠绿) / xiaomei(星紫)，确保同为六年级的希希与小帅一眼区分；
 * - 其他账号基于 username + name 确定性分配主题色，支持在个人档案中手动更换。
 */
export function resolveAccountTheme(
  authUser?: Pick<AuthUser, 'username' | 'id'> | null,
  profile?: Pick<UserProfile, 'themeId' | 'name' | 'gender'> | null,
): AccountIdentityTheme {
  if (profile?.themeId && ACCOUNT_THEME_MAP[profile.themeId]) {
    return ACCOUNT_THEME_MAP[profile.themeId];
  }

  const uname = authUser?.username?.trim().toLowerCase() ?? '';
  if (uname === 'xixi') return ACCOUNT_THEME_MAP.ocean;
  if (uname === 'xiaoshuai') return ACCOUNT_THEME_MAP.emerald;
  if (uname === 'xiaomei') return ACCOUNT_THEME_MAP.violet;

  const seed = uname || profile?.name?.trim() || authUser?.id || 'default';
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const picked = THEME_ORDER[hash % THEME_ORDER.length];
  return ACCOUNT_THEME_MAP[picked];
}
