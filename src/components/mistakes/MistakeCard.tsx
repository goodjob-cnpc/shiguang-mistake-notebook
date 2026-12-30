import { useState } from 'react';
import {
  CheckCircle2,
  CircleCheck,
  Printer,
  FileImage,
  XCircle,
  Lightbulb,
  MessageSquareQuote,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Rocket,
  RotateCcw,
  Tag,
  Trash2,
  Pencil,
  CalendarClock,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  ALL_GRADES,
  formatGradeDisplay,
  type ErrorDimension,
  type Grade,
  type Mistake,
  type Subject,
} from '../../types/schema';
import {
  formatReviewScheduleBadge,
  isMistakeCleared,
} from '../../services/reviewQueue';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';
import { XiaoSiFox } from '../mascot/XiaoSiFox';
import { MistakeDiagram } from './MistakeDiagram';

const TAG_SUBJECT_OPTIONS: Subject[] = [
  '数学',
  '语文',
  '英语',
  '英语 KET/PET',
  '物理',
  '化学',
  '科学',
];
const TAG_DIMENSION_OPTIONS: ErrorDimension[] = ['审题', '方法', '习惯', '心理'];

interface MistakeCardProps {
  mistake: Mistake;
  onPreviewOriginal: (mistake: Mistake) => void;
}

export function MistakeCard({ mistake, onPreviewOriginal }: MistakeCardProps) {
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const reflections = useAppStore((s) => s.reflections);
  const toggleMistakeStatus = useAppStore((s) => s.toggleMistakeStatus);
  const recordMistakeReviewResult = useAppStore((s) => s.recordMistakeReviewResult);
  const updateMistakeTags = useAppStore((s) => s.updateMistakeTags);
  const deleteMistake = useAppStore((s) => s.deleteMistake);
  const selectedPrintMistakeIds = useAppStore((s) => s.selectedPrintMistakeIds);
  const togglePrintMistake = useAppStore((s) => s.togglePrintMistake);

  const [variantsExpanded, setVariantsExpanded] = useState(false);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});
  const [editingTags, setEditingTags] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tagGrade, setTagGrade] = useState<Grade>(mistake.grade);
  const [tagSubject, setTagSubject] = useState<Subject>(mistake.subject);
  const [tagDimension, setTagDimension] = useState<ErrorDimension>(mistake.errorDimension);
  const [tagLabel, setTagLabel] = useState(
    mistake.errorTag === '待补标' ? '' : mistake.errorTag,
  );
  const [editAnswer, setEditAnswer] = useState(mistake.correctAnswer);
  const [editQuestion, setEditQuestion] = useState(mistake.questionText);

  const isMastered = isMistakeCleared(mistake);
  const reviewBadge = formatReviewScheduleBadge(mistake);
  const isInPrint = selectedPrintMistakeIds.includes(mistake.id);
  const linkedNode = mistake.knowledgeNodeId
    ? knowledgeNodes.find((n) => n.id === mistake.knowledgeNodeId)
    : null;

  // 关联日常杂说（优先匹配同年级+同维度，其次同维度或同学科）
  const linkedReflections = reflections.filter(
    (r) =>
      r.linkedDimension === mistake.errorDimension ||
      (r.grade === mistake.grade &&
        (r.subject === mistake.subject || r.subject === '通用')),
  );
  const matchedReflection =
    linkedReflections.find(
      (r) =>
        r.grade === mistake.grade && r.linkedDimension === mistake.errorDimension,
    ) ?? linkedReflections[0];

  const toggleVariantAnswer = (idx: number) => {
    setRevealedAnswers((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <article
      className={[
        'bg-white rounded-3xl p-5 sm:p-6 border-2 border-b-4 transition-colors space-y-4',
        isMastered
          ? 'border-mastered/50 bg-mastered-light/15'
          : 'border-card-border',
      ].join(' ')}
    >
      {/* 顶部标签与操作栏 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b-2 border-card-border">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="px-2.5 py-1 rounded-xl bg-slate-800 text-white text-[11px] font-black">
            {formatGradeDisplay(mistake.grade)}
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-brand-light text-brand-dark text-[11px] font-black">
            {mistake.subject}
          </span>
          {mistake.isAdvanced && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-advanced-light text-advanced-dark border border-advanced/30 text-[11px] font-black">
              <Rocket className="w-3 h-3" />
              超前探索
            </span>
          )}
          <span className="px-2.5 py-1 rounded-xl bg-danger-light text-danger-dark text-[11px] font-black">
            {mistake.errorDimension} · {mistake.errorTag}
          </span>
          {mistake.gradingSource === 'auto_graded' && (
            <span className="px-2.5 py-1 rounded-xl bg-brand-light text-brand-dark border border-brand/30 text-[11px] font-black">
              AI 自动批改
            </span>
          )}
          {mistake.gradingSource === 'recheck_missed_error' && (
            <span className="px-2.5 py-1 rounded-xl bg-pending-light text-pending-dark border border-pending/40 text-[11px] font-black">
              二次校验 · 原批改漏判
            </span>
          )}
          {mistake.gradingSource === 'recheck_confirmed' && (
            <span className="px-2.5 py-1 rounded-xl bg-advanced-light text-advanced-dark border border-advanced/30 text-[11px] font-black">
              二次校验确认
            </span>
          )}
          {linkedNode && (
            <span className="px-2.5 py-1 rounded-xl bg-canvas border border-card-border text-slate-600 text-[11px] font-bold">
              知识点：{linkedNode.name}
            </span>
          )}
          {mistake.needsTagging && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-100 text-amber-950 border border-amber-400 text-[11px] font-black">
              <Tag className="w-3 h-3" />
              待补标
            </span>
          )}
          <span
            title={reviewBadge.detailLabel}
            className={[
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-black border',
              reviewBadge.tone === 'cleared'
                ? 'bg-mastered-light text-mastered-dark border-mastered/40'
                : reviewBadge.tone === 'overdue'
                  ? 'bg-danger-light text-danger border-danger/35'
                  : reviewBadge.tone === 'due_today'
                    ? 'bg-pending-light text-pending-dark border-pending/40'
                    : 'bg-brand-light/70 text-brand-dark border-brand/30',
            ].join(' ')}
          >
            <CalendarClock className="w-3 h-3" />
            {reviewBadge.shortLabel}
          </span>
          <span className="text-[11px] font-bold text-slate-400">
            {mistake.source} · {mistake.createdAt}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <TactileButton
            variant={mistake.needsTagging ? 'warning' : 'surface'}
            size="sm"
            onClick={() => {
              setTagGrade(mistake.grade);
              setTagSubject(mistake.subject);
              setTagDimension(mistake.errorDimension);
              setTagLabel(mistake.errorTag === '待补标' ? '' : mistake.errorTag);
              setEditAnswer(mistake.correctAnswer);
              setEditQuestion(mistake.questionText);
              setEditingTags((v) => !v);
            }}
            className="min-h-[40px]"
          >
            {mistake.needsTagging ? (
              <Tag className="w-3.5 h-3.5" />
            ) : (
              <Pencil className="w-3.5 h-3.5" />
            )}
            <span>
              {editingTags
                ? '收起编辑'
                : mistake.needsTagging
                  ? '快速补标'
                  : '编辑纠错'}
            </span>
          </TactileButton>

          <button
            type="button"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                window.setTimeout(() => setConfirmDelete(false), 4000);
                return;
              }
              deleteMistake(mistake.id);
            }}
            className={[
              'min-h-[40px] px-2.5 rounded-2xl border text-xs font-black inline-flex items-center gap-1 cursor-pointer transition',
              confirmDelete
                ? 'bg-danger text-white border-danger-dark'
                : 'bg-white text-slate-500 border-card-border hover:text-danger hover:border-danger/40',
            ].join(' ')}
            aria-label={confirmDelete ? '确认移出该错题' : '误判移出'}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{confirmDelete ? '确认移出？' : '误判移出'}</span>
          </button>

          <TactileButton
            variant={isInPrint ? 'primary' : 'surface'}
            size="sm"
            onClick={() => togglePrintMistake(mistake.id)}
            className="min-h-[40px]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isInPrint ? '已在打印卷' : '加入打印卷'}</span>
          </TactileButton>

          {isMastered ? (
            <TactileButton
              variant="success"
              size="sm"
              onClick={() => toggleMistakeStatus(mistake.id)}
              className="min-h-[40px]"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>已核销 · 恢复复习</span>
            </TactileButton>
          ) : (
            <>
              <TactileButton
                variant="success"
                size="sm"
                onClick={() => recordMistakeReviewResult(mistake.id, true)}
                className="min-h-[40px]"
              >
                <CircleCheck className="w-4 h-4" />
                <span>独立做对 ({reviewBadge.consecutiveCorrect}/2)</span>
              </TactileButton>
              <TactileButton
                variant="surface"
                size="sm"
                onClick={() => recordMistakeReviewResult(mistake.id, false)}
                className="min-h-[40px] text-danger border-danger/30 hover:bg-danger-light/50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>答错重计</span>
              </TactileButton>
            </>
          )}
        </div>
      </div>

      {/* 待补标醒目提醒与通用编辑纠错表单 */}
      {(mistake.needsTagging || editingTags) && (
        <div
          className={[
            'rounded-2xl border-2 p-3.5 space-y-2.5',
            mistake.needsTagging
              ? 'bg-amber-50 border-amber-300'
              : 'bg-canvas border-card-border',
          ].join(' ')}
        >
          {mistake.needsTagging && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-950">
              <span>
                🏷️ 先归档待补标：{mistake.taggingReason || '建议核对原图后补全学科、年级与错因'}
              </span>
              {!editingTags && (
                <button
                  type="button"
                  onClick={() => setEditingTags(true)}
                  className="text-xs font-black text-brand-dark hover:underline cursor-pointer"
                >
                  立即补标 →
                </button>
              )}
            </div>
          )}
          {editingTags && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
              <select
                value={tagGrade}
                onChange={(e) => setTagGrade(e.target.value as Grade)}
                aria-label="补标年级"
                className="min-h-[38px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
              >
                {ALL_GRADES.map((g) => (
                  <option key={g.grade} value={g.grade}>
                    {g.label}
                  </option>
                ))}
              </select>
              <select
                value={tagSubject}
                onChange={(e) => setTagSubject(e.target.value as Subject)}
                aria-label="补标学科"
                className="min-h-[38px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
              >
                {TAG_SUBJECT_OPTIONS.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
              <select
                value={tagDimension}
                onChange={(e) => setTagDimension(e.target.value as ErrorDimension)}
                aria-label="补标错因维度"
                className="min-h-[38px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
              >
                {TAG_DIMENSION_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}类
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={tagLabel}
                onChange={(e) => setTagLabel(e.target.value)}
                placeholder="短错因标签（如：漏看单位）"
                className="min-h-[38px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
              />
              <div className="sm:col-span-4 space-y-2 pt-1">
                <input
                  type="text"
                  value={editAnswer}
                  onChange={(e) => setEditAnswer(e.target.value)}
                  aria-label="修正参考答案"
                  placeholder="修正参考答案（如：30 - 4x 或 6 小时）"
                  className="w-full min-h-[38px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
                />
                <textarea
                  value={editQuestion}
                  onChange={(e) => setEditQuestion(e.target.value)}
                  rows={2}
                  aria-label="修正题干"
                  placeholder="补充或修正题干内容（选填）"
                  className="w-full rounded-xl border border-card-border bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 resize-y"
                />
              </div>
              <div className="sm:col-span-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTags(false)}
                  className="px-3 py-1.5 text-xs font-bold text-slate-500 hover:text-slate-700 cursor-pointer"
                >
                  取消
                </button>
                <TactileButton
                  variant="success"
                  size="sm"
                  onClick={() => {
                    updateMistakeTags(mistake.id, {
                      grade: tagGrade,
                      subject: tagSubject,
                      errorDimension: tagDimension,
                      errorTag: tagLabel.trim() || '已补标巩固',
                      correctAnswer: editAnswer.trim() || undefined,
                      questionText: editQuestion.trim() || undefined,
                    });
                    setEditingTags(false);
                  }}
                >
                  保存修改
                </TactileButton>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 题干与配图区 */}
      <div className="space-y-3">
        <div className="text-sm sm:text-base font-bold text-slate-800 leading-relaxed">
          <MathText text={mistake.questionText} />
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {mistake.diagramType && (
            <button
              type="button"
              onClick={() => onPreviewOriginal(mistake)}
              className="group p-3 rounded-2xl bg-brand-light/50 border-2 border-brand/20 hover:border-brand/50 transition cursor-pointer"
              title="点击放大查看原卷大图"
            >
              <MistakeDiagram type={mistake.diagramType} />
              <div className="text-[10px] font-extrabold text-brand-dark mt-1 text-center group-hover:underline">
                点击放大查看原卷配图
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => onPreviewOriginal(mistake)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-unverified-light border border-slate-200 text-xs font-extrabold text-slate-600 hover:border-brand/40 hover:text-brand-dark inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <FileImage className="w-3.5 h-3.5" />
            查看原卷大图
          </button>
        </div>
      </div>

      {/* 红绿对比区 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* 我的原错解 */}
        <div className="rounded-2xl bg-danger-light border-2 border-danger/25 p-4 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-danger-dark">
            <XCircle className="w-4 h-4" />
            <span>我的原错解</span>
          </div>
          <div className="text-xs sm:text-sm font-semibold text-rose-950/90 leading-relaxed">
            <MathText text={mistake.wrongAnswer} />
          </div>
          {mistake.gradingNote && (
            <div className="text-[11px] font-bold text-rose-800/80 pt-1 border-t border-danger/15">
              批改校验说明：{mistake.gradingNote}
            </div>
          )}
        </div>

        {/* 正确答案与分步解析 */}
        <div className="rounded-2xl bg-mastered-light border-2 border-mastered/30 p-4 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-mastered-dark">
            <CheckCircle2 className="w-4 h-4" />
            <span>正确答案与分步解析</span>
          </div>
          <div className="text-sm font-black text-emerald-950">
            <MathText text={mistake.correctAnswer} />
          </div>
          <ul className="space-y-1 text-xs font-semibold text-emerald-900/90 leading-relaxed">
            {mistake.solutionSteps.map((step, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span className="text-mastered-dark font-black shrink-0">•</span>
                <MathText text={step} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* 沉淀区：一句话口诀 + 关联杂说 */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div
          className={[
            'rounded-2xl bg-pending-light border-2 border-pending/35 p-3.5 flex items-start gap-2.5',
            matchedReflection ? 'md:col-span-7' : 'md:col-span-12',
          ].join(' ')}
        >
          <XiaoSiFox size={28} mood="happy" className="shrink-0 mt-0.5" />
          <div className="min-w-0 text-xs sm:text-sm font-bold text-amber-950 leading-relaxed">
            <span className="inline-flex items-center gap-1 text-pending-dark font-black mr-1">
              <Lightbulb className="w-3.5 h-3.5" />
              一句话口诀：
            </span>
            <MathText text={mistake.mnemonic} />
          </div>
        </div>

        {matchedReflection && (
          <div className="md:col-span-5 rounded-2xl bg-advanced-light/70 border-2 border-advanced/25 p-3.5 flex items-start gap-2">
            <MessageSquareQuote className="w-4 h-4 text-advanced-dark shrink-0 mt-0.5" />
            <div className="min-w-0 text-xs font-semibold text-slate-700 leading-relaxed">
              <span className="font-black text-advanced-dark">
                关联杂说（{matchedReflection.linkedDimension}类）：
              </span>
              “{matchedReflection.content}”
            </div>
          </div>
        )}
      </div>

      {/* 易错点排查清单（1~3 条，仅当存在时展示，完全兼容历史老错题） */}
      {mistake.pitfalls && mistake.pitfalls.length > 0 && (
        <div className="rounded-2xl bg-rose-50/70 border border-rose-200 px-3.5 py-2.5 space-y-1">
          <div className="text-[11px] font-black text-rose-800">
            易错点排查（{mistake.pitfalls.length} 条）：
          </div>
          <ul className="space-y-0.5 text-xs font-semibold text-rose-950/90 leading-relaxed list-disc list-inside">
            {mistake.pitfalls.map((p, idx) => (
              <li key={idx}>
                <MathText text={p} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 折叠区：举一反三同源变式题 */}
      {mistake.variants.length > 0 && (
        <div className="rounded-2xl border-2 border-advanced/25 bg-advanced-light/30 overflow-hidden">
          <button
            type="button"
            onClick={() => setVariantsExpanded((prev) => !prev)}
            aria-expanded={variantsExpanded}
            className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-black text-advanced-dark hover:bg-advanced-light/60 transition cursor-pointer"
          >
            <span>
              举一反三 · 同源变式题（{mistake.variants.length} 题）
            </span>
            {variantsExpanded ? (
              <ChevronUp className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" />
            )}
          </button>

          {variantsExpanded && (
            <div className="px-4 pb-4 pt-2 border-t border-advanced/20 space-y-3">
              {mistake.variants.map((variant, idx) => {
                const isRevealed = Boolean(revealedAnswers[idx]);
                return (
                  <div
                    key={idx}
                    className="rounded-2xl bg-white border border-advanced/25 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-advanced-light text-advanced-dark text-[11px] font-black">
                        {variant.type}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleVariantAnswer(idx)}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-brand-dark hover:underline cursor-pointer"
                      >
                        {isRevealed ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            隐藏解析
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            查看参考答案与解析
                          </>
                        )}
                      </button>
                    </div>

                    <div className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                      <MathText text={variant.question} />
                    </div>

                    {isRevealed && (
                      <div className="rounded-xl bg-mastered-light border border-mastered/30 p-3 text-xs space-y-1">
                        <div className="font-black text-mastered-dark">
                          参考答案：<MathText text={variant.answer} />
                        </div>
                        <div className="font-semibold text-emerald-900 leading-relaxed">
                          解析：<MathText text={variant.analysis} />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
