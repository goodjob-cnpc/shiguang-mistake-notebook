import {
  ALL_GRADES,
  getStageByGrade,
  type AIConfig,
  type AIEngineUsed,
  type ErrorDimension,
  type GeminiEngineConfig,
  type Grade,
  type InboxItem,
  type KnowledgeNode,
  type Mistake,
  type OpenAIEngineConfig,
  type Reflection,
  type Subject,
  type UserProfile,
} from '../types/schema';
import { extractBase64FromDataUrl } from '../utils/imageUtils';

export interface OrganizeContext {
  userProfile: UserProfile;
  knowledgeNodes: KnowledgeNode[];
}

export interface OrganizeResult {
  engineUsed: AIEngineUsed;
  modelName: string;
  fallbackReason?: string;
  mistakes: Mistake[];
  reflections: Reflection[];
}

interface RawAIMistake {
  grade?: string;
  subject?: string;
  isAdvanced?: boolean;
  knowledgeNodeId?: string | null;
  errorDimension?: string;
  errorTag?: string;
  source?: string;
  questionText?: string;
  wrongAnswer?: string;
  correctAnswer?: string;
  solutionSteps?: string[];
  mnemonic?: string;
  variants?: {
    type?: string;
    question?: string;
    answer?: string;
    analysis?: string;
  }[];
  itemIndex?: number;
}

interface RawAIReflection {
  grade?: string;
  subject?: string;
  content?: string;
  linkedDimension?: string;
}

interface RawAIPayload {
  mistakes?: RawAIMistake[];
  reflections?: RawAIReflection[];
}

const VALID_DIMENSIONS: ErrorDimension[] = ['方法', '习惯', '心理', '审题'];
const VALID_SUBJECTS: Subject[] = [
  '数学',
  '语文',
  '英语',
  '英语 KET/PET',
  '物理',
  '化学',
];

function getTodayDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function normalizeBaseUrl(url: string, fallback: string): string {
  const cleaned = url.trim().replace(/\/+$/, '');
  return cleaned || fallback;
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function normalizeGrade(raw: string | undefined, fallback: Grade): Grade {
  if (!raw) return fallback;
  const matched = ALL_GRADES.find(
    (g) => g.grade === raw || g.label === raw || raw.includes(g.grade),
  );
  return matched ? matched.grade : fallback;
}

function normalizeDimension(raw: string | undefined): ErrorDimension {
  if (!raw) return '审题';
  const hit = VALID_DIMENSIONS.find((d) => raw.includes(d));
  return hit ?? '审题';
}

function normalizeSubject(raw: string | undefined): Subject {
  if (!raw) return '数学';
  if (raw.includes('KET') || raw.includes('PET')) return '英语 KET/PET';
  const hit = VALID_SUBJECTS.find((s) => raw.includes(s));
  return hit ?? '数学';
}

function buildSystemPrompt(ctx: OrganizeContext): string {
  const kpSummary = ctx.knowledgeNodes
    .map((n) => `${n.id}|${n.system}|${n.grade}|${n.module}|${n.name}`)
    .join('\n');

  return `你是「拾光 · 全学段冒险成长错题本」的 AI 结构化整理助手。
学生当前档案：姓名=${ctx.userProfile.name}，当前年级=${ctx.userProfile.currentGrade}（${ctx.userProfile.stage}），超前探索领域=${ctx.userProfile.advancedTopics.join('、') || '无'}。

参考知识底座（格式：id|体系|年级|模块|名称）：
${kpSummary}

请将用户提交的多条收集箱原始资料（可能是文字、题干、试卷照片、PDF 试卷或语音录音/日常感悟）批量结构化整理，严格输出 JSON 对象（不要有多余说明文字），格式如下：
{
  "mistakes": [
    {
      "itemIndex": 0,
      "grade": "五年级",
      "subject": "数学|语文|英语|英语 KET/PET|物理|化学",
      "isAdvanced": false,
      "knowledgeNodeId": "匹配的底座id或null",
      "errorDimension": "方法|习惯|心理|审题",
      "errorTag": "2~6字短标签",
      "questionText": "清晰清洗后的题干，数学/物理/化学公式统一使用 KaTeX $...$ 包裹",
      "wrongAnswer": "原错解或常见典型误区",
      "correctAnswer": "简洁正确答案",
      "solutionSteps": ["第一步...", "第二步..."],
      "mnemonic": "1句朗朗上口的避坑口诀",
      "variants": [
        {
          "type": "同源换数|逆向题|拔高题",
          "question": "举一反三变式题干（公式用 $...$）",
          "answer": "答案",
          "analysis": "解析"
        }
      ]
    }
  ],
  "reflections": [
    {
      "grade": "五年级",
      "subject": "通用|数学|语文|英语|英语 KET/PET|物理|化学",
      "content": "日常思考或反思杂说原文/提炼",
      "linkedDimension": "方法|习惯|心理|审题"
    }
  ]
}
规则：
1. 纯感悟、反思、方法总结归入 reflections；具体题目、作业图、PDF 错题、错题笔记归入 mistakes。
2. 若题目属于高于当前年级（${ctx.userProfile.currentGrade}）的学段内容（如初中物理/化学、KET/PET、高中先修），请将 isAdvanced 设为 true 并标明对应 grade。
3. 若识别到图片中有题干与手写错解，请去手写干扰提取纯净题干，并保留原错解分析。
4. 若附件为 PDF 试卷，请按其中错题或重点题拆分出多条 mistakes（共用同一 itemIndex），并保留清晰 KaTeX 公式。
5. 若附件为语音录音（audio/*），请先听写核心内容：属于具体题目或错题复述的归入 mistakes，属于学习感悟/方法的归入 reflections。`;
}

function hydratePayload(
  payload: RawAIPayload,
  items: InboxItem[],
  ctx: OrganizeContext,
): { mistakes: Mistake[]; reflections: Reflection[] } {
  const today = getTodayDate();
  const baseTs = Date.now();

  const mistakes: Mistake[] = (payload.mistakes ?? []).map((rm, idx) => {
    const sourceItem =
      typeof rm.itemIndex === 'number' && items[rm.itemIndex]
        ? items[rm.itemIndex]
        : items[idx];
    const grade = normalizeGrade(rm.grade, ctx.userProfile.currentGrade);
    const subject = normalizeSubject(rm.subject);
    const validKp =
      rm.knowledgeNodeId &&
      ctx.knowledgeNodes.some((n) => n.id === rm.knowledgeNodeId)
        ? rm.knowledgeNodeId
        : null;

    return {
      id: `m_ai_${baseTs}_${idx}`,
      grade,
      stage: getStageByGrade(grade),
      subject,
      isAdvanced: Boolean(rm.isAdvanced),
      knowledgeNodeId: validKp,
      errorDimension: normalizeDimension(rm.errorDimension),
      errorTag: rm.errorTag?.trim() || '待强化要点',
      source: rm.source?.trim() || sourceItem?.sourceLabel || '多端收集箱',
      questionText:
        rm.questionText?.trim() || sourceItem?.content || '（已上传原卷图片，待补充题干）',
      originalImageUrl: sourceItem?.imageDataUrl,
      wrongAnswer: rm.wrongAnswer?.trim() || '待结合原卷核对原错解。',
      correctAnswer: rm.correctAnswer?.trim() || '详见分步解析',
      solutionSteps:
        Array.isArray(rm.solutionSteps) && rm.solutionSteps.length > 0
          ? rm.solutionSteps
          : ['请对照题干条件与公式逐步演算核对。'],
      mnemonic: rm.mnemonic?.trim() || '先圈关键词辨清题意，再动笔逐步演算。',
      variants:
        Array.isArray(rm.variants) && rm.variants.length > 0
          ? rm.variants.map((v) => ({
              type:
                v.type === '逆向题' || v.type === '拔高题'
                  ? v.type
                  : '同源换数',
              question: v.question?.trim() || '请根据本题思路自编一道换数题并求解。',
              answer: v.answer?.trim() || '自行核验',
              analysis: v.analysis?.trim() || '保持解题步骤一致，更换数据后回代验证。',
            }))
          : [],
      status: 'pending',
      createdAt: today,
    };
  });

  const reflections: Reflection[] = (payload.reflections ?? []).map((rr, idx) => ({
    id: `r_ai_${baseTs}_${idx}`,
    grade: normalizeGrade(rr.grade, ctx.userProfile.currentGrade),
    subject:
      rr.subject === '通用' ? '通用' : normalizeSubject(rr.subject),
    content: rr.content?.trim() || '坚持复盘，每天进步一点点。',
    linkedDimension: normalizeDimension(rr.linkedDimension),
    createdAt: today,
  }));

  return { mistakes, reflections };
}

function extractGeminiText(data: {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}): string {
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const answerText = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text ?? '')
    .join('')
    .trim();
  if (answerText) return answerText;
  return parts
    .filter((p) => typeof p.text === 'string')
    .map((p) => p.text ?? '')
    .join('')
    .trim();
}

async function callGeminiOrganize(
  items: InboxItem[],
  ctx: OrganizeContext,
  cfg: GeminiEngineConfig,
): Promise<{ mistakes: Mistake[]; reflections: Reflection[] }> {
  const baseUrl = normalizeBaseUrl(
    cfg.baseUrl,
    'https://generativelanguage.googleapis.com/v1beta',
  );
  const model = cfg.model.trim() || 'gemini-3.5-flash-lite';
  const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey.trim())}`;

  const parts: Record<string, unknown>[] = [
    {
      text: `${buildSystemPrompt(ctx)}\n\n以下是本次待整理的 ${items.length} 条收集箱资料：`,
    },
  ];

  items.forEach((item, index) => {
    const fileNote = item.attachmentName ? `；附件名=${item.attachmentName}` : '';
    parts.push({
      text: `【资料 #${index}】来源=${item.sourceLabel}；类型=${item.kind}${fileNote}；文本=${item.content || '（无附言，请直接识别下方附件）'}`,
    });
    if (item.imageDataUrl) {
      const { mimeType, base64 } = extractBase64FromDataUrl(item.imageDataUrl);
      parts.push({
        inline_data: {
          mime_type: mimeType,
          data: base64,
        },
      });
    }
    if (item.attachmentDataUrl) {
      const { mimeType, base64 } = extractBase64FromDataUrl(item.attachmentDataUrl);
      parts.push({
        inline_data: {
          mime_type: item.attachmentMimeType || mimeType,
          data: base64,
        },
      });
    }
  });

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  const rawText = extractGeminiText(data);
  if (!rawText) throw new Error('Gemini 未返回有效内容');
  const parsed = JSON.parse(stripJsonFence(rawText)) as RawAIPayload;
  return hydratePayload(parsed, items, ctx);
}

async function callOpenAIOrganize(
  items: InboxItem[],
  ctx: OrganizeContext,
  cfg: OpenAIEngineConfig,
): Promise<{ mistakes: Mistake[]; reflections: Reflection[] }> {
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, 'https://api.openai.com/v1');
  const model = cfg.model.trim() || 'gpt-4o-mini';
  const endpoint = `${baseUrl}/chat/completions`;

  const userContent: Record<string, unknown>[] = [
    {
      type: 'text',
      text: `以下是本次待整理的 ${items.length} 条收集箱资料，请严格输出 JSON：`,
    },
  ];

  items.forEach((item, index) => {
    userContent.push({
      type: 'text',
      text: `【资料 #${index}】来源=${item.sourceLabel}；类型=${item.kind}；文本=${item.content || '（无附言，请直接识别下方图片）'}`,
    });
    if (item.imageDataUrl) {
      userContent.push({
        type: 'image_url',
        image_url: { url: item.imageDataUrl },
      });
    }
  });

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt(ctx) },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const rawText = data.choices?.[0]?.message?.content ?? '';
  if (!rawText) throw new Error('OpenAI 未返回有效内容');
  const parsed = JSON.parse(stripJsonFence(rawText)) as RawAIPayload;
  return hydratePayload(parsed, items, ctx);
}

/** 本地离线智能整理兜底引擎（无需 API Key，按学科/关键词结构化归档） */
function runLocalFallbackOrganize(
  items: InboxItem[],
  ctx: OrganizeContext,
): { mistakes: Mistake[]; reflections: Reflection[] } {
  const today = getTodayDate();
  const baseTs = Date.now();
  const mistakes: Mistake[] = [];
  const reflections: Reflection[] = [];

  items.forEach((item, idx) => {
    const text = item.content.trim();
    const isPhysics = /物理|电路|串联|并联|折射|反射|密度|压强|声音/.test(text);
    const isChemistry = /化学|氧气|氮气|元素|化合价|生锈|燃烧|摩尔/.test(text);
    const isEnglish = /PET|KET|英语|阅读|单词|介词|完形|[A-Za-z]{6,}/.test(text);
    const isMath = /长方体|鱼缸|面积|分数|方程|几何|行程|抽屉|整除|不等式|集合|\$|[0-9]+.*[dm米棵天]/.test(text);
    const looksLikeReflection =
      item.kind === 'voice' ||
      (!item.imageDataUrl &&
        /发现|觉得|原来|以后|今天.*(记得|必须|终于|懂了|不错|开心|反思|感悟|笔记)/.test(text) &&
        !text.includes('？') &&
        !text.includes('?'));

    if (looksLikeReflection && !isPhysics && !/鱼缸|计算|求/.test(text)) {
      const dim: ErrorDimension = /画图|草图|对齐|跳步|习惯|先看/.test(text)
        ? '习惯'
        : /改错|直觉|紧张|粗心|心理/.test(text)
          ? '心理'
          : /条件|单位|圈|漏看|审题/.test(text)
            ? '审题'
            : '方法';
      reflections.push({
        id: `r_loc_${baseTs}_${idx}`,
        grade: isEnglish ? '六年级' : ctx.userProfile.currentGrade,
        subject: isEnglish
          ? '英语 KET/PET'
          : isChemistry
            ? '化学'
            : isPhysics
              ? '物理'
              : isMath
                ? '数学'
                : '通用',
        content: text || '随手记录了一次学习感悟。',
        linkedDimension: dim,
        createdAt: today,
      });
      return;
    }

    // 结构化错题模板匹配
    if (text.includes('鱼缸')) {
      mistakes.push({
        id: `m_loc_${baseTs}_${idx}`,
        grade: ctx.userProfile.currentGrade,
        stage: getStageByGrade(ctx.userProfile.currentGrade),
        subject: '数学',
        isAdvanced: false,
        knowledgeNodeId: 'gs_5_geo_01',
        errorDimension: '审题',
        errorTag: '漏看“无盖”',
        source: item.sourceLabel,
        questionText:
          '一个长方体鱼缸，长 $8\\text{ dm}$、宽 $5\\text{ dm}$、高 $6\\text{ dm}$（无盖），做这个鱼缸至少需要多少平方分米玻璃？',
        originalImageUrl: item.imageDataUrl,
        wrongAnswer: '套用完整表面积公式算了 $6$ 个面：$2\\times(8\\times 5 + 8\\times 6 + 5\\times 6) = 236\\text{ dm}^2$。',
        correctAnswer: '$196\\text{ dm}^2$',
        solutionSteps: [
          '审题标记：鱼缸「无盖」，只算底面 + 前后 + 左右共 $5$ 个面。',
          '底面积：$8 \\times 5 = 40\\text{ dm}^2$；侧面积：$2 \\times (8 \\times 6 + 5 \\times 6) = 156\\text{ dm}^2$。',
          '合计：$40 + 156 = 196\\text{ dm}^2$。',
        ],
        mnemonic: '鱼缸无盖算五面，通风管开口算四面，读题先标面数！',
        variants: [
          {
            type: '同源换数',
            question: '做一节长 $10\\text{ dm}$、宽 $4\\text{ dm}$、高 $4\\text{ dm}$ 的铁皮通风管（两端开口），至少需要多少铁皮？',
            answer: '$160\\text{ dm}^2$',
            analysis: '两端开口只算 $4$ 个侧面：$(4 + 4) \\times 2 \\times 10 = 160\\text{ dm}^2$。',
          },
        ],
        status: 'pending',
        createdAt: today,
      });
      return;
    }

    if (isPhysics) {
      mistakes.push({
        id: `m_loc_${baseTs}_${idx}`,
        grade: '初二',
        stage: '初中',
        subject: '物理',
        isAdvanced: ctx.userProfile.stage === '小学',
        knowledgeNodeId: 'mid_phy_04',
        errorDimension: '方法',
        errorTag: '电路路径误判',
        source: item.sourceLabel,
        questionText:
          text || '串联电路中，如果一个开关断开，两盏小灯泡会同时熄灭吗？',
        originalImageUrl: item.imageDataUrl,
        wrongAnswer: '误以为开关只会控制它后面的那一盏灯熄灭。',
        correctAnswer: '会同时熄灭（串联电路只有一条电流路径）',
        solutionSteps: [
          '串联电路中所有用电器和开关首尾相连，只有唯一一条电流回路。',
          '任意一处断开，整个回路电流瞬间为零，两盏灯同时熄灭。',
        ],
        mnemonic: '串联一条路断一处全灭，并联各支路互不影响！',
        variants: [
          {
            type: '逆向题',
            question: '并联电路中，若其中一条支路的灯泡灯丝断了，另一条支路的灯泡会受影响吗？',
            answer: '不会，依然正常发光',
            analysis: '并联电路各支路独立连接在电源两端，互不干扰。',
          },
        ],
        status: 'pending',
        createdAt: today,
      });
      return;
    }

    if (isChemistry) {
      mistakes.push({
        id: `m_loc_${baseTs}_${idx}`,
        grade: '初三',
        stage: '初中',
        subject: '化学',
        isAdvanced: ctx.userProfile.stage === '小学',
        knowledgeNodeId: 'mid_che_01',
        errorDimension: '审题',
        errorTag: '化学概念辨析',
        source: item.sourceLabel,
        questionText: text || '请判断该生活现象属于物理变化还是化学变化，并说明理由。',
        originalImageUrl: item.imageDataUrl,
        wrongAnswer: '仅凭外观变化（如颜色、状态）直接下结论，未核查新物质。',
        correctAnswer: '判断核心：是否有新物质生成',
        solutionSteps: [
          '观察变化前后物质种类是否发生改变。',
          '若无新物质生成（如熔化、挥发、破碎）为物理变化；若有新物质生成（如燃烧、生锈）为化学变化。',
        ],
        mnemonic: '物理化学变化分界线：有没有“新物质”出生！',
        variants: [
          {
            type: '同源换数',
            question: '“铁杵磨成针”和“蜡炬成灰”分别属于什么变化？',
            answer: '前者物理变化，后者化学变化',
            analysis: '磨针只改形状；燃烧生成了 $\\text{CO}_2$ 和 $\\text{H}_2\\text{O}$。',
          },
        ],
        status: 'pending',
        createdAt: today,
      });
      return;
    }

    if (isEnglish) {
      mistakes.push({
        id: `m_loc_${baseTs}_${idx}`,
        grade: '六年级',
        stage: '小学',
        subject: '英语 KET/PET',
        isAdvanced: true,
        knowledgeNodeId: 'eng_pet_01',
        errorDimension: '习惯',
        errorTag: '搭配与细节定位',
        source: item.sourceLabel,
        questionText: text || '【英语 KET/PET 整理】请复习该题的核心固定搭配与关键词定位。',
        originalImageUrl: item.imageDataUrl,
        wrongAnswer: '未先划题干关键词直接通读，容易被同义干扰项带偏。',
        correctAnswer: '先圈关键词回文定位，再结合固定搭配判断',
        solutionSteps: [
          '先读题干划出人名、时间、动词搭配等定位词。',
          '回到原文找到同义替换句，核对时态与介词固定搭配。',
        ],
        mnemonic: 'PET 阅读三步走：划词、定位、核搭配！',
        variants: [
          {
            type: '同源换数',
            question: 'My friend is keen ______ learning physics experiments. (in / on / at)',
            answer: 'on',
            analysis: 'be keen on doing sth. 为高频固定搭配。',
          },
        ],
        status: 'pending',
        createdAt: today,
      });
      return;
    }

    // 通用错题/拍照图兜底入库
    mistakes.push({
      id: `m_loc_${baseTs}_${idx}`,
      grade: ctx.userProfile.currentGrade,
      stage: getStageByGrade(ctx.userProfile.currentGrade),
      subject: isMath ? '数学' : '语文',
      isAdvanced: false,
      knowledgeNodeId: null,
      errorDimension: '习惯',
      errorTag: item.imageDataUrl ? '拍卷待精修' : '随手录入题',
      source: item.sourceLabel,
      questionText: text || '已保存原卷照片，配置 Gemini / OpenAI Key 后可自动 OCR 清洗题干与公式。',
      originalImageUrl: item.imageDataUrl,
      wrongAnswer: '本地离线模式下已保留原图/原文，请核对原错解并补充反思。',
      correctAnswer: '建议在「AI 引擎设置」中填入 Gemini 免费 Key 以开启真多模态识别。',
      solutionSteps: [
        '圈出题干中的已知条件与单位限制。',
        '列出规范计算/推理过程并回代检验。',
      ],
      mnemonic: '拍题先归档，周末集中复盘不遗漏！',
      variants: [
        {
          type: '同源换数',
          question: '请尝试遮住答案重做一遍本题，并口述关键突破口。',
          answer: '独立复现完整步骤即为过关',
          analysis: '能讲清楚给别人听，才算真正掌握。',
        },
      ],
      status: 'pending',
      createdAt: today,
    });
  });

  return { mistakes, reflections };
}

/**
 * 三级优先 AI 批量整理入口：
 * 1. Google AI Studio (Gemini)
 * 2. OpenAI 兼容接口
 * 3. 本地离线智能兜底引擎
 */
export async function organizeInboxBatch(
  items: InboxItem[],
  ctx: OrganizeContext,
  aiConfig: AIConfig,
): Promise<OrganizeResult> {
  const reasons: string[] = [];

  // 优先级 1：Google AI Studio (Gemini)
  if (aiConfig.gemini.enabled && aiConfig.gemini.apiKey.trim()) {
    try {
      const result = await callGeminiOrganize(items, ctx, aiConfig.gemini);
      return {
        engineUsed: 'gemini',
        modelName: aiConfig.gemini.model || 'gemini-3.5-flash-lite',
        ...result,
      };
    } catch (err) {
      reasons.push(
        `Gemini 不可用（${err instanceof Error ? err.message : '未知错误'}）`,
      );
    }
  }

  // 优先级 2：OpenAI 兼容接口
  if (aiConfig.openai.enabled && aiConfig.openai.apiKey.trim()) {
    try {
      const result = await callOpenAIOrganize(items, ctx, aiConfig.openai);
      return {
        engineUsed: 'openai',
        modelName: aiConfig.openai.model || 'gpt-4o-mini',
        fallbackReason: reasons.length > 0 ? `${reasons.join('；')}，已自动切换 OpenAI` : undefined,
        ...result,
      };
    } catch (err) {
      reasons.push(
        `OpenAI 不可用（${err instanceof Error ? err.message : '未知错误'}）`,
      );
    }
  }

  // 优先级 3：本地离线智能引擎兜底
  if (!aiConfig.enableLocalFallback) {
    throw new Error(
      reasons.length > 0
        ? reasons.join('；')
        : '未配置可用的 Gemini 或 OpenAI API Key，且已关闭本地兜底引擎',
    );
  }

  // 轻微延迟提供清晰反馈
  await new Promise((resolve) => window.setTimeout(resolve, 450));
  const localResult = runLocalFallbackOrganize(items, ctx);
  return {
    engineUsed: 'local',
    modelName: '本地离线智能引擎',
    fallbackReason:
      reasons.length > 0 ? `${reasons.join('；')}，已自动降级为本地整理` : undefined,
    ...localResult,
  };
}

export async function testGeminiConnection(
  cfg: GeminiEngineConfig,
): Promise<{ ok: boolean; message: string }> {
  if (!cfg.apiKey.trim()) {
    return { ok: false, message: '请先填写 Google AI Studio API Key' };
  }
  const baseUrl = normalizeBaseUrl(
    cfg.baseUrl,
    'https://generativelanguage.googleapis.com/v1beta',
  );
  const model = cfg.model.trim() || 'gemini-3.5-flash-lite';
  const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey.trim())}`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Reply OK' }] }],
      }),
    });
    if (!res.ok) {
      let detail = '';
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        if (errJson.error?.message) {
          detail = `：${errJson.error.message.slice(0, 80)}`;
        }
      } catch {
        // ignore JSON parse failure
      }
      return {
        ok: false,
        message: `连接失败（HTTP ${res.status}${detail}）`,
      };
    }
    return { ok: true, message: `Gemini（${model}）连通成功！` };
  } catch (err) {
    return {
      ok: false,
      message: `无法直连 Gemini（${err instanceof Error ? err.message : '网络受限'}）`,
    };
  }
}

export async function testOpenAIConnection(
  cfg: OpenAIEngineConfig,
): Promise<{ ok: boolean; message: string }> {
  if (!cfg.apiKey.trim()) {
    return { ok: false, message: '请先填写 OpenAI（或兼容接口）API Key' };
  }
  const baseUrl = normalizeBaseUrl(cfg.baseUrl, 'https://api.openai.com/v1');
  const model = cfg.model.trim() || 'gpt-4o-mini';

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'Reply OK' }],
      }),
    });
    if (!res.ok) {
      return { ok: false, message: `连接失败（HTTP ${res.status}），请检查 Base URL / Key / 模型名` };
    }
    return { ok: true, message: `OpenAI（${model}）连通成功！` };
  } catch (err) {
    return {
      ok: false,
      message: `无法连接 OpenAI（${err instanceof Error ? err.message : '网络受限'}）`,
    };
  }
}

export interface RawExternalInboxItem {
  id?: string;
  kind?: 'photo' | 'screenshot' | 'pdf' | 'audio' | 'voice' | 'text';
  sourceChannel?: 'wechat_agent' | 'feishu_bot' | 'quick_capture' | string;
  sourceLabel?: string;
  content?: string;
  imageDataUrl?: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  createdAt?: string;
}

export interface FeishuSyncMeta {
  enabled: boolean;
  chatsCount: number;
  pulledCount: number;
  error?: string;
}

export interface PullCloudInboxResult {
  items: InboxItem[];
  feishuSync?: FeishuSyncMeta;
}

/**
 * 从云端收集箱（飞书收集群主动拉取 / 全平台速传 / 微信智能体）拉取新资料并附带飞书同步状态
 * 兼容返回格式：InboxItem[] 或 { items: InboxItem[], feishuSync?: FeishuSyncMeta }
 */
export async function pullCloudInboxWithMeta(
  endpointUrl: string,
  webhookToken: string,
): Promise<PullCloudInboxResult> {
  const cleanUrl = endpointUrl.trim();
  if (!cleanUrl) {
    throw new Error('请先填写云端收集箱同步地址（Sync Endpoint URL）');
  }

  const res = await fetch(cleanUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(webhookToken.trim() ? { 'X-Shiguang-Token': webhookToken.trim() } : {}),
    },
  });

  if (!res.ok) {
    throw new Error(`同步接口返回 HTTP ${res.status}`);
  }

  const data = (await res.json()) as
    | RawExternalInboxItem[]
    | { items?: RawExternalInboxItem[]; feishuSync?: FeishuSyncMeta };
  const list = Array.isArray(data) ? data : (data.items ?? []);
  const feishuSync = Array.isArray(data) ? undefined : data.feishuSync;
  const today = getTodayDate();

  const items: InboxItem[] = list
    .filter((entry) =>
      Boolean(entry.content?.trim() || entry.imageDataUrl || entry.attachmentDataUrl),
    )
    .map((entry, idx) => {
      const channel =
        entry.sourceChannel === 'feishu_bot' ||
        entry.sourceChannel === 'quick_capture' ||
        entry.sourceChannel === 'wechat_agent'
          ? entry.sourceChannel
          : entry.id?.startsWith('fs_')
            ? 'feishu_bot'
            : entry.id?.startsWith('ext_')
              ? 'quick_capture'
              : 'wechat_agent';
      const defaultKind =
        entry.attachmentMimeType === 'application/pdf'
          ? 'pdf'
          : entry.attachmentMimeType?.startsWith('audio/')
            ? 'audio'
            : entry.imageDataUrl
              ? 'photo'
              : 'text';
      return {
        id: entry.id || `wx_${Date.now()}_${idx}`,
        kind: entry.kind ?? defaultKind,
        sourceChannel: channel,
        sourceLabel:
          entry.sourceLabel?.trim() ||
          (channel === 'feishu_bot'
            ? '飞书收集群'
            : channel === 'quick_capture'
              ? '全平台速传'
              : '云端收集箱'),
        content: entry.content?.trim() || '',
        imageDataUrl: entry.imageDataUrl,
        attachmentDataUrl: entry.attachmentDataUrl,
        attachmentName: entry.attachmentName,
        attachmentMimeType: entry.attachmentMimeType,
        createdAt: entry.createdAt || today,
      };
    });

  return { items, feishuSync };
}

export async function pullFromWeChatEndpoint(
  endpointUrl: string,
  webhookToken: string,
): Promise<InboxItem[]> {
  const { items } = await pullCloudInboxWithMeta(endpointUrl, webhookToken);
  return items;
}

/**
 * 批量整理入库成功后，通知云端收集箱清理已处理条目，避免重复拉取
 */
export async function ackWeChatEndpoint(
  endpointUrl: string,
  webhookToken: string,
  ids: string[],
): Promise<void> {
  const cleanUrl = endpointUrl.trim().replace(/\/+$/, '');
  if (!cleanUrl || ids.length === 0) return;

  try {
    await fetch(`${cleanUrl}/ack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(webhookToken.trim() ? { 'X-Shiguang-Token': webhookToken.trim() } : {}),
      },
      body: JSON.stringify({ ids }),
    });
  } catch {
    // 云端清理失败不影响本地已归档结果
  }
}
