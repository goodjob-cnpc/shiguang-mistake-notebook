import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Flame,
  GraduationCap,
  HelpCircle,
  Loader2,
  Maximize2,
  Minimize2,
  PenTool,
  Printer,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  ALL_GRADES,
  formatGradeDisplay,
  type ExamFrequency,
  type Grade,
  type SprintKnowledgeItem,
  type SprintPointMastery,
  type SprintTerm,
  type Subject,
} from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { callGeminiJsonText } from '../../services/aiEngine';
import {
  EXAM_REGIONS,
  SPRINT_SUBJECTS,
  TEXTBOOK_EDITIONS,
  generateSprintGuide,
  getSprintGuideStats,
} from '../../services/sprintEngine';
import { MathText } from '../ui/MathText';
import { TactileButton } from '../ui/TactileButton';
import { TopicDeepDiveDrawer } from './TopicDeepDiveDrawer';
import { SprintDiagnosticPanel } from './SprintDiagnosticPanel';
import { SprintQuickSheetPanel } from './SprintQuickSheetPanel';
import { SprintDictationPanel } from './SprintDictationPanel';

export type SprintModalTab = 'guide' | 'diagnostic' | 'quicksheet' | 'dictation';

const SPRINT_TAB_LABELS: Record<SprintModalTab, string> = {
  guide: '高频考点手册',
  diagnostic: '全考点体检（每点 3 题）',
  quicksheet: '10 分钟单元快刷卷',
  dictation: '字词 / 单词听写工坊',
};

interface SprintCenterModalProps {
  open: boolean;
  onClose: () => void;
  defaultSubject?: Subject;
  initialTab?: SprintModalTab;
}

const FREQ_META: Record<
  ExamFrequency,
  { label: string; badgeClass: string; icon: typeof Flame }
> = {
  high: {
    label: '高频必考',
    badgeClass: 'bg-danger-light text-danger border-danger/35',
    icon: Flame,
  },
  medium: {
    label: '中频常考',
    badgeClass: 'bg-pending-light text-pending-dark border-pending/40',
    icon: AlertTriangle,
  },
  low: {
    label: '低频了解',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    icon: HelpCircle,
  },
};

const MASTERY_OPTIONS: Array<{
  value: SprintPointMastery;
  label: string;
  activeClass: string;
}> = [
  { value: 'mastered', label: '已牢记', activeClass: 'bg-mastered text-white border-mastered-dark' },
  { value: 'fuzzy', label: '有点模糊', activeClass: 'bg-pending text-white border-pending-dark' },
  { value: 'weak', label: '需攻克', activeClass: 'bg-danger text-white border-danger-dark' },
];

export function SprintCenterModal({
  open,
  onClose,
  defaultSubject,
  initialTab,
}: SprintCenterModalProps) {
  const userProfile = useAppStore((s) => s.userProfile);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const aiConfig = useAppStore((s) => s.aiConfig);
  const sprintGuides = useAppStore((s) => s.sprintGuides);
  const upsertSprintGuide = useAppStore((s) => s.upsertSprintGuide);
  const deleteSprintGuide = useAppStore((s) => s.deleteSprintGuide);
  const setSprintItemMastery = useAppStore((s) => s.setSprintItemMastery);
  const pushToast = useAppStore((s) => s.pushToast);

  const [grade, setGrade] = useState<Grade>(userProfile.currentGrade);
  const [term, setTerm] = useState<SprintTerm>('上学期');
  const [subject, setSubject] = useState<Subject>(defaultSubject ?? '语文');
  const [edition, setEdition] = useState<string>(TEXTBOOK_EDITIONS[0]);
  const [region, setRegion] = useState<string>(EXAM_REGIONS[0]);
  const [generating, setGenerating] = useState(false);

  const [activeGuideId, setActiveGuideId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<SprintModalTab>('guide');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showConfigForm, setShowConfigForm] = useState(() => sprintGuides.length === 0);
  const [sectionFilter, setSectionFilter] = useState<string>('全部');
  const [freqFilter, setFreqFilter] = useState<'all' | ExamFrequency>('all');
  const [masteryFilter, setMasteryFilter] = useState<'all' | SprintPointMastery>('all');
  const [deepDiveItemId, setDeepDiveItemId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab ?? 'guide');
    if (sprintGuides.length === 0) {
      setShowConfigForm(true);
    }
  }, [open, initialTab, sprintGuides.length]);

  useEffect(() => {
    if (!open) return;
    setGrade(userProfile.currentGrade);
    if (defaultSubject) setSubject(defaultSubject);
    if (sprintGuides.length > 0 && !sprintGuides.some((g) => g.id === activeGuideId)) {
      setActiveGuideId(sprintGuides[0].id);
    }
  }, [open, userProfile.currentGrade, defaultSubject, sprintGuides, activeGuideId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deepDiveItemId) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, deepDiveItemId, onClose]);

  useEffect(() => {
    if (!open) return;
    const cleanup = () => document.body.classList.remove('printing-sprint-guide');
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, [open]);

  if (!open) return null;

  const activeGuide =
    sprintGuides.find((g) => g.id === activeGuideId) ?? sprintGuides[0] ?? null;
  const stats = activeGuide ? getSprintGuideStats(activeGuide) : null;
  const filteredItems = activeGuide
    ? activeGuide.items.filter((item) => {
        if (sectionFilter !== '全部' && item.section !== sectionFilter) return false;
        if (freqFilter !== 'all' && item.frequency !== freqFilter) return false;
        if (masteryFilter !== 'all' && item.mastery !== masteryFilter) return false;
        return true;
      })
    : [];
  const activeDeepDiveItem: SprintKnowledgeItem | null =
    activeGuide && deepDiveItemId
      ? activeGuide.items.find((i) => i.id === deepDiveItemId) ?? null
      : null;

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const guide = await generateSprintGuide(
        { grade, term, subject, edition, region },
        aiConfig,
        knowledgeNodes,
        callGeminiJsonText,
      );
      const wasEmpty = !activeGuide;
      upsertSprintGuide(guide);
      setActiveGuideId(guide.id);
      if (!wasEmpty && activeTab === 'guide') {
        setActiveTab('guide');
      }
      setShowConfigForm(false);
      setSectionFilter('全部');
      setFreqFilter('all');
      setMasteryFilter('all');
      pushToast(
        guide.engineUsed === 'gemini'
          ? `已生成「${guide.title}」并同步云端`
          : '已生成离线考点复习框架（联网登录 AI 后可重新生成精编版）',
        guide.engineUsed === 'gemini' ? 'success' : 'info',
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '生成考点手册失败', 'danger');
    } finally {
      setGenerating(false);
    }
  };

  const handlePrint = () => {
    document.body.classList.add('printing-sprint-guide');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-sprint-guide');
      }, 300);
    }, 60);
  };

  return createPortal(
    <>
      <div
        id="sprint-guide-print-root"
        role="dialog"
        aria-modal="true"
        aria-label="期末冲刺复习中心"
        className={
          isFullscreen
            ? 'fixed inset-0 z-50 bg-white flex flex-col p-0'
            : 'fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto'
        }
        onClick={(e) => {
          if (!isFullscreen && e.target === e.currentTarget) onClose();
        }}
      >
        <div
          id="sprint-guide-print-panel"
          className={
            isFullscreen
              ? 'w-full h-full max-w-none max-h-none bg-white rounded-none border-0 shadow-none overflow-hidden flex flex-col'
              : 'w-full max-w-6xl bg-white rounded-3xl border-2 border-card-border shadow-2xl overflow-hidden h-[92vh] flex flex-col animate-pop'
          }
        >
          {/* 顶部标题栏（紧凑） */}
          <div className="px-4 sm:px-6 py-3 bg-gradient-to-r from-brand to-advanced text-white flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-black shrink-0">
                  <BookMarked className="w-3 h-3" />
                  考前 / 阶段冲刺复习中心
                </span>
                <h2 className="text-base sm:text-lg font-black tracking-tight truncate">
                  {activeGuide ? activeGuide.title : '教材高频考点手册 & AI 对症精讲'}
                </h2>
              </div>
            </div>
            <div className="no-print flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsFullscreen((v) => !v)}
                aria-label={isFullscreen ? '退出全屏' : '全屏显示'}
                className="h-9 px-2.5 rounded-2xl bg-white/20 hover:bg-white/30 inline-flex items-center gap-1.5 text-xs font-black cursor-pointer transition"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">{isFullscreen ? '退出全屏' : '全屏'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭冲刺复习中心"
                className="w-9 h-9 rounded-2xl bg-white/20 hover:bg-white/30 flex items-center justify-center shrink-0 cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 已保存手册切换 & 可折叠生成配置栏（打印隐藏） */}
          <div className="no-print px-4 sm:px-6 py-2.5 bg-canvas border-b border-card-border space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {sprintGuides.map((g) => {
                  const active = activeGuide?.id === g.id;
                  return (
                    <div
                      key={g.id}
                      className={[
                        'inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-black transition',
                        active
                          ? 'bg-brand text-white border-brand-dark'
                          : 'bg-white text-slate-700 border-card-border hover:border-brand/40',
                      ].join(' ')}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveGuideId(g.id);
                          setSectionFilter('全部');
                          setFreqFilter('all');
                          setMasteryFilter('all');
                        }}
                        className="cursor-pointer"
                      >
                        {formatGradeDisplay(g.grade)} · {g.subject}（{g.term}）
                      </button>
                      <button
                        type="button"
                        aria-label={`删除${g.title}`}
                        onClick={() => deleteSprintGuide(g.id)}
                        className="opacity-70 hover:opacity-100 cursor-pointer ml-0.5"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
                {sprintGuides.length === 0 && (
                  <span className="text-[11px] font-bold text-slate-500">
                    选择教材与地区生成第一份考点手册
                  </span>
                )}
              </div>
              {sprintGuides.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowConfigForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-card-border text-[11px] font-black text-slate-700 hover:border-brand/50 cursor-pointer shrink-0 transition"
                >
                  {showConfigForm ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      收起生成栏
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      + 生成新手册
                    </>
                  )}
                </button>
              )}
            </div>

            {(showConfigForm || sprintGuides.length === 0) && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
                <select
                  value={grade}
                  onChange={(e) => setGrade(e.target.value as Grade)}
                  aria-label="选择年级"
                  className="min-h-[36px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
                >
                  {ALL_GRADES.map((g) => (
                    <option key={g.grade} value={g.grade}>
                      {g.label}
                    </option>
                  ))}
                </select>
                <select
                  value={term}
                  onChange={(e) => setTerm(e.target.value as SprintTerm)}
                  aria-label="选择学期"
                  className="min-h-[36px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
                >
                  <option value="上学期">上学期</option>
                  <option value="下学期">下学期</option>
                </select>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value as Subject)}
                  aria-label="选择学科"
                  className="min-h-[36px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
                >
                  {SPRINT_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={edition}
                  onChange={(e) => setEdition(e.target.value)}
                  aria-label="选择教材版本"
                  className="min-h-[36px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
                >
                  {TEXTBOOK_EDITIONS.map((ed) => (
                    <option key={ed} value={ed}>
                      {ed}
                    </option>
                  ))}
                </select>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  aria-label="选择地区考情"
                  className="min-h-[36px] rounded-xl border border-card-border bg-white px-2.5 text-xs font-bold text-slate-800"
                >
                  {EXAM_REGIONS.map((rg) => (
                    <option key={rg} value={rg}>
                      {rg}
                    </option>
                  ))}
                </select>
                <TactileButton
                  variant="primary"
                  size="sm"
                  disabled={generating}
                  onClick={() => void handleGenerate()}
                  className="min-h-[36px]"
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{generating ? '生成中…' : '生成考点手册'}</span>
                </TactileButton>
              </div>
            )}
          </div>

          {/* 固定 4-Tab 切换栏（移出滚动区，打印隐藏） */}
          {activeGuide && (
            <div className="no-print shrink-0 bg-white border-b border-card-border px-4 sm:px-6 py-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('guide')}
                className={[
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-black border-2 cursor-pointer transition',
                  activeTab === 'guide'
                    ? 'bg-brand text-white border-brand-dark shadow-xs'
                    : 'bg-white text-slate-600 border-card-border hover:border-brand/40',
                ].join(' ')}
              >
                <BookMarked className="w-4 h-4" />
                高频考点手册
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('diagnostic')}
                className={[
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-black border-2 cursor-pointer transition',
                  activeTab === 'diagnostic'
                    ? 'bg-advanced text-white border-advanced-dark shadow-xs'
                    : 'bg-white text-slate-600 border-card-border hover:border-advanced/40',
                ].join(' ')}
              >
                <ClipboardCheck className="w-4 h-4" />
                全考点体检（每点 3 题）
                {(activeGuide.diagnosticReports?.length ?? 0) > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-[10px]">
                    {activeGuide.diagnosticReports?.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('quicksheet')}
                className={[
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-black border-2 cursor-pointer transition',
                  activeTab === 'quicksheet'
                    ? 'bg-pending text-white border-pending-dark shadow-xs'
                    : 'bg-white text-slate-600 border-card-border hover:border-pending/50',
                ].join(' ')}
              >
                <Zap className="w-4 h-4" />
                10 分钟单元快刷卷
                {(activeGuide.quickSheets?.length ?? 0) > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-[10px]">
                    {activeGuide.quickSheets?.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('dictation')}
                className={[
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-black border-2 cursor-pointer transition',
                  activeTab === 'dictation'
                    ? 'bg-mastered text-white border-mastered-dark shadow-xs'
                    : 'bg-white text-slate-600 border-card-border hover:border-mastered/50',
                ].join(' ')}
              >
                <PenTool className="w-4 h-4" />
                字词 / 单词听写工坊
                {(activeGuide.dictationSheets?.length ?? 0) > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-[10px]">
                    {activeGuide.dictationSheets?.length}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* 主内容滚动区（无外层 padding，确保子组件 sticky top-0 零缝隙贴顶） */}
          <div className="flex-1 overflow-y-auto relative">
            {!activeGuide ? (
              <div className="p-4 sm:p-6 max-w-6xl mx-auto">
                <div className="rounded-3xl bg-brand-light/45 border-2 border-dashed border-brand/30 p-10 text-center space-y-3">
                  <GraduationCap className="w-12 h-12 text-brand mx-auto" />
                  <h3 className="text-base font-black text-slate-800">
                    还没有生成高频考点复习手册
                  </h3>
                  <p className="text-xs font-semibold text-slate-500 max-w-md mx-auto leading-relaxed">
                    {activeTab !== 'guide'
                      ? `先点击上方「生成考点手册」初始化本学期教材，完成后将自动进入「${SPRINT_TAB_LABELS[activeTab]}」。`
                      : '选择上方「年级 / 学期 / 学科 / 教材版本 / 地区考情」后点击「生成考点手册」，即可生成语文六大专属板块或数学/理科高·中·低频三档导航手册，并永久云端缓存在当前账号下。'}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {activeTab === 'diagnostic' && (
                  <SprintDiagnosticPanel
                    key={`diag_${activeGuide.id}`}
                    guide={activeGuide}
                    onOpenDeepDive={(itemId) => setDeepDiveItemId(itemId)}
                  />
                )}

                {activeTab === 'quicksheet' && (
                  <div className="p-4 sm:p-6 max-w-6xl mx-auto">
                    <SprintQuickSheetPanel
                      key={`qs_${activeGuide.id}`}
                      guide={activeGuide}
                    />
                  </div>
                )}

                {activeTab === 'dictation' && (
                  <div className="p-4 sm:p-6 max-w-6xl mx-auto">
                    <SprintDictationPanel
                      key={`dict_${activeGuide.id}`}
                      guide={activeGuide}
                    />
                  </div>
                )}

                {activeTab === 'guide' && (
                  <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-4">
                    {/* 手册摘要 & 统计 */}
                <div className="rounded-2xl bg-canvas border border-card-border p-4 space-y-2.5 print-avoid-break">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-black">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-white">
                        {formatGradeDisplay(activeGuide.grade)} · {activeGuide.term}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-brand-light text-brand-dark">
                        {activeGuide.edition}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-advanced-light text-advanced-dark">
                        {activeGuide.region}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-card-border text-slate-500">
                        {activeGuide.engineUsed === 'gemini' ? 'Gemini 精编' : '本地框架'}
                      </span>
                    </div>
                    {stats && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-black">
                        <span className="text-danger">高频 {stats.highCount}</span>
                        <span className="text-pending-dark">中频 {stats.mediumCount}</span>
                        <span className="text-slate-500">低频 {stats.lowCount}</span>
                        <span className="text-mastered-dark">· 已牢记 {stats.masteredCount}/{stats.total}</span>
                      </div>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                    {activeGuide.overview}
                  </p>
                  {activeGuide.fallbackReason && (
                    <div className="no-print text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                      降级提示：{activeGuide.fallbackReason}
                    </div>
                  )}
                </div>

                {/* 筛选栏（打印隐藏） */}
                <div className="no-print space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['全部', ...activeGuide.sections].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setSectionFilter(sec)}
                        className={[
                          'px-2.5 py-1 rounded-xl text-[11px] font-black border cursor-pointer transition',
                          sectionFilter === sec
                            ? 'bg-slate-800 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-card-border hover:border-slate-400',
                        ].join(' ')}
                      >
                        {sec}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: 'all', label: '全部考频' },
                          { id: 'high', label: '高频必考' },
                          { id: 'medium', label: '中频常考' },
                          { id: 'low', label: '低频了解' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFreqFilter(opt.id)}
                          className={[
                            'px-2 py-0.5 rounded-lg text-[11px] font-black border cursor-pointer',
                            freqFilter === opt.id
                              ? 'bg-brand-light text-brand-dark border-brand/40'
                              : 'bg-white text-slate-500 border-card-border',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: 'all', label: '全部状态' },
                          { id: 'weak', label: '需攻克' },
                          { id: 'fuzzy', label: '有点模糊' },
                          { id: 'mastered', label: '已牢记' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMasteryFilter(opt.id)}
                          className={[
                            'px-2 py-0.5 rounded-lg text-[11px] font-black border cursor-pointer',
                            masteryFilter === opt.id
                              ? 'bg-mastered-light text-mastered-dark border-mastered/40'
                              : 'bg-white text-slate-500 border-card-border',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 考点卡片列表 */}
                <div className="space-y-3">
                  {filteredItems.map((item) => {
                    const freq = FREQ_META[item.frequency];
                    const FreqIcon = freq.icon;
                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl border-2 border-card-border bg-white p-4 space-y-2.5 print-avoid-break"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg text-[10px] font-black border ${freq.badgeClass}`}
                              >
                                <FreqIcon className="w-3 h-3" />
                                {freq.label}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-canvas border border-card-border text-[10px] font-bold text-slate-500">
                                {item.section}
                              </span>
                              {item.deepDive && (
                                <span className="px-2 py-0.5 rounded-lg bg-advanced-light text-advanced-dark text-[10px] font-black">
                                  已备精讲微课
                                </span>
                              )}
                            </div>
                            <h4 className="text-sm sm:text-base font-black text-slate-800">
                              <MathText text={item.title} />
                            </h4>
                          </div>

                          <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
                            {MASTERY_OPTIONS.map((opt) => {
                              const active = item.mastery === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() =>
                                    setSprintItemMastery(activeGuide.id, item.id, opt.value)
                                  }
                                  className={[
                                    'px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition',
                                    active
                                      ? opt.activeClass
                                      : 'bg-white text-slate-500 border-card-border hover:border-slate-400',
                                  ].join(' ')}
                                >
                                  {active && <CheckCircle2 className="w-2.5 h-2.5 inline mr-0.5" />}
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="text-xs sm:text-sm font-semibold text-slate-700 leading-relaxed">
                          <MathText text={item.summary} />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                          <div className="rounded-xl bg-canvas border border-card-border px-3 py-2">
                            <span className="font-black text-slate-700">常见题型：</span>
                            <span className="font-semibold text-slate-600">
                              {item.examTypes.join('、')}
                            </span>
                          </div>
                          <div className="rounded-xl bg-rose-50/75 border border-rose-200 px-3 py-2">
                            <span className="font-black text-rose-800">易错点：</span>
                            <span className="font-semibold text-rose-950/90">
                              {item.pitfalls.join('；')}
                            </span>
                          </div>
                        </div>

                        {item.extraContent && (
                          <div className="rounded-xl bg-pending-light/70 border border-pending/35 px-3 py-2 text-xs font-semibold text-amber-950 leading-relaxed">
                            <span className="font-black text-pending-dark mr-1">
                              {item.extraLabel || '重点背诵'}：
                            </span>
                            <MathText text={item.extraContent} />
                          </div>
                        )}

                        <div className="no-print flex justify-end pt-0.5">
                          <TactileButton
                            variant="advanced"
                            size="sm"
                            onClick={() => setDeepDiveItemId(item.id)}
                          >
                            <GraduationCap className="w-4 h-4" />
                            <span>
                              {item.deepDive ? '查看精讲 + 3 题' : 'AI 对症精讲 + 3 题'}
                            </span>
                          </TactileButton>
                        </div>
                      </article>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <div className="text-center py-8 text-xs font-bold text-slate-400">
                      当前筛选条件下暂无考点，请切换上方筛选按钮。
                    </div>
                  )}
                </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* 底部栏 */}
          <div className="no-print px-5 sm:px-6 py-3 bg-canvas border-t border-card-border flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-slate-500">
              生成的手册、体检报告、快刷卷与精讲微课自动按当前账号隔离并同步云端 D1
            </span>
            <div className="flex items-center gap-2">
              {activeGuide && activeTab === 'guide' && (
                <TactileButton variant="surface" size="sm" onClick={handlePrint}>
                  <Printer className="w-4 h-4" />
                  <span>打印考点手册</span>
                </TactileButton>
              )}
              <TactileButton variant="surface" size="sm" onClick={onClose}>
                关闭
              </TactileButton>
            </div>
          </div>
        </div>
      </div>

      {activeGuide && activeDeepDiveItem && (
        <TopicDeepDiveDrawer
          guide={activeGuide}
          item={activeDeepDiveItem}
          onClose={() => setDeepDiveItemId(null)}
        />
      )}
    </>,
    document.body,
  );
}
