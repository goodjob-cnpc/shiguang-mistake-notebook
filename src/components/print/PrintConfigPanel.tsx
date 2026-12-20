import {
  Sparkles,
  RefreshCw,
  Minus,
  Plus,
  CheckSquare,
  Square,
  Rocket,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { formatGradeDisplay, type Mistake } from '../../types/schema';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';

interface PrintConfigPanelProps {
  paperTitle: string;
  onTitleChange: (title: string) => void;
  includeVariants: boolean;
  onToggleVariants: (checked: boolean) => void;
  includeBlindspot: boolean;
  onToggleBlindspot: (checked: boolean) => void;
  blindspotCount: number;
  onChangeBlindspotCount: (count: number) => void;
  onShuffleBlindspot: () => void;
  includeAnswers: boolean;
  onToggleAnswers: (checked: boolean) => void;
  onApplyGoldenRatio: () => void;
  selectedMistakes: Mistake[];
  variantCount: number;
  activeBlindspotCount: number;
}

export function PrintConfigPanel({
  paperTitle,
  onTitleChange,
  includeVariants,
  onToggleVariants,
  includeBlindspot,
  onToggleBlindspot,
  blindspotCount,
  onChangeBlindspotCount,
  onShuffleBlindspot,
  includeAnswers,
  onToggleAnswers,
  onApplyGoldenRatio,
  selectedMistakes,
  variantCount,
  activeBlindspotCount,
}: PrintConfigPanelProps) {
  const mistakes = useAppStore((s) => s.mistakes);
  const selectedIds = useAppStore((s) => s.selectedPrintMistakeIds);
  const togglePrintMistake = useAppStore((s) => s.togglePrintMistake);
  const setSelectedPrintMistakeIds = useAppStore(
    (s) => s.setSelectedPrintMistakeIds,
  );
  const pushToast = useAppStore((s) => s.pushToast);

  const originalCount = selectedMistakes.length;
  const effectiveVariantCount = includeVariants ? variantCount : 0;
  const effectiveBlindspotCount = includeBlindspot ? activeBlindspotCount : 0;
  const totalCount =
    originalCount + effectiveVariantCount + effectiveBlindspotCount;

  const originalPct =
    totalCount > 0 ? Math.round((originalCount / totalCount) * 100) : 0;
  const variantPct =
    totalCount > 0 ? Math.round((effectiveVariantCount / totalCount) * 100) : 0;
  const blindspotPct =
    totalCount > 0 ? Math.max(0, 100 - originalPct - variantPct) : 0;

  const selectAllPending = () => {
    const ids = mistakes
      .filter((m) => m.status === 'pending')
      .map((m) => m.id);
    setSelectedPrintMistakeIds(ids);
    pushToast(`已全选 ${ids.length} 道待攻克错题`, 'info');
  };

  const selectAll = () => {
    setSelectedPrintMistakeIds(mistakes.map((m) => m.id));
    pushToast(`已全选全部 ${mistakes.length} 道错题`, 'info');
  };

  const clearAll = () => {
    setSelectedPrintMistakeIds([]);
    pushToast('已清空勾选错题', 'info');
  };

  return (
    <div className="no-print space-y-4">
      {/* 1. 试卷标题与黄金配比看板 */}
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

        {/* 黄金配比条 */}
        <div className="rounded-2xl bg-canvas border-2 border-card-border p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-slate-700">
              当前配比（目标 40 / 30 / 30）
            </span>
            <span className="text-[11px] font-black text-brand-dark">
              共 {totalCount} 题
            </span>
          </div>

          <div className="w-full h-3 rounded-full overflow-hidden bg-slate-200 flex">
            {originalPct > 0 && (
              <div
                className="h-full bg-brand transition-all duration-300"
                style={{ width: `${originalPct}%` }}
                title={`原题核销 ${originalPct}%`}
              />
            )}
            {variantPct > 0 && (
              <div
                className="h-full bg-pending transition-all duration-300"
                style={{ width: `${variantPct}%` }}
                title={`同源变式 ${variantPct}%`}
              />
            )}
            {blindspotPct > 0 && (
              <div
                className="h-full bg-advanced transition-all duration-300"
                style={{ width: `${blindspotPct}%` }}
                title={`底座补盲 ${blindspotPct}%`}
              />
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-extrabold text-center">
            <div className="rounded-lg bg-brand-light text-brand-dark py-1">
              原题 {originalCount} ({originalPct}%)
            </div>
            <div className="rounded-lg bg-pending-light text-pending-dark py-1">
              变式 {effectiveVariantCount} ({variantPct}%)
            </div>
            <div className="rounded-lg bg-advanced-light text-advanced-dark py-1">
              补盲 {effectiveBlindspotCount} ({blindspotPct}%)
            </div>
          </div>

          <TactileButton
            variant="advanced"
            size="sm"
            fullWidth
            className="min-h-[40px]"
            onClick={onApplyGoldenRatio}
          >
            <Sparkles className="w-3.5 h-3.5" />
            一键按黄金配比智能组卷
          </TactileButton>
        </div>
      </div>

      {/* 2. 打印配置开关 */}
      <div className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-3">
        <h2 className="text-sm font-black text-slate-800">组卷与排版开关</h2>

        {/* 同源变式题 */}
        <label className="min-h-[44px] flex items-start justify-between gap-3 cursor-pointer p-2.5 rounded-2xl hover:bg-canvas transition">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-800">
              附加同源变式题（约 30%）
            </div>
            <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
              换数 / 逆向 / 拔高变式，防止死记硬背
            </div>
          </div>
          <input
            type="checkbox"
            checked={includeVariants}
            onChange={(e) => onToggleVariants(e.target.checked)}
            className="mt-0.5 w-5 h-5 accent-pending cursor-pointer shrink-0"
          />
        </label>

        {/* 底座补盲题 */}
        <div className="p-2.5 rounded-2xl hover:bg-canvas transition border-t border-card-border space-y-2.5">
          <label className="min-h-[44px] flex items-start justify-between gap-3 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-slate-800">
                加入底座补盲题（约 30%）
              </div>
              <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
                优先从知识底座「未验证」知识点抽题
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
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="减少补盲题数"
                  onClick={() =>
                    onChangeBlindspotCount(Math.max(1, blindspotCount - 1))
                  }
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
                  onClick={() =>
                    onChangeBlindspotCount(Math.min(5, blindspotCount + 1))
                  }
                  disabled={blindspotCount >= 5}
                  className="w-8 h-8 rounded-xl border border-card-border bg-white text-slate-700 inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={onShuffleBlindspot}
                className="min-h-[32px] px-2.5 rounded-xl bg-advanced-light text-advanced-dark text-[11px] font-black inline-flex items-center gap-1 hover:brightness-95 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                换一批
              </button>
            </div>
          )}
        </div>

        {/* 卷末答案页 */}
        <label className="min-h-[44px] flex items-start justify-between gap-3 cursor-pointer p-2.5 rounded-2xl hover:bg-canvas transition border-t border-card-border">
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-800">
              卷末独立答案与分步解析页
            </div>
            <div className="text-[11px] font-semibold text-slate-400 mt-0.5">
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

      {/* 3. 勾选待核销错题 */}
      <div className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-slate-800">
            勾选原题核销（{selectedIds.length} / {mistakes.length}）
          </h2>
          <div className="flex items-center gap-2 text-[11px] font-extrabold">
            <button
              type="button"
              onClick={selectAllPending}
              className="text-brand-dark hover:underline cursor-pointer"
            >
              待攻克
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={selectAll}
              className="text-slate-600 hover:underline cursor-pointer"
            >
              全选
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={clearAll}
              className="text-slate-400 hover:text-danger cursor-pointer"
            >
              清空
            </button>
          </div>
        </div>

        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          {mistakes.map((m) => {
            const checked = selectedIds.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => togglePrintMistake(m.id)}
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
                        m.status === 'mastered'
                          ? 'bg-mastered-light text-mastered-dark'
                          : 'bg-pending-light text-pending-dark',
                      ].join(' ')}
                    >
                      {m.status === 'mastered' ? '已掌握' : '待攻克'}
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
      </div>
    </div>
  );
}
