import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  HelpCircle,
  History,
  Loader2,
  PlusCircle,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  AIEngineUsed,
  SprintDiagnosticLight,
  SprintDiagnosticQuestion,
  SprintDiagnosticReport,
  SprintGuide,
} from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { callGeminiJsonText } from '../../services/aiEngine';
import {
  MAX_DIAGNOSTIC_TOPICS_PER_RUN,
  convertDiagnosticQuestionToMistake,
  evaluateSprintDiagnostic,
  generateSprintDiagnosticQuestions,
  isSprintAnswerCorrect,
} from '../../services/sprintEngine';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';

interface SprintDiagnosticPanelProps {
  guide: SprintGuide;
  onOpenDeepDive: (itemId: string) => void;
}

type DiagnosticStage = 'select' | 'answering' | 'report';

const LIGHT_META: Record<
  SprintDiagnosticLight,
  { emoji: string; label: string; badgeClass: string; rowClass: string; order: number }
> = {
  red: {
    emoji: '🔴',
    label: '红灯重点攻克',
    badgeClass: 'bg-danger-light text-danger border-danger/35',
    rowClass: 'border-danger/35 bg-rose-50/45',
    order: 0,
  },
  yellow: {
    emoji: '🟡',
    label: '黄灯巩固',
    badgeClass: 'bg-pending-light text-pending-dark border-pending/40',
    rowClass: 'border-pending/35 bg-amber-50/35',
    order: 1,
  },
  green: {
    emoji: '🟢',
    label: '绿灯过关',
    badgeClass: 'bg-mastered-light text-mastered-dark border-mastered/35',
    rowClass: 'border-mastered/30 bg-emerald-50/35',
    order: 2,
  },
};

export function SprintDiagnosticPanel({
  guide,
  onOpenDeepDive,
}: SprintDiagnosticPanelProps) {
  const aiConfig = useAppStore((s) => s.aiConfig);
  const saveSprintDiagnosticReport = useAppStore((s) => s.saveSprintDiagnosticReport);
  const addMistakeFromSprintPractice = useAppStore((s) => s.addMistakeFromSprintPractice);
  const addMistakesBatchFromSprint = useAppStore((s) => s.addMistakesBatchFromSprint);
  const pushToast = useAppStore((s) => s.pushToast);

  const [stage, setStage] = useState<DiagnosticStage>('select');
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>(() =>
    guide.items
      .filter((i) => i.frequency === 'high')
      .slice(0, Math.min(3, MAX_DIAGNOSTIC_TOPICS_PER_RUN))
      .map((i) => i.id),
  );
  const [generating, setGenerating] = useState(false);

  const [activeQuestions, setActiveQuestions] = useState<SprintDiagnosticQuestion[]>([]);
  const [activeEngine, setActiveEngine] = useState<AIEngineUsed>('local');
  const [activeFallbackReason, setActiveFallbackReason] = useState<string | undefined>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [uncertainIds, setUncertainIds] = useState<string[]>([]);

  const [activeReport, setActiveReport] = useState<SprintDiagnosticReport | null>(null);
  const [addedQuestionIds, setAddedQuestionIds] = useState<Record<string, boolean>>({});

  const reports = guide.diagnosticReports ?? [];
  const itemById = new Map(guide.items.map((i) => [i.id, i]));

  const toggleTopic = (id: string) => {
    setSelectedTopicIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_DIAGNOSTIC_TOPICS_PER_RUN) {
        pushToast(`单次体检最多选择 ${MAX_DIAGNOSTIC_TOPICS_PER_RUN} 个考点（共 ${MAX_DIAGNOSTIC_TOPICS_PER_RUN * 3} 题）`, 'info');
        return prev;
      }
      return [...prev, id];
    });
  };

  const quickSelectHigh = () => {
    const ids = guide.items
      .filter((i) => i.frequency === 'high')
      .slice(0, MAX_DIAGNOSTIC_TOPICS_PER_RUN)
      .map((i) => i.id);
    setSelectedTopicIds(ids.length > 0 ? ids : guide.items.slice(0, 3).map((i) => i.id));
  };

  const quickSelectWeakOrUnreviewed = () => {
    const ids = guide.items
      .filter((i) => i.mastery === 'weak' || i.mastery === 'fuzzy' || i.mastery === 'unreviewed')
      .slice(0, MAX_DIAGNOSTIC_TOPICS_PER_RUN)
      .map((i) => i.id);
    setSelectedTopicIds(ids);
  };

  const handleStart = async () => {
    const pickedItems = guide.items.filter((i) => selectedTopicIds.includes(i.id));
    if (pickedItems.length === 0) {
      pushToast('请至少选择 1 个考点再开始体检', 'warning');
      return;
    }
    setGenerating(true);
    try {
      const result = await generateSprintDiagnosticQuestions(
        pickedItems,
        guide,
        aiConfig,
        callGeminiJsonText,
      );
      setActiveQuestions(result.questions);
      setActiveEngine(result.engineUsed);
      setActiveFallbackReason(result.fallbackReason);
      setAnswers({});
      setUncertainIds([]);
      setAddedQuestionIds({});
      setStage('answering');
      pushToast(
        result.engineUsed === 'gemini'
          ? `已生成 ${pickedItems.length} 个考点 · 共 ${result.questions.length} 道体检题`
          : 'AI 暂不可用，已切换离线体检题组',
        result.engineUsed === 'gemini' ? 'success' : 'info',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '生成体检题失败', 'danger');
    } finally {
      setGenerating(false);
    }
  };

  const toggleUncertain = (qId: string) => {
    setUncertainIds((prev) =>
      prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId],
    );
  };

  const handleSubmit = () => {
    const report = evaluateSprintDiagnostic({
      guideId: guide.id,
      items: guide.items,
      questions: activeQuestions,
      answers,
      uncertainIds,
      engineUsed: activeEngine,
      fallbackReason: activeFallbackReason,
    });
    saveSprintDiagnosticReport(guide.id, report);
    setActiveReport(report);
    setAddedQuestionIds({});
    setStage('report');
    pushToast('体检报告已生成，已自动同步考点掌握态与课标知识地图（+15 智慧星）', 'success');
  };

  const handleAddSingleToMistake = (q: SprintDiagnosticQuestion, report: SprintDiagnosticReport) => {
    const picked = report.answers[q.id] ?? '';
    const isCorrect = isSprintAnswerCorrect(q, picked);
    const isUncertain = report.uncertainIds.includes(q.id);
    const linkedNodeId = itemById.get(q.topicId)?.linkedNodeId ?? null;
    const mistake = convertDiagnosticQuestionToMistake(
      q,
      guide,
      picked ? `体检作答：${picked}` : '未作答',
      isCorrect && isUncertain,
      linkedNodeId,
    );
    addMistakeFromSprintPractice(mistake);
    setAddedQuestionIds((prev) => ({ ...prev, [q.id]: true }));
  };

  const handleBatchAddAll = (report: SprintDiagnosticReport) => {
    const uncertainSet = new Set(report.uncertainIds);
    const candidates = report.questions.filter((q) => {
      const picked = report.answers[q.id] ?? '';
      return !isSprintAnswerCorrect(q, picked) || uncertainSet.has(q.id);
    });
    if (candidates.length === 0) {
      pushToast('全部题目均已稳稳答对，无需加入错题本！', 'success');
      return;
    }
    const mistakes = candidates.map((q) => {
      const picked = report.answers[q.id] ?? '';
      const isCorrect = isSprintAnswerCorrect(q, picked);
      const linkedNodeId = itemById.get(q.topicId)?.linkedNodeId ?? null;
      return convertDiagnosticQuestionToMistake(
        q,
        guide,
        picked ? `体检作答：${picked}` : '未作答',
        isCorrect && uncertainSet.has(q.id),
        linkedNodeId,
      );
    });
    addMistakesBatchFromSprint(mistakes);
    const mark: Record<string, boolean> = {};
    for (const q of candidates) mark[q.id] = true;
    setAddedQuestionIds((prev) => ({ ...prev, ...mark }));
  };

  const answeredCount = activeQuestions.filter((q) => (answers[q.id] ?? '').trim().length > 0).length;

  // Stage A: 选题
  if (stage === 'select') {
    return (
      <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-4">
        <div className="rounded-2xl bg-brand-light/45 border border-brand/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm sm:text-base font-black text-slate-800 flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 text-brand-dark" />
              全考点体检（每考点 3 题：概念辨析 / 典型应用 / 易错陷阱）
            </h3>
            <p className="text-xs font-semibold text-slate-600">
              单次最多勾 {MAX_DIAGNOSTIC_TOPICS_PER_RUN} 个考点。交卷后自动生成红/黄/绿灯体检报告，并同步更新课标知识地图；红灯考点一键直达 AI 对症精讲。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={quickSelectHigh}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-card-border text-[11px] font-black text-danger hover:border-danger/40 cursor-pointer"
            >
              选高频考点
            </button>
            <button
              type="button"
              onClick={quickSelectWeakOrUnreviewed}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-card-border text-[11px] font-black text-pending-dark hover:border-pending/50 cursor-pointer"
            >
              选薄弱/未体检
            </button>
            <button
              type="button"
              onClick={() => setSelectedTopicIds([])}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-card-border text-[11px] font-black text-slate-500 hover:border-slate-400 cursor-pointer"
            >
              清空
            </button>
          </div>
        </div>

        {/* 考点多选网格 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {guide.items.map((item) => {
            const checked = selectedTopicIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleTopic(item.id)}
                className={[
                  'text-left rounded-2xl border-2 p-3.5 transition cursor-pointer flex items-start gap-2.5',
                  checked
                    ? 'bg-brand-light/65 border-brand shadow-xs'
                    : 'bg-white border-card-border hover:border-brand/40',
                ].join(' ')}
              >
                <span
                  className={[
                    'mt-0.5 w-5 h-5 rounded-md border-2 shrink-0 flex items-center justify-center text-[11px] font-black',
                    checked
                      ? 'bg-brand border-brand-dark text-white'
                      : 'bg-white border-slate-300 text-transparent',
                  ].join(' ')}
                >
                  ✓
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black">
                    <span
                      className={
                        item.frequency === 'high'
                          ? 'px-1.5 py-0.5 rounded bg-danger-light text-danger'
                          : item.frequency === 'medium'
                            ? 'px-1.5 py-0.5 rounded bg-pending-light text-pending-dark'
                            : 'px-1.5 py-0.5 rounded bg-slate-100 text-slate-600'
                      }
                    >
                      {item.frequency === 'high' ? '高频' : item.frequency === 'medium' ? '中频' : '低频'}
                    </span>
                    <span className="text-slate-500">{item.section}</span>
                    {item.mastery === 'mastered' && (
                      <span className="text-mastered-dark">· 已牢记</span>
                    )}
                    {item.mastery === 'weak' && (
                      <span className="text-danger">· 需攻克</span>
                    )}
                    {item.mastery === 'fuzzy' && (
                      <span className="text-pending-dark">· 巩固中</span>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm font-black text-slate-800 leading-snug">
                    <MathText text={item.title} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* 开始按钮 */}
        <div className="rounded-2xl bg-canvas border border-card-border px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-black text-slate-700">
            已选 <span className="text-brand-dark">{selectedTopicIds.length}</span> 个考点 · 共{' '}
            <span className="text-brand-dark">{selectedTopicIds.length * 3}</span> 道体检题
          </div>
          <TactileButton
            variant="primary"
            disabled={generating || selectedTopicIds.length === 0}
            onClick={() => void handleStart()}
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{generating ? '正在命制体检题…' : '开始全考点体检'}</span>
          </TactileButton>
        </div>

        {/* 历史体检记录 */}
        {reports.length > 0 && (
          <div className="space-y-2 pt-2">
            <h4 className="text-xs font-black text-slate-600 inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              历史体检报告（共 {reports.length} 次）
            </h4>
            <div className="space-y-2">
              {reports.map((rep) => (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => {
                    setActiveReport(rep);
                    setAddedQuestionIds({});
                    setStage('report');
                  }}
                  className="w-full text-left rounded-2xl border border-card-border bg-white hover:border-brand/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-black text-slate-800">{rep.summary}</div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      {rep.createdAt} · {rep.engineUsed === 'gemini' ? 'Gemini 命制' : '离线题组'}
                    </div>
                  </div>
                  <span className="text-[11px] font-black text-brand-dark shrink-0">查看报告 →</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Stage B: 答题
  if (stage === 'answering') {
    const progressPct =
      activeQuestions.length > 0 ? Math.round((answeredCount / activeQuestions.length) * 100) : 0;

    return (
      <div>
        <div className="sticky top-[62px] lg:top-0 z-20 bg-white border-b-2 border-card-border shadow-xs px-4 sm:px-6 py-3 rounded-t-3xl">
          <div className="max-w-5xl mx-auto space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-black text-slate-800">
                正在进行全考点体检：已作答 {answeredCount} / {activeQuestions.length} 题
                {uncertainIds.length > 0 && (
                  <span className="ml-2 text-pending-dark">· 标记拿不准 {uncertainIds.length} 题</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setStage('select')}
                className="text-xs font-black text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                返回重新选题
              </button>
            </div>
            <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-brand rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-4">
        {activeFallbackReason && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-[11px] font-semibold text-amber-900">
            降级提示：{activeFallbackReason}
          </div>
        )}

        <div className="space-y-3">
          {activeQuestions.map((q, idx) => {
            const picked = answers[q.id] ?? '';
            const isUncertain = uncertainIds.includes(q.id);
            return (
              <div
                key={q.id}
                className="rounded-2xl border-2 border-card-border bg-white p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black">
                    <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-white">
                      第 {idx + 1} 题
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-advanced-light text-advanced-dark">
                      {q.tier}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-canvas border border-card-border text-slate-600">
                      {q.topicTitle}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleUncertain(q.id)}
                    className={[
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border cursor-pointer transition',
                      isUncertain
                        ? 'bg-pending-light text-pending-dark border-pending'
                        : 'bg-white text-slate-500 border-card-border hover:border-pending/60',
                    ].join(' ')}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    {isUncertain ? '已标：靠猜/拿不准' : '🤔 靠猜 / 拿不准（算待巩固）'}
                  </button>
                </div>

                <div className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                  <MathText text={q.question} />
                </div>

                {q.options && q.options.length > 0 ? (
                  <div className="space-y-1.5">
                    {q.options.map((opt) => {
                      const letter = opt.trim().slice(0, 1).toUpperCase();
                      const active = picked === letter;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: letter }))}
                          className={[
                            'w-full text-left px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer',
                            active
                              ? 'bg-brand-light border-brand text-brand-dark'
                              : 'bg-canvas border-card-border text-slate-700 hover:border-brand/40',
                          ].join(' ')}
                        >
                          <MathText text={opt} />
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={picked}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="输入你的答案"
                    className="w-full min-h-[38px] rounded-xl border border-card-border px-3 text-xs font-bold"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <TactileButton variant="surface" size="sm" onClick={() => setStage('select')}>
            取消
          </TactileButton>
          <TactileButton variant="primary" onClick={handleSubmit}>
            <ClipboardCheck className="w-4 h-4" />
            <span>交卷生成红绿体检报告</span>
          </TactileButton>
        </div>
        </div>
      </div>
    );
  }

  // Stage C: 红绿体检报告
  if (!activeReport) return null;

  const uncertainSet = new Set(activeReport.uncertainIds);
  const sortedResults = [...activeReport.topicResults].sort(
    (a, b) => LIGHT_META[a.light].order - LIGHT_META[b.light].order,
  );
  const pendingMistakeCount = activeReport.questions.filter((q) => {
    const picked = activeReport.answers[q.id] ?? '';
    return !isSprintAnswerCorrect(q, picked) || uncertainSet.has(q.id);
  }).length;

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-4">
      {/* 报告总览 */}
      <div className="rounded-2xl bg-gradient-to-br from-brand-light/70 via-white to-mastered-light/60 border-2 border-brand/25 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-mastered-light text-mastered-dark border border-mastered/30 text-[11px] font-black">
            <CheckCircle2 className="w-3.5 h-3.5" />
            已自动同步课标知识地图
          </span>
          <button
            type="button"
            onClick={() => setStage('select')}
            className="inline-flex items-center gap-1 text-xs font-black text-brand-dark hover:underline cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            再做一次体检
          </button>
        </div>

        <p className="text-sm font-black text-slate-800 leading-relaxed">{activeReport.summary}</p>

        <div className="flex flex-wrap items-center gap-2">
          {pendingMistakeCount > 0 && (
            <TactileButton
              variant="warning"
              size="sm"
              onClick={() => handleBatchAddAll(activeReport)}
            >
              <PlusCircle className="w-4 h-4" />
              <span>一键收入全部错题 / 拿不准题（{pendingMistakeCount} 题）</span>
            </TactileButton>
          )}
        </div>
      </div>

      {/* 各考点红黄绿灯列表 */}
      <div className="space-y-2">
        <h4 className="text-xs font-black text-slate-700">各考点诊断结果（红灯优先攻克）</h4>
        <div className="space-y-2">
          {sortedResults.map((tr) => {
            const meta = LIGHT_META[tr.light];
            const existsInGuide = itemById.has(tr.topicId);
            return (
              <div
                key={tr.topicId}
                className={`rounded-2xl border-2 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${meta.rowClass}`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                    <span className={`px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                      {meta.emoji} {meta.label}
                    </span>
                    <span className="text-slate-500">{tr.section}</span>
                    <span className="text-slate-700">
                      答对 {tr.correctCount}/{tr.totalCount}
                      {tr.uncertainCount > 0 ? `（含拿不准 ${tr.uncertainCount} 题）` : ''}
                    </span>
                  </div>
                  <div className="text-sm font-black text-slate-800">
                    <MathText text={tr.topicTitle} />
                  </div>
                </div>
                {existsInGuide && (
                  <TactileButton
                    variant={tr.light === 'red' ? 'danger' : 'advanced'}
                    size="sm"
                    onClick={() => onOpenDeepDive(tr.topicId)}
                    className="shrink-0"
                  >
                    <GraduationCap className="w-4 h-4" />
                    <span>AI 对症精讲</span>
                  </TactileButton>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 逐题核查明细 */}
      <div className="space-y-2.5 pt-1">
        <h4 className="text-xs font-black text-slate-700">
          逐题解析与错题回流（答错或猜对/拿不准均可加入错题本）
        </h4>
        {activeReport.questions.map((q, idx) => {
          const picked = activeReport.answers[q.id] ?? '';
          const correct = isSprintAnswerCorrect(q, picked);
          const isUncertain = uncertainSet.has(q.id);
          const added = Boolean(addedQuestionIds[q.id]);

          return (
            <div
              key={q.id}
              className="rounded-2xl border border-card-border bg-white p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black">
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-white">第 {idx + 1} 题</span>
                  <span className="px-2 py-0.5 rounded bg-canvas border border-card-border text-slate-600">
                    {q.topicTitle} · {q.tier}
                  </span>
                  <span
                    className={[
                      'inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full',
                      correct && !isUncertain
                        ? 'bg-mastered-light text-mastered-dark'
                        : correct && isUncertain
                          ? 'bg-pending-light text-pending-dark'
                          : 'bg-danger-light text-danger',
                    ].join(' ')}
                  >
                    {correct && !isUncertain ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : correct && isUncertain ? (
                      <AlertTriangle className="w-3 h-3" />
                    ) : (
                      <XCircle className="w-3 h-3" />
                    )}
                    {correct && !isUncertain
                      ? '答对'
                      : correct && isUncertain
                        ? '猜对/拿不准'
                        : `答错（选 ${picked || '未答'} / 正解 ${q.answer}）`}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={added}
                  onClick={() => handleAddSingleToMistake(q, activeReport)}
                  className={[
                    'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border cursor-pointer transition',
                    added
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-default'
                      : 'bg-pending-light text-pending-dark border-pending/40 hover:brightness-95',
                  ].join(' ')}
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  {added
                    ? '已加入错题本'
                    : correct
                      ? '拿不准 → 加入错题本'
                      : '加入错题本'}
                </button>
              </div>

              <div className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                <MathText text={q.question} />
              </div>

              <div className="rounded-xl bg-mastered-light/60 border border-mastered/25 p-3 text-xs font-semibold text-emerald-950 space-y-1">
                <div>
                  <span className="font-black text-mastered-dark">正确答案：{q.answer} ｜ 解析：</span>
                  <MathText text={q.analysis} />
                </div>
                {q.pitfallTip && (
                  <div className="text-[11px] font-bold text-rose-800">
                    专治易错点：{q.pitfallTip}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
