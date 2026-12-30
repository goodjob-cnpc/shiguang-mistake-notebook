import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractReconciledFinalAnswer,
  extractStudentCoreAnswer,
  isAnswerEquivalent,
  reconcileOrganizedResult,
} from '../src/services/answerMatch.ts';
import {
  repairJsonLatexEscapes,
  sanitizeMathText,
} from '../src/services/latexSanitizer.ts';
import {
  getDueMistakes,
  isIncompletePlaceholderMistake,
} from '../src/services/reviewQueue.ts';
import { assembleSmartPaper } from '../src/services/paperAssembly.ts';

test('isAnswerEquivalent handles real feedback screenshot cases accurately', () => {
  // 截图 1 第 5 题：-4x+30 === 30-4x，!= 8x-52
  assert.equal(isAnswerEquivalent('-4x+30', '30-4x'), true);
  assert.equal(isAnswerEquivalent('-4x + 30', '$30 - 4x$'), true);
  assert.equal(isAnswerEquivalent('-4x+30', '8x - 52'), false);

  // 截图 2 第 3 题：-3 === m = -3，!= 4
  assert.equal(isAnswerEquivalent('-3', 'm = -3'), true);
  assert.equal(isAnswerEquivalent('m=-3', '-3'), true);
  assert.equal(isAnswerEquivalent('-3', '4'), false);
  assert.equal(isAnswerEquivalent('-3', '3'), false);

  // 截图 3 第 1、2 题：6 === 6 天 / 6小时 / 6 h
  assert.equal(isAnswerEquivalent('6', '6 天'), true);
  assert.equal(isAnswerEquivalent('6', '6小时'), true);
  assert.equal(isAnswerEquivalent('6', '6 h'), true);
  assert.equal(isAnswerEquivalent('6', '4小时'), false);

  // 分数与小数、百分数等价
  assert.equal(isAnswerEquivalent('0.5', '\\frac{1}{2}'), true);
  assert.equal(isAnswerEquivalent('50%', '0.5'), true);
  assert.equal(isAnswerEquivalent('2/4', '\\frac{1}{2}'), true);
});

test('repairJsonLatexEscapes and sanitizeMathText prevent and heal broken KaTeX escapes', () => {
  // 模拟 LLM 返回了未双写的单反斜杠 LaTeX JSON
  const brokenJson = '{"formula":"= 2 \\div (0.2 + \\frac{2}{15}) = 2 \\div (\\frac{3}{15} + \\frac{2}{15}) = 6\\text{ h}","note":"第一行\\n第二行"}';
  const repaired = repairJsonLatexEscapes(brokenJson);
  const parsed = JSON.parse(repaired);
  assert.ok(parsed.formula.includes('\\frac{3}{15}'));
  assert.ok(parsed.formula.includes('\\div'));
  assert.ok(parsed.formula.includes('\\text{ h}'));
  assert.equal(parsed.formula.includes('\x0c'), false);
  assert.equal(parsed.note, '第一行\n第二行');

  // 修复已入库损坏的控制字符与丢失 \f 的 rac{3}{15}
  const corrupted = '= 2 \\div (0.2 + \x0crac{2}{15}) = 2 \\div ( rac{3}{15} + rac{2}{15}) = 6\x09ext{ h}';
  const healed = sanitizeMathText(corrupted);
  assert.ok(healed.includes('\\frac{2}{15}'));
  assert.ok(healed.includes('\\frac{3}{15}'));
  assert.ok(healed.includes('\\text{ h}'));
  assert.equal(healed.includes('\x0c'), false);
  assert.equal(healed.includes('\t'), false);
  assert.ok(healed.startsWith('$') && healed.endsWith('$'));
});

test('reconcileOrganizedResult reconciles self-corrected answers and drops false-wrong mistakes', () => {
  const steps = [
    '上册 4 份用 20h，下册 2 份合印。',
    '重新核对：2 / (1/5 + 2/15) = 6 h。最终正确答案应为 6 小时',
  ];
  assert.equal(extractReconciledFinalAnswer(steps), '6 小时');
  assert.equal(extractStudentCoreAnswer('学生作答：-4x+30'), '-4x+30');
  assert.equal(extractStudentCoreAnswer('6'), '6');

  const result = reconcileOrganizedResult(
    [
      {
        itemIndex: 0,
        correctCount: 0,
        wrongCount: 2,
        discrepancyCount: 0,
        questions: [
          { questionNo: '1', studentAnswer: '6', correctAnswer: '6 天', aiVerdict: 'wrong', discrepancy: 'none' },
          { questionNo: '2', studentAnswer: '-4x+30', correctAnswer: '30-4x', aiVerdict: 'wrong', discrepancy: 'none' },
        ],
      },
    ],
    [
      {
        wrongAnswer: '学生作答：6',
        correctAnswer: '4小时',
        solutionSteps: steps,
      },
      {
        wrongAnswer: '学生作答：-4x+30',
        correctAnswer: '8x - 52',
        solutionSteps: [
          '重新核对：总人数 8x+6 减去 12(x-2) = 30-4x。最终正确答案应为 30-4x',
        ],
      },
      {
        wrongAnswer: '学生作答：5',
        correctAnswer: '8',
        solutionSteps: ['正确结果为 8'],
      },
    ],
  );

  // 第 1、2 题被成功拦截（不算错题），只保留真正答错的第 3 题
  assert.equal(result.reconciledAnswerCount, 2);
  assert.equal(result.droppedFalseWrongCount, 2);
  assert.equal(result.mistakes.length, 1);
  assert.equal(result.mistakes[0].correctAnswer, '8');

  // 同步修正 audit 计数
  assert.equal(result.gradingAudits[0].correctCount, 2);
  assert.equal(result.gradingAudits[0].wrongCount, 0);
});

test('incomplete 待补标 placeholder mistakes are excluded from due review and smart papers', () => {
  const placeholder = {
    id: 'm_ph',
    grade: '六年级',
    stage: '小学',
    subject: '数学',
    isAdvanced: false,
    knowledgeNodeId: null,
    errorDimension: '审题',
    errorTag: '待补标',
    source: '飞书收集群',
    questionText: '（待 AI 识别图片题干与原错解）',
    wrongAnswer: '',
    correctAnswer: '待核对补标标准答案',
    solutionSteps: [],
    mnemonic: '',
    variants: [],
    status: 'pending',
    needsTagging: true,
    createdAt: '2026-12-20',
    updatedAt: '2026-12-20',
  };
  const realMistake = {
    ...placeholder,
    id: 'm_real',
    questionText: '计算：1/2 + 1/3 = ?',
    correctAnswer: '5/6',
    needsTagging: false,
    errorTag: '通分',
  };

  assert.equal(isIncompletePlaceholderMistake(placeholder), true);
  assert.equal(isIncompletePlaceholderMistake(realMistake), false);

  const due = getDueMistakes([placeholder, realMistake], '2026-12-30');
  assert.deepEqual(due.map((m) => m.id), ['m_real']);

  const assembled = assembleSmartPaper({
    mistakes: [placeholder, realMistake],
    knowledgeNodes: [],
    blindspotBank: [],
    subjectFilter: '数学',
    targetGrade: '六年级',
    ratio: { original: 100, variant: 0, blindspot: 0 },
    targetTotal: 5,
    includeVariants: false,
    includeBlindspot: false,
    blindspotOffset: 0,
    manualSelectedIds: ['m_ph', 'm_real'],
    todayIso: '2026-12-30',
  });
  assert.deepEqual(assembled.selectedMistakes.map((m) => m.id), ['m_real']);
  assert.ok(assembled.warnings.some((w) => w.message.includes('占位题')));
});
