import { Camera, Sparkles } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { formatGradeDisplay } from '../types/schema';
import { XiaoSiFox } from '../components/mascot/XiaoSiFox';
import { TactileButton } from '../components/ui/TactileButton';
import { GrowthTimeline } from '../components/growth/GrowthTimeline';
import { TodayReviewCard } from '../components/growth/TodayReviewCard';
import { WeeklyReportCard } from '../components/growth/WeeklyReportCard';
import { SprintEntryCard } from '../components/sprint/SprintEntryCard';
import { StatsOverview } from '../components/growth/StatsOverview';
import { GradeSubjectMatrix } from '../components/growth/GradeSubjectMatrix';
import { KnowledgeMap } from '../components/growth/KnowledgeMap';

export function GrowthView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* 顶部欢迎区 */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="hidden sm:flex w-14 h-14 rounded-3xl bg-pending-light border-2 border-pending border-b-4 items-center justify-center shrink-0">
            <XiaoSiFox size={42} mood="celebrate" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-slate-800 tracking-tight truncate">
              {userProfile.nickname}的学习成长里程
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
              {userProfile.name} · {formatGradeDisplay(userProfile.currentGrade)} ·「{userProfile.motto}」
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <TactileButton
            variant="surface"
            onClick={() => setActiveTab('inbox')}
            className="flex-1 sm:flex-none"
          >
            <Camera className="w-4 h-4 text-brand-dark" />
            <span>速传收集</span>
          </TactileButton>
          <TactileButton
            variant="advanced"
            onClick={() => setActiveTab('quiz')}
            className="flex-1 sm:flex-none"
          >
            <Sparkles className="w-4 h-4" />
            <span>AI 闯关检验</span>
          </TactileButton>
        </div>
      </section>

      {/* 0. 今日待复习清单（1/3/7/15天核销间隔队列） */}
      <TodayReviewCard />

      {/* 0.5 家长周报与专属飞书群推送 */}
      <WeeklyReportCard />

      {/* 0.6 期末/阶段冲刺复习中心（高频考点手册 + AI 对症精讲） */}
      <SprintEntryCard />

      {/* 1. 全学段横向成长时间轴 + 阶段成长小报 */}
      <GrowthTimeline />

      {/* 2. 核心数据看板 */}
      <StatsOverview />

      {/* 3. 年级 × 科目 成长矩阵 */}
      <GradeSubjectMatrix />

      {/* 4. 四大参考知识底座点亮地图 */}
      <KnowledgeMap />
    </div>
  );
}
