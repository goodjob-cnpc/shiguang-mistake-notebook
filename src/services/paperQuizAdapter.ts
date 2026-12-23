import type {
  Grade,
  KnowledgeNode,
  Mistake,
  QuizQuestion,
  Subject,
} from '../types/schema';
import type { BlindspotQuestion } from '../data/blindspotBank';
import type { PaperVariantItem } from './paperAssembly';
import type { QuizGradeReport } from './quizEngine';

export interface PaperQuestionOrigin {
  section: 'original' | 'variant' | 'blindspot';
  sourceMistakeId?: string;
}

export interface BuildPaperQuizParams {
  selectedMistakes: Mistake[];
  includeVariants: boolean;
  explicitVariantItems?: PaperVariantItem[];
  blindspotQuestions: BlindspotQuestion[];
  knowledgeNodes: KnowledgeNode[];
}

export interface BuildPaperQuizResult {
  questions: QuizQuestion[];
  originMap: Record<string, PaperQuestionOrigin>;
}

interface ParsedQuestionDraft {
  type: QuizQuestion['type'];
  questionText: string;
  options?: string[];
  answer: string;
  acceptableAnswers?: string[];
}

const TRUE_FALSE_STEM_RE = /判断正误|判断题|对的打|错的打|\(\s*[✓√×✗对错]?\s*\)\s*$|（\s*[✓√×✗对错]?\s*）\s*$/;
const TRUE_ANSWER_RE = /^[✓√对]$|^正确$/i;
const FALSE_ANSWER_RE = /^[×✗错]$|^错误$/i;
const SINGLE_CHOICE_ANSWER_RE = /^(?:选(?:择|项)?\s*)?[\(（]?\s*([A-Da-d])\s*[\)）]?\.?(?:[\s、．.:：].*)?$/;
const MULTI_CHOICE_ANSWER_RE = /^[A-Da-d](?:\s*[,，、/和及与\s]\s*[A-Da-d])+$/;
const COMPACT_MULTI_CHOICE_RE = /^[A-Da-d]{2,4}$/;

function stripMathDelimiters(raw: string): string {
  return raw
    .replace(/\$\$/g, '')
    .replace(/\$/g, '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .trim();
}

function extractEmbeddedOptions(rawQuestion: string): {
  stem: string;
  options: string[];
} | null {
  const text = rawQuestion.trim();
  // 先尝试识别换行或空白分隔的 A./B./C./D. 选项
  const markerRe = /(?:^|\n|\s{2,}|\s+)([A-D])\s*[.、．]\s*/g;
  const matches: Array<{ letter: string; start: number; contentStart: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = markerRe.exec(text)) !== null) {
    matches.push({
      letter: match[1].toUpperCase(),
      start: match.index,
      contentStart: match.index + match[0].length,
    });
  }

  // 从第一个 A 开始截取连续递增序列 (A, B, [C], [D])
  const aIdx = matches.findIndex((m) => m.letter === 'A');
  if (aIdx === -1) return null;

  const expected = ['A', 'B', 'C', 'D'];
  const picked: typeof matches = [];
  for (let i = aIdx; i < matches.length && picked.length < expected.length; i += 1) {
    if (matches[i].letter === expected[picked.length]) {
      picked.push(matches[i]);
    }
  }

  if (picked.length < 2) return null;

  const stem = text.slice(0, picked[0].start).trim();
  if (!stem) return null;

  const options = picked.map((m, idx) => {
    const end = idx + 1 < picked.length ? picked[idx + 1].start : text.length;
    const body = text.slice(m.contentStart, end).trim();
    return `${m.letter}. ${body}`;
  });

  if (options.some((opt) => opt.length <= 3)) return null;
  return { stem, options };
}

function parseMultiChoiceLetters(rawAnswer: string): string[] | null {
  const cleaned = stripMathDelimiters(rawAnswer)
    .replace(/[\(（）\)\.。]/g, '')
    .trim();

  if (MULTI_CHOICE_ANSWER_RE.test(cleaned)) {
    const letters = Array.from(
      new Set(
        cleaned
          .toUpperCase()
          .match(/[A-D]/g) ?? [],
      ),
    );
    return letters.length >= 2 ? letters.sort() : null;
  }

  if (COMPACT_MULTI_CHOICE_RE.test(cleaned)) {
    const letters = Array.from(new Set(cleaned.toUpperCase().split('')));
    return letters.length >= 2 ? letters.sort() : null;
  }

  return null;
}

function buildMultiChoiceAcceptable(letters: string[], rawAnswer: string): string[] {
  const joined = letters.join('');
  const comma = letters.join(',');
  const commaSpace = letters.join(', ');
  const cnComma = letters.join('、');
  const set = new Set<string>([rawAnswer.trim(), joined, comma, commaSpace, cnComma]);

  // 针对两项多选兼容反序作答（如 C,A / CA）
  if (letters.length === 2) {
    const rev = [...letters].reverse();
    set.add(rev.join(''));
    set.add(rev.join(','));
  }
  return Array.from(set).filter(Boolean);
}

export function parseChoiceOrJudgeQuestion(
  rawQuestion: string,
  rawAnswer: string,
): ParsedQuestionDraft {
  const questionText = rawQuestion.trim();
  const trimmedAnswer = rawAnswer.trim();
  const cleanAnswer = stripMathDelimiters(trimmedAnswer);

  // 1. 判断题
  const isTrueAnswer = TRUE_ANSWER_RE.test(cleanAnswer);
  const isFalseAnswer = FALSE_ANSWER_RE.test(cleanAnswer);
  if (isTrueAnswer || isFalseAnswer || (TRUE_FALSE_STEM_RE.test(questionText) && (isTrueAnswer || isFalseAnswer))) {
    const answerLabel = isTrueAnswer ? 'A. ✓ 正确' : 'B. ✗ 错误';
    return {
      type: 'choice',
      questionText,
      options: ['A. ✓ 正确', 'B. ✗ 错误'],
      answer: answerLabel,
    };
  }

  // 2. 多选（走填空匹配，避免单选组件误判）
  const multiLetters = parseMultiChoiceLetters(trimmedAnswer);
  if (multiLetters) {
    return {
      type: 'fill',
      questionText,
      answer: multiLetters.join(', '),
      acceptableAnswers: buildMultiChoiceAcceptable(multiLetters, trimmedAnswer),
    };
  }

  // 3. 题干内嵌单选选项且答案为单个字母 A-D
  const embedded = extractEmbeddedOptions(questionText);
  if (embedded) {
    const letterMatch = cleanAnswer.match(SINGLE_CHOICE_ANSWER_RE);
    const letter = letterMatch?.[1]?.toUpperCase();
    if (letter) {
      const matchedOpt = embedded.options.find((opt) =>
        opt.toUpperCase().startsWith(`${letter}.`),
      );
      if (matchedOpt) {
        return {
          type: 'choice',
          questionText: embedded.stem,
          options: embedded.options,
          answer: matchedOpt,
        };
      }
    }
  }

  // 4. 简短确定性答案 -> 填空题
  const compactLen = cleanAnswer.replace(/\s+/g, '').length;
  if (compactLen > 0 && compactLen <= 18) {
    const acceptable = Array.from(
      new Set([trimmedAnswer, cleanAnswer].filter(Boolean)),
    );
    return {
      type: 'fill',
      questionText,
      answer: trimmedAnswer,
      acceptableAnswers: acceptable,
    };
  }

  // 5. 开放解答题 -> 自评模式
  return {
    type: 'self_eval',
    questionText,
    answer: trimmedAnswer,
  };
}

function resolveNodeName(
  knowledgeNodeId: string | null,
  fallbackName: string,
  nodeNameMap: Map<string, string>,
): string {
  if (!knowledgeNodeId) return fallbackName;
  return nodeNameMap.get(knowledgeNodeId) ?? fallbackName;
}

export function buildPaperQuiz({
  selectedMistakes,
  includeVariants,
  explicitVariantItems,
  blindspotQuestions,
  knowledgeNodes,
}: BuildPaperQuizParams): BuildPaperQuizResult {
  const nodeNameMap = new Map<string, string>(
    knowledgeNodes.map((n) => [n.id, n.name]),
  );

  const questions: QuizQuestion[] = [];
  const originMap: Record<string, PaperQuestionOrigin> = {};

  // 一、原题核销区
  selectedMistakes.forEach((m, idx) => {
    const parsed = parseChoiceOrJudgeQuestion(m.questionText, m.correctAnswer);
    const qId = `pq_orig_${m.id}_${idx}`;
    const nodeName = resolveNodeName(
      m.knowledgeNodeId,
      `${m.subject} · ${m.errorTag}`,
      nodeNameMap,
    );
    const analysis =
      m.solutionSteps.length > 0
        ? m.solutionSteps.join('；')
        : '对照标准答案核对每一步推导过程。';

    questions.push({
      id: qId,
      type: parsed.type,
      grade: m.grade,
      subject: m.subject,
      knowledgeNodeId: m.knowledgeNodeId,
      knowledgeNodeName: nodeName,
      questionText: parsed.questionText,
      options: parsed.options,
      answer: parsed.answer,
      acceptableAnswers: parsed.acceptableAnswers,
      analysis,
      mnemonic: m.mnemonic || '先审清条件与设问，再动笔推导验算。',
    });
    originMap[qId] = { section: 'original', sourceMistakeId: m.id };
  });

  // 二、同源变式区（优先使用组卷引擎精确选出的变式顺序，保障与 A4 纸质卷 100% 一致）
  if (includeVariants) {
    const resolvedVariants: PaperVariantItem[] =
      explicitVariantItems ??
      selectedMistakes.flatMap((m) =>
        m.variants.map((variant, vIdx) => ({
          key: `${m.id}_${vIdx}`,
          mistake: m,
          variant,
        })),
      );
    resolvedVariants.forEach(({ mistake: m, variant: v }, vIdx) => {
      const parsed = parseChoiceOrJudgeQuestion(v.question, v.answer);
      const qId = `pq_var_${m.id}_${vIdx}`;
      const nodeName = resolveNodeName(
        m.knowledgeNodeId,
        `${m.subject} · ${v.type}`,
        nodeNameMap,
      );

      questions.push({
        id: qId,
        type: parsed.type,
        grade: m.grade,
        subject: m.subject,
        knowledgeNodeId: m.knowledgeNodeId,
        knowledgeNodeName: `${nodeName}（${v.type}）`,
        questionText: parsed.questionText,
        options: parsed.options,
        answer: parsed.answer,
        acceptableAnswers: parsed.acceptableAnswers,
        analysis: v.analysis || '结合原题口诀举一反三检验。',
        mnemonic: m.mnemonic || '变式题抓住核心规律，不死记硬背数字。',
      });
      originMap[qId] = { section: 'variant', sourceMistakeId: m.id };
    });
  }

  // 三、底座补盲区
  blindspotQuestions.forEach((b, bIdx) => {
    const hasOptions = Array.isArray(b.options) && b.options.length >= 2;
    const parsed: ParsedQuestionDraft = hasOptions
      ? {
          type: 'choice',
          questionText: b.questionText,
          options: b.options,
          answer: b.answer,
        }
      : parseChoiceOrJudgeQuestion(b.questionText, b.answer);

    const qId = `pq_bs_${b.id}_${bIdx}`;
    const nodeName = resolveNodeName(b.knowledgeNodeId, b.topic, nodeNameMap);

    questions.push({
      id: qId,
      type: parsed.type,
      grade: b.grade as Grade,
      subject: b.subject as Subject,
      knowledgeNodeId: b.knowledgeNodeId,
      knowledgeNodeName: `${nodeName}（补盲）`,
      questionText: parsed.questionText,
      options: parsed.options,
      answer: parsed.answer,
      acceptableAnswers: parsed.acceptableAnswers,
      analysis: b.analysis,
      mnemonic: b.mnemonic,
    });
    originMap[qId] = { section: 'blindspot' };
  });

  return { questions, originMap };
}

/** 排除「原题核销区」中本就在错题本里的题目，避免重复导入 */
export function normalizePaperWrongDrafts(
  report: QuizGradeReport,
  originMap: Record<string, PaperQuestionOrigin>,
): Mistake[] {
  const wrongOriginalIds = new Set(
    report.details
      .filter((d) => !d.isCorrect && originMap[d.question.id]?.section === 'original')
      .map((d) => d.question.id),
  );

  // wrongMistakesDraft 与 report.details 中 !isCorrect 项顺序一一对应
  const wrongDetails = report.details.filter((d) => !d.isCorrect);
  return report.wrongMistakesDraft.filter((_, idx) => {
    const detail = wrongDetails[idx];
    if (!detail) return true;
    return !wrongOriginalIds.has(detail.question.id);
  });
}
