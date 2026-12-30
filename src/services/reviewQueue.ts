import type { Mistake, MistakeReviewState } from '../types/schema';

/** 科学复习间隔档位（天）：入库第 1 天首次复习，答对依次推进至 3 / 7 / 15 天 */
export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 15] as const;

/** 连续独立做对达到 2 次即正式核销（Cleared） */
export const REQUIRED_CONSECUTIVE_TO_CLEAR = 2;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value?: string | null): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getLocalTodayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateIso: string, days: number): string {
  const base = isValidIsoDate(dateIso) ? dateIso : getLocalTodayIso();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.round(days)));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** 计算 toIso - fromIso 的自然日差（toIso 晚于 fromIso 时为正数） */
export function diffDaysIso(fromIso: string, toIso: string): number {
  const safeFrom = isValidIsoDate(fromIso) ? fromIso : getLocalTodayIso();
  const safeTo = isValidIsoDate(toIso) ? toIso : getLocalTodayIso();
  const [fy, fm, fd] = safeFrom.split('-').map(Number);
  const [ty, tm, td] = safeTo.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}

function clampStep(step: number): 0 | 1 | 2 | 3 {
  if (step <= 0) return 0;
  if (step === 1) return 1;
  if (step === 2) return 2;
  return 3;
}

/** 是否已正式核销（Cleared） */
export function isMistakeCleared(mistake: Mistake): boolean {
  if (mistake.status === 'mastered') return true;
  if (
    mistake.reviewState &&
    mistake.reviewState.consecutiveCorrect >= REQUIRED_CONSECUTIVE_TO_CLEAR &&
    Boolean(mistake.reviewState.clearedAt)
  ) {
    return true;
  }
  return false;
}

/** 新错题入库时的默认复习队列状态：入库后第 1 天首次复习 */
export function createInitialReviewState(
  createdAt?: string,
  today = getLocalTodayIso(),
): MistakeReviewState {
  const anchor = isValidIsoDate(createdAt) ? createdAt : today;
  return {
    intervalStep: 0,
    consecutiveCorrect: 0,
    nextReviewDate: addDaysIso(anchor, REVIEW_INTERVAL_DAYS[0]),
    totalReviews: 0,
  };
}

/**
 * 为任意错题（含历史存量错题）补齐/标准化复习队列状态：
 * - 已有 reviewState：原样规范化返回；
 * - 历史已掌握（status === 'mastered'）：默认视为已核销（Cleared）；
 * - 历史待攻克（status === 'pending' 且无 reviewState）：按最近更新时间 updatedAt（回退 createdAt）+ 1 天自动排入首轮队列，
 *   无需家长逐题手工设置。
 */
export function ensureReviewState(
  mistake: Mistake,
  today = getLocalTodayIso(),
): MistakeReviewState {
  if (mistake.reviewState) {
    const step = clampStep(Number(mistake.reviewState.intervalStep ?? 0));
    const consecutive = Math.max(0, Number(mistake.reviewState.consecutiveCorrect ?? 0));
    const cleared = mistake.status === 'mastered';
    return {
      intervalStep: step,
      consecutiveCorrect: cleared
        ? Math.max(REQUIRED_CONSECUTIVE_TO_CLEAR, consecutive)
        : consecutive,
      nextReviewDate:
        mistake.reviewState.nextReviewDate === null
          ? null
          : isValidIsoDate(mistake.reviewState.nextReviewDate)
            ? mistake.reviewState.nextReviewDate
            : addDaysIso(today, REVIEW_INTERVAL_DAYS[step]),
      lastReviewedAt: isValidIsoDate(mistake.reviewState.lastReviewedAt)
        ? mistake.reviewState.lastReviewedAt
        : undefined,
      clearedAt: cleared
        ? (isValidIsoDate(mistake.reviewState.clearedAt)
            ? mistake.reviewState.clearedAt
            : (isValidIsoDate(mistake.updatedAt) ? mistake.updatedAt : today))
        : undefined,
      totalReviews: Math.max(0, Number(mistake.reviewState.totalReviews ?? 0)),
      autoEnqueued: mistake.reviewState.autoEnqueued,
    };
  }

  const anchor = isValidIsoDate(mistake.updatedAt)
    ? mistake.updatedAt
    : isValidIsoDate(mistake.createdAt)
      ? mistake.createdAt
      : today;

  if (mistake.status === 'mastered') {
    return {
      intervalStep: 3,
      consecutiveCorrect: REQUIRED_CONSECUTIVE_TO_CLEAR,
      nextReviewDate: null,
      clearedAt: anchor,
      totalReviews: REQUIRED_CONSECUTIVE_TO_CLEAR,
      autoEnqueued: true,
    };
  }

  return {
    intervalStep: 0,
    consecutiveCorrect: 0,
    nextReviewDate: addDaysIso(anchor, REVIEW_INTERVAL_DAYS[0]),
    totalReviews: 0,
    autoEnqueued: true,
  };
}

export interface ReviewAdvanceResult {
  mistake: Mistake;
  newlyCleared: boolean;
  isCleared: boolean;
  intervalDays: number;
  consecutiveCorrect: number;
  nextReviewDate: string;
}

/**
 * 记录一次独立复盘作答结果：
 * - 答对：连续答对 +1，进入下一间隔（1 → 3 → 7 → 15 天）；连续答对达到 2 次即核销（Cleared）
 * - 答错：连续答对归 0，回到第 1 天间隔（+1 天后复习），若原先已核销则恢复为待复习
 */
export function recordMistakeReview(
  mistake: Mistake,
  isCorrect: boolean,
  today = getLocalTodayIso(),
): ReviewAdvanceResult {
  const base = ensureReviewState(mistake, today);
  const wasCleared = isMistakeCleared(mistake);

  if (isCorrect) {
    const nextStep = clampStep(base.intervalStep + 1);
    const intervalDays = REVIEW_INTERVAL_DAYS[nextStep];
    const nextConsecutive = base.consecutiveCorrect + 1;
    const isCleared = nextConsecutive >= REQUIRED_CONSECUTIVE_TO_CLEAR;
    const newlyCleared = !wasCleared && isCleared;
    const nextReviewDate = addDaysIso(today, intervalDays);

    const nextState: MistakeReviewState = {
      intervalStep: nextStep,
      consecutiveCorrect: nextConsecutive,
      nextReviewDate,
      lastReviewedAt: today,
      clearedAt: isCleared ? (base.clearedAt ?? today) : undefined,
      totalReviews: base.totalReviews + 1,
      autoEnqueued: false,
    };

    return {
      mistake: {
        ...mistake,
        status: isCleared ? 'mastered' : 'pending',
        updatedAt: today,
        reviewState: nextState,
      },
      newlyCleared,
      isCleared,
      intervalDays,
      consecutiveCorrect: nextConsecutive,
      nextReviewDate,
    };
  }

  const nextReviewDate = addDaysIso(today, REVIEW_INTERVAL_DAYS[0]);
  const resetState: MistakeReviewState = {
    intervalStep: 0,
    consecutiveCorrect: 0,
    nextReviewDate,
    lastReviewedAt: today,
    clearedAt: undefined,
    totalReviews: base.totalReviews + 1,
    autoEnqueued: false,
  };

  return {
    mistake: {
      ...mistake,
      status: 'pending',
      updatedAt: today,
      reviewState: resetState,
    },
    newlyCleared: false,
    isCleared: false,
    intervalDays: REVIEW_INTERVAL_DAYS[0],
    consecutiveCorrect: 0,
    nextReviewDate,
  };
}

/** 手动直接核销（同步对齐队列字段） */
export function markMistakeClearedManually(
  mistake: Mistake,
  today = getLocalTodayIso(),
): Mistake {
  const base = ensureReviewState(mistake, today);
  const nextStep = clampStep(Math.max(2, base.intervalStep));
  return {
    ...mistake,
    status: 'mastered',
    updatedAt: today,
    reviewState: {
      intervalStep: nextStep,
      consecutiveCorrect: Math.max(REQUIRED_CONSECUTIVE_TO_CLEAR, base.consecutiveCorrect),
      nextReviewDate: addDaysIso(today, REVIEW_INTERVAL_DAYS[nextStep]),
      lastReviewedAt: today,
      clearedAt: today,
      totalReviews: Math.max(base.totalReviews + 1, REQUIRED_CONSECUTIVE_TO_CLEAR),
      autoEnqueued: false,
    },
  };
}

/** 手动恢复已核销错题，立即放回今日待复习队列（第 1 天档位） */
export function restoreClearedMistake(
  mistake: Mistake,
  today = getLocalTodayIso(),
): Mistake {
  const base = ensureReviewState(mistake, today);
  return {
    ...mistake,
    status: 'pending',
    updatedAt: today,
    reviewState: {
      intervalStep: 0,
      consecutiveCorrect: 0,
      nextReviewDate: today,
      lastReviewedAt: base.lastReviewedAt,
      clearedAt: undefined,
      totalReviews: base.totalReviews,
      autoEnqueued: false,
    },
  };
}

/** 判断错题是否今天到期（已核销题目不进入今日到期清单） */
export function isMistakeDueToday(
  mistake: Mistake,
  today = getLocalTodayIso(),
): boolean {
  if (isMistakeCleared(mistake)) return false;
  const state = ensureReviewState(mistake, today);
  if (!state.nextReviewDate) return true;
  return state.nextReviewDate <= today;
}

/** 识别尚未识别出完整题干/答案的「待补标」占位题，避免混入复习队列与组卷考试 */
export function isIncompletePlaceholderMistake(
  mistake: Pick<Mistake, 'questionText' | 'correctAnswer' | 'needsTagging'>,
): boolean {
  const q = String(mistake.questionText ?? '').trim();
  const a = String(mistake.correctAnswer ?? '').trim();
  if (/待\s*AI\s*识别|待补充题干|已上传原卷图片/.test(q)) return true;
  if (/待核对补标|待补标/.test(a)) return true;
  if (mistake.needsTagging && q.length < 15) return true;
  return false;
}

/** 获取今日到期错题清单（按最逾期优先 → 连续答对次数少优先 → 创建时间早优先，自动跳过占位题） */
export function getDueMistakes(
  mistakes: Mistake[],
  today = getLocalTodayIso(),
): Mistake[] {
  return mistakes
    .filter((m) => isMistakeDueToday(m, today) && !isIncompletePlaceholderMistake(m))
    .sort((a, b) => {
      const sa = ensureReviewState(a, today);
      const sb = ensureReviewState(b, today);
      const da = sa.nextReviewDate ?? today;
      const db = sb.nextReviewDate ?? today;
      if (da !== db) return da.localeCompare(db);
      if (sa.consecutiveCorrect !== sb.consecutiveCorrect) {
        return sa.consecutiveCorrect - sb.consecutiveCorrect;
      }
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
}

export interface ReviewQueueStats {
  total: number;
  clearedCount: number;
  activeQueueCount: number;
  dueTodayCount: number;
  streakOneCount: number;
  upcomingCount: number;
  nextDueDate: string | null;
}

export function getReviewQueueStats(
  mistakes: Mistake[],
  today = getLocalTodayIso(),
): ReviewQueueStats {
  let clearedCount = 0;
  let dueTodayCount = 0;
  let streakOneCount = 0;
  let upcomingCount = 0;
  let nextDueDate: string | null = null;

  for (const m of mistakes) {
    if (isMistakeCleared(m)) {
      clearedCount += 1;
      continue;
    }
    const rs = ensureReviewState(m, today);
    if (rs.consecutiveCorrect === 1) {
      streakOneCount += 1;
    }
    if (!rs.nextReviewDate || rs.nextReviewDate <= today) {
      dueTodayCount += 1;
    } else {
      upcomingCount += 1;
      if (!nextDueDate || rs.nextReviewDate < nextDueDate) {
        nextDueDate = rs.nextReviewDate;
      }
    }
  }

  return {
    total: mistakes.length,
    clearedCount,
    activeQueueCount: mistakes.length - clearedCount,
    dueTodayCount,
    streakOneCount,
    upcomingCount,
    nextDueDate,
  };
}

export interface ReviewBadgeInfo {
  tone: 'cleared' | 'overdue' | 'due_today' | 'upcoming';
  shortLabel: string;
  detailLabel: string;
  intervalDays: number;
  consecutiveCorrect: number;
  overdueDays: number;
}

export function formatReviewScheduleBadge(
  mistake: Mistake,
  today = getLocalTodayIso(),
): ReviewBadgeInfo {
  const rs = ensureReviewState(mistake, today);
  const intervalDays = REVIEW_INTERVAL_DAYS[rs.intervalStep];

  if (isMistakeCleared(mistake)) {
    return {
      tone: 'cleared',
      shortLabel: '已核销 (Cleared)',
      detailLabel: rs.clearedAt
        ? `连续做对 ${rs.consecutiveCorrect} 次 · ${rs.clearedAt} 核销`
        : `连续做对 ${rs.consecutiveCorrect} 次 · 已核销`,
      intervalDays,
      consecutiveCorrect: rs.consecutiveCorrect,
      overdueDays: 0,
    };
  }

  const nextDate = rs.nextReviewDate ?? today;
  const delta = diffDaysIso(today, nextDate);

  if (delta < 0) {
    const overdueDays = Math.abs(delta);
    return {
      tone: 'overdue',
      shortLabel: `逾期 ${overdueDays} 天 · ${intervalDays}天档 (${rs.consecutiveCorrect}/2)`,
      detailLabel: `原定 ${nextDate} 复习，已逾期 ${overdueDays} 天，再连续做对 ${Math.max(1, REQUIRED_CONSECUTIVE_TO_CLEAR - rs.consecutiveCorrect)} 次核销`,
      intervalDays,
      consecutiveCorrect: rs.consecutiveCorrect,
      overdueDays,
    };
  }

  if (delta === 0) {
    return {
      tone: 'due_today',
      shortLabel: `今日到期 · ${intervalDays}天档 (${rs.consecutiveCorrect}/2)`,
      detailLabel: `今天到期复盘，连续独立做对 ${rs.consecutiveCorrect}/${REQUIRED_CONSECUTIVE_TO_CLEAR} 次`,
      intervalDays,
      consecutiveCorrect: rs.consecutiveCorrect,
      overdueDays: 0,
    };
  }

  return {
    tone: 'upcoming',
    shortLabel: `${delta}天后复习 · ${intervalDays}天档 (${rs.consecutiveCorrect}/2)`,
    detailLabel: `下次复习：${nextDate}（${intervalDays} 天间隔），当前进度 ${rs.consecutiveCorrect}/${REQUIRED_CONSECUTIVE_TO_CLEAR}`,
    intervalDays,
    consecutiveCorrect: rs.consecutiveCorrect,
    overdueDays: 0,
  };
}
