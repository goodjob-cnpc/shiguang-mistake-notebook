import { useEffect, useMemo, useState } from 'react';
import { Printer, PlayCircle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { BLINDSPOT_BANK } from '../data/blindspotBank';
import type { QuizQuestion } from '../types/schema';
import {
  DEFAULT_PAPER_RATIO,
  assembleSmartPaper,
  matchesPaperSubject,
  normalizeRatioTo100,
  type PaperRatioConfig,
  type PaperSubjectFilter,
} from '../services/paperAssembly';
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
  const authUser = useAppStore((s) => s.authUser);
  const userProfile = useAppStore((s) => s.userProfile);
  const mistakes = useAppStore((s) => s.mistakes);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const selectedIds = useAppStore((s) => s.selectedPrintMistakeIds);
  const pendingPrintLaunch = useAppStore((s) => s.pendingPrintLaunch);
  const clearPendingPrintLaunch = useAppStore((s) => s.clearPendingPrintLaunch);
  const setSelectedPrintMistakeIds = useAppStore(
    (s) => s.setSelectedPrintMistakeIds,
  );
  const recordMistakeReviewResult = useAppStore(
    (s) => s.recordMistakeReviewResult,
  );
  const commitQuizResult = useAppStore((s) => s.commitQuizResult);
  const importQuizWrongsToMistakes = useAppStore(
    (s) => s.importQuizWrongsToMistakes,
  );
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const pushToast = useAppStore((s) => s.pushToast);

  const [paperTitle, setPaperTitle] = useState(DEFAULT_PAPER_TITLE);
  const [subjectFilter, setSubjectFilter] = useState<PaperSubjectFilter>('全部');
  const [ratio, setRatio] = useState<PaperRatioConfig>({ ...DEFAULT_PAPER_RATIO });
  const [targetTotal, setTargetTotal] = useState<number>(10);
  const [isAutoRatioMode, setIsAutoRatioMode] = useState(false);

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
  const [reviewSummary, setReviewSummary] = useState<{
    advancedCount: number;
    clearedCount: number;
    resetCount: number;
  } | null>(null);

  // 切换登录账号时，彻底重置当前账号的本地组卷配置状态，防止串号残留
  useEffect(() => {
    setPaperTitle(DEFAULT_PAPER_TITLE);
    setSubjectFilter('全部');
    setRatio({ ...DEFAULT_PAPER_RATIO });
    setTargetTotal(10);
    setIsAutoRatioMode(false);
    setIncludeVariants(true);
    setIncludeBlindspot(true);
    setBlindspotCount(3);
    setBlindspotOffset(0);
    setIncludeAnswers(true);
    setMode('preview');
    setQuizQuestions([]);
    setOriginMap({});
    setAnswers({});
    setReport(null);
    setWrongsImported(false);
    setClearedCount(0);
    setReviewSummary(null);
  }, [authUser?.id]);

  // 响应首页「今日待复习清单」一键生成复习卷 / 一键在线闯关核销
  useEffect(() => {
    if (!pendingPrintLaunch) return;
    const idSet = new Set(pendingPrintLaunch.mistakeIds);
    const dueSelected = mistakes.filter((m) => idSet.has(m.id));
    setPaperTitle(pendingPrintLaunch.title);
    setSubjectFilter('全部');
    setIsAutoRatioMode(false);
    setIncludeVariants(true);
    setIncludeBlindspot(false);
    setIncludeAnswers(true);
    setSelectedPrintMistakeIds(dueSelected.map((m) => m.id));
    clearPendingPrintLaunch();

    if (pendingPrintLaunch.autoStartQuiz && dueSelected.length > 0) {
      const { questions, originMap: nextOriginMap } = buildPaperQuiz({
        selectedMistakes: dueSelected,
        includeVariants: false,
        blindspotQuestions: [],
        knowledgeNodes,
      });
      if (questions.length > 0) {
        setQuizQuestions(questions);
        setOriginMap(nextOriginMap);
        setAnswers({});
        setReport(null);
        setWrongsImported(false);
        setClearedCount(0);
        setReviewSummary(null);
        setMode('active');
      }
    }
  }, [
    pendingPrintLaunch,
    mistakes,
    knowledgeNodes,
    setSelectedPrintMistakeIds,
    clearPendingPrintLaunch,
  ]);

  const subjectMistakes = useMemo(
    () => mistakes.filter((m) => matchesPaperSubject(m.subject, subjectFilter)),
    [mistakes, subjectFilter],
  );

  // 根据当前模式（手动勾选 vs 按比例自动智能组卷）实时计算整张试卷内容与不足提示
  const assembled = useMemo(
    () =>
      assembleSmartPaper({
        mistakes,
        knowledgeNodes,
        blindspotBank: BLINDSPOT_BANK,
        subjectFilter,
        targetGrade: userProfile.currentGrade,
        ratio,
        targetTotal,
        includeVariants,
        includeBlindspot,
        blindspotOffset,
        manualSelectedIds: isAutoRatioMode ? undefined : selectedIds,
        manualBlindspotCount: isAutoRatioMode ? undefined : blindspotCount,
      }),
    [
      mistakes,
      knowledgeNodes,
      subjectFilter,
      userProfile.currentGrade,
      ratio,
      targetTotal,
      includeVariants,
      includeBlindspot,
      blindspotOffset,
      isAutoRatioMode,
      selectedIds,
      blindspotCount,
    ],
  );

  const handleChangeSubject = (nextSubject: PaperSubjectFilter) => {
    setSubjectFilter(nextSubject);
    setBlindspotOffset(0);
    if (nextSubject === '全部') {
      if (paperTitle.startsWith('拾光 · ') && paperTitle.endsWith('专项检测卷')) {
        setPaperTitle(DEFAULT_PAPER_TITLE);
      }
    } else if (
      paperTitle === DEFAULT_PAPER_TITLE ||
      (paperTitle.startsWith('拾光 · ') && paperTitle.endsWith('专项检测卷'))
    ) {
      setPaperTitle(`拾光 · ${nextSubject}专项检测卷`);
    }
  };

  const handleNormalizeRatio = () => {
    const normalized = normalizeRatioTo100(ratio);
    setRatio(normalized);
    pushToast(
      `已归一化为 ${normalized.original}% / ${normalized.variant}% / ${normalized.blindspot}%`,
      'info',
    );
  };

  const handleShuffleBlindspot = () => {
    setBlindspotOffset((prev) => prev + Math.max(1, assembled.actualCounts.blindspot || 3));
    pushToast('已轮换一批当前学科的知识底座补盲题', 'info');
  };

  const handleApplyCustomAssembly = () => {
    if (!assembled.ratioValidation.valid) {
      pushToast(assembled.ratioValidation.error ?? '请先将比例调整为 100%', 'warning');
      return;
    }
    const nextAuto = assembleSmartPaper({
      mistakes,
      knowledgeNodes,
      blindspotBank: BLINDSPOT_BANK,
      subjectFilter,
      targetGrade: userProfile.currentGrade,
      ratio,
      targetTotal,
      includeVariants: ratio.variant > 0,
      includeBlindspot: ratio.blindspot > 0,
      blindspotOffset,
    });
    setIsAutoRatioMode(true);
    setIncludeVariants(ratio.variant > 0);
    setIncludeBlindspot(ratio.blindspot > 0);
    setSelectedPrintMistakeIds(nextAuto.selectedMistakes.map((m) => m.id));
    setIncludeAnswers(true);

    const summary = `已按「${subjectFilter}」${ratio.original}/${ratio.variant}/${ratio.blindspot} 组卷：原题 ${nextAuto.actualCounts.original} + 变式 ${nextAuto.actualCounts.variant} + 补盲 ${nextAuto.actualCounts.blindspot}`;
    if (nextAuto.warnings.length > 0) {
      pushToast(`${summary}（部分题池不足，详见左侧提示）`, 'warning');
    } else {
      pushToast(summary, 'success');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleStartOnlineQuiz = () => {
    const { questions, originMap: nextOriginMap } = buildPaperQuiz({
      selectedMistakes: assembled.selectedMistakes,
      includeVariants,
      explicitVariantItems: assembled.variantItems,
      blindspotQuestions: assembled.blindspotQuestions,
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
    setReviewSummary(null);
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

    const processedOriginalIds = new Set<string>();
    let newlyClearedCount = 0;
    let advancedCount = 0;
    let resetCount = 0;
    rawGraded.details.forEach((d) => {
      const origin = originMap[d.question.id];
      if (origin?.section !== 'original' || !origin.sourceMistakeId) return;
      if (processedOriginalIds.has(origin.sourceMistakeId)) return;
      processedOriginalIds.add(origin.sourceMistakeId);
      const outcome = recordMistakeReviewResult(origin.sourceMistakeId, d.isCorrect, {
        silentToast: true,
      });
      if (!outcome) return;
      if (d.isCorrect) {
        if (outcome.newlyCleared) {
          newlyClearedCount += 1;
        } else {
          advancedCount += 1;
        }
      } else {
        resetCount += 1;
      }
    });

    const firstMistake = assembled.selectedMistakes[0];
    const firstQuestion = quizQuestions[0];
    commitQuizResult(
      {
        id: `q_paper_${Date.now()}`,
        targetGrade:
          firstMistake?.grade ?? firstQuestion?.grade ?? userProfile.currentGrade,
        subject:
          subjectFilter !== '全部'
            ? subjectFilter
            : (firstMistake?.subject ?? firstQuestion?.subject ?? '数学'),
        score: finalReport.score,
        masteredNodeIds: finalReport.masteredNodeIds,
        wrongQuestionIds: finalReport.wrongMistakesDraft.map((m) => m.id),
        summary: `组卷在线核销（${subjectFilter}）：${finalReport.summary}`,
        createdAt: getTodayDate(),
      },
      finalReport.masteredNodeIds,
      finalReport.wrongNodeIds,
      finalReport.earnedStars,
    );

    setClearedCount(newlyClearedCount);
    setReviewSummary(
      processedOriginalIds.size > 0
        ? { advancedCount, clearedCount: newlyClearedCount, resetCount }
        : null,
    );
    setReport(finalReport);
    setMode('report');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const queueParts: string[] = [];
    if (newlyClearedCount > 0) queueParts.push(`新核销 ${newlyClearedCount} 题`);
    if (advancedCount > 0) queueParts.push(`推进间隔 ${advancedCount} 题`);
    if (resetCount > 0) queueParts.push(`答错重回第 1 天 ${resetCount} 题`);
    const clearedTip = queueParts.length > 0 ? `（队列更新：${queueParts.join('、')}）` : '';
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
          title={`${paperTitle}（${subjectFilter === '全部' ? '全学科' : subjectFilter}）`}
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
          reviewSummary={reviewSummary ?? undefined}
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
            支持按学科与自定义比例智能组卷、在线作答核销，或打印极简省墨黑白 A4 纸质卷（自动擦除原错解）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <TactileButton
            variant="advanced"
            onClick={handleStartOnlineQuiz}
            disabled={assembled.actualCounts.total === 0}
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
            subjectFilter={subjectFilter}
            onChangeSubject={handleChangeSubject}
            ratio={ratio}
            onChangeRatio={setRatio}
            onNormalizeRatio={handleNormalizeRatio}
            targetTotal={targetTotal}
            onChangeTargetTotal={setTargetTotal}
            includeVariants={includeVariants}
            onToggleVariants={setIncludeVariants}
            includeBlindspot={includeBlindspot}
            onToggleBlindspot={setIncludeBlindspot}
            blindspotCount={blindspotCount}
            onChangeBlindspotCount={(count) => {
              setIsAutoRatioMode(false);
              setBlindspotCount(count);
            }}
            onShuffleBlindspot={handleShuffleBlindspot}
            includeAnswers={includeAnswers}
            onToggleAnswers={setIncludeAnswers}
            onApplyCustomAssembly={handleApplyCustomAssembly}
            onManualMistakeChange={() => setIsAutoRatioMode(false)}
            isAutoRatioMode={isAutoRatioMode}
            assembled={assembled}
            subjectMistakes={subjectMistakes}
          />
        </div>

        <div className="lg:col-span-8 print:block">
          <A4PaperPreview
            paperTitle={paperTitle}
            subjectFilter={subjectFilter}
            actualPercentages={assembled.actualPercentages}
            selectedMistakes={assembled.selectedMistakes}
            variantItems={assembled.variantItems}
            includeVariants={includeVariants}
            includeBlindspot={includeBlindspot}
            blindspotQuestions={assembled.blindspotQuestions}
            includeAnswers={includeAnswers}
          />
        </div>
      </div>
    </div>
  );
}
