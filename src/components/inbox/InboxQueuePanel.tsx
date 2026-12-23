import { useState } from 'react';
import {
  Sparkles,
  Trash2,
  Loader2,
  CheckCircle2,
  ArrowRight,
  MessageCircle,
  Camera,
  FileText,
  Mic,
  Smartphone,
  Bot,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  ackWeChatEndpoint,
  getActiveCloudToken,
  organizeInboxBatch,
} from '../../services/aiEngine';
import type { InboxItem } from '../../types/schema';
import { XiaoSiFox } from '../mascot/XiaoSiFox';
import { TactileButton } from '../ui/TactileButton';

function getChannelBadge(item: InboxItem) {
  if (item.sourceChannel === 'feishu_bot') {
    return {
      icon: Bot,
      cls: 'bg-brand-light text-brand-dark',
    };
  }
  if (item.sourceChannel === 'quick_capture') {
    return {
      icon: Smartphone,
      cls: 'bg-mastered-light text-mastered-dark',
    };
  }
  if (item.sourceChannel === 'wechat_agent') {
    return {
      icon: MessageCircle,
      cls: 'bg-mastered-light text-mastered-dark',
    };
  }
  if (item.kind === 'pdf') {
    return { icon: FileText, cls: 'bg-danger-light text-danger' };
  }
  if (item.kind === 'photo' || item.kind === 'screenshot') {
    return { icon: Camera, cls: 'bg-brand-light text-brand-dark' };
  }
  if (item.kind === 'voice' || item.kind === 'audio') {
    return { icon: Mic, cls: 'bg-pending-light text-pending-dark' };
  }
  return { icon: FileText, cls: 'bg-advanced-light text-advanced-dark' };
}

export function InboxQueuePanel() {
  const inboxItems = useAppStore((s) => s.inboxItems);
  const removeInboxItem = useAppStore((s) => s.removeInboxItem);
  const clearInbox = useAppStore((s) => s.clearInbox);
  const userProfile = useAppStore((s) => s.userProfile);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const aiConfig = useAppStore((s) => s.aiConfig);
  const authToken = useAppStore((s) => s.authToken);
  const commitOrganizedResults = useAppStore((s) => s.commitOrganizedResults);
  const drillDownToMistakes = useAppStore((s) => s.drillDownToMistakes);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const pushToast = useAppStore((s) => s.pushToast);

  const [organizing, setOrganizing] = useState(false);
  const lastReport = useAppStore((s) => s.lastOrganizeReport);
  const setLastOrganizeReport = useAppStore((s) => s.setLastOrganizeReport);
  const [expandedAuditKeys, setExpandedAuditKeys] = useState<Record<number, boolean>>({});

  const toggleAuditExpand = (idx: number) => {
    setExpandedAuditKeys((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleOrganizeAll = async () => {
    if (inboxItems.length === 0) return;
    setOrganizing(true);
    try {
      const processedIds = inboxItems.map((i) => i.id);
      const cloudIds = inboxItems
        .filter((i) =>
          i.sourceChannel === 'wechat_agent' ||
          i.sourceChannel === 'feishu_bot' ||
          i.sourceChannel === 'quick_capture',
        )
        .map((i) => i.id);
      const result = await organizeInboxBatch(
        inboxItems,
        { userProfile, knowledgeNodes },
        aiConfig,
      );
      commitOrganizedResults(result.mistakes, result.reflections, processedIds);
      const activeToken = authToken || getActiveCloudToken(aiConfig);
      if (aiConfig.syncEndpointUrl.trim() && activeToken && cloudIds.length > 0) {
        void ackWeChatEndpoint(
          aiConfig.syncEndpointUrl,
          activeToken,
          cloudIds,
        );
      }
      setLastOrganizeReport(result);
      pushToast(
        `整理完成！新增 ${result.mistakes.length} 道错题、${result.reflections.length} 条杂说（+${processedIds.length * 5} 智慧星）`,
        'success',
      );
    } catch (err) {
      pushToast(
        `AI 整理失败：${err instanceof Error ? err.message : '请检查 AI 设置'}`,
        'danger',
      );
    } finally {
      setOrganizing(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm sm:text-base font-black text-slate-800">
              待 AI 批量整理队列
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-pending-light text-pending-dark">
              {inboxItems.length} 条
            </span>
          </div>

          {inboxItems.length > 0 && (
            <button
              type="button"
              onClick={clearInbox}
              className="text-xs font-bold text-slate-400 hover:text-danger cursor-pointer"
            >
              清空
            </button>
          )}
        </div>

        {/* 队列列表 */}
        {inboxItems.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-card-border bg-canvas py-10 px-4 text-center space-y-2">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-pending-light border border-pending/30">
              <XiaoSiFox size={38} mood="happy" />
            </div>
            <div className="text-sm font-black text-slate-700">
              收集箱空空的，很清爽！
            </div>
            <p className="text-xs font-semibold text-slate-400 leading-relaxed">
              用手机「速传链接」拍照/传 PDF/录音，或直接拖入试卷照片到左侧区域，周末一键批量归档。
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {inboxItems.map((item) => {
              const badge = getChannelBadge(item);
              const Icon = badge.icon;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-canvas border-2 border-card-border p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={[
                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black',
                        badge.cls,
                      ].join(' ')}
                    >
                      <Icon className="w-3 h-3" />
                      {item.sourceLabel}
                    </span>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-slate-400">
                        {item.createdAt}
                      </span>
                      <button
                        type="button"
                        aria-label="删除该条"
                        onClick={() => removeInboxItem(item.id)}
                        className="text-slate-400 hover:text-danger cursor-pointer p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {item.imageDataUrl && (
                    <img
                      src={item.imageDataUrl}
                      alt="待整理原卷缩略图"
                      className="w-full max-h-36 object-contain rounded-xl border border-card-border bg-white"
                    />
                  )}

                  {item.kind === 'pdf' && (
                    <div className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-card-border px-2.5 py-1.5 text-[11px] font-black text-danger">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate max-w-[220px]">
                        {item.attachmentName || '试卷文档.pdf'}
                      </span>
                    </div>
                  )}

                  {item.kind === 'audio' && item.attachmentDataUrl && (
                    <audio
                      controls
                      preload="metadata"
                      src={item.attachmentDataUrl}
                      className="w-full h-9"
                    />
                  )}

                  <p className="text-xs font-semibold text-slate-700 leading-relaxed break-words">
                    {item.content}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {/* 触发 AI 批量整理主按钮 */}
        <div className="pt-2 border-t-2 border-card-border space-y-2">
          <div className="text-[11px] font-bold text-slate-400 text-center">
            智能批改、二次校验与错题归档已就绪
          </div>
          <TactileButton
            variant="success"
            size="lg"
            fullWidth
            disabled={inboxItems.length === 0 || organizing}
            onClick={handleOrganizeAll}
          >
            {organizing ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                小思狐正在调用 AI 批量整理...
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5" />
                AI 一键批量整理归档
              </>
            )}
          </TactileButton>
        </div>
      </section>

      {/* AI 整理战报卡片 */}
      {lastReport && (
        <section className="bg-white rounded-3xl p-5 border-2 border-mastered/40 border-b-4 space-y-3 animate-pop">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-mastered shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-sm font-black text-slate-800">
                本轮 AI 批量整理战报
              </h3>
              <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                已完成识别、自动批改与知识归类
              </p>
            </div>
          </div>

          {lastReport.fallbackReason && (
            <div className="rounded-xl bg-pending-light border border-pending/40 px-3 py-2 text-[11px] font-bold text-amber-950">
              降级提示：{lastReport.fallbackReason}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-brand-light p-2.5">
              <div className="text-lg font-black text-brand-dark">
                {lastReport.mistakes.length}
              </div>
              <div className="text-[10px] font-extrabold text-brand-dark/80">
                新增错题
              </div>
            </div>
            <div className="rounded-2xl bg-advanced-light p-2.5">
              <div className="text-lg font-black text-advanced-dark">
                {lastReport.mistakes.filter((m) => m.isAdvanced).length}
              </div>
              <div className="text-[10px] font-extrabold text-advanced-dark/80">
                超前识别
              </div>
            </div>
            <div className="rounded-2xl bg-mastered-light p-2.5">
              <div className="text-lg font-black text-mastered-dark">
                {lastReport.reflections.length}
              </div>
              <div className="text-[10px] font-extrabold text-mastered-dark/80">
                杂说沉淀
              </div>
            </div>
          </div>

          {/* 逐份试卷批改与二次校验审计报告 */}
          {lastReport.gradingAudits.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-black text-slate-700">
                <ClipboardCheck className="w-4 h-4 text-brand-dark" />
                试卷自动批改 / 二次校验报告
              </div>

              {lastReport.gradingAudits.map((audit, idx) => {
                const isExpanded = Boolean(expandedAuditKeys[idx]);
                const discrepancies = audit.questions.filter(
                  (q) =>
                    q.discrepancy === 'missed_error' ||
                    q.discrepancy === 'false_wrong',
                );
                const statusBadge =
                  audit.gradingStatus === 'graded_rechecked'
                    ? {
                        text: '已批改 · 二次校验',
                        cls: 'bg-advanced-light text-advanced-dark border-advanced/30',
                      }
                    : audit.gradingStatus === 'mixed'
                      ? {
                          text: '部分批改 · 补批校验',
                          cls: 'bg-pending-light text-pending-dark border-pending/40',
                        }
                      : {
                          text: '未批改 · AI 自动批改',
                          cls: 'bg-brand-light text-brand-dark border-brand/30',
                        };

                return (
                  <div
                    key={`${audit.itemIndex}-${idx}`}
                    className="rounded-2xl border-2 border-card-border bg-canvas p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-xs font-black text-slate-800 truncate max-w-[200px]">
                          {audit.paperTitle}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-lg bg-white border border-card-border text-[10px] font-black text-slate-600">
                          {audit.subject}
                        </span>
                      </div>
                      <span
                        className={[
                          'px-2 py-0.5 rounded-lg border text-[10px] font-black shrink-0',
                          statusBadge.cls,
                        ].join(' ')}
                      >
                        {statusBadge.text}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600">
                      <span>共核验 {audit.totalChecked} 题</span>
                      <span className="text-mastered-dark">对 {audit.correctCount}</span>
                      <span className="text-danger">错 {audit.wrongCount}</span>
                      {audit.discrepancyCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-pending-light text-pending-dark font-black text-[10px]">
                          <AlertTriangle className="w-3 h-3" />
                          批改分歧 {audit.discrepancyCount} 处
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] font-semibold text-slate-500 leading-relaxed">
                      {audit.summary}
                    </p>

                    {discrepancies.length > 0 && (
                      <div className="rounded-xl bg-pending-light/80 border border-pending/40 p-2 space-y-1">
                        {discrepancies.map((dq, di) => (
                          <div key={di} className="text-[11px] font-bold text-amber-950 leading-snug">
                            第 {dq.questionNo} 题（答 {dq.studentAnswer} / 标答 {dq.correctAnswer}）：
                            {dq.discrepancy === 'missed_error'
                              ? ' 原批改漏判为错，已自动补录错题库'
                              : ' 原批改误判为错，学生其实答对了（未入错题库）'}
                            {dq.briefReason ? ` — ${dq.briefReason}` : ''}
                          </div>
                        ))}
                      </div>
                    )}

                    {audit.questions.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => toggleAuditExpand(idx)}
                          className="text-[11px] font-black text-brand-dark inline-flex items-center gap-1 hover:underline cursor-pointer"
                        >
                          <span>
                            {isExpanded ? '收起' : '展开'}逐题核验明细（{audit.questions.length} 题）
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {isExpanded && (
                          <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-card-border bg-white">
                            <table className="w-full text-[11px] border-collapse">
                              <thead className="bg-slate-50 sticky top-0">
                                <tr className="text-left text-slate-500 font-black">
                                  <th className="py-1.5 px-2">题号</th>
                                  <th className="py-1.5 px-2">学生答</th>
                                  <th className="py-1.5 px-2">标答</th>
                                  <th className="py-1.5 px-2">结论</th>
                                </tr>
                              </thead>
                              <tbody>
                                {audit.questions.map((q, qi) => (
                                  <tr
                                    key={qi}
                                    className={
                                      q.aiVerdict === 'wrong'
                                        ? 'bg-danger-light/40 border-t border-card-border'
                                        : 'border-t border-card-border'
                                    }
                                  >
                                    <td className="py-1.5 px-2 font-black text-slate-700">
                                      {q.questionNo}
                                    </td>
                                    <td className="py-1.5 px-2 font-bold text-slate-600">
                                      {q.studentAnswer}
                                    </td>
                                    <td className="py-1.5 px-2 font-bold text-slate-700">
                                      {q.correctAnswer}
                                    </td>
                                    <td className="py-1.5 px-2 font-black">
                                      {q.aiVerdict === 'correct' ? (
                                        <span className="text-mastered-dark">✓ 正确</span>
                                      ) : q.aiVerdict === 'wrong' ? (
                                        <span className="text-danger">✗ 错误</span>
                                      ) : (
                                        <span className="text-slate-400">? 待核</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {lastReport.mistakes.some((m) => m.needsTagging) && (
              <TactileButton
                variant="warning"
                size="sm"
                className="w-full min-h-[40px]"
                onClick={() =>
                  drillDownToMistakes(
                    { status: 'needs_tagging' },
                    `待补标错题（${lastReport.mistakes.filter((m) => m.needsTagging).length} 条）`,
                  )
                }
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                去批量补标（{lastReport.mistakes.filter((m) => m.needsTagging).length} 条先归档条目）
              </TactileButton>
            )}
            <TactileButton
              variant="primary"
              size="sm"
              className="flex-1 min-h-[40px]"
              onClick={() => setActiveTab('mistakes')}
            >
              查看新入库错题
              <ArrowRight className="w-3.5 h-3.5" />
            </TactileButton>
            <TactileButton
              variant="surface"
              size="sm"
              className="flex-1 min-h-[40px]"
              onClick={() => setActiveTab('growth')}
            >
              核验成长里程
            </TactileButton>
          </div>
        </section>
      )}
    </div>
  );
}
