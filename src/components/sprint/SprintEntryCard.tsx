import { useState } from 'react';
import { BookMarked, ClipboardCheck, PenTool, Zap } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { TactileButton } from '../ui/TactileButton';
import { SprintCenterModal, type SprintModalTab } from './SprintCenterModal';

export function SprintEntryCard() {
  const sprintGuides = useAppStore((s) => s.sprintGuides);
  const [modalOpen, setModalOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<SprintModalTab>('guide');

  const totalPoints = sprintGuides.reduce((acc, g) => acc + g.items.length, 0);
  const masteredPoints = sprintGuides.reduce(
    (acc, g) => acc + g.items.filter((i) => i.mastery === 'mastered').length,
    0,
  );
  const weakPoints = sprintGuides.reduce(
    (acc, g) =>
      acc + g.items.filter((i) => i.mastery === 'weak' || i.mastery === 'fuzzy').length,
    0,
  );
  const diagnosticCount = sprintGuides.reduce(
    (acc, g) => acc + (g.diagnosticReports?.length ?? 0),
    0,
  );
  const quickSheetCount = sprintGuides.reduce(
    (acc, g) => acc + (g.quickSheets?.length ?? 0),
    0,
  );
  const dictationCount = sprintGuides.reduce(
    (acc, g) => acc + (g.dictationSheets?.length ?? 0),
    0,
  );

  const openTab = (tab: SprintModalTab) => {
    setInitialTab(tab);
    setModalOpen(true);
  };

  return (
    <>
      <section
        aria-label="期末冲刺复习中心入口"
        className="bg-gradient-to-br from-brand-light/70 via-white to-advanced-light/60 rounded-3xl p-5 sm:p-6 border-2 border-advanced/35 border-b-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-10 h-10 rounded-2xl bg-advanced text-white inline-flex items-center justify-center shrink-0">
              <BookMarked className="w-5 h-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-800 tracking-tight">
                  考前 / 阶段冲刺复习中心
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-advanced-light text-advanced-dark text-[11px] font-black border border-advanced/25">
                  新功能
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-600 mt-0.5">
                高频考点手册 + AI 精讲 + 全考点体检（红绿报告）+ 10 分钟快刷卷 + 字词/单词听写工坊（二轮巩固闭环）
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-black">
            <span className="px-2.5 py-1 rounded-xl bg-white border border-card-border text-slate-700">
              已缓存手册 {sprintGuides.length} 份
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-mastered-light text-mastered-dark">
              已牢记考点 {masteredPoints} / {totalPoints}
            </span>
            {weakPoints > 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-danger-light text-danger">
                待精讲薄弱点 {weakPoints} 个
              </span>
            )}
            {diagnosticCount > 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-advanced-light text-advanced-dark">
                已体检 {diagnosticCount} 次
              </span>
            )}
            {quickSheetCount > 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-pending-light text-pending-dark">
                快刷卷 {quickSheetCount} 张
              </span>
            )}
            {dictationCount > 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-mastered-light text-mastered-dark">
                听写卷 {dictationCount} 份
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 shrink-0">
          <TactileButton
            variant="advanced"
            size="sm"
            onClick={() => openTab('guide')}
            className="min-h-[42px]"
          >
            <BookMarked className="w-4 h-4" />
            <span>高频考点手册</span>
          </TactileButton>
          <TactileButton
            variant="surface"
            size="sm"
            onClick={() => openTab('diagnostic')}
            className="min-h-[42px]"
          >
            <ClipboardCheck className="w-4 h-4 text-brand-dark" />
            <span>全考点体检</span>
          </TactileButton>
          <TactileButton
            variant="surface"
            size="sm"
            onClick={() => openTab('quicksheet')}
            className="min-h-[42px]"
          >
            <Zap className="w-4 h-4 text-pending-dark" />
            <span>10 分钟快刷卷</span>
          </TactileButton>
          <TactileButton
            variant="surface"
            size="sm"
            onClick={() => openTab('dictation')}
            className="min-h-[42px]"
          >
            <PenTool className="w-4 h-4 text-mastered-dark" />
            <span>字词听写工坊</span>
          </TactileButton>
        </div>
      </section>

      <SprintCenterModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialTab={initialTab}
      />
    </>
  );
}
