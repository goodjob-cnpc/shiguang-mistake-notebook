import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Play,
  PlusCircle,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { formatGradeDisplay, type SprintGuide, type SprintQuickSheetItem } from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { callGeminiJsonText } from '../../services/aiEngine';
import {
  ALL_UNITS_LABEL,
  convertQuickSheetItemToMistake,
  extractQuickSheetUnits,
  generateSprintQuickSheet,
} from '../../services/sprintEngine';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';

interface SprintQuickSheetPanelProps {
  guide: SprintGuide;
}

function formatTimer(totalSec: number): string {
  const m = Math.floor(Math.max(0, totalSec) / 60);
  const s = Math.max(0, totalSec) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SprintQuickSheetPanel({ guide }: SprintQuickSheetPanelProps) {
  const aiConfig = useAppStore((s) => s.aiConfig);
  const saveSprintQuickSheet = useAppStore((s) => s.saveSprintQuickSheet);
  const rateSprintQuickSheetItem = useAppStore((s) => s.rateSprintQuickSheetItem);
  const addMistakeFromSprintPractice = useAppStore((s) => s.addMistakeFromSprintPractice);
  const pushToast = useAppStore((s) => s.pushToast);

  const units = extractQuickSheetUnits(guide);
  const savedSheets = guide.quickSheets ?? [];
  const totalExcludedEssay = units[0]?.excludedEssayCount ?? 0;

  const [selectedUnit, setSelectedUnit] = useState<string>(ALL_UNITS_LABEL);
  const [activeSheetId, setActiveSheetId] = useState<string>(savedSheets[0]?.id ?? '');
  const [generating, setGenerating] = useState(false);
  const [viewMode, setViewMode] = useState<'oral' | 'print'>('oral');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});

  // 10 分钟倒计时
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    const cleanup = () => document.body.classList.remove('printing-sprint-quicksheet');
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const activeSheet =
    savedSheets.find((s) => s.id === activeSheetId) ?? savedSheets[0] ?? null;

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const sheet = await generateSprintQuickSheet(
        guide,
        selectedUnit,
        aiConfig,
        callGeminiJsonText,
      );
      saveSprintQuickSheet(guide.id, sheet);
      setActiveSheetId(sheet.id);
      setRevealedIds({});
      setAddedIds({});
      setSecondsLeft(sheet.estimatedMinutes * 60);
      setTimerRunning(false);
      pushToast(
        sheet.engineUsed === 'gemini'
          ? `已生成「${sheet.unitLabel}」10 分钟快刷卷`
          : 'AI 暂不可用，已切换离线 10 分钟快刷清单',
        sheet.engineUsed === 'gemini' ? 'success' : 'info',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '生成快刷卷失败', 'danger');
    } finally {
      setGenerating(false);
    }
  };

  const handleMarkFuzzy = (qItem: SprintQuickSheetItem) => {
    if (!activeSheet) return;
    rateSprintQuickSheetItem(guide.id, activeSheet.id, qItem.id, 'fuzzy');
    const mistake = convertQuickSheetItemToMistake(qItem, activeSheet);
    addMistakeFromSprintPractice(mistake);
    setAddedIds((prev) => ({ ...prev, [qItem.id]: true }));
  };

  const handlePrint = () => {
    document.body.classList.add('printing-sprint-quicksheet');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-sprint-quicksheet');
      }, 300);
    }, 60);
  };

  const passedCount = activeSheet
    ? activeSheet.items.filter((i) => i.selfRating === 'passed').length
    : 0;

  return (
    <div className="space-y-4">
      {/* 单元选择与生成控制 */}
      <div className="rounded-2xl bg-canvas border border-card-border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-black text-slate-800 inline-flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-pending-dark" />
            一单元一张 10 分钟快刷卷
          </h3>
          {guide.subject === '语文' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-mastered-light text-mastered-dark border border-mastered/30 text-[11px] font-black">
              <ShieldCheck className="w-3.5 h-3.5" />
              已自动排除大作文{totalExcludedEssay > 0 ? `（跳过 ${totalExcludedEssay} 项）` : ''}
            </span>
          )}
        </div>

        {guide.subject === '语文' && (
          <p className="text-[11px] font-semibold text-slate-600">
            语文 10 分钟快刷已自动排除大作文，聚焦字词 / 古诗文 / 句子 / 阅读高频要素，适合晚间口答或晨读速刷。
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {units.map((u) => {
            const active = selectedUnit === u.label;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelectedUnit(u.label)}
                className={[
                  'px-2.5 py-1 rounded-xl text-[11px] font-black border cursor-pointer transition',
                  active
                    ? 'bg-slate-800 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-card-border hover:border-brand/40',
                ].join(' ')}
              >
                {u.label}（{u.itemCount}）
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <TactileButton
            variant="primary"
            size="sm"
            disabled={generating}
            onClick={() => void handleGenerate()}
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{generating ? '生成中…' : '生成 10 分钟快刷卷'}</span>
          </TactileButton>

          {savedSheets.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {savedSheets.map((s) => {
                const active = activeSheet?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setActiveSheetId(s.id);
                      setRevealedIds({});
                      setAddedIds({});
                    }}
                    className={[
                      'px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer',
                      active
                        ? 'bg-brand-light text-brand-dark border-brand/40'
                        : 'bg-white text-slate-500 border-card-border',
                    ].join(' ')}
                  >
                    {s.unitLabel}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 空状态 */}
      {!activeSheet && (
        <div className="rounded-3xl bg-pending-light/45 border-2 border-dashed border-pending/40 p-10 text-center space-y-2">
          <Zap className="w-10 h-10 text-pending-dark mx-auto" />
          <h4 className="text-sm font-black text-slate-800">还没有生成 10 分钟快刷卷</h4>
          <p className="text-xs font-semibold text-slate-500">
            选好单元或「全册高频 10 分钟速刷」后点击生成，即可切换口答自查倒计时或黑白省墨 A4 打印。
          </p>
        </div>
      )}

      {/* 已生成快刷卷 */}
      {activeSheet && (
        <div className="space-y-3">
          {/* 模式切换与计时器 */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white border border-card-border px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('oral')}
                className={[
                  'px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition',
                  viewMode === 'oral'
                    ? 'bg-brand text-white border-brand-dark'
                    : 'bg-canvas text-slate-600 border-card-border',
                ].join(' ')}
              >
                口答自查模式
              </button>
              <button
                type="button"
                onClick={() => setViewMode('print')}
                className={[
                  'px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition',
                  viewMode === 'print'
                    ? 'bg-slate-800 text-white border-slate-900'
                    : 'bg-canvas text-slate-600 border-card-border',
                ].join(' ')}
              >
                A4 省墨打印预览
              </button>
            </div>

            {viewMode === 'oral' ? (
              <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                <span className="text-mastered-dark">
                  已过关 {passedCount}/{activeSheet.items.length}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-pending-light text-pending-dark border border-pending/35 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {formatTimer(secondsLeft)}
                </span>
                <button
                  type="button"
                  onClick={() => setTimerRunning((v) => !v)}
                  className="px-2 py-1 rounded-lg bg-white border border-card-border text-slate-700 hover:border-brand/50 cursor-pointer inline-flex items-center gap-1"
                >
                  {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {timerRunning ? '暂停' : '开始计时'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setSecondsLeft(activeSheet.estimatedMinutes * 60);
                  }}
                  aria-label="重置计时器"
                  className="p-1.5 rounded-lg bg-white border border-card-border text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <TactileButton variant="primary" size="sm" onClick={handlePrint}>
                <Printer className="w-4 h-4" />
                <span>打印 10 分钟快刷卷</span>
              </TactileButton>
            )}
          </div>

          {activeSheet.fallbackReason && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-[11px] font-semibold text-amber-900">
              降级提示：{activeSheet.fallbackReason}
            </div>
          )}

          {/* 口答自查模式 */}
          {viewMode === 'oral' && (
            <div className="space-y-2.5">
              {activeSheet.items.map((item, idx) => {
                const revealed = Boolean(revealedIds[item.id]);
                const passed = item.selfRating === 'passed';
                const fuzzy = item.selfRating === 'fuzzy';
                const added = Boolean(addedIds[item.id]);

                return (
                  <div
                    key={item.id}
                    className={[
                      'rounded-2xl border-2 p-4 space-y-2.5 transition',
                      passed
                        ? 'border-mastered/40 bg-emerald-50/35'
                        : fuzzy
                          ? 'border-pending/45 bg-amber-50/35'
                          : 'border-card-border bg-white',
                    ].join(' ')}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-black">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-white">
                          {idx + 1}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-brand-light text-brand-dark">
                          {item.type}
                        </span>
                        <span className="text-slate-400">约 {item.estMinutes} 分钟</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                        className="inline-flex items-center gap-1 text-brand-dark hover:underline cursor-pointer"
                      >
                        {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {revealed ? '收起答案' : '显示答案'}
                      </button>
                    </div>

                    <div className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                      <MathText text={item.prompt} />
                    </div>

                    {item.options && item.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs font-semibold text-slate-700">
                        {item.options.map((opt) => (
                          <div key={opt} className="rounded-lg bg-canvas border border-card-border px-2.5 py-1.5">
                            <MathText text={opt} />
                          </div>
                        ))}
                      </div>
                    )}

                    {revealed && (
                      <div className="rounded-xl bg-mastered-light/65 border border-mastered/25 p-3 text-xs font-semibold text-emerald-950 space-y-1">
                        <div>
                          <span className="font-black text-mastered-dark">参考答案：</span>
                          <MathText text={item.answer} />
                        </div>
                        {item.tip && (
                          <div className="text-[11px] font-bold text-amber-900">
                            避坑提醒：{item.tip}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          rateSprintQuickSheetItem(guide.id, activeSheet.id, item.id, 'passed')
                        }
                        className={[
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border cursor-pointer transition',
                          passed
                            ? 'bg-mastered text-white border-mastered-dark'
                            : 'bg-white text-mastered-dark border-mastered/40 hover:bg-mastered-light',
                        ].join(' ')}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        ✅ 已过关
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkFuzzy(item)}
                        className={[
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border cursor-pointer transition',
                          fuzzy || added
                            ? 'bg-pending text-white border-pending-dark'
                            : 'bg-white text-pending-dark border-pending/45 hover:bg-pending-light',
                        ].join(' ')}
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        {added ? '已标模糊并入错题本' : '⚠️ 没背熟（入错题本）'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* A4 省墨打印预览（屏幕上可视化，打印走专用黑白 portal） */}
          {viewMode === 'print' && (
            <div className="a4-paper rounded-2xl p-6 sm:p-8 text-black space-y-5">
              <QuickSheetPrintMarkup sheet={activeSheet} />
            </div>
          )}
        </div>
      )}

      {/* 专用独立 A4 打印 Portal（屏幕隐藏，打印时独显，不含个人隐私信息） */}
      {activeSheet &&
        createPortal(
          <div id="sprint-quicksheet-print-root" className="hidden bg-white text-black p-0">
            <QuickSheetPrintMarkup sheet={activeSheet} />
          </div>,
          document.body,
        )}
    </div>
  );
}

function QuickSheetPrintMarkup({
  sheet,
}: {
  sheet: NonNullable<SprintGuide['quickSheets']>[number];
}) {
  return (
    <div className="space-y-4 text-black">
      {/* 卷头（无学生姓名/学校隐私信息） */}
      <div className="border-b-2 border-black pb-3 text-center space-y-1">
        <h3 className="text-lg font-black tracking-wide">{sheet.title}</h3>
        <div className="text-xs font-semibold flex flex-wrap items-center justify-center gap-4">
          <span>{formatGradeDisplay(sheet.grade)} · {sheet.term} · {sheet.subject}</span>
          <span>建议用时：{sheet.estimatedMinutes} 分钟</span>
          <span>日期：______年____月____日</span>
          <span>得分：____ / {sheet.items.length}</span>
        </div>
        {sheet.excludedEssay && (
          <div className="text-[10px] text-slate-600">
            （本卷已自动排除大作文，聚焦基础字词 / 古诗文 / 句子 / 阅读高频要素）
          </div>
        )}
      </div>

      {/* 试题区 */}
      <ol className="space-y-4 list-none p-0 m-0">
        {sheet.items.map((item, idx) => (
          <li key={item.id} className="print-avoid-break border-b border-dashed border-slate-300 pb-3 space-y-1.5">
            <div className="text-xs font-bold leading-relaxed">
              <span className="font-black mr-1">{idx + 1}.</span>
              <span className="inline-block border border-black px-1 py-0 text-[10px] mr-1.5">
                {item.type}
              </span>
              <MathText text={item.prompt} />
            </div>
            {item.options && item.options.length > 0 && (
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 pl-5 text-xs">
                {item.options.map((opt) => (
                  <div key={opt}>
                    <MathText text={opt} />
                  </div>
                ))}
              </div>
            )}
            <div className="pt-2 space-y-3 pl-5">
              <div className="border-b border-slate-400 h-4" />
              {item.type === '默写' && <div className="border-b border-slate-400 h-4" />}
            </div>
          </li>
        ))}
      </ol>

      {/* 独立参考答案分页 */}
      <div className="print-page-break pt-4 border-t-2 border-black space-y-3">
        <div className="text-center font-black text-sm">
          参考答案与避坑提醒（{sheet.title}）
        </div>
        <ol className="space-y-2 list-none p-0 m-0 text-xs">
          {sheet.items.map((item, idx) => (
            <li key={`ans_${item.id}`} className="print-avoid-break border-b border-slate-200 pb-1.5">
              <span className="font-black mr-1">{idx + 1}.</span>
              <span className="font-bold">【{item.type}】</span>
              <MathText text={item.answer} />
              {item.tip && <span className="ml-2 text-slate-700">（提醒：{item.tip}）</span>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
