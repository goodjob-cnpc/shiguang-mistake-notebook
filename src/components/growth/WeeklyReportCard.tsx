import { useState } from 'react';
import { FileBarChart2, Flame, Send, Sparkles } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  buildWeeklyParentReport,
  formatWeeklyReportText,
  formatWeeklyReportTitle,
} from '../../services/weeklyReport';
import { pushWeeklyReportToFeishu } from '../../services/authCloudApi';
import { TactileButton } from '../ui/TactileButton';
import { WeeklyReportModal } from './WeeklyReportModal';

export function WeeklyReportCard() {
  const userProfile = useAppStore((s) => s.userProfile);
  const authUser = useAppStore((s) => s.authUser);
  const mistakes = useAppStore((s) => s.mistakes);
  const reflections = useAppStore((s) => s.reflections);
  const quizRecords = useAppStore((s) => s.quizRecords);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const cloudToken = useAppStore((s) => s.aiConfig.cloudSessionToken);
  const pushToast = useAppStore((s) => s.pushToast);

  const [modalOpen, setModalOpen] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [lastPushedAt, setLastPushedAt] = useState<string | null>(null);

  const report = buildWeeklyParentReport({
    userProfile,
    mistakes,
    reflections,
    quizRecords,
    knowledgeNodes,
    periodDays: 7,
  });

  const isFeishuBound = Boolean(authUser?.feishuBound);
  const topHotspot = report.hotspotDimensions[0] ?? null;

  const formatTimeLabel = (ts: number) => {
    const dt = new Date(ts);
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  };

  const handleQuickPush = async () => {
    if (!cloudToken) {
      pushToast('请先登录账号后再推送到专属飞书群', 'warning');
      return;
    }
    if (!isFeishuBound) {
      pushToast('当前账号尚未绑定专属飞书收集群，已为你打开周报预览（支持复制/打印）', 'warning');
      setModalOpen(true);
      return;
    }
    setPushing(true);
    try {
      const res = await pushWeeklyReportToFeishu(cloudToken, {
        title: formatWeeklyReportTitle(report),
        text: formatWeeklyReportText(report),
      });
      setLastPushedAt(formatTimeLabel(res.sentAt));
      pushToast('本周家长周报已推送至该学生专属飞书群！', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '推送家长周报失败，请稍后重试', 'danger');
    } finally {
      setPushing(false);
    }
  };

  return (
    <>
      <section
        aria-label="家长周报概览"
        className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-brand/35 border-b-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-2.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-10 h-10 rounded-2xl bg-brand-light border-2 border-brand/30 text-brand-dark inline-flex items-center justify-center shrink-0">
              <FileBarChart2 className="w-5 h-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-800 tracking-tight">
                  家长周报与飞书推送
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-brand-light text-brand-dark text-[11px] font-black">
                  近 7 天
                </span>
                {lastPushedAt && (
                  <span className="px-2 py-0.5 rounded-full bg-mastered-light text-mastered-dark text-[11px] font-black inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    已推送 {lastPushedAt}
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                {report.startDate} ~ {report.endDate} · 自动汇总错题核销率、高频错因与陪学行动清单
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center sm:text-left">
            <div className="rounded-2xl bg-brand-light/55 border border-brand/20 px-3 py-2">
              <div className="text-[11px] font-bold text-slate-500">本周新增</div>
              <div className="text-lg font-black text-brand-dark">{report.periodNewMistakes} 题</div>
            </div>
            <div className="rounded-2xl bg-mastered-light/65 border border-mastered/25 px-3 py-2">
              <div className="text-[11px] font-bold text-slate-500">本周核销</div>
              <div className="text-lg font-black text-mastered-dark">
                {report.periodClearedMistakes} 题
              </div>
            </div>
            <div className="rounded-2xl bg-canvas border border-card-border px-3 py-2">
              <div className="text-[11px] font-bold text-slate-500">累计核销率</div>
              <div className="text-lg font-black text-slate-800">{report.overallClearRate}%</div>
            </div>
            <div className="rounded-2xl bg-danger-light/55 border border-danger/20 px-3 py-2">
              <div className="text-[11px] font-bold text-slate-500">高频错因</div>
              <div className="text-sm font-black text-danger flex items-center justify-center sm:justify-start gap-1 mt-0.5 truncate">
                {topHotspot ? (
                  <>
                    <Flame className="w-3.5 h-3.5 shrink-0" />
                    <span>{topHotspot.label}</span>
                  </>
                ) : (
                  <span className="text-mastered-dark">暂无高频错因</span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <TactileButton
            variant="surface"
            size="sm"
            onClick={() => setModalOpen(true)}
            className="min-h-[42px]"
          >
            <FileBarChart2 className="w-4 h-4 text-brand-dark" />
            <span>查看家长周报</span>
          </TactileButton>
          <TactileButton
            variant="primary"
            size="sm"
            disabled={pushing}
            onClick={handleQuickPush}
            className="min-h-[42px]"
          >
            <Send className="w-4 h-4" />
            <span>{pushing ? '推送中…' : '一键推送飞书群'}</span>
          </TactileButton>
        </div>
      </section>

      <WeeklyReportModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onPushed={(sentAt) => setLastPushedAt(formatTimeLabel(sentAt))}
      />
    </>
  );
}
