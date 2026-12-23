import type { ReactNode } from 'react';
import { Loader2, LogOut, Sparkles } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { formatGradeDisplay } from '../../types/schema';
import { resolveAccountTheme } from '../../utils/userIdentity';
import { Sidebar } from './Sidebar';
import { MobileHeader } from './MobileHeader';
import { MobileBottomNav } from './MobileBottomNav';
import { ProfileModal } from '../profile/ProfileModal';
import { AccountSecurityModal } from '../auth/AccountSecurityModal';
import { ToastContainer } from '../ui/ToastContainer';

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const authUser = useAppStore((s) => s.authUser);
  const userProfile = useAppStore((s) => s.userProfile);
  const logoutAccount = useAppStore((s) => s.logoutAccount);
  const autoSyncStage = useAppStore((s) => s.autoSyncStage);
  const autoSyncMessage = useAppStore((s) => s.autoSyncMessage);

  const accountTheme = resolveAccountTheme(authUser, userProfile);

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-slate-800 print:block print:bg-white print:min-h-0">
      <ToastContainer />
      <ProfileModal />
      <AccountSecurityModal />

      <div className="flex-1 flex min-w-0 print:block">
        <Sidebar />

        <div className="flex-1 flex flex-col min-w-0 print:block">
          <MobileHeader />
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-24 md:pb-10 print:block print:max-w-none print:p-0 print:m-0">
            {/* 顶部当前学生强视觉识别条（防同年级账号录错人） */}
            <div
              aria-label="当前登录学生身份提示条"
              className={[
                'no-print mb-4 rounded-2xl border-2 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs',
                accountTheme.ribbonBgClass,
                accountTheme.ribbonBorderClass,
                accountTheme.ribbonTextClass,
              ].join(' ')}
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${accountTheme.dotClass}`} />
                <span className="text-xs font-bold opacity-80">当前学生</span>
                <span className="text-base sm:text-lg font-black tracking-tight">
                  {userProfile.name}
                </span>
                <span
                  className={[
                    'px-2 py-0.5 rounded-lg text-[11px] font-black',
                    accountTheme.badgeClass,
                  ].join(' ')}
                >
                  {accountTheme.emblem} {accountTheme.teamTag}
                </span>
                <span className="text-xs font-extrabold opacity-80">
                  {formatGradeDisplay(userProfile.currentGrade)} · @{authUser?.username ?? 'guest'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => logoutAccount()}
                className="text-xs font-black px-2.5 py-1 rounded-xl bg-white/90 border border-current/20 hover:bg-white inline-flex items-center gap-1 cursor-pointer transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                切换账号
              </button>
            </div>

            {autoSyncStage !== 'idle' && (
              <div className="mb-4 rounded-2xl border-2 border-brand/30 bg-brand-light px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-extrabold text-brand-dark shadow-xs print:hidden">
                {autoSyncStage === 'organizing' ? (
                  <Sparkles className="w-4 h-4 shrink-0 animate-pulse" />
                ) : (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                )}
                <span className="truncate">
                  {autoSyncMessage || '正在自动同步与整理...'}
                </span>
              </div>
            )}
            {children}
          </main>
        </div>
      </div>

      <MobileBottomNav />
    </div>
  );
}
