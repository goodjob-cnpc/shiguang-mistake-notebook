import type {
  AIConfig,
  AIEngineUsed,
  Grade,
  KnowledgeNode,
  Mistake,
  QuizNodeReport,
  QuizQuestion,
  QuizQuestionType,
  QuizStrategy,
  Subject,
  UserProfile,
} from '../types/schema';
import { getStageByGrade } from '../types/schema';
import { QUIZ_BANK, buildSupplementalMathQuestion } from '../data/quizBank';
import {
  getActiveCloudToken,
  getWorkerGeminiProxyUrl,
  normalizeGeminiModel,
} from './aiEngine';
import { isAnswerEquivalent } from './answerMatch';
import { repairJsonLatexEscapes, sanitizeMathText } from './latexSanitizer';

export interface QuizGenerateParams {
  targetGrade: Grade;
  subject: Subject;
  count: 5 | 10 | 15;
  strategy: QuizStrategy;
  focusNodeId?: string | null;
}

export interface QuizGenerateContext {
  userProfile: UserProfile;
  knowledgeNodes: KnowledgeNode[];
}

export interface QuizGenerateResult {
  engineUsed: AIEngineUsed;
  modelName: string;
  fallbackReason?: string;
  questions: QuizQuestion[];
}

export interface QuizAnswerValue {
  value: string;
  selfEvalCorrect?: boolean;
}

export interface GradedQuestionDetail {
  question: QuizQuestion;
  userDisplay: string;
  isCorrect: boolean;
}

export interface QuizGradeReport {
  score: number;
  correctCount: number;
  totalCount: number;
  earnedStars: number;
  nodeReports: QuizNodeReport[];
  masteredNodeIds: string[];
  wrongNodeIds: string[];
  details: GradedQuestionDetail[];
  wrongMistakesDraft: Mistake[];
  weakAdvice: string;
  summary: string;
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

function normalizeAnswerText(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，。；：、（）()]/g, '')
    .replace(/％/g, '%');
}

function buildQuizPrompt(
  params: QuizGenerateParams,
  ctx: QuizGenerateContext,
): string {
  const matchesSubject = (nodeSubject: Subject, target: Subject) => {
    if (target === '英语' || target === '英语 KET/PET') {
      return nodeSubject === '英语' || nodeSubject === '英语 KET/PET';
    }
    return nodeSubject === target;
  };

  let relevantNodes = ctx.knowledgeNodes.filter((n) => {
    if (params.focusNodeId && n.id === params.focusNodeId) return true;
    return n.grade === params.targetGrade && matchesSubject(n.subject, params.subject);
  });

  if (relevantNodes.length < 3) {
    const extra = ctx.knowledgeNodes.filter(
      (n) =>
        matchesSubject(n.subject, params.subject) &&
        !relevantNodes.some((r) => r.id === n.id),
    );
    relevantNodes = [...relevantNodes, ...extra].slice(0, 20);
  }

  const strategyDesc =
    params.strategy === 'unverified'
      ? '优先专攻状态为 unverified 的未验证知识点'
      : params.strategy === 'need_work'
        ? '优先巩固状态为 need_work 的待攻克知识点'
        : '阶段综合摸底，均衡覆盖各核心考点';

  const focusTip = params.focusNodeId
    ? `请务必重点围绕知识点 id="${params.focusNodeId}" 命制至少 2 道题。`
    : '';

  return `你是「拾光 · 全学段冒险成长错题本」的 AI 闯关出题老师。
学生当前实际年级：${ctx.userProfile.currentGrade}；本次挑战目标：${params.targetGrade} · ${params.subject}；题量：${params.count} 题；出题策略：${strategyDesc}。${focusTip}

参考知识底座节点（id|名称|状态）：
${relevantNodes.map((n) => `${n.id}|${n.name}|${n.status}`).join('\n')}

请严格输出 JSON 对象（不要有多余说明），包含 questions 数组（长度恰好为 ${params.count}），混合使用 choice（选择题约60%）、fill（填空题约25%）、self_eval（解答思路自评题约15%）：
{
  "questions": [
    {
      "id": "q1",
      "type": "choice",
      "knowledgeNodeId": "对应节点id或null",
      "knowledgeNodeName": "考点名称",
      "questionText": "题干，数学/理化公式统一用 KaTeX $...$ 包裹（JSON 内双写反斜杠如 \\\\frac、\\\\div）",
      "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
      "analysis": "先写完整清晰的分步解析，再得出最终 answer（公式用 $...$）",
      "answer": "choice 填 A/B/C/D；fill 填与 analysis 结论完全一致的标准短答案；self_eval 填参考要点",
      "acceptableAnswers": ["仅 fill 填写可接受同义答案数组"],
      "mnemonic": "1句避坑口诀"
    }
  ]
}`;
}

function hydrateQuizQuestions(
  rawList: Record<string, unknown>[],
  params: QuizGenerateParams,
  nodes: KnowledgeNode[],
): QuizQuestion[] {
  return rawList.slice(0, params.count).map((raw, idx) => {
    const rawType = String(raw.type ?? 'choice');
    const type: QuizQuestionType =
      rawType === 'fill' || rawType === 'self_eval' ? rawType : 'choice';
    const rawKpId = typeof raw.knowledgeNodeId === 'string' ? raw.knowledgeNodeId : null;
    const matchedNode = rawKpId ? nodes.find((n) => n.id === rawKpId) : undefined;
    const options = Array.isArray(raw.options)
      ? raw.options.map((o) => String(o))
      : undefined;

    return {
      id: String(raw.id ?? `ai_q_${Date.now()}_${idx}`),
      type,
      grade: params.targetGrade,
      subject: params.subject,
      knowledgeNodeId: matchedNode ? matchedNode.id : null,
      knowledgeNodeName:
        String(raw.knowledgeNodeName ?? matchedNode?.name ?? `${params.subject}综合考点`),
      questionText: sanitizeMathText(String(raw.questionText ?? '题目生成异常，请重试。')),
      options: type === 'choice' ? options?.map((o) => sanitizeMathText(o)) : undefined,
      answer: sanitizeMathText(String(raw.answer ?? '')),
      acceptableAnswers: Array.isArray(raw.acceptableAnswers)
        ? raw.acceptableAnswers.map((a) => sanitizeMathText(String(a)))
        : undefined,
      analysis: sanitizeMathText(String(raw.analysis ?? '请结合知识点定义逐步检验。')),
      mnemonic: sanitizeMathText(String(raw.mnemonic ?? '审清题意再作答，一步一步更稳妥！')),
    };
  });
}

function generateLocalQuiz(
  params: QuizGenerateParams,
  ctx: QuizGenerateContext,
): QuizQuestion[] {
  const statusMap = new Map(ctx.knowledgeNodes.map((n) => [n.id, n.status]));
  const matchesSubject = (q: QuizQuestion) => {
    if (params.subject === '英语' || params.subject === '英语 KET/PET') {
      return q.subject === '英语' || q.subject === '英语 KET/PET';
    }
    return q.subject === params.subject;
  };

  const scoreQuestion = (q: QuizQuestion): number => {
    let score = 0;
    if (params.focusNodeId && q.knowledgeNodeId === params.focusNodeId) {
      score += 100;
    }
    if (matchesSubject(q)) score += 30;
    if (q.grade === params.targetGrade) score += 20;

    if (q.knowledgeNodeId) {
      const st = statusMap.get(q.knowledgeNodeId);
      if (params.strategy === 'unverified' && st === 'unverified') score += 25;
      if (params.strategy === 'need_work' && st === 'need_work') score += 25;
    }
    return score;
  };

  const sorted = [...QUIZ_BANK].sort((a, b) => scoreQuestion(b) - scoreQuestion(a));
  const picked: QuizQuestion[] = sorted.slice(0, params.count).map((q, i) => ({
    ...q,
    id: `${q.id}_run_${Date.now()}_${i}`,
  }));

  // 保障 10 / 15 题时绝不足数
  let supIdx = 1;
  while (picked.length < params.count) {
    picked.push(buildSupplementalMathQuestion(supIdx++));
  }

  return picked;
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

/**
 * 三级优先 AI 闯关出题：
 * 1. Google AI Studio (Gemini) -> 2. OpenAI 兼容接口 -> 3. 本地题库引擎
 */
export async function generateQuizQuestions(
  params: QuizGenerateParams,
  ctx: QuizGenerateContext,
  aiConfig: AIConfig,
): Promise<QuizGenerateResult> {
  const prompt = buildQuizPrompt(params, ctx);
  const reasons: string[] = [];

  // 优先级 1：Google AI Studio (Gemini — 支持本地 Key 或 Cloudflare Worker 云端代理)
  const proxyUrl = getWorkerGeminiProxyUrl(aiConfig.syncEndpointUrl);
  const activeToken = getActiveCloudToken(aiConfig);
  const hasLocalGemini = aiConfig.gemini.enabled && Boolean(aiConfig.gemini.apiKey.trim());
  const hasCloudGemini = aiConfig.gemini.enabled && Boolean(proxyUrl && activeToken);

  if (hasLocalGemini || hasCloudGemini) {
    try {
      const model = normalizeGeminiModel(aiConfig.gemini.model);
      const requestBody = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
        },
      };
      let res: Response;
      if (hasLocalGemini) {
        const baseUrl = normalizeBaseUrl(
          aiConfig.gemini.baseUrl,
          'https://generativelanguage.googleapis.com/v1beta',
        );
        const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(aiConfig.gemini.apiKey.trim())}`;
        res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });
      } else {
        res = await fetch(proxyUrl!, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify({ model, body: requestBody }),
        });
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      };
      const rawText = extractGeminiText(data);
      const parsed = JSON.parse(repairJsonLatexEscapes(stripJsonFence(rawText))) as {
        questions?: Record<string, unknown>[];
      };
      if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        return {
          engineUsed: 'gemini',
          modelName: hasLocalGemini ? model : `${model}（云端）`,
          questions: hydrateQuizQuestions(parsed.questions, params, ctx.knowledgeNodes),
        };
      }
      throw new Error('返回题库为空');
    } catch (err) {
      reasons.push(`Gemini 出题失败（${err instanceof Error ? err.message : '未知错误'}）`);
    }
  }

  // 优先级 2：OpenAI 兼容接口
  if (aiConfig.openai.enabled && aiConfig.openai.apiKey.trim()) {
    try {
      const baseUrl = normalizeBaseUrl(
        aiConfig.openai.baseUrl,
        'https://api.openai.com/v1',
      );
      const model = aiConfig.openai.model.trim() || 'gpt-4o-mini';
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiConfig.openai.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const rawText = data.choices?.[0]?.message?.content ?? '';
      const parsed = JSON.parse(repairJsonLatexEscapes(stripJsonFence(rawText))) as {
        questions?: Record<string, unknown>[];
      };
      if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        return {
          engineUsed: 'openai',
          modelName: model,
          fallbackReason:
            reasons.length > 0 ? `${reasons.join('；')}，已自动切换 OpenAI` : undefined,
          questions: hydrateQuizQuestions(parsed.questions, params, ctx.knowledgeNodes),
        };
      }
      throw new Error('返回题库为空');
    } catch (err) {
      reasons.push(`OpenAI 出题失败（${err instanceof Error ? err.message : '未知错误'}）`);
    }
  }

  // 优先级 3：本地智能题库兜底
  await new Promise((resolve) => window.setTimeout(resolve, 420));
  return {
    engineUsed: 'local',
    modelName: '本地智能题库引擎',
    fallbackReason:
      reasons.length > 0 ? `${reasons.join('；')}，已自动降级为本地题库` : undefined,
    questions: generateLocalQuiz(params, ctx),
  };
}

function getTodayDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function gradeQuizSubmission(
  questions: QuizQuestion[],
  answers: Record<string, QuizAnswerValue>,
): QuizGradeReport {
  const details: GradedQuestionDetail[] = [];
  const nodeStats = new Map<string, QuizNodeReport>();
  const wrongMistakesDraft: Mistake[] = [];
  const today = getTodayDate();

  let correctCount = 0;

  questions.forEach((q, idx) => {
    const entry = answers[q.id];
    const rawVal = entry?.value?.trim() ?? '';
    let isCorrect = false;
    let userDisplay = rawVal || '（未作答）';

    if (q.type === 'choice') {
      const targetLetter = q.answer.trim().charAt(0).toUpperCase();
      const userLetter = rawVal.charAt(0).toUpperCase();
      isCorrect = Boolean(userLetter && userLetter === targetLetter);
      const matchedOpt = q.options?.find((o) => o.trim().startsWith(userLetter));
      if (matchedOpt) userDisplay = matchedOpt;
    } else if (q.type === 'fill') {
      const normalizedUser = normalizeAnswerText(rawVal);
      const candidates = [q.answer, ...(q.acceptableAnswers ?? [])];
      const accepted = candidates.map(normalizeAnswerText);
      isCorrect = Boolean(
        rawVal &&
          (accepted.includes(normalizedUser) ||
            candidates.some((cand) => isAnswerEquivalent(rawVal, cand))),
      );
    } else {
      isCorrect = Boolean(entry?.selfEvalCorrect);
      userDisplay = rawVal
        ? `${rawVal}（${isCorrect ? '自评：思路正确' : '自评：有遗漏'}）`
        : isCorrect
          ? '自评：思路正确'
          : '自评：有遗漏/需加强';
    }

    if (isCorrect) correctCount += 1;

    details.push({ question: q, userDisplay, isCorrect });

    const nodeKey = q.knowledgeNodeId ?? `name:${q.knowledgeNodeName}`;
    const prev = nodeStats.get(nodeKey) ?? {
      knowledgeNodeId: q.knowledgeNodeId,
      nodeName: q.knowledgeNodeName,
      correct: 0,
      total: 0,
      rate: 0,
    };
    prev.total += 1;
    if (isCorrect) prev.correct += 1;
    prev.rate = Math.round((prev.correct / prev.total) * 100);
    nodeStats.set(nodeKey, prev);

    if (!isCorrect) {
      wrongMistakesDraft.push({
        id: `m_quiz_${Date.now()}_${idx}`,
        grade: q.grade,
        stage: getStageByGrade(q.grade),
        subject: q.subject,
        isAdvanced: q.grade === '初一' || q.grade === '初二' || q.grade === '初三' || q.grade === '高一' || q.grade === '高二' || q.grade === '高三' || q.subject === '英语 KET/PET',
        knowledgeNodeId: q.knowledgeNodeId,
        errorDimension: q.type === 'fill' ? '习惯' : '方法',
        errorTag: 'AI 闯关失分',
        source: 'AI 闯关测验',
        questionText: q.options?.length
          ? `${q.questionText}\n${q.options.join('   ')}`
          : q.questionText,
        wrongAnswer: `在线闯关作答：${userDisplay}`,
        correctAnswer: q.answer,
        solutionSteps: [q.analysis],
        mnemonic: q.mnemonic,
        variants: [
          {
            type: '同源换数',
            question: `请结合口诀“${q.mnemonic}”遮住解析重做本题，并尝试口述关键步骤。`,
            answer: q.answer,
            analysis: q.analysis,
          },
        ],
        status: 'pending',
        createdAt: today,
      });
    }
  });

  const nodeReports = Array.from(nodeStats.values());
  const masteredNodeIds = nodeReports
    .filter((r) => r.knowledgeNodeId && r.rate === 100)
    .map((r) => r.knowledgeNodeId as string);
  const wrongNodeIds = nodeReports
    .filter((r) => r.knowledgeNodeId && r.rate < 100)
    .map((r) => r.knowledgeNodeId as string);

  const totalCount = questions.length;
  const score = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
  const earnedStars = correctCount * 5;

  const weakNames = nodeReports
    .filter((r) => r.rate < 100)
    .map((r) => r.nodeName);

  const weakAdvice =
    weakNames.length === 0
      ? '本次涉及知识点全部满分通过！可以尝试挑战更高学段或开启超前探索领域。'
      : `建议优先巩固以下薄弱考点：${weakNames.join('、')}。可将错题一键收入错题本并加入周末 A4 打印卷核销。`;

  const summary =
    weakNames.length === 0
      ? `满分通关！共点亮 ${masteredNodeIds.length} 个知识点。`
      : `得分 ${score} 分，已点亮 ${masteredNodeIds.length} 个知识点，${weakNames.slice(0, 2).join('、')} 需加强。`;

  return {
    score,
    correctCount,
    totalCount,
    earnedStars,
    nodeReports,
    masteredNodeIds,
    wrongNodeIds,
    details,
    wrongMistakesDraft,
    weakAdvice,
    summary,
  };
}
