import { useState } from 'react';
import { BookMarked, GraduationCap, Sparkles } from 'lucide-react';
import type { Subject } from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { TactileButton } from '../ui/TactileButton';
import { SprintCenterModal } from './SprintCenterModal';

export function SprintEntryCard() {
  const sprintGuides = useAppStore((s) => s.sprintGuides);
  const [modalOpen, setModalOpen] = useState(false);
  const [defaultSubject, setDefaultSubject] = useState<Subject>('语文');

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

  const openWithSubject = (subj: Subject) => {
    setDefaultSubject(subj);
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
                教材浓缩成高频考点手册（语文六大板块 / 数学高·中·低三档）+ 单薄弱点 AI 对症精讲与 3 道易错题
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
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <TactileButton
            variant="surface"
            size="sm"
            onClick={() => openWithSubject('语文')}
            className="min-h-[42px]"
          >
            <Sparkles className="w-4 h-4 text-brand-dark" />
            <span>语文考点手册</span>
          </TactileButton>
          <TactileButton
            variant="advanced"
            size="sm"
            onClick={() => openWithSubject('数学')}
            className="min-h-[42px]"
          >
            <GraduationCap className="w-4 h-4" />
            <span>打开冲刺中心</span>
          </TactileButton>
        </div>
      </section>

      <SprintCenterModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultSubject={defaultSubject}
      />
    </>
  );
}
