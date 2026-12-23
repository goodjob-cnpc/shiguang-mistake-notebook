import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REVIEW_INTERVAL_DAYS,
  addDaysIso,
  createInitialReviewState,
  ensureReviewState,
  formatReviewScheduleBadge,
  getDueMistakes,
  getReviewQueueStats,
  isMistakeCleared,
  isMistakeDueToday,
  markMistakeClearedManually,
  recordMistakeReview,
  restoreClearedMistake,
} from '../src/services/reviewQueue.ts';
import {
  buildNeedsTaggingMistake,
  shouldMarkNeedsTagging,
} from '../src/services/taggingHelper.ts';
import { resolveAccountTheme } from '../src/utils/userIdentity.ts';

function makeBaseMistake(id, overrides = {}) {
  return {
    id,
    grade: '六年级',
    stage: '小学',
    subject: '数学',
    isAdvanced: false,
    knowledgeNodeId: 'gs_5_geo_01',
    errorDimension: '审题',
    errorTag: '漏看条件',
    source: '测试',
    questionText: `测试题 ${id}`,
    wrongAnswer: '错解',
    correctAnswer: 'A',
    solutionSteps: ['步骤1'],
    mnemonic: '口诀',
    variants: [],
    status: 'pending',
    createdAt: '2026-12-20',
    ...overrides,
  };
}

test('reviewQueue progresses strictly along 1 -> 3 -> 7 -> 15 day intervals and clears on 2 consecutive correct answers', () => {
  const created = makeBaseMistake('m_prog', {
    createdAt: '2026-12-20',
    reviewState: createInitialReviewState('2026-12-20', '2026-12-20'),
  });
  assert.deepEqual([...REVIEW_INTERVAL_DAYS], [1, 3, 7, 15]);
  assert.equal(created.reviewState.intervalStep, 0);
  assert.equal(created.reviewState.nextReviewDate, '2026-12-21');
  assert.equal(isMistakeCleared(created), false);

  // 第 1 次独立做对（2026-12-21）：推进至 3 天间隔，consecutiveCorrect = 1，尚未核销
  const r1 = recordMistakeReview(created, true, '2026-12-21');
  assert.equal(r1.intervalDays, 3);
  assert.equal(r1.consecutiveCorrect, 1);
  assert.equal(r1.newlyCleared, false);
  assert.equal(r1.isCleared, false);
  assert.equal(r1.mistake.status, 'pending');
  assert.equal(r1.mistake.reviewState.intervalStep, 1);
  assert.equal(r1.mistake.reviewState.nextReviewDate, '2026-12-24');

  // 第 2 次独立做对（2026-12-24）：推进至 7 天间隔，连续 2 次独立做对 -> 正式核销 Cleared！
  const r2 = recordMistakeReview(r1.mistake, true, '2026-12-24');
  assert.equal(r2.intervalDays, 7);
  assert.equal(r2.consecutiveCorrect, 2);
  assert.equal(r2.newlyCleared, true);
  assert.equal(r2.isCleared, true);
  assert.equal(r2.mistake.status, 'mastered');
  assert.equal(r2.mistake.reviewState.intervalStep, 2);
  assert.equal(r2.mistake.reviewState.nextReviewDate, '2026-12-31');
  assert.equal(r2.mistake.reviewState.clearedAt, '2026-12-24');
  assert.equal(isMistakeCleared(r2.mistake), true);

  // 第 3 次巩固做对（2026-12-31）：推进至 15 天上限档位并保持已核销
  const r3 = recordMistakeReview(r2.mistake, true, '2026-12-31');
  assert.equal(r3.intervalDays, 15);
  assert.equal(r3.newlyCleared, false);
  assert.equal(r3.mistake.reviewState.intervalStep, 3);
  assert.equal(r3.mistake.reviewState.nextReviewDate, addDaysIso('2026-12-31', 15));

  // 第 4 次做对保持 15 天上限不越界
  const r4 = recordMistakeReview(r3.mistake, true, '2027-01-15');
  assert.equal(r4.intervalDays, 15);
  assert.equal(r4.mistake.reviewState.intervalStep, 3);
});

test('reviewQueue resets back to Day 1 interval and 0 streak on wrong answer, and supports manual clear/restore', () => {
  const m1 = makeBaseMistake('m_reset', {
    createdAt: '2026-12-20',
    reviewState: {
      intervalStep: 2,
      consecutiveCorrect: 1,
      nextReviewDate: '2026-12-23',
      totalReviews: 2,
    },
  });

  // 答错回到第 1 天重新计
  const wrong = recordMistakeReview(m1, false, '2026-12-23');
  assert.equal(wrong.intervalDays, 1);
  assert.equal(wrong.consecutiveCorrect, 0);
  assert.equal(wrong.isCleared, false);
  assert.equal(wrong.mistake.status, 'pending');
  assert.equal(wrong.mistake.reviewState.intervalStep, 0);
  assert.equal(wrong.mistake.reviewState.nextReviewDate, '2026-12-24');
  assert.equal(wrong.mistake.reviewState.clearedAt, undefined);

  // 手动核销 -> 手动恢复至今日待复习队列
  const manuallyCleared = markMistakeClearedManually(wrong.mistake, '2026-12-23');
  assert.equal(isMistakeCleared(manuallyCleared), true);
  assert.equal(isMistakeDueToday(manuallyCleared, '2026-12-23'), false);

  const restored = restoreClearedMistake(manuallyCleared, '2026-12-23');
  assert.equal(isMistakeCleared(restored), false);
  assert.equal(restored.reviewState.intervalStep, 0);
  assert.equal(restored.reviewState.consecutiveCorrect, 0);
  assert.equal(restored.reviewState.nextReviewDate, '2026-12-23');
  assert.equal(isMistakeDueToday(restored, '2026-12-23'), true);
});

test('getDueMistakes and getReviewQueueStats handle today due list, overdue sorting, and exclude future/cleared items', () => {
  const today = '2026-12-23';
  const overdueOld = makeBaseMistake('m_overdue_old', {
    reviewState: { intervalStep: 0, consecutiveCorrect: 0, nextReviewDate: '2026-12-21', totalReviews: 0 },
  });
  const dueTodayZero = makeBaseMistake('m_due_0', {
    reviewState: { intervalStep: 0, consecutiveCorrect: 0, nextReviewDate: '2026-12-23', totalReviews: 0 },
  });
  const dueTodayOne = makeBaseMistake('m_due_1', {
    reviewState: { intervalStep: 1, consecutiveCorrect: 1, nextReviewDate: '2026-12-23', totalReviews: 1 },
  });
  const upcoming = makeBaseMistake('m_future', {
    reviewState: { intervalStep: 1, consecutiveCorrect: 1, nextReviewDate: '2026-12-26', totalReviews: 1 },
  });
  const cleared = makeBaseMistake('m_cleared', {
    status: 'mastered',
    reviewState: { intervalStep: 2, consecutiveCorrect: 2, nextReviewDate: '2026-12-21', clearedAt: '2026-12-20', totalReviews: 2 },
  });

  const list = [upcoming, cleared, dueTodayOne, dueTodayZero, overdueOld];
  const due = getDueMistakes(list, today);
  assert.deepEqual(
    due.map((m) => m.id),
    ['m_overdue_old', 'm_due_0', 'm_due_1'],
  );

  const stats = getReviewQueueStats(list, today);
  assert.equal(stats.total, 5);
  assert.equal(stats.clearedCount, 1);
  assert.equal(stats.activeQueueCount, 4);
  assert.equal(stats.dueTodayCount, 3);
  assert.equal(stats.streakOneCount, 2);
  assert.equal(stats.upcomingCount, 1);
  assert.equal(stats.nextDueDate, '2026-12-26');

  const overdueBadge = formatReviewScheduleBadge(overdueOld, today);
  assert.equal(overdueBadge.tone, 'overdue');
  assert.equal(overdueBadge.overdueDays, 2);
  assert.equal(formatReviewScheduleBadge(cleared, today).tone, 'cleared');
});

test('ensureReviewState automatically enrolls legacy mistakes without manual parent setup', () => {
  const today = '2026-12-23';

  // 1. 历史存量待攻克错题（无 reviewState）：按 updatedAt 优先（回退 createdAt）+ 1 天排入首轮队列
  const legacyByCreated = makeBaseMistake('m_leg_1', {
    createdAt: '2026-12-20',
    reviewState: undefined,
  });
  const rs1 = ensureReviewState(legacyByCreated, today);
  assert.equal(rs1.autoEnqueued, true);
  assert.equal(rs1.intervalStep, 0);
  assert.equal(rs1.consecutiveCorrect, 0);
  assert.equal(rs1.nextReviewDate, '2026-12-21');
  assert.equal(isMistakeDueToday(legacyByCreated, today), true);

  // 2. 带有较新 updatedAt 的存量错题：按最近更新时间排入首轮（2026-12-23 + 1 天 -> 明天复习）
  const legacyByUpdated = makeBaseMistake('m_leg_2', {
    createdAt: '2026-12-10',
    updatedAt: '2026-12-23',
    reviewState: undefined,
  });
  const rs2 = ensureReviewState(legacyByUpdated, today);
  assert.equal(rs2.nextReviewDate, '2026-12-24');
  assert.equal(isMistakeDueToday(legacyByUpdated, today), false);

  // 3. 历史已掌握错题（无 reviewState）：默认映射为已核销（Cleared），不再进入今日到期清单
  const legacyMastered = makeBaseMistake('m_leg_3', {
    status: 'mastered',
    createdAt: '2026-12-15',
    reviewState: undefined,
  });
  const rs3 = ensureReviewState(legacyMastered, today);
  assert.equal(rs3.consecutiveCorrect, 2);
  assert.equal(isMistakeCleared(legacyMastered), true);
  assert.equal(isMistakeDueToday(legacyMastered, today), false);
});

test('taggingHelper supports archive-first needsTagging fallback and userIdentity differentiates same-grade accounts', () => {
  // 不确定识别项应自动标记 needsTagging
  const uncertain = shouldMarkNeedsTagging({
    explicitNeedsTagging: true,
    explicitReason: '图片反光模糊',
    rawSubject: '数学',
    knowledgeNodeId: null,
  });
  assert.equal(uncertain.needsTagging, true);

  const missingSubject = shouldMarkNeedsTagging({
    rawSubject: '',
    knowledgeNodeId: null,
    errorTag: '审题',
    questionText: '一道题干完整的题目',
  });
  assert.equal(missingSubject.needsTagging, true);

  const confident = shouldMarkNeedsTagging({
    rawSubject: '数学',
    knowledgeNodeId: 'gs_5_geo_01',
    errorTag: '漏乘单价',
    questionText: '一块梯形菜地上底12米下底18米',
  });
  assert.equal(confident.needsTagging, false);

  const fallbackCard = buildNeedsTaggingMistake(
    {
      id: 'in_1',
      kind: 'photo',
      sourceChannel: 'feishu_bot',
      sourceLabel: '飞书收集群 · 图片',
      content: '',
      createdAt: '2026-12-23',
    },
    { currentGrade: '六年级' },
    'AI 识别超时先归档',
    { today: '2026-12-23' },
  );
  assert.equal(fallbackCard.needsTagging, true);
  assert.equal(fallbackCard.grade, '六年级');
  assert.equal(fallbackCard.reviewState.nextReviewDate, '2026-12-24');

  // 希希与小帅同为六年级男孩，必须有明显不同的主题色与徽章区分
  const xixiTheme = resolveAccountTheme({ id: 'u1', username: 'xixi' }, { name: '希希', gender: 'boy' });
  const shuaiTheme = resolveAccountTheme({ id: 'u2', username: 'xiaoshuai' }, { name: '小帅', gender: 'boy' });
  const meiTheme = resolveAccountTheme({ id: 'u3', username: 'xiaomei' }, { name: '小美', gender: 'girl' });
  assert.notEqual(xixiTheme.id, shuaiTheme.id);
  assert.notEqual(xixiTheme.accentHex, shuaiTheme.accentHex);
  assert.notEqual(shuaiTheme.id, meiTheme.id);
});
