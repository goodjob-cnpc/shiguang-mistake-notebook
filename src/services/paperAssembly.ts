import type {
  Grade,
  KnowledgeNode,
  Mistake,
  MistakeVariant,
  Subject,
} from '../types/schema';
import type { BlindspotQuestion } from '../data/blindspotBank';
import {
  ensureReviewState,
  getLocalTodayIso,
  isIncompletePlaceholderMistake,
  isMistakeCleared,
  isMistakeDueToday,
} from './reviewQueue.ts';

export { isIncompletePlaceholderMistake };

export type PaperSubjectFilter = '全部' | Subject;

export interface PaperRatioConfig {
  original: number;
  variant: number;
  blindspot: number;
}

export interface PaperRatioPreset {
  id: string;
  label: string;
  desc: string;
  ratio: PaperRatioConfig;
}

export const PAPER_SUBJECT_OPTIONS: PaperSubjectFilter[] = [
  '全部',
  '数学',
  '语文',
  '英语',
  '英语 KET/PET',
  '物理',
  '化学',
  '科学',
];

export const PAPER_TOTAL_OPTIONS = [5, 8, 10, 12, 15] as const;

export const DEFAULT_PAPER_RATIO: PaperRatioConfig = {
  original: 40,
  variant: 30,
  blindspot: 30,
};

export const PAPER_RATIO_PRESETS: PaperRatioPreset[] = [
  {
    id: 'golden',
    label: '黄金 40/30/30',
    desc: '均衡核销 + 防背答案 + 底座补盲',
    ratio: { original: 40, variant: 30, blindspot: 30 },
  },
  {
    id: 'drill',
    label: '错题 70/30/0',
    desc: '考前集中攻克原题与变式',
    ratio: { original: 70, variant: 30, blindspot: 0 },
  },
  {
    id: 'variant',
    label: '变式 30/50/20',
    desc: '举一反三强化迁移能力',
    ratio: { original: 30, variant: 50, blindspot: 20 },
  },
  {
    id: 'blindspot',
    label: '补盲 0/0/100',
    desc: '纯检测未验证知识底座',
    ratio: { original: 0, variant: 0, blindspot: 100 },
  },
];

export interface PaperVariantItem {
  key: string;
  mistake: Mistake;
  variant: MistakeVariant;
}

export interface PaperSectionWarning {
  section: 'original' | 'variant' | 'blindspot';
  message: string;
  shortBy: number;
}

export interface RatioValidationResult {
  valid: boolean;
  sum: number;
  error?: string;
}

export interface AssembleSmartPaperParams {
  mistakes: Mistake[];
  knowledgeNodes: KnowledgeNode[];
  blindspotBank: BlindspotQuestion[];
  subjectFilter: PaperSubjectFilter;
  targetGrade: Grade;
  ratio: PaperRatioConfig;
  targetTotal: number;
  includeVariants: boolean;
  includeBlindspot: boolean;
  blindspotOffset: number;
  /** 若提供 manualSelectedIds，则按用户勾选的原题组卷，但仍计算配比偏差与题量不足提示 */
  manualSelectedIds?: string[];
  manualBlindspotCount?: number;
  /** 自动组卷原题池默认排除已核销（Cleared）错题；仅当显式传入 true 时才纳入 */
  includeClearedInPool?: boolean;
  /** 可选参考日期（YYYY-MM-DD），用于优先排布今日到期错题 */
  todayIso?: string;
}

export interface AssembledPaperResult {
  selectedMistakes: Mistake[];
  variantItems: PaperVariantItem[];
  blindspotQuestions: BlindspotQuestion[];
  requestedCounts: {
    original: number;
    variant: number;
    blindspot: number;
    total: number;
  };
  actualCounts: {
    original: number;
    variant: number;
    blindspot: number;
    total: number;
  };
  actualPercentages: PaperRatioConfig;
  ratioValidation: RatioValidationResult;
  warnings: PaperSectionWarning[];
  isExactMatch: boolean;
}

export function matchesPaperSubject(
  itemSubject: Subject,
  filter: PaperSubjectFilter,
): boolean {
  if (filter === '全部') return true;
  if (filter === '英语') {
    return itemSubject === '英语' || itemSubject === '英语 KET/PET';
  }
  return itemSubject === filter;
}

export function validatePaperRatio(ratio: PaperRatioConfig): RatioValidationResult {
  const vals = [ratio.original, ratio.variant, ratio.blindspot];
  if (vals.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) {
    return {
      valid: false,
      sum: vals.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0),
      error: '每类出题比例必须在 0% ~ 100% 之间',
    };
  }
  const sum = Math.round(ratio.original + ratio.variant + ratio.blindspot);
  if (sum !== 100) {
    const diff = sum - 100;
    return {
      valid: false,
      sum,
      error:
        diff > 0
          ? `当前比例之和为 ${sum}%（多出 ${diff}%），请调整为 100%`
          : `当前比例之和为 ${sum}%（还差 ${-diff}%），请调整为 100%`,
    };
  }
  return { valid: true, sum: 100 };
}

/** 一键把任意非负比例归一化到严格之和 100%（最大余数法） */
export function normalizeRatioTo100(ratio: PaperRatioConfig): PaperRatioConfig {
  const cleanOrig = Math.max(0, Number.isFinite(ratio.original) ? ratio.original : 0);
  const cleanVar = Math.max(0, Number.isFinite(ratio.variant) ? ratio.variant : 0);
  const cleanBs = Math.max(0, Number.isFinite(ratio.blindspot) ? ratio.blindspot : 0);
  const sum = cleanOrig + cleanVar + cleanBs;
  if (sum <= 0) {
    return { ...DEFAULT_PAPER_RATIO };
  }
  const exact = allocateTargetCounts(100, {
    original: (cleanOrig / sum) * 100,
    variant: (cleanVar / sum) * 100,
    blindspot: (cleanBs / sum) * 100,
  });
  return {
    original: exact.original,
    variant: exact.variant,
    blindspot: exact.blindspot,
  };
}

/** 使用最大余数法将目标总题量精确分配到三类题型 */
export function allocateTargetCounts(
  targetTotal: number,
  ratio: PaperRatioConfig,
): { original: number; variant: number; blindspot: number } {
  const total = Math.max(0, Math.round(targetTotal));
  const sum = ratio.original + ratio.variant + ratio.blindspot;
  if (total === 0 || sum <= 0) {
    return { original: 0, variant: 0, blindspot: 0 };
  }

  const entries: Array<{ key: keyof PaperRatioConfig; raw: number; base: number; rem: number }> = (
    [
      { key: 'original', raw: (total * ratio.original) / sum },
      { key: 'variant', raw: (total * ratio.variant) / sum },
      { key: 'blindspot', raw: (total * ratio.blindspot) / sum },
    ] as Array<{ key: keyof PaperRatioConfig; raw: number }>
  ).map((item) => {
    const base = Math.floor(item.raw);
    return { ...item, base, rem: item.raw - base };
  });

  let remaining = total - entries.reduce((acc, e) => acc + e.base, 0);
  const sortedByRem = [...entries].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < sortedByRem.length && remaining > 0; i += 1) {
    sortedByRem[i].base += 1;
    remaining -= 1;
  }

  return {
    original: entries[0].base,
    variant: entries[1].base,
    blindspot: entries[2].base,
  };
}

function calcPercentages(original: number, variant: number, blindspot: number): PaperRatioConfig {
  const total = original + variant + blindspot;
  if (total === 0) return { original: 0, variant: 0, blindspot: 0 };
  const origPct = Math.round((original / total) * 100);
  const varPct = Math.round((variant / total) * 100);
  const bsPct = Math.max(0, 100 - origPct - varPct);
  return { original: origPct, variant: varPct, blindspot: bsPct };
}

export function getBlindspotPoolForSubject(
  blindspotBank: BlindspotQuestion[],
  knowledgeNodes: KnowledgeNode[],
  subjectFilter: PaperSubjectFilter,
  targetGrade: Grade,
): BlindspotQuestion[] {
  const unverifiedIds = new Set(
    knowledgeNodes.filter((n) => n.status === 'unverified').map((n) => n.id),
  );
  const subjectMatched = blindspotBank.filter((q) =>
    matchesPaperSubject(q.subject, subjectFilter),
  );

  // 按「本年级且未验证 > 同科未验证 > 本年级 > 其余」稳定排序，绝不跨学科凑数
  const score = (q: BlindspotQuestion): number => {
    let s = 0;
    if (q.grade === targetGrade) s += 4;
    if (unverifiedIds.has(q.knowledgeNodeId)) s += 2;
    return s;
  };
  return [...subjectMatched].sort((a, b) => score(b) - score(a));
}

export function assembleSmartPaper({
  mistakes,
  knowledgeNodes,
  blindspotBank,
  subjectFilter,
  targetGrade,
  ratio,
  targetTotal,
  includeVariants,
  includeBlindspot,
  blindspotOffset,
  manualSelectedIds,
  manualBlindspotCount,
  includeClearedInPool = false,
  todayIso,
}: AssembleSmartPaperParams): AssembledPaperResult {
  const today = todayIso ?? getLocalTodayIso();
  const ratioValidation = validatePaperRatio(ratio);
  const subjectMistakes = mistakes.filter((m) =>
    matchesPaperSubject(m.subject, subjectFilter),
  );
  const validSubjectMistakes = subjectMistakes.filter(
    (m) => !isIncompletePlaceholderMistake(m),
  );
  const skippedPlaceholderCount = subjectMistakes.length - validSubjectMistakes.length;
  // 已核销（Cleared）错题默认不进入自动组卷原题池；未核销错题按「今日到期/越逾期越优先」排序
  const eligiblePoolMistakes = includeClearedInPool
    ? validSubjectMistakes
    : validSubjectMistakes.filter((m) => !isMistakeCleared(m));

  const orderedSubjectMistakes = [...eligiblePoolMistakes].sort((a, b) => {
    const clearedA = isMistakeCleared(a) ? 1 : 0;
    const clearedB = isMistakeCleared(b) ? 1 : 0;
    if (clearedA !== clearedB) return clearedA - clearedB;
    const dueA = isMistakeDueToday(a, today) ? 0 : 1;
    const dueB = isMistakeDueToday(b, today) ? 0 : 1;
    if (dueA !== dueB) return dueA - dueB;
    const nextA = ensureReviewState(a, today).nextReviewDate ?? today;
    const nextB = ensureReviewState(b, today).nextReviewDate ?? today;
    return nextA.localeCompare(nextB);
  });

  const blindspotPool = getBlindspotPoolForSubject(
    blindspotBank,
    knowledgeNodes,
    subjectFilter,
    targetGrade,
  );

  const requested = allocateTargetCounts(targetTotal, ratio);
  const subjectLabel = subjectFilter === '全部' ? '当前错题库' : `「${subjectFilter}」`;
  const warnings: PaperSectionWarning[] = [];

  if (skippedPlaceholderCount > 0) {
    warnings.push({
      section: 'original',
      shortBy: 0,
      message: `已自动跳过 ${skippedPlaceholderCount} 道尚未识别题干的「待补标」占位题，请先在错题本补全后再组卷。`,
    });
  }

  // 一、原题核销区
  let selectedMistakes: Mistake[];
  if (manualSelectedIds) {
    const idSet = new Set(manualSelectedIds);
    selectedMistakes = validSubjectMistakes.filter((m) => idSet.has(m.id));
  } else {
    selectedMistakes = orderedSubjectMistakes.slice(0, requested.original);
  }

  if (!manualSelectedIds && selectedMistakes.length < requested.original) {
    const shortBy = requested.original - selectedMistakes.length;
    warnings.push({
      section: 'original',
      shortBy,
      message: `${subjectLabel}可用原题仅 ${selectedMistakes.length} 题（目标 ${requested.original} 题，缺 ${shortBy} 题），已按实际可用题量组卷。`,
    });
  }

  // 二、同源变式区（优先来自已选原题，不足时再补充同科其他错题变式，严格不跨学科）
  let variantItems: PaperVariantItem[] = [];
  if (includeVariants) {
    const fromSelected: PaperVariantItem[] = selectedMistakes.flatMap((m) =>
      m.variants.map((variant, idx) => ({
        key: `${m.id}_v_${idx}`,
        mistake: m,
        variant,
      })),
    );
    if (manualSelectedIds) {
      variantItems = fromSelected;
    } else {
      const selectedIdSet = new Set(selectedMistakes.map((m) => m.id));
      const fromOthers: PaperVariantItem[] = orderedSubjectMistakes
        .filter((m) => !selectedIdSet.has(m.id))
        .flatMap((m) =>
          m.variants.map((variant, idx) => ({
            key: `${m.id}_v_${idx}`,
            mistake: m,
            variant,
          })),
        );
      const pool = [...fromSelected, ...fromOthers];
      variantItems = pool.slice(0, requested.variant);

      if (variantItems.length < requested.variant) {
        const shortBy = requested.variant - variantItems.length;
        warnings.push({
          section: 'variant',
          shortBy,
          message: `${subjectLabel}可用同源变式仅 ${variantItems.length} 题（目标 ${requested.variant} 题，缺 ${shortBy} 题），未跨学科凑数。`,
        });
      }
    }
  } else if (!manualSelectedIds && requested.variant > 0) {
    warnings.push({
      section: 'variant',
      shortBy: requested.variant,
      message: `已关闭「同源变式题」开关，未抽取目标的 ${requested.variant} 道变式题。`,
    });
  }

  // 三、底座补盲区（严格同科筛选 + 轮换偏移）
  let blindspotQuestions: BlindspotQuestion[] = [];
  const desiredBsCount =
    typeof manualBlindspotCount === 'number'
      ? Math.max(0, manualBlindspotCount)
      : requested.blindspot;

  if (includeBlindspot && desiredBsCount > 0) {
    const takeCount = Math.min(desiredBsCount, blindspotPool.length);
    for (let i = 0; i < takeCount; i += 1) {
      blindspotQuestions.push(
        blindspotPool[(blindspotOffset + i) % blindspotPool.length],
      );
    }
    if (blindspotQuestions.length < desiredBsCount) {
      const shortBy = desiredBsCount - blindspotQuestions.length;
      warnings.push({
        section: 'blindspot',
        shortBy,
        message: `${subjectLabel}底座补盲题库仅 ${blindspotQuestions.length} 题（目标 ${desiredBsCount} 题，缺 ${shortBy} 题），未跨学科混入其他科目。`,
      });
    }
  } else if (!manualSelectedIds && requested.blindspot > 0 && !includeBlindspot) {
    warnings.push({
      section: 'blindspot',
      shortBy: requested.blindspot,
      message: `已关闭「底座补盲题」开关，未抽取目标的 ${requested.blindspot} 道补盲题。`,
    });
  }

  const actualTotal =
    selectedMistakes.length + variantItems.length + blindspotQuestions.length;

  return {
    selectedMistakes,
    variantItems,
    blindspotQuestions,
    requestedCounts: {
      original: requested.original,
      variant: requested.variant,
      blindspot: desiredBsCount,
      total: requested.original + requested.variant + desiredBsCount,
    },
    actualCounts: {
      original: selectedMistakes.length,
      variant: variantItems.length,
      blindspot: blindspotQuestions.length,
      total: actualTotal,
    },
    actualPercentages: calcPercentages(
      selectedMistakes.length,
      variantItems.length,
      blindspotQuestions.length,
    ),
    ratioValidation,
    warnings,
    isExactMatch: warnings.length === 0 && actualTotal > 0,
  };
}
