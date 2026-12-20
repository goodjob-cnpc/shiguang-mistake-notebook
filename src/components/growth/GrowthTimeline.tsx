import { useEffect } from 'react';
import { Flag, Swords, Sparkles, MessageSquareQuote, ArrowRight } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { TIMELINE_STAGES } from '../../data/seed';
import { ALL_GRADES, formatGradeDisplay } from '../../types/schema';

export function GrowthTimeline() {
  const userProfile = useAppStore((s) => s.userProfile);
  const selectedTimelineGrade = useAppStore((s) => s.selectedTimelineGrade);
  const setSelectedTimelineGrade = useAppStore((s) => s.setSelectedTimelineGrade);
  const mistakes = useAppStore((s) => s.mistakes);
  const reflections = useAppStore((s) => s.reflections);
  const drillDownToMistakes = useAppStore((s) => s.drillDownToMistakes);

  const currentOrder =
    ALL_GRADES.find((g) => g.grade === userProfile.currentGrade)?.order ?? 5;
  const isLowerPrimary = currentOrder <= 2;

  useEffect(() => {
    setSelectedTimelineGrade(userProfile.currentGrade);
  }, [setSelectedTimelineGrade, userProfile.currentGrade]);

  const activeStage =
    TIMELINE_STAGES.find((t) => t.grade === selectedTimelineGrade) ??
    TIMELINE_STAGES.find((t) => t.grade === userProfile.currentGrade) ??
    TIMELINE_STAGES[0];

  const activeOrder =
    ALL_GRADES.find((g) => g.grade === activeStage.grade)?.order ?? 5;
  const activeMistakes = mistakes.filter((m) => m.grade === activeStage.grade);
  const activeMasteredCount = activeMistakes.filter(
    (m) => m.status === 'mastered',
  ).length;
  const activeReflections = reflections.filter((r) => r.grade === activeStage.grade);
  const featuredReflection = activeReflections[0];

  const activeStatusBadge =
    activeOrder < currentOrder
      ? { label: '已完成归档', cls: 'bg-mastered-light text-mastered-dark border-mastered/40' }
      : activeOrder === currentOrder
        ? { label: '当前所在学期', cls: 'bg-brand-light text-brand-dark border-brand/40' }
        : activeStage.advanceKeyword &&
            userProfile.advancedTopics.includes(activeStage.advanceKeyword)
          ? { label: '🚀 超前探索', cls: 'bg-advanced-light text-advanced-dark border-advanced/40' }
          : { label: '未来待解锁', cls: 'bg-unverified-light text-slate-600 border-slate-300' };

  return (
    <section className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-5">
      {/* 标题与状态提示 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-brand-light border border-brand/30 flex items-center justify-center shrink-0">
            <Flag className="w-4 h-4 text-brand-dark" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-800 leading-tight">
              全学段横向成长时间轴
            </h2>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">
              小学（三~六年级）→ 初中（初一~初三）→ 高中（高一~高三）
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-mastered-light text-mastered-dark">
            <span className="w-2 h-2 rounded-full bg-mastered" />
            已完成归档
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-brand-light text-brand-dark">
            <span className="w-2 h-2 rounded-full bg-brand" />
            当前学期
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-advanced-light text-advanced-dark">
            <span className="w-2 h-2 rounded-full bg-advanced" />
            超前探索
          </span>
        </div>
      </div>

      {isLowerPrimary && (
        <div className="px-3.5 py-2.5 rounded-2xl bg-pending-light border-2 border-pending/30 text-xs font-bold text-amber-900">
          当前档案年级为 <strong>{formatGradeDisplay(userProfile.currentGrade)}</strong>（低年级启蒙预备阶段），以下时间轴展示三年级起的全学段主干成长节点。
        </div>
      )}

      {/* 横向时间轴轨道（PC 端整行 10 列铺开，窄屏支持平滑横向滑动） */}
      <div className="overflow-x-auto pb-2 pt-2 -mx-1 px-1">
        <div className="relative min-w-[760px] lg:min-w-0">
          {/* 背景连接轨道线 */}
          <div className="absolute top-[26px] left-[5%] right-[5%] h-2 rounded-full bg-card-border" />
          <div
            className="absolute top-[26px] left-[5%] h-2 rounded-full bg-gradient-to-r from-mastered to-brand transition-all duration-500"
            style={{
              width: `${Math.max(
                0,
                Math.min(
                  90,
                  ((Math.min(Math.max(currentOrder, 3), 12) - 3) / 9) * 90,
                ),
              )}%`,
            }}
          />

          <div className="relative grid grid-cols-10 gap-1.5">
            {TIMELINE_STAGES.map((node) => {
              const nodeOrder =
                ALL_GRADES.find((g) => g.grade === node.grade)?.order ?? 0;
              const isCurrent = nodeOrder === currentOrder;
              const isDone = nodeOrder < currentOrder;
              const isAdvance =
                nodeOrder > currentOrder &&
                Boolean(node.advanceKeyword) &&
                userProfile.advancedTopics.includes(node.advanceKeyword ?? '');
              const isSelected = activeStage.grade === node.grade;

              let circleCls =
                'bg-unverified-light border-dashed border-unverified text-slate-400';
              let statusLabel = '待解锁';
              let statusTextCls = 'text-slate-400';

              if (isDone) {
                circleCls = 'bg-mastered border-mastered-dark text-white';
                statusLabel = '已完成归档';
                statusTextCls = 'text-mastered-dark';
              } else if (isCurrent) {
                circleCls =
                  'bg-brand border-brand-dark text-white ring-4 ring-brand/25';
                statusLabel = '当前学期';
                statusTextCls = 'text-brand-dark';
              } else if (isAdvance) {
                circleCls = 'bg-advanced border-advanced-dark text-white';
                statusLabel = '🚀 超前';
                statusTextCls = 'text-advanced-dark';
              }

              return (
                <button
                  key={node.grade}
                  type="button"
                  onClick={() => setSelectedTimelineGrade(node.grade)}
                  className="group flex flex-col items-center text-center focus:outline-none cursor-pointer"
                >
                  <div
                    className={[
                      'w-12 h-12 rounded-full border-2 border-b-4 flex items-center justify-center text-xl transition-transform duration-150',
                      isSelected
                        ? 'scale-110 shadow-md ring-4 ring-pending/40'
                        : 'group-hover:scale-105',
                      circleCls,
                    ].join(' ')}
                  >
                    <span role="img" aria-label={node.grade}>
                      {node.icon}
                    </span>
                  </div>

                  <span
                    className={[
                      'mt-2 px-2 py-0.5 rounded-lg text-xs font-black transition-colors',
                      isSelected
                        ? 'bg-slate-800 text-white'
                        : isCurrent
                          ? 'bg-brand-light text-brand-dark'
                          : 'text-slate-700',
                    ].join(' ')}
                  >
                    {node.short}
                  </span>
                  <span
                    className={[
                      'text-[10px] font-extrabold mt-0.5 whitespace-nowrap',
                      statusTextCls,
                    ].join(' ')}
                  >
                    {statusLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 阶段成长小报 */}
      <div className="rounded-3xl bg-gradient-to-br from-pending-light/70 via-canvas to-brand-light/40 border-2 border-card-border p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-card-border">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xl">{activeStage.icon}</span>
            <h3 className="text-sm sm:text-base font-black text-slate-800">
              阶段成长小报 · {formatGradeDisplay(activeStage.grade)}「{activeStage.title}」
            </h3>
            <span
              className={[
                'text-[11px] font-black px-2.5 py-0.5 rounded-full border',
                activeStatusBadge.cls,
              ].join(' ')}
            >
              {activeStatusBadge.label}
            </span>
          </div>

          {activeMistakes.length > 0 && (
            <button
              type="button"
              onClick={() =>
                drillDownToMistakes(
                  { grade: activeStage.grade },
                  `${formatGradeDisplay(activeStage.grade)}错题`,
                )
              }
              className="inline-flex items-center gap-1 text-xs font-extrabold text-brand-dark hover:underline cursor-pointer self-start sm:self-auto"
            >
              查看该阶段 {activeMistakes.length} 道错题
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <p className="text-xs sm:text-sm font-bold text-slate-700 leading-relaxed">
          {activeStage.milestoneSummary}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* 1. 攻克的硬骨头 */}
          <div className="bg-white/95 rounded-2xl p-3.5 border border-card-border space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-mastered-dark">
              <Swords className="w-3.5 h-3.5" />
              <span>攻克的硬骨头</span>
            </div>
            <p className="text-xs font-bold text-slate-700 leading-relaxed">
              {activeStage.conqueredHighlight}
            </p>
            <div className="text-[11px] font-semibold text-slate-400">
              当前归档：已消灭 {activeMasteredCount} / {activeMistakes.length} 道错题
            </div>
          </div>

          {/* 2. 改掉的老毛病 */}
          <div className="bg-white/95 rounded-2xl p-3.5 border border-card-border space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-pending-dark">
              <Sparkles className="w-3.5 h-3.5" />
              <span>改掉的老毛病</span>
            </div>
            <p className="text-xs font-bold text-slate-700 leading-relaxed">
              {activeStage.habitImproved}
            </p>
            <div className="text-[11px] font-semibold text-slate-400">
              对应纪律：可执行 · 可复盘
            </div>
          </div>

          {/* 3. 同期日常杂说精选 */}
          <div className="bg-white/95 rounded-2xl p-3.5 border border-card-border space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-black text-advanced-dark">
                <MessageSquareQuote className="w-3.5 h-3.5" />
                <span>同期日常杂说精选</span>
              </span>
              {featuredReflection && (
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-advanced-light text-advanced-dark">
                  {featuredReflection.linkedDimension}类
                </span>
              )}
            </div>
            <p className="text-xs font-bold text-slate-700 italic leading-relaxed">
              “{featuredReflection ? featuredReflection.content : activeStage.sampleQuote}”
            </p>
            <div className="text-[11px] font-semibold text-slate-400">
              {featuredReflection
                ? `记录于 ${featuredReflection.createdAt}（共 ${activeReflections.length} 条）`
                : '阶段里程碑寄语'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
