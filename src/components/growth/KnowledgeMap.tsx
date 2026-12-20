import { useMemo, useState } from 'react';
import { Map, CheckCircle2, Flame, CircleDashed } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { KnowledgeNode, KnowledgeSystem } from '../../types/schema';
import { KnowledgeNodeModal } from './KnowledgeNodeModal';

interface SystemTabConfig {
  id: KnowledgeSystem;
  label: string;
  desc: string;
  moduleOrder?: string[];
}

const SYSTEM_TABS: SystemTabConfig[] = [
  {
    id: '小学数学-高思',
    label: '小学数学（高思 7 大模块）',
    desc: '参考《高思导引知识体系图》：应用题 / 计数 / 数字谜 / 数论 / 计算 / 组合 / 几何',
    moduleOrder: ['应用题', '计数', '数字谜', '数论', '计算', '组合', '几何'],
  },
  {
    id: '初中数理化',
    label: '初中数理化',
    desc: '提前启蒙与超前衔接：初中物理 / 初中化学 / 初中数学',
    moduleOrder: ['初中物理', '初中化学', '初中数学'],
  },
  {
    id: '英语 KET/PET',
    label: '英语 KET/PET',
    desc: '剑桥通用英语进阶：KET 核心 / PET 进阶',
    moduleOrder: ['KET 核心', 'PET 进阶'],
  },
  {
    id: '高中先修',
    label: '高中先修',
    desc: '拓宽理科视野：高中数学 / 高中物理 / 高中化学',
    moduleOrder: ['高中数学', '高中物理', '高中化学'],
  },
];

export function KnowledgeMap() {
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const selectedSystem = useAppStore((s) => s.selectedKnowledgeSystem);
  const setSelectedSystem = useAppStore((s) => s.setSelectedKnowledgeSystem);
  const mistakes = useAppStore((s) => s.mistakes);
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);

  const activeTabConfig =
    SYSTEM_TABS.find((t) => t.id === selectedSystem) ?? SYSTEM_TABS[0];

  const systemNodes = useMemo(
    () => knowledgeNodes.filter((n) => n.system === selectedSystem),
    [knowledgeNodes, selectedSystem],
  );

  const masteredCount = systemNodes.filter((n) => n.status === 'mastered').length;
  const needWorkCount = systemNodes.filter((n) => n.status === 'need_work').length;
  const unverifiedCount = systemNodes.filter((n) => n.status === 'unverified').length;
  const masteredPct =
    systemNodes.length > 0
      ? Math.round((masteredCount / systemNodes.length) * 100)
      : 0;

  const groupedModules = useMemo(() => {
    const names = Array.from(new Set(systemNodes.map((n) => n.module)));
    const order = activeTabConfig.moduleOrder ?? [];
    names.sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia === -1 && ib === -1) return 0;
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return names.map((moduleName) => ({
      moduleName,
      items: systemNodes.filter((n) => n.module === moduleName),
    }));
  }, [systemNodes, activeTabConfig]);

  const activeNode: KnowledgeNode | null =
    knowledgeNodes.find((n) => n.id === activeNodeId) ?? null;

  return (
    <section className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-5">
      {/* 标题 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-mastered-light border border-mastered/30 flex items-center justify-center shrink-0">
            <Map className="w-4 h-4 text-mastered-dark" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-800 leading-tight">
              多体系知识点点亮地图
            </h2>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">
              点击任意知识点弹出快捷菜单：手动点亮 / 跳转消灭错题 / 让 AI 出题检验
            </p>
          </div>
        </div>
      </div>

      {/* 四大底座切换 Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="知识底座切换">
        {SYSTEM_TABS.map((tab) => {
          const active = tab.id === selectedSystem;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedSystem(tab.id)}
              className={[
                'min-h-[44px] px-4 py-2 rounded-2xl border-2 border-b-4 text-xs font-black transition cursor-pointer',
                'active:translate-y-[1px] active:border-b-2',
                active
                  ? 'bg-mastered border-mastered-dark text-white'
                  : 'bg-canvas border-card-border text-slate-600 hover:bg-mastered-light/40 hover:border-mastered/40',
              ].join(' ')}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 当前底座进度条与三态图例 */}
      <div className="rounded-2xl bg-canvas border-2 border-card-border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
            <span className="text-slate-700">{activeTabConfig.desc}</span>
            <span className="text-mastered-dark font-black shrink-0">
              已掌握 {masteredCount} / {systemNodes.length}（{masteredPct}%）
            </span>
          </div>
          <div className="w-full h-3.5 rounded-full bg-slate-200/80 overflow-hidden p-0.5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-mastered to-emerald-400 transition-all duration-500"
              style={{ width: `${masteredPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-black shrink-0">
          <span className="px-2.5 py-1 rounded-xl bg-mastered-light text-mastered-dark border border-mastered/30">
            🟢 已掌握 {masteredCount}
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-pending-light text-pending-dark border border-pending/30">
            🟠 待攻克 {needWorkCount}
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-unverified-light text-slate-600 border border-dashed border-unverified">
            ⚪ 未验证 {unverifiedCount}
          </span>
        </div>
      </div>

      {/* 分模块知识点卡片网格 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {groupedModules.map(({ moduleName, items }) => {
          const modMastered = items.filter((i) => i.status === 'mastered').length;
          return (
            <div
              key={moduleName}
              className="rounded-2xl bg-unverified-light/60 border-2 border-card-border p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-black text-slate-800">
                  {moduleName}
                </h3>
                <span className="text-[11px] font-extrabold text-slate-500 bg-white px-2 py-0.5 rounded-lg border border-card-border">
                  {modMastered} / {items.length} 已掌握
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {items.map((node) => {
                  const pendingMistakes = mistakes.filter(
                    (m) => m.knowledgeNodeId === node.id && m.status === 'pending',
                  ).length;

                  if (node.status === 'mastered') {
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setActiveNodeId(node.id)}
                        className="min-h-[44px] px-3 py-2 rounded-2xl bg-mastered-light border-2 border-b-4 border-mastered text-mastered-dark text-xs font-extrabold inline-flex items-center gap-1.5 hover:brightness-97 active:translate-y-[1px] active:border-b-2 transition cursor-pointer text-left"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{node.name}</span>
                      </button>
                    );
                  }

                  if (node.status === 'need_work') {
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setActiveNodeId(node.id)}
                        className="min-h-[44px] px-3 py-2 rounded-2xl bg-pending-light border-2 border-b-4 border-pending text-amber-950 text-xs font-extrabold inline-flex items-center gap-1.5 hover:brightness-97 active:translate-y-[1px] active:border-b-2 transition cursor-pointer text-left"
                      >
                        <Flame className="w-4 h-4 text-pending-dark shrink-0" />
                        <span>{node.name}</span>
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
                      className="min-h-[44px] px-3 py-2 rounded-2xl bg-white border-2 border-dashed border-unverified text-slate-600 text-xs font-bold inline-flex items-center gap-1.5 hover:border-advanced hover:text-advanced-dark hover:bg-advanced-light/40 transition cursor-pointer text-left"
                    >
                      <CircleDashed className="w-4 h-4 text-unverified shrink-0" />
                      <span>{node.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* 节点快捷操作弹窗 */}
      <KnowledgeNodeModal
        node={activeNode}
        onClose={() => setActiveNodeId(null)}
      />
    </section>
  );
}
