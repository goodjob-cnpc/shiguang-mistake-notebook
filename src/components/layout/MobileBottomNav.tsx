import { useAppStore } from '../../store/useAppStore';
import { NAV_ITEMS } from './Sidebar';

/** 手机端（<768px）底部固定 5 Tab 导航栏 */
export function MobileBottomNav() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const mistakes = useAppStore((s) => s.mistakes);
  const inboxItems = useAppStore((s) => s.inboxItems);

  const pendingMistakeCount = mistakes.filter((m) => m.status === 'pending').length;

  return (
    <nav
      aria-label="移动端底部导航"
      className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t-2 border-card-border px-1.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-5 gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const badgeCount =
            item.badgeType === 'mistakes'
              ? pendingMistakeCount
              : item.badgeType === 'inbox'
                ? inboxItems.length
                : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={[
                'relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition cursor-pointer',
                active
                  ? 'bg-brand-light text-brand-dark font-black'
                  : 'text-slate-500 font-bold hover:bg-canvas',
              ].join(' ')}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {badgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-danger text-white text-[9px] font-black inline-flex items-center justify-center">
                    {badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
