import type {
  AIConfig,
  AIEngineUsed,
  DictationMode,
  DictationVerdict,
  Grade,
  Mistake,
  SprintDictationEntry,
  SprintDictationSheet,
  SprintTerm,
  Subject,
} from '../types/schema.ts';
import { formatGradeDisplay, getStageByGrade } from '../types/schema.ts';
import { createInitialReviewState, getLocalTodayIso } from './reviewQueue.ts';
import { extractJsonObjectText } from './sprintEngine.ts';

export const MAX_SAVED_DICTATION_SHEETS = 12;

export const DICTATION_MODE_META: Record<
  DictationMode,
  { label: string; shortLabel: string; frontDesc: string; answerDesc: string; placeholder: string }
> = {
  pinyin_to_word: {
    label: '看拼音写词语',
    shortLabel: '看拼音写词',
    frontDesc: '拼音 + 田字格书写区',
    answerDesc: '标准汉字写法',
    placeholder: '输入汉字词语',
  },
  word_to_pinyin: {
    label: '多音字看词写拼音',
    shortLabel: '看词注音',
    frontDesc: '加点/括号提示字 + 注音线',
    answerDesc: '准确声调拼音',
    placeholder: '输入带声调拼音，如 bó',
  },
  cn_to_en: {
    label: '英语看中文写单词',
    shortLabel: '中文写英文',
    frontDesc: '中文释义与词性 + 书写线',
    answerDesc: '英语拼写',
    placeholder: '输入英语单词或短语',
  },
};

export function getDefaultDictationMode(subject: Subject): DictationMode {
  if (subject === '英语' || subject === '英语 KET/PET') return 'cn_to_en';
  return 'pinyin_to_word';
}

export interface DictationExtractParams {
  guideId: string;
  grade: Grade;
  term: SprintTerm;
  subject: Subject;
  edition: string;
  mode: DictationMode;
  unitLabel: string;
  pastedText?: string;
  hasImages: boolean;
}

export function buildDictationExtractPrompt(params: DictationExtractParams): string {
  const gradeLabel = formatGradeDisplay(params.grade);
  const modeDesc =
    params.mode === 'pinyin_to_word'
      ? `模式「看拼音写词语」：prompt 填准确标调汉语拼音（如 "kuān kuò"），answer 填对应规范汉字词语（如 "宽阔"），pitfallTip 填易写错的笔画/偏旁或同音字提醒。`
      : params.mode === 'word_to_pinyin'
        ? `模式「多音字 / 易错字看词写拼音」：prompt 填含括号标出待注音字的词语（如 "薄雾（薄）"），highlightChar 填待注音单字（如 "薄"），answer 填该字在该词中的准确标调拼音（如 "bó"），hint 可填词义辨析提示，pitfallTip 填常见误读。`
        : `模式「英语看中文写单词」：prompt 填简洁中文释义与词性（如 "环境 (n.)"），answer 填正确英语单词/短语（如 "environment"），hint 可填首字母或音标提示，pitfallTip 填易拼错字母组合。`;

  const sourceInstruction = params.hasImages
    ? '请仔细 OCR 识别用户上传的课本写字表 / 识字表 / 单词表照片中的全部字词，按照片中的单元归类（若照片无单元标题则统一填「' +
      params.unitLabel +
      '」），切勿遗漏或编造照片里没有的无关词。'
    : params.pastedText && params.pastedText.trim()
      ? `请把下面用户粘贴的词表逐条整理为听写卷（全部保留，不要遗漏）：\n${params.pastedText.trim()}`
      : `用户未上传照片也未粘贴词表，请根据「${params.edition} · ${gradeLabel}${params.term}${params.subject}」教材，针对「${params.unitLabel}」精选 12~16 个最高频易错的核心${params.mode === 'cn_to_en' ? '单词/短语' : params.mode === 'word_to_pinyin' ? '多音字/易读错字' : '词语'}。`;

  return `你是一位严谨细心的${gradeLabel}${params.subject}听写命题老师。请生成一份可直接打印的听写卷数据，严格返回纯 JSON（不要任何 markdown 解释文字）。

教材与范围：${params.edition} · ${gradeLabel}${params.term} · ${params.unitLabel}
${modeDesc}
${sourceInstruction}

JSON 格式要求：
{
  "title": "${gradeLabel}${params.subject} · ${params.unitLabel}${DICTATION_MODE_META[params.mode].label}听写卷",
  "entries": [
    {
      "unit": "所属单元名，如 第一单元",
      "prompt": "卷面展示的题目提示",
      "answer": "标准答案",
      "highlightChar": "可选：word_to_pinyin 模式下的待注音单字",
      "hint": "可选：词义或首字母提示",
      "pitfallTip": "1句易错提醒"
    }
  ]
}
最多输出 40 条。确保汉语拼音声调位置 100% 规范（a o e i u ü 规则）。`;
}

export function parseDictationExtractJson(
  rawText: string,
  params: DictationExtractParams,
  engineUsed: AIEngineUsed,
  today = getLocalTodayIso(),
  fallbackReason?: string,
): SprintDictationSheet {
  const cleaned = extractJsonObjectText(rawText);
  const parsed = JSON.parse(cleaned) as {
    title?: string;
    entries?: Array<Record<string, unknown>>;
  };
  const rawEntries = Array.isArray(parsed.entries) ? parsed.entries : [];
  if (rawEntries.length === 0) {
    throw new Error('AI 未提取到有效听写词条');
  }

  const sheetId = `sds_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const seen = new Set<string>();
  const entries: SprintDictationEntry[] = [];

  for (let i = 0; i < rawEntries.length && entries.length < 40; i += 1) {
    const raw = rawEntries[i];
    const prompt = String(raw.prompt ?? '').trim();
    const answer = String(raw.answer ?? '').trim();
    if (!prompt && !answer) continue;
    const finalPrompt = prompt || answer;
    const finalAnswer = answer || prompt;
    const dedupKey = `${finalPrompt.toLowerCase()}::${finalAnswer.toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    entries.push({
      id: `${sheetId}_e${entries.length + 1}`,
      unit: String(raw.unit ?? '').trim() || params.unitLabel,
      prompt: finalPrompt,
      answer: finalAnswer,
      highlightChar:
        typeof raw.highlightChar === 'string' && raw.highlightChar.trim()
          ? raw.highlightChar.trim().slice(0, 2)
          : undefined,
      hint:
        typeof raw.hint === 'string' && raw.hint.trim()
          ? raw.hint.trim()
          : undefined,
      pitfallTip:
        typeof raw.pitfallTip === 'string' && raw.pitfallTip.trim()
          ? raw.pitfallTip.trim()
          : undefined,
      verdict: 'ungraded',
    });
  }

  if (entries.length === 0) {
    throw new Error('听写词条格式无效');
  }

  return {
    id: sheetId,
    guideId: params.guideId,
    title:
      parsed.title?.trim() ||
      `${formatGradeDisplay(params.grade)}${params.subject} · ${params.unitLabel}${DICTATION_MODE_META[params.mode].label}`,
    subject: params.subject,
    grade: params.grade,
    term: params.term,
    mode: params.mode,
    unitLabel: params.unitLabel,
    round: 1,
    entries,
    engineUsed,
    fallbackReason,
    createdAt: today,
  };
}

function buildCuratedOfflineEntries(params: DictationExtractParams): Array<Omit<SprintDictationEntry, 'id' | 'verdict'>> {
  if (params.mode === 'cn_to_en') {
    return [
      { unit: params.unitLabel, prompt: '环境 (n.)', answer: 'environment', hint: 'e____', pitfallTip: '注意中间字母 ir 与 on 顺序' },
      { unit: params.unitLabel, prompt: '不同的 (adj.)', answer: 'different', hint: 'd____', pitfallTip: '双写 ff，末尾是 ent' },
      { unit: params.unitLabel, prompt: '重要的 (adj.)', answer: 'important', hint: 'i____', pitfallTip: '末尾是 ant，不是 ent' },
      { unit: params.unitLabel, prompt: '星期三 (n.)', answer: 'Wednesday', hint: 'W____', pitfallTip: '首字母大写，d 不发音但不能漏写' },
      { unit: params.unitLabel, prompt: '图书馆 (n.)', answer: 'library', hint: 'l____', pitfallTip: '注意两个 r：lib-ra-ry' },
      { unit: params.unitLabel, prompt: '练习 (v./n.)', answer: 'practice', hint: 'p____', pitfallTip: '留意字母 c 的拼写' },
    ];
  }
  if (params.mode === 'word_to_pinyin') {
    return [
      { unit: params.unitLabel, prompt: '薄雾（薄）', highlightChar: '薄', answer: 'bó', hint: '书面/单音词多读 bó', pitfallTip: '“薄荷”读 bò，“厚薄”读 báo' },
      { unit: params.unitLabel, prompt: '闷雷（闷）', highlightChar: '闷', answer: 'mēn', hint: '声音低沉/气压低读 mēn', pitfallTip: '心烦苦闷读 mèn' },
      { unit: params.unitLabel, prompt: '风号浪吼（号）', highlightChar: '号', answer: 'háo', hint: '大声哭叫/风声读 háo', pitfallTip: '号角、记号读 hào' },
      { unit: params.unitLabel, prompt: '隆隆（隆）', highlightChar: '隆', answer: 'lóng', hint: '形容沉重声音', pitfallTip: '“黑咕隆咚”读 lōng' },
      { unit: params.unitLabel, prompt: '系数（系）', highlightChar: '系', answer: 'xì', hint: '关联/系统读 xì', pitfallTip: '系鞋带读 jì' },
      { unit: params.unitLabel, prompt: '弯曲（曲）', highlightChar: '曲', answer: 'qū', hint: '不直/弯折读 qū', pitfallTip: '歌曲、乐曲读 qǔ' },
    ];
  }
  return [
    { unit: params.unitLabel, prompt: 'kuān kuò', answer: '宽阔', pitfallTip: '“阔”里是“活”，不要漏三点水' },
    { unit: params.unitLabel, prompt: 'lǒng zhào', answer: '笼罩', pitfallTip: '“罩”下方是“卓”，不要写成“早”' },
    { unit: params.unitLabel, prompt: 'yì lì', answer: '屹立', pitfallTip: '左“山”右“乞”，勿写少横画' },
    { unit: params.unitLabel, prompt: 'zhú jiàn', answer: '逐渐', pitfallTip: '“逐”里面是“豕”，别多一点' },
    { unit: params.unitLabel, prompt: 'pú tao', answer: '葡萄', pitfallTip: '“萄”里面是“缶”，声调注意轻声' },
    { unit: params.unitLabel, prompt: 'zhuāng jia', answer: '庄稼', pitfallTip: '“稼”是禾木旁，不要写成“家”' },
  ];
}

export function parsePastedWordListFallback(
  pastedText: string,
  params: DictationExtractParams,
  today = getLocalTodayIso(),
  fallbackReason?: string,
): SprintDictationSheet {
  const sheetId = `sds_local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const rawTokens = pastedText
    .split(/[\n\r,，、;；]+/)
    .map((line) => line.trim())
    .filter(Boolean);

  // 如果只有一行且空格分隔多个纯词（无 = / - 分隔符），拆分为独立词条
  const expanded: string[] = [];
  for (const token of rawTokens) {
    if (!/[=：:\-|｜]/.test(token) && /\s+/.test(token)) {
      const parts = token.split(/\s+/).map((s) => s.trim()).filter(Boolean);
      // 仅当拆分后的部分不含明显整句时拆开
      if (parts.length >= 2 && parts.every((p) => p.length <= 16)) {
        expanded.push(...parts);
        continue;
      }
    }
    expanded.push(token);
  }

  let rawEntries: Array<Omit<SprintDictationEntry, 'id' | 'verdict'>> = [];

  for (const item of expanded.slice(0, 40)) {
    const pair = item.match(/^(.+?)\s*[=：:\-|｜]\s*(.+)$/);
    if (pair) {
      const left = pair[1].trim();
      const right = pair[2].trim();
      if (params.mode === 'cn_to_en') {
        const leftIsAscii = /^[A-Za-z\s'-]+$/.test(left);
        rawEntries.push({
          unit: params.unitLabel,
          prompt: leftIsAscii ? right : left,
          answer: leftIsAscii ? left : right,
          pitfallTip: '注意单词字母拼写与大小写',
        });
      } else {
        rawEntries.push({
          unit: params.unitLabel,
          prompt: right,
          answer: left,
          pitfallTip: '核对易错笔画、声调与同音字',
        });
      }
    } else {
      rawEntries.push({
        unit: params.unitLabel,
        prompt: params.mode === 'pinyin_to_word' ? `（待 AI 注音）${item}` : item,
        answer: item,
        pitfallTip: '联网登录 AI 后可自动补全标准拼音/释义与易错提醒',
      });
    }
  }

  if (rawEntries.length === 0) {
    rawEntries = buildCuratedOfflineEntries(params);
  }

  return {
    id: sheetId,
    guideId: params.guideId,
    title: `${formatGradeDisplay(params.grade)}${params.subject} · ${params.unitLabel}${DICTATION_MODE_META[params.mode].label}`,
    subject: params.subject,
    grade: params.grade,
    term: params.term,
    mode: params.mode,
    unitLabel: params.unitLabel,
    round: 1,
    entries: rawEntries.map((entry, idx) => ({
      ...entry,
      id: `${sheetId}_e${idx + 1}`,
      verdict: 'ungraded',
    })),
    engineUsed: 'local',
    fallbackReason,
    createdAt: today,
  };
}

export async function generateDictationSheet(
  params: DictationExtractParams,
  imageDataUrls: string[],
  aiConfig: AIConfig,
  callMultimodalJson: (
    prompt: string,
    images: string[],
    cfg: AIConfig,
    timeoutMs?: number,
  ) => Promise<{ text: string; modelName: string }>,
): Promise<SprintDictationSheet> {
  const today = getLocalTodayIso();
  try {
    const prompt = buildDictationExtractPrompt({ ...params, hasImages: imageDataUrls.length > 0 });
    const { text } = await callMultimodalJson(prompt, imageDataUrls, aiConfig, 45000);
    return parseDictationExtractJson(text, params, 'gemini', today);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'AI 暂不可用，已切换本地词表解析';
    return parsePastedWordListFallback(params.pastedText ?? '', params, today, reason);
  }
}

export function buildDictationGradePrompt(sheet: SprintDictationSheet): string {
  const modeRule =
    sheet.mode === 'pinyin_to_word'
      ? '严格逐笔核对汉字正误（错别字、少笔画、偏旁写错、同音替代一律判 wrong）。'
      : sheet.mode === 'word_to_pinyin'
        ? '严格核对声母、韵母、声调与标调位置（声调错或漏标一律判 wrong）。'
        : '严格核对英语单词拼写（漏字母、多字母、字母颠倒一律判 wrong，大小写非专有名词不扣分）。';

  const list = sheet.entries
    .map(
      (entry, idx) =>
        `${idx + 1}. id="${entry.id}" | 题面="${entry.prompt}" | 标准答案="${entry.answer}"`,
    )
    .join('\n');

  return `你是一位非常仔细的小学/中学听写批改老师。请对照下方标准听写清单，认真识别照片中学生手写的每个答案并逐词判分，严格返回纯 JSON（不要 markdown 解释）。

模式：${DICTATION_MODE_META[sheet.mode].label}
判分规则：${modeRule}
若字迹模糊确实无法看清，可判为 "uncertain" 并在 errorNote 注明原因；未作答判 "wrong" 并写 "未写"。

听写清单（共 ${sheet.entries.length} 词）：
${list}

严格输出 JSON：
{
  "results": [
    {
      "id": "必须与上方 id 完全一致",
      "studentWritten": "识别到的学生手写内容",
      "verdict": "correct | wrong | uncertain",
      "errorNote": "若 wrong/uncertain，用一句话指出错在哪里"
    }
  ]
}`;
}

export function applyDictationGradeJson(
  sheet: SprintDictationSheet,
  rawText: string,
  today = getLocalTodayIso(),
): { sheet: SprintDictationSheet; gradedCount: number; wrongCount: number } {
  const cleaned = extractJsonObjectText(rawText);
  const parsed = JSON.parse(cleaned) as { results?: Array<Record<string, unknown>> };
  const rawResults = Array.isArray(parsed.results) ? parsed.results : [];
  if (rawResults.length === 0) {
    throw new Error('AI 未返回听写批改结果');
  }

  const byId = new Map<string, Record<string, unknown>>();
  for (const r of rawResults) {
    const id = String(r.id ?? '').trim();
    if (id) byId.set(id, r);
  }

  let gradedCount = 0;
  let wrongCount = 0;

  const nextEntries = sheet.entries.map((entry) => {
    const res = byId.get(entry.id);
    if (!res) return entry;
    const rawVerdict = String(res.verdict ?? '').trim().toLowerCase();
    let verdict: DictationVerdict = 'uncertain';
    if (rawVerdict === 'correct' || rawVerdict.includes('对') || rawVerdict === 'right') {
      verdict = 'correct';
    } else if (rawVerdict === 'wrong' || rawVerdict.includes('错')) {
      verdict = 'wrong';
    }
    gradedCount += 1;
    if (verdict === 'wrong' || verdict === 'uncertain') wrongCount += 1;

    return {
      ...entry,
      verdict,
      studentWritten:
        typeof res.studentWritten === 'string' ? res.studentWritten.trim() : entry.studentWritten,
      errorNote:
        typeof res.errorNote === 'string' && res.errorNote.trim()
          ? res.errorNote.trim()
          : undefined,
    };
  });

  return {
    sheet: {
      ...sheet,
      entries: nextEntries,
      gradedAt: today,
    },
    gradedCount,
    wrongCount,
  };
}

export async function gradeDictationPhoto(
  sheet: SprintDictationSheet,
  imageDataUrls: string[],
  aiConfig: AIConfig,
  callMultimodalJson: (
    prompt: string,
    images: string[],
    cfg: AIConfig,
    timeoutMs?: number,
  ) => Promise<{ text: string; modelName: string }>,
): Promise<{ sheet: SprintDictationSheet; gradedCount: number; wrongCount: number }> {
  if (imageDataUrls.length === 0) {
    throw new Error('请先拍照或上传听写纸照片');
  }
  const prompt = buildDictationGradePrompt(sheet);
  const { text } = await callMultimodalJson(prompt, imageDataUrls, aiConfig, 45000);
  return applyDictationGradeJson(sheet, text, getLocalTodayIso());
}

export function gradeDictationEntryOnline(
  entry: SprintDictationEntry,
  written: string,
  mode: DictationMode,
): { verdict: DictationVerdict; errorNote?: string } {
  const cleanWritten = written.trim();
  const cleanExpected = entry.answer.trim();
  if (!cleanWritten) {
    return { verdict: 'wrong', errorNote: '未作答' };
  }
  if (mode === 'cn_to_en') {
    const ok = cleanWritten.toLowerCase() === cleanExpected.toLowerCase();
    return ok
      ? { verdict: 'correct' }
      : { verdict: 'wrong', errorNote: `拼写有误（写了 "${cleanWritten}"，应为 "${cleanExpected}"）` };
  }
  const normW = cleanWritten.replace(/\s+/g, '');
  const normE = cleanExpected.replace(/\s+/g, '');
  const ok = normW === normE;
  return ok
    ? { verdict: 'correct' }
    : {
        verdict: 'wrong',
        errorNote:
          mode === 'word_to_pinyin'
            ? `注音或声调有误（写了 "${cleanWritten}"，应为 "${cleanExpected}"）`
            : `字形或用字有误（写了 "${cleanWritten}"，应为 "${cleanExpected}"）`,
      };
}

export interface DictationStats {
  total: number;
  graded: number;
  correct: number;
  wrong: number;
  uncertain: number;
  ungraded: number;
}

export function getDictationStats(sheet: SprintDictationSheet): DictationStats {
  let correct = 0;
  let wrong = 0;
  let uncertain = 0;
  let ungraded = 0;
  for (const e of sheet.entries) {
    if (e.verdict === 'correct') correct += 1;
    else if (e.verdict === 'wrong') wrong += 1;
    else if (e.verdict === 'uncertain') uncertain += 1;
    else ungraded += 1;
  }
  return {
    total: sheet.entries.length,
    graded: correct + wrong + uncertain,
    correct,
    wrong,
    uncertain,
    ungraded,
  };
}

export function buildConsolidationDictationSheet(
  sourceSheet: SprintDictationSheet,
  today = getLocalTodayIso(),
): SprintDictationSheet {
  const wrongEntries = sourceSheet.entries.filter(
    (e) => e.verdict === 'wrong' || e.verdict === 'uncertain',
  );
  if (wrongEntries.length === 0) {
    throw new Error('当前听写卷没有错词或待确认字词，无需生成巩固卷！');
  }
  const nextRound = sourceSheet.round + 1;
  const newId = `sds_r${nextRound}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id: newId,
    guideId: sourceSheet.guideId,
    title: `${sourceSheet.unitLabel} · 第 ${nextRound} 轮错词巩固卷`,
    subject: sourceSheet.subject,
    grade: sourceSheet.grade,
    term: sourceSheet.term,
    mode: sourceSheet.mode,
    unitLabel: sourceSheet.unitLabel,
    round: nextRound,
    sourceSheetId: sourceSheet.id,
    entries: wrongEntries.map((e, idx) => ({
      id: `${newId}_e${idx + 1}`,
      unit: e.unit,
      prompt: e.prompt,
      answer: e.answer,
      highlightChar: e.highlightChar,
      hint: e.hint,
      pitfallTip: [e.errorNote, e.pitfallTip].filter(Boolean).join('；') || undefined,
      verdict: 'ungraded',
    })),
    engineUsed: sourceSheet.engineUsed,
    createdAt: today,
  };
}

export function convertDictationEntryToMistake(
  entry: SprintDictationEntry,
  sheet: Pick<SprintDictationSheet, 'grade' | 'term' | 'subject' | 'mode' | 'unitLabel' | 'round'>,
  today = getLocalTodayIso(),
): Mistake {
  const stage = getStageByGrade(sheet.grade);
  const questionText =
    sheet.mode === 'pinyin_to_word'
      ? `看拼音写词语：${entry.prompt}`
      : sheet.mode === 'word_to_pinyin'
        ? `给加点字/括号字注音：${entry.prompt}${entry.hint ? `（提示：${entry.hint}）` : ''}`
        : `看中文写英语单词：${entry.prompt}${entry.hint ? `（提示：${entry.hint}）` : ''}`;

  const pitfalls = [entry.errorNote, entry.pitfallTip]
    .map((x) => (x ?? '').trim())
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .slice(0, 3);

  const wrongAnswer = entry.studentWritten?.trim()
    ? entry.studentWritten.trim()
    : `第 ${sheet.round} 轮听写写错/未写`;

  return {
    id: `m_dt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    grade: sheet.grade,
    stage,
    subject: sheet.subject,
    isAdvanced: false,
    knowledgeNodeId: null,
    errorDimension: '习惯',
    errorTag: DICTATION_MODE_META[sheet.mode].shortLabel,
    source: `听写工坊 · ${sheet.unitLabel}（第${sheet.round}轮）`,
    questionText,
    wrongAnswer,
    correctAnswer: entry.answer,
    solutionSteps: [
      entry.errorNote
        ? `错因记录：${entry.errorNote}。标准写法/读音：${entry.answer}。`
        : `标准写法/读音：${entry.answer}。建议抄写 2 遍并在二轮巩固卷中遮盖复默。`,
    ],
    mnemonic: entry.pitfallTip || '听写错词隔天再默一遍，连续 2 次全对即核销。',
    pitfalls: pitfalls.length > 0 ? pitfalls : undefined,
    variants: [],
    status: 'pending',
    createdAt: today,
    updatedAt: today,
    reviewState: createInitialReviewState(today, today),
  };
}
