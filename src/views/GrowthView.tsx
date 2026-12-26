import { useState } from 'react';
import { Grid3x3, Map } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { formatGradeDisplay } from '../types/schema';
import { GrowthTimeline } from '../components/growth/GrowthTimeline';
import { TodayReviewCard } from '../components/growth/TodayReviewCard';
import { WeeklyReportCard } from '../components/growth/WeeklyReportCard';
import { StatsOverview } from '../components/growth/StatsOverview';
import { GradeSubjectMatrix } from '../components/growth/GradeSubjectMatrix';
import { KnowledgeMap } from '../components/growth/KnowledgeMap';

export function GrowthView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const [mapTab, setMapTab] = useState<'matrix' | 'map'>('matrix');

  return (
    <div className="space-y-6 animate-fade-up">
      {/* 1. 紧凑页头 + 核心数据看板 */}
      <section className="space-y-4">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-slate-800 tracking-tight truncate">
            {userProfile.nickname}的成长档案
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
            {userProfile.name} · {formatGradeDisplay(userProfile.currentGrade)} ·「{userProfile.motto}」
          </p>
        </div>

        <StatsOverview />
      </section>

      {/* 2. 全学段横向成长时间轴 */}
      <GrowthTimeline />

      {/* 3. 年级 × 学科矩阵 / 课标知识地图 切换卡 */}
      <section className="space-y-3">
        <div className="bg-white rounded-2xl border border-card-border p-1.5 inline-flex flex-wrap items-center gap-1.5 shadow-xs">
          <button
            type="button"
            onClick={() => setMapTab('matrix')}
            className={[
              'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-black cursor-pointer transition',
              mapTab === 'matrix'
                ? 'bg-brand text-white shadow-xs'
                : 'text-slate-600 hover:bg-canvas',
            ].join(' ')}
          >
            <Grid3x3 className="w-4 h-4" />
            年级 × 学科矩阵
          </button>
          <button
            type="button"
            onClick={() => setMapTab('map')}
            className={[
              'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-black cursor-pointer transition',
              mapTab === 'map'
                ? 'bg-advanced text-white shadow-xs'
                : 'text-slate-600 hover:bg-canvas',
            ].join(' ')}
          >
            <Map className="w-4 h-4" />
            课标知识地图
          </button>
        </div>

        {mapTab === 'matrix' ? <GradeSubjectMatrix /> : <KnowledgeMap />}
      </section>

      {/* 4. 底部日常辅助区（每日复习清单与家长周报） */}
      <section className="pt-4 border-t border-card-border space-y-4">
        <div className="flex items-center gap-2 text-xs font-black text-slate-400 tracking-wide">
          <span>日常辅助 · 每日复习清单与家长周报</span>
        </div>
        <TodayReviewCard />
        <WeeklyReportCard />
      </section>
    </div>
  );
}
