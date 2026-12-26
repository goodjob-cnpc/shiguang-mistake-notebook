import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  Loader2,
  Maximize2,
  Minimize2,
  PlusCircle,
  RefreshCw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  SprintGuide,
  SprintKnowledgeItem,
  SprintPracticeQuestion,
} from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { callGeminiJsonText } from '../../services/aiEngine';
import {
  convertSprintPracticeToMistake,
  generateTopicDeepDive,
  isSprintAnswerCorrect,
} from '../../services/sprintEngine';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';

interface TopicDeepDiveDrawerProps {
  guide: SprintGuide;
  item: SprintKnowledgeItem;
  onClose: () => void;
}

export function TopicDeepDiveDrawer({ guide, item, onClose }: TopicDeepDiveDrawerProps) {
  const aiConfig = useAppStore((s) => s.aiConfig);
  const saveSprintTopicDeepDive = useAppStore((s) => s.saveSprintTopicDeepDive);
  const addMistakeFromSprintPractice = useAppStore((s) => s.addMistakeFromSprintPractice);
  const pushToast = useAppStore((s) => s.pushToast);

  const [loading, setLoading] = useState(false);
  const [isWide, setIsWide] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});

  const deepDive = item.deepDive;

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const next = await generateTopicDeepDive(item, guide, aiConfig, callGeminiJsonText);
      saveSprintTopicDeepDive(guide.id, item.id, next);
      setSelectedAnswers({});
      setCheckedIds({});
      setAddedIds({});
      pushToast(
        next.engineUsed === 'gemini'
          ? '已生成「AI 对症精讲 + 3 道典型易错题」微课'
          : '已生成离线精讲卡与 3 道自测题（联网登录 AI 后可重新生成）',
        next.engineUsed === 'gemini' ? 'success' : 'info',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '生成精讲失败', 'danger');
    } finally {
      setLoading(false);
    }
  };

  const isAnswerCorrect = (q: SprintPracticeQuestion, picked: string): boolean =>
    isSprintAnswerCorrect(q, picked);

  const handleAddMistake = (q: SprintPracticeQuestion, isUncertainCorrect = false) => {
    const picked = selectedAnswers[q.id] ?? '';
    const wrongText = isUncertainCorrect
      ? `【猜对/拿不准】作答：${picked || q.answer}`
      : picked
        ? `自测作答：${picked}`
        : '自测时不会做 / 思路卡壳';
    const mistake = convertSprintPracticeToMistake(q, item, guide, wrongText);
    addMistakeFromSprintPractice(mistake);
    setAddedIds((prev) => ({ ...prev, [q.id]: true }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`对症精讲：${item.title}`}
      className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[2px] flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${isWide ? 'max-w-5xl' : 'max-w-2xl'} bg-white h-full shadow-2xl flex flex-col animate-fade-up transition-[max-width] duration-200`}
      >
        {/* 头部 */}
        <div className="px-5 py-4 bg-gradient-to-r from-advanced to-brand text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-black">
              <span className="px-2 py-0.5 rounded-full bg-white/20">AI 对症精讲微课</span>
              <span className="px-2 py-0.5 rounded-full bg-white/20">{item.section}</span>
            </div>
            <h3 className="text-lg font-black mt-1.5 leading-snug">{item.title}</h3>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsWide((v) => !v)}
              aria-label={isWide ? '还原抽屉宽度' : '加宽显示'}
              className="h-9 px-2.5 rounded-2xl bg-white/20 hover:bg-white/30 inline-flex items-center gap-1 text-xs font-black cursor-pointer transition"
            >
              {isWide ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{isWide ? '还原' : '加宽'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭对症精讲"
              className="w-9 h-9 rounded-2xl bg-white/20 hover:bg-white/30 flex items-center justify-center shrink-0 cursor-pointer transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 内容区 */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!deepDive && !loading && (
            <div className="rounded-3xl bg-advanced-light/60 border-2 border-dashed border-advanced/35 p-8 text-center space-y-4">
              <Sparkles className="w-10 h-10 text-advanced mx-auto" />
              <div className="space-y-1">
                <p className="text-base font-black text-slate-800">
                  还没为「{item.title}」生成定向精讲
                </p>
                <p className="text-xs font-semibold text-slate-500">
                  一键生成：概念拆解 + 常见考法 + 1~3 条易错排查 + 避坑口诀 + 3 道典型易错题（支持当场自测与错题入队列）
                </p>
              </div>
              <TactileButton variant="advanced" onClick={() => void handleGenerate()}>
                <Sparkles className="w-4 h-4" />
                <span>立即生成精讲 + 3 题</span>
              </TactileButton>
            </div>
          )}

          {loading && (
            <div className="rounded-3xl bg-canvas border-2 border-card-border p-10 text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-advanced mx-auto" />
              <p className="text-sm font-black text-slate-700">
                正在为你拆解「{item.title}」并命制 3 道典型易错题…
              </p>
            </div>
          )}

          {deepDive && !loading && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black bg-brand-light text-brand-dark border border-brand/25">
                  <BookOpen className="w-3.5 h-3.5" />
                  {deepDive.engineUsed === 'gemini' ? 'Gemini 云端精讲' : '离线精讲模板'}
                  {' · '}
                  {deepDive.generatedAt}
                </span>
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  className="inline-flex items-center gap-1 text-xs font-black text-brand-dark hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  重新生成
                </button>
              </div>

              {deepDive.fallbackReason && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-[11px] font-semibold text-amber-900">
                  降级提示：{deepDive.fallbackReason}
                </div>
              )}

              {/* 概念拆解 */}
              <section className="rounded-2xl bg-brand-light/45 border border-brand/20 p-4 space-y-2">
                <h4 className="text-sm font-black text-brand-dark">1. 原理拆解（一眼看懂）</h4>
                <div className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                  <MathText text={deepDive.conceptExplain} />
                </div>
              </section>

              {/* 考法 + 易错排查 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <section className="rounded-2xl bg-canvas border border-card-border p-3.5 space-y-2">
                  <h4 className="text-xs font-black text-slate-800">常见考法</h4>
                  <ul className="space-y-1 text-xs font-semibold text-slate-700 list-disc list-inside">
                    {deepDive.examPatterns.map((p, idx) => (
                      <li key={idx}>
                        <MathText text={p} />
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="rounded-2xl bg-rose-50/75 border border-rose-200 p-3.5 space-y-2">
                  <h4 className="text-xs font-black text-rose-800 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    易错点排查
                  </h4>
                  <ul className="space-y-1 text-xs font-semibold text-rose-950/90 list-disc list-inside">
                    {deepDive.pitfalls.map((p, idx) => (
                      <li key={idx}>
                        <MathText text={p} />
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              {/* 一句话口诀 */}
              <div className="rounded-2xl bg-pending-light border-2 border-pending/35 px-4 py-3 text-xs sm:text-sm font-bold text-amber-950 flex items-start gap-2">
                <Lightbulb className="w-4 h-4 text-pending-dark shrink-0 mt-0.5" />
                <div>
                  <span className="font-black text-pending-dark mr-1">避坑口诀：</span>
                  <MathText text={deepDive.mnemonic} />
                </div>
              </div>

              {/* 语文作文 6 大万能素材套用表 */}
              {deepDive.essayMaterials && deepDive.essayMaterials.length > 0 && (
                <section className="rounded-2xl bg-advanced-light/55 border-2 border-advanced/25 p-4 space-y-2.5">
                  <h4 className="text-sm font-black text-advanced-dark">
                    核心万能作文素材（{deepDive.essayMaterials.length} 套）
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {deepDive.essayMaterials.map((mat, idx) => (
                      <div key={idx} className="rounded-xl bg-white border border-advanced/20 p-3 space-y-1">
                        <div className="text-xs font-black text-slate-800">
                          {idx + 1}. {mat.theme}
                        </div>
                        <div className="text-[11px] font-bold text-advanced-dark">{mat.angle}</div>
                        <div className="text-[11px] font-semibold text-slate-600 leading-relaxed">
                          {mat.example}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 3 道典型易错题在线自测 */}
              <section className="space-y-3">
                <h4 className="text-sm font-black text-slate-800">
                  2. 典型易错题自测（{deepDive.questions.length} 题）
                </h4>
                {deepDive.questions.map((q, idx) => {
                  const picked = selectedAnswers[q.id] ?? '';
                  const isChecked = Boolean(checkedIds[q.id]);
                  const correct = isChecked && isAnswerCorrect(q, picked);
                  const added = Boolean(addedIds[q.id]);

                  return (
                    <div
                      key={q.id}
                      className="rounded-2xl border-2 border-card-border bg-white p-4 space-y-3"
                    >
                      <div className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                        <span className="inline-flex px-2 py-0.5 mr-1.5 rounded-lg bg-slate-800 text-white text-[10px] font-black">
                          第 {idx + 1} 题
                        </span>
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
                                disabled={isChecked}
                                onClick={() =>
                                  setSelectedAnswers((prev) => ({ ...prev, [q.id]: letter }))
                                }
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
                          disabled={isChecked}
                          onChange={(e) =>
                            setSelectedAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="输入你的答案"
                          className="w-full min-h-[38px] rounded-xl border border-card-border px-3 text-xs font-bold"
                        />
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {!isChecked ? (
                          <TactileButton
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              setCheckedIds((prev) => ({ ...prev, [q.id]: true }))
                            }
                          >
                            查看判题与解析
                          </TactileButton>
                        ) : (
                          <>
                            <span
                              className={[
                                'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black',
                                correct
                                  ? 'bg-mastered-light text-mastered-dark'
                                  : 'bg-danger-light text-danger',
                              ].join(' ')}
                            >
                              {correct ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5" />
                              )}
                              {correct ? '答对了！' : `再巩固（正确答案：${q.answer}）`}
                            </span>
                            <button
                              type="button"
                              disabled={added}
                              onClick={() => handleAddMistake(q, correct)}
                              className={[
                                'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border cursor-pointer transition',
                                added
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-default'
                                  : 'bg-pending-light text-pending-dark border-pending/40 hover:brightness-95',
                              ].join(' ')}
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                              {added
                                ? '已收入错题队列'
                                : correct
                                  ? '虽然答对，但拿不准 → 加入错题本'
                                  : '收入错题本（+1天核销）'}
                            </button>
                          </>
                        )}
                      </div>

                      {isChecked && (
                        <div className="rounded-xl bg-mastered-light/60 border border-mastered/25 p-3 space-y-1 text-xs font-semibold text-emerald-950">
                          <div>
                            <span className="font-black text-mastered-dark">解析：</span>
                            <MathText text={q.analysis} />
                          </div>
                          {q.pitfallTip && (
                            <div className="text-[11px] font-bold text-rose-800">
                              专治易错点：{q.pitfallTip}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
