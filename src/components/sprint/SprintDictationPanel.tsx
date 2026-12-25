import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Loader2,
  PenTool,
  PlusCircle,
  Printer,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatGradeDisplay,
  type DictationMode,
  type SprintDictationEntry,
  type SprintDictationSheet,
  type SprintGuide,
} from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { callGeminiMultimodalJson } from '../../services/aiEngine';
import {
  DICTATION_MODE_META,
  buildConsolidationDictationSheet,
  convertDictationEntryToMistake,
  generateDictationSheet,
  getDefaultDictationMode,
  getDictationStats,
  gradeDictationEntryOnline,
  gradeDictationPhoto,
} from '../../services/dictationEngine';
import { compressImageFile } from '../../utils/imageUtils';
import { TactileButton } from '../ui/TactileButton';

interface SprintDictationPanelProps {
  guide: SprintGuide;
}

const QUICK_UNIT_LABELS = ['第一单元', '第二单元', '第三单元', '第四单元', '全册高频字词'];

function highlightWordPrompt(prompt: string, highlightChar?: string) {
  if (!highlightChar || !prompt.includes(highlightChar)) {
    return prompt;
  }
  const idx = prompt.indexOf(highlightChar);
  return (
    <>
      {prompt.slice(0, idx)}
      <span className="underline decoration-2 underline-offset-4 font-black">
        {highlightChar}
      </span>
      {prompt.slice(idx + highlightChar.length)}
    </>
  );
}

function getTianGridCount(answer: string): number {
  const cjkLen = Array.from(answer.replace(/[\s，。、；：！？“”‘’（）()]/g, '')).length;
  return Math.max(2, Math.min(8, cjkLen || 2));
}

export function SprintDictationPanel({ guide }: SprintDictationPanelProps) {
  const aiConfig = useAppStore((s) => s.aiConfig);
  const saveSprintDictationSheet = useAppStore((s) => s.saveSprintDictationSheet);
  const deleteSprintDictationSheet = useAppStore((s) => s.deleteSprintDictationSheet);
  const updateDictationEntryVerdict = useAppStore((s) => s.updateDictationEntryVerdict);
  const addMistakesBatchFromSprint = useAppStore((s) => s.addMistakesBatchFromSprint);
  const pushToast = useAppStore((s) => s.pushToast);

  const savedSheets = guide.dictationSheets ?? [];

  const [mode, setMode] = useState<DictationMode>(() => getDefaultDictationMode(guide.subject));
  const [unitLabel, setUnitLabel] = useState<string>('第一单元');
  const [pastedText, setPastedText] = useState<string>('');
  const [tableImages, setTableImages] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [grading, setGrading] = useState(false);

  const [activeSheetId, setActiveSheetId] = useState<string>(savedSheets[0]?.id ?? '');
  const [viewMode, setViewMode] = useState<'practice' | 'print'>('practice');
  const [showAnswers, setShowAnswers] = useState<boolean>(false);
  const [draftInputs, setDraftInputs] = useState<Record<string, string>>({});

  const tableInputRef = useRef<HTMLInputElement>(null);
  const gradeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const cleanup = () => document.body.classList.remove('printing-sprint-dictation');
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const activeSheet =
    savedSheets.find((s) => s.id === activeSheetId) ?? savedSheets[0] ?? null;

  const handleUploadTableImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const room = 4 - tableImages.length;
    if (room <= 0) {
      pushToast('单次最多上传 4 页词表照片', 'info');
      return;
    }
    try {
      const picked = Array.from(files).slice(0, room);
      const compressed = await Promise.all(picked.map((f) => compressImageFile(f)));
      setTableImages((prev) => [...prev, ...compressed].slice(0, 4));
      pushToast(`已添加 ${compressed.length} 页词表照片（仅本次识别，不占云存储）`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '读取图片失败', 'danger');
    } finally {
      if (tableInputRef.current) tableInputRef.current.value = '';
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const sheet = await generateDictationSheet(
        {
          guideId: guide.id,
          grade: guide.grade,
          term: guide.term,
          subject: guide.subject,
          edition: guide.edition,
          mode,
          unitLabel: unitLabel.trim() || '第一单元',
          pastedText: pastedText.trim() || undefined,
          hasImages: tableImages.length > 0,
        },
        tableImages,
        aiConfig,
        callGeminiMultimodalJson,
      );
      saveSprintDictationSheet(guide.id, sheet);
      setActiveSheetId(sheet.id);
      setViewMode('practice');
      setShowAnswers(false);
      setDraftInputs({});
      pushToast(
        sheet.engineUsed === 'gemini'
          ? `已生成「${sheet.title}」（共 ${sheet.entries.length} 词）`
          : `已按离线规则生成听写卷（共 ${sheet.entries.length} 词）`,
        sheet.engineUsed === 'gemini' ? 'success' : 'info',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '生成听写卷失败', 'danger');
    } finally {
      setGenerating(false);
    }
  };

  const handleGradePhoto = async (files: FileList | null) => {
    if (!activeSheet || !files || files.length === 0) return;
    setGrading(true);
    try {
      const picked = Array.from(files).slice(0, 2);
      const compressed = await Promise.all(picked.map((f) => compressImageFile(f)));
      const result = await gradeDictationPhoto(
        activeSheet,
        compressed,
        aiConfig,
        callGeminiMultimodalJson,
      );
      saveSprintDictationSheet(guide.id, result.sheet);
      setViewMode('practice');
      setShowAnswers(true);
      pushToast(
        `AI 批改完成：已核对 ${result.gradedCount} 词，发现错词/待确认 ${result.wrongCount} 词`,
        result.wrongCount > 0 ? 'warning' : 'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '拍照批改失败，请尝试手工点选对/错', 'danger');
    } finally {
      setGrading(false);
      if (gradeInputRef.current) gradeInputRef.current.value = '';
    }
  };

  const handleCheckOnlineEntry = (entry: SprintDictationEntry) => {
    if (!activeSheet) return;
    const written = draftInputs[entry.id] ?? entry.studentWritten ?? '';
    const graded = gradeDictationEntryOnline(entry, written, activeSheet.mode);
    updateDictationEntryVerdict(guide.id, activeSheet.id, entry.id, {
      studentWritten: written,
      verdict: graded.verdict,
      errorNote: graded.errorNote,
    });
  };

  const handleConsolidate = () => {
    if (!activeSheet) return;
    try {
      const nextSheet = buildConsolidationDictationSheet(activeSheet);
      saveSprintDictationSheet(guide.id, nextSheet);
      setActiveSheetId(nextSheet.id);
      setShowAnswers(false);
      setDraftInputs({});
      pushToast(
        `已生成「${nextSheet.title}」（共 ${nextSheet.entries.length} 个错词）`,
        'success',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '暂无需巩固的错词', 'info');
    }
  };

  const handleImportWrongToMistakes = () => {
    if (!activeSheet) return;
    const wrongEntries = activeSheet.entries.filter(
      (e) => e.verdict === 'wrong' || e.verdict === 'uncertain',
    );
    if (wrongEntries.length === 0) {
      pushToast('当前没有标记为写错/待确认的词条', 'info');
      return;
    }
    const mistakes = wrongEntries.map((e) => convertDictationEntryToMistake(e, activeSheet));
    addMistakesBatchFromSprint(mistakes);
  };

  const handlePrint = () => {
    document.body.classList.add('printing-sprint-dictation');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-sprint-dictation');
      }, 300);
    }, 60);
  };

  const stats = activeSheet ? getDictationStats(activeSheet) : null;
  const wrongAndUncertain = stats ? stats.wrong + stats.uncertain : 0;

  // 按单元分组
  const groupedEntries: Array<{ unit: string; entries: SprintDictationEntry[] }> = [];
  if (activeSheet) {
    const map = new Map<string, SprintDictationEntry[]>();
    for (const entry of activeSheet.entries) {
      const u = entry.unit || activeSheet.unitLabel;
      const list = map.get(u) ?? [];
      list.push(entry);
      map.set(u, list);
    }
    for (const [unit, entries] of map.entries()) {
      groupedEntries.push({ unit, entries });
    }
  }

  return (
    <div className="space-y-4">
      {/* 生成配置卡 */}
      <div className="rounded-2xl bg-canvas border border-card-border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-black text-slate-800 inline-flex items-center gap-1.5">
            <PenTool className="w-4 h-4 text-brand-dark" />
            教材字词 / 单词听写工坊
          </h3>
          <span className="text-[11px] font-bold text-slate-500">
            拍课本表 / 贴词表 / AI 出卷 → 打印默写 → 拍纸批改 → 二轮巩固闭环
          </span>
        </div>

        {/* 模式选择 */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['pinyin_to_word', 'word_to_pinyin', 'cn_to_en'] as DictationMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={[
                'px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition',
                mode === m
                  ? 'bg-brand text-white border-brand-dark'
                  : 'bg-white text-slate-600 border-card-border hover:border-brand/40',
              ].join(' ')}
            >
              {DICTATION_MODE_META[m].label}
            </button>
          ))}
        </div>

        {/* 单元快捷标签 + 自定义输入 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={unitLabel}
            onChange={(e) => setUnitLabel(e.target.value)}
            aria-label="听写单元名称"
            placeholder="单元名称（如 第一单元）"
            className="min-h-[36px] rounded-xl border border-card-border bg-white px-3 text-xs font-bold text-slate-800 w-40"
          />
          {QUICK_UNIT_LABELS.map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => setUnitLabel(u)}
              className={[
                'px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer',
                unitLabel === u
                  ? 'bg-slate-800 text-white border-slate-900'
                  : 'bg-white text-slate-500 border-card-border hover:border-slate-400',
              ].join(' ')}
            >
              {u}
            </button>
          ))}
        </div>

        {/* 拍照上传 + 可选词表粘贴 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-2">
            <input
              ref={tableInputRef}
              type="file"
              accept="image/*"
              multiple
              capture="environment"
              onChange={(e) => void handleUploadTableImages(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => tableInputRef.current?.click()}
              className="w-full min-h-[76px] rounded-2xl border-2 border-dashed border-brand/40 bg-brand-light/40 hover:bg-brand-light/70 px-4 py-3 flex flex-col items-center justify-center gap-1 cursor-pointer transition"
            >
              <Camera className="w-5 h-5 text-brand-dark" />
              <span className="text-xs font-black text-brand-dark">
                拍写字表 / 识字表 / 单词表（最多 4 页）
              </span>
              <span className="text-[10px] font-semibold text-slate-500">
                照片仅用于本次 OCR 识别，不保存进云端数据库
              </span>
            </button>
            {tableImages.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {tableImages.map((src, idx) => (
                  <div key={idx} className="relative w-14 h-14 rounded-xl overflow-hidden border border-card-border">
                    <img src={src} alt={`词表页${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      aria-label={`移除第${idx + 1}页`}
                      onClick={() =>
                        setTableImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/75 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 flex flex-col">
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              rows={3}
              aria-label="粘贴词表"
              placeholder="或粘贴词表（选填，如：宽阔 笼罩 屹立 或 apple - 苹果）；留空则 AI 按教材自动精选本单元高频易错词。"
              className="w-full flex-1 rounded-2xl border border-card-border bg-white px-3 py-2 text-xs font-semibold text-slate-700 resize-none"
            />
            <div className="flex justify-end">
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
                <span>{generating ? '生成听写卷中…' : '生成听写卷'}</span>
              </TactileButton>
            </div>
          </div>
        </div>

        {/* 已保存听写卷切换 */}
        {savedSheets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-card-border/70">
            {savedSheets.map((s) => {
              const active = activeSheet?.id === s.id;
              return (
                <div
                  key={s.id}
                  className={[
                    'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-black transition',
                    active
                      ? 'bg-slate-800 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-card-border hover:border-brand/40',
                  ].join(' ')}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheetId(s.id);
                      setShowAnswers(false);
                      setDraftInputs({});
                    }}
                    className="cursor-pointer"
                  >
                    {s.unitLabel} · 第{s.round}轮 ({s.entries.length}词)
                  </button>
                  <button
                    type="button"
                    aria-label={`删除${s.title}`}
                    onClick={() => deleteSprintDictationSheet(guide.id, s.id)}
                    className="opacity-70 hover:opacity-100 cursor-pointer ml-0.5"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 空态 */}
      {!activeSheet && (
        <div className="rounded-3xl bg-brand-light/40 border-2 border-dashed border-brand/30 p-10 text-center space-y-2">
          <PenTool className="w-10 h-10 text-brand mx-auto" />
          <h4 className="text-sm font-black text-slate-800">还没有生成听写卷</h4>
          <p className="text-xs font-semibold text-slate-500">
            选择模式后拍照、粘贴词表，或直接留空点「生成听写卷」，即可得到含田字格书写区的 A4 听写纸。
          </p>
        </div>
      )}

      {/* 当前听写卷工作台 */}
      {activeSheet && stats && (
        <div className="space-y-3">
          {/* 工具栏 */}
          <div className="rounded-2xl bg-white border border-card-border p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-white">
                  第 {activeSheet.round} 轮
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-brand-light text-brand-dark">
                  {DICTATION_MODE_META[activeSheet.mode].label}
                </span>
                <span className="text-slate-700">共 {stats.total} 词</span>
                <span className="text-mastered-dark">对 {stats.correct}</span>
                <span className="text-danger">错/疑 {wrongAndUncertain}</span>
                <span className="text-slate-400">未判 {stats.ungraded}</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode('practice')}
                  className={[
                    'px-2.5 py-1 rounded-xl text-[11px] font-black border cursor-pointer',
                    viewMode === 'practice'
                      ? 'bg-brand text-white border-brand-dark'
                      : 'bg-canvas text-slate-600 border-card-border',
                  ].join(' ')}
                >
                  核对 / 批改与在线练
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('print')}
                  className={[
                    'px-2.5 py-1 rounded-xl text-[11px] font-black border cursor-pointer',
                    viewMode === 'print'
                      ? 'bg-slate-800 text-white border-slate-900'
                      : 'bg-canvas text-slate-600 border-card-border',
                  ].join(' ')}
                >
                  A4 省墨听写卷预览
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={gradeInputRef}
                type="file"
                accept="image/*"
                multiple
                capture="environment"
                onChange={(e) => void handleGradePhoto(e.target.files)}
                className="hidden"
              />
              <TactileButton
                variant="advanced"
                size="sm"
                disabled={grading}
                onClick={() => gradeInputRef.current?.click()}
              >
                {grading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                <span>{grading ? 'AI 批改中…' : '拍听写纸 AI 批改'}</span>
              </TactileButton>

              <TactileButton variant="surface" size="sm" onClick={handlePrint}>
                <Printer className="w-4 h-4" />
                <span>打印听写卷</span>
              </TactileButton>

              {viewMode === 'practice' && (
                <button
                  type="button"
                  onClick={() => setShowAnswers((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-canvas border border-card-border text-xs font-black text-slate-700 hover:border-brand/40 cursor-pointer"
                >
                  {showAnswers ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showAnswers ? '隐藏参考答案' : '显示参考答案'}
                </button>
              )}

              {wrongAndUncertain > 0 && (
                <>
                  <TactileButton variant="danger" size="sm" onClick={handleConsolidate}>
                    <Flame className="w-4 h-4" />
                    <span>生成第 {activeSheet.round + 1} 轮错词巩固卷（{wrongAndUncertain} 词）</span>
                  </TactileButton>
                  <TactileButton variant="warning" size="sm" onClick={handleImportWrongToMistakes}>
                    <PlusCircle className="w-4 h-4" />
                    <span>错词收入错题本（{wrongAndUncertain} 词）</span>
                  </TactileButton>
                </>
              )}
            </div>

            {activeSheet.fallbackReason && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
                降级提示：{activeSheet.fallbackReason}
              </div>
            )}
          </div>

          {/* 核对 / 批改与在线练视图 */}
          {viewMode === 'practice' && (
            <div className="space-y-4">
              {groupedEntries.map((group) => (
                <div key={group.unit} className="space-y-2">
                  <div className="text-xs font-black text-slate-600 px-1">
                    {group.unit}（{group.entries.length} 词）
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {group.entries.map((entry, idx) => {
                      const draft = draftInputs[entry.id] ?? entry.studentWritten ?? '';
                      const isRight = entry.verdict === 'correct';
                      const isWrong = entry.verdict === 'wrong';
                      const isUncertain = entry.verdict === 'uncertain';

                      return (
                        <div
                          key={entry.id}
                          className={[
                            'rounded-2xl border-2 p-3.5 space-y-2 transition',
                            isRight
                              ? 'border-mastered/40 bg-emerald-50/35'
                              : isWrong
                                ? 'border-danger/40 bg-rose-50/40'
                                : isUncertain
                                  ? 'border-pending/45 bg-amber-50/40'
                                  : 'border-card-border bg-white',
                          ].join(' ')}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="text-xs sm:text-sm font-black text-slate-800">
                                <span className="text-slate-400 mr-1.5">{idx + 1}.</span>
                                {highlightWordPrompt(entry.prompt, entry.highlightChar)}
                              </div>
                              {entry.hint && (
                                <div className="text-[11px] font-semibold text-slate-500">
                                  提示：{entry.hint}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label="标为写对"
                                onClick={() =>
                                  updateDictationEntryVerdict(guide.id, activeSheet.id, entry.id, {
                                    verdict: 'correct',
                                  })
                                }
                                className={[
                                  'px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer',
                                  isRight
                                    ? 'bg-mastered text-white border-mastered-dark'
                                    : 'bg-white text-mastered-dark border-mastered/40',
                                ].join(' ')}
                              >
                                <CheckCircle2 className="w-3 h-3 inline mr-0.5" />
                                对
                              </button>
                              <button
                                type="button"
                                aria-label="标为写错"
                                onClick={() =>
                                  updateDictationEntryVerdict(guide.id, activeSheet.id, entry.id, {
                                    verdict: 'wrong',
                                  })
                                }
                                className={[
                                  'px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer',
                                  isWrong
                                    ? 'bg-danger text-white border-danger-dark'
                                    : 'bg-white text-danger border-danger/40',
                                ].join(' ')}
                              >
                                <XCircle className="w-3 h-3 inline mr-0.5" />
                                错
                              </button>
                            </div>
                          </div>

                          {/* 在线自默输入 */}
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={draft}
                              onChange={(e) =>
                                setDraftInputs((prev) => ({ ...prev, [entry.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleCheckOnlineEntry(entry);
                              }}
                              placeholder={DICTATION_MODE_META[activeSheet.mode].placeholder}
                              className="flex-1 min-h-[34px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
                            />
                            <button
                              type="button"
                              onClick={() => handleCheckOnlineEntry(entry)}
                              className="min-h-[34px] px-2.5 rounded-xl bg-brand-light text-brand-dark border border-brand/30 text-[11px] font-black cursor-pointer hover:brightness-95 shrink-0"
                            >
                              核对
                            </button>
                          </div>

                          {(showAnswers || isRight || isWrong || isUncertain) && (
                            <div className="text-[11px] font-semibold space-y-0.5 pt-0.5">
                              {showAnswers && (
                                <div className="text-slate-800">
                                  <span className="font-black text-mastered-dark">标准答案：</span>
                                  {entry.answer}
                                </div>
                              )}
                              {entry.errorNote && (
                                <div className="text-danger font-bold">
                                  批改说明：{entry.errorNote}
                                </div>
                              )}
                              {entry.pitfallTip && (
                                <div className="text-amber-900">
                                  易错提醒：{entry.pitfallTip}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* A4 省墨听写卷预览 */}
          {viewMode === 'print' && (
            <div className="a4-paper rounded-2xl p-6 sm:p-8 text-black">
              <DictationPrintMarkup sheet={activeSheet} groupedEntries={groupedEntries} />
            </div>
          )}
        </div>
      )}

      {/* 专用独立 A4 打印 Portal（屏幕隐藏，打印时独显，不含个人隐私信息） */}
      {activeSheet &&
        createPortal(
          <div id="sprint-dictation-print-root" className="hidden bg-white text-black p-0">
            <DictationPrintMarkup sheet={activeSheet} groupedEntries={groupedEntries} />
          </div>,
          document.body,
        )}
    </div>
  );
}

function DictationPrintMarkup({
  sheet,
  groupedEntries,
}: {
  sheet: SprintDictationSheet;
  groupedEntries: Array<{ unit: string; entries: SprintDictationEntry[] }>;
}) {
  return (
    <div className="space-y-5 text-black">
      {/* 卷头（无学生姓名 / 学校隐私信息） */}
      <div className="border-b-2 border-black pb-3 text-center space-y-1">
        <h3 className="text-lg font-black tracking-wide">{sheet.title}</h3>
        <div className="text-xs font-semibold flex flex-wrap items-center justify-center gap-4">
          <span>
            {formatGradeDisplay(sheet.grade)} · {sheet.term} · {sheet.subject}
          </span>
          <span>第 {sheet.round} 轮听写</span>
          <span>共 {sheet.entries.length} 词</span>
          <span>日期：______年____月____日</span>
          <span>正确：____ / {sheet.entries.length}</span>
        </div>
      </div>

      {/* 按单元排布听写网格 */}
      <div className="space-y-5">
        {groupedEntries.map((group) => (
          <section key={group.unit} className="space-y-2.5">
            <h4 className="text-xs font-black border-l-4 border-black pl-2">
              {group.unit}（{group.entries.length} 词）
            </h4>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              {group.entries.map((entry, idx) => (
                <div
                  key={entry.id}
                  className="print-avoid-break space-y-1.5 border-b border-dashed border-slate-300 pb-2.5"
                >
                  <div className="text-xs font-bold leading-snug">
                    <span className="font-black mr-1">{idx + 1}.</span>
                    {sheet.mode === 'word_to_pinyin'
                      ? highlightWordPrompt(entry.prompt, entry.highlightChar)
                      : entry.prompt}
                  </div>

                  {sheet.mode === 'pinyin_to_word' ? (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {Array.from({ length: getTianGridCount(entry.answer) }).map((_, bi) => (
                        <div
                          key={bi}
                          className="w-9 h-9 border border-black relative"
                        >
                          <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-slate-300" />
                          <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-slate-300" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="pt-3 border-b border-black h-5" />
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* 独立参考答案分页 */}
      <div className="print-page-break pt-4 border-t-2 border-black space-y-3">
        <div className="text-center font-black text-sm">
          家长核对参考答案与易错提醒（{sheet.title}）
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
          {sheet.entries.map((entry, idx) => (
            <div key={`ans_${entry.id}`} className="print-avoid-break border-b border-slate-200 pb-1">
              <span className="font-black mr-1">{idx + 1}.</span>
              <span className="text-slate-600">{entry.prompt}</span>
              <span className="mx-1">→</span>
              <span className="font-black">{entry.answer}</span>
              {entry.pitfallTip && (
                <div className="text-[10px] text-slate-600 pl-4">
                  提醒：{entry.pitfallTip}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
