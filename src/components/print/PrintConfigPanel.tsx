import { useState } from 'react';
import {
  Sparkles,
  RefreshCw,
  Minus,
  Plus,
  CheckSquare,
  Square,
  Rocket,
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { formatGradeDisplay, type Mistake } from '../../types/schema';
import {
  formatReviewScheduleBadge,
  isMistakeCleared,
  isMistakeDueToday,
} from '../../services/reviewQueue';
import {
  PAPER_RATIO_PRESETS,
  PAPER_SUBJECT_OPTIONS,
  PAPER_TOTAL_OPTIONS,
  matchesPaperSubject,
  type AssembledPaperResult,
  type PaperRatioConfig,
  type PaperSubjectFilter,
} from '../../services/paperAssembly';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';

interface PrintConfigPanelProps {
  paperTitle: string;
  onTitleChange: (title: string) => void;
  subjectFilter: PaperSubjectFilter;
  onChangeSubject: (subject: PaperSubjectFilter) => void;
  ratio: PaperRatioConfig;
  onChangeRatio: (next: PaperRatioConfig) => void;
  onNormalizeRatio: () => void;
  targetTotal: number;
  onChangeTargetTotal: (total: number) => void;
  includeVariants: boolean;
  onToggleVariants: (checked: boolean) => void;
  includeBlindspot: boolean;
  onToggleBlindspot: (checked: boolean) => void;
  blindspotCount: number;
  onChangeBlindspotCount: (count: number) => void;
  onShuffleBlindspot: () => void;
  includeAnswers: boolean;
  onToggleAnswers: (checked: boolean) => void;
  onApplyCustomAssembly: () => void;
  onManualMistakeChange: () => void;
  isAutoRatioMode: boolean;
  assembled: AssembledPaperResult;
  subjectMistakes: Mistake[];
}

export function PrintConfigPanel({
  paperTitle,
  onTitleChange,
  subjectFilter,
  onChangeSubject,
  ratio,
  onChangeRatio,
  onNormalizeRatio,
  targetTotal,
  onChangeTargetTotal,
  includeVariants,
  onToggleVariants,
  includeBlindspot,
  onToggleBlindspot,
  blindspotCount,
  onChangeBlindspotCount,
  onShuffleBlindspot,
  includeAnswers,
  onToggleAnswers,
  onApplyCustomAssembly,
  onManualMistakeChange,
  isAutoRatioMode,
  assembled,
  subjectMistakes,
}: PrintConfigPanelProps) {
  const mistakes = useAppStore((s) => s.mistakes);
  const selectedIds = useAppStore((s) => s.selectedPrintMistakeIds);
  const togglePrintMistake = useAppStore((s) => s.togglePrintMistake);
  const setSelectedPrintMistakeIds = useAppStore(
    (s) => s.setSelectedPrintMistakeIds,
  );
  const pushToast = useAppStore((s) => s.pushToast);

  const { actualCounts, actualPercentages, requestedCounts, ratioValidation, warnings } = assembled;
  const [showClearedMistakes, setShowClearedMistakes] = useState(false);

  const activeSubjectMistakes = subjectMistakes.filter((m) => !isMistakeCleared(m));
  const clearedSubjectMistakes = subjectMistakes.filter((m) => isMistakeCleared(m));
  const dueSubjectMistakes = subjectMistakes.filter((m) => isMistakeDueToday(m));
  const visibleSubjectMistakes = showClearedMistakes
    ? subjectMistakes
    : activeSubjectMistakes;

  const updateRatioField = (field: keyof PaperRatioConfig, raw: string) => {
    const parsed = Number(raw);
    const safe = Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : 0;
    onChangeRatio({ ...ratio, [field]: safe });
  };

  // 以下批量勾选仅作用于当前所选学科，不误删/混入其他学科勾选状态
  const otherSubjectSelectedIds = selectedIds.filter(
    (id) => !subjectMistakes.some((m) => m.id === id),
  );

  const selectDueTodayInSubject = () => {
    const picked = dueSubjectMistakes.map((m) => m.id);
    onManualMistakeChange();
    setSelectedPrintMistakeIds([...otherSubjectSelectedIds, ...picked]);
    pushToast(
      `已勾选${subjectFilter === '全部' ? '' : `「${subjectFilter}」`}今日到期 ${picked.length} 题`,
      'info',
    );
  };

  const selectPendingInSubject = () => {
    const picked = activeSubjectMistakes.map((m) => m.id);
    onManualMistakeChange();
    setSelectedPrintMistakeIds([...otherSubjectSelectedIds, ...picked]);
    pushToast(
      `已勾选${subjectFilter === '全部' ? '' : `「${subjectFilter}」`} ${picked.length} 道待复习错题（已排除已核销）`,
      'info',
    );
  };

  const selectAllInSubject = () => {
    const picked = subjectMistakes.map((m) => m.id);
    onManualMistakeChange();
    setSelectedPrintMistakeIds([...otherSubjectSelectedIds, ...picked]);
    pushToast(
      `已全选${subjectFilter === '全部' ? '' : `「${subjectFilter}」`} ${picked.length} 道错题`,
      'info',
    );
  };

  const clearInSubject = () => {
    onManualMistakeChange();
    setSelectedPrintMistakeIds(otherSubjectSelectedIds);
    pushToast(
      `已清空${subjectFilter === '全部' ? '' : `「${subjectFilter}」`}勾选错题`,
      'info',
    );
  };

  return (
    <div className="no-print space-y-4">
      {/* 1. 试卷标题与学科筛选 */}
      <div className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-4">
        <div>
          <label
            htmlFor="print-paper-title"
            className="block text-xs font-black text-slate-700 mb-1.5"
          >
            自定义试卷标题
          </label>
          <input
            id="print-paper-title"
            type="text"
            value={paperTitle}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="拾光 · 周末错题核销与系统检测卷"
            className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
          />
        </div>

        {/* 学科筛选 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-700">1. 选择组卷学科</span>
            <span className="text-[11px] font-bold text-slate-400">
              当前可选错题 {subjectMistakes.length} 题
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PAPER_SUBJECT_OPTIONS.map((sub) => {
              const count = mistakes.filter((m) => matchesPaperSubject(m.subject, sub)).length;
              const active = subjectFilter === sub;
              return (
                <button
                  key={sub}
                  type="button"
                  onClick={() => onChangeSubject(sub)}
                  className={[
                    'min-h-[34px] px-2.5 py-1 rounded-xl border-2 text-[11px] font-black transition cursor-pointer inline-flex items-center gap-1',
                    active
                      ? 'bg-brand border-brand-dark text-white'
                      : 'bg-canvas border-card-border text-slate-600 hover:border-brand/40',
                  ].join(' ')}
                >
                  <span>{sub}</span>
                  <span
                    className={[
                      'text-[10px] px-1 rounded-md',
                      active ? 'bg-white/25 text-white' : 'bg-white text-slate-400',
                    ].join(' ')}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. 自定义出题比例与目标题量 */}
      <div className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-black text-slate-800">
            <SlidersHorizontal className="w-4 h-4 text-advanced" />
            2. 出题比例与总题量
          </span>
          <span
            className={[
              'inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full border',
              ratioValidation.valid
                ? 'bg-mastered-light text-mastered-dark border-mastered/30'
                : 'bg-danger-light text-danger border-danger/30',
            ].join(' ')}
          >
            {ratioValidation.valid ? (
              <>
                <CheckCircle2 className="w-3 h-3" />
                之和 100%
              </>
            ) : (
              <>
                <AlertTriangle className="w-3 h-3" />
                之和 {ratioValidation.sum}%
              </>
            )}
          </span>
        </div>

        {/* 快捷比例预设 */}
        <div className="grid grid-cols-2 gap-1.5">
          {PAPER_RATIO_PRESETS.map((preset) => {
            const active =
              ratio.original === preset.ratio.original &&
              ratio.variant === preset.ratio.variant &&
              ratio.blindspot === preset.ratio.blindspot;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeRatio({ ...preset.ratio })}
                title={preset.desc}
                className={[
                  'min-h-[34px] px-2.5 rounded-xl border-2 text-[11px] font-black transition cursor-pointer',
                  active
                    ? 'bg-advanced-light border-advanced text-advanced-dark'
                    : 'bg-canvas border-card-border text-slate-600 hover:border-advanced/40',
                ].join(' ')}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* 目标总题量 */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs font-extrabold text-slate-600 shrink-0">目标总题量</span>
          <div className="flex flex-wrap justify-end gap-1">
            {PAPER_TOTAL_OPTIONS.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => onChangeTargetTotal(num)}
                className={[
                  'min-w-[36px] min-h-[30px] px-2 rounded-lg border-2 text-[11px] font-black cursor-pointer transition',
                  targetTotal === num
                    ? 'bg-slate-800 border-slate-900 text-white'
                    : 'bg-canvas border-card-border text-slate-600 hover:border-slate-400',
                ].join(' ')}
              >
                {num}题
              </button>
            ))}
          </div>
        </div>

        {/* 三类比例滑块与数值输入 */}
        <div className="space-y-2.5 rounded-2xl bg-canvas border-2 border-card-border p-3">
          {(
            [
              { key: 'original', label: '原题核销', color: 'accent-brand', text: 'text-brand-dark' },
              { key: 'variant', label: '同源变式', color: 'accent-pending', text: 'text-pending-dark' },
              { key: 'blindspot', label: '底座补盲', color: 'accent-advanced', text: 'text-advanced-dark' },
            ] as const
          ).map(({ key, label, color, text }) => (
            <div key={key} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] font-black">
                <span className={text}>{label}</span>
                <div className="inline-flex items-center gap-1">
                  <span className="text-slate-400 font-bold">目标 {requestedCounts[key]} 题</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={ratio[key]}
                    aria-label={`${label}比例`}
                    onChange={(e) => updateRatioField(key, e.target.value)}
                    className="w-12 h-7 rounded-lg border border-card-border bg-white text-center text-xs font-black text-slate-800 focus:outline-none focus:border-brand"
                  />
                  <span className="text-slate-500">%</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={ratio[key]}
                aria-label={`${label}比例滑块`}
                onChange={(e) => updateRatioField(key, e.target.value)}
                className={`w-full h-2 cursor-pointer ${color}`}
              />
            </div>
          ))}
        </div>

        {/* 比例之和异常校验提示 */}
        {!ratioValidation.valid && (
          <div className="rounded-2xl bg-danger-light border-2 border-danger/30 p-3 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-danger leading-snug">
              {ratioValidation.error}
            </span>
            <button
              type="button"
              onClick={onNormalizeRatio}
              className="px-2.5 py-1 rounded-xl bg-white border border-danger/40 text-danger text-[11px] font-black shrink-0 hover:bg-danger/5 cursor-pointer"
            >
              归一化 100%
            </button>
          </div>
        )}

        {/* 实际配比预览条 */}
        <div className="rounded-2xl bg-canvas border-2 border-card-border p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-black">
            <span className="text-slate-700">
              {isAutoRatioMode ? '实际组卷配比（自动按比例）' : '当前手动勾选实际配比'}
            </span>
            <span className="text-brand-dark">共 {actualCounts.total} 题</span>
          </div>

          <div className="w-full h-2.5 rounded-full overflow-hidden bg-slate-200 flex">
            {actualPercentages.original > 0 && (
              <div
                className="h-full bg-brand transition-all duration-300"
                style={{ width: `${actualPercentages.original}%` }}
              />
            )}
            {actualPercentages.variant > 0 && (
              <div
                className="h-full bg-pending transition-all duration-300"
                style={{ width: `${actualPercentages.variant}%` }}
              />
            )}
            {actualPercentages.blindspot > 0 && (
              <div
                className="h-full bg-advanced transition-all duration-300"
                style={{ width: `${actualPercentages.blindspot}%` }}
              />
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-extrabold text-center">
            <div className="rounded-lg bg-brand-light text-brand-dark py-1">
              原题 {actualCounts.original} ({actualPercentages.original}%)
            </div>
            <div className="rounded-lg bg-pending-light text-pending-dark py-1">
              变式 {actualCounts.variant} ({actualPercentages.variant}%)
            </div>
            <div className="rounded-lg bg-advanced-light text-advanced-dark py-1">
              补盲 {actualCounts.blindspot} ({actualPercentages.blindspot}%)
            </div>
          </div>
        </div>

        {/* 题量不足明确兜底提示（绝不静默凑数） */}
        {warnings.length > 0 && (
          <div className="rounded-2xl bg-pending-light/80 border-2 border-pending/40 p-3 space-y-1.5">
            <div className="inline-flex items-center gap-1 text-[11px] font-black text-amber-950">
              <AlertTriangle className="w-3.5 h-3.5 text-pending-dark shrink-0" />
              题量不足提醒（已保留真实匹配题目，未跨科凑数）
            </div>
            <ul className="space-y-1 text-[11px] font-bold text-amber-900/90 leading-snug">
              {warnings.map((w, idx) => (
                <li key={`${w.section}_${idx}`}>• {w.message}</li>
              ))}
            </ul>
            {subjectFilter !== '全部' && (
              <button
                type="button"
                onClick={() => onChangeSubject('全部')}
                className="text-[11px] font-black text-brand-dark hover:underline cursor-pointer"
              >
                切换为「全部学科」扩大题池 →
              </button>
            )}
          </div>
        )}

        <TactileButton
          variant="advanced"
          size="sm"
          fullWidth
          disabled={!ratioValidation.valid}
          className="min-h-[42px]"
          onClick={onApplyCustomAssembly}
        >
          <Sparkles className="w-3.5 h-3.5" />
          按「{subjectFilter}」{ratio.original}/{ratio.variant}/{ratio.blindspot} 智能组卷
        </TactileButton>
      </div>

      {/* 3. 打印排版开关 */}
      <div className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-2.5">
        <h2 className="text-sm font-black text-slate-800">排版与核对开关</h2>

        <label className="min-h-[42px] flex items-start justify-between gap-3 cursor-pointer p-2 rounded-2xl hover:bg-canvas transition">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-800">附加同源变式题</div>
            <div className="text-[11px] font-semibold text-slate-400">
              换数 / 逆向 / 拔高变式，防死记硬背
            </div>
          </div>
          <input
            type="checkbox"
            checked={includeVariants}
            onChange={(e) => onToggleVariants(e.target.checked)}
            className="mt-0.5 w-5 h-5 accent-pending cursor-pointer shrink-0"
          />
        </label>

        <div className="p-2 rounded-2xl hover:bg-canvas transition border-t border-card-border space-y-2">
          <label className="min-h-[42px] flex items-start justify-between gap-3 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-slate-800">加入底座补盲题</div>
              <div className="text-[11px] font-semibold text-slate-400">
                仅抽当前学科，优先本年级未验证考点
              </div>
            </div>
            <input
              type="checkbox"
              checked={includeBlindspot}
              onChange={(e) => onToggleBlindspot(e.target.checked)}
              className="mt-0.5 w-5 h-5 accent-advanced cursor-pointer shrink-0"
            />
          </label>

          {includeBlindspot && (
            <div className="flex items-center justify-between gap-2 pl-1">
              {!isAutoRatioMode ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="减少补盲题数"
                    onClick={() => onChangeBlindspotCount(Math.max(1, blindspotCount - 1))}
                    disabled={blindspotCount <= 1}
                    className="w-8 h-8 rounded-xl border border-card-border bg-white text-slate-700 inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-black text-slate-700 w-12 text-center">
                    {blindspotCount} 题
                  </span>
                  <button
                    type="button"
                    aria-label="增加补盲题数"
                    onClick={() => onChangeBlindspotCount(Math.min(8, blindspotCount + 1))}
                    disabled={blindspotCount >= 8}
                    className="w-8 h-8 rounded-xl border border-card-border bg-white text-slate-700 inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <span className="text-[11px] font-bold text-slate-400">
                  已按比例自动抽取（目标 {requestedCounts.blindspot} 题）
                </span>
              )}

              <button
                type="button"
                onClick={onShuffleBlindspot}
                className="min-h-[32px] px-2.5 rounded-xl bg-advanced-light text-advanced-dark text-[11px] font-black inline-flex items-center gap-1 hover:brightness-95 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                换一批
              </button>
            </div>
          )}
        </div>

        <label className="min-h-[42px] flex items-start justify-between gap-3 cursor-pointer p-2 rounded-2xl hover:bg-canvas transition border-t border-card-border">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-800">
              卷末独立答案与分步解析页
            </div>
            <div className="text-[11px] font-semibold text-slate-400">
              自动分页，方便做完核对批改
            </div>
          </div>
          <input
            type="checkbox"
            checked={includeAnswers}
            onChange={(e) => onToggleAnswers(e.target.checked)}
            className="mt-0.5 w-5 h-5 accent-mastered cursor-pointer shrink-0"
          />
        </label>
      </div>

      {/* 4. 勾选待核销错题（按学科过滤） */}
      <div className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-slate-800">
            原题勾选（{subjectFilter === '全部' ? '' : `${subjectFilter} `}
            {subjectMistakes.filter((m) => selectedIds.includes(m.id)).length} / {activeSubjectMistakes.length} 待复习）
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
            <button
              type="button"
              onClick={selectDueTodayInSubject}
              className="text-danger hover:underline cursor-pointer"
            >
              今日到期({dueSubjectMistakes.length})
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={selectPendingInSubject}
              className="text-brand-dark hover:underline cursor-pointer"
            >
              待复习
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={selectAllInSubject}
              className="text-slate-600 hover:underline cursor-pointer"
            >
              全选
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={clearInSubject}
              className="text-slate-400 hover:text-danger cursor-pointer"
            >
              清空
            </button>
          </div>
        </div>

        {clearedSubjectMistakes.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-mastered-light/50 border border-mastered/25 text-[11px] font-bold text-mastered-dark">
            <span>
              已核销 {clearedSubjectMistakes.length} 题默认不进入自动组卷原题池
            </span>
            <button
              type="button"
              onClick={() => setShowClearedMistakes((v) => !v)}
              className="font-black underline cursor-pointer shrink-0"
            >
              {showClearedMistakes ? '隐藏已核销' : '手动查看/勾选'}
            </button>
          </div>
        )}

        {visibleSubjectMistakes.length === 0 ? (
          <div className="py-6 text-center text-xs font-bold text-slate-400 rounded-2xl bg-canvas border border-dashed border-card-border">
            {clearedSubjectMistakes.length > 0
              ? '当前学科错题已全部核销！可点上方「手动查看/勾选」或使用「底座补盲」组卷'
              : '当前学科下暂无已收录错题，可直接用「底座补盲」组卷检测'}
          </div>
        ) : (
          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {visibleSubjectMistakes.map((m) => {
              const checked = selectedIds.includes(m.id);
              const badge = formatReviewScheduleBadge(m);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onManualMistakeChange();
                    togglePrintMistake(m.id);
                  }}
                  className={[
                    'w-full min-h-[44px] text-left p-2.5 rounded-2xl border-2 transition cursor-pointer flex items-start gap-2.5',
                    checked
                      ? 'border-brand bg-brand-light/45'
                      : 'border-card-border bg-white hover:bg-canvas',
                  ].join(' ')}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-brand-dark shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-black text-slate-700">
                        {formatGradeDisplay(m.grade)} · {m.subject}
                      </span>
                      {m.isAdvanced && (
                        <Rocket className="w-3 h-3 text-advanced shrink-0" />
                      )}
                      <span
                        className={[
                          'text-[10px] font-black px-1.5 py-0.5 rounded-lg',
                          badge.tone === 'cleared'
                            ? 'bg-mastered-light text-mastered-dark'
                            : badge.tone === 'overdue'
                              ? 'bg-danger-light text-danger'
                              : 'bg-pending-light text-pending-dark',
                        ].join(' ')}
                      >
                        {badge.shortLabel}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 line-clamp-1 mt-0.5">
                      <MathText text={m.questionText} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
