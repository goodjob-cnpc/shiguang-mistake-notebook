import { Sparkles, X, Settings, History } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  ALL_GRADES,
  formatGradeDisplay,
  type Grade,
  type QuizStrategy,
  type Subject,
} from '../../types/schema';
import { TactileButton } from '../ui/TactileButton';

const TARGET_GRADES: Grade[] = [
  '四年级',
  '五年级',
  '六年级',
  '初一',
  '初二',
  '初三',
  '高一',
  '高二',
  '高三',
];

const SUBJECT_OPTIONS: Subject[] = [
  '数学',
  '物理',
  '化学',
  '英语 KET/PET',
  '语文',
];

const COUNT_OPTIONS: (5 | 10 | 15)[] = [5, 10, 15];

const STRATEGY_OPTIONS: { value: QuizStrategy; label: string; desc: string }[] = [
  {
    value: 'unverified',
    label: '专攻「未验证」知识点',
    desc: '优先排查知识地图里的灰色盲区',
  },
  {
    value: 'need_work',
    label: '巩固「待攻克」错题',
    desc: '重点检验已标橙的薄弱环节',
  },
  {
    value: 'comprehensive',
    label: '阶段综合摸底',
    desc: '均衡覆盖目标学段的核心考点',
  },
];

interface QuizConfigPanelProps {
  targetGrade: Grade;
  onChangeGrade: (g: Grade) => void;
  subject: Subject;
  onChangeSubject: (s: Subject) => void;
  count: 5 | 10 | 15;
  onChangeCount: (c: 5 | 10 | 15) => void;
  strategy: QuizStrategy;
  onChangeStrategy: (st: QuizStrategy) => void;
  onGenerate: () => void;
}

export function QuizConfigPanel({
  targetGrade,
  onChangeGrade,
  subject,
  onChangeSubject,
  count,
  onChangeCount,
  strategy,
  onChangeStrategy,
  onGenerate,
}: QuizConfigPanelProps) {
  const pendingQuizTarget = useAppStore((s) => s.pendingQuizTarget);
  const clearPendingQuizTarget = useAppStore((s) => s.clearPendingQuizTarget);
  const quizRecords = useAppStore((s) => s.quizRecords);
  const aiConfig = useAppStore((s) => s.aiConfig);
  const openAISettings = useAppStore((s) => s.openAISettings);

  const activeEngineLabel =
    aiConfig.gemini.enabled && aiConfig.gemini.apiKey.trim()
      ? `Gemini（${aiConfig.gemini.model}）`
      : aiConfig.openai.enabled && aiConfig.openai.apiKey.trim()
        ? `OpenAI（${aiConfig.openai.model}）`
        : '本地智能题库引擎';

  return (
    <div className="space-y-5">
      {/* 锁定考点提示 */}
      {pendingQuizTarget && (
        <div className="rounded-3xl bg-advanced-light border-2 border-advanced/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-advanced-dark">
              <Sparkles className="w-4 h-4" />
              <span>已锁定来自知识地图的检验考点</span>
            </div>
            <div className="text-sm font-black text-slate-800 truncate">
              {pendingQuizTarget.nodeName}
              <span className="text-xs font-bold text-slate-500 ml-2">
                （{pendingQuizTarget.system} · {formatGradeDisplay(pendingQuizTarget.grade)} · {pendingQuizTarget.module}）
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={clearPendingQuizTarget}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-advanced/30 text-xs font-extrabold text-advanced-dark hover:bg-advanced-light cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <X className="w-3.5 h-3.5" />
            取消锁定
          </button>
        </div>
      )}

      {/* 出题配置主卡片 */}
      <section className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* 1. 目标学段/年级 */}
          <div>
            <label
              htmlFor="quiz-target-grade"
              className="block text-xs font-black text-slate-700 mb-2"
            >
              1. 选择目标学段 / 年级（支持跨年级超前）
            </label>
            <select
              id="quiz-target-grade"
              value={targetGrade}
              onChange={(e) => onChangeGrade(e.target.value as Grade)}
              className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-4 text-sm font-extrabold text-slate-800 focus:outline-none focus:border-advanced cursor-pointer"
            >
              {TARGET_GRADES.map((grade) => {
                const meta = ALL_GRADES.find((g) => g.grade === grade);
                return (
                  <option key={grade} value={grade}>
                    {formatGradeDisplay(grade)}（{meta?.stage}）
                  </option>
                );
              })}
            </select>
          </div>

          {/* 2. 挑战学科 */}
          <div>
            <span className="block text-xs font-black text-slate-700 mb-2">
              2. 选择挑战学科
            </span>
            <div className="flex flex-wrap gap-2">
              {SUBJECT_OPTIONS.map((sub) => {
                const active = subject === sub;
                return (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => onChangeSubject(sub)}
                    className={[
                      'min-h-[44px] px-3.5 py-2 rounded-2xl border-2 border-b-4 text-xs font-black transition cursor-pointer',
                      'active:translate-y-[1px] active:border-b-2',
                      active
                        ? 'bg-advanced border-advanced-dark text-white'
                        : 'bg-canvas border-card-border text-slate-600 hover:border-advanced/40',
                    ].join(' ')}
                  >
                    {sub}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. 题量 & 4. 策略 */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-4 border-t-2 border-card-border">
          <div className="md:col-span-4">
            <span className="block text-xs font-black text-slate-700 mb-2">
              3. 选择题量
            </span>
            <div className="grid grid-cols-3 gap-2">
              {COUNT_OPTIONS.map((n) => {
                const active = count === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onChangeCount(n)}
                    className={[
                      'min-h-[44px] rounded-2xl border-2 border-b-4 text-xs font-black transition cursor-pointer',
                      'active:translate-y-[1px] active:border-b-2',
                      active
                        ? 'bg-brand border-brand-dark text-white'
                        : 'bg-canvas border-card-border text-slate-600 hover:border-brand/40',
                    ].join(' ')}
                  >
                    {n} 题
                  </button>
                );
              })}
            </div>
          </div>

          <div className="md:col-span-8">
            <span className="block text-xs font-black text-slate-700 mb-2">
              4. 出题策略
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {STRATEGY_OPTIONS.map((opt) => {
                const active = strategy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeStrategy(opt.value)}
                    className={[
                      'min-h-[44px] p-2.5 rounded-2xl border-2 border-b-4 text-left transition cursor-pointer',
                      'active:translate-y-[1px] active:border-b-2',
                      active
                        ? 'bg-pending-light border-pending text-amber-950'
                        : 'bg-canvas border-card-border text-slate-600 hover:border-pending/40',
                    ].join(' ')}
                  >
                    <div className="text-xs font-black leading-tight">{opt.label}</div>
                    <div className="text-[10px] font-semibold opacity-75 mt-0.5">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 底部出题按钮与引擎提示 */}
        <div className="pt-2 space-y-2.5">
          <TactileButton
            variant="advanced"
            size="lg"
            fullWidth
            onClick={onGenerate}
          >
            <Sparkles className="w-5 h-5" />
            AI 生成闯关试卷（{count} 题）
          </TactileButton>

          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-slate-500">
            <span>
              当前首选引擎：<strong className="text-brand-dark">{activeEngineLabel}</strong>（Gemini → OpenAI → 本地）
            </span>
            <button
              type="button"
              onClick={openAISettings}
              className="inline-flex items-center gap-1 text-brand-dark hover:underline cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              切换引擎
            </button>
          </div>
        </div>
      </section>

      {/* 最近闯关历史记录 */}
      {quizRecords.length > 0 && (
        <section className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-black text-slate-800">
            <History className="w-4 h-4 text-advanced" />
            <span>最近闯关记录</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {quizRecords.slice(0, 3).map((rec) => (
              <div
                key={rec.id}
                className="rounded-2xl bg-canvas border border-card-border p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-700">
                    {formatGradeDisplay(rec.targetGrade)} · {rec.subject}
                  </span>
                  <span
                    className={[
                      'text-xs font-black px-2 py-0.5 rounded-lg',
                      rec.score >= 80
                        ? 'bg-mastered-light text-mastered-dark'
                        : 'bg-pending-light text-pending-dark',
                    ].join(' ')}
                  >
                    {rec.score} 分
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-slate-500 line-clamp-2">
                  {rec.summary}
                </p>
                <div className="text-[10px] font-bold text-slate-400">
                  {rec.createdAt}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
