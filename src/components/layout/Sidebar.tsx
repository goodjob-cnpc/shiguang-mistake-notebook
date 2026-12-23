import {
  Map,
  Target,
  Inbox,
  Sparkles,
  Printer,
  Star,
  Pencil,
  School,
  LogOut,
  KeyRound,
  Cloud,
  Loader2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { formatGradeDisplay, type NavTab } from '../../types/schema';
import { resolveAccountTheme } from '../../utils/userIdentity';
import { getDueMistakes } from '../../services/reviewQueue';
import { XiaoSiFox } from '../mascot/XiaoSiFox';
import { AvatarBadge } from '../mascot/AvatarBadge';

export interface NavItemConfig {
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  badgeType?: 'mistakes' | 'inbox' | 'quiz' | 'print';
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'growth', label: '成长里程', shortLabel: '成长', icon: Map },
  { id: 'mistakes', label: '错题与诊断', shortLabel: '错题', icon: Target, badgeType: 'mistakes' },
  { id: 'inbox', label: '多端收集箱', shortLabel: '收集', icon: Inbox, badgeType: 'inbox' },
  { id: 'quiz', label: 'AI 闯关出题', shortLabel: '闯关', icon: Sparkles, badgeType: 'quiz' },
  { id: 'print', label: '智能组卷与打印', shortLabel: '打印', icon: Printer, badgeType: 'print' },
];

export function Sidebar() {
  const userProfile = useAppStore((s) => s.userProfile);
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const openProfileModal = useAppStore((s) => s.openProfileModal);
  const authUser = useAppStore((s) => s.authUser);
  const cloudSyncStatus = useAppStore((s) => s.cloudSyncStatus);
  const openSecurityModal = useAppStore((s) => s.openSecurityModal);
  const logoutAccount = useAppStore((s) => s.logoutAccount);
  const isMobileDrawerOpen = useAppStore((s) => s.isMobileDrawerOpen);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const mistakes = useAppStore((s) => s.mistakes);
  const inboxItems = useAppStore((s) => s.inboxItems);

  const pendingMistakeCount = mistakes.filter((m) => m.status === 'pending').length;
  const dueTodayCount = getDueMistakes(mistakes).length;
  const accountTheme = resolveAccountTheme(authUser, userProfile);
  const syncBadge =
    cloudSyncStatus === 'syncing'
      ? { label: '同步中...', cls: 'bg-brand-light text-brand-dark' }
      : cloudSyncStatus === 'error'
        ? { label: '待重试', cls: 'bg-pending-light text-pending-dark' }
        : { label: '云端已同步', cls: 'bg-mastered-light text-mastered-dark' };

  const renderBadge = (type?: NavItemConfig['badgeType']) => {
    if (type === 'mistakes') {
      return (
        <span className="px-2 py-0.5 rounded-xl bg-danger-light text-danger text-[11px] font-black">
          {pendingMistakeCount}
        </span>
      );
    }
    if (type === 'inbox') {
      return (
        <span className="px-2 py-0.5 rounded-xl bg-pending-light text-pending-dark text-[11px] font-black">
          {inboxItems.length}
        </span>
      );
    }
    if (type === 'quiz') {
      return (
        <span className="px-2 py-0.5 rounded-xl bg-advanced-light text-advanced-dark text-[10px] font-black">
          AI
        </span>
      );
    }
    if (type === 'print') {
      return (
        <span className="px-2 py-0.5 rounded-xl bg-brand-light text-brand-dark text-[10px] font-black">
          A4
        </span>
      );
    }
    return null;
  };

  return (
    <>
      {/* iPad 端抽屉遮罩 */}
      {isMobileDrawerOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={[
          'no-print fixed lg:sticky top-0 left-0 z-50 lg:z-20 h-screen w-[240px] shrink-0',
          'bg-white border-r-2 border-card-border flex flex-col justify-between overflow-y-auto',
          'transition-transform duration-200 ease-out',
          isMobileDrawerOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        ].join(' ')}
      >
        <div className="p-4">
          {/* 品牌 Logo */}
          <div className="flex items-center justify-between mb-4 px-0.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-pending-light border-2 border-pending border-b-4 flex items-center justify-center shrink-0">
                <XiaoSiFox size={30} mood="happy" />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-black text-slate-800 leading-none tracking-tight">
                  拾光冒险本
                </div>
                <div className="text-[11px] font-bold text-slate-400 mt-1">
                  全学段成长错题本
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="收起菜单"
              className="lg:hidden w-9 h-9 rounded-xl bg-unverified-light text-slate-500 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 探险家个人名片（强视觉主题区分，防止同年级账号录错人） */}
          <button
            type="button"
            onClick={() => {
              setMobileDrawerOpen(false);
              openProfileModal();
            }}
            title="点击名片可修改个人档案与账号主题色"
            className={[
              'w-full text-left p-3.5 rounded-3xl border-2 border-b-4 mb-4 transition cursor-pointer group shadow-xs',
              accountTheme.cardGradientClass,
              accountTheme.cardBorderClass,
            ].join(' ')}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span
                className={[
                  'text-[10px] font-black px-2 py-0.5 rounded-lg inline-flex items-center gap-1',
                  accountTheme.badgeClass,
                ].join(' ')}
              >
                <span>{accountTheme.emblem}</span>
                <span>{accountTheme.teamTag}</span>
              </span>
              <Pencil className="w-3.5 h-3.5 text-slate-400 opacity-60 group-hover:opacity-100 transition-opacity" />
            </div>

            <div className="flex items-center gap-2.5">
              <AvatarBadge
                gender={userProfile.gender}
                themeId={accountTheme.id}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <div className="text-lg font-black text-slate-900 truncate leading-tight tracking-tight">
                  {userProfile.name}
                </div>
                <div className="text-[11px] font-extrabold text-slate-600 truncate mt-0.5">
                  {formatGradeDisplay(userProfile.currentGrade)} · @{authUser?.username ?? 'guest'}
                </div>
                <div className="text-[10px] font-bold text-slate-500 truncate">
                  {userProfile.nickname}
                </div>
              </div>
            </div>

            <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-slate-500 truncate">
              <School className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span className="truncate">{userProfile.school}</span>
            </div>

            {dueTodayCount > 0 && (
              <div className="mt-2 px-2.5 py-1 rounded-xl bg-danger-light/90 border border-danger/25 text-[11px] font-black text-danger flex items-center justify-between">
                <span>⏰ 今日到期复习</span>
                <span>{dueTodayCount} 题</span>
              </div>
            )}

            {userProfile.advancedTopics.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {userProfile.advancedTopics.slice(0, 3).map((topic) => (
                  <span
                    key={topic}
                    className="px-1.5 py-0.5 rounded-lg bg-advanced-light text-advanced-dark text-[10px] font-black"
                  >
                    🚀 {topic}
                  </span>
                ))}
                {userProfile.advancedTopics.length > 3 && (
                  <span className="px-1.5 py-0.5 rounded-lg bg-advanced-light text-advanced-dark text-[10px] font-black">
                    +{userProfile.advancedTopics.length - 3}
                  </span>
                )}
              </div>
            )}

            <div className="mt-2.5 flex items-center justify-between rounded-xl bg-white/90 border border-card-border px-2.5 py-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-900">
                <Star className="w-3.5 h-3.5 fill-pending text-pending-dark" />
                智慧星
              </span>
              <span className="text-xs font-black text-pending-dark">
                {userProfile.stars}
              </span>
            </div>
          </button>

          {/* 主导航 */}
          <nav className="space-y-1.5" aria-label="主导航">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={[
                    'w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-2xl border-2 text-sm font-extrabold transition cursor-pointer',
                    'active:translate-y-[1px]',
                    active
                      ? 'bg-brand-light border-brand border-b-4 text-brand-dark'
                      : 'bg-white border-transparent text-slate-600 hover:bg-canvas hover:border-card-border',
                  ].join(' ')}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {renderBadge(item.badgeType)}
                </button>
              );
            })}
          </nav>
        </div>

        {/* 底部账号云同步卡片 + 学习宣言气泡 */}
        <div className="p-3 space-y-2.5">
          <div className="w-full p-2.5 rounded-2xl bg-canvas border-2 border-card-border space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-slate-700 truncate">
                {cloudSyncStatus === 'syncing' ? (
                  <Loader2 className="w-3.5 h-3.5 text-brand animate-spin shrink-0" />
                ) : (
                  <Cloud className="w-3.5 h-3.5 text-mastered shrink-0" />
                )}
                <span className="truncate">@{authUser?.username ?? 'guest'}</span>
              </span>
              <span
                className={[
                  'text-[10px] font-black px-2 py-0.5 rounded-lg shrink-0',
                  syncBadge.cls,
                ].join(' ')}
              >
                {syncBadge.label}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={openSecurityModal}
                className="min-h-[34px] px-2 rounded-xl bg-white border border-card-border hover:border-brand/50 hover:text-brand-dark text-[11px] font-extrabold text-slate-600 inline-flex items-center justify-center gap-1 transition cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                改密安全
              </button>
              <button
                type="button"
                onClick={() => logoutAccount()}
                className="min-h-[34px] px-2 rounded-xl bg-white border border-card-border hover:border-danger/40 hover:text-danger text-[11px] font-extrabold text-slate-600 inline-flex items-center justify-center gap-1 transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                切换退出
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-3xl bg-brand-light/70 border-2 border-brand/20">
            <div className="flex items-center gap-2 mb-1">
              <XiaoSiFox size={22} mood="happy" />
              <span className="text-xs font-black text-brand-dark">小思狐鼓励站</span>
            </div>
            <p className="text-[11px] font-semibold text-slate-600 leading-relaxed">
              {userProfile.motto}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
