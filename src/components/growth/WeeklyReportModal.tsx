import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  FileBarChart2,
  Flame,
  MessageSquareQuote,
  Printer,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  X,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  buildWeeklyParentReport,
  formatWeeklyReportText,
  formatWeeklyReportTitle,
  type WeeklyReportPeriodDays,
} from '../../services/weeklyReport';
import { pushWeeklyReportToFeishu } from '../../services/authCloudApi';
import { resolveAccountTheme } from '../../utils/userIdentity';
import { TactileButton } from '../ui/TactileButton';

interface WeeklyReportModalProps {
  open: boolean;
  onClose: () => void;
  onPushed?: (sentAt: number) => void;
}

const PERIOD_OPTIONS: Array<{ days: WeeklyReportPeriodDays; label: string }> = [
  { days: 7, label: '近 7 天（本周）' },
  { days: 14, label: '近 14 天' },
  { days: 30, label: '近 30 天' },
];

export function WeeklyReportModal({ open, onClose, onPushed }: WeeklyReportModalProps) {
  const userProfile = useAppStore((s) => s.userProfile);
  const authUser = useAppStore((s) => s.authUser);
  const mistakes = useAppStore((s) => s.mistakes);
  const reflections = useAppStore((s) => s.reflections);
  const quizRecords = useAppStore((s) => s.quizRecords);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const cloudToken = useAppStore((s) => s.aiConfig.cloudSessionToken);
  const drillDownToMistakes = useAppStore((s) => s.drillDownToMistakes);
  const pushToast = useAppStore((s) => s.pushToast);

  const [periodDays, setPeriodDays] = useState<WeeklyReportPeriodDays>(7);
  const [showTextPreview, setShowTextPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pushing, setPushing] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const cleanup = () => document.body.classList.remove('printing-weekly-report');
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, [open]);

  if (!open) return null;

  const theme = resolveAccountTheme(authUser, userProfile);
  const report = buildWeeklyParentReport({
    userProfile,
    mistakes,
    reflections,
    quizRecords,
    knowledgeNodes,
    periodDays,
  });
  const reportTitle = formatWeeklyReportTitle(report);
  const reportText = formatWeeklyReportText(report);
  const isFeishuBound = Boolean(authUser?.feishuBound);
  const canPush = Boolean(cloudToken && isFeishuBound);
  const maxSubjectTotal = Math.max(...report.subjectStats.map((s) => s.totalCount), 1);

  const handleCopy = async () => {
    const combined = `${reportTitle}\n\n${reportText}`;
    try {
      await navigator.clipboard.writeText(combined);
      setCopied(true);
      pushToast('已复制周报文本，可直接粘贴发送', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast('当前环境不支持自动复制，请展开文本预览后手动复制', 'warning');
      setShowTextPreview(true);
    }
  };

  const handlePrint = () => {
    document.body.classList.add('printing-weekly-report');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-weekly-report');
      }, 300);
    }, 60);
  };

  const handlePush = async () => {
    if (!cloudToken) {
      pushToast('请先登录账号后再推送到飞书群', 'warning');
      return;
    }
    if (!isFeishuBound) {
      pushToast('当前账号尚未绑定专属飞书收集群，请联系主账号绑定后再推送', 'warning');
      return;
    }
    setPushing(true);
    try {
      const res = await pushWeeklyReportToFeishu(cloudToken, {
        title: reportTitle,
        text: reportText,
      });
      pushToast('家长周报已推送至该学生专属飞书群！', 'success');
      onPushed?.(res.sentAt);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '推送失败，请稍后重试', 'danger');
    } finally {
      setPushing(false);
    }
  };

  return createPortal(
    <div
      id="weekly-report-print-root"
      role="dialog"
      aria-modal="true"
      aria-label="家长周报详情"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="weekly-report-print-panel"
        className="w-full max-w-3xl bg-white rounded-3xl border-2 border-card-border shadow-2xl overflow-hidden max-h-[92vh] flex flex-col animate-pop"
      >
        {/* 头部（随学生主题配色区分） */}
        <div
          className="px-5 sm:px-6 py-4 text-white flex items-start justify-between gap-4 shrink-0"
          style={{ background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.accentDarkHex})` }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-black">
                <FileBarChart2 className="w-3.5 h-3.5" />
                家长周报
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-black">
                {theme.emblem} {theme.label}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-black">
                {report.startDate} ~ {report.endDate}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black mt-2 tracking-tight">
              {report.studentName}（{report.gradeLabel}）的复盘周报
            </h2>
            <p className="text-xs font-semibold text-white/90 mt-0.5">
              {report.school ? `${report.school} · ` : ''}昵称「{report.nickname}」 · 当前智慧星 {report.stars} 颗
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭家长周报"
            className="no-print w-9 h-9 rounded-2xl bg-white/20 hover:bg-white/30 flex items-center justify-center shrink-0 cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 周期切换栏 */}
        <div className="no-print px-5 sm:px-6 py-3 bg-canvas border-b border-card-border flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {PERIOD_OPTIONS.map((opt) => {
              const active = periodDays === opt.days;
              return (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setPeriodDays(opt.days)}
                  className={[
                    'px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer border',
                    active
                      ? 'bg-brand text-white border-brand-dark'
                      : 'bg-white text-slate-600 border-card-border hover:border-brand/40',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span
            className={[
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border',
              isFeishuBound
                ? 'bg-mastered-light text-mastered-dark border-mastered/30'
                : 'bg-amber-50 text-amber-800 border-amber-200',
            ].join(' ')}
          >
            {isFeishuBound ? '已绑定专属飞书群' : '未绑定专属飞书群'}
          </span>
        </div>

        {/* 正文滚动区 */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* 1. 六项核心指标 */}
          <section className="grid grid-cols-2 sm:grid-cols-3 gap-3 print-avoid-break">
            <div className="rounded-2xl bg-brand-light/60 border border-brand/20 p-3">
              <div className="text-[11px] font-extrabold text-brand-dark">本周期新增错题</div>
              <div className="text-2xl font-black text-slate-800 mt-0.5">
                {report.periodNewMistakes}
                <span className="text-xs font-bold text-slate-500 ml-1">题</span>
              </div>
            </div>
            <div className="rounded-2xl bg-mastered-light/70 border border-mastered/25 p-3">
              <div className="text-[11px] font-extrabold text-mastered-dark">本周期核销 (Cleared)</div>
              <div className="text-2xl font-black text-mastered-dark mt-0.5">
                {report.periodClearedMistakes}
                <span className="text-xs font-bold text-slate-500 ml-1">题</span>
              </div>
            </div>
            <div className="rounded-2xl bg-canvas border border-card-border p-3">
              <div className="text-[11px] font-extrabold text-slate-500">累计核销率</div>
              <div className="text-2xl font-black text-slate-800 mt-0.5">
                {report.overallClearRate}%
                <span className="text-[11px] font-bold text-slate-500 ml-1">
                  ({report.totalCleared}/{report.totalMistakes})
                </span>
              </div>
            </div>
            <div className="rounded-2xl bg-danger-light/60 border border-danger/20 p-3">
              <div className="text-[11px] font-extrabold text-danger-dark">今日待复习队列</div>
              <div className="text-2xl font-black text-danger mt-0.5">
                {report.dueTodayCount}
                <span className="text-xs font-bold text-slate-500 ml-1">题</span>
              </div>
            </div>
            <div className="rounded-2xl bg-advanced-light/70 border border-advanced/25 p-3">
              <div className="text-[11px] font-extrabold text-advanced-dark">本周期 AI 闯关</div>
              <div className="text-2xl font-black text-advanced-dark mt-0.5">
                {report.periodQuizCount}
                <span className="text-xs font-bold text-slate-500 ml-1">
                  {report.periodQuizAvgScore !== null ? `次 · 均${report.periodQuizAvgScore}分` : '次'}
                </span>
              </div>
            </div>
            <div className="rounded-2xl bg-pending-light/70 border border-pending/25 p-3">
              <div className="text-[11px] font-extrabold text-pending-dark">本周期学习杂说</div>
              <div className="text-2xl font-black text-pending-dark mt-0.5">
                {report.periodReflectionsCount}
                <span className="text-xs font-bold text-slate-500 ml-1">条</span>
              </div>
            </div>
          </section>

          {/* 2. 分学科分布 */}
          {report.subjectStats.length > 0 && (
            <section className="rounded-2xl border-2 border-card-border p-4 space-y-2.5 print-avoid-break">
              <h3 className="text-sm font-black text-slate-800">分学科错题分布</h3>
              <div className="space-y-2">
                {report.subjectStats.map((s) => {
                  const pct = Math.max(8, Math.round((s.totalCount / maxSubjectTotal) * 100));
                  const clearPct =
                    s.totalCount > 0 ? Math.round((s.clearedCount / s.totalCount) * 100) : 0;
                  return (
                    <div key={s.subject} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-800">{s.subject}</span>
                        <span className="text-slate-500">
                          本周期 +{s.periodNewCount} · 待攻克 {s.pendingCount} · 已核销 {s.clearedCount}（{clearPct}%）
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full flex overflow-hidden"
                          style={{ width: `${pct}%` }}
                        >
                          <div
                            className="bg-mastered h-full"
                            style={{ width: `${clearPct}%` }}
                          />
                          <div className="bg-pending h-full flex-1" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. 四维错因透视 */}
          <section className="rounded-2xl border-2 border-card-border p-4 space-y-3 print-avoid-break">
            <h3 className="text-sm font-black text-slate-800">四维错因透视</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {report.dimensionStats.map((d) => (
                <div
                  key={d.dimension}
                  className={[
                    'rounded-2xl p-3 border',
                    d.isHotspot
                      ? 'bg-danger-light/50 border-danger/35'
                      : 'bg-canvas border-card-border',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-800">{d.label}</span>
                    <div className="flex items-center gap-1.5">
                      {d.isHotspot && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-danger-light text-danger text-[10px] font-black border border-danger/30">
                          <Flame className="w-3 h-3" />
                          高频病灶
                        </span>
                      )}
                      <span className="text-[11px] font-black text-slate-600">
                        新增 {d.periodNewCount} · 待攻克 {d.pendingCount}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] font-semibold text-slate-600 mt-1.5 leading-relaxed">
                    纪律：{d.discipline}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 4. 薄弱知识点 */}
          {report.weakNodes.length > 0 && (
            <section className="rounded-2xl border-2 border-card-border p-4 space-y-2.5 print-avoid-break">
              <div className="flex items-center gap-1.5">
                <Target className="w-4 h-4 text-pending-dark" />
                <h3 className="text-sm font-black text-slate-800">待攻克薄弱知识点</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {report.weakNodes.map((node) => (
                  <button
                    key={node.nodeId}
                    type="button"
                    onClick={() => {
                      drillDownToMistakes({ keyword: node.name, status: 'pending' }, node.name);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pending-light/80 hover:bg-pending-light border border-pending/35 text-xs font-black text-amber-900 cursor-pointer transition"
                  >
                    <span>
                      {node.subject} · {node.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-lg bg-white text-[10px] text-pending-dark">
                      {node.pendingMistakeCount} 题
                    </span>
                    <ArrowRight className="w-3 h-3 no-print" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* 5. 陪学行动清单 */}
          <section className="rounded-2xl bg-mastered-light/45 border-2 border-mastered/25 p-4 space-y-2.5 print-avoid-break">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-mastered-dark" />
              <h3 className="text-sm font-black text-mastered-dark">本周陪学行动清单</h3>
            </div>
            <ol className="space-y-1.5 list-decimal list-inside text-xs font-bold text-slate-700 leading-relaxed">
              {report.parentActionItems.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ol>
          </section>

          {/* 6. 精选杂说 */}
          {report.featuredReflections.length > 0 && (
            <section className="rounded-2xl border-2 border-card-border p-4 space-y-2 print-avoid-break">
              <div className="flex items-center gap-1.5">
                <MessageSquareQuote className="w-4 h-4 text-advanced-dark" />
                <h3 className="text-sm font-black text-slate-800">同期日常杂说精选</h3>
              </div>
              <div className="space-y-2">
                {report.featuredReflections.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl bg-advanced-light/45 border border-advanced/20 px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <span className="text-[10px] font-black text-advanced-dark mr-2">
                      {r.createdAt} · {r.subject}
                    </span>
                    {r.content}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 7. 飞书推送纯文本预览（不打印） */}
          <section className="no-print rounded-2xl border border-card-border bg-canvas overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTextPreview((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-black text-slate-700 hover:bg-amber-50/60 cursor-pointer"
            >
              <span>飞书推送纯文本预览</span>
              {showTextPreview ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>
            {showTextPreview && (
              <pre className="px-4 pb-3.5 text-[11px] font-medium text-slate-700 whitespace-pre-wrap leading-relaxed border-t border-card-border pt-3 max-h-60 overflow-y-auto">
                {`${reportTitle}\n\n${reportText}`}
              </pre>
            )}
          </section>

          {!isFeishuBound && (
            <div className="no-print rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2 text-xs font-semibold text-amber-900">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                当前账号尚未绑定专属飞书收集群，可先复制文本或打印周报；绑定飞书群后即可一键推送至该学生专属群（严格隔离，绝不串群）。
              </span>
            </div>
          )}
        </div>

        {/* 底部操作栏 */}
        <div className="no-print px-5 sm:px-6 py-3.5 bg-canvas border-t border-card-border flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <TactileButton variant="surface" size="sm" onClick={handleCopy}>
            {copied ? <Check className="w-4 h-4 text-mastered-dark" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? '已复制' : '复制周报文本'}</span>
          </TactileButton>
          <TactileButton variant="surface" size="sm" onClick={handlePrint}>
            <Printer className="w-4 h-4" />
            <span>打印周报</span>
          </TactileButton>
          <TactileButton
            variant="primary"
            size="sm"
            disabled={pushing || !canPush}
            onClick={handlePush}
          >
            <Send className="w-4 h-4" />
            <span>
              {pushing
                ? '正在推送…'
                : isFeishuBound
                  ? '推送到专属飞书群'
                  : '未绑定飞书群'}
            </span>
          </TactileButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}
