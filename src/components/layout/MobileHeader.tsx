import { Menu, Camera, KeyRound, LogOut } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { formatGradeDisplay } from '../../types/schema';
import { resolveAccountTheme } from '../../utils/userIdentity';
import { AvatarBadge } from '../mascot/AvatarBadge';
import { TactileButton } from '../ui/TactileButton';

/**
 * 手机端（<768px）：强视觉区分头像 + 姓名大字 + 当前年级 + 快捷速传入口
 * iPad 端（768px–1023px）：折叠侧边栏开关 + 主题化头像名片 + 速传收集入口
 */
export function MobileHeader() {
  const authUser = useAppStore((s) => s.authUser);
  const userProfile = useAppStore((s) => s.userProfile);
  const openProfileModal = useAppStore((s) => s.openProfileModal);
  const openSecurityModal = useAppStore((s) => s.openSecurityModal);
  const logoutAccount = useAppStore((s) => s.logoutAccount);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const accountTheme = resolveAccountTheme(authUser, userProfile);

  return (
    <header className="no-print lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b-2 border-card-border">
      <div className={`h-1.5 w-full ${accountTheme.topBarClass}`} />
      <div className="px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* iPad 端折叠侧边栏按钮 */}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="打开导航菜单"
            className="hidden md:inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-canvas border-2 border-card-border text-slate-700 cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* 强区分名片态（大字姓名 + 主题头像，降低同年级录错人概率） */}
          <button
            type="button"
            onClick={openProfileModal}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            title="点击头像可修改个人档案与主题色"
            aria-label="查看或修改个人档案"
          >
            <AvatarBadge
              gender={userProfile.gender}
              themeId={accountTheme.id}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-black text-slate-900 truncate leading-tight">
                  {userProfile.name}
                </span>
                <span
                  className={[
                    'px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0',
                    accountTheme.badgeClass,
                  ].join(' ')}
                >
                  {accountTheme.emblem} {accountTheme.teamTag}
                </span>
              </div>
              <div className="text-[11px] font-bold text-slate-500 truncate mt-0.5">
                {formatGradeDisplay(userProfile.currentGrade)} · @{authUser?.username ?? 'guest'}
              </div>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <TactileButton
            variant="primary"
            size="md"
            onClick={() => setActiveTab('inbox')}
            className="px-3.5"
          >
            <Camera className="w-4 h-4" />
            <span className="text-xs sm:text-sm">速传收集</span>
          </TactileButton>
          <button
            type="button"
            onClick={openSecurityModal}
            title="账号安全与数据备份"
            aria-label="账号安全与数据备份"
            className="w-10 h-10 rounded-2xl bg-canvas border-2 border-card-border text-slate-500 hover:text-brand-dark hover:border-brand/40 inline-flex items-center justify-center cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => logoutAccount()}
            title="切换账号"
            aria-label="切换账号或退出登录"
            className="w-10 h-10 rounded-2xl bg-canvas border-2 border-card-border text-slate-500 hover:text-danger hover:border-danger/40 inline-flex items-center justify-center cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
