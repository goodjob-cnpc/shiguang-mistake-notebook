import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeeklyParentReport,
  formatWeeklyReportText,
  formatWeeklyReportTitle,
} from '../src/services/weeklyReport.ts';

function makeMistake(overrides = {}) {
  return {
    id: overrides.id ?? 'm_1',
    grade: overrides.grade ?? '六年级',
    stage: overrides.stage ?? '小学',
    subject: overrides.subject ?? '数学',
    isAdvanced: false,
    knowledgeNodeId: overrides.knowledgeNodeId ?? null,
    errorDimension: overrides.errorDimension ?? '审题',
    errorTag: overrides.errorTag ?? '漏看条件',
    source: '课堂练习',
    questionText: overrides.questionText ?? '示例错题题干',
    wrongAnswer: '错误解法',
    correctAnswer: '正确答案',
    solutionSteps: ['步骤 1'],
    mnemonic: '先圈关键词',
    variants: [],
    status: overrides.status ?? 'pending',
    createdAt: overrides.createdAt ?? '2026-12-22',
    updatedAt: overrides.updatedAt ?? overrides.createdAt ?? '2026-12-22',
    reviewState: overrides.reviewState,
    needsTagging: overrides.needsTagging ?? false,
  };
}

const baseProfile = {
  name: '测试同学',
  nickname: '星际小探险',
  currentGrade: '六年级',
  school: '实验小学',
  stars: 85,
};

test('7-day vs 14-day period counts accurately compute new, cleared, rate, quizzes, and reflections', () => {
  const mistakes = [
    // 本周新增 & 待攻克（逾期，今日到期）
    makeMistake({
      id: 'm_new_pending',
      subject: '数学',
      errorDimension: '审题',
      createdAt: '2026-12-22',
      status: 'pending',
      reviewState: {
        intervalStep: 0,
        consecutiveCorrect: 0,
        nextReviewDate: '2026-12-23',
        totalReviews: 0,
      },
    }),
    // 本周核销（Cleared，1/2 -> 2/2）
    makeMistake({
      id: 'm_week_cleared',
      subject: '英语',
      errorDimension: '方法',
      createdAt: '2026-12-10',
      status: 'mastered',
      reviewState: {
        intervalStep: 2,
        consecutiveCorrect: 2,
        nextReviewDate: '2026-12-30',
        lastReviewedAt: '2026-12-23',
        clearedAt: '2026-12-23',
        totalReviews: 2,
      },
    }),
    // 10 天前新增（仅落在 14 天周期内）
    makeMistake({
      id: 'm_10d_ago',
      subject: '科学',
      errorDimension: '习惯',
      createdAt: '2026-12-14',
      status: 'pending',
      reviewState: {
        intervalStep: 1,
        consecutiveCorrect: 1,
        nextReviewDate: '2026-12-26',
        lastReviewedAt: '2026-12-23',
        totalReviews: 1,
      },
    }),
    // 20 天前已核销（不计入 7/14 天本周核销，但计入累计核销率）
    makeMistake({
      id: 'm_old_cleared',
      subject: '数学',
      errorDimension: '审题',
      createdAt: '2026-12-01',
      status: 'mastered',
      reviewState: {
        intervalStep: 3,
        consecutiveCorrect: 2,
        nextReviewDate: null,
        clearedAt: '2026-12-04',
        totalReviews: 2,
      },
    }),
  ];

  const quizRecords = [
    {
      id: 'q1',
      targetGrade: '六年级',
      subject: '数学',
      score: 80,
      masteredNodeIds: [],
      wrongQuestionIds: [],
      summary: '不错',
      createdAt: '2026-12-22',
    },
    {
      id: 'q2',
      targetGrade: '六年级',
      subject: '英语',
      score: 100,
      masteredNodeIds: [],
      wrongQuestionIds: [],
      summary: '全对',
      createdAt: '2026-12-24',
    },
    {
      id: 'q3',
      targetGrade: '六年级',
      subject: '科学',
      score: 60,
      masteredNodeIds: [],
      wrongQuestionIds: [],
      summary: '需复习',
      createdAt: '2026-12-14',
    },
  ];

  const reflections = [
    { id: 'r1', grade: '六年级', subject: '数学', content: '本周要画图审题', linkedDimension: '审题', createdAt: '2026-12-23' },
    { id: 'r2', grade: '六年级', subject: '通用', content: '十天前的思考', linkedDimension: '习惯', createdAt: '2026-12-14' },
  ];

  const r7 = buildWeeklyParentReport({
    userProfile: baseProfile,
    mistakes,
    reflections,
    quizRecords,
    knowledgeNodes: [],
    periodDays: 7,
    today: '2026-12-24',
  });

  assert.equal(r7.startDate, '2026-12-18');
  assert.equal(r7.endDate, '2026-12-24');
  assert.equal(r7.periodNewMistakes, 1);
  assert.equal(r7.periodClearedMistakes, 1);
  assert.equal(r7.periodReviewedMistakes, 2);
  assert.equal(r7.totalMistakes, 4);
  assert.equal(r7.totalCleared, 2);
  assert.equal(r7.overallClearRate, 50);
  assert.equal(r7.dueTodayCount, 1);
  assert.equal(r7.streakOneCount, 1);
  assert.equal(r7.periodQuizCount, 2);
  assert.equal(r7.periodQuizAvgScore, 90);
  assert.equal(r7.periodReflectionsCount, 1);

  const r14 = buildWeeklyParentReport({
    userProfile: baseProfile,
    mistakes,
    reflections,
    quizRecords,
    knowledgeNodes: [],
    periodDays: 14,
    today: '2026-12-24',
  });

  assert.equal(r14.startDate, '2026-12-11');
  assert.equal(r14.periodNewMistakes, 2);
  assert.equal(r14.periodQuizCount, 3);
  assert.equal(r14.periodQuizAvgScore, 80);
  assert.equal(r14.periodReflectionsCount, 2);
});

test('hotspot dimension detection and weak knowledge node ranking work deterministically', () => {
  const knowledgeNodes = [
    {
      id: 'n_low',
      system: '国家课标教材',
      grade: '六年级',
      subject: '数学',
      module: '分数',
      name: '分数除法应用题',
      status: 'need_work',
      source: 'mistake_linked',
      updatedAt: '2026-12-23',
    },
    {
      id: 'n_high',
      system: '国家课标教材',
      grade: '六年级',
      subject: '数学',
      module: '几何',
      name: '圆的面积与周长',
      status: 'need_work',
      source: 'mistake_linked',
      updatedAt: '2026-12-23',
    },
  ];
  const mistakes = [
    makeMistake({ id: 'm1', errorDimension: '审题', knowledgeNodeId: 'n_high', needsTagging: true }),
    makeMistake({ id: 'm2', errorDimension: '审题', knowledgeNodeId: 'n_high' }),
    makeMistake({ id: 'm3', errorDimension: '方法', knowledgeNodeId: 'n_low' }),
  ];

  const report = buildWeeklyParentReport({
    userProfile: baseProfile,
    mistakes,
    reflections: [],
    quizRecords: [],
    knowledgeNodes,
    periodDays: 7,
    today: '2026-12-24',
  });

  assert.equal(report.hotspotDimensions.length, 1);
  assert.equal(report.hotspotDimensions[0].dimension, '审题');
  assert.equal(report.weakNodes[0].nodeId, 'n_high');
  assert.equal(report.weakNodes[0].pendingMistakeCount, 2);
  assert.equal(report.weakNodes[1].nodeId, 'n_low');
  assert.equal(report.weakNodes[1].pendingMistakeCount, 1);
  assert.equal(report.needsTaggingCount, 1);
  assert.ok(report.parentActionItems.some((line) => line.includes('待补标')));
  assert.ok(report.parentActionItems.some((line) => line.includes('审题类')));
});

test('formatted title and text include key sections and leak no sensitive fields', () => {
  const report = buildWeeklyParentReport({
    userProfile: baseProfile,
    mistakes: [
      makeMistake({
        id: 'm1',
        subject: '英语',
        errorDimension: '习惯',
        knowledgeNodeId: 'eng_1',
        createdAt: '2026-12-23',
      }),
    ],
    reflections: [
      {
        id: 'r1',
        grade: '六年级',
        subject: '英语',
        content: '完形填空要联系上下文',
        linkedDimension: '习惯',
        createdAt: '2026-12-23',
      },
    ],
    quizRecords: [],
    knowledgeNodes: [
      {
        id: 'eng_1',
        system: '英语 KET/PET',
        grade: '六年级',
        subject: '英语',
        module: '阅读',
        name: 'PET 语境辨析',
        status: 'need_work',
        source: 'mistake_linked',
        updatedAt: '2026-12-23',
      },
    ],
    periodDays: 7,
    today: '2026-12-24',
  });

  const title = formatWeeklyReportTitle(report);
  const text = formatWeeklyReportText(report);

  assert.ok(title.includes('测试同学'));
  assert.ok(title.includes('小学六年级'));
  assert.ok(text.includes('【一、核心进度总览】'));
  assert.ok(text.includes('【二、分学科错题分布】'));
  assert.ok(text.includes('【三、四维错因透视】'));
  assert.ok(text.includes('【四、待攻克薄弱知识点】'));
  assert.ok(text.includes('【五、陪学行动清单】'));
  assert.ok(text.includes('【六、同期学习杂说精选】'));
  assert.ok(text.includes('PET 语境辨析'));
  for (const forbidden of ['password', 'feishu_chat_id', 'oc_', 'sgs2.', 'inviteCode']) {
    assert.equal(text.includes(forbidden), false);
    assert.equal(title.includes(forbidden), false);
  }
});

test('empty workspace produces zeroed metrics without NaN and gives positive guidance', () => {
  const report = buildWeeklyParentReport({
    userProfile: { ...baseProfile, stars: 0 },
    mistakes: [],
    reflections: [],
    quizRecords: [],
    knowledgeNodes: [],
    periodDays: 7,
    today: '2026-12-24',
  });

  assert.equal(report.totalMistakes, 0);
  assert.equal(report.overallClearRate, 0);
  assert.equal(report.periodQuizAvgScore, null);
  assert.equal(report.hotspotDimensions.length, 0);
  assert.equal(report.weakNodes.length, 0);
  assert.ok(report.parentActionItems.length >= 1);
  assert.equal(Number.isNaN(report.overallClearRate), false);
});
