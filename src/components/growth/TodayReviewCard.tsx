import {
  CalendarClock,
  CheckCircle2,
  PlayCircle,
  Printer,
  RotateCcw,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { formatGradeDisplay } from '../../types/schema';
import {
  formatReviewScheduleBadge,
  getDueMistakes,
  getLocalTodayIso,
  getReviewQueueStats,
} from '../../services/reviewQueue';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';

export function TodayReviewCard() {
  const mistakes = useAppStore((s) => s.mistakes);
  const recordMistakeReviewResult = useAppStore((s) => s.recordMistakeReviewResult);
  const launchReviewPaperFromDue = useAppStore((s) => s.launchReviewPaperFromDue);
  const drillDownToMistakes = useAppStore((s) => s.drillDownToMistakes);

  const today = getLocalTodayIso();
  const stats = getReviewQueueStats(mistakes, today);
  const dueMistakes = getDueMistakes(mistakes, today);
  const dueIds = dueMistakes.map((m) => m.id);
  const previewItems = dueMistakes.slice(0, 5);

  return (
    <section
      aria-label="今日核销间隔复习清单"
      className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-pending/50 border-b-4 space-y-4 shadow-xs"
    >
      {/* 头部摘要 + 双一键入口 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-pending-light border-2 border-pending/40 text-pending-dark flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-slate-800 tracking-tight">
                今日待复习清单（1 / 3 / 7 / 15 天核销队列）
              </h2>
              <span
                className={[
                  'px-2.5 py-0.5 rounded-full text-xs font-black',
                  stats.dueTodayCount > 0
                    ? 'bg-danger-light text-danger border border-danger/30'
                    : 'bg-mastered-light text-mastered-dark border border-mastered/30',
                ].join(' ')}
              >
                {stats.dueTodayCount > 0
                  ? `今日到期 ${stats.dueTodayCount} 题`
                  : '今日复习已清零'}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-500 mt-1 leading-relaxed">
              连续 <strong>2 次</strong> 独立做对正式核销（Cleared），答错自动回到第 1 天重新计；历史存量错题已按最近更新时间自动排入首轮队列。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <TactileButton
            variant="advanced"
            size="sm"
            disabled={dueIds.length === 0}
            onClick={() => launchReviewPaperFromDue(dueIds, true)}
            className="min-h-[42px]"
          >
            <PlayCircle className="w-4 h-4" />
            <span>在线闯关核销（{dueIds.length}）</span>
          </TactileButton>
          <TactileButton
            variant="primary"
            size="sm"
            disabled={dueIds.length === 0}
            onClick={() => launchReviewPaperFromDue(dueIds, false)}
            className="min-h-[42px]"
          >
            <Printer className="w-4 h-4" />
            <span>一键生成今日复习卷</span>
          </TactileButton>
        </div>
      </div>

      {/* 队列四态小指标 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
        <button
          type="button"
          onClick={() => drillDownToMistakes({ status: 'due_today' }, '今日到期复习题')}
          className="rounded-2xl bg-danger-light/60 border border-danger/25 p-2.5 hover:brightness-95 transition cursor-pointer"
        >
          <div className="text-lg font-black text-danger">{stats.dueTodayCount}</div>
          <div className="text-[11px] font-extrabold text-danger-dark/90">今日到期</div>
        </button>
        <button
          type="button"
          onClick={() => drillDownToMistakes({ status: 'pending' }, '待复习队列')}
          className="rounded-2xl bg-pending-light/70 border border-pending/30 p-2.5 hover:brightness-95 transition cursor-pointer"
        >
          <div className="text-lg font-black text-pending-dark">{stats.streakOneCount}</div>
          <div className="text-[11px] font-extrabold text-amber-900">1/2 冲刺核销</div>
        </button>
        <button
          type="button"
          onClick={() => drillDownToMistakes({ status: 'pending' }, '计划中错题')}
          className="rounded-2xl bg-brand-light/70 border border-brand/25 p-2.5 hover:brightness-95 transition cursor-pointer"
        >
          <div className="text-lg font-black text-brand-dark">{stats.upcomingCount}</div>
          <div className="text-[11px] font-extrabold text-brand-dark/90">
            {stats.nextDueDate ? `下次 ${stats.nextDueDate.slice(5)}` : '等待下轮'}
          </div>
        </button>
        <button
          type="button"
          onClick={() => drillDownToMistakes({ status: 'mastered' }, '已核销错题 (Cleared)')}
          className="rounded-2xl bg-mastered-light/70 border border-mastered/30 p-2.5 hover:brightness-95 transition cursor-pointer"
        >
          <div className="text-lg font-black text-mastered-dark">{stats.clearedCount}</div>
          <div className="text-[11px] font-extrabold text-mastered-dark/90">已核销 Cleared</div>
        </button>
      </div>

      {/* 今日到期题目清单 */}
      {previewItems.length > 0 ? (
        <div className="space-y-2">
          {previewItems.map((m) => {
            const badge = formatReviewScheduleBadge(m, today);
            return (
              <div
                key={m.id}
                className="rounded-2xl bg-canvas border-2 border-card-border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-white text-[10px] font-black">
                      {formatGradeDisplay(m.grade)}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-brand-light text-brand-dark text-[10px] font-black">
                      {m.subject}
                    </span>
                    <span
                      className={[
                        'px-2 py-0.5 rounded-lg text-[10px] font-black',
                        badge.tone === 'overdue'
                          ? 'bg-danger-light text-danger'
                          : 'bg-pending-light text-pending-dark',
                      ].join(' ')}
                    >
                      {badge.shortLabel}
                    </span>
                    {m.needsTagging && (
                      <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black">
                        待补标
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-bold text-slate-700 line-clamp-1">
                    <MathText text={m.questionText} />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => recordMistakeReviewResult(m.id, true)}
                    className="min-h-[34px] px-2.5 rounded-xl bg-mastered text-white hover:brightness-105 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    答对 +1
                  </button>
                  <button
                    type="button"
                    onClick={() => recordMistakeReviewResult(m.id, false)}
                    className="min-h-[34px] px-2.5 rounded-xl bg-white border border-danger/35 text-danger hover:bg-danger-light text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <RotateCcw className="w-3 h-3" />
                    答错重计
                  </button>
                </div>
              </div>
            );
          })}

          {dueMistakes.length > previewItems.length && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => drillDownToMistakes({ status: 'due_today' }, '今日到期复习题')}
                className="text-xs font-black text-brand-dark hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                查看全部 {dueMistakes.length} 道今日到期错题
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-mastered-light/40 border-2 border-dashed border-mastered/30 px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-mastered-dark">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {stats.total === 0
                ? '错题库暂为空，新录入的错题将在入库后第 1 天自动进入首轮复习队列！'
                : stats.nextDueDate
                  ? `今日到期错题已全部完成！下一批复习日期：${stats.nextDueDate}。`
                  : '太棒了！当前所有错题均已核销（Cleared），继续保持！'}
            </span>
          </div>
          {stats.clearedCount > 0 && (
            <button
              type="button"
              onClick={() => drillDownToMistakes({ status: 'mastered' }, '已核销错题')}
              className="text-xs font-black text-mastered-dark hover:underline shrink-0 cursor-pointer"
            >
              查看已核销 ({stats.clearedCount}) →
            </button>
          )}
        </div>
      )}
    </section>
  );
}
