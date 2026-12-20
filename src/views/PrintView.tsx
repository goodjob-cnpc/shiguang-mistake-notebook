import { useMemo, useState } from 'react';
import { Printer, PlayCircle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { BLINDSPOT_BANK } from '../data/blindspotBank';
import type { QuizQuestion } from '../types/schema';
import {
  gradeQuizSubmission,
  type QuizAnswerValue,
  type QuizGradeReport,
} from '../services/quizEngine';
import {
  buildPaperQuiz,
  normalizePaperWrongDrafts,
  type PaperQuestionOrigin,
} from '../services/paperQuizAdapter';
import { TactileButton } from '../components/ui/TactileButton';
import { PrintConfigPanel } from '../components/print/PrintConfigPanel';
import { A4PaperPreview } from '../components/print/A4PaperPreview';
import { QuizActivePanel } from '../components/quiz/QuizActivePanel';
import { QuizReportPanel } from '../components/quiz/QuizReportPanel';

const DEFAULT_PAPER_TITLE = '拾光 · 周末错题核销与系统检测卷';

type PrintViewMode = 'preview' | 'active' | 'report';

function getTodayDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function PrintView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const mistakes = useAppStore((s) => s.mistakes);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const selectedIds = useAppStore((s) => s.selectedPrintMistakeIds);
  const setSelectedPrintMistakeIds = useAppStore(
    (s) => s.setSelectedPrintMistakeIds,
  );
  const toggleMistakeStatus = useAppStore((s) => s.toggleMistakeStatus);
  const commitQuizResult = useAppStore((s) => s.commitQuizResult);
  const importQuizWrongsToMistakes = useAppStore(
    (s) => s.importQuizWrongsToMistakes,
  );
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const pushToast = useAppStore((s) => s.pushToast);

  const [paperTitle, setPaperTitle] = useState(DEFAULT_PAPER_TITLE);
  const [includeVariants, setIncludeVariants] = useState(true);
  const [includeBlindspot, setIncludeBlindspot] = useState(true);
  const [blindspotCount, setBlindspotCount] = useState(3);
  const [blindspotOffset, setBlindspotOffset] = useState(0);
  const [includeAnswers, setIncludeAnswers] = useState(true);

  const [mode, setMode] = useState<PrintViewMode>('preview');
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [originMap, setOriginMap] = useState<Record<string, PaperQuestionOrigin>>({});
  const [answers, setAnswers] = useState<Record<string, QuizAnswerValue>>({});
  const [report, setReport] = useState<QuizGradeReport | null>(null);
  const [wrongsImported, setWrongsImported] = useState(false);
  const [clearedCount, setClearedCount] = useState(0);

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

  const totalPaperQuestionCount =
    selectedMistakes.length +
    (includeVariants ? variantCount : 0) +
    activeBlindspotQuestions.length;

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

  const handleStartOnlineQuiz = () => {
    const { questions, originMap: nextOriginMap } = buildPaperQuiz({
      selectedMistakes,
      includeVariants,
      blindspotQuestions: activeBlindspotQuestions,
      knowledgeNodes,
    });
    if (questions.length === 0) {
      pushToast('当前试卷暂无题目，请先勾选错题或开启底座补盲题', 'warning');
      return;
    }
    setQuizQuestions(questions);
    setOriginMap(nextOriginMap);
    setAnswers({});
    setReport(null);
    setWrongsImported(false);
    setClearedCount(0);
    setMode('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleChangeAnswer = (questionId: string, next: QuizAnswerValue) => {
    setAnswers((prev) => ({ ...prev, [questionId]: next }));
  };

  const handleSubmitOnlineQuiz = () => {
    const missingSelfEval = quizQuestions.filter(
      (q) =>
        q.type === 'self_eval' &&
        typeof answers[q.id]?.selfEvalCorrect !== 'boolean',
    );
    if (missingSelfEval.length > 0) {
      pushToast(
        `还有 ${missingSelfEval.length} 道解答思路题未完成自评，请点开解析并选择自评结果哦`,
        'warning',
      );
      return;
    }

    const rawGraded = gradeQuizSubmission(quizQuestions, answers);
    const filteredWrongDrafts = normalizePaperWrongDrafts(rawGraded, originMap);
    const finalReport: QuizGradeReport = {
      ...rawGraded,
      wrongMistakesDraft: filteredWrongDrafts,
    };

    // 自动核销答对且仍为待攻克的原错题（避免重复触发）
    const clearedOriginalIds = new Set<string>();
    rawGraded.details.forEach((d) => {
      if (!d.isCorrect) return;
      const origin = originMap[d.question.id];
      if (origin?.section !== 'original' || !origin.sourceMistakeId) return;
      if (clearedOriginalIds.has(origin.sourceMistakeId)) return;
      const targetMistake = mistakes.find((m) => m.id === origin.sourceMistakeId);
      if (targetMistake && targetMistake.status === 'pending') {
        clearedOriginalIds.add(origin.sourceMistakeId);
      }
    });

    clearedOriginalIds.forEach((id) => toggleMistakeStatus(id));

    const firstMistake = selectedMistakes[0];
    const firstQuestion = quizQuestions[0];
    commitQuizResult(
      {
        id: `q_paper_${Date.now()}`,
        targetGrade:
          firstMistake?.grade ?? firstQuestion?.grade ?? userProfile.currentGrade,
        subject: firstMistake?.subject ?? firstQuestion?.subject ?? '数学',
        score: finalReport.score,
        masteredNodeIds: finalReport.masteredNodeIds,
        wrongQuestionIds: finalReport.wrongMistakesDraft.map((m) => m.id),
        summary: `组卷在线核销：${finalReport.summary}`,
        createdAt: getTodayDate(),
      },
      finalReport.masteredNodeIds,
      finalReport.wrongNodeIds,
      finalReport.earnedStars,
    );

    setClearedCount(clearedOriginalIds.size);
    setReport(finalReport);
    setMode('report');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const clearedTip =
      clearedOriginalIds.size > 0
        ? `，已自动核销 ${clearedOriginalIds.size} 道原错题`
        : '';
    pushToast(
      `本卷批改完成！得分 ${finalReport.score} 分，+${finalReport.earnedStars} 智慧星${clearedTip}`,
      'success',
    );
  };

  const handleImportWrongs = () => {
    if (!report || wrongsImported) return;
    importQuizWrongsToMistakes(report.wrongMistakesDraft);
    setWrongsImported(true);
  };

  if (mode === 'active') {
    return (
      <div className="space-y-6 animate-fade-up">
        <QuizActivePanel
          title={paperTitle}
          engineLabel="智能组卷 · 在线作答"
          questions={quizQuestions}
          answers={answers}
          onChangeAnswer={handleChangeAnswer}
          onSubmit={handleSubmitOnlineQuiz}
          onExit={() => setMode('preview')}
        />
      </div>
    );
  }

  if (mode === 'report' && report) {
    return (
      <div className="space-y-6 animate-fade-up">
        <QuizReportPanel
          report={report}
          wrongsImported={wrongsImported}
          clearedOriginalCount={clearedCount}
          retryLabel="重做本卷"
          secondaryActionLabel="返回组卷与打印预览"
          onImportWrongs={handleImportWrongs}
          onRetry={handleStartOnlineQuiz}
          onGoToMap={() => setActiveTab('growth')}
          onGoToPrint={() => setMode('preview')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up print:space-y-0">
      {/* 顶部操作栏（打印时隐藏） */}
      <section className="no-print bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
            智能组卷与 A4 干净打印
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
            支持直接在屏幕在线开始答题自动批改核销，或打印极简省墨黑白 A4 纸质卷（自动擦除原错解）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <TactileButton
            variant="advanced"
            onClick={handleStartOnlineQuiz}
            disabled={totalPaperQuestionCount === 0}
            className="flex-1 sm:flex-none"
          >
            <PlayCircle className="w-4 h-4" />
            <span>在线开始答题</span>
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
