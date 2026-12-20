import { useMemo, useState } from 'react';
import { Printer, ArrowLeft, RotateCcw } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { Mistake } from '../types/schema';
import { XiaoSiFox } from '../components/mascot/XiaoSiFox';
import { TactileButton } from '../components/ui/TactileButton';
import { ErrorDimensionBoard } from '../components/mistakes/ErrorDimensionBoard';
import { MistakeFilterBar } from '../components/mistakes/MistakeFilterBar';
import { MistakeCard } from '../components/mistakes/MistakeCard';
import { OriginalImageModal } from '../components/mistakes/OriginalImageModal';

function matchesSubjectFilter(raw: string, filter: string): boolean {
  if (filter === '全部') return true;
  if (filter === '英语') {
    return raw === '英语' || raw === '英语 KET/PET';
  }
  return raw === filter;
}

export function MistakesView() {
  const mistakes = useAppStore((s) => s.mistakes);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const filters = useAppStore((s) => s.mistakeFilters);
  const resetMistakeFilters = useAppStore((s) => s.resetMistakeFilters);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const selectedPrintMistakeIds = useAppStore((s) => s.selectedPrintMistakeIds);

  const [previewMistake, setPreviewMistake] = useState<Mistake | null>(null);

  const pendingCount = mistakes.filter((m) => m.status === 'pending').length;

  const filteredMistakes = useMemo(() => {
    const kw = filters.keyword.trim().toLowerCase();
    return mistakes.filter((m) => {
      if (filters.grade !== '全部' && m.grade !== filters.grade) return false;
      if (!matchesSubjectFilter(m.subject, filters.subject)) return false;
      if (filters.dimension !== '全部' && m.errorDimension !== filters.dimension) {
        return false;
      }
      if (filters.status !== '全部' && m.status !== filters.status) return false;
      if (
        filters.knowledgeNodeId !== null &&
        m.knowledgeNodeId !== filters.knowledgeNodeId
      ) {
        return false;
      }
      if (kw) {
        const linkedNodeName = m.knowledgeNodeId
          ? (knowledgeNodes.find((n) => n.id === m.knowledgeNodeId)?.name ?? '')
          : '';
        const haystack = [
          m.questionText,
          m.errorTag,
          m.errorDimension,
          m.mnemonic,
          m.subject,
          m.grade,
          linkedNodeName,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }, [mistakes, filters, knowledgeNodes]);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* 顶部标题栏 */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-slate-800 tracking-tight">
            错题与四维深度诊断
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
            当前共收录 {mistakes.length} 题（待攻克 {pendingCount} 题），核销后实时同步知识地图与智慧星积分
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <TactileButton
            variant="surface"
            onClick={() => setActiveTab('growth')}
            className="flex-1 sm:flex-none"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>成长里程</span>
          </TactileButton>
          <TactileButton
            variant="primary"
            onClick={() => setActiveTab('print')}
            className="flex-1 sm:flex-none"
          >
            <Printer className="w-4 h-4" />
            <span>去组卷打印（{selectedPrintMistakeIds.length}）</span>
          </TactileButton>
        </div>
      </section>

      {/* 四维错因透视看板 */}
      <ErrorDimensionBoard />

      {/* 组合筛选器 */}
      <MistakeFilterBar
        filteredCount={filteredMistakes.length}
        totalCount={mistakes.length}
      />

      {/* 错题列表 */}
      {filteredMistakes.length > 0 ? (
        <section className="space-y-4" aria-label="错题详情卡片列表">
          {filteredMistakes.map((mistake) => (
            <MistakeCard
              key={mistake.id}
              mistake={mistake}
              onPreviewOriginal={setPreviewMistake}
            />
          ))}
        </section>
      ) : mistakes.length === 0 ? (
        <section className="bg-white rounded-3xl p-10 border-2 border-card-border border-b-4 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-mastered-light border-2 border-mastered/30">
            <XiaoSiFox size={44} mood="happy" />
          </div>
          <h2 className="text-base sm:text-lg font-black text-slate-800">
            错题库干干净净，还没有错题
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-slate-500">
            平时通过手机速传或飞书机器人丢入图片/PDF/语音，或先去「AI 闯关出题」做一次摸底吧！
          </p>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
            <TactileButton variant="primary" onClick={() => setActiveTab('inbox')}>
              前往多端收集箱
            </TactileButton>
            <TactileButton variant="advanced" onClick={() => setActiveTab('quiz')}>
              去 AI 闯关摸底
            </TactileButton>
          </div>
        </section>
      ) : (
        <section className="bg-white rounded-3xl p-10 border-2 border-card-border border-b-4 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-pending-light border-2 border-pending/40">
            <XiaoSiFox size={44} mood="thinking" />
          </div>
          <h2 className="text-base sm:text-lg font-black text-slate-800">
            当前筛选条件下没有找到错题
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-slate-500">
            可以尝试放宽年级、学科或关键词条件，再继续消灭错题吧！
          </p>
          <div className="pt-1">
            <TactileButton variant="primary" onClick={resetMistakeFilters}>
              <RotateCcw className="w-4 h-4" />
              重置全部筛选条件
            </TactileButton>
          </div>
        </section>
      )}

      {/* 原卷大图弹窗 */}
      <OriginalImageModal
        mistake={previewMistake}
        onClose={() => setPreviewMistake(null)}
      />
    </div>
  );
}
