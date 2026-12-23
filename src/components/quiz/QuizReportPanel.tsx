import {
  CheckCircle2,
  XCircle,
  Download,
  RefreshCw,
  Map,
  Printer,
  Lightbulb,
  Star,
} from 'lucide-react';
import type { QuizGradeReport } from '../../services/quizEngine';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';
import { XiaoSiFox } from '../mascot/XiaoSiFox';

interface QuizReportPanelProps {
  report: QuizGradeReport;
  wrongsImported: boolean;
  clearedOriginalCount?: number;
  reviewSummary?: {
    advancedCount: number;
    clearedCount: number;
    resetCount: number;
  };
  retryLabel?: string;
  secondaryActionLabel?: string;
  onImportWrongs: () => void;
  onRetry: () => void;
  onGoToMap: () => void;
  onGoToPrint: () => void;
}

export function QuizReportPanel({
  report,
  wrongsImported,
  clearedOriginalCount = 0,
  reviewSummary,
  retryLabel = '再来一局',
  secondaryActionLabel = '去周末 A4 打印卷',
  onImportWrongs,
  onRetry,
  onGoToMap,
  onGoToPrint,
}: QuizReportPanelProps) {
  const isGreat = report.score >= 80;

  return (
    <div className="space-y-5 animate-pop">
      {/* 总得分与行动卡片 */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-mastered/50 border-b-4 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b-2 border-card-border">
          <div className="flex items-center gap-4">
            <div className="w-18 h-18 rounded-3xl bg-pending-light border-2 border-pending border-b-4 flex flex-col items-center justify-center shrink-0">
              <span className="text-2xl font-black text-amber-950 leading-none">
                {report.score}
              </span>
              <span className="text-[10px] font-extrabold text-pending-dark mt-0.5">
                分
              </span>
            </div>
            <div className="space-y-1">
              <h2 className="text-lg sm:text-xl font-black text-slate-800">
                当前知识掌握度评估报告
              </h2>
              <p className="text-xs sm:text-sm font-bold text-slate-500">
                答对 <strong className="text-mastered-dark">{report.correctCount}</strong> / {report.totalCount} 题 ·
                <span className="inline-flex items-center gap-1 mx-1 text-pending-dark">
                  <Star className="w-3.5 h-3.5 fill-pending" />
                  +{report.earnedStars} 智慧星
                </span>
                · 自动点亮 <strong>{report.masteredNodeIds.length}</strong> 个知识点
              </p>
              {(clearedOriginalCount > 0 || reviewSummary) && (
                <div className="pt-0.5 flex flex-wrap items-center gap-1.5">
                  {(reviewSummary?.clearedCount ?? clearedOriginalCount) > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-mastered-light border border-mastered/30 text-mastered-dark text-xs font-black">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      连续 2 次做对 · 新核销 {reviewSummary?.clearedCount ?? clearedOriginalCount} 题
                    </span>
                  )}
                  {reviewSummary && reviewSummary.advancedCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-brand-light border border-brand/30 text-brand-dark text-xs font-black">
                      推进至下一复习间隔 {reviewSummary.advancedCount} 题
                    </span>
                  )}
                  {reviewSummary && reviewSummary.resetCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-danger-light border border-danger/30 text-danger text-xs font-black">
                      答错重回第 1 天 {reviewSummary.resetCount} 题
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {report.wrongMistakesDraft.length > 0 && (
              <TactileButton
                variant={wrongsImported ? 'surface' : 'danger'}
                size="sm"
                className="min-h-[44px]"
                disabled={wrongsImported}
                onClick={onImportWrongs}
              >
                <Download className="w-4 h-4" />
                {wrongsImported
                  ? '✓ 已收入错题本与打印队列'
                  : `一键将 ${report.wrongMistakesDraft.length} 道错题收入错题本并加入 A4 打印`}
              </TactileButton>
            )}
            <TactileButton
              variant="primary"
              size="sm"
              className="min-h-[44px]"
              onClick={onRetry}
            >
              <RefreshCw className="w-4 h-4" />
              {retryLabel}
            </TactileButton>
          </div>
        </div>

        {/* 总分进度条 + 小思狐点评 */}
        <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-mastered to-brand transition-all duration-500"
            style={{ width: `${report.score}%` }}
          />
        </div>

        <div className="rounded-2xl bg-pending-light/70 border-2 border-pending/30 p-3.5 flex items-start gap-3">
          <XiaoSiFox size={36} mood={isGreat ? 'celebrate' : 'thinking'} className="shrink-0" />
          <div className="space-y-0.5 text-xs sm:text-sm font-bold text-amber-950 leading-relaxed">
            <div className="font-black text-pending-dark">小思狐学习建议：</div>
            <p>{report.weakAdvice}</p>
          </div>
        </div>

        {/* 快捷回写核验跳转 */}
        <div className="flex flex-wrap gap-2.5">
          <TactileButton variant="surface" size="sm" onClick={onGoToMap}>
            <Map className="w-4 h-4 text-mastered-dark" />
            去知识地图看点亮
          </TactileButton>
          <TactileButton variant="surface" size="sm" onClick={onGoToPrint}>
            <Printer className="w-4 h-4 text-brand-dark" />
            {secondaryActionLabel}
          </TactileButton>
        </div>
      </section>

      {/* 分知识点掌握率看板 */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-3.5">
        <h3 className="text-sm sm:text-base font-black text-slate-800">
          分知识点掌握率（已双向回写知识地图）
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {report.nodeReports.map((nr) => {
            const passed = nr.rate === 100;
            return (
              <div
                key={nr.knowledgeNodeId ?? nr.nodeName}
                className={[
                  'rounded-2xl p-3.5 border-2 space-y-2',
                  passed
                    ? 'bg-mastered-light/60 border-mastered/30'
                    : 'bg-pending-light/60 border-pending/35',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-800 truncate">
                    {nr.nodeName}
                  </span>
                  <span
                    className={[
                      'text-[10px] font-black px-2 py-0.5 rounded-lg shrink-0',
                      passed
                        ? 'bg-mastered text-white'
                        : 'bg-pending text-amber-950',
                    ].join(' ')}
                  >
                    {passed ? '🟢 已自动点亮' : '🟠 建议巩固'}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-2 rounded-full bg-white overflow-hidden">
                    <div
                      className={[
                        'h-full rounded-full transition-all',
                        passed ? 'bg-mastered' : 'bg-pending',
                      ].join(' ')}
                      style={{ width: `${nr.rate}%` }}
                    />
                  </div>
                  <span className="text-xs font-black text-slate-700 shrink-0">
                    {nr.correct}/{nr.total} ({nr.rate}%)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 逐题复盘明细 */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-3.5">
        <h3 className="text-sm sm:text-base font-black text-slate-800">
          逐题复盘明细
        </h3>

        <div className="space-y-3">
          {report.details.map((d, idx) => (
            <div
              key={d.question.id}
              className={[
                'rounded-2xl p-4 border-2 space-y-2',
                d.isCorrect
                  ? 'bg-mastered-light/40 border-mastered/30'
                  : 'bg-danger-light/40 border-danger/30',
              ].join(' ')}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {d.isCorrect ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl bg-mastered text-white text-xs font-black">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      答对了
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl bg-danger text-white text-xs font-black">
                      <XCircle className="w-3.5 h-3.5" />
                      待巩固
                    </span>
                  )}
                  <span className="text-xs font-black text-slate-700">
                    第 {idx + 1} 题 · {d.question.knowledgeNodeName}
                  </span>
                </div>

                <span className="text-[11px] font-bold text-slate-500">
                  你的作答：{d.userDisplay}
                </span>
              </div>

              <div className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                <MathText text={d.question.questionText} />
              </div>

              <div className="rounded-xl bg-white border border-card-border p-3 text-xs space-y-1">
                <div className="font-black text-mastered-dark">
                  参考答案：<MathText text={d.question.answer} />
                </div>
                <div className="font-semibold text-slate-700 leading-relaxed">
                  解析：<MathText text={d.question.analysis} />
                </div>
                <div className="inline-flex items-start gap-1 text-pending-dark font-bold pt-0.5">
                  <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>口诀：<MathText text={d.question.mnemonic} /></span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
