import {
  getStageByGrade,
  type ErrorDimension,
  type Grade,
  type InboxItem,
  type Mistake,
  type Subject,
  type UserProfile,
} from '../types/schema.ts';
import { createInitialReviewState, getLocalTodayIso } from './reviewQueue.ts';

export interface NeedsTaggingCheckInput {
  explicitNeedsTagging?: boolean;
  explicitReason?: string;
  rawSubject?: string;
  knowledgeNodeId: string | null;
  errorTag?: string;
  questionText?: string;
  hasUncertainAudit?: boolean;
}

const PLACEHOLDER_TAG_RE = /^(?:待强化要点|待补标|拍卷待精修|随手录入题|未分类|未知)?$/;

/**
 * 判断一条归档错题是否应标记为「待补标」：
 * AI 显式标注不确定、存在待核判题分歧、或缺少学科/有效知识点且标签泛化时，
 * 优先先入库并标上待补标，不卡住归档流程。
 */
export function shouldMarkNeedsTagging(input: NeedsTaggingCheckInput): {
  needsTagging: boolean;
  reason?: string;
} {
  if (input.explicitNeedsTagging) {
    return {
      needsTagging: true,
      reason:
        input.explicitReason?.trim() || 'AI 识别存在不确定项，已先归档待补全标签',
    };
  }

  if (input.hasUncertainAudit) {
    return {
      needsTagging: true,
      reason: '原卷部分题目识别或批改存在不确定项，建议核对原图后补标',
    };
  }

  const missingSubject = !input.rawSubject?.trim();
  const weakTag = PLACEHOLDER_TAG_RE.test(input.errorTag?.trim() ?? '');
  const shortQuestion = (input.questionText?.trim().length ?? 0) < 6;

  if (missingSubject) {
    return {
      needsTagging: true,
      reason: '未能确定所属学科，已先归档待补标学科与知识点',
    };
  }

  if (!input.knowledgeNodeId && (weakTag || shortQuestion)) {
    return {
      needsTagging: true,
      reason: '暂未匹配到具体知识点或标签不够明确，建议快速补标',
    };
  }

  return { needsTagging: false };
}

function guessSubjectFromText(text: string): Subject {
  if (/物理|电路|串联|并联|折射|反射|压强|密度|浮力/.test(text)) return '物理';
  if (/化学|氧气|元素|化合价|反应|溶液|酸碱/.test(text)) return '化学';
  if (/KET|PET/i.test(text)) return '英语 KET/PET';
  if (/英语|English|word|grammar|reading/i.test(text)) return '英语';
  if (/科学|生物|植物|动物|自然|科普|实验/.test(text)) return '科学';
  if (/语文|古诗|文言|作文|成语|阅读理解|病句/.test(text)) return '语文';
  return '数学';
}

function guessDimensionFromText(text: string): ErrorDimension {
  if (/画图|草图|粗心|跳步|抄错|习惯/.test(text)) return '习惯';
  if (/紧张|涂改|犹豫|直觉|心理/.test(text)) return '心理';
  if (/公式|方法|思路|原理|推理/.test(text)) return '方法';
  return '审题';
}

/**
 * 收集箱「先归档后补标」兜底构造器：
 * 当单条资料识别异常、画面模糊、JSON 解析失败或 AI 无法确定归类时，
 * 直接生成待补标错题卡片入库并进入首轮复习队列，绝不阻塞整批归档。
 */
export function buildNeedsTaggingMistake(
  item: InboxItem,
  profile: Pick<UserProfile, 'currentGrade'>,
  reason: string,
  options?: {
    id?: string;
    today?: string;
    compactImageUrl?: string;
    grade?: Grade;
  },
): Mistake {
  const today = options?.today ?? getLocalTodayIso();
  const grade = options?.grade ?? profile.currentGrade;
  const text = item.content.trim();
  const subject = guessSubjectFromText(`${text} ${item.attachmentName ?? ''}`);

  const questionFallback =
    item.kind === 'pdf'
      ? `（已先归档 PDF：${item.attachmentName || '试卷文档.pdf'}，待核对补标题目）`
      : item.kind === 'audio' || item.kind === 'voice'
        ? '（已先归档语音资料，待核对补标题干与分类）'
        : '（已先归档原卷图片，点击查看原卷大图并补标学科/知识点）';

  return {
    id: options?.id ?? `m_tag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    grade,
    stage: getStageByGrade(grade),
    subject,
    isAdvanced: false,
    knowledgeNodeId: null,
    errorDimension: guessDimensionFromText(text),
    errorTag: '待补标',
    source: item.sourceLabel || '多端收集箱',
    questionText: text || questionFallback,
    originalImageUrl: options?.compactImageUrl ?? item.imageDataUrl,
    wrongAnswer: '已先行归档保留原资料，待核对原卷补充原错解。',
    correctAnswer: '待核对补标标准答案',
    solutionSteps: ['点击「查看原卷大图」确认题目后，在卡片上快速补全学科、知识点与错因标签。'],
    mnemonic: '先归档不丢失，复盘时随手补标更高效！',
    variants: [],
    status: 'pending',
    createdAt: today,
    updatedAt: today,
    reviewState: createInitialReviewState(today, today),
    needsTagging: true,
    taggingReason: reason.trim() || 'AI 识别存在不确定项，已先归档待补标',
  };
}
