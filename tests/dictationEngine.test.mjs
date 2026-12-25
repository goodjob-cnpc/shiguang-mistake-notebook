import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDictationGradeJson,
  buildConsolidationDictationSheet,
  buildDictationExtractPrompt,
  buildDictationGradePrompt,
  convertDictationEntryToMistake,
  getDefaultDictationMode,
  getDictationStats,
  gradeDictationEntryOnline,
  parseDictationExtractJson,
  parsePastedWordListFallback,
} from '../src/services/dictationEngine.ts';

const baseParams = {
  guideId: 'sg_1',
  grade: '四年级',
  term: '上学期',
  subject: '语文',
  edition: '人教版（统编）',
  mode: 'pinyin_to_word',
  unitLabel: '第一单元',
  hasImages: false,
};

test('getDefaultDictationMode maps English to cn_to_en and Chinese/others to pinyin_to_word', () => {
  assert.equal(getDefaultDictationMode('英语'), 'cn_to_en');
  assert.equal(getDefaultDictationMode('英语 KET/PET'), 'cn_to_en');
  assert.equal(getDefaultDictationMode('语文'), 'pinyin_to_word');
  assert.equal(getDefaultDictationMode('数学'), 'pinyin_to_word');
});

test('buildDictationExtractPrompt covers all 3 modes and input sources', () => {
  const ocrPrompt = buildDictationExtractPrompt({ ...baseParams, hasImages: true });
  assert.ok(ocrPrompt.includes('OCR'));
  assert.ok(ocrPrompt.includes('看拼音写词语'));

  const polyPrompt = buildDictationExtractPrompt({
    ...baseParams,
    mode: 'word_to_pinyin',
    pastedText: '薄雾 闷雷',
  });
  assert.ok(polyPrompt.includes('薄雾 闷雷'));
  assert.ok(polyPrompt.includes('highlightChar'));

  const enPrompt = buildDictationExtractPrompt({
    ...baseParams,
    subject: '英语',
    mode: 'cn_to_en',
  });
  assert.ok(enPrompt.includes('英语看中文写单词'));
  assert.ok(enPrompt.includes('精选'));
});

test('parseDictationExtractJson deduplicates entries and initializes ungraded round 1 sheet', () => {
  const raw = '```json\n' + JSON.stringify({
    title: '第一单元听写卷',
    entries: [
      { unit: '第一单元', prompt: 'kuān kuò', answer: '宽阔', pitfallTip: '阔里有活' },
      { unit: '第一单元', prompt: 'kuān kuò', answer: '宽阔', pitfallTip: '重复项' },
      { unit: '第二单元', prompt: 'zhú jiàn', answer: '逐渐', pitfallTip: '逐里是豕' },
    ],
  }) + '\n```';

  const sheet = parseDictationExtractJson(raw, baseParams, 'gemini', '2026-12-26');
  assert.equal(sheet.round, 1);
  assert.equal(sheet.entries.length, 2);
  assert.equal(sheet.entries[0].verdict, 'ungraded');
  assert.equal(sheet.entries[1].unit, '第二单元');
  assert.equal(sheet.engineUsed, 'gemini');
});

test('parsePastedWordListFallback handles key-value pairs, plain words, and empty demo fallback', () => {
  const cnPairs = parsePastedWordListFallback('宽阔=kuān kuò\n笼罩 - lǒng zhào', baseParams, '2026-12-26');
  assert.equal(cnPairs.entries.length, 2);
  assert.equal(cnPairs.entries[0].prompt, 'kuān kuò');
  assert.equal(cnPairs.entries[0].answer, '宽阔');

  const enPairs = parsePastedWordListFallback(
    'apple - 苹果\n环境 = environment',
    { ...baseParams, subject: '英语', mode: 'cn_to_en' },
    '2026-12-26',
  );
  assert.equal(enPairs.entries[0].prompt, '苹果');
  assert.equal(enPairs.entries[0].answer, 'apple');
  assert.equal(enPairs.entries[1].prompt, '环境');
  assert.equal(enPairs.entries[1].answer, 'environment');

  const plainSpace = parsePastedWordListFallback('宽阔 笼罩 屹立', baseParams, '2026-12-26');
  assert.equal(plainSpace.entries.length, 3);
  assert.equal(plainSpace.entries[2].answer, '屹立');

  const emptyDemo = parsePastedWordListFallback('', baseParams, '2026-12-26');
  assert.ok(emptyDemo.entries.length >= 6);
  assert.equal(emptyDemo.engineUsed, 'local');
});

test('gradeDictationEntryOnline, applyDictationGradeJson and getDictationStats work accurately', () => {
  const sheet = parsePastedWordListFallback('', baseParams, '2026-12-26');
  const first = sheet.entries[0];
  assert.equal(gradeDictationEntryOnline(first, '宽阔', 'pinyin_to_word').verdict, 'correct');
  assert.equal(gradeDictationEntryOnline(first, '宽扩', 'pinyin_to_word').verdict, 'wrong');
  assert.equal(
    gradeDictationEntryOnline({ ...first, answer: 'Environment' }, 'environment', 'cn_to_en').verdict,
    'correct',
  );

  const gPrompt = buildDictationGradePrompt(sheet);
  assert.ok(gPrompt.includes(first.id));
  assert.ok(gPrompt.includes(first.answer));

  const gradedRaw = JSON.stringify({
    results: [
      { id: sheet.entries[0].id, studentWritten: '宽阔', verdict: 'correct' },
      { id: sheet.entries[1].id, studentWritten: '龙罩', verdict: 'wrong', errorNote: '笼写错偏旁' },
      { id: sheet.entries[2].id, studentWritten: '？', verdict: 'uncertain', errorNote: '字迹模糊' },
    ],
  });
  const result = applyDictationGradeJson(sheet, gradedRaw, '2026-12-26');
  assert.equal(result.gradedCount, 3);
  assert.equal(result.wrongCount, 2);
  assert.equal(result.sheet.gradedAt, '2026-12-26');

  const stats = getDictationStats(result.sheet);
  assert.equal(stats.correct, 1);
  assert.equal(stats.wrong, 1);
  assert.equal(stats.uncertain, 1);
  assert.equal(stats.ungraded, sheet.entries.length - 3);
});

test('buildConsolidationDictationSheet and convertDictationEntryToMistake close the Round-2 loop', () => {
  const sheet = parsePastedWordListFallback('', baseParams, '2026-12-26');
  assert.throws(() => buildConsolidationDictationSheet(sheet, '2026-12-26'));

  const graded = applyDictationGradeJson(
    sheet,
    JSON.stringify({
      results: [
        { id: sheet.entries[0].id, studentWritten: '宽阔', verdict: 'correct' },
        { id: sheet.entries[1].id, studentWritten: '龙罩', verdict: 'wrong', errorNote: '漏竹字头' },
        { id: sheet.entries[2].id, studentWritten: '', verdict: 'uncertain', errorNote: '没写清楚' },
      ],
    }),
    '2026-12-26',
  ).sheet;

  const round2 = buildConsolidationDictationSheet(graded, '2026-12-26');
  assert.equal(round2.round, 2);
  assert.equal(round2.sourceSheetId, graded.id);
  assert.equal(round2.entries.length, 2);
  assert.equal(round2.entries[0].verdict, 'ungraded');
  assert.ok(round2.entries[0].pitfallTip?.includes('漏竹字头'));

  const m1 = convertDictationEntryToMistake(graded.entries[1], graded, '2026-12-26');
  assert.ok(m1.questionText.includes('看拼音写词语'));
  assert.equal(m1.wrongAnswer, '龙罩');
  assert.equal(m1.correctAnswer, '笼罩');
  assert.equal(m1.reviewState?.nextReviewDate, '2026-12-27');
  assert.ok(m1.pitfalls && m1.pitfalls.includes('漏竹字头'));

  const m2 = convertDictationEntryToMistake(
    { id: 'x', unit: 'U1', prompt: '薄雾（薄）', answer: 'bó', hint: '书面语', verdict: 'wrong' },
    { grade: '四年级', term: '上学期', subject: '语文', mode: 'word_to_pinyin', unitLabel: 'U1', round: 1 },
    '2026-12-26',
  );
  assert.ok(m2.questionText.includes('给加点字/括号字注音'));

  const m3 = convertDictationEntryToMistake(
    { id: 'y', unit: 'U1', prompt: '环境 (n.)', answer: 'environment', hint: 'e____', verdict: 'wrong' },
    { grade: '四年级', term: '上学期', subject: '英语', mode: 'cn_to_en', unitLabel: 'U1', round: 1 },
    '2026-12-26',
  );
  assert.ok(m3.questionText.includes('看中文写英语单词'));
});
