import { useAppStore } from '../../store/useAppStore';
import { formatGradeDisplay, type Mistake } from '../../types/schema';
import type { BlindspotQuestion } from '../../data/blindspotBank';
import { MathText } from '../ui/MathText';
import { MistakeDiagram } from '../mistakes/MistakeDiagram';
import { XiaoSiFox } from '../mascot/XiaoSiFox';

interface A4PaperPreviewProps {
  paperTitle: string;
  selectedMistakes: Mistake[];
  includeVariants: boolean;
  includeBlindspot: boolean;
  blindspotQuestions: BlindspotQuestion[];
  includeAnswers: boolean;
}

interface AnswerEntry {
  label: string;
  meta: string;
  answer: string;
  steps?: string;
  mnemonic?: string;
}

export function A4PaperPreview({
  paperTitle,
  selectedMistakes,
  includeVariants,
  includeBlindspot,
  blindspotQuestions,
  includeAnswers,
}: A4PaperPreviewProps) {
  const userProfile = useAppStore((s) => s.userProfile);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);

  const today = new Date();
  const formattedDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const variantItems = includeVariants
    ? selectedMistakes.flatMap((m) =>
        m.variants.map((v, idx) => ({
          key: `${m.id}_v_${idx}`,
          mistake: m,
          variant: v,
        })),
      )
    : [];

  const activeBlindspots = includeBlindspot ? blindspotQuestions : [];

  const hasAnyQuestion =
    selectedMistakes.length > 0 ||
    variantItems.length > 0 ||
    activeBlindspots.length > 0;

  let questionCounter = 1;
  const answerEntries: AnswerEntry[] = [];

  const numberedMistakes = selectedMistakes.map((m) => {
    const num = questionCounter++;
    const linkedNodeName = m.knowledgeNodeId
      ? knowledgeNodes.find((n) => n.id === m.knowledgeNodeId)?.name
      : null;
    answerEntries.push({
      label: `第 ${num} 题（原题核销）`,
      meta: `${formatGradeDisplay(m.grade)} · ${m.subject}${linkedNodeName ? ` · ${linkedNodeName}` : ''}`,
      answer: m.correctAnswer,
      steps: m.solutionSteps.join(' '),
      mnemonic: m.mnemonic,
    });
    return { num, mistake: m, linkedNodeName };
  });

  const numberedVariants = variantItems.map((item) => {
    const num = questionCounter++;
    answerEntries.push({
      label: `第 ${num} 题（${item.variant.type}）`,
      meta: `${formatGradeDisplay(item.mistake.grade)} · ${item.mistake.subject}`,
      answer: item.variant.answer,
      steps: item.variant.analysis,
    });
    return { num, ...item };
  });

  const numberedBlindspots = activeBlindspots.map((q) => {
    const num = questionCounter++;
    answerEntries.push({
      label: `第 ${num} 题（底座补盲）`,
      meta: `${q.system} · ${q.topic}`,
      answer: q.answer,
      steps: q.analysis,
      mnemonic: q.mnemonic,
    });
    return { num, question: q };
  });

  return (
    <div id="print-sheet-wrapper" className="w-full">
      <div className="a4-paper rounded-3xl p-6 sm:p-10 text-black print:p-0">
        {/* 极简省墨考卷卷头（自动同步个人档案） */}
        <header className="text-center pb-4 mb-6 border-b-2 border-black">
          <h2 className="text-lg sm:text-xl font-bold tracking-wide text-black">
            {paperTitle.trim() || '拾光 · 周末错题核销与系统检测卷'}
          </h2>
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-1.5 text-xs text-black mt-3">
            <span>
              姓名：
              <strong className="underline underline-offset-4 px-1">
                {userProfile.name}
              </strong>
            </span>
            <span>
              学校：
              <strong className="underline underline-offset-4 px-1">
                {userProfile.school}
              </strong>
            </span>
            <span>
              年级：
              <strong className="underline underline-offset-4 px-1">
                {formatGradeDisplay(userProfile.currentGrade)}
              </strong>
            </span>
          </div>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-[11px] text-slate-800 mt-2">
            <span>日期：{formattedDate}</span>
            <span>用时：______ 分钟</span>
            <span>核销完成：______ / {questionCounter - 1} 题</span>
          </div>
        </header>

        {!hasAnyQuestion ? (
          <div className="py-16 text-center space-y-3 no-print">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl border border-dashed border-slate-300">
              <XiaoSiFox size={38} mood="thinking" />
            </div>
            <div className="text-sm font-bold text-slate-700">
              当前试卷还是空的
            </div>
            <p className="text-xs text-slate-500">
              请在左侧勾选需要重做的错题、开启底座补盲题，或点击「一键按黄金配比智能组卷」。
            </p>
          </div>
        ) : (
          <div className="space-y-7">
            {/* 一、原题核销区（严格擦除原错解） */}
            {numberedMistakes.length > 0 && (
              <section>
                <div className="mb-4 pb-1 border-b border-black flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-black">
                    一、原题核销区（已擦除原错解，请独立重做）
                  </h3>
                  <span className="text-[11px] text-slate-700">
                    共 {numberedMistakes.length} 题
                  </span>
                </div>

                <div className="space-y-5">
                  {numberedMistakes.map(({ num, mistake, linkedNodeName }) => (
                    <div
                      key={mistake.id}
                      className="print-avoid-break pb-4 border-b border-dashed border-slate-400 last:border-b-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-black mb-1.5">
                        <span className="font-bold">
                          第 {num} 题 · [{formatGradeDisplay(mistake.grade)} {mistake.subject}]
                          {linkedNodeName ? ` ${linkedNodeName}` : ''}
                        </span>
                        <span className="text-[11px] shrink-0">
                          □ 本次独立做对
                        </span>
                      </div>

                      <div className="text-sm text-black leading-relaxed">
                        <MathText text={mistake.questionText} />
                      </div>

                      {mistake.diagramType && (
                        <div className="my-2.5">
                          <MistakeDiagram
                            type={mistake.diagramType}
                            monochrome
                            className="max-w-[230px]"
                          />
                        </div>
                      )}

                      {/* 纯净手写作答留白区 */}
                      <div className="mt-3 h-24 rounded border border-slate-500 p-2 text-[10px] text-slate-500">
                        独立演算与作答区：
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 二、同源变式区 */}
            {numberedVariants.length > 0 && (
              <section>
                <div className="mb-4 pb-1 border-b border-black flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-black">
                    二、同源变式区（举一反三，防死记硬背）
                  </h3>
                  <span className="text-[11px] text-slate-700">
                    共 {numberedVariants.length} 题
                  </span>
                </div>

                <div className="space-y-5">
                  {numberedVariants.map(({ num, key, mistake, variant }) => (
                    <div
                      key={key}
                      className="print-avoid-break pb-4 border-b border-dashed border-slate-400 last:border-b-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-black mb-1.5">
                        <span className="font-bold">
                          第 {num} 题 · [{variant.type}] {formatGradeDisplay(mistake.grade)} {mistake.subject}
                        </span>
                        <span className="text-[11px] shrink-0">
                          □ 独立攻克
                        </span>
                      </div>

                      <div className="text-sm text-black leading-relaxed">
                        <MathText text={variant.question} />
                      </div>

                      <div className="mt-3 h-20 rounded border border-slate-500 p-2 text-[10px] text-slate-500">
                        作答区：
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 三、参考知识底座补盲区 */}
            {numberedBlindspots.length > 0 && (
              <section>
                <div className="mb-4 pb-1 border-b border-black flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-black">
                    三、参考知识底座补盲区（检测未验证考点）
                  </h3>
                  <span className="text-[11px] text-slate-700">
                    共 {numberedBlindspots.length} 题
                  </span>
                </div>

                <div className="space-y-5">
                  {numberedBlindspots.map(({ num, question }) => (
                    <div
                      key={question.id}
                      className="print-avoid-break pb-4 border-b border-dashed border-slate-400 last:border-b-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-black mb-1.5">
                        <span className="font-bold">
                          第 {num} 题 · [{question.system}] {question.topic}
                        </span>
                        <span className="text-[11px] shrink-0">
                          □ 首次验证通过
                        </span>
                      </div>

                      <div className="text-sm text-black leading-relaxed">
                        <MathText text={question.questionText} />
                      </div>

                      {question.options && question.options.length > 0 && (
                        <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-xs text-black">
                          {question.options.map((opt) => (
                            <span key={opt}>{opt}</span>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 h-16 rounded border border-slate-500 p-2 text-[10px] text-slate-500">
                        思路与答案区：
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 卷末独立答案与分步解析页 */}
            {includeAnswers && answerEntries.length > 0 && (
              <section className="print-page-break pt-6 mt-8 border-t-2 border-black print:pt-0 print:mt-0 print:border-t-0">
                <div className="text-center pb-3 mb-4 border-b border-black">
                  <h3 className="text-base font-bold text-black">
                    参考答案与分步解析（核对页）
                  </h3>
                  <p className="text-[11px] text-slate-700 mt-1">
                    {paperTitle.trim() || '拾光 · 周末错题核销与系统检测卷'} · {userProfile.name}
                  </p>
                </div>

                <div className="space-y-3">
                  {answerEntries.map((entry) => (
                    <div
                      key={entry.label}
                      className="print-avoid-break p-2.5 border border-slate-400 rounded text-xs text-black space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                        <span>{entry.label}</span>
                        <span className="text-[10px] font-normal text-slate-700">
                          {entry.meta}
                        </span>
                      </div>
                      <div className="font-bold">
                        答案：<MathText text={entry.answer} />
                      </div>
                      {entry.steps && (
                        <div className="text-slate-900 leading-relaxed">
                          解析：<MathText text={entry.steps} />
                        </div>
                      )}
                      {entry.mnemonic && (
                        <div className="text-[11px] text-slate-800">
                          避坑口诀：<MathText text={entry.mnemonic} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
