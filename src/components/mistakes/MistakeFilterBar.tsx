import { Search, RotateCcw } from 'lucide-react';
import { useAppStore, type MistakeFilters } from '../../store/useAppStore';
import {
  ALL_GRADES,
  formatGradeDisplay,
  type ErrorDimension,
  type Grade,
} from '../../types/schema';
import { isMistakeCleared, isMistakeDueToday } from '../../services/reviewQueue';

const SUBJECT_OPTIONS = ['全部', '数学', '语文', '英语', '物理', '化学', '科学'] as const;
const DIMENSION_OPTIONS: ('全部' | ErrorDimension)[] = ['全部', '审题', '方法', '习惯', '心理'];
const STATUS_OPTIONS: { value: MistakeFilters['status']; label: string }[] = [
  { value: '全部', label: '全部' },
  { value: 'due_today', label: '今日到期' },
  { value: 'pending', label: '待复习' },
  { value: 'mastered', label: '已核销' },
  { value: 'needs_tagging', label: '待补标' },
];

interface MistakeFilterBarProps {
  filteredCount: number;
  totalCount: number;
}

export function MistakeFilterBar({ filteredCount, totalCount }: MistakeFilterBarProps) {
  const filters = useAppStore((s) => s.mistakeFilters);
  const setMistakeFilter = useAppStore((s) => s.setMistakeFilter);
  const resetMistakeFilters = useAppStore((s) => s.resetMistakeFilters);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const mistakes = useAppStore((s) => s.mistakes);

  const hasActiveFilter =
    filters.grade !== '全部' ||
    filters.subject !== '全部' ||
    filters.dimension !== '全部' ||
    filters.status !== '全部' ||
    filters.knowledgeNodeId !== null ||
    filters.keyword.trim() !== '';

  // 只在知识点下拉框中展示错题关联的知识点及当前选中的知识点
  const relevantNodeIds = new Set(
    mistakes
      .map((m) => m.knowledgeNodeId)
      .filter((id): id is string => Boolean(id)),
  );
  if (filters.knowledgeNodeId) {
    relevantNodeIds.add(filters.knowledgeNodeId);
  }
  const relevantNodes = knowledgeNodes.filter((n) => relevantNodeIds.has(n.id));

  return (
    <section
      aria-label="错题组合筛选器"
      className="bg-white rounded-3xl p-4 sm:p-5 border-2 border-card-border border-b-4 space-y-3.5"
    >
      {/* 第一行：关键词 + 年级 + 知识点 + 重置 */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div className="md:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filters.keyword}
            onChange={(e) => setMistakeFilter({ keyword: e.target.value })}
            placeholder="搜索题干、错因标签、口诀或知识点..."
            className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas pl-10 pr-3.5 text-xs sm:text-sm font-bold text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-brand"
          />
        </div>

        <select
          aria-label="按学段年级筛选"
          value={filters.grade}
          onChange={(e) =>
            setMistakeFilter({ grade: e.target.value as Grade | '全部' })
          }
          className="md:col-span-3 min-h-[44px] rounded-2xl border-2 border-card-border bg-white px-3 text-xs sm:text-sm font-bold text-slate-700 focus:outline-none focus:border-brand cursor-pointer"
        >
          <option value="全部">全部学段 / 年级</option>
          {ALL_GRADES.map((g) => (
            <option key={g.grade} value={g.grade}>
              {formatGradeDisplay(g.grade)}
            </option>
          ))}
        </select>

        <select
          aria-label="按知识点筛选"
          value={filters.knowledgeNodeId ?? ''}
          onChange={(e) =>
            setMistakeFilter({
              knowledgeNodeId: e.target.value ? e.target.value : null,
            })
          }
          className="md:col-span-4 min-h-[44px] rounded-2xl border-2 border-card-border bg-white px-3 text-xs sm:text-sm font-bold text-slate-700 focus:outline-none focus:border-brand cursor-pointer"
        >
          <option value="">全部关联知识点</option>
          {relevantNodes.map((n) => (
            <option key={n.id} value={n.id}>
              [{n.module}] {n.name}
            </option>
          ))}
        </select>
      </div>

      {/* 第二行：学科胶囊 */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-black text-slate-400 w-9 shrink-0">学科</span>
        <div className="flex flex-wrap gap-1.5">
          {SUBJECT_OPTIONS.map((sub) => {
            const active = filters.subject === sub;
            return (
              <button
                key={sub}
                type="button"
                onClick={() => setMistakeFilter({ subject: sub })}
                className={[
                  'min-h-[34px] px-3 rounded-xl border-2 text-xs font-extrabold transition cursor-pointer',
                  active
                    ? 'bg-brand border-brand-dark text-white'
                    : 'bg-canvas border-card-border text-slate-600 hover:border-brand/40',
                ].join(' ')}
              >
                {sub}
              </button>
            );
          })}
        </div>
      </div>

      {/* 第三行：错因 + 状态 + 命中统计 & 重置 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2.5 border-t-2 border-card-border">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-black text-slate-400 w-9 shrink-0">错因</span>
            {DIMENSION_OPTIONS.map((dim) => {
              const active = filters.dimension === dim;
              return (
                <button
                  key={dim}
                  type="button"
                  onClick={() => setMistakeFilter({ dimension: dim })}
                  className={[
                    'min-h-[34px] px-3 rounded-xl border-2 text-xs font-extrabold transition cursor-pointer',
                    active
                      ? 'bg-danger border-danger-dark text-white'
                      : 'bg-canvas border-card-border text-slate-600 hover:border-danger/40',
                  ].join(' ')}
                >
                  {dim}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-black text-slate-400 w-9 shrink-0">状态</span>
            {STATUS_OPTIONS.map((opt) => {
              const active = filters.status === opt.value;
              const badgeCount =
                opt.value === 'due_today'
                  ? mistakes.filter((m) => isMistakeDueToday(m)).length
                  : opt.value === 'pending'
                    ? mistakes.filter((m) => !isMistakeCleared(m)).length
                    : opt.value === 'mastered'
                      ? mistakes.filter((m) => isMistakeCleared(m)).length
                      : opt.value === 'needs_tagging'
                        ? mistakes.filter((m) => Boolean(m.needsTagging)).length
                        : mistakes.length;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMistakeFilter({ status: opt.value })}
                  className={[
                    'min-h-[34px] px-3 rounded-xl border-2 text-xs font-extrabold transition cursor-pointer inline-flex items-center gap-1',
                    active
                      ? opt.value === 'needs_tagging'
                        ? 'bg-pending border-pending-dark text-amber-950'
                        : opt.value === 'due_today'
                          ? 'bg-danger border-danger-dark text-white'
                          : 'bg-mastered border-mastered-dark text-white'
                      : 'bg-canvas border-card-border text-slate-600 hover:border-mastered/40',
                  ].join(' ')}
                >
                  <span>{opt.label}</span>
                  <span className="text-[10px] opacity-80">({badgeCount})</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
          <span className="text-xs font-extrabold text-slate-500">
            显示 <strong className="text-slate-800">{filteredCount}</strong> / {totalCount} 题
          </span>
          <button
            type="button"
            onClick={resetMistakeFilters}
            disabled={!hasActiveFilter}
            className="min-h-[36px] px-3 rounded-xl border-2 border-card-border bg-white text-xs font-extrabold text-slate-600 hover:bg-canvas disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            重置筛选
          </button>
        </div>
      </div>
    </section>
  );
}
