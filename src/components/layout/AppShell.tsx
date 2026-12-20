import type { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { MobileHeader } from './MobileHeader';
import { MobileBottomNav } from './MobileBottomNav';
import { ProfileModal } from '../profile/ProfileModal';
import { AISettingsModal } from '../settings/AISettingsModal';
import { ToastContainer } from '../ui/ToastContainer';

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-canvas text-slate-800 print:block print:bg-white print:min-h-0">
      <ToastContainer />
      <ProfileModal />
      <AISettingsModal />

      <div className="flex-1 flex min-w-0 print:block">
        <Sidebar />

        <div className="flex-1 flex flex-col min-w-0 print:block">
          <MobileHeader />
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 md:pb-10 print:block print:max-w-none print:p-0 print:m-0">
            {children}
          </main>
        </div>
      </div>

      <MobileBottomNav />
    </div>
  );
}
