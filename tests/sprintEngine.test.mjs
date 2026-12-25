import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_UNITS_LABEL,
  MCQ_CONSISTENCY_RULE,
  buildDiagnosticExamPrompt,
  buildLocalDiagnosticFallback,
  buildLocalQuickSheetFallback,
  buildLocalSprintGuideFallback,
  buildLocalTopicDeepDiveFallback,
  buildQuickSheetPrompt,
  buildSprintGuidePrompt,
  buildTopicDeepDivePrompt,
  convertDiagnosticQuestionToMistake,
  convertQuickSheetItemToMistake,
  convertSprintPracticeToMistake,
  evaluateSprintDiagnostic,
  extractJsonObjectText,
  extractQuickSheetUnits,
  filterOutEssayQuickSheetItems,
  getSprintGuideStats,
  isSprintAnswerCorrect,
  matchKnowledgeNodeForSprintItem,
  normalizeMcqAnswer,
  parseDiagnosticExamJson,
  parseQuickSheetJson,
  parseSprintGuideJson,
  parseTopicDeepDiveJson,
} from '../src/services/sprintEngine.ts';

test('Chinese vs Math prompts include subject-specific required sections', () => {
  const cnPrompt = buildSprintGuidePrompt({
    grade: '四年级',
    term: '上学期',
    subject: '语文',
    edition: '人教版（统编）',
    region: '江苏',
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
      region: '江苏',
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
      region: '江苏',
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
      region: '江苏',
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
      region: '江苏',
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
      region: '江苏',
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

test('MCQ_CONSISTENCY_RULE, normalizeMcqAnswer and isSprintAnswerCorrect enforce answer accuracy', () => {
  const divePrompt = buildTopicDeepDivePrompt(
    {
      id: 't1',
      section: '句子运用',
      title: '关联词辨析',
      frequency: 'high',
      summary: '区分充分与必要条件',
      examTypes: ['选择'],
      pitfalls: ['混用只要和只有'],
      mastery: 'unreviewed',
    },
    {
      grade: '四年级',
      term: '上学期',
      subject: '语文',
      edition: '人教版（统编）',
      region: '江苏',
    },
  );
  assert.ok(divePrompt.includes(MCQ_CONSISTENCY_RULE.slice(0, 12)));

  const opts = ['A. 只有…才…', 'B. 只要…就…', 'C. 因为…所以…', 'D. 虽然…但是…'];
  assert.equal(normalizeMcqAnswer('a', opts), 'A');
  assert.equal(normalizeMcqAnswer('答案：B.', opts), 'B');
  assert.equal(normalizeMcqAnswer('选C', opts), 'C');
  assert.equal(normalizeMcqAnswer('虽然…但是…', opts), 'D');
  assert.equal(isSprintAnswerCorrect({ answer: 'B.', options: opts }, 'B'), true);
  assert.equal(isSprintAnswerCorrect({ answer: 'B', options: opts }, 'A'), false);
  assert.equal(isSprintAnswerCorrect({ answer: '42' }, '42'), true);
});

test('matchKnowledgeNodeForSprintItem and parseSprintGuideJson auto-link knowledge nodes', () => {
  const nodes = [
    {
      id: 'node_frac_div',
      system: '国家课标教材',
      grade: '六年级',
      subject: '数学',
      module: '数与代数',
      name: '分数除法的计算与应用',
      status: 'unverified',
      source: 'seed',
      updatedAt: '2026-12-26',
    },
    {
      id: 'node_cn_other',
      system: '国家课标教材',
      grade: '六年级',
      subject: '语文',
      module: '积累',
      name: '古诗默写',
      status: 'unverified',
      source: 'seed',
      updatedAt: '2026-12-26',
    },
  ];
  assert.equal(
    matchKnowledgeNodeForSprintItem('分数除法计算', '数与代数', '六年级', '数学', nodes),
    'node_frac_div',
  );
  assert.equal(
    matchKnowledgeNodeForSprintItem('圆的面积', '图形', '六年级', '数学', nodes),
    null,
  );

  const raw = JSON.stringify({
    title: '六年级数学冲刺',
    sections: ['数与代数'],
    items: [
      {
        section: '数与代数',
        title: '分数除法',
        frequency: 'high',
        summary: '乘倒数',
        examTypes: ['计算'],
        pitfalls: ['忘变倒数'],
      },
    ],
  });
  const guide = parseSprintGuideJson(
    raw,
    { grade: '六年级', term: '上学期', subject: '数学', edition: '苏教版', region: '江苏' },
    'gemini',
    '2026-12-26',
    undefined,
    nodes,
  );
  assert.equal(guide.items[0].linkedNodeId, 'node_frac_div');
});

test('diagnostic prompt, parse backfill, traffic-light evaluation and uncertain mistake conversion', () => {
  const guide = buildLocalSprintGuideFallback(
    { grade: '六年级', term: '上学期', subject: '数学', edition: '苏教版', region: '江苏' },
    [],
    '2026-12-26',
  );
  const picked = guide.items.slice(0, 3);
  const prompt = buildDiagnosticExamPrompt(picked, guide);
  assert.ok(prompt.includes(MCQ_CONSISTENCY_RULE.slice(0, 12)));
  assert.ok(prompt.includes(picked[0].id));
  assert.ok(prompt.includes('概念辨析'));
  assert.ok(prompt.includes('易错陷阱'));

  // 故意只返回第 1 个考点的 2 道题，验证自动补齐到每点 3 题共 9 题
  const partialRaw = JSON.stringify({
    questions: [
      {
        topicId: picked[0].id,
        tier: '概念辨析',
        question: 'Q1',
        options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'],
        answer: '答案：B',
        analysis: '选 B',
      },
      {
        topicId: picked[0].id,
        tier: '典型应用',
        question: 'Q2',
        options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'],
        answer: 'C',
        analysis: '选 C',
      },
    ],
  });
  const qs = parseDiagnosticExamJson(partialRaw, picked, guide);
  assert.equal(qs.length, 9);
  assert.equal(qs[0].answer, 'B');

  // Topic 0: 3/3 正确且无拿不准 -> green
  // Topic 1: 3/3 正确但 1 题拿不准 -> yellow
  // Topic 2: 1/3 正确 -> red
  const answers = {};
  const t0 = qs.filter((q) => q.topicId === picked[0].id);
  const t1 = qs.filter((q) => q.topicId === picked[1].id);
  const t2 = qs.filter((q) => q.topicId === picked[2].id);
  for (const q of t0) answers[q.id] = q.answer;
  for (const q of t1) answers[q.id] = q.answer;
  answers[t2[0].id] = t2[0].answer;
  answers[t2[1].id] = t2[1].answer === 'A' ? 'B' : 'A';
  answers[t2[2].id] = t2[2].answer === 'A' ? 'B' : 'A';

  const report = evaluateSprintDiagnostic({
    guideId: guide.id,
    items: picked,
    questions: qs,
    answers,
    uncertainIds: [t1[0].id],
    engineUsed: 'local',
    today: '2026-12-26',
  });
  const r0 = report.topicResults.find((r) => r.topicId === picked[0].id);
  const r1 = report.topicResults.find((r) => r.topicId === picked[1].id);
  const r2 = report.topicResults.find((r) => r.topicId === picked[2].id);
  assert.equal(r0?.light, 'green');
  assert.equal(r0?.mastery, 'mastered');
  assert.equal(r1?.light, 'yellow');
  assert.equal(r1?.mastery, 'fuzzy');
  assert.equal(r2?.light, 'red');
  assert.equal(r2?.mastery, 'weak');
  assert.equal(report.uncertainCount, 1);

  const uncertainMistake = convertDiagnosticQuestionToMistake(
    t1[0],
    guide,
    `体检作答：${t1[0].answer}`,
    true,
    'n_test',
    '2026-12-26',
  );
  assert.ok(uncertainMistake.wrongAnswer.includes('猜对/拿不准'));
  assert.equal(uncertainMistake.knowledgeNodeId, 'n_test');
  assert.equal(uncertainMistake.reviewState?.nextReviewDate, '2026-12-27');

  const wrongMistake = convertDiagnosticQuestionToMistake(
    t2[1],
    guide,
    '体检作答：B',
    false,
    null,
    '2026-12-26',
  );
  assert.equal(wrongMistake.wrongAnswer, '体检作答：B');

  const fb = buildLocalDiagnosticFallback(picked, guide);
  assert.equal(fb.length, 9);
});

test('quick sheet excludes Chinese essays, supports Math units, and converts fuzzy items to mistakes', () => {
  const cnGuide = buildLocalSprintGuideFallback(
    { grade: '五年级', term: '上学期', subject: '语文', edition: '人教版（统编）', region: '江苏' },
    [],
    '2026-12-26',
  );
  const cnUnits = extractQuickSheetUnits(cnGuide);
  assert.equal(cnUnits[0].label, ALL_UNITS_LABEL);
  assert.ok(cnUnits[0].excludedEssayCount >= 1);
  assert.equal(cnUnits.some((u) => u.label.includes('习作')), false);

  const cnPrompt = buildQuickSheetPrompt(cnGuide, ALL_UNITS_LABEL, cnGuide.items.slice(0, 3));
  assert.ok(cnPrompt.includes('绝对禁止出现任何写作文'));

  const filtered = filterOutEssayQuickSheetItems(
    [
      { id: '1', type: '默写', prompt: '默写《山居秋暝》前两句', answer: '空山新雨后，天气晚来秋。', estMinutes: 1 },
      { id: '2', type: '口答', prompt: '请写一篇半命题作文《那一次，我真___》，不少于450字。', answer: '略', estMinutes: 10 },
    ],
    '语文',
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '1');

  const parsedCn = parseQuickSheetJson(
    JSON.stringify({
      title: '五年级语文快刷',
      estimatedMinutes: 10,
      items: [
        { type: '默写', prompt: '默写古诗易错句', answer: '示例', tip: '注意同音字', estMinutes: 1 },
        { type: '口答', prompt: '写一篇大作文，不少于500字', answer: '略', estMinutes: 10 },
      ],
    }),
    cnGuide,
    ALL_UNITS_LABEL,
    'gemini',
    '2026-12-26',
  );
  assert.equal(parsedCn.excludedEssay, true);
  assert.equal(parsedCn.items.length, 1);

  const mathGuide = buildLocalSprintGuideFallback(
    { grade: '六年级', term: '上学期', subject: '数学', edition: '苏教版', region: '江苏' },
    [],
    '2026-12-26',
  );
  const mathUnits = extractQuickSheetUnits(mathGuide);
  assert.equal(mathUnits[0].excludedEssayCount, 0);
  assert.ok(mathUnits.length >= 2);

  const mathFb = buildLocalQuickSheetFallback(mathGuide, ALL_UNITS_LABEL, '2026-12-26');
  assert.equal(mathFb.items.length, 8);
  assert.equal(mathFb.excludedEssay, false);

  const qMistake = convertQuickSheetItemToMistake(mathFb.items[0], mathFb, '2026-12-26');
  assert.equal(qMistake.status, 'pending');
  assert.equal(qMistake.reviewState?.nextReviewDate, '2026-12-27');
  assert.ok(qMistake.source.includes('10分钟快刷'));
});
