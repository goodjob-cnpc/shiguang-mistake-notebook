import { useState } from 'react';
import { CheckCircle2, X, Eye, AlertCircle } from 'lucide-react';
import type { QuizQuestion } from '../../types/schema';
import type { QuizAnswerValue } from '../../services/quizEngine';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';

const TYPE_LABEL = {
  choice: { text: '选择题', cls: 'bg-brand-light text-brand-dark' },
  fill: { text: '填空题', cls: 'bg-pending-light text-pending-dark' },
  self_eval: { text: '解答思路自评', cls: 'bg-advanced-light text-advanced-dark' },
};

interface QuizActivePanelProps {
  title: string;
  engineLabel: string;
  fallbackReason?: string;
  questions: QuizQuestion[];
  answers: Record<string, QuizAnswerValue>;
  onChangeAnswer: (questionId: string, next: QuizAnswerValue) => void;
  onSubmit: () => void;
  onExit: () => void;
}

export function QuizActivePanel({
  title,
  engineLabel,
  fallbackReason,
  questions,
  answers,
  onChangeAnswer,
  onSubmit,
  onExit,
}: QuizActivePanelProps) {
  const [revealedSelfEval, setRevealedSelfEval] = useState<Record<string, boolean>>({});

  const answeredCount = questions.filter((q) => {
    const a = answers[q.id];
    if (!a) return false;
    if (q.type === 'self_eval') return typeof a.selfEvalCorrect === 'boolean';
    return Boolean(a.value.trim());
  }).length;

  const progressPct =
    questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  return (
    <div className="space-y-5 animate-fade-up">
      {/* 顶部答题进度栏 */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border-2 border-card-border border-b-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-xl bg-advanced-light text-advanced-dark text-xs font-black">
              {title}
            </span>
            <span className="text-xs font-extrabold text-slate-500">
              出题引擎：{engineLabel}
            </span>
            <span className="text-xs font-black text-brand-dark">
              已完成 {answeredCount} / {questions.length} 题
            </span>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
            退出重选
          </button>
        </div>

        <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-advanced to-brand transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {fallbackReason && (
          <div className="rounded-xl bg-pending-light border border-pending/40 px-3 py-1.5 text-[11px] font-bold text-amber-950">
            降级提示：{fallbackReason}
          </div>
        )}
      </div>

      {/* 题目列表 */}
      <div className="space-y-4">
        {questions.map((q, idx) => {
          const typeMeta = TYPE_LABEL[q.type];
          const currentAnswer = answers[q.id] ?? { value: '' };
          const isSelfRevealed = Boolean(revealedSelfEval[q.id]);

          return (
            <article
              key={q.id}
              className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-xl bg-slate-800 text-white text-xs font-black">
                    第 {idx + 1} 题
                  </span>
                  <span
                    className={[
                      'px-2.5 py-1 rounded-xl text-[11px] font-black',
                      typeMeta.cls,
                    ].join(' ')}
                  >
                    {typeMeta.text}
                  </span>
                </div>
                <span className="text-xs font-bold text-slate-400">
                  考点：{q.knowledgeNodeName}
                </span>
              </div>

              <div className="text-sm sm:text-base font-bold text-slate-800 leading-relaxed">
                <MathText text={q.questionText} />
              </div>

              {/* 选择题 */}
              {q.type === 'choice' && q.options && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {q.options.map((opt) => {
                    const letter = opt.trim().charAt(0).toUpperCase();
                    const selected =
                      currentAnswer.value.trim().charAt(0).toUpperCase() === letter;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => onChangeAnswer(q.id, { value: letter })}
                        className={[
                          'min-h-[46px] p-3.5 rounded-2xl border-2 border-b-4 text-left text-xs sm:text-sm font-bold transition cursor-pointer',
                          'active:translate-y-[1px] active:border-b-2',
                          selected
                            ? 'bg-brand border-brand-dark text-white'
                            : 'bg-canvas border-card-border text-slate-700 hover:border-brand/50 hover:bg-brand-light/40',
                        ].join(' ')}
                      >
                        <MathText text={opt} />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 填空题 */}
              {q.type === 'fill' && (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={currentAnswer.value}
                    onChange={(e) =>
                      onChangeAnswer(q.id, { value: e.target.value })
                    }
                    placeholder="请输入你的答案..."
                    className="w-full sm:max-w-sm min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-4 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
                  />
                  <div className="text-[11px] font-semibold text-slate-400">
                    提示：自动忽略空格与标点，分数可用 2/3 格式输入。
                  </div>
                </div>
              )}

              {/* 解答思路自评题 */}
              {q.type === 'self_eval' && (
                <div className="space-y-3">
                  <textarea
                    rows={2}
                    value={currentAnswer.value}
                    onChange={(e) =>
                      onChangeAnswer(q.id, {
                        ...currentAnswer,
                        value: e.target.value,
                      })
                    }
                    placeholder="写下你的核心解题思路或关键步骤，再点开参考解析自评..."
                    className="w-full rounded-2xl border-2 border-card-border bg-canvas p-3 text-xs sm:text-sm font-bold text-slate-700 focus:outline-none focus:border-advanced resize-y"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setRevealedSelfEval((prev) => ({
                        ...prev,
                        [q.id]: !prev[q.id],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-black text-advanced-dark hover:underline cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {isSelfRevealed ? '收起参考解析' : '查看标准解析并自评'}
                  </button>

                  {isSelfRevealed && (
                    <div className="rounded-2xl bg-advanced-light/50 border-2 border-advanced/25 p-3.5 text-xs space-y-1.5">
                      <div className="font-black text-advanced-dark">
                        参考答案：<MathText text={q.answer} />
                      </div>
                      <div className="font-semibold text-slate-700 leading-relaxed">
                        解析：<MathText text={q.analysis} />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2.5">
                    <TactileButton
                      variant={
                        currentAnswer.selfEvalCorrect === true
                          ? 'success'
                          : 'surface'
                      }
                      size="sm"
                      className="min-h-[44px] flex-1 sm:flex-none"
                      onClick={() =>
                        onChangeAnswer(q.id, {
                          ...currentAnswer,
                          selfEvalCorrect: true,
                        })
                      }
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      思路正确
                    </TactileButton>

                    <TactileButton
                      variant={
                        currentAnswer.selfEvalCorrect === false
                          ? 'warning'
                          : 'surface'
                      }
                      size="sm"
                      className="min-h-[44px] flex-1 sm:flex-none"
                      onClick={() =>
                        onChangeAnswer(q.id, {
                          ...currentAnswer,
                          selfEvalCorrect: false,
                        })
                      }
                    >
                      <AlertCircle className="w-4 h-4" />
                      有遗漏或做错
                    </TactileButton>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* 提交按钮 */}
      <div className="flex justify-end">
        <TactileButton
          variant="success"
          size="lg"
          className="w-full sm:w-auto px-8"
          onClick={onSubmit}
        >
          <CheckCircle2 className="w-5 h-5" />
          提交答卷，生成知识掌握度报告
        </TactileButton>
      </div>
    </div>
  );
}
