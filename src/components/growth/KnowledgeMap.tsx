import { useEffect, useMemo, useState } from 'react';
import {
  Map as MapIcon,
  CheckCircle2,
  Flame,
  CircleDashed,
  Search,
  RotateCcw,
  Rocket,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  ALL_GRADES,
  formatGradeDisplay,
  type Grade,
  type KnowledgeNode,
  type KnowledgeStatus,
  type KnowledgeSystem,
  type Stage,
  type Subject,
} from '../../types/schema';
import { KnowledgeNodeModal } from './KnowledgeNodeModal';

type ViewMode = Stage | '拓展专题';

const EXTENSION_TABS: Array<{ id: KnowledgeSystem; label: string; desc: string }> = [
  {
    id: '小学数学-高思',
    label: '小学数学 · 高思 7 大模块',
    desc: '参考《高思导引知识体系图》：应用题 / 计数 / 数字谜 / 数论 / 计算 / 组合 / 几何',
  },
  {
    id: '英语 KET/PET',
    label: '英语 KET/PET',
    desc: '剑桥通用英语进阶：KET 核心 / PET 进阶',
  },
  {
    id: '初中数理化',
    label: '初中数理化衔接',
    desc: '物理 / 化学 / 数学提前衔接与核心模块',
  },
  {
    id: '高中先修',
    label: '高中先修',
    desc: '高中数学 / 高中物理 / 高中化学先修视野',
  },
];

const SUBJECT_ORDER: Subject[] = [
  '数学',
  '语文',
  '英语',
  '英语 KET/PET',
  '物理',
  '化学',
  '科学',
];

const STATUS_FILTER_OPTIONS: Array<{ value: '全部' | KnowledgeStatus; label: string }> = [
  { value: '全部', label: '全部状态' },
  { value: 'unverified', label: '⚪ 未验证' },
  { value: 'need_work', label: '🟠 待攻克' },
  { value: 'mastered', label: '🟢 已掌握' },
];

export function KnowledgeMap() {
  const userProfile = useAppStore((s) => s.userProfile);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const selectedSystem = useAppStore((s) => s.selectedKnowledgeSystem);
  const setSelectedSystem = useAppStore((s) => s.setSelectedKnowledgeSystem);
  const mistakes = useAppStore((s) => s.mistakes);

  const [viewMode, setViewMode] = useState<ViewMode>(userProfile.stage);
  const [selectedGrade, setSelectedGrade] = useState<Grade>(userProfile.currentGrade);
  const [selectedSubject, setSelectedSubject] = useState<Subject | '全部'>('全部');
  const [statusFilter, setStatusFilter] = useState<'全部' | KnowledgeStatus>('全部');
  const [keyword, setKeyword] = useState('');
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);

  // 当切换账号或修改档案年级时，自动定位到当前用户的学段与年级
  useEffect(() => {
    setViewMode(userProfile.stage);
    setSelectedGrade(userProfile.currentGrade);
    setSelectedSubject('全部');
    setStatusFilter('全部');
    setKeyword('');
  }, [userProfile.id, userProfile.stage, userProfile.currentGrade]);

  const stageGrades = useMemo(
    () =>
      viewMode === '拓展专题'
        ? []
        : ALL_GRADES.filter((g) => g.stage === viewMode),
    [viewMode],
  );

  // 若切换到其他学段 Tab，默认选中该学段第一个年级（如果是用户本学段则优先选当前年级）
  const handleChangeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    setStatusFilter('全部');
    setKeyword('');
    if (mode !== '拓展专题') {
      const target =
        mode === userProfile.stage
          ? userProfile.currentGrade
          : ALL_GRADES.find((g) => g.stage === mode)?.grade ?? userProfile.currentGrade;
      setSelectedGrade(target);
      setSelectedSubject('全部');
    } else if (selectedSystem === '国家课标教材') {
      setSelectedSystem('小学数学-高思');
    }
  };

  const activeExtensionConfig =
    EXTENSION_TABS.find((t) => t.id === selectedSystem) ?? EXTENSION_TABS[0];

  // 当前视图的基础节点池（按年级 或 按拓展体系）
  const baseNodes = useMemo(() => {
    if (viewMode === '拓展专题') {
      const targetSys =
        selectedSystem === '国家课标教材' ? '小学数学-高思' : selectedSystem;
      return knowledgeNodes.filter((n) => n.system === targetSys);
    }
    return knowledgeNodes.filter((n) => n.grade === selectedGrade);
  }, [knowledgeNodes, viewMode, selectedGrade, selectedSystem]);

  // 当前年级包含的学科列表（动态出现，如小一有数学/语文/科学，初三有数物化语英）
  const availableSubjects = useMemo(() => {
    if (viewMode === '拓展专题') return [];
    const set = new Set(baseNodes.map((n) => n.subject));
    return SUBJECT_ORDER.filter((sub) => set.has(sub));
  }, [baseNodes, viewMode]);

  // 若当前选中的学科在该年级不存在，自动回落为「全部」
  useEffect(() => {
    if (
      viewMode !== '拓展专题' &&
      selectedSubject !== '全部' &&
      !availableSubjects.includes(selectedSubject)
    ) {
      setSelectedSubject('全部');
    }
  }, [viewMode, selectedSubject, availableSubjects]);

  // 再按学科 / 状态 / 关键词过滤
  const filteredBySubject = useMemo(() => {
    if (viewMode === '拓展专题' || selectedSubject === '全部') return baseNodes;
    return baseNodes.filter((n) => n.subject === selectedSubject);
  }, [baseNodes, viewMode, selectedSubject]);

  const visibleNodes = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return filteredBySubject.filter((n) => {
      if (statusFilter !== '全部' && n.status !== statusFilter) return false;
      if (kw) {
        const hay = `${n.name} ${n.module} ${n.subject} ${n.system}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [filteredBySubject, statusFilter, keyword]);

  const masteredCount = filteredBySubject.filter((n) => n.status === 'mastered').length;
  const needWorkCount = filteredBySubject.filter((n) => n.status === 'need_work').length;
  const unverifiedCount = filteredBySubject.filter((n) => n.status === 'unverified').length;
  const masteredPct =
    filteredBySubject.length > 0
      ? Math.round((masteredCount / filteredBySubject.length) * 100)
      : 0;

  const groupedModules = useMemo(() => {
    const groups = new Map<string, { label: string; subject?: Subject; items: KnowledgeNode[] }>();
    visibleNodes.forEach((node) => {
      const key =
        viewMode === '拓展专题' || selectedSubject !== '全部'
          ? node.module
          : `${node.subject}::${node.module}`;
      const label =
        viewMode === '拓展专题' || selectedSubject !== '全部'
          ? node.module
          : `${node.subject} · ${node.module}`;
      const existing = groups.get(key) ?? { label, subject: node.subject, items: [] };
      existing.items.push(node);
      groups.set(key, existing);
    });
    return Array.from(groups.entries()).map(([key, val]) => ({ key, ...val }));
  }, [visibleNodes, viewMode, selectedSubject]);

  const activeNode: KnowledgeNode | null =
    knowledgeNodes.find((n) => n.id === activeNodeId) ?? null;

  const isViewingCurrentGrade =
    viewMode === userProfile.stage && selectedGrade === userProfile.currentGrade;

  return (
    <section className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-5">
      {/* 标题与回到当前年级按钮 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-mastered-light border border-mastered/30 flex items-center justify-center shrink-0">
            <MapIcon className="w-4 h-4 text-mastered-dark" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-800 leading-tight">
              分级课标知识体系地图（年级 × 学科）
            </h2>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">
              参考国家课程标准与中小学智慧教育平台教材目录，兼容高思与 KET/PET 拓展专题
            </p>
          </div>
        </div>

        {!isViewingCurrentGrade && (
          <button
            type="button"
            onClick={() => {
              setViewMode(userProfile.stage);
              setSelectedGrade(userProfile.currentGrade);
              setSelectedSubject('全部');
              setStatusFilter('全部');
              setKeyword('');
            }}
            className="min-h-[36px] px-3 rounded-xl bg-brand-light border border-brand/30 text-brand-dark text-xs font-black inline-flex items-center gap-1.5 hover:brightness-97 cursor-pointer self-start md:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            回到当前年级（{formatGradeDisplay(userProfile.currentGrade)}）
          </button>
        )}
      </div>

      {/* 一级切换：学段 + 拓展专题 */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="学段与体系切换">
        {(['小学', '初中', '高中', '拓展专题'] as ViewMode[]).map((mode) => {
          const active = viewMode === mode;
          const label =
            mode === '拓展专题' ? '🚀 拓展专题（高思 · KET/PET）' : `${mode}课标`;
          return (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleChangeViewMode(mode)}
              className={[
                'min-h-[42px] px-4 py-2 rounded-2xl border-2 border-b-4 text-xs font-black transition cursor-pointer',
                'active:translate-y-[1px] active:border-b-2',
                active
                  ? mode === '拓展专题'
                    ? 'bg-advanced border-advanced-dark text-white'
                    : 'bg-mastered border-mastered-dark text-white'
                  : 'bg-canvas border-card-border text-slate-600 hover:bg-mastered-light/40 hover:border-mastered/40',
              ].join(' ')}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* 二级切换：年级 + 动态学科 Tabs 或 拓展专题 Tabs */}
      {viewMode !== '拓展专题' ? (
        <div className="rounded-2xl bg-canvas border-2 border-card-border p-3.5 space-y-3">
          {/* 年级选择行 */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black text-slate-400 mr-1">年级：</span>
            {stageGrades.map((g) => {
              const active = selectedGrade === g.grade;
              const isMine = g.grade === userProfile.currentGrade;
              return (
                <button
                  key={g.grade}
                  type="button"
                  onClick={() => {
                    setSelectedGrade(g.grade);
                    setSelectedSubject('全部');
                  }}
                  className={[
                    'min-h-[34px] px-3 rounded-xl border-2 text-xs font-black inline-flex items-center gap-1 transition cursor-pointer',
                    active
                      ? 'bg-brand border-brand-dark text-white'
                      : 'bg-white border-card-border text-slate-600 hover:border-brand/40',
                  ].join(' ')}
                >
                  <span>{g.short}</span>
                  {isMine && (
                    <span
                      className={[
                        'text-[10px] px-1.5 py-0.2 rounded-md font-black',
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-brand-light text-brand-dark',
                      ].join(' ')}
                    >
                      当前
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 学科动态选择行 */}
          <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-card-border">
            <span className="text-[11px] font-black text-slate-400 mr-1">学科：</span>
            <button
              type="button"
              onClick={() => setSelectedSubject('全部')}
              className={[
                'min-h-[34px] px-3 rounded-xl border-2 text-xs font-black transition cursor-pointer',
                selectedSubject === '全部'
                  ? 'bg-slate-800 border-slate-900 text-white'
                  : 'bg-white border-card-border text-slate-600 hover:border-slate-400',
              ].join(' ')}
            >
              全部学科 ({baseNodes.length})
            </button>
            {availableSubjects.map((sub) => {
              const subNodes = baseNodes.filter((n) => n.subject === sub);
              const subMastered = subNodes.filter((n) => n.status === 'mastered').length;
              const active = selectedSubject === sub;
              return (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSelectedSubject(sub)}
                  className={[
                    'min-h-[34px] px-3 rounded-xl border-2 text-xs font-black transition cursor-pointer',
                    active
                      ? 'bg-mastered border-mastered-dark text-white'
                      : 'bg-white border-card-border text-slate-600 hover:border-mastered/50',
                  ].join(' ')}
                >
                  {sub} {subMastered}/{subNodes.length}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {EXTENSION_TABS.map((tab) => {
            const active = activeExtensionConfig.id === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedSystem(tab.id)}
                className={[
                  'min-h-[38px] px-3.5 rounded-xl border-2 text-xs font-black transition cursor-pointer',
                  active
                    ? 'bg-advanced-light border-advanced text-advanced-dark'
                    : 'bg-canvas border-card-border text-slate-600 hover:border-advanced/40',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* 进度条、图例与状态/关键词微筛选 */}
      <div className="rounded-2xl bg-canvas border-2 border-card-border p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
              <span className="text-slate-700">
                {viewMode === '拓展专题'
                  ? activeExtensionConfig.desc
                  : `${formatGradeDisplay(selectedGrade)} · ${selectedSubject === '全部' ? '全学科综合进度' : selectedSubject}`}
              </span>
              <span className="text-mastered-dark font-black shrink-0">
                已掌握 {masteredCount} / {filteredBySubject.length}（{masteredPct}%）
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-200/80 overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-mastered to-emerald-400 transition-all duration-500"
                style={{ width: `${masteredPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black shrink-0">
            <span className="px-2.5 py-1 rounded-xl bg-mastered-light text-mastered-dark border border-mastered/30">
              🟢 {masteredCount}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-pending-light text-pending-dark border border-pending/30">
              🟠 {needWorkCount}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-unverified-light text-slate-600 border border-dashed border-unverified">
              ⚪ {unverifiedCount}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-card-border">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={[
                  'px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer',
                  statusFilter === opt.value
                    ? 'bg-slate-800 border-slate-900 text-white'
                    : 'bg-white border-card-border text-slate-500 hover:border-slate-400',
                ].join(' ')}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索考点或单元..."
              className="w-full min-h-[34px] pl-8 pr-3 rounded-xl border border-card-border bg-white text-xs font-bold text-slate-700 focus:outline-none focus:border-brand"
            />
          </div>
        </div>
      </div>

      {/* 分模块 / 教材单元知识点卡片网格 */}
      {groupedModules.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-card-border bg-canvas py-10 text-center text-xs font-bold text-slate-400">
          当前筛选条件下暂无匹配知识点，可以切换状态或清空搜索词
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groupedModules.map(({ key, label, items }) => {
            const modMastered = items.filter((i) => i.status === 'mastered').length;
            return (
              <div
                key={key}
                className="rounded-2xl bg-unverified-light/60 border-2 border-card-border p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-sm font-black text-slate-800">
                    {label}
                  </h3>
                  <span className="text-[11px] font-extrabold text-slate-500 bg-white px-2 py-0.5 rounded-lg border border-card-border shrink-0">
                    {modMastered} / {items.length} 已掌握
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {items.map((node) => {
                    const pendingMistakes = mistakes.filter(
                      (m) => m.knowledgeNodeId === node.id && m.status === 'pending',
                    ).length;

                    const extBadge = node.isExtension ? (
                      <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-md bg-advanced-light text-advanced-dark font-black shrink-0">
                        <Rocket className="w-2.5 h-2.5" />
                        拓展
                      </span>
                    ) : null;

                    if (node.status === 'mastered') {
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setActiveNodeId(node.id)}
                          className="min-h-[42px] px-3 py-2 rounded-2xl bg-mastered-light border-2 border-b-4 border-mastered text-mastered-dark text-xs font-extrabold inline-flex items-center gap-1.5 hover:brightness-97 active:translate-y-[1px] active:border-b-2 transition cursor-pointer text-left"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{node.name}</span>
                          {extBadge}
                        </button>
                      );
                    }

                    if (node.status === 'need_work') {
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setActiveNodeId(node.id)}
                          className="min-h-[42px] px-3 py-2 rounded-2xl bg-pending-light border-2 border-b-4 border-pending text-amber-950 text-xs font-extrabold inline-flex items-center gap-1.5 hover:brightness-97 active:translate-y-[1px] active:border-b-2 transition cursor-pointer text-left"
                        >
                          <Flame className="w-4 h-4 text-pending-dark shrink-0" />
                          <span>{node.name}</span>
                          {extBadge}
                          {pendingMistakes > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-lg bg-pending text-amber-950 font-black">
                              {pendingMistakes}题
                            </span>
                          )}
                        </button>
                      );
                    }

                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setActiveNodeId(node.id)}
                        className="min-h-[42px] px-3 py-2 rounded-2xl bg-white border-2 border-dashed border-unverified text-slate-600 text-xs font-bold inline-flex items-center gap-1.5 hover:border-advanced hover:text-advanced-dark hover:bg-advanced-light/40 transition cursor-pointer text-left"
                      >
                        <CircleDashed className="w-4 h-4 text-unverified shrink-0" />
                        <span>{node.name}</span>
                        {extBadge}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 节点快捷操作弹窗 */}
      <KnowledgeNodeModal
        node={activeNode}
        onClose={() => setActiveNodeId(null)}
      />
    </section>
  );
}
