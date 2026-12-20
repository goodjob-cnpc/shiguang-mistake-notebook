import { Menu, Camera, Pencil } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { formatGradeDisplay } from '../../types/schema';
import { AvatarBadge } from '../mascot/AvatarBadge';
import { TactileButton } from '../ui/TactileButton';

/**
 * 手机端（<768px）：头像 + 当前年级 + 快捷拍照入口
 * iPad 端（768px–1023px）：折叠侧边栏开关 + 档案快捷编辑入口
 */
export function MobileHeader() {
  const userProfile = useAppStore((s) => s.userProfile);
  const openProfileModal = useAppStore((s) => s.openProfileModal);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const pushToast = useAppStore((s) => s.pushToast);

  return (
    <header className="no-print lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b-2 border-card-border px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-2">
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

        {/* 头像点击直接编辑个人档案 */}
        <button
          type="button"
          onClick={openProfileModal}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          aria-label="编辑个人档案"
        >
          <AvatarBadge gender={userProfile.gender} size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-black text-slate-800 truncate leading-tight">
              {userProfile.nickname}
            </div>
            <div className="text-[11px] font-bold text-brand-dark truncate mt-0.5">
              {formatGradeDisplay(userProfile.currentGrade)} · {userProfile.name}
            </div>
          </div>
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* iPad 端档案编辑快捷按钮 */}
        <TactileButton
          variant="surface"
          size="md"
          onClick={openProfileModal}
          className="hidden md:inline-flex px-3"
        >
          <Pencil className="w-4 h-4 text-brand-dark" />
          <span>编辑档案</span>
        </TactileButton>

        {/* 手机端快捷拍照收集入口 */}
        <TactileButton
          variant="primary"
          size="md"
          onClick={() => {
            setActiveTab('inbox');
            pushToast('已打开多端收集箱（模块 3 将接入拍照/OCR 入库）', 'info');
          }}
          className="md:hidden px-3"
        >
          <Camera className="w-4 h-4" />
          <span className="text-xs">随手拍</span>
        </TactileButton>
      </div>
    </header>
  );
}
