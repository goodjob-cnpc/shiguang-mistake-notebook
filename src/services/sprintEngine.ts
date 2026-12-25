import type {
  AIConfig,
  AIEngineUsed,
  ExamFrequency,
  Grade,
  KnowledgeNode,
  Mistake,
  SprintEssayMaterial,
  SprintGuide,
  SprintKnowledgeItem,
  SprintPracticeQuestion,
  SprintTerm,
  SprintTopicDeepDive,
  Subject,
} from '../types/schema.ts';
import { formatGradeDisplay, getStageByGrade } from '../types/schema.ts';
import { createInitialReviewState, getLocalTodayIso } from './reviewQueue.ts';

export const MAX_SPRINT_GUIDES = 12;

export const TEXTBOOK_EDITIONS = [
  '人教版（统编）',
  '苏教版',
  '沪教版',
  '北师大版',
  '译林版（英语）',
  '通用课标',
] as const;

export const EXAM_REGIONS = [
  '江苏 / 无锡',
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
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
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
      "answer": "A",
      "analysis": "简明分步解析",
      "pitfallTip": "本题专治哪个踩坑点"
    }
  ]
}
必须恰好返回 3 道由易到难的典型易错题${isEssayTopic ? '，并在 essayMaterials 中给出 6 个万能核心作文素材' : ''}。`;
}

export function parseSprintGuideJson(
  rawText: string,
  params: SprintGuideParams,
  engineUsed: AIEngineUsed,
  today = getLocalTodayIso(),
  fallbackReason?: string,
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
    const pitfalls = cleanStringList(entry.pitfalls, 3);
    const examTypes = cleanStringList(entry.examTypes, 4);
    const extraLabel = typeof entry.extraLabel === 'string' ? entry.extraLabel.trim() : '';
    const extraContent = typeof entry.extraContent === 'string' ? entry.extraContent.trim() : '';
    return {
      id: `${guideId}_i${idx}`,
      section,
      title: String(entry.title ?? `考点 ${idx + 1}`).trim(),
      frequency: normalizeFrequency(entry.frequency),
      summary: String(entry.summary ?? '请结合课本例题回顾该考点核心定义。').trim(),
      examTypes: examTypes.length > 0 ? examTypes : ['基础选择 / 填空', '综合应用'],
      pitfalls: pitfalls.length > 0 ? pitfalls : ['审题圈出关键词，作答后回代检验。'],
      extraLabel: extraLabel || undefined,
      extraContent: extraContent || undefined,
      mastery: 'unreviewed',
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
    return {
      id: `${topicKey}_q${idx + 1}`,
      question: String(q.question ?? `请完成第 ${idx + 1} 道巩固练习题。`).trim(),
      options: opts.length >= 2 ? opts : undefined,
      answer: String(q.answer ?? 'A').trim(),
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
  ) => Promise<{ text: string; modelName: string }>,
): Promise<SprintGuide> {
  const today = getLocalTodayIso();
  try {
    const prompt = buildSprintGuidePrompt(params);
    const { text } = await callJson(prompt, aiConfig);
    return parseSprintGuideJson(text, params, 'gemini', today);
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
