import { Eye, Wrench, Repeat2, Brain, Flame, MessageSquareQuote } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { ErrorDimension } from '../../types/schema';

interface DimensionConfig {
  id: ErrorDimension;
  label: string;
  discipline: string;
  icon: typeof Eye;
  accentBg: string;
  accentText: string;
  selectedBorder: string;
}

const DIMENSIONS: DimensionConfig[] = [
  {
    id: '审题',
    label: '审题类',
    discipline: '动笔前用笔尖圈出“每/共/单位/条件”，再下笔列式。',
    icon: Eye,
    accentBg: 'bg-danger-light',
    accentText: 'text-danger-dark',
    selectedBorder: 'border-danger ring-2 ring-danger/20',
  },
  {
    id: '方法',
    label: '方法类',
    discipline: '先辨模型特征与适用条件，再套公式或规律作图。',
    icon: Wrench,
    accentBg: 'bg-brand-light',
    accentText: 'text-brand-dark',
    selectedBorder: 'border-brand ring-2 ring-brand/20',
  },
  {
    id: '习惯',
    label: '习惯类',
    discipline: '行程与几何必画草图，去括号对齐书写、不跳步。',
    icon: Repeat2,
    accentBg: 'bg-pending-light',
    accentText: 'text-pending-dark',
    selectedBorder: 'border-pending ring-2 ring-pending/20',
  },
  {
    id: '心理',
    label: '心理类',
    discipline: '用回代检验代替直觉涂改，没有依据绝不乱改答案。',
    icon: Brain,
    accentBg: 'bg-advanced-light',
    accentText: 'text-advanced-dark',
    selectedBorder: 'border-advanced ring-2 ring-advanced/20',
  },
];

export function ErrorDimensionBoard() {
  const mistakes = useAppStore((s) => s.mistakes);
  const reflections = useAppStore((s) => s.reflections);
  const selectedDimension = useAppStore((s) => s.mistakeFilters.dimension);
  const setMistakeFilter = useAppStore((s) => s.setMistakeFilter);

  const stats = DIMENSIONS.map((dim) => {
    const dimMistakes = mistakes.filter((m) => m.errorDimension === dim.id);
    const pendingCount = dimMistakes.filter((m) => m.status === 'pending').length;
    const dimReflections = reflections.filter((r) => r.linkedDimension === dim.id);
    const pct =
      mistakes.length > 0
        ? Math.round((dimMistakes.length / mistakes.length) * 100)
        : 0;
    return {
      dim,
      total: dimMistakes.length,
      pendingCount,
      pct,
      reflectionCount: dimReflections.length,
      sampleQuote: dimReflections[0]?.content ?? null,
    };
  });

  const maxPending = Math.max(...stats.map((s) => s.pendingCount), 0);

  return (
    <section
      aria-label="四维错因透视看板"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
    >
      {stats.map(({ dim, total, pendingCount, pct, reflectionCount, sampleQuote }) => {
        const Icon = dim.icon;
        const isSelected = selectedDimension === dim.id;
        const isHotspot = maxPending > 0 && pendingCount === maxPending;

        return (
          <button
            key={dim.id}
            type="button"
            onClick={() =>
              setMistakeFilter({
                dimension: isSelected ? '全部' : dim.id,
              })
            }
            className={[
              'card-pop text-left bg-white rounded-3xl p-4 border-2 border-b-4 transition cursor-pointer flex flex-col gap-2.5',
              isSelected
                ? dim.selectedBorder
                : 'border-card-border hover:border-brand/40',
            ].join(' ')}
          >
            {/* 顶行：图标 + 维度名 + 重灾区标记 */}
            <div className="flex items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={[
                    'w-9 h-9 rounded-2xl inline-flex items-center justify-center shrink-0',
                    dim.accentBg,
                    dim.accentText,
                  ].join(' ')}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-black text-slate-800 leading-tight">
                    {dim.label}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400">
                    占比 {pct}%
                  </div>
                </div>
              </div>

              {isHotspot && (
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-danger-light text-danger text-[10px] font-black border border-danger/30 shrink-0">
                  <Flame className="w-3 h-3" />
                  高频
                </span>
              )}
            </div>

            {/* 数量与待攻克 */}
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-800">{total}</span>
              <span className="text-xs font-extrabold text-slate-400">题</span>
              <span
                className={[
                  'ml-auto text-[11px] font-black px-2 py-0.5 rounded-lg',
                  pendingCount > 0
                    ? 'bg-pending-light text-pending-dark'
                    : 'bg-mastered-light text-mastered-dark',
                ].join(' ')}
              >
                {pendingCount > 0 ? `待攻克 ${pendingCount}` : '已清空'}
              </span>
            </div>

            {/* 可执行纪律 */}
            <p className="text-[11px] font-semibold text-slate-600 leading-relaxed bg-canvas rounded-xl p-2.5 border border-card-border">
              <span className="font-black text-slate-700">纪律：</span>
              {dim.discipline}
            </p>

            {/* 关联杂说 */}
            <div className="mt-auto pt-1 flex items-start gap-1.5 text-[10px] font-bold text-slate-400">
              <MessageSquareQuote className="w-3.5 h-3.5 shrink-0 mt-0.5 text-advanced/70" />
              <span className="line-clamp-2 leading-snug">
                {sampleQuote
                  ? `杂说（${reflectionCount}）：「${sampleQuote}」`
                  : '暂无关联杂说'}
              </span>
            </div>
          </button>
        );
      })}
    </section>
  );
}
