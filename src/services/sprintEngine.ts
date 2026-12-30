import type {
  AIConfig,
  AIEngineUsed,
  ExamFrequency,
  Grade,
  KnowledgeNode,
  Mistake,
  SprintDiagnosticLight,
  SprintDiagnosticQuestion,
  SprintDiagnosticReport,
  SprintDiagnosticTier,
  SprintDiagnosticTopicResult,
  SprintEssayMaterial,
  SprintGuide,
  SprintKnowledgeItem,
  SprintPointMastery,
  SprintPracticeQuestion,
  SprintQuickSheet,
  SprintQuickSheetItem,
  SprintQuickSheetItemType,
  SprintTerm,
  SprintTopicDeepDive,
  Subject,
} from '../types/schema.ts';
import { formatGradeDisplay, getStageByGrade } from '../types/schema.ts';
import { createInitialReviewState, getLocalTodayIso } from './reviewQueue.ts';
import { isAnswerEquivalent } from './answerMatch.ts';
import { repairJsonLatexEscapes } from './latexSanitizer.ts';

export const MAX_SPRINT_GUIDES = 12;
export const MAX_DIAGNOSTIC_TOPICS_PER_RUN = 6;
export const MAX_SAVED_DIAGNOSTIC_REPORTS = 6;
export const MAX_SAVED_QUICK_SHEETS = 10;
export const ALL_UNITS_LABEL = '全册高频 10 分钟速刷';

export const MCQ_CONSISTENCY_RULE = `【选择题答案一致性强制规则】
1. 尽量使用正向提问；只有考点专门考查否定判断时才使用“不正确/不属于/错误的是”。
2. 确定 "answer" 前，必须逐项核验 A/B/C/D 四个选项的对错，确保唯一正确且与 "analysis" 的结论完全一致（严禁选项文字与字母张冠李戴）。
3. 选择题 options 统一写成 "A. ..."、"B. ..."、"C. ..."、"D. ..." 格式，"answer" 只输出单个大写字母 "A" / "B" / "C" / "D"。`;

export function normalizeMcqAnswer(rawAnswer: string, options?: string[]): string {
  const trimmed = String(rawAnswer ?? '').trim();
  if (!trimmed) return '';
  if (!options || options.length === 0) return trimmed;

  // 精确匹配单个大写/小写字母
  if (/^[A-Da-d]$/.test(trimmed)) return trimmed.toUpperCase();

  // 匹配 "A." / "A、" / "选B" / "答案：C" / "(D)" 等格式
  const labeled = trimmed.match(/(?:答案|正确选项|应选|故选|选)?\s*[:：]?\s*[（(【\[]?\s*([A-Da-d])\s*[）)】\]]?(?:[\.、。:：\s]|$)/);
  if (labeled && labeled[1]) {
    // 防止普通英文单词误匹配：若整串明显是英文词且无标点，再做选项内容匹配
    if (trimmed.length <= 12 || /答案|正确|选|^[（(【\[]?[A-Da-d][）)】\]]?[\.、:：\s]/.test(trimmed)) {
      return labeled[1].toUpperCase();
    }
  }

  // 若模型返回了选项正文，则回溯到对应选项字母
  const normRaw = trimmed.replace(/^[A-Da-d][\.、\s:：）)]+/, '').trim().toLowerCase();
  if (normRaw) {
    for (const opt of options) {
      const optMatch = opt.trim().match(/^([A-Da-d])[\.、\s:：）)]+(.*)$/);
      if (optMatch) {
        const letter = optMatch[1].toUpperCase();
        const body = optMatch[2].trim().toLowerCase();
        if (body && (body === normRaw || opt.trim().toLowerCase() === trimmed.toLowerCase())) {
          return letter;
        }
      }
    }
  }

  const head = trimmed.match(/^([A-Da-d])\b/);
  return head ? head[1].toUpperCase() : trimmed;
}

export function isSprintAnswerCorrect(
  question: Pick<SprintPracticeQuestion, 'answer' | 'options'>,
  picked: string,
): boolean {
  const cleanPicked = String(picked ?? '').trim();
  if (!cleanPicked) return false;
  const hasOptions = Boolean(question.options && question.options.length > 0);
  const normAns = normalizeMcqAnswer(question.answer, question.options);
  if (hasOptions || (/^[A-D]$/.test(normAns) && normAns.length === 1)) {
    const normPicked = normalizeMcqAnswer(cleanPicked, question.options);
    return normPicked.toUpperCase() === normAns.toUpperCase();
  }
  return (
    cleanPicked.toLowerCase() === String(question.answer ?? '').trim().toLowerCase() ||
    isAnswerEquivalent(cleanPicked, String(question.answer ?? ''))
  );
}

const MATCH_STOP_CHARS = new Set([
  '的', '与', '和', '及', '或', '在', '中', '上', '下', '第', '一', '二', '三', '四', '五', '六',
  '章', '节', '单', '元', '高', '频', '中', '低', '考', '点', '基', '础', '常', '见', '专', '题',
  '综', '合', '应', '用', '概', '念', '辨', '析', '技', '巧', '复', '习', '核', '查', '问',
]);

function extractCjkChars(text: string): Set<string> {
  const out = new Set<string>();
  for (const ch of text) {
    if (/[\u4e00-\u9fa5]/.test(ch) && !MATCH_STOP_CHARS.has(ch)) {
      out.add(ch);
    }
  }
  return out;
}

export function matchKnowledgeNodeForSprintItem(
  title: string,
  section: string,
  grade: Grade,
  subject: Subject,
  nodes: KnowledgeNode[],
): string | null {
  if (!nodes || nodes.length === 0) return null;
  const cleanTitle = title.trim();
  const cleanSection = section.trim();
  if (!cleanTitle && !cleanSection) return null;

  const candidates = nodes.filter((n) => n.grade === grade && n.subject === subject);
  if (candidates.length === 0) return null;

  const sourceChars = extractCjkChars(`${cleanTitle}${cleanSection}`);
  let bestId: string | null = null;
  let bestScore = 0;

  for (const node of candidates) {
    const name = node.name.trim();
    const mod = node.module.trim();
    let score = 0;
    if (name && cleanTitle && (cleanTitle === name)) {
      score = 100;
    } else if (name && cleanTitle && (cleanTitle.includes(name) || name.includes(cleanTitle))) {
      score = 60 + Math.min(name.length, cleanTitle.length);
    } else {
      const nodeChars = extractCjkChars(name);
      let overlap = 0;
      for (const ch of nodeChars) {
        if (sourceChars.has(ch)) overlap += 1;
      }
      const modChars = extractCjkChars(mod);
      let modOverlap = 0;
      for (const ch of modChars) {
        if (sourceChars.has(ch)) modOverlap += 1;
      }
      if (overlap >= 2) {
        score = overlap * 10 + modOverlap * 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = node.id;
    }
  }

  return bestScore > 0 ? bestId : null;
}

export const TEXTBOOK_EDITIONS = [
  '人教版（统编）',
  '苏教版',
  '沪教版',
  '北师大版',
  '译林版（英语）',
  '通用课标',
] as const;

export const EXAM_REGIONS = [
  '江苏',
  '上海',
  '北京',
  '浙江',
  '广东',
  '全国通用',
] as const;

export const SPRINT_SUBJECTS: Subject[] = ['语文', '数学', '英语', '科学', '物理', '化学'];

export interface SprintGuideParams {
  grade: Grade;
  term: SprintTerm;
  subject: Subject;
  edition: string;
  region: string;
}

export function extractJsonObjectText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return repairJsonLatexEscapes(candidate.slice(firstBrace, lastBrace + 1));
  }
  return repairJsonLatexEscapes(candidate);
}

function normalizeFrequency(value: unknown): ExamFrequency {
  const s = String(value ?? '').toLowerCase().trim();
  if (s === 'high' || s.includes('高')) return 'high';
  if (s === 'low' || s.includes('低')) return 'low';
  return 'medium';
}

function cleanStringList(input: unknown, maxLen: number): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter(Boolean)
    .slice(0, maxLen);
}

export function buildSprintGuidePrompt(params: SprintGuideParams): string {
  const gradeLabel = formatGradeDisplay(params.grade);
  const isChinese = params.subject === '语文';
  const isEnglish = params.subject === '英语' || params.subject === '英语 KET/PET';

  if (isChinese) {
    return `你是一位资深${gradeLabel}语文期末命题专家。请根据「${params.edition}」「${gradeLabel}${params.term}」教材与「${params.region}」近三年考情，输出一份结构化的高频考点复习手册，严格返回纯 JSON（不要任何 markdown 解释文字）。

要求必须覆盖以下 6 大专属板块（sections 顺序保持清晰）：
1. 字词基础与多音字（多音字不同读音组词、易错字形）
2. 主题四字词与积累（按主题分类，如描写声音/场面/人物品质）
3. 句子运用（修辞手法、关联词辨析如并列/选择/条件/假设及固定搭配、修改病句）
4. 必背古诗文（列出本学期重点古诗文：extraLabel 填「原文 · 译文 · 主旨高频词」，extraContent 给出要点）
5. 阅读理解要素（单元必考语文要素及直接可套用的答题公式，如感官描写模板）
6. 期末习作高频方向与素材（归纳高频命题方向与可复用的 6 大核心素材框架）

输出 JSON 格式：
{
  "title": "${gradeLabel}${params.term}语文高频考点复习手册",
  "overview": "2句话说明本学期语文复习优先级与两周节奏建议",
  "sections": ["字词基础与多音字", "主题四字词与积累", "句子运用", "必背古诗文", "阅读理解要素", "期末习作高频方向与素材"],
  "items": [
    {
      "section": "对应 sections 中的板块名",
      "title": "精炼考点标题",
      "frequency": "high|medium|low",
      "summary": "考点核心说明",
      "examTypes": ["常见考试题型1", "题型2"],
      "pitfalls": ["易错点1", "易错点2"],
      "extraLabel": "可选：如 原文/译文/主旨 或 答题模板",
      "extraContent": "可选：可直接背诵的要点内容"
    }
  ]
}
共输出 10~14 条高价值考点，确保每个板块至少 1~2 条。`;
  }

  if (isEnglish) {
    return `你是一位资深${gradeLabel}英语期末命题专家。请根据「${params.edition}」「${gradeLabel}${params.term}」与「${params.region}」近三年考情，输出一份高频考点复习手册，严格返回纯 JSON（不要任何 markdown 解释文字）。

要求涵盖：核心词汇与固定搭配、高频语法与时态辨析、完形/阅读定位技巧、书面表达高频主题与句型模板。每个考点标注 high / medium / low 三档考频，并给出 1~3 条具体易错点。

JSON 格式：
{
  "title": "${gradeLabel}${params.term}英语高频考点复习手册",
  "overview": "2句话复习导航建议",
  "sections": ["核心词汇与固定搭配", "高频语法与时态辨析", "阅读与完形技巧", "书面表达模板"],
  "items": [
    {
      "section": "板块名",
      "title": "考点标题",
      "frequency": "high|medium|low",
      "summary": "考点简介",
      "examTypes": ["常见题型1", "题型2"],
      "pitfalls": ["易错点1", "易错点2"],
      "extraLabel": "可选：高频句型 / 记忆口诀",
      "extraContent": "可选：例句或模板"
    }
  ]
}
共输出 8~12 条核心考点。`;
  }

  return `你是一位资深${gradeLabel}${params.subject}期末命题专家。请按照「${params.region}」近三年期末试卷考点分布，将「${params.edition}」「${gradeLabel}${params.term}${params.subject}」核心知识点按章节排布，分为「高频（high）、中频（medium）、低频（low）」三档，严格返回纯 JSON（不要任何 markdown 解释文字）。

所有数学/物理/化学公式统一使用 KaTeX $...$ 包裹。

JSON 格式：
{
  "title": "${gradeLabel}${params.term}${params.subject}高频考点导航手册",
  "overview": "2句话说明本学期重难点分布与 3 天体检复习建议",
  "sections": ["第一章 ...", "第二章 ...", "第三章 ..."],
  "items": [
    {
      "section": "所属章节名（与 sections 一致）",
      "title": "知识点名称",
      "frequency": "high|medium|low",
      "summary": "核心概念/公式简介（含 $...$）",
      "examTypes": ["常见考试题型1", "题型2"],
      "pitfalls": ["具体易错点1", "具体易错点2"]
    }
  ]
}
共输出 9~14 条高频/中频/低频知识点，三档分布合理，确保覆盖关键章节。`;
}

export function buildTopicDeepDivePrompt(
  item: SprintKnowledgeItem,
  guide: Pick<SprintGuide, 'grade' | 'term' | 'subject' | 'edition' | 'region'>,
): string {
  const gradeLabel = formatGradeDisplay(guide.grade);
  const isEssayTopic =
    guide.subject === '语文' &&
    (item.section.includes('习作') || item.section.includes('作文') || item.title.includes('作文'));

  return `你是一位极擅长给中小学生讲透难点的${gradeLabel}${guide.subject}名师。请针对以下薄弱考点做一次「对症精讲微课 + 3 道典型易错题」，严格返回纯 JSON（不要 markdown 解释）。公式使用 KaTeX $...$ 包裹。

教材与考情：${guide.edition} · ${gradeLabel}${guide.term} · ${guide.region}
所属板块/章节：${item.section}
考点标题：${item.title}
考点简介：${item.summary}
已知易错点：${item.pitfalls.join('；') || '无'}

JSON 格式要求：
{
  "conceptExplain": "用孩子一眼能懂的语言分步讲透原理与判断方法（120~240字）",
  "examPatterns": ["考法1", "考法2", "考法3"],
  "pitfalls": ["易错点1（含如何避开）", "易错点2", "易错点3"],
  "mnemonic": "1句朗朗上口的避坑口诀",${
    isEssayTopic
      ? `
  "essayMaterials": [
    { "theme": "素材1名称", "angle": "可套用的题目变形", "example": "一句话精彩开头或细节" }
  ],`
      : ''
  }
  "questions": [
    {
      "question": "典型易错题题干（尽量给出 A/B/C/D 选项方便在线自测）",
      "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
      "analysis": "先写简明分步解析，核验 A/B/C/D 再定 answer",
      "answer": "A",
      "pitfallTip": "本题专治哪个踩坑点"
    }
  ]
}
${MCQ_CONSISTENCY_RULE}

必须恰好返回 3 道由易到难的典型易错题${isEssayTopic ? '，并在 essayMaterials 中给出 6 个万能核心作文素材' : ''}。`;
}

export function parseSprintGuideJson(
  rawText: string,
  params: SprintGuideParams,
  engineUsed: AIEngineUsed,
  today = getLocalTodayIso(),
  fallbackReason?: string,
  knowledgeNodes: KnowledgeNode[] = [],
): SprintGuide {
  const cleaned = extractJsonObjectText(rawText);
  const parsed = JSON.parse(cleaned) as {
    title?: string;
    overview?: string;
    sections?: unknown;
    items?: Array<Record<string, unknown>>;
  };
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  if (rawItems.length === 0) {
    throw new Error('AI 未返回有效考点列表');
  }

  const guideId = `sg_${params.subject}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const sectionSet = new Set<string>(cleanStringList(parsed.sections, 12));

  const items: SprintKnowledgeItem[] = rawItems.slice(0, 20).map((entry, idx) => {
    const section = String(entry.section ?? '').trim() || '核心考点';
    sectionSet.add(section);
    const title = String(entry.title ?? `考点 ${idx + 1}`).trim();
    const pitfalls = cleanStringList(entry.pitfalls, 3);
    const examTypes = cleanStringList(entry.examTypes, 4);
    const extraLabel = typeof entry.extraLabel === 'string' ? entry.extraLabel.trim() : '';
    const extraContent = typeof entry.extraContent === 'string' ? entry.extraContent.trim() : '';
    const linkedNodeId = matchKnowledgeNodeForSprintItem(
      title,
      section,
      params.grade,
      params.subject,
      knowledgeNodes,
    );
    return {
      id: `${guideId}_i${idx}`,
      section,
      title,
      frequency: normalizeFrequency(entry.frequency),
      summary: String(entry.summary ?? '请结合课本例题回顾该考点核心定义。').trim(),
      examTypes: examTypes.length > 0 ? examTypes : ['基础选择 / 填空', '综合应用'],
      pitfalls: pitfalls.length > 0 ? pitfalls : ['审题圈出关键词，作答后回代检验。'],
      extraLabel: extraLabel || undefined,
      extraContent: extraContent || undefined,
      mastery: 'unreviewed',
      linkedNodeId,
    };
  });

  return {
    id: guideId,
    grade: params.grade,
    term: params.term,
    subject: params.subject,
    edition: params.edition,
    region: params.region,
    title:
      parsed.title?.trim() ||
      `${formatGradeDisplay(params.grade)}${params.term}${params.subject}高频考点手册`,
    overview:
      parsed.overview?.trim() ||
      `结合 ${params.region} 考情整理的「${params.edition}」复习导航，建议先扫清高频必考与薄弱项。`,
    sections: Array.from(sectionSet),
    items,
    engineUsed,
    fallbackReason,
    createdAt: today,
    updatedAt: today,
  };
}

export function parseTopicDeepDiveJson(
  rawText: string,
  topicKey: string,
  engineUsed: AIEngineUsed,
  today = getLocalTodayIso(),
  fallbackReason?: string,
): SprintTopicDeepDive {
  const cleaned = extractJsonObjectText(rawText);
  const parsed = JSON.parse(cleaned) as {
    conceptExplain?: string;
    examPatterns?: unknown;
    pitfalls?: unknown;
    mnemonic?: string;
    essayMaterials?: Array<Record<string, unknown>>;
    questions?: Array<Record<string, unknown>>;
  };

  const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
  const questions: SprintPracticeQuestion[] = rawQuestions.slice(0, 3).map((q, idx) => {
    const opts = cleanStringList(q.options, 4);
    const normalizedOpts = opts.length >= 2 ? opts : undefined;
    return {
      id: `${topicKey}_q${idx + 1}`,
      question: String(q.question ?? `请完成第 ${idx + 1} 道巩固练习题。`).trim(),
      options: normalizedOpts,
      answer: normalizeMcqAnswer(String(q.answer ?? 'A').trim(), normalizedOpts),
      analysis: String(q.analysis ?? '结合考点原理逐步核对条件与结论。').trim(),
      pitfallTip: typeof q.pitfallTip === 'string' ? q.pitfallTip.trim() : undefined,
    };
  });

  if (questions.length === 0) {
    throw new Error('AI 未返回典型易错题');
  }

  const essayMaterials: SprintEssayMaterial[] | undefined = Array.isArray(parsed.essayMaterials)
    ? parsed.essayMaterials
        .map((m) => ({
          theme: String(m.theme ?? '').trim(),
          angle: String(m.angle ?? '').trim(),
          example: String(m.example ?? '').trim(),
        }))
        .filter((m) => m.theme && m.example)
        .slice(0, 6)
    : undefined;

  return {
    topicKey,
    conceptExplain: String(parsed.conceptExplain ?? '先理清概念定义，再对照典型考法逐一排查。').trim(),
    examPatterns: cleanStringList(parsed.examPatterns, 4),
    pitfalls: cleanStringList(parsed.pitfalls, 3),
    mnemonic: String(parsed.mnemonic ?? '先审清题意关键词，再套方法回代查错。').trim(),
    essayMaterials: essayMaterials && essayMaterials.length > 0 ? essayMaterials : undefined,
    questions,
    engineUsed,
    generatedAt: today,
    fallbackReason,
  };
}

export function buildLocalSprintGuideFallback(
  params: SprintGuideParams,
  knowledgeNodes: KnowledgeNode[] = [],
  today = getLocalTodayIso(),
  fallbackReason?: string,
): SprintGuide {
  const gradeLabel = formatGradeDisplay(params.grade);
  const guideId = `sg_local_${params.subject}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  let sections: string[];
  let rawItems: Omit<SprintKnowledgeItem, 'id' | 'mastery'>[];

  if (params.subject === '语文') {
    sections = [
      '字词基础与多音字',
      '主题四字词与积累',
      '句子运用',
      '必背古诗文',
      '阅读理解要素',
      '期末习作高频方向与素材',
    ];
    rawItems = [
      {
        section: '字词基础与多音字',
        title: '多音字按义辨音组词',
        frequency: 'high',
        summary: '结合语境词义判断多音字读音，重点排查平时口语容易读错的形近字与多音字。',
        examTypes: ['看拼音写词语', '给加点字选择正确读音'],
        pitfalls: ['未联系词语意思凭语感乱选', '写拼音时漏标或错标声调位置（a o e i u ü 规则）'],
        extraLabel: '复习做法',
        extraContent: '先拍写字表/识字表做一轮全覆盖听写，把错字单独圈出再做第二轮巩固。',
      },
      {
        section: '主题四字词与积累',
        title: '高频主题成语与四字词语',
        frequency: 'medium',
        summary: '按描写声音、描写场面、描写人物品质等主题归类背诵，学会在语境中恰当选用。',
        examTypes: ['补充成语并选词填空', '按主题写四字词语'],
        pitfalls: ['同音形近字写错笔画', '成语褒贬色彩或适用对象张冠李戴'],
      },
      {
        section: '句子运用',
        title: '修辞手法与关联词辨析',
        frequency: 'high',
        summary: '重点区分选择 vs 并列、条件 vs 假设、转折 vs 递进关联词，熟练改写陈述句与反问句。',
        examTypes: ['填写恰当关联词', '判断修辞手法并说明作用', '修改病句'],
        pitfalls: ['“只要…就…”与“只有…才…”混用', '关联词固定搭配张冠李戴（如“虽然…因此…”）'],
        extraLabel: '避坑对照',
        extraContent: '条件（只要…就… / 只有…才…）强调前提充分或必要；假设（如果…就…）强调尚未发生。',
      },
      {
        section: '必背古诗文',
        title: '单元必背古诗文原文、译文与主旨',
        frequency: 'high',
        summary: '一页汇总本学期要求背默的全部古诗词与文言小短文，做到字字准确无错字。',
        examTypes: ['情境式古诗默写', '重点字词解释', '主旨情感判断'],
        pitfalls: ['只背得出读音但默写出现错别字', '只背原文忽视作者朝代与诗句表达的情感主旨'],
        extraLabel: '背默四要素',
        extraContent: '每首诗过关 4 项：① 题目作者朝代 ② 原文易错字 ③ 关键词译文 ④ 表达的情感主旨。',
      },
      {
        section: '阅读理解要素',
        title: '单元语文要素与主观题答题模板',
        frequency: 'high',
        summary: '按教材每个单元导读中的核心语文要素整理答题踩分点，告别问答题“想到哪写到哪”。',
        examTypes: ['描写角度赏析', '概括主要内容', '结合生活谈体会'],
        pitfalls: ['回答空泛没有结合原文关键词句', '描写画面题只写“很美/很好”，漏写感官体验'],
        extraLabel: '万能答题公式',
        extraContent: '边读边想象画面题：调动视觉/听觉/嗅觉 → 句式「我仿佛看到了…听到了…闻到了…，感受到…」',
      },
      {
        section: '期末习作高频方向与素材',
        title: '写事类高频命题与 6 大通用素材',
        frequency: 'high',
        summary: '提前准备 6 个亲身经历素材，考场按题眼微调开头结尾即可，避免现场硬编。',
        examTypes: ['半命题作文（《那一次，我真___》）', '成长经历（《我学会了___》）'],
        pitfalls: ['流水账没有聚焦最紧张/转折的那 1 个高光片段', '缺少动作、神态、心理细节描写'],
        extraLabel: '6 大万能素材清单',
        extraContent: '① 一项本领 ② 一次比赛/游戏 ③ 一次难忘尝试 ④ 一次小误会/和解 ⑤ 一位帮助我的人 ⑥ 一次观察发现。',
      },
    ];
  } else if (params.subject === '英语' || params.subject === '英语 KET/PET') {
    sections = ['核心词汇与固定搭配', '高频语法与时态辨析', '阅读与完形技巧', '书面表达模板'];
    rawItems = [
      {
        section: '核心词汇与固定搭配',
        title: '高频动词短语与介词搭配',
        frequency: 'high',
        summary: '重点巩固介词搭配（in/on/at 时间地点）、高频动词三单与过去式不规则变化。',
        examTypes: ['单项选择', '用所给词适当形式填空'],
        pitfalls: ['星期几/具体某天误用 in 代替 on', '不规则动词过去式机械加 -ed'],
      },
      {
        section: '高频语法与时态辨析',
        title: '一般现在时 / 现在进行时 / 一般过去时对比',
        frequency: 'high',
        summary: '养成“先圈时间标志词，再定动词形态”的解题肌肉记忆。',
        examTypes: ['句型转换', '动词填空', '完形填空'],
        pitfalls: ['yesterday / last week 等过去标志词漏看', '三单主语后助动词 does 与动词原形搭配出错'],
      },
      {
        section: '阅读与完形技巧',
        title: '关键词定位与同义替换排查',
        frequency: 'medium',
        summary: '先读题干划出人名/时间/数字/疑问词，再回原文精准定位判断。',
        examTypes: ['阅读理解选择', '判断正误 (T/F)'],
        pitfalls: ['凭主观常识臆断而非以原文为准', '漏看 NOT / EXCEPT / 否定前缀'],
      },
      {
        section: '书面表达模板',
        title: '三段式写作结构与连接词',
        frequency: 'medium',
        summary: '开头点题 + 中间 2~3 个要点句（First / Also / Finally）+ 结尾感受/期望。',
        examTypes: ['看图写话', '主题短文写作'],
        pitfalls: ['通篇人称或时态前后不一致', '句首忘记大写或缺少标点'],
      },
    ];
  } else {
    const matchedNodes = knowledgeNodes
      .filter((n) => n.grade === params.grade && n.subject === params.subject)
      .slice(0, 6);

    sections = ['核心概念与基础计算', '高频应用与综合题型', '图形/实验与易错专题'];
    rawItems = matchedNodes.map((n, idx) => ({
      section: sections[idx % sections.length],
      title: n.name,
      frequency: idx < 2 ? 'high' : idx < 4 ? 'medium' : 'low',
      summary: `属于「${n.module}」模块核心考点，建议结合课本例题回顾定义、公式与适用条件。`,
      examTypes: ['基础选择 / 填空', '综合解答与变式'],
      pitfalls: ['漏看单位或限定条件', '公式适用前提未核对直接套用'],
      linkedNodeId: n.id,
    }));

    if (rawItems.length < 4) {
      rawItems.push(
        {
          section: '核心概念与基础计算',
          title: `${gradeLabel}${params.subject}基础概念与公式核查`,
          frequency: 'high',
          summary: '梳理本学期全部核心概念、基本运算律与公式变形，做到定义准确、计算零粗心。',
          examTypes: ['口算 / 脱式计算', '概念判断与填空'],
          pitfalls: ['移项或去括号忘记变号', '运算顺序混淆导致连环出错'],
        },
        {
          section: '高频应用与综合题型',
          title: '单位换算与多步条件应用题',
          frequency: 'high',
          summary: '把大单位化小单位乘进率、小单位化大单位除以进率；多步题先画线段图或列表理清数量关系。',
          examTypes: ['单位换算填空', '多步实际应用题'],
          pitfalls: ['面积/体积/长度单位进率混淆（如公顷与平方米进率 $10000$）', '只求出中间量就误当最终答案'],
        },
        {
          section: '图形/实验与易错专题',
          title: '作图审题与检验习惯专项',
          frequency: 'medium',
          summary: '覆盖图形面积/周长组合或实验单一变量对照分析，做完养成逆向回代检验习惯。',
          examTypes: ['图形计算与操作', '探究/实验分析题'],
          pitfalls: ['忽略无盖/开口/单侧条件', '涂改答案没有依据'],
        },
      );
    }
  }

  return {
    id: guideId,
    grade: params.grade,
    term: params.term,
    subject: params.subject,
    edition: params.edition,
    region: params.region,
    title: `${gradeLabel}${params.term}${params.subject}高频考点手册`,
    overview: `已按「${params.edition} · ${params.region}」生成本地离线复习框架（联网登录 AI 后可一键重新生成更贴合本学期单元目录的精编手册）。`,
    sections,
    items: rawItems.map((item, idx) => ({
      ...item,
      id: `${guideId}_i${idx}`,
      mastery: 'unreviewed',
    })),
    engineUsed: 'local',
    fallbackReason,
    createdAt: today,
    updatedAt: today,
  };
}

export function buildLocalTopicDeepDiveFallback(
  item: SprintKnowledgeItem,
  guide: Pick<SprintGuide, 'grade' | 'term' | 'subject' | 'edition' | 'region'>,
  today = getLocalTodayIso(),
  fallbackReason?: string,
): SprintTopicDeepDive {
  const isEssay =
    guide.subject === '语文' &&
    (item.section.includes('习作') || item.section.includes('作文') || item.title.includes('作文'));

  const essayMaterials: SprintEssayMaterial[] | undefined = isEssay
    ? [
        { theme: '一项本领', angle: '《我学会了___》/《那一次，我成功了》', example: '写清楚第一次失败、咬牙练习的细节转折和最终学会时的感受。' },
        { theme: '一次比赛/游戏', angle: '《难忘的一场比赛》/《那一次，我真紧张》', example: '抓住倒计时、观众呼喊和关键一秒的动作与心理描写。' },
        { theme: '一次难忘经历', angle: '《那一刻，我长大了》/《意想不到的收获》', example: '从小事切入，体现认知变化或懂得某个道理。' },
        { theme: '一次帮助与温暖', angle: '《谢谢你，___》/《最暖的瞬间》', example: '用对方的一个动作或一句话点题，避免空喊口号。' },
        { theme: '一次观察发现', angle: '《神奇的发现》/《生活中的科学》', example: '按“发现异常 → 猜想验证 → 得出结论”层层推进。' },
        { theme: '一次小挫折与突破', angle: '《我战胜了___》/《重新出发》', example: '先铺垫犹豫畏难情绪，再写突破那一刻的心理飞跃。' },
      ]
    : undefined;

  return {
    topicKey: item.id,
    conceptExplain: `【${item.title}】属于「${item.section}」：${item.summary} 建议先用自己的话复述核心判断规则，再按「圈关键词 → 套方法 → 回代检验」三步做题。`,
    examPatterns: item.examTypes.length > 0 ? item.examTypes : ['基础辨析选择', '综合填空与易错改错'],
    pitfalls:
      item.pitfalls.length > 0
        ? item.pitfalls
        : ['审题漏看限定条件', '凭直觉选答案缺少步骤验证'],
    mnemonic: '先圈题眼辨规则，再套步骤查边界，做完回代稳拿分。',
    essayMaterials,
    questions: [
      {
        id: `${item.id}_lq1`,
        question: `【基础自查】面对「${item.title}」相关题目时，以下哪种做法最能避免踩坑？`,
        options: [
          'A. 动笔前先圈出关键词、单位或限定条件，再套对应方法',
          'B. 直接按第一直觉填答案，省时间不检查',
          'C. 只套公式不看题目适用前提',
          'D. 做完发现不确定就随便涂改一个答案',
        ],
        answer: 'A',
        analysis: '圈出关键词和限定条件是拦截审题/概念陷阱最稳的第一步。',
        pitfallTip: item.pitfalls[0] ?? '避免漏看题干限定条件',
      },
      {
        id: `${item.id}_lq2`,
        question: `【易错排查】针对「${item.title}」，下列哪一项属于最需要警惕的典型错误？`,
        options: [
          `A. ${item.pitfalls[0] ?? '忽略边界与单位条件'}`,
          'B. 规范写出关键步骤',
          'C. 核对题目要求再作答',
          'D. 用反向方法检验结果',
        ],
        answer: 'A',
        analysis: `「${item.pitfalls[0] ?? '忽略边界与单位条件'}」是最容易丢分的环节，解题后务必逐项核对。`,
        pitfallTip: item.pitfalls[0] ?? '警惕高频易错点',
      },
      {
        id: `${item.id}_lq3`,
        question: `【巩固应用】复盘完「${item.title}」后，想要彻底确认自己真掌握（不是“仿佛懂了”），应该怎么做？`,
        options: [
          'A. 只再默读一遍讲义答案就算会了',
          'B. 合上讲义独立完成同源变式题并能讲清为什么对',
          'C. 直接抄一遍标准解析',
          'D. 等考试前一天再碰',
        ],
        answer: 'B',
        analysis: '独立做对并能向别人讲清思路，才是真正进入长期掌握（Cleared）的标准。',
        pitfallTip: '防止“看懂答案误以为自己会了”',
      },
    ],
    engineUsed: 'local',
    generatedAt: today,
    fallbackReason,
  };
}

export async function generateSprintGuide(
  params: SprintGuideParams,
  aiConfig: AIConfig,
  knowledgeNodes: KnowledgeNode[],
  callJson: (
    prompt: string,
    cfg: AIConfig,
    timeoutMs?: number,
  ) => Promise<{ text: string; modelName: string }>,
): Promise<SprintGuide> {
  const today = getLocalTodayIso();
  try {
    const prompt = buildSprintGuidePrompt(params);
    const { text } = await callJson(prompt, aiConfig);
    return parseSprintGuideJson(text, params, 'gemini', today, undefined, knowledgeNodes);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'AI 暂不可用，已切换本地复习框架';
    return buildLocalSprintGuideFallback(params, knowledgeNodes, today, reason);
  }
}

export async function generateTopicDeepDive(
  item: SprintKnowledgeItem,
  guide: SprintGuide,
  aiConfig: AIConfig,
  callJson: (
    prompt: string,
    cfg: AIConfig,
    timeoutMs?: number,
  ) => Promise<{ text: string; modelName: string }>,
): Promise<SprintTopicDeepDive> {
  const today = getLocalTodayIso();
  try {
    const prompt = buildTopicDeepDivePrompt(item, guide);
    const { text } = await callJson(prompt, aiConfig);
    return parseTopicDeepDiveJson(text, item.id, 'gemini', today);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'AI 暂不可用，已切换离线精讲卡';
    return buildLocalTopicDeepDiveFallback(item, guide, today, reason);
  }
}

export function convertSprintPracticeToMistake(
  question: SprintPracticeQuestion,
  item: SprintKnowledgeItem,
  guide: Pick<SprintGuide, 'grade' | 'term' | 'subject' | 'title'>,
  studentWrongAnswer: string,
  today = getLocalTodayIso(),
): Mistake {
  const stage = getStageByGrade(guide.grade);
  const pitfalls = [
    ...(question.pitfallTip ? [question.pitfallTip] : []),
    ...item.pitfalls,
  ]
    .map((p) => p.trim())
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .slice(0, 3);

  const optionBlock =
    question.options && question.options.length > 0
      ? `\n${question.options.join('\n')}`
      : '';

  return {
    id: `m_sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    grade: guide.grade,
    stage,
    subject: guide.subject,
    isAdvanced: false,
    knowledgeNodeId: item.linkedNodeId ?? null,
    errorDimension: '方法',
    errorTag: item.title.slice(0, 6) || '冲刺薄弱',
    source: `冲刺精讲 · ${guide.term}${guide.subject}`,
    questionText: `${question.question}${optionBlock}`,
    wrongAnswer: studentWrongAnswer.trim() || '自测时未选对 / 思路卡壳',
    correctAnswer: question.answer,
    solutionSteps: [question.analysis],
    mnemonic: item.deepDive?.mnemonic || '先圈关键词辨规则，再套方法回代检验。',
    pitfalls: pitfalls.length > 0 ? pitfalls : undefined,
    variants: [],
    status: 'pending',
    createdAt: today,
    updatedAt: today,
    reviewState: createInitialReviewState(today, today),
  };
}

export interface SprintGuideStats {
  total: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  masteredCount: number;
  fuzzyCount: number;
  weakCount: number;
  unreviewedCount: number;
}

export function getSprintGuideStats(guide: SprintGuide): SprintGuideStats {
  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;
  let masteredCount = 0;
  let fuzzyCount = 0;
  let weakCount = 0;
  let unreviewedCount = 0;

  for (const item of guide.items) {
    if (item.frequency === 'high') highCount += 1;
    else if (item.frequency === 'low') lowCount += 1;
    else mediumCount += 1;

    if (item.mastery === 'mastered') masteredCount += 1;
    else if (item.mastery === 'fuzzy') fuzzyCount += 1;
    else if (item.mastery === 'weak') weakCount += 1;
    else unreviewedCount += 1;
  }

  return {
    total: guide.items.length,
    highCount,
    mediumCount,
    lowCount,
    masteredCount,
    fuzzyCount,
    weakCount,
    unreviewedCount,
  };
}

// ---------------------------------------------------------------------------
// 第 2 批：全考点体检（每点 3 题）
// ---------------------------------------------------------------------------

const DIAGNOSTIC_TIERS: SprintDiagnosticTier[] = ['概念辨析', '典型应用', '易错陷阱'];

function normalizeDiagnosticTier(value: unknown, fallbackIndex: number): SprintDiagnosticTier {
  const s = String(value ?? '').trim();
  if (s.includes('概念') || s.includes('基础')) return '概念辨析';
  if (s.includes('应用') || s.includes('典型')) return '典型应用';
  if (s.includes('易错') || s.includes('陷阱')) return '易错陷阱';
  return DIAGNOSTIC_TIERS[fallbackIndex % 3];
}

export function buildDiagnosticExamPrompt(
  items: SprintKnowledgeItem[],
  guide: Pick<SprintGuide, 'grade' | 'term' | 'subject' | 'edition' | 'region'>,
): string {
  const scoped = items.slice(0, MAX_DIAGNOSTIC_TOPICS_PER_RUN);
  const gradeLabel = formatGradeDisplay(guide.grade);
  const topicLines = scoped
    .map(
      (item, idx) =>
        `${idx + 1}. topicId="${item.id}" | 板块="${item.section}" | 考点="${item.title}" | 摘要="${item.summary}" | 易错点="${item.pitfalls.join('；') || '无'}"`,
    )
    .join('\n');

  return `你是一位经验丰富的${gradeLabel}${guide.subject}期末诊断命题老师。请为以下 ${scoped.length} 个考点做「全考点体检」，每个考点严格命制 3 道选择题（按「概念辨析」「典型应用」「易错陷阱」三个梯度），总计恰好 ${scoped.length * 3} 题。

教材与考情：${guide.edition} · ${gradeLabel}${guide.term} · ${guide.region}
数学/理科公式统一使用 KaTeX $...$ 包裹。

待体检考点清单：
${topicLines}

${MCQ_CONSISTENCY_RULE}

严格返回纯 JSON（不要 markdown 解释）：
{
  "questions": [
    {
      "topicId": "必须与上方清单中的 topicId 完全一致",
      "tier": "概念辨析 | 典型应用 | 易错陷阱",
      "question": "精炼清晰的题干",
      "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
      "analysis": "先写简明解析核验四项，再得出唯一的 answer 字母",
      "answer": "A",
      "pitfallTip": "本题专测的易错点提示"
    }
  ]
}`;
}

export function buildLocalDiagnosticFallback(
  items: SprintKnowledgeItem[],
  _guide: Pick<SprintGuide, 'grade' | 'term' | 'subject' | 'edition' | 'region'>,
): SprintDiagnosticQuestion[] {
  const scoped = items.slice(0, MAX_DIAGNOSTIC_TOPICS_PER_RUN);
  const out: SprintDiagnosticQuestion[] = [];
  for (const item of scoped) {
    const pitfall0 = item.pitfalls[0] ?? '审题漏看限定条件';
    out.push(
      {
        id: `diag_${item.id}_q1`,
        topicId: item.id,
        topicTitle: item.title,
        section: item.section,
        tier: '概念辨析',
        question: `【概念辨析】回顾「${item.title}」的核心要点，下面哪种理解更准确？`,
        options: [
          `A. 先明确该考点适用条件，结合「${item.summary.slice(0, 28)}」按步骤判断`,
          'B. 只要背下口诀，不需要看题目具体语境或单位',
          'C. 遇到相似题直接凭第一直觉选答案',
          'D. 只看答案不核对解题前提',
        ],
        answer: 'A',
        analysis: '准确把握定义与适用条件是做对基础辨析题的关键。',
        pitfallTip: pitfall0,
      },
      {
        id: `diag_${item.id}_q2`,
        topicId: item.id,
        topicTitle: item.title,
        section: item.section,
        tier: '典型应用',
        question: `【典型应用】考试中遇到「${item.title}」常见题型（${item.examTypes[0] ?? '综合题'}）时，最稳妥的答题顺序是？`,
        options: [
          'A. 跳过审题直接算结果/写答案',
          'B. 圈画题眼与关键词 → 选用对应方法 → 回代检验结果',
          'C. 不列步骤，想到哪写到哪',
          'D. 只做前半步就把中间结果当最终答案',
        ],
        answer: 'B',
        analysis: '遵循「圈题眼 → 套方法 → 回代检」三步法能大幅降低典型应用题失分。',
        pitfallTip: item.pitfalls[1] ?? pitfall0,
      },
      {
        id: `diag_${item.id}_q3`,
        topicId: item.id,
        topicTitle: item.title,
        section: item.section,
        tier: '易错陷阱',
        question: `【易错陷阱】针对「${item.title}」，下列哪一项是考场最需要主动防避的失分习惯？`,
        options: [
          'A. 核对题目单位和限定条件',
          'B. 写完检查关键步骤逻辑',
          `C. ${pitfall0}`,
          'D. 用逆向思路验证最终结论',
        ],
        answer: 'C',
        analysis: `「${pitfall0}」是该考点最高频的失分陷阱，答完务必单独核查一遍。`,
        pitfallTip: pitfall0,
      },
    );
  }
  return out;
}

export function parseDiagnosticExamJson(
  rawText: string,
  items: SprintKnowledgeItem[],
  guide: Pick<SprintGuide, 'grade' | 'term' | 'subject' | 'edition' | 'region'>,
): SprintDiagnosticQuestion[] {
  const scoped = items.slice(0, MAX_DIAGNOSTIC_TOPICS_PER_RUN);
  const cleaned = extractJsonObjectText(rawText);
  const parsed = JSON.parse(cleaned) as { questions?: Array<Record<string, unknown>> };
  const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('AI 未返回体检题目');
  }

  const byTopic = new Map<string, SprintDiagnosticQuestion[]>();
  const itemMap = new Map(scoped.map((item) => [item.id, item]));
  for (const item of scoped) byTopic.set(item.id, []);

  rawQuestions.forEach((raw, idx) => {
    const rawTopicId = String(raw.topicId ?? '').trim();
    const matchedItem = itemMap.get(rawTopicId) ?? scoped[Math.floor(idx / 3)];
    if (!matchedItem) return;
    const bucket = byTopic.get(matchedItem.id) ?? [];
    if (bucket.length >= 3) return;

    const opts = cleanStringList(raw.options, 4);
    const normalizedOpts = opts.length >= 2 ? opts : undefined;
    bucket.push({
      id: `diag_${matchedItem.id}_q${bucket.length + 1}`,
      topicId: matchedItem.id,
      topicTitle: matchedItem.title,
      section: matchedItem.section,
      tier: normalizeDiagnosticTier(raw.tier, bucket.length),
      question: String(raw.question ?? `请完成关于「${matchedItem.title}」的体检题。`).trim(),
      options: normalizedOpts,
      answer: normalizeMcqAnswer(String(raw.answer ?? 'A').trim(), normalizedOpts),
      analysis: String(raw.analysis ?? '结合考点原理逐项核对。').trim(),
      pitfallTip: typeof raw.pitfallTip === 'string' && raw.pitfallTip.trim()
        ? raw.pitfallTip.trim()
        : matchedItem.pitfalls[0],
    });
    byTopic.set(matchedItem.id, bucket);
  });

  const fallbackAll = buildLocalDiagnosticFallback(scoped, guide);
  const result: SprintDiagnosticQuestion[] = [];
  for (const item of scoped) {
    const bucket = byTopic.get(item.id) ?? [];
    const fallbackForTopic = fallbackAll.filter((q) => q.topicId === item.id);
    for (let i = 0; i < 3; i += 1) {
      if (bucket[i]) {
        result.push(bucket[i]);
      } else if (fallbackForTopic[i]) {
        result.push({ ...fallbackForTopic[i], id: `diag_${item.id}_fb_${i + 1}` });
      }
    }
  }
  return result;
}

export async function generateSprintDiagnosticQuestions(
  items: SprintKnowledgeItem[],
  guide: SprintGuide,
  aiConfig: AIConfig,
  callJson: (
    prompt: string,
    cfg: AIConfig,
    timeoutMs?: number,
  ) => Promise<{ text: string; modelName: string }>,
): Promise<{ questions: SprintDiagnosticQuestion[]; engineUsed: AIEngineUsed; fallbackReason?: string }> {
  const scoped = items.slice(0, MAX_DIAGNOSTIC_TOPICS_PER_RUN);
  try {
    const prompt = buildDiagnosticExamPrompt(scoped, guide);
    const { text } = await callJson(prompt, aiConfig, 45000);
    const questions = parseDiagnosticExamJson(text, scoped, guide);
    return { questions, engineUsed: 'gemini' };
  } catch (err) {
    const fallbackReason = err instanceof Error ? err.message : 'AI 暂不可用，已切换离线体检题';
    return {
      questions: buildLocalDiagnosticFallback(scoped, guide),
      engineUsed: 'local',
      fallbackReason,
    };
  }
}

export function evaluateSprintDiagnostic(input: {
  guideId: string;
  items: SprintKnowledgeItem[];
  questions: SprintDiagnosticQuestion[];
  answers: Record<string, string>;
  uncertainIds: string[];
  engineUsed: AIEngineUsed;
  fallbackReason?: string;
  today?: string;
}): SprintDiagnosticReport {
  const today = input.today ?? getLocalTodayIso();
  const uncertainSet = new Set(input.uncertainIds);
  const itemMap = new Map(input.items.map((i) => [i.id, i]));
  const topicIds = Array.from(new Set(input.questions.map((q) => q.topicId)));

  let totalQuestions = 0;
  let totalCorrect = 0;
  let totalUncertain = 0;

  const topicResults: SprintDiagnosticTopicResult[] = topicIds.map((topicId) => {
    const qs = input.questions.filter((q) => q.topicId === topicId);
    const item = itemMap.get(topicId);
    let correctCount = 0;
    let uncertainCount = 0;

    for (const q of qs) {
      totalQuestions += 1;
      const picked = input.answers[q.id] ?? '';
      if (isSprintAnswerCorrect(q, picked)) {
        correctCount += 1;
        totalCorrect += 1;
      }
      if (uncertainSet.has(q.id)) {
        uncertainCount += 1;
        totalUncertain += 1;
      }
    }

    const totalCount = qs.length;
    let light: SprintDiagnosticLight = 'yellow';
    let mastery: SprintPointMastery = 'fuzzy';

    if (totalCount > 0 && correctCount === totalCount && uncertainCount === 0) {
      light = 'green';
      mastery = 'mastered';
    } else if (
      totalCount > 0 &&
      ((totalCount >= 3 && correctCount <= 1) || correctCount / totalCount < 0.5)
    ) {
      light = 'red';
      mastery = 'weak';
    }

    return {
      topicId,
      topicTitle: item?.title ?? qs[0]?.topicTitle ?? '考点',
      section: item?.section ?? qs[0]?.section ?? '核心考点',
      linkedNodeId: item?.linkedNodeId ?? null,
      correctCount,
      totalCount,
      uncertainCount,
      light,
      mastery,
    };
  });

  const greenCount = topicResults.filter((r) => r.light === 'green').length;
  const yellowCount = topicResults.filter((r) => r.light === 'yellow').length;
  const redCount = topicResults.filter((r) => r.light === 'red').length;

  return {
    id: `sdr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    guideId: input.guideId,
    createdAt: today,
    engineUsed: input.engineUsed,
    fallbackReason: input.fallbackReason,
    topicIds,
    questions: input.questions,
    answers: { ...input.answers },
    uncertainIds: Array.from(uncertainSet),
    topicResults,
    totalQuestions,
    correctCount: totalCorrect,
    uncertainCount: totalUncertain,
    summary: `共体检 ${topicResults.length} 个考点（${totalQuestions} 题），答对 ${totalCorrect} 题：🟢 绿灯过关 ${greenCount} 个 · 🟡 黄灯巩固 ${yellowCount} 个 · 🔴 红灯重点攻克 ${redCount} 个${totalUncertain > 0 ? `（含 ${totalUncertain} 题靠猜/拿不准）` : ''}。`,
  };
}

export function convertDiagnosticQuestionToMistake(
  question: SprintDiagnosticQuestion,
  guide: Pick<SprintGuide, 'grade' | 'term' | 'subject' | 'title'>,
  studentWrongAnswer: string,
  isUncertainCorrect: boolean,
  linkedNodeId: string | null = null,
  today = getLocalTodayIso(),
): Mistake {
  const stage = getStageByGrade(guide.grade);
  const optionBlock =
    question.options && question.options.length > 0 ? `\n${question.options.join('\n')}` : '';
  const pitfalls = question.pitfallTip ? [question.pitfallTip.trim()] : undefined;

  const wrongText = isUncertainCorrect
    ? `【猜对/拿不准】${studentWrongAnswer.trim() || `作答：${question.answer}`}`
    : studentWrongAnswer.trim() || '未作答 / 选错';

  return {
    id: `m_sd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    grade: guide.grade,
    stage,
    subject: guide.subject,
    isAdvanced: false,
    knowledgeNodeId: linkedNodeId,
    errorDimension: isUncertainCorrect ? '心理' : '方法',
    errorTag: question.topicTitle.slice(0, 6) || '体检薄弱',
    source: `全考点体检 · ${guide.term}${guide.subject}`,
    questionText: `${question.question}${optionBlock}`,
    wrongAnswer: wrongText,
    correctAnswer: question.answer,
    solutionSteps: [question.analysis],
    mnemonic: isUncertainCorrect
      ? '猜对的题不算真会，先把思路讲清再过关。'
      : '先圈题眼辨规则，再套方法回代检验。',
    pitfalls,
    variants: [],
    status: 'pending',
    createdAt: today,
    updatedAt: today,
    reviewState: createInitialReviewState(today, today),
  };
}

// ---------------------------------------------------------------------------
// 第 2 批：一单元一张 10 分钟快刷卷
// ---------------------------------------------------------------------------

export function isChineseEssayTopic(
  item: Pick<SprintKnowledgeItem, 'section' | 'title'>,
  subject: Subject,
): boolean {
  if (subject !== '语文') return false;
  return /习作|作文|写作指导|命题方向/.test(`${item.section} ${item.title}`);
}

export interface QuickSheetUnitOption {
  id: string;
  label: string;
  itemCount: number;
  excludedEssayCount: number;
}

export function extractQuickSheetUnits(guide: SprintGuide): QuickSheetUnitOption[] {
  const excludedEssayCount = guide.items.filter((item) =>
    isChineseEssayTopic(item, guide.subject),
  ).length;
  const nonEssayItems = guide.items.filter((item) => !isChineseEssayTopic(item, guide.subject));

  const units: QuickSheetUnitOption[] = [
    {
      id: 'all',
      label: ALL_UNITS_LABEL,
      itemCount: nonEssayItems.length,
      excludedEssayCount,
    },
  ];

  const sectionCounts = new Map<string, number>();
  for (const item of nonEssayItems) {
    sectionCounts.set(item.section, (sectionCounts.get(item.section) ?? 0) + 1);
  }
  for (const [sec, count] of sectionCounts.entries()) {
    units.push({
      id: sec,
      label: sec,
      itemCount: count,
      excludedEssayCount: 0,
    });
  }
  return units;
}

export function filterOutEssayQuickSheetItems(
  items: SprintQuickSheetItem[],
  subject: Subject,
): SprintQuickSheetItem[] {
  if (subject !== '语文') return items;
  const essayRe = /写一篇.*(作文|习作)|不少于\s*\d+\s*字|半命题作文|大作文|习作审题/;
  return items.filter((item) => !essayRe.test(item.prompt));
}

function normalizeQuickSheetType(value: unknown): SprintQuickSheetItemType {
  const s = String(value ?? '').trim();
  if (s.includes('默')) return '默写';
  if (s.includes('填')) return '填空';
  if (s.includes('选')) return '选择';
  if (s.includes('判')) return '判断';
  if (s.includes('算')) return '速算';
  return '口答';
}

export function buildQuickSheetPrompt(
  guide: Pick<SprintGuide, 'grade' | 'term' | 'subject' | 'edition' | 'region'>,
  unitLabel: string,
  scopedItems: SprintKnowledgeItem[],
): string {
  const gradeLabel = formatGradeDisplay(guide.grade);
  const isChinese = guide.subject === '语文';
  const focusLines = scopedItems
    .slice(0, 8)
    .map((item) => `- ${item.title}（${item.pitfalls[0] ?? item.summary.slice(0, 30)}）`)
    .join('\n');

  return `你是一位擅长高效考前冲刺的${gradeLabel}${guide.subject}老师。请针对「${unitLabel}」出一张「10 分钟快刷卷」（共 8 道短平快题目，总建议用时约 10 分钟，适合家长口答抽查或打印 A4 速刷）。

教材与考情：${guide.edition} · ${gradeLabel}${guide.term} · ${guide.region}
数学/理科公式统一使用 KaTeX $...$ 包裹。
${
  isChinese
    ? '【重要限制】语文 10 分钟快刷卷绝对禁止出现任何写作文、大作文、半命题作文或“不少于XX字”的习作题！必须聚焦字词、多音字、四字成语、句子/关联词/病句、古诗文默写与阅读一句话答题要素。'
    : '聚焦核心概念口答、易错速算/判断、高频公式填空与易踩坑辨析。'
}

重点覆盖考点：
${focusLines || '- 本单元核心高频考点'}

严格返回纯 JSON（不要 markdown 解释）：
{
  "title": "${gradeLabel}${guide.subject} · ${unitLabel} 10 分钟快刷卷",
  "estimatedMinutes": 10,
  "items": [
    {
      "type": "口答 | 默写 | 填空 | 选择 | 判断 | 速算",
      "prompt": "精炼题干（10秒~90秒内可答完）",
      "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
      "answer": "标准简明答案",
      "tip": "一句话避坑提醒",
      "estMinutes": 1,
      "sourceTopicTitle": "对应考点名"
    }
  ]
}
注意：只有 type 为 "选择" 时才填 options，其他题型省略 options。恰好输出 8 题。`;
}

export function buildLocalQuickSheetFallback(
  guide: SprintGuide,
  unitLabel: string,
  today = getLocalTodayIso(),
  fallbackReason?: string,
): SprintQuickSheet {
  const excludedEssay = guide.subject === '语文';
  const nonEssayItems = guide.items.filter((i) => !isChineseEssayTopic(i, guide.subject));
  const scoped =
    unitLabel === ALL_UNITS_LABEL
      ? nonEssayItems
      : nonEssayItems.filter((i) => i.section === unitLabel);
  const source = scoped.length > 0 ? scoped : nonEssayItems;
  const sheetId = `sqs_local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const items: SprintQuickSheetItem[] = [];
  for (let i = 0; i < 8; i += 1) {
    const topic = source[i % Math.max(source.length, 1)];
    const pitfall = topic?.pitfalls[0] ?? '审题先圈关键词与限定条件';
    const type: SprintQuickSheetItemType =
      guide.subject === '语文'
        ? i % 3 === 0
          ? '默写'
          : i % 3 === 1
            ? '口答'
            : '填空'
        : i % 2 === 0
          ? '速算'
          : '判断';
    items.push({
      id: `${sheetId}_q${i + 1}`,
      type,
      prompt: topic
        ? `【${topic.section}】用一句话说出「${topic.title}」最核心的规则或解题步骤，并举 1 个易错提醒。`
        : `快速自查第 ${i + 1} 项高频基础考点，并说出最容易丢分的地方。`,
      answer: topic ? `${topic.summary}` : '先圈关键词辨规则，再套步骤回代检验。',
      tip: pitfall,
      estMinutes: i < 6 ? 1 : 2,
      sourceTopicTitle: topic?.title,
    });
  }

  return {
    id: sheetId,
    guideId: guide.id,
    unitLabel,
    title: `${formatGradeDisplay(guide.grade)}${guide.subject} · ${unitLabel}`,
    subject: guide.subject,
    grade: guide.grade,
    term: guide.term,
    excludedEssay,
    estimatedMinutes: 10,
    items,
    engineUsed: 'local',
    fallbackReason,
    createdAt: today,
  };
}

export function parseQuickSheetJson(
  rawText: string,
  guide: SprintGuide,
  unitLabel: string,
  engineUsed: AIEngineUsed,
  today = getLocalTodayIso(),
  fallbackReason?: string,
): SprintQuickSheet {
  const cleaned = extractJsonObjectText(rawText);
  const parsed = JSON.parse(cleaned) as {
    title?: string;
    estimatedMinutes?: number;
    items?: Array<Record<string, unknown>>;
  };
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  if (rawItems.length === 0) {
    throw new Error('AI 未返回快刷题清单');
  }

  const sheetId = `sqs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const mapped: SprintQuickSheetItem[] = rawItems.slice(0, 10).map((entry, idx) => {
    const type = normalizeQuickSheetType(entry.type);
    const opts = type === '选择' ? cleanStringList(entry.options, 4) : [];
    const normalizedOpts = opts.length >= 2 ? opts : undefined;
    return {
      id: `${sheetId}_q${idx + 1}`,
      type,
      prompt: String(entry.prompt ?? `完成第 ${idx + 1} 道快刷题`).trim(),
      options: normalizedOpts,
      answer: normalizedOpts
        ? normalizeMcqAnswer(String(entry.answer ?? '').trim(), normalizedOpts)
        : String(entry.answer ?? '').trim() || '结合课本要点核对',
      tip: typeof entry.tip === 'string' && entry.tip.trim() ? entry.tip.trim() : undefined,
      estMinutes: Math.max(0.5, Math.min(3, Number(entry.estMinutes) || 1)),
      sourceTopicTitle:
        typeof entry.sourceTopicTitle === 'string' && entry.sourceTopicTitle.trim()
          ? entry.sourceTopicTitle.trim()
          : undefined,
    };
  });

  const filtered = filterOutEssayQuickSheetItems(mapped, guide.subject);
  if (filtered.length === 0) {
    throw new Error('过滤作文题后无有效快刷题');
  }

  return {
    id: sheetId,
    guideId: guide.id,
    unitLabel,
    title:
      parsed.title?.trim() || `${formatGradeDisplay(guide.grade)}${guide.subject} · ${unitLabel}`,
    subject: guide.subject,
    grade: guide.grade,
    term: guide.term,
    excludedEssay: guide.subject === '语文',
    estimatedMinutes: Math.max(5, Math.min(15, Number(parsed.estimatedMinutes) || 10)),
    items: filtered,
    engineUsed,
    fallbackReason,
    createdAt: today,
  };
}

export async function generateSprintQuickSheet(
  guide: SprintGuide,
  unitLabel: string,
  aiConfig: AIConfig,
  callJson: (
    prompt: string,
    cfg: AIConfig,
    timeoutMs?: number,
  ) => Promise<{ text: string; modelName: string }>,
): Promise<SprintQuickSheet> {
  const today = getLocalTodayIso();
  const nonEssayItems = guide.items.filter((i) => !isChineseEssayTopic(i, guide.subject));
  const scoped =
    unitLabel === ALL_UNITS_LABEL
      ? nonEssayItems
      : nonEssayItems.filter((i) => i.section === unitLabel);

  try {
    const prompt = buildQuickSheetPrompt(guide, unitLabel, scoped);
    const { text } = await callJson(prompt, aiConfig, 35000);
    return parseQuickSheetJson(text, guide, unitLabel, 'gemini', today);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'AI 暂不可用，已切换离线快刷清单';
    return buildLocalQuickSheetFallback(guide, unitLabel, today, reason);
  }
}

export function convertQuickSheetItemToMistake(
  qItem: SprintQuickSheetItem,
  sheet: Pick<SprintQuickSheet, 'grade' | 'term' | 'subject' | 'unitLabel'>,
  today = getLocalTodayIso(),
): Mistake {
  const stage = getStageByGrade(sheet.grade);
  const optionBlock =
    qItem.options && qItem.options.length > 0 ? `\n${qItem.options.join('\n')}` : '';

  return {
    id: `m_qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    grade: sheet.grade,
    stage,
    subject: sheet.subject,
    isAdvanced: false,
    knowledgeNodeId: null,
    errorDimension: '习惯',
    errorTag: (qItem.sourceTopicTitle || sheet.unitLabel).slice(0, 6) || '快刷薄弱',
    source: `10分钟快刷 · ${sheet.unitLabel}`,
    questionText: `${qItem.prompt}${optionBlock}`,
    wrongAnswer: '快刷自查时没背熟 / 卡壳',
    correctAnswer: qItem.answer,
    solutionSteps: [qItem.tip || `参考答案：${qItem.answer}`],
    mnemonic: qItem.tip || '每天 10 分钟口答快刷，把熟记变肌肉记忆。',
    pitfalls: qItem.tip ? [qItem.tip] : undefined,
    variants: [],
    status: 'pending',
    createdAt: today,
    updatedAt: today,
    reviewState: createInitialReviewState(today, today),
  };
}
