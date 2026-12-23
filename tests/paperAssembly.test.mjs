import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateTargetCounts,
  assembleSmartPaper,
  matchesPaperSubject,
  normalizeRatioTo100,
  validatePaperRatio,
} from '../src/services/paperAssembly.ts';
import { buildPaperQuiz } from '../src/services/paperQuizAdapter.ts';
import { BLINDSPOT_BANK } from '../src/data/blindspotBank.ts';
import { CURRICULUM_KNOWLEDGE_NODES } from '../src/data/curriculumNodes.ts';

function makeMistake(id, grade, subject, status = 'pending', variantCount = 1) {
  return {
    id,
    grade,
    stage: grade.startsWith('初') ? '初中' : grade.startsWith('高') ? '高中' : '小学',
    subject,
    isAdvanced: false,
    knowledgeNodeId: null,
    errorDimension: '方法',
    errorTag: '测试错因',
    source: '测试',
    questionText: `${subject} 测试题 ${id}`,
    wrongAnswer: '原错解不应出现在打印卷',
    correctAnswer: 'A',
    solutionSteps: ['步骤 1'],
    mnemonic: '口诀',
    variants: Array.from({ length: variantCount }, (_, i) => ({
      type: '同源换数',
      question: `${subject} 变式 ${id}_${i + 1}`,
      answer: 'B',
      analysis: '解析',
    })),
    status,
    createdAt: '2026-12-23',
  };
}

test('validatePaperRatio and normalizeRatioTo100 handle valid and invalid sums', () => {
  assert.equal(validatePaperRatio({ original: 40, variant: 30, blindspot: 30 }).valid, true);
  assert.equal(validatePaperRatio({ original: 50, variant: 30, blindspot: 10 }).valid, false);
  assert.equal(validatePaperRatio({ original: 50, variant: 50, blindspot: 10 }).valid, false);
  assert.equal(validatePaperRatio({ original: -5, variant: 55, blindspot: 50 }).valid, false);

  const norm = normalizeRatioTo100({ original: 50, variant: 50, blindspot: 50 });
  assert.equal(norm.original + norm.variant + norm.blindspot, 100);
  const fallback = normalizeRatioTo100({ original: 0, variant: 0, blindspot: 0 });
  assert.deepEqual(fallback, { original: 40, variant: 30, blindspot: 30 });
});

test('allocateTargetCounts distributes exact total with largest-remainder method', () => {
  const c1 = allocateTargetCounts(10, { original: 40, variant: 30, blindspot: 30 });
  assert.deepEqual(c1, { original: 4, variant: 3, blindspot: 3 });

  const c2 = allocateTargetCounts(7, { original: 33, variant: 33, blindspot: 34 });
  assert.equal(c2.original + c2.variant + c2.blindspot, 7);

  const c3 = allocateTargetCounts(10, { original: 0, variant: 0, blindspot: 100 });
  assert.deepEqual(c3, { original: 0, variant: 0, blindspot: 10 });
});

test('matchesPaperSubject isolates subjects cleanly', () => {
  assert.equal(matchesPaperSubject('数学', '全部'), true);
  assert.equal(matchesPaperSubject('科学', '数学'), false);
  assert.equal(matchesPaperSubject('英语 KET/PET', '英语'), true);
  assert.equal(matchesPaperSubject('英语', '英语 KET/PET'), false);
  assert.equal(matchesPaperSubject('物理', '物理'), true);
});

test('assembleSmartPaper filters strictly by subject and emits explicit shortfall warnings without silent padding', () => {
  const mistakes = [
    makeMistake('sci_1', '六年级', '科学', 'pending', 1),
    makeMistake('math_1', '六年级', '数学', 'pending', 2),
    makeMistake('phy_1', '初一', '物理', 'pending', 1),
  ];

  // 选科学，目标 10 题 40/30/30 => 目标原题4/变式3/补盲3，但科学只有1道原题/1道变式/4道补盲
  const sciPaper = assembleSmartPaper({
    mistakes,
    knowledgeNodes: CURRICULUM_KNOWLEDGE_NODES,
    blindspotBank: BLINDSPOT_BANK,
    subjectFilter: '科学',
    targetGrade: '六年级',
    ratio: { original: 40, variant: 30, blindspot: 30 },
    targetTotal: 10,
    includeVariants: true,
    includeBlindspot: true,
    blindspotOffset: 0,
  });

  // 严格不混入数学或物理
  assert.equal(sciPaper.selectedMistakes.length, 1);
  assert.equal(sciPaper.selectedMistakes[0].subject, '科学');
  assert.equal(sciPaper.variantItems.length, 1);
  assert.equal(sciPaper.variantItems[0].mistake.subject, '科学');
  assert.equal(sciPaper.blindspotQuestions.length, 3);
  assert.equal(
    sciPaper.blindspotQuestions.every((q) => q.subject === '科学'),
    true,
  );
  // 必须明确报告原题与变式题不足，不静默凑数
  assert.equal(sciPaper.isExactMatch, false);
  assert.equal(sciPaper.warnings.some((w) => w.section === 'original' && w.shortBy === 3), true);
  assert.equal(sciPaper.warnings.some((w) => w.section === 'variant' && w.shortBy === 2), true);

  // buildPaperQuiz 传入 explicitVariantItems 后顺序与题量与 A4 纸质卷 100% 一致
  const quiz = buildPaperQuiz({
    selectedMistakes: sciPaper.selectedMistakes,
    includeVariants: true,
    explicitVariantItems: sciPaper.variantItems,
    blindspotQuestions: sciPaper.blindspotQuestions,
    knowledgeNodes: CURRICULUM_KNOWLEDGE_NODES,
  });
  assert.equal(
    quiz.questions.length,
    sciPaper.selectedMistakes.length + sciPaper.variantItems.length + sciPaper.blindspotQuestions.length,
  );
});

test('assembleSmartPaper handles pure blindspot 0/0/100 for middle-school physics account', () => {
  const paper = assembleSmartPaper({
    mistakes: [makeMistake('m1', '初一', '数学', 'pending', 1)],
    knowledgeNodes: CURRICULUM_KNOWLEDGE_NODES,
    blindspotBank: BLINDSPOT_BANK,
    subjectFilter: '物理',
    targetGrade: '初一',
    ratio: { original: 0, variant: 0, blindspot: 100 },
    targetTotal: 5,
    includeVariants: true,
    includeBlindspot: true,
    blindspotOffset: 0,
  });
  assert.equal(paper.selectedMistakes.length, 0);
  assert.equal(paper.variantItems.length, 0);
  // 物理补盲库共 4 题（2 初一 + 2 初二），缺 1 题必须明确提醒
  assert.equal(paper.blindspotQuestions.length, 4);
  assert.equal(paper.blindspotQuestions.every((q) => q.subject === '物理'), true);
  // 初一物理题优先排在前面
  assert.equal(paper.blindspotQuestions[0].grade, '初一');
  assert.equal(paper.warnings.some((w) => w.section === 'blindspot' && w.shortBy === 1), true);
});

test('assembleSmartPaper excludes Cleared mistakes from default auto-assembly pool while allowing explicit manual selection', () => {
  const mistakes = [
    makeMistake('m_pending_1', '六年级', '数学', 'pending', 1),
    makeMistake('m_cleared_1', '六年级', '数学', 'mastered', 1),
    makeMistake('m_cleared_2', '六年级', '数学', 'mastered', 1),
  ];

  // 默认自动组卷：目标原题 3 题，但 2 道已核销默认不入原题池，仅抽取 1 道待复习并明确告警缺 2 题
  const autoPaper = assembleSmartPaper({
    mistakes,
    knowledgeNodes: CURRICULUM_KNOWLEDGE_NODES,
    blindspotBank: BLINDSPOT_BANK,
    subjectFilter: '数学',
    targetGrade: '六年级',
    ratio: { original: 100, variant: 0, blindspot: 0 },
    targetTotal: 3,
    includeVariants: false,
    includeBlindspot: false,
    blindspotOffset: 0,
  });
  assert.deepEqual(
    autoPaper.selectedMistakes.map((m) => m.id),
    ['m_pending_1'],
  );
  assert.equal(autoPaper.warnings.some((w) => w.section === 'original' && w.shortBy === 2), true);

  // 手动显式勾选已核销错题仍允许查看/组卷
  const manualPaper = assembleSmartPaper({
    mistakes,
    knowledgeNodes: CURRICULUM_KNOWLEDGE_NODES,
    blindspotBank: BLINDSPOT_BANK,
    subjectFilter: '数学',
    targetGrade: '六年级',
    ratio: { original: 100, variant: 0, blindspot: 0 },
    targetTotal: 2,
    includeVariants: false,
    includeBlindspot: false,
    blindspotOffset: 0,
    manualSelectedIds: ['m_pending_1', 'm_cleared_1'],
  });
  assert.deepEqual(
    manualPaper.selectedMistakes.map((m) => m.id),
    ['m_pending_1', 'm_cleared_1'],
  );
});
