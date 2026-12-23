import { BookOpen, CheckCircle2, MessageSquareText, Star } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { getReviewQueueStats } from '../../services/reviewQueue';

export function StatsOverview() {
  const mistakes = useAppStore((s) => s.mistakes);
  const reflections = useAppStore((s) => s.reflections);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const userProfile = useAppStore((s) => s.userProfile);

  const queueStats = getReviewQueueStats(mistakes);
  const totalMistakes = queueStats.total;
  const masteredMistakes = queueStats.clearedCount;
  const pendingMistakes = queueStats.activeQueueCount;
  const masteredRate =
    totalMistakes > 0 ? Math.round((masteredMistakes / totalMistakes) * 100) : 0;

  const latestReflection = reflections[0];
  const masteredNodes = knowledgeNodes.filter((n) => n.status === 'mastered').length;

  return (
    <section
      aria-label="核心数据看板"
      className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4"
    >
      {/* 1. 累计收录错题 */}
      <div className="card-pop bg-white rounded-3xl p-4 sm:p-5 border-2 border-card-border border-b-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-slate-500">累计收录错题</span>
          <span className="w-9 h-9 rounded-2xl bg-brand-light text-brand-dark inline-flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </span>
        </div>
        <div className="text-2xl sm:text-3xl font-black text-slate-800 mt-2">
          {totalMistakes}
          <span className="text-xs font-bold text-slate-400 ml-1">题</span>
        </div>
        <div className="text-[11px] font-bold text-brand-dark mt-1">
          今日到期 {queueStats.dueTodayCount} 题 · 待复习 {pendingMistakes} 题
        </div>
      </div>

      {/* 2. 已核销（Cleared）掌握率 */}
      <div className="card-pop bg-white rounded-3xl p-4 sm:p-5 border-2 border-card-border border-b-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-slate-500">已核销率（Cleared）</span>
          <span className="w-9 h-9 rounded-2xl bg-mastered-light text-mastered-dark inline-flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </span>
        </div>
        <div className="flex items-baseline gap-2 mt-2">
          <span className="text-2xl sm:text-3xl font-black text-mastered-dark">
            {masteredRate}%
          </span>
          <span className="text-xs font-extrabold text-slate-400">
            {masteredMistakes} / {totalMistakes}
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-mastered-light overflow-hidden mt-2">
          <div
            className="h-full rounded-full bg-mastered transition-all duration-500"
            style={{ width: `${masteredRate}%` }}
          />
        </div>
      </div>

      {/* 3. 思考杂说沉淀数 */}
      <div className="card-pop bg-white rounded-3xl p-4 sm:p-5 border-2 border-card-border border-b-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-slate-500">思考杂说沉淀</span>
          <span className="w-9 h-9 rounded-2xl bg-advanced-light text-advanced-dark inline-flex items-center justify-center shrink-0">
            <MessageSquareText className="w-4 h-4" />
          </span>
        </div>
        <div className="text-2xl sm:text-3xl font-black text-advanced-dark mt-2">
          {reflections.length}
          <span className="text-xs font-bold text-slate-400 ml-1">条</span>
        </div>
        <div className="text-[11px] font-bold text-advanced-dark/80 mt-1 truncate">
          {latestReflection
            ? `最近关联：${latestReflection.linkedDimension}类`
            : '随手记录思路演变'}
        </div>
      </div>

      {/* 4. 冒险积分（智慧星） */}
      <div className="card-pop bg-white rounded-3xl p-4 sm:p-5 border-2 border-card-border border-b-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-slate-500">冒险积分（智慧星）</span>
          <span className="w-9 h-9 rounded-2xl bg-pending-light text-pending-dark inline-flex items-center justify-center shrink-0">
            <Star className="w-4 h-4 fill-pending text-pending-dark" />
          </span>
        </div>
        <div className="text-2xl sm:text-3xl font-black text-pending-dark mt-2">
          {userProfile.stars}
          <span className="text-xs font-bold text-slate-400 ml-1">星</span>
        </div>
        <div className="text-[11px] font-bold text-amber-800/80 mt-1">
          已点亮 {masteredNodes} / {knowledgeNodes.length} 个知识点
        </div>
      </div>
    </section>
  );
}
