import type { ReactNode } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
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
  const autoSyncStage = useAppStore((s) => s.autoSyncStage);
  const autoSyncMessage = useAppStore((s) => s.autoSyncMessage);

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-slate-800 print:block print:bg-white print:min-h-0">
      <ToastContainer />
      <ProfileModal />
      <AccountSecurityModal />

      <div className="flex-1 flex min-w-0 print:block">
        <Sidebar />

        <div className="flex-1 flex flex-col min-w-0 print:block">
          <MobileHeader />
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 md:pb-10 print:block print:max-w-none print:p-0 print:m-0">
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
