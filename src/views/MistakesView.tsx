import { useMemo, useState } from 'react';
import { Printer, ArrowLeft, RotateCcw, Tag, CheckSquare, Square, CalendarClock } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import {
  ALL_GRADES,
  type ErrorDimension,
  type Grade,
  type Mistake,
  type Subject,
} from '../types/schema';
import {
  getDueMistakes,
  getReviewQueueStats,
  isMistakeCleared,
  isMistakeDueToday,
} from '../services/reviewQueue';
import { XiaoSiFox } from '../components/mascot/XiaoSiFox';
import { TactileButton } from '../components/ui/TactileButton';
import { ErrorDimensionBoard } from '../components/mistakes/ErrorDimensionBoard';
import { MistakeFilterBar } from '../components/mistakes/MistakeFilterBar';
import { MistakeCard } from '../components/mistakes/MistakeCard';
import { OriginalImageModal } from '../components/mistakes/OriginalImageModal';

const BATCH_SUBJECTS: Subject[] = [
  '数学',
  '语文',
  '英语',
  '英语 KET/PET',
  '物理',
  '化学',
  '科学',
];
const BATCH_DIMENSIONS: ErrorDimension[] = ['审题', '方法', '习惯', '心理'];

function matchesSubjectFilter(raw: string, filter: string): boolean {
  if (filter === '全部') return true;
  if (filter === '英语') {
    return raw === '英语' || raw === '英语 KET/PET';
  }
  return raw === filter;
}

export function MistakesView() {
  const mistakes = useAppStore((s) => s.mistakes);
  const userProfile = useAppStore((s) => s.userProfile);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const filters = useAppStore((s) => s.mistakeFilters);
  const setMistakeFilter = useAppStore((s) => s.setMistakeFilter);
  const resetMistakeFilters = useAppStore((s) => s.resetMistakeFilters);
  const batchUpdateMistakeTags = useAppStore((s) => s.batchUpdateMistakeTags);
  const launchReviewPaperFromDue = useAppStore((s) => s.launchReviewPaperFromDue);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const selectedPrintMistakeIds = useAppStore((s) => s.selectedPrintMistakeIds);

  const [previewMistake, setPreviewMistake] = useState<Mistake | null>(null);
  const [batchPanelOpen, setBatchPanelOpen] = useState(false);
  const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);
  const [batchGrade, setBatchGrade] = useState<Grade>(userProfile.currentGrade);
  const [batchSubject, setBatchSubject] = useState<Subject>('数学');
  const [batchDimension, setBatchDimension] = useState<ErrorDimension>('审题');
  const [batchTag, setBatchTag] = useState('');

  const queueStats = getReviewQueueStats(mistakes);
  const dueMistakes = getDueMistakes(mistakes);
  const needsTaggingMistakes = mistakes.filter((m) => Boolean(m.needsTagging));
  const pendingCount = queueStats.activeQueueCount;

  const openBatchTagPanel = () => {
    setBatchSelectedIds(needsTaggingMistakes.map((m) => m.id));
    setBatchGrade(userProfile.currentGrade);
    setBatchPanelOpen(true);
    setMistakeFilter({ status: 'needs_tagging' });
  };

  const toggleBatchItem = (id: string) => {
    setBatchSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleApplyBatchTagging = () => {
    if (batchSelectedIds.length === 0) return;
    batchUpdateMistakeTags(batchSelectedIds, {
      grade: batchGrade,
      subject: batchSubject,
      errorDimension: batchDimension,
      errorTag: batchTag.trim() || '已补标巩固',
    });
    setBatchSelectedIds([]);
    setBatchTag('');
    setBatchPanelOpen(false);
  };

  const filteredMistakes = useMemo(() => {
    const kw = filters.keyword.trim().toLowerCase();
    return mistakes.filter((m) => {
      if (filters.grade !== '全部' && m.grade !== filters.grade) return false;
      if (!matchesSubjectFilter(m.subject, filters.subject)) return false;
      if (filters.dimension !== '全部' && m.errorDimension !== filters.dimension) {
        return false;
      }
      if (filters.status === 'due_today' && !isMistakeDueToday(m)) return false;
      if (filters.status === 'pending' && isMistakeCleared(m)) return false;
      if (filters.status === 'mastered' && !isMistakeCleared(m)) return false;
      if (filters.status === 'needs_tagging' && !m.needsTagging) return false;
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
            共收录 {mistakes.length} 题 · 今日到期 {queueStats.dueTodayCount} 题 · 待复习 {pendingCount} 题 · 已核销（Cleared）{queueStats.clearedCount} 题
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {dueMistakes.length > 0 && (
            <TactileButton
              variant="warning"
              onClick={() => launchReviewPaperFromDue(dueMistakes.map((m) => m.id), false)}
              className="flex-1 sm:flex-none"
            >
              <CalendarClock className="w-4 h-4" />
              <span>今日复习卷（{dueMistakes.length}）</span>
            </TactileButton>
          )}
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

      {/* 待补标条目提醒与批量处理入口 */}
      {needsTaggingMistakes.length > 0 && (
        <section
          aria-label="待补标批量处理入口"
          className="bg-amber-50 rounded-3xl p-4 sm:p-5 border-2 border-amber-300 border-b-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-amber-200/80 text-amber-950 flex items-center justify-center shrink-0">
                <Tag className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-black text-amber-950">
                  有 {needsTaggingMistakes.length} 条先归档的「待补标」错题
                </div>
                <p className="text-xs font-semibold text-amber-900/80 mt-0.5">
                  AI 识别存在不确定项时已先安全入库不卡队列，可在下方一键批量补齐年级、学科与错因标签。
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <TactileButton
                variant="warning"
                size="sm"
                onClick={() =>
                  batchPanelOpen ? setBatchPanelOpen(false) : openBatchTagPanel()
                }
              >
                <Tag className="w-3.5 h-3.5" />
                <span>{batchPanelOpen ? '收起批量补标' : '打开批量补标'}</span>
              </TactileButton>
            </div>
          </div>

          {batchPanelOpen && (
            <div className="rounded-2xl bg-white border-2 border-amber-200 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-slate-600">
                <span>已勾选 {batchSelectedIds.length} / {needsTaggingMistakes.length} 条待补标错题</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBatchSelectedIds(needsTaggingMistakes.map((m) => m.id))}
                    className="text-brand-dark hover:underline cursor-pointer"
                  >
                    全选待补标
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setBatchSelectedIds([])}
                    className="text-slate-400 hover:text-danger cursor-pointer"
                  >
                    清空
                  </button>
                </div>
              </div>

              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {needsTaggingMistakes.map((m) => {
                  const checked = batchSelectedIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleBatchItem(m.id)}
                      className={[
                        'w-full text-left px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition',
                        checked
                          ? 'bg-amber-50 border-amber-400 text-amber-950'
                          : 'bg-canvas border-card-border text-slate-600',
                      ].join(' ')}
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-amber-700 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-300 shrink-0" />
                      )}
                      <span className="truncate flex-1">{m.questionText}</span>
                      <span className="text-[10px] font-black text-amber-800 shrink-0">
                        {m.subject}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <select
                  value={batchGrade}
                  onChange={(e) => setBatchGrade(e.target.value as Grade)}
                  aria-label="批量补标年级"
                  className="min-h-[40px] rounded-xl border-2 border-card-border bg-canvas px-2.5 text-xs font-bold text-slate-800"
                >
                  {ALL_GRADES.map((g) => (
                    <option key={g.grade} value={g.grade}>
                      {g.label}
                    </option>
                  ))}
                </select>
                <select
                  value={batchSubject}
                  onChange={(e) => setBatchSubject(e.target.value as Subject)}
                  aria-label="批量补标学科"
                  className="min-h-[40px] rounded-xl border-2 border-card-border bg-canvas px-2.5 text-xs font-bold text-slate-800"
                >
                  {BATCH_SUBJECTS.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
                <select
                  value={batchDimension}
                  onChange={(e) => setBatchDimension(e.target.value as ErrorDimension)}
                  aria-label="批量补标错因维度"
                  className="min-h-[40px] rounded-xl border-2 border-card-border bg-canvas px-2.5 text-xs font-bold text-slate-800"
                >
                  {BATCH_DIMENSIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}类
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={batchTag}
                  onChange={(e) => setBatchTag(e.target.value)}
                  placeholder="统一错因标签（可选）"
                  className="min-h-[40px] rounded-xl border-2 border-card-border bg-canvas px-2.5 text-xs font-bold text-slate-800"
                />
              </div>

              <div className="flex justify-end">
                <TactileButton
                  variant="success"
                  size="sm"
                  disabled={batchSelectedIds.length === 0}
                  onClick={handleApplyBatchTagging}
                >
                  批量应用并完成补标（{batchSelectedIds.length} 题）
                </TactileButton>
              </div>
            </div>
          )}
        </section>
      )}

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
