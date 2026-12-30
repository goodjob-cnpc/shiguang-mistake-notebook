import {
  ALL_GRADES,
  getStageByGrade,
  type AIConfig,
  type ErrorDimension,
  type GeminiEngineConfig,
  type Grade,
  type InboxItem,
  type KnowledgeNode,
  type Mistake,
  type OpenAIEngineConfig,
  type OrganizeReport,
  type PaperGradingAudit,
  type PaperGradingQuestion,
  type PaperGradingStatus,
  type Reflection,
  type Subject,
  type UserProfile,
} from '../types/schema';
import {
  compressDataUrlThumbnail,
  extractBase64FromDataUrl,
} from '../utils/imageUtils';
import { createInitialReviewState } from './reviewQueue';
import { reconcileOrganizedResult } from './answerMatch';
import { repairJsonLatexEscapes, sanitizeMathText } from './latexSanitizer';
import {
  buildNeedsTaggingMistake,
  shouldMarkNeedsTagging,
} from './taggingHelper';

export interface OrganizeContext {
  userProfile: UserProfile;
  knowledgeNodes: KnowledgeNode[];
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
  pitfalls?: string[];
  gradingSource?: string;
  gradingNote?: string;
  needsTagging?: boolean;
  taggingReason?: string;
  variants?: {
    type?: string;
    question?: string;
    answer?: string;
    analysis?: string;
  }[];
  itemIndex?: number;
}

interface RawAIGradingQuestion {
  questionNo?: string;
  studentAnswer?: string;
  correctAnswer?: string;
  originalMark?: string;
  aiVerdict?: string;
  discrepancy?: string;
  briefReason?: string;
}

interface RawAIGradingAudit {
  itemIndex?: number;
  paperTitle?: string;
  subject?: string;
  gradingStatus?: string;
  totalChecked?: number;
  correctCount?: number;
  wrongCount?: number;
  discrepancyCount?: number;
  summary?: string;
  questions?: RawAIGradingQuestion[];
}

interface RawAIReflection {
  grade?: string;
  subject?: string;
  content?: string;
  linkedDimension?: string;
}

interface RawAIPayload {
  gradingAudits?: RawAIGradingAudit[];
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
  '科学',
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
  if (/科学|科普|生物|自然|地理|常识/.test(raw)) return '科学';
  const hit = VALID_SUBJECTS.find((s) => raw.includes(s));
  return hit ?? '数学';
}

function normalizeGradingStatus(raw: string | undefined): PaperGradingStatus {
  if (raw === 'graded_rechecked' || raw === 'mixed' || raw === 'ungraded_auto_graded') {
    return raw;
  }
  if (raw && /recheck|graded|二次|已批/.test(raw)) return 'graded_rechecked';
  if (raw && /mixed|混合|部分/.test(raw)) return 'mixed';
  return 'ungraded_auto_graded';
}

function normalizeGradingSource(
  raw: string | undefined,
): Mistake['gradingSource'] {
  if (raw === 'recheck_missed_error' || raw === 'recheck_confirmed' || raw === 'auto_graded') {
    return raw;
  }
  if (raw && /missed|漏判|漏改/.test(raw)) return 'recheck_missed_error';
  if (raw && /recheck|confirmed|二次/.test(raw)) return 'recheck_confirmed';
  if (raw && /auto|自动/.test(raw)) return 'auto_graded';
  return undefined;
}

function buildSystemPrompt(ctx: OrganizeContext): string {
  const curOrder =
    ALL_GRADES.find((g) => g.grade === ctx.userProfile.currentGrade)?.order ?? 5;
  const advTopics = ctx.userProfile.advancedTopics ?? [];
  const filteredNodes = ctx.knowledgeNodes.filter((n) => {
    const nodeOrder = ALL_GRADES.find((g) => g.grade === n.grade)?.order ?? 5;
    if (Math.abs(nodeOrder - curOrder) <= 1) return true;
    return advTopics.some(
      (topic) =>
        topic.includes(n.subject) ||
        n.system.includes(topic) ||
        n.module.includes(topic),
    );
  });
  const kpSummary = (filteredNodes.length > 0 ? filteredNodes : ctx.knowledgeNodes)
    .slice(0, 70)
    .map((n) => `${n.id}|${n.system}|${n.grade}|${n.subject}|${n.module}|${n.name}`)
    .join('\n');

  return `你是「拾光 · 全学段冒险成长错题本」的 AI 阅卷批改、二次校验与结构化归档助手。
学生当前档案：姓名=${ctx.userProfile.name}，当前年级=${ctx.userProfile.currentGrade}（${ctx.userProfile.stage}），超前探索领域=${ctx.userProfile.advancedTopics.join('、') || '无'}。

参考知识底座（格式：id|体系|年级|学科|模块|名称）：
${kpSummary}

请将用户提交的多条收集箱原始资料（可能是文字、题干、未批改或已批改的整页试卷照片、PDF 试卷或语音录音/日常感悟）先批改/二次校验，再把真正做错的题目归类整理，严格输出 JSON 对象（不要有多余说明文字），格式如下：
{
  "gradingAudits": [
    {
      "itemIndex": 0,
      "paperTitle": "试卷标题（如 小学科学竞赛初赛卷 第1页）",
      "subject": "数学|语文|英语|英语 KET/PET|物理|化学|科学",
      "gradingStatus": "ungraded_auto_graded|graded_rechecked|mixed",
      "totalChecked": 20,
      "correctCount": 16,
      "wrongCount": 4,
      "discrepancyCount": 0,
      "summary": "简述本页批改或二次校验结论（如：未发现红笔批改痕迹，已完成 20 题自动批改，错 4 题）",
      "questions": [
        {
          "questionNo": "1",
          "workSteps": "简洁独立求解步骤（务必先算完再给出 correctAnswer 与 aiVerdict）",
          "correctAnswer": "必须严格抄自 workSteps 的最终结果",
          "studentAnswer": "B",
          "originalMark": "unmarked|correct|wrong",
          "aiVerdict": "correct|wrong|uncertain",
          "discrepancy": "none|missed_error|false_wrong",
          "briefReason": "仅错题/有分歧题写1句简要依据"
        }
      ]
    }
  ],
  "mistakes": [
    {
      "itemIndex": 0,
      "grade": "六年级",
      "subject": "数学|语文|英语|英语 KET/PET|物理|化学|科学",
      "isAdvanced": false,
      "knowledgeNodeId": "匹配的底座id或null",
      "errorDimension": "方法|习惯|心理|审题",
      "errorTag": "2~6字短标签",
      "gradingSource": "auto_graded|recheck_confirmed|recheck_missed_error",
      "gradingNote": "如：未批改试卷 AI 自动判错 / 二次校验发现原批改误判为对，已补录",
      "needsTagging": false,
      "taggingReason": "若原图模糊、学科/知识点不确定或存在判题疑点则置 needsTagging=true 并说明原因",
      "questionText": "清晰清洗后的完整题干（数学/物理/化学公式统一使用 KaTeX $...$ 包裹，选择题保留选项）",
      "solutionSteps": ["第一步...", "第二步...（只保留最终确认无误的干净步骤，严禁出现“等等、重新核对、重新计算”等草稿独白！）"],
      "correctAnswer": "必须与 solutionSteps 最后一步结论完全一致的简洁标准答案",
      "wrongAnswer": "学生手写原答案与错因分析",
      "mnemonic": "1句朗朗上口的避坑口诀",
      "pitfalls": ["易错点1（具体说明最容易踩的坑）", "易错点2"],
      "variants": [
        {
          "type": "同源换数|逆向题|拔高题",
          "question": "1道举一反三变式题干（公式用 $...$）",
          "analysis": "简明解析（先写解析再写 answer）",
          "answer": "答案"
        }
      ]
    }
  ],
  "reflections": [
    {
      "grade": "六年级",
      "subject": "通用|数学|语文|英语|英语 KET/PET|物理|化学|科学",
      "content": "日常思考或反思杂说原文/提炼",
      "linkedDimension": "方法|习惯|心理|审题"
    }
  ]
}

核心批改与归类规则（务必严格执行）：
1. **版面与方向自适应**：整页试卷照片可能存在横拍/侧拍旋转（如旋转 90°）或左右双栏排版，请先辨别正确阅读方向再按题号逐题完整识读，不得遗漏右栏或下半页。
2. **先判断批改状态，再独立逐题批改/二次校验**：
   - **未批改试卷**（无明显红笔勾叉/批改痕迹）：逐题独立求解，核对学生手写答案（括号内字母、勾叉 ✓/✗、填空、算式），给出每题正误（gradingStatus="ungraded_auto_graded"，originalMark="unmarked"）。
   - **已批改试卷**（可见老师或家长红笔勾叉、圈改或扣分）：**不要盲信原批改结果**，必须独立重做做**二次校验**（gradingStatus="graded_rechecked"）：
     * 原判对（或漏批）但实际学生答错 → discrepancy="missed_error"，且**必须收入 mistakes**（gradingSource="recheck_missed_error"）。
     * 原判错但实际学生答对 → discrepancy="false_wrong"，**不要收入 mistakes**，仅在 gradingAudits 中标注纠偏提醒。
     * 原判错且确认答错 → discrepancy="none"，收入 mistakes（gradingSource="recheck_confirmed"）。
   - **部分批改**则 gradingStatus="mixed"。
3. **只将真正错题归类进 mistakes**：答对的题和未作答空白题只记录在 gradingAudits[].questions，**不要**加入 mistakes。每份包含题目的试卷/作业图片或 PDF 都必须生成 1 条对应的 gradingAudits。
4. **学科与学段**：科普/科学竞赛/自然/生物/实验常识类试卷请归入 subject="科学"；高于当前年级（${ctx.userProfile.currentGrade}）的内容标记 isAdvanced=true 并填写对应 grade。
5. **纯感悟与语音**：纯反思、方法总结归入 reflections；语音录音请先听写核心内容再判断归入 mistakes 或 reflections。
6. **先归档后补标原则**：若图片模糊、反光、字迹难以辨认，或无法确定所属学科/具体知识点，请**不要丢弃该题，也不要报错中断**，仍按 mistakes 输出并设置 needsTagging=true 及简要 taggingReason，让孩子或家长入库后一键补标。
7. **控制输出精简完整**：为了避免 JSON 过长截断，答对题的 briefReason 可留空字符串 ""；每道错题生成 1 道高质量 variant 即可，确保整段 JSON 语法完整闭合。
8. **先算再判与数学等价判对（严禁误判）**：判断每题正误前必须在 workSteps/solutionSteps 中完整求解并验算；若发现自己中间算错，只输出修正后的干净最终步骤与最终答案，严禁自相矛盾。学生答案与标准答案在数学上等价时（如 "-4x+30" 与 "30-4x"、"6" 与 "6天/6小时/6 h"、"0.5" 与 "1/2"、"m=-3" 与 "-3"），必须判 aiVerdict="correct"，**严禁**收入 mistakes。
9. **JSON LaTeX 双反斜杠转义**：在 JSON 字符串内输出所有 LaTeX 命令时必须双写反斜杠（例如 "\\\\frac{3}{15}"、"\\\\div"、"\\\\times"、"\\\\text{ h}"），禁止写成单反斜杠以免被 JSON 解析破坏。`;
}

async function hydratePayload(
  payload: RawAIPayload,
  items: InboxItem[],
  ctx: OrganizeContext,
): Promise<{
  gradingAudits: PaperGradingAudit[];
  mistakes: Mistake[];
  reflections: Reflection[];
}> {
  const today = getTodayDate();
  const baseTs = Date.now();

  // 同一张高清原卷只压缩一次缩略图，供多道拆分错题复用，避免 localStorage 配额溢出
  const thumbnailCache = new Map<string, string>();
  const getCompactImage = async (rawUrl?: string): Promise<string | undefined> => {
    if (!rawUrl) return undefined;
    const cached = thumbnailCache.get(rawUrl);
    if (cached) return cached;
    const thumb = await compressDataUrlThumbnail(rawUrl, 900, 0.68);
    thumbnailCache.set(rawUrl, thumb);
    return thumb;
  };

  const gradingAudits: PaperGradingAudit[] = (payload.gradingAudits ?? []).map(
    (ra, idx) => {
      const questions: PaperGradingQuestion[] = Array.isArray(ra.questions)
        ? ra.questions.map((q, qIdx) => {
            const origMark: PaperGradingQuestion['originalMark'] =
              q.originalMark === 'correct' ||
              q.originalMark === 'wrong' ||
              q.originalMark === 'unmarked'
                ? q.originalMark
                : 'unmarked';
            const aiVerdict: PaperGradingQuestion['aiVerdict'] =
              q.aiVerdict === 'correct' ||
              q.aiVerdict === 'wrong' ||
              q.aiVerdict === 'uncertain'
                ? q.aiVerdict
                : 'uncertain';
            const discrepancy: PaperGradingQuestion['discrepancy'] =
              q.discrepancy === 'missed_error' ||
              q.discrepancy === 'false_wrong' ||
              q.discrepancy === 'none'
                ? q.discrepancy
                : 'none';
            return {
              questionNo: String(q.questionNo ?? qIdx + 1),
              studentAnswer: String(q.studentAnswer ?? '').trim() || '未作答',
              correctAnswer: String(q.correctAnswer ?? '').trim() || '待核对',
              originalMark: origMark,
              aiVerdict,
              discrepancy,
              briefReason: q.briefReason?.trim() || undefined,
            };
          })
        : [];
      const correctCount =
        typeof ra.correctCount === 'number'
          ? ra.correctCount
          : questions.filter((q) => q.aiVerdict === 'correct').length;
      const wrongCount =
        typeof ra.wrongCount === 'number'
          ? ra.wrongCount
          : questions.filter((q) => q.aiVerdict === 'wrong').length;
      const discrepancyCount =
        typeof ra.discrepancyCount === 'number'
          ? ra.discrepancyCount
          : questions.filter(
              (q) =>
                q.discrepancy === 'missed_error' ||
                q.discrepancy === 'false_wrong',
            ).length;
      const totalChecked =
        typeof ra.totalChecked === 'number'
          ? ra.totalChecked
          : questions.length;
      const gradingStatus = normalizeGradingStatus(ra.gradingStatus);
      return {
        itemIndex: typeof ra.itemIndex === 'number' ? ra.itemIndex : idx,
        paperTitle: ra.paperTitle?.trim() || `试卷资料 #${idx + 1}`,
        subject: normalizeSubject(ra.subject),
        gradingStatus,
        totalChecked,
        correctCount,
        wrongCount,
        discrepancyCount,
        summary:
          ra.summary?.trim() ||
          `${
            gradingStatus === 'graded_rechecked'
              ? '已完成二次校验'
              : gradingStatus === 'mixed'
                ? '已完成补批与校验'
                : '已完成 AI 自动批改'
          }：共核验 ${totalChecked} 题，对 ${correctCount} 题，错 ${wrongCount} 题${
            discrepancyCount > 0 ? `，发现批改分歧 ${discrepancyCount} 处` : ''
          }。`,
        questions,
      };
    },
  );

  const mistakes: Mistake[] = [];
  for (let idx = 0; idx < (payload.mistakes ?? []).length; idx += 1) {
    const rm = payload.mistakes![idx];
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
    const compactImageUrl = await getCompactImage(sourceItem?.imageDataUrl);
    const matchingAudit = gradingAudits.find(
      (a) => a.itemIndex === (typeof rm.itemIndex === 'number' ? rm.itemIndex : idx),
    );
    const hasUncertainAudit = Boolean(
      matchingAudit?.questions.some((q) => q.aiVerdict === 'uncertain'),
    );
    const tagCheck = shouldMarkNeedsTagging({
      explicitNeedsTagging: rm.needsTagging,
      explicitReason: rm.taggingReason,
      rawSubject: rm.subject,
      knowledgeNodeId: validKp,
      errorTag: rm.errorTag,
      questionText: rm.questionText,
      hasUncertainAudit,
    });

    mistakes.push({
      id: `m_ai_${baseTs}_${idx}`,
      grade,
      stage: getStageByGrade(grade),
      subject,
      isAdvanced: Boolean(rm.isAdvanced),
      knowledgeNodeId: validKp,
      errorDimension: normalizeDimension(rm.errorDimension),
      errorTag: rm.errorTag?.trim() || (tagCheck.needsTagging ? '待补标' : '待强化要点'),
      source: rm.source?.trim() || sourceItem?.sourceLabel || '多端收集箱',
      questionText: sanitizeMathText(
        rm.questionText?.trim() ||
          sourceItem?.content ||
          '（已上传原卷图片，待补充题干）',
      ),
      originalImageUrl: compactImageUrl,
      wrongAnswer: sanitizeMathText(rm.wrongAnswer?.trim() || '待结合原卷核对原错解。'),
      correctAnswer: sanitizeMathText(rm.correctAnswer?.trim() || '详见分步解析'),
      solutionSteps:
        Array.isArray(rm.solutionSteps) && rm.solutionSteps.length > 0
          ? rm.solutionSteps.map((s) => sanitizeMathText(String(s)))
          : ['请对照题干条件与公式逐步演算核对。'],
      mnemonic: sanitizeMathText(rm.mnemonic?.trim() || '先圈关键词辨清题意，再动笔逐步演算。'),
      pitfalls: Array.isArray(rm.pitfalls)
        ? rm.pitfalls
            .map((p) => (typeof p === 'string' ? sanitizeMathText(p.trim()) : ''))
            .filter(Boolean)
            .slice(0, 3)
        : undefined,
      gradingSource: normalizeGradingSource(rm.gradingSource),
      gradingNote: rm.gradingNote?.trim() || undefined,
      variants:
        Array.isArray(rm.variants) && rm.variants.length > 0
          ? rm.variants.map((v) => ({
              type:
                v.type === '逆向题' || v.type === '拔高题'
                  ? v.type
                  : '同源换数',
              question: sanitizeMathText(
                v.question?.trim() || '请根据本题思路自编一道换数题并求解。',
              ),
              answer: sanitizeMathText(v.answer?.trim() || '自行核验'),
              analysis: sanitizeMathText(
                v.analysis?.trim() || '保持解题步骤一致，更换数据后回代验证。',
              ),
            }))
          : [],
      status: 'pending',
      createdAt: today,
      updatedAt: today,
      reviewState: createInitialReviewState(today, today),
      needsTagging: tagCheck.needsTagging || undefined,
      taggingReason: tagCheck.needsTagging ? tagCheck.reason : undefined,
    });
  }

  const reflections: Reflection[] = (payload.reflections ?? []).map((rr, idx) => ({
    id: `r_ai_${baseTs}_${idx}`,
    grade: normalizeGrade(rr.grade, ctx.userProfile.currentGrade),
    subject: rr.subject === '通用' ? '通用' : normalizeSubject(rr.subject),
    content: rr.content?.trim() || '坚持复盘，每天进步一点点。',
    linkedDimension: normalizeDimension(rr.linkedDimension),
    createdAt: today,
  }));

  const reconciled = reconcileOrganizedResult(gradingAudits, mistakes);
  return {
    gradingAudits: reconciled.gradingAudits,
    mistakes: reconciled.mistakes,
    reflections,
  };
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

export type OrganizeResult = OrganizeReport;

const LEGACY_NETLIFY_SYNC_ENDPOINT_URL =
  'https://shiguang-notebook.netlify.app/api/inbox';
const LEGACY_WORKER_SYNC_ENDPOINT_URL =
  'https://shiguang-wechat-bridge.wechat-bridge.workers.dev/api/inbox';

export const DEFAULT_SYNC_ENDPOINT_URL =
  'https://api.51882026.xyz/api/inbox';

export function resolveSyncEndpointUrl(url?: string): string {
  const cleaned = url?.trim() ?? '';
  if (
    !cleaned ||
    cleaned === LEGACY_WORKER_SYNC_ENDPOINT_URL ||
    cleaned === LEGACY_NETLIFY_SYNC_ENDPOINT_URL ||
    cleaned.includes('.workers.dev') ||
    cleaned.includes('shiguang-notebook.netlify.app')
  ) {
    return DEFAULT_SYNC_ENDPOINT_URL;
  }
  return cleaned;
}

export function getWorkerGeminiProxyUrl(syncEndpointUrl: string): string | null {
  const cleaned = resolveSyncEndpointUrl(syncEndpointUrl);
  try {
    const parsed = new URL(cleaned);
    return `${parsed.origin}/api/gemini`;
  } catch {
    return null;
  }
}

export function getActiveCloudToken(aiConfig: AIConfig): string {
  const session = aiConfig.cloudSessionToken?.trim() ?? '';
  const exp = aiConfig.cloudSessionExpiresAt ?? 0;
  if (session && (!exp || exp > Date.now())) {
    return session;
  }
  const staticToken = aiConfig.webhookToken?.trim() ?? '';
  if (staticToken && staticToken !== 'sg_demo_wechat_sync') {
    return staticToken;
  }
  return '';
}

export function hasValidCloudSession(aiConfig: AIConfig): boolean {
  return Boolean(
    resolveSyncEndpointUrl(aiConfig.syncEndpointUrl) && getActiveCloudToken(aiConfig),
  );
}

export function hasCloudGeminiProxy(aiConfig: AIConfig): boolean {
  return Boolean(
    aiConfig.gemini.enabled &&
      getWorkerGeminiProxyUrl(aiConfig.syncEndpointUrl) &&
      getActiveCloudToken(aiConfig),
  );
}

export async function loginWithPasscode(
  syncEndpointUrl: string,
  passcode: string,
): Promise<{ sessionToken: string; expiresAt: number }> {
  const cleanUrl = resolveSyncEndpointUrl(syncEndpointUrl);
  let loginUrl = '';
  try {
    loginUrl = `${new URL(cleanUrl).origin}/api/auth/login`;
  } catch {
    throw new Error('云端同步地址格式无效');
  }
  const res = await fetch(loginUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode: passcode.trim() }),
  });
  let payload: {
    ok?: boolean;
    sessionToken?: string;
    expiresAt?: number;
    error?: string;
    remainingAttempts?: number;
  } = {};
  try {
    payload = (await res.json()) as typeof payload;
  } catch {
    // ignore parse error
  }
  if (!res.ok || !payload.sessionToken) {
    const extra =
      typeof payload.remainingAttempts === 'number' && res.status === 401
        ? `（剩余 ${payload.remainingAttempts} 次机会）`
        : '';
    throw new Error(`${payload.error || `解锁失败（HTTP ${res.status}）`}${extra}`);
  }
  return {
    sessionToken: payload.sessionToken,
    expiresAt: payload.expiresAt ?? Date.now() + 7 * 24 * 3600 * 1000,
  };
}

export function hasRealAIEngine(aiConfig: AIConfig): boolean {
  const geminiLocal = aiConfig.gemini.enabled && Boolean(aiConfig.gemini.apiKey.trim());
  const geminiProxy = hasCloudGeminiProxy(aiConfig);
  const openaiLocal = aiConfig.openai.enabled && Boolean(aiConfig.openai.apiKey.trim());
  return geminiLocal || geminiProxy || openaiLocal;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function normalizeGeminiModel(raw?: string): string {
  const cleaned = raw?.trim() ?? '';
  if (!cleaned || /^gemini-(1\.5|2\.0|2\.5)-flash/i.test(cleaned)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return cleaned;
}

async function callGeminiRaw(
  requestBody: Record<string, unknown>,
  cfg: GeminiEngineConfig,
  proxy?: { proxyUrl: string; token: string },
): Promise<{
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}> {
  const model = normalizeGeminiModel(cfg.model);
  let res: Response;

  if (cfg.apiKey.trim()) {
    const baseUrl = normalizeBaseUrl(
      cfg.baseUrl,
      'https://generativelanguage.googleapis.com/v1beta',
    );
    const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey.trim())}`;
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
  } else if (proxy) {
    res = await fetch(proxy.proxyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${proxy.token}`,
      },
      body: JSON.stringify({ model, body: requestBody }),
    });
  } else {
    throw new Error('未配置 Gemini API Key 或云端代理');
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }

  return (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
}

/** 通用 JSON 文本生成 helper（优先使用云端受保护代理，支持超时与空响应校验） */
export async function callGeminiJsonText(
  prompt: string,
  aiConfig: AIConfig,
  timeoutMs = 28000,
): Promise<{ text: string; modelName: string }> {
  return callGeminiMultimodalJson(prompt, [], aiConfig, timeoutMs, 0.35);
}

/** 通用多模态 JSON 生成 helper（支持最多 4 张图片 + 文本，优先使用云端受保护代理） */
export async function callGeminiMultimodalJson(
  prompt: string,
  imageDataUrls: string[],
  aiConfig: AIConfig,
  timeoutMs = 45000,
  temperature = 0.2,
): Promise<{ text: string; modelName: string }> {
  const proxyUrl = getWorkerGeminiProxyUrl(aiConfig.syncEndpointUrl);
  const activeToken = getActiveCloudToken(aiConfig);
  const proxy = proxyUrl && activeToken ? { proxyUrl, token: activeToken } : undefined;
  const cfg = aiConfig.gemini;
  const modelName = normalizeGeminiModel(cfg.model);

  const parts: Record<string, unknown>[] = [{ text: prompt }];
  for (const dataUrl of imageDataUrls.slice(0, 4)) {
    if (!dataUrl || !dataUrl.startsWith('data:')) continue;
    const { mimeType, base64 } = extractBase64FromDataUrl(dataUrl);
    if (base64) {
      parts.push({
        inline_data: {
          mime_type: mimeType,
          data: base64,
        },
      });
    }
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const requestBody = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature,
        responseMimeType: 'application/json',
      },
    };
    let res: Response;
    if (cfg.apiKey.trim()) {
      const baseUrl = normalizeBaseUrl(
        cfg.baseUrl,
        'https://generativelanguage.googleapis.com/v1beta',
      );
      const endpoint = `${baseUrl}/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(cfg.apiKey.trim())}`;
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
    } else if (proxy) {
      res = await fetch(proxy.proxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${proxy.token}`,
        },
        body: JSON.stringify({ model: modelName, body: requestBody }),
        signal: controller.signal,
      });
    } else {
      throw new Error('未登录或未配置云端 AI 代理');
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 120)}`);
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    };
    const outParts = data.candidates?.[0]?.content?.parts ?? [];
    const text = outParts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text ?? '')
      .join('\n')
      .trim();
    if (!text) {
      throw new Error('AI 返回内容为空');
    }
    return { text, modelName };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`AI 请求超时（${Math.round(timeoutMs / 1000)} 秒）`);
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function callGeminiOrganizeSingleBatch(
  batchItems: InboxItem[],
  ctx: OrganizeContext,
  cfg: GeminiEngineConfig,
  proxy?: { proxyUrl: string; token: string },
  pageLabel?: string,
): Promise<{
  gradingAudits: PaperGradingAudit[];
  mistakes: Mistake[];
  reflections: Reflection[];
}> {
  const parts: Record<string, unknown>[] = [
    {
      text: `${buildSystemPrompt(ctx)}\n\n以下是本次待批改与整理的 ${batchItems.length} 条收集箱资料${pageLabel ? `（${pageLabel}）` : ''}：`,
    },
  ];

  batchItems.forEach((item, index) => {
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

  const data = await callGeminiRaw(
    {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.15,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
      },
    },
    cfg,
    proxy,
  );
  const rawText = extractGeminiText(data);
  if (!rawText) throw new Error('Gemini 未返回有效内容');
  const parsed = JSON.parse(repairJsonLatexEscapes(stripJsonFence(rawText))) as RawAIPayload;
  return await hydratePayload(parsed, batchItems, ctx);
}

async function callGeminiOrganize(
  items: InboxItem[],
  ctx: OrganizeContext,
  cfg: GeminiEngineConfig,
  proxy?: { proxyUrl: string; token: string },
): Promise<{
  gradingAudits: PaperGradingAudit[];
  mistakes: Mistake[];
  reflections: Reflection[];
}> {
  // 图片/PDF/音频逐份独立请求，避免多页整卷合并导致 JSON 截断或漏题；纯文本合并一次请求
  const mediaItems = items.filter((i) => Boolean(i.imageDataUrl || i.attachmentDataUrl));
  const textItems = items.filter((i) => !i.imageDataUrl && !i.attachmentDataUrl);

  const gradingAudits: PaperGradingAudit[] = [];
  const mistakes: Mistake[] = [];
  const reflections: Reflection[] = [];

  const today = getTodayDate();
  const baseTs = Date.now();

  for (let i = 0; i < mediaItems.length; i += 1) {
    const item = mediaItems[i];
    try {
      const single = await callGeminiOrganizeSingleBatch(
        [item],
        ctx,
        cfg,
        proxy,
        mediaItems.length > 1 ? `第 ${i + 1}/${mediaItems.length} 份附件` : undefined,
      );
      gradingAudits.push(
        ...single.gradingAudits.map((a) => ({
          ...a,
          itemIndex: i,
        })),
      );
      mistakes.push(...single.mistakes);
      reflections.push(...single.reflections);

      // 若 AI 既未提取错题/杂说，也未确认整卷全对（或含 uncertain 判题），先行归档待补标，不丢资料
      const confirmedAllCorrect = single.gradingAudits.some(
        (a) =>
          a.totalChecked > 0 &&
          a.wrongCount === 0 &&
          !a.questions.some((q) => q.aiVerdict === 'uncertain'),
      );
      if (
        single.mistakes.length === 0 &&
        single.reflections.length === 0 &&
        !confirmedAllCorrect
      ) {
        const thumb = item.imageDataUrl
          ? await compressDataUrlThumbnail(item.imageDataUrl, 900, 0.68)
          : undefined;
        mistakes.push(
          buildNeedsTaggingMistake(
            item,
            ctx.userProfile,
            'AI 未能明确识别本题内容或存在不确定判题项，已先归档保留原图待补标',
            { id: `m_tag_${baseTs}_m${i}`, today, compactImageUrl: thumb },
          ),
        );
      }
    } catch (err) {
      // 单份识别异常不阻塞整批归档：先归档待补标，保留压缩原图
      const thumb = item.imageDataUrl
        ? await compressDataUrlThumbnail(item.imageDataUrl, 900, 0.68)
        : undefined;
      mistakes.push(
        buildNeedsTaggingMistake(
          item,
          ctx.userProfile,
          `AI 识别暂未确定（${err instanceof Error ? err.message.slice(0, 60) : '网络波动'}），已先归档待补标`,
          { id: `m_tag_${baseTs}_e${i}`, today, compactImageUrl: thumb },
        ),
      );
    }
  }

  if (textItems.length > 0) {
    try {
      const textResult = await callGeminiOrganizeSingleBatch(textItems, ctx, cfg, proxy);
      gradingAudits.push(
        ...textResult.gradingAudits.map((a) => ({
          ...a,
          itemIndex: mediaItems.length + a.itemIndex,
        })),
      );
      mistakes.push(...textResult.mistakes);
      reflections.push(...textResult.reflections);
      if (textResult.mistakes.length === 0 && textResult.reflections.length === 0) {
        textItems.forEach((tItem, tIdx) => {
          mistakes.push(
            buildNeedsTaggingMistake(
              tItem,
              ctx.userProfile,
              'AI 暂未能明确归类该文本，已先归档待补标',
              { id: `m_tag_${baseTs}_t${tIdx}`, today },
            ),
          );
        });
      }
    } catch (err) {
      textItems.forEach((tItem, tIdx) => {
        mistakes.push(
          buildNeedsTaggingMistake(
            tItem,
            ctx.userProfile,
            `AI 识别异常（${err instanceof Error ? err.message.slice(0, 60) : '网络波动'}），已先归档待补标`,
            { id: `m_tag_${baseTs}_te${tIdx}`, today },
          ),
        );
      });
    }
  }

  return { gradingAudits, mistakes, reflections };
}

async function callOpenAIOrganize(
  items: InboxItem[],
  ctx: OrganizeContext,
  cfg: OpenAIEngineConfig,
): Promise<{
  gradingAudits: PaperGradingAudit[];
  mistakes: Mistake[];
  reflections: Reflection[];
}> {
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
  const parsed = JSON.parse(repairJsonLatexEscapes(stripJsonFence(rawText))) as RawAIPayload;
  return await hydratePayload(parsed, items, ctx);
}

/** 本地离线智能整理兜底引擎（无需 API Key，按学科/关键词结构化归档） */
function runLocalFallbackOrganize(
  items: InboxItem[],
  ctx: OrganizeContext,
): {
  gradingAudits: PaperGradingAudit[];
  mistakes: Mistake[];
  reflections: Reflection[];
} {
  const today = getTodayDate();
  const baseTs = Date.now();
  const mistakes: Mistake[] = [];
  const reflections: Reflection[] = [];

  items.forEach((item, idx) => {
    const text = item.content.trim();
    const isPhysics = /物理|电路|串联|并联|折射|反射|密度|压强|声音/.test(text);
    const isChemistry = /化学|氧气|氮气|元素|化合价|生锈|燃烧|摩尔/.test(text);
    const isEnglish = /PET|KET|英语|阅读|单词|介词|完形|[A-Za-z]{6,}/.test(
      text.replace(/\b(?:Gemini|OpenAI|PDF)\b/gi, ''),
    );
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

    // 通用错题/拍照图兜底入库（先归档后补标）
    mistakes.push({
      id: `m_loc_${baseTs}_${idx}`,
      grade: ctx.userProfile.currentGrade,
      stage: getStageByGrade(ctx.userProfile.currentGrade),
      subject: isMath ? '数学' : '语文',
      isAdvanced: false,
      knowledgeNodeId: null,
      errorDimension: '习惯',
      errorTag: '待补标',
      source: item.sourceLabel,
      questionText: text || '已先归档原卷照片，待核对补全题干、学科与知识点。',
      originalImageUrl: item.imageDataUrl,
      wrongAnswer: '已先归档保留原图/原文，请核对原错解并补充反思。',
      correctAnswer: '待核对补标标准答案',
      solutionSteps: [
        '圈出题干中的已知条件与单位限制。',
        '列出规范计算/推理过程并回代检验。',
      ],
      mnemonic: '拍题先归档，复盘时一键补标不遗漏！',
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
      updatedAt: today,
      reviewState: createInitialReviewState(today, today),
      needsTagging: true,
      taggingReason: '本地兜底先归档，建议补全学科、知识点与错因标签',
    });
  });

  const normalizedMistakes = mistakes.map((m) =>
    m.reviewState ? m : { ...m, updatedAt: today, reviewState: createInitialReviewState(today, today) },
  );

  return { gradingAudits: [], mistakes: normalizedMistakes, reflections };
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

  // 优先级 1：Google AI Studio (Gemini — 支持本地 Key 或 Cloudflare Worker 受保护云端代理)
  const proxyUrl = getWorkerGeminiProxyUrl(aiConfig.syncEndpointUrl);
  const activeToken = getActiveCloudToken(aiConfig);
  const proxyConfig =
    proxyUrl && activeToken
      ? { proxyUrl, token: activeToken }
      : undefined;

  if (aiConfig.gemini.enabled && (aiConfig.gemini.apiKey.trim() || proxyConfig)) {
    try {
      const useProxyLabel = !aiConfig.gemini.apiKey.trim() && Boolean(proxyConfig);
      const result = await callGeminiOrganize(
        items,
        ctx,
        aiConfig.gemini,
        proxyConfig,
      );
      return {
        engineUsed: 'gemini',
        modelName: `${normalizeGeminiModel(aiConfig.gemini.model)}${useProxyLabel ? '（云端代理）' : ''}`,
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

  // 优先级 3：先归档后补标兜底（即使云端 AI 波动也不卡住收集箱归档流程）
  if (!aiConfig.enableLocalFallback) {
    const today = getTodayDate();
    const baseTs = Date.now();
    const fallbackMistakes: Mistake[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const thumb = item.imageDataUrl
        ? await compressDataUrlThumbnail(item.imageDataUrl, 900, 0.68)
        : undefined;
      fallbackMistakes.push(
        buildNeedsTaggingMistake(
          item,
          ctx.userProfile,
          reasons.length > 0
            ? `云端 AI 暂不可用（${reasons[0].slice(0, 60)}），已先归档待补标`
            : '已先归档至错题库待人工补标',
          { id: `m_tag_${baseTs}_fb${i}`, today, compactImageUrl: thumb },
        ),
      );
    }
    return {
      engineUsed: 'local',
      modelName: '先归档待补标',
      fallbackReason:
        reasons.length > 0
          ? `${reasons.join('；')}，已自动先归档为「待补标」避免卡住队列`
          : '已先行归档为「待补标」，请前往错题库一键补标',
      gradingAudits: [],
      mistakes: fallbackMistakes,
      reflections: [],
    };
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
  proxy?: { proxyUrl: string; token: string },
): Promise<{ ok: boolean; message: string }> {
  if (!cfg.apiKey.trim() && !proxy) {
    return { ok: false, message: '请先填写 Google AI Studio API Key（或配置 Worker 云端代理）' };
  }
  const model = normalizeGeminiModel(cfg.model);
  try {
    await callGeminiRaw(
      { contents: [{ role: 'user', parts: [{ text: 'Reply OK' }] }] },
      cfg,
      proxy,
    );
    return {
      ok: true,
      message: `Gemini（${model}${!cfg.apiKey.trim() && proxy ? ' · 云端代理' : ''}）连通成功！`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `无法连接 Gemini（${err instanceof Error ? err.message : '网络受限'}）`,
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
  const cleanUrl = resolveSyncEndpointUrl(endpointUrl);

  const res = await fetch(cleanUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(webhookToken.trim()
        ? { Authorization: `Bearer ${webhookToken.trim()}` }
        : {}),
    },
  });

  if (res.status === 401) {
    throw new Error('401 云端会话已过期或未解锁，请重新输入口令解锁');
  }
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
  const cleanUrl = resolveSyncEndpointUrl(endpointUrl).replace(/\/+$/, '');
  if (!cleanUrl || ids.length === 0) return;

  try {
    await fetch(`${cleanUrl}/ack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(webhookToken.trim()
          ? { Authorization: `Bearer ${webhookToken.trim()}` }
          : {}),
      },
      body: JSON.stringify({ ids }),
    });
  } catch {
    // 云端清理失败不影响本地已归档结果
  }
}
