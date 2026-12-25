import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalSprintGuideFallback,
  buildLocalTopicDeepDiveFallback,
  buildSprintGuidePrompt,
  buildTopicDeepDivePrompt,
  convertSprintPracticeToMistake,
  extractJsonObjectText,
  getSprintGuideStats,
  parseSprintGuideJson,
  parseTopicDeepDiveJson,
} from '../src/services/sprintEngine.ts';

test('Chinese vs Math prompts include subject-specific required sections', () => {
  const cnPrompt = buildSprintGuidePrompt({
    grade: '四年级',
    term: '上学期',
    subject: '语文',
    edition: '人教版（统编）',
    region: '江苏 / 无锡',
  });
  assert.ok(cnPrompt.includes('字词基础与多音字'));
  assert.ok(cnPrompt.includes('必背古诗文'));
  assert.ok(cnPrompt.includes('阅读理解要素'));
  assert.ok(cnPrompt.includes('期末习作高频方向与素材'));

  const mathPrompt = buildSprintGuidePrompt({
    grade: '四年级',
    term: '上学期',
    subject: '数学',
    edition: '沪教版',
    region: '上海',
  });
  assert.ok(mathPrompt.includes('高频（high）'));
  assert.ok(mathPrompt.includes('中频（medium）'));
  assert.ok(mathPrompt.includes('低频（low）'));
  assert.ok(mathPrompt.includes('KaTeX'));

  const essayDivePrompt = buildTopicDeepDivePrompt(
    {
      id: 'i1',
      section: '期末习作高频方向与素材',
      title: '写事类高频命题与素材',
      frequency: 'high',
      summary: '准备万能素材',
      examTypes: ['半命题作文'],
      pitfalls: ['流水账'],
      mastery: 'weak',
    },
    {
      grade: '四年级',
      term: '上学期',
      subject: '语文',
      edition: '人教版（统编）',
      region: '江苏 / 无锡',
    },
  );
  assert.ok(essayDivePrompt.includes('essayMaterials'));
  assert.ok(essayDivePrompt.includes('6 个万能核心作文素材'));
});

test('extractJsonObjectText and parseSprintGuideJson handle fenced JSON and defaults cleanly', () => {
  const raw = '好的，以下是考点：\n```json\n{"title":"六年级数学冲刺","overview":"先抓高频","sections":["分数计算"],"items":[{"section":"分数计算","title":"分数除法","frequency":"高频","summary":"除以一个数等于乘它的倒数","examTypes":["计算"],"pitfalls":["忘记变倒数","漏化简"]}]}\n```';
  assert.equal(extractJsonObjectText(raw).startsWith('{'), true);

  const guide = parseSprintGuideJson(
    raw,
    {
      grade: '六年级',
      term: '上学期',
      subject: '数学',
      edition: '苏教版',
      region: '江苏 / 无锡',
    },
    'gemini',
    '2026-12-26',
  );
  assert.equal(guide.title, '六年级数学冲刺');
  assert.equal(guide.items.length, 1);
  assert.equal(guide.items[0].frequency, 'high');
  assert.equal(guide.items[0].mastery, 'unreviewed');
  assert.deepEqual(guide.items[0].pitfalls, ['忘记变倒数', '漏化简']);
  assert.equal(guide.engineUsed, 'gemini');
});

test('parseTopicDeepDiveJson parses essayMaterials and 3 practice questions safely', () => {
  const raw = JSON.stringify({
    conceptExplain: '关联词先辨逻辑关系',
    examPatterns: ['选择填空'],
    pitfalls: ['只要…就… 与 只有…才… 混用'],
    mnemonic: '充分用只要，必要用只有',
    essayMaterials: [
      { theme: '一项本领', angle: '《我学会了___》', example: '写一次失败后的突破' },
    ],
    questions: [
      {
        question: '___努力，___能成功。',
        options: ['A. 只有…才…', 'B. 因为…所以…'],
        answer: 'A',
        analysis: '努力是成功的必要条件',
        pitfallTip: '区分充分条件与必要条件',
      },
      { question: '第2题', answer: 'B', analysis: '解析2' },
      { question: '第3题', answer: 'C', analysis: '解析3' },
    ],
  });

  const dive = parseTopicDeepDiveJson(raw, 'topic_1', 'gemini', '2026-12-26');
  assert.equal(dive.questions.length, 3);
  assert.equal(dive.essayMaterials?.length, 1);
  assert.equal(dive.questions[0].pitfallTip, '区分充分条件与必要条件');
  assert.equal(dive.engineUsed, 'gemini');
});

test('local fallbacks generate complete Chinese 6-section guide, Math guide, and 6 essay materials', () => {
  const cnGuide = buildLocalSprintGuideFallback(
    {
      grade: '四年级',
      term: '上学期',
      subject: '语文',
      edition: '人教版（统编）',
      region: '江苏 / 无锡',
    },
    [],
    '2026-12-26',
    '离线测试',
  );
  assert.equal(cnGuide.sections.length, 6);
  assert.ok(cnGuide.items.length >= 6);
  assert.equal(cnGuide.engineUsed, 'local');

  const essayItem = cnGuide.items.find((i) => i.section.includes('习作'));
  assert.ok(essayItem);
  const essayDive = buildLocalTopicDeepDiveFallback(essayItem, cnGuide, '2026-12-26');
  assert.equal(essayDive.essayMaterials?.length, 6);
  assert.equal(essayDive.questions.length, 3);

  const mathGuide = buildLocalSprintGuideFallback(
    {
      grade: '六年级',
      term: '上学期',
      subject: '数学',
      edition: '苏教版',
      region: '江苏 / 无锡',
    },
    [
      {
        id: 'n1',
        system: '国家课标教材',
        grade: '六年级',
        subject: '数学',
        module: '图形与几何',
        name: '圆的周长与面积',
        status: 'unverified',
        source: 'seed',
        updatedAt: '2026-12-26',
      },
    ],
    '2026-12-26',
  );
  const stats = getSprintGuideStats(mathGuide);
  assert.ok(stats.total >= 4);
  assert.ok(stats.highCount >= 1);
  assert.equal(mathGuide.items[0].linkedNodeId, 'n1');
});

test('convertSprintPracticeToMistake populates pitfalls and +1 day initial review queue', () => {
  const cnGuide = buildLocalSprintGuideFallback(
    {
      grade: '五年级',
      term: '上学期',
      subject: '语文',
      edition: '人教版（统编）',
      region: '江苏 / 无锡',
    },
    [],
    '2026-12-26',
  );
  const item = cnGuide.items[2];
  const dive = buildLocalTopicDeepDiveFallback(item, cnGuide, '2026-12-26');
  const mistake = convertSprintPracticeToMistake(
    dive.questions[0],
    item,
    cnGuide,
    '自测误选 B',
    '2026-12-26',
  );
  assert.equal(mistake.grade, '五年级');
  assert.equal(mistake.subject, '语文');
  assert.equal(mistake.status, 'pending');
  assert.ok(mistake.pitfalls && mistake.pitfalls.length >= 1 && mistake.pitfalls.length <= 3);
  assert.equal(mistake.reviewState?.intervalStep, 0);
  assert.equal(mistake.reviewState?.consecutiveCorrect, 0);
  assert.equal(mistake.reviewState?.nextReviewDate, '2026-12-27');
});
