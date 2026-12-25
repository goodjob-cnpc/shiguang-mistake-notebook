import { useEffect, useState } from 'react';
import { BookMarked, Loader2 } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import {
  formatGradeDisplay,
  type Grade,
  type QuizQuestion,
  type QuizStrategy,
  type Subject,
} from '../types/schema';
import {
  generateQuizQuestions,
  gradeQuizSubmission,
  type QuizAnswerValue,
  type QuizGradeReport,
} from '../services/quizEngine';
import { XiaoSiFox } from '../components/mascot/XiaoSiFox';
import { QuizConfigPanel } from '../components/quiz/QuizConfigPanel';
import { QuizActivePanel } from '../components/quiz/QuizActivePanel';
import { QuizReportPanel } from '../components/quiz/QuizReportPanel';
import { SprintCenterModal } from '../components/sprint/SprintCenterModal';
import { TactileButton } from '../components/ui/TactileButton';

type QuizPhase = 'config' | 'loading' | 'active' | 'report';

function inferSubjectFromModule(system: string, moduleName: string): Subject {
  if (system === '英语 KET/PET') return '英语 KET/PET';
  if (moduleName.includes('物理')) return '物理';
  if (moduleName.includes('化学')) return '化学';
  return '数学';
}

function getTodayDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function QuizView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);
  const aiConfig = useAppStore((s) => s.aiConfig);
  const pendingQuizTarget = useAppStore((s) => s.pendingQuizTarget);
  const clearPendingQuizTarget = useAppStore((s) => s.clearPendingQuizTarget);
  const commitQuizResult = useAppStore((s) => s.commitQuizResult);
  const importQuizWrongsToMistakes = useAppStore(
    (s) => s.importQuizWrongsToMistakes,
  );
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const pushToast = useAppStore((s) => s.pushToast);

  const [phase, setPhase] = useState<QuizPhase>('config');
  const [targetGrade, setTargetGrade] = useState<Grade>(
    userProfile.currentGrade === '一年级' ||
      userProfile.currentGrade === '二年级' ||
      userProfile.currentGrade === '三年级'
      ? '五年级'
      : userProfile.currentGrade,
  );
  const [subject, setSubject] = useState<Subject>('数学');
  const [count, setCount] = useState<5 | 10 | 15>(5);
  const [strategy, setStrategy] = useState<QuizStrategy>('unverified');

  const [engineLabel, setEngineLabel] = useState('');
  const [fallbackReason, setFallbackReason] = useState<string | undefined>();
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, QuizAnswerValue>>({});
  const [report, setReport] = useState<QuizGradeReport | null>(null);
  const [wrongsImported, setWrongsImported] = useState(false);
  const [sprintOpen, setSprintOpen] = useState(false);

  // 若从知识地图锁定知识点跳入，自动同步年级与学科
  useEffect(() => {
    if (!pendingQuizTarget) return;
    setTargetGrade(pendingQuizTarget.grade);
    setSubject(
      pendingQuizTarget.subject ??
        inferSubjectFromModule(pendingQuizTarget.system, pendingQuizTarget.module),
    );
    setPhase('config');
  }, [pendingQuizTarget]);

  const handleGenerate = async () => {
    setPhase('loading');
    setFallbackReason(undefined);
    setAnswers({});
    setReport(null);
    setWrongsImported(false);

    try {
      const result = await generateQuizQuestions(
        {
          targetGrade,
          subject,
          count,
          strategy,
          focusNodeId: pendingQuizTarget?.knowledgeNodeId ?? null,
        },
        { userProfile, knowledgeNodes },
        aiConfig,
      );
      setEngineLabel(result.modelName);
      setFallbackReason(result.fallbackReason);
      setQuestions(result.questions);
      setPhase('active');
    } catch (err) {
      setPhase('config');
      pushToast(
        `出题失败：${err instanceof Error ? err.message : '请重试'}`,
        'danger',
      );
    }
  };

  const handleChangeAnswer = (questionId: string, next: QuizAnswerValue) => {
    setAnswers((prev) => ({ ...prev, [questionId]: next }));
  };

  const handleSubmit = () => {
    const missingSelfEval = questions.filter(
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

    const graded = gradeQuizSubmission(questions, answers);
    setReport(graded);
    setPhase('report');

    commitQuizResult(
      {
        id: `q_${Date.now()}`,
        targetGrade,
        subject,
        score: graded.score,
        masteredNodeIds: graded.masteredNodeIds,
        wrongQuestionIds: graded.wrongMistakesDraft.map((m) => m.id),
        summary: graded.summary,
        createdAt: getTodayDate(),
      },
      graded.masteredNodeIds,
      graded.wrongNodeIds,
      graded.earnedStars,
    );

    if (pendingQuizTarget) {
      clearPendingQuizTarget();
    }

    pushToast(
      `闯关完成！得分 ${graded.score}，获得 +${graded.earnedStars} 智慧星，知识地图已双向回写！`,
      'success',
    );
  };

  const handleImportWrongs = () => {
    if (!report || wrongsImported) return;
    importQuizWrongsToMistakes(report.wrongMistakesDraft);
    setWrongsImported(true);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* 顶部标题栏 */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-slate-800 tracking-tight">
            AI 闯关出题与掌握度评估
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
            支持跨年级超前挑战；答对自动点亮知识地图，答错可一键收入错题本并同步周末 A4 打印卷
          </p>
        </div>
        <TactileButton
          variant="surface"
          size="sm"
          onClick={() => setSprintOpen(true)}
          className="shrink-0 self-start sm:self-center"
        >
          <BookMarked className="w-4 h-4 text-advanced-dark" />
          <span>高频考点手册 & 精讲</span>
        </TactileButton>
      </section>

      {phase === 'config' && (
        <QuizConfigPanel
          targetGrade={targetGrade}
          onChangeGrade={setTargetGrade}
          subject={subject}
          onChangeSubject={setSubject}
          count={count}
          onChangeCount={setCount}
          strategy={strategy}
          onChangeStrategy={setStrategy}
          onGenerate={() => void handleGenerate()}
        />
      )}

      {phase === 'loading' && (
        <section className="bg-white rounded-3xl p-10 border-2 border-advanced/30 border-b-4 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl bg-advanced-light border-2 border-advanced/30">
            <XiaoSiFox size={54} mood="thinking" />
          </div>
          <div className="inline-flex items-center gap-2 text-base font-black text-slate-800">
            <Loader2 className="w-5 h-5 animate-spin text-advanced" />
            <span>正在为你定制 {formatGradeDisplay(targetGrade)} · {subject} 闯关试卷...</span>
          </div>
          <p className="text-xs font-bold text-slate-500">
            正在结合你的知识底座与薄弱考点定制 {count} 道混合题型
          </p>
        </section>
      )}

      {phase === 'active' && (
        <QuizActivePanel
          title={`${formatGradeDisplay(targetGrade)} · ${subject}`}
          engineLabel={engineLabel}
          fallbackReason={fallbackReason}
          questions={questions}
          answers={answers}
          onChangeAnswer={handleChangeAnswer}
          onSubmit={handleSubmit}
          onExit={() => setPhase('config')}
        />
      )}

      {phase === 'report' && report && (
        <QuizReportPanel
          report={report}
          wrongsImported={wrongsImported}
          onImportWrongs={handleImportWrongs}
          onRetry={() => setPhase('config')}
          onGoToMap={() => setActiveTab('growth')}
          onGoToPrint={() => setActiveTab('print')}
        />
      )}
      <SprintCenterModal
        open={sprintOpen}
        onClose={() => setSprintOpen(false)}
        defaultSubject={subject}
      />
    </div>
  );
}
