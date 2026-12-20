import { useMemo, useState } from 'react';
import { Printer, Pencil } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { BLINDSPOT_BANK } from '../data/blindspotBank';
import { TactileButton } from '../components/ui/TactileButton';
import { PrintConfigPanel } from '../components/print/PrintConfigPanel';
import { A4PaperPreview } from '../components/print/A4PaperPreview';

const DEFAULT_PAPER_TITLE = '拾光 · 周末错题核销与系统检测卷';

export function PrintView() {
  const mistakes = useAppStore((s) => s.mistakes);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const selectedIds = useAppStore((s) => s.selectedPrintMistakeIds);
  const setSelectedPrintMistakeIds = useAppStore(
    (s) => s.setSelectedPrintMistakeIds,
  );
  const openProfileModal = useAppStore((s) => s.openProfileModal);
  const pushToast = useAppStore((s) => s.pushToast);

  const [paperTitle, setPaperTitle] = useState(DEFAULT_PAPER_TITLE);
  const [includeVariants, setIncludeVariants] = useState(true);
  const [includeBlindspot, setIncludeBlindspot] = useState(true);
  const [blindspotCount, setBlindspotCount] = useState(3);
  const [blindspotOffset, setBlindspotOffset] = useState(0);
  const [includeAnswers, setIncludeAnswers] = useState(true);

  const selectedMistakes = useMemo(
    () => mistakes.filter((m) => selectedIds.includes(m.id)),
    [mistakes, selectedIds],
  );

  const variantCount = useMemo(
    () => selectedMistakes.reduce((sum, m) => sum + m.variants.length, 0),
    [selectedMistakes],
  );

  // 优先从未验证知识点对应题库中抽取补盲题，支持轮换
  const blindspotPool = useMemo(() => {
    const unverifiedIds = new Set(
      knowledgeNodes
        .filter((n) => n.status === 'unverified')
        .map((n) => n.id),
    );
    const prioritized = BLINDSPOT_BANK.filter((q) =>
      unverifiedIds.has(q.knowledgeNodeId),
    );
    const rest = BLINDSPOT_BANK.filter(
      (q) => !unverifiedIds.has(q.knowledgeNodeId),
    );
    return [...prioritized, ...rest];
  }, [knowledgeNodes]);

  const activeBlindspotQuestions = useMemo(() => {
    if (!includeBlindspot || blindspotPool.length === 0) return [];
    const count = Math.min(blindspotCount, blindspotPool.length);
    const picked = [];
    for (let i = 0; i < count; i += 1) {
      picked.push(blindspotPool[(blindspotOffset + i) % blindspotPool.length]);
    }
    return picked;
  }, [includeBlindspot, blindspotPool, blindspotCount, blindspotOffset]);

  const handleShuffleBlindspot = () => {
    setBlindspotOffset((prev) => (prev + blindspotCount) % Math.max(1, blindspotPool.length));
    pushToast('已轮换一批知识底座补盲题', 'info');
  };

  const handleApplyGoldenRatio = () => {
    const pending = mistakes.filter((m) => m.status === 'pending');
    const sourceList = pending.length > 0 ? pending : mistakes;
    const picked = sourceList.slice(0, 4);
    const pickedIds = picked.map((m) => m.id);
    const pickedVariantCount = picked.reduce((sum, m) => sum + m.variants.length, 0);
    const targetBlindspot = Math.max(
      1,
      Math.min(5, Math.round((picked.length + pickedVariantCount) * 0.43)),
    );

    setSelectedPrintMistakeIds(pickedIds);
    setIncludeVariants(true);
    setIncludeBlindspot(true);
    setBlindspotCount(targetBlindspot);
    setIncludeAnswers(true);
    pushToast(
      `已生成黄金配比检测卷：原题 ${pickedIds.length} + 变式 ${pickedVariantCount} + 补盲 ${targetBlindspot}`,
      'success',
    );
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 animate-fade-up print:space-y-0">
      {/* 顶部操作栏（打印时隐藏） */}
      <section className="no-print bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            智能组卷与 A4 干净打印
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
            屏幕预览为极简省墨黑白考卷，打印时自动隐藏卡通界面并擦除全部原错解
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <TactileButton
            variant="surface"
            onClick={openProfileModal}
            className="flex-1 sm:flex-none"
          >
            <Pencil className="w-4 h-4 text-brand-dark" />
            <span>同步档案</span>
          </TactileButton>
          <TactileButton
            variant="primary"
            onClick={handlePrint}
            className="flex-1 sm:flex-none"
          >
            <Printer className="w-4 h-4" />
            <span>打印 / 导出 A4 PDF</span>
          </TactileButton>
        </div>
      </section>

      {/* 左右分栏：左配置、右 A4 实时预览；打印时仅输出右侧 A4 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start print:block">
        <div className="lg:col-span-4">
          <PrintConfigPanel
            paperTitle={paperTitle}
            onTitleChange={setPaperTitle}
            includeVariants={includeVariants}
            onToggleVariants={setIncludeVariants}
            includeBlindspot={includeBlindspot}
            onToggleBlindspot={setIncludeBlindspot}
            blindspotCount={blindspotCount}
            onChangeBlindspotCount={setBlindspotCount}
            onShuffleBlindspot={handleShuffleBlindspot}
            includeAnswers={includeAnswers}
            onToggleAnswers={setIncludeAnswers}
            onApplyGoldenRatio={handleApplyGoldenRatio}
            selectedMistakes={selectedMistakes}
            variantCount={variantCount}
            activeBlindspotCount={activeBlindspotQuestions.length}
          />
        </div>

        <div className="lg:col-span-8 print:block">
          <A4PaperPreview
            paperTitle={paperTitle}
            selectedMistakes={selectedMistakes}
            includeVariants={includeVariants}
            includeBlindspot={includeBlindspot}
            blindspotQuestions={activeBlindspotQuestions}
            includeAnswers={includeAnswers}
          />
        </div>
      </div>
    </div>
  );
}
