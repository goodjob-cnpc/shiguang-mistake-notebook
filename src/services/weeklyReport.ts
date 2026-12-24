import type {
  ErrorDimension,
  KnowledgeNode,
  Mistake,
  QuizRecord,
  Reflection,
  Subject,
  UserProfile,
} from '../types/schema.ts';
import { formatGradeDisplay } from '../types/schema.ts';
import {
  addDaysIso,
  ensureReviewState,
  getLocalTodayIso,
  getReviewQueueStats,
  isMistakeCleared,
  isValidIsoDate,
} from './reviewQueue.ts';

export type WeeklyReportPeriodDays = 7 | 14 | 30;

export interface WeeklySubjectStat {
  subject: Subject;
  periodNewCount: number;
  totalCount: number;
  pendingCount: number;
  clearedCount: number;
}

export interface WeeklyDimensionStat {
  dimension: ErrorDimension;
  label: string;
  periodNewCount: number;
  pendingCount: number;
  totalCount: number;
  isHotspot: boolean;
  discipline: string;
}

export interface WeeklyWeakNode {
  nodeId: string;
  name: string;
  subject: Subject;
  pendingMistakeCount: number;
  source: 'knowledge_map' | 'mistake_linked';
}

export interface WeeklyReportData {
  periodDays: WeeklyReportPeriodDays;
  periodLabel: string;
  startDate: string;
  endDate: string;
  studentName: string;
  nickname: string;
  gradeLabel: string;
  school: string;
  stars: number;
  totalMistakes: number;
  totalCleared: number;
  overallClearRate: number;
  periodNewMistakes: number;
  periodClearedMistakes: number;
  periodReviewedMistakes: number;
  dueTodayCount: number;
  streakOneCount: number;
  needsTaggingCount: number;
  periodQuizCount: number;
  periodQuizAvgScore: number | null;
  periodReflectionsCount: number;
  featuredReflections: Reflection[];
  subjectStats: WeeklySubjectStat[];
  dimensionStats: WeeklyDimensionStat[];
  hotspotDimensions: WeeklyDimensionStat[];
  weakNodes: WeeklyWeakNode[];
  parentActionItems: string[];
}

const DIMENSION_META: Array<{
  dimension: ErrorDimension;
  label: string;
  discipline: string;
}> = [
  {
    dimension: '审题',
    label: '审题类',
    discipline: '动笔前用笔尖圈出“每/共/单位/条件”，再下笔列式。',
  },
  {
    dimension: '方法',
    label: '方法类',
    discipline: '先辨模型特征与适用条件，再套公式或规律作图。',
  },
  {
    dimension: '习惯',
    label: '习惯类',
    discipline: '行程与几何必画草图，去括号对齐书写、不跳步。',
  },
  {
    dimension: '心理',
    label: '心理类',
    discipline: '用回代检验代替直觉涂改，没有依据绝不乱改答案。',
  },
];

const PERIOD_LABELS: Record<WeeklyReportPeriodDays, string> = {
  7: '近 7 天（本周）',
  14: '近 14 天（两周）',
  30: '近 30 天（本月）',
};

function isInRange(dateIso: string | undefined, startDate: string, endDate: string): boolean {
  if (!isValidIsoDate(dateIso)) return false;
  return dateIso >= startDate && dateIso <= endDate;
}

export interface BuildWeeklyReportInput {
  userProfile: Pick<UserProfile, 'name' | 'nickname' | 'currentGrade' | 'school' | 'stars'>;
  mistakes: Mistake[];
  reflections: Reflection[];
  quizRecords: QuizRecord[];
  knowledgeNodes: KnowledgeNode[];
  periodDays?: WeeklyReportPeriodDays;
  today?: string;
}

export function buildWeeklyParentReport(input: BuildWeeklyReportInput): WeeklyReportData {
  const periodDays: WeeklyReportPeriodDays = input.periodDays ?? 7;
  const endDate = isValidIsoDate(input.today) ? input.today : getLocalTodayIso();
  const startDate = addDaysIso(endDate, -(periodDays - 1));
  const periodLabel = PERIOD_LABELS[periodDays] ?? `近 ${periodDays} 天`;

  const queueStats = getReviewQueueStats(input.mistakes, endDate);
  const overallClearRate =
    queueStats.total > 0 ? Math.round((queueStats.clearedCount / queueStats.total) * 100) : 0;

  let periodNewMistakes = 0;
  let periodClearedMistakes = 0;
  let periodReviewedMistakes = 0;
  let needsTaggingCount = 0;

  const subjectMap = new Map<Subject, WeeklySubjectStat>();
  const dimMap = new Map<ErrorDimension, { periodNew: number; pending: number; total: number }>();
  for (const meta of DIMENSION_META) {
    dimMap.set(meta.dimension, { periodNew: 0, pending: 0, total: 0 });
  }
  const pendingNodeMistakeCounts = new Map<string, number>();

  for (const m of input.mistakes) {
    const rs = ensureReviewState(m, endDate);
    const cleared = isMistakeCleared(m);
    const isNewInPeriod = isInRange(m.createdAt, startDate, endDate);
    const clearedDate = rs.clearedAt ?? m.updatedAt ?? m.createdAt;
    const isClearedInPeriod = cleared && isInRange(clearedDate, startDate, endDate);
    const isReviewedInPeriod = isInRange(rs.lastReviewedAt, startDate, endDate);

    if (isNewInPeriod) periodNewMistakes += 1;
    if (isClearedInPeriod) periodClearedMistakes += 1;
    if (isReviewedInPeriod) periodReviewedMistakes += 1;
    if (m.needsTagging) needsTaggingCount += 1;

    const existingSub = subjectMap.get(m.subject) ?? {
      subject: m.subject,
      periodNewCount: 0,
      totalCount: 0,
      pendingCount: 0,
      clearedCount: 0,
    };
    existingSub.totalCount += 1;
    if (isNewInPeriod) existingSub.periodNewCount += 1;
    if (cleared) existingSub.clearedCount += 1;
    else existingSub.pendingCount += 1;
    subjectMap.set(m.subject, existingSub);

    const dimEntry = dimMap.get(m.errorDimension);
    if (dimEntry) {
      dimEntry.total += 1;
      if (isNewInPeriod) dimEntry.periodNew += 1;
      if (!cleared) dimEntry.pending += 1;
    }

    if (!cleared && m.knowledgeNodeId) {
      pendingNodeMistakeCounts.set(
        m.knowledgeNodeId,
        (pendingNodeMistakeCounts.get(m.knowledgeNodeId) ?? 0) + 1,
      );
    }
  }

  const subjectStats = Array.from(subjectMap.values()).sort((a, b) => {
    if (b.periodNewCount !== a.periodNewCount) return b.periodNewCount - a.periodNewCount;
    if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount;
    return b.totalCount - a.totalCount;
  });

  const maxDimScore = Math.max(
    ...DIMENSION_META.map((meta) => {
      const entry = dimMap.get(meta.dimension)!;
      return entry.pending > 0 ? entry.pending : entry.periodNew;
    }),
    0,
  );
  const usePendingForHotspot = DIMENSION_META.some(
    (meta) => (dimMap.get(meta.dimension)?.pending ?? 0) > 0,
  );

  const dimensionStats: WeeklyDimensionStat[] = DIMENSION_META.map((meta) => {
    const entry = dimMap.get(meta.dimension)!;
    const score = usePendingForHotspot ? entry.pending : entry.periodNew;
    return {
      dimension: meta.dimension,
      label: meta.label,
      periodNewCount: entry.periodNew,
      pendingCount: entry.pending,
      totalCount: entry.total,
      isHotspot: maxDimScore > 0 && score === maxDimScore,
      discipline: meta.discipline,
    };
  });

  const hotspotDimensions = dimensionStats
    .filter((d) => d.isHotspot)
    .sort((a, b) => b.pendingCount - a.pendingCount);

  const nodeLookup = new Map<string, KnowledgeNode>();
  for (const node of input.knowledgeNodes) {
    nodeLookup.set(node.id, node);
  }

  const weakNodeMap = new Map<string, WeeklyWeakNode>();
  for (const node of input.knowledgeNodes) {
    if (node.status === 'need_work') {
      weakNodeMap.set(node.id, {
        nodeId: node.id,
        name: node.name,
        subject: node.subject,
        pendingMistakeCount: pendingNodeMistakeCounts.get(node.id) ?? 0,
        source: 'knowledge_map',
      });
    }
  }
  for (const [nodeId, count] of pendingNodeMistakeCounts.entries()) {
    if (!weakNodeMap.has(nodeId)) {
      const lookedUp = nodeLookup.get(nodeId);
      weakNodeMap.set(nodeId, {
        nodeId,
        name: lookedUp?.name ?? nodeId,
        subject: lookedUp?.subject ?? '数学',
        pendingMistakeCount: count,
        source: 'mistake_linked',
      });
    }
  }

  const weakNodes = Array.from(weakNodeMap.values())
    .sort((a, b) => {
      if (b.pendingMistakeCount !== a.pendingMistakeCount) {
        return b.pendingMistakeCount - a.pendingMistakeCount;
      }
      return a.name.localeCompare(b.name, 'zh-CN');
    })
    .slice(0, 5);

  const periodQuizzes = input.quizRecords.filter((q) => isInRange(q.createdAt, startDate, endDate));
  const periodQuizCount = periodQuizzes.length;
  const periodQuizAvgScore =
    periodQuizCount > 0
      ? Math.round(periodQuizzes.reduce((acc, q) => acc + Number(q.score || 0), 0) / periodQuizCount)
      : null;

  const periodReflections = input.reflections
    .filter((r) => isInRange(r.createdAt, startDate, endDate))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const fallbackReflections = [...input.reflections].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || ''),
  );
  const featuredReflections = (periodReflections.length > 0 ? periodReflections : fallbackReflections).slice(
    0,
    3,
  );

  const parentActionItems: string[] = [];
  if (queueStats.dueTodayCount > 0) {
    parentActionItems.push(
      `今日有 ${queueStats.dueTodayCount} 道到期错题，建议用「一键生成今日复习卷」或在线闯关完成首轮核销。`,
    );
  }
  if (queueStats.streakOneCount > 0) {
    parentActionItems.push(
      `有 ${queueStats.streakOneCount} 道题已连续做对 1 次（1/2），再独立做对 1 次即可正式核销，鼓励孩子优先拿下！`,
    );
  }
  if (hotspotDimensions.length > 0) {
    const primary = hotspotDimensions[0];
    parentActionItems.push(
      `本周期高频错因集中在「${primary.label}」（待攻克 ${primary.pendingCount} 题），陪练时请提醒：${primary.discipline}`,
    );
  }
  if (weakNodes.length > 0) {
    const topNames = weakNodes
      .slice(0, 2)
      .map((n) => `「${n.name}」`)
      .join('、');
    parentActionItems.push(`优先围绕薄弱考点 ${topNames} 做 5~10 分钟同源变式题或 AI 闯关检验。`);
  }
  if (needsTaggingCount > 0) {
    parentActionItems.push(
      `错题库还有 ${needsTaggingCount} 条「待补标」记录，可在错题页点开「待补标批量处理」快速归类。`,
    );
  }
  if (parentActionItems.length === 0) {
    parentActionItems.push(
      queueStats.total === 0
        ? '本周期暂无新增错题，建议周末做一次 5 题小测或拍一张近期练习卷开启科学复盘节奏。'
        : '当前所有错题已核销且无到期任务！建议表扬孩子的坚持，并开启下一阶段 AI 闯关拓展。',
    );
  }

  return {
    periodDays,
    periodLabel,
    startDate,
    endDate,
    studentName: input.userProfile.name || '小探险家',
    nickname: input.userProfile.nickname || '小探险家',
    gradeLabel: formatGradeDisplay(input.userProfile.currentGrade),
    school: input.userProfile.school || '',
    stars: Number(input.userProfile.stars || 0),
    totalMistakes: queueStats.total,
    totalCleared: queueStats.clearedCount,
    overallClearRate,
    periodNewMistakes,
    periodClearedMistakes,
    periodReviewedMistakes,
    dueTodayCount: queueStats.dueTodayCount,
    streakOneCount: queueStats.streakOneCount,
    needsTaggingCount,
    periodQuizCount,
    periodQuizAvgScore,
    periodReflectionsCount: periodReflections.length,
    featuredReflections,
    subjectStats,
    dimensionStats,
    hotspotDimensions,
    weakNodes,
    parentActionItems: parentActionItems.slice(0, 5),
  };
}

export function formatWeeklyReportTitle(report: WeeklyReportData): string {
  return `拾光家长周报 · ${report.studentName}（${report.gradeLabel}）｜${report.startDate} ~ ${report.endDate}`;
}

export function formatWeeklyReportText(report: WeeklyReportData): string {
  const lines: string[] = [];
  lines.push(`统计周期：${report.periodLabel}（${report.startDate} ~ ${report.endDate}）`);
  lines.push(`当前智慧星：${report.stars} 颗`);
  lines.push('');

  lines.push('【一、核心进度总览】');
  lines.push(`• 本周期新增错题：${report.periodNewMistakes} 题`);
  lines.push(`• 本周期核销（Cleared）：${report.periodClearedMistakes} 题（累计复盘 ${report.periodReviewedMistakes} 题）`);
  lines.push(`• 累计核销率：${report.overallClearRate}%（已核销 ${report.totalCleared} / ${report.totalMistakes} 题）`);
  lines.push(`• 今日待复习：${report.dueTodayCount} 题（其中 ${report.streakOneCount} 题已达 1/2 冲刺核销）`);
  if (report.periodQuizCount > 0 && report.periodQuizAvgScore !== null) {
    lines.push(`• AI 闯关检验：${report.periodQuizCount} 次，平均得分 ${report.periodQuizAvgScore} 分`);
  } else {
    lines.push('• AI 闯关检验：本周期暂未进行');
  }
  lines.push('');

  if (report.subjectStats.length > 0) {
    lines.push('【二、分学科错题分布】');
    for (const s of report.subjectStats) {
      lines.push(
        `• ${s.subject}：本周期新增 ${s.periodNewCount} 题｜待攻克 ${s.pendingCount} 题｜已核销 ${s.clearedCount} 题`,
      );
    }
    lines.push('');
  }

  lines.push('【三、四维错因透视】');
  for (const d of report.dimensionStats) {
    const hotspotMark = d.isHotspot ? ' [高频]' : '';
    lines.push(
      `• ${d.label}${hotspotMark}：本周期新增 ${d.periodNewCount} 题｜待攻克 ${d.pendingCount} 题`,
    );
  }
  lines.push('');

  if (report.weakNodes.length > 0) {
    lines.push('【四、待攻克薄弱知识点】');
    for (const n of report.weakNodes) {
      lines.push(`• ${n.subject} · ${n.name}（待复习 ${n.pendingMistakeCount} 题）`);
    }
    lines.push('');
  }

  lines.push('【五、陪学行动清单】');
  report.parentActionItems.forEach((item, idx) => {
    lines.push(`${idx + 1}. ${item}`);
  });

  if (report.featuredReflections.length > 0) {
    lines.push('');
    lines.push('【六、同期学习杂说精选】');
    for (const r of report.featuredReflections) {
      lines.push(`• [${r.createdAt}] ${r.content}`);
    }
  }

  lines.push('');
  lines.push('—— 来自拾光 · 全学段冒险成长错题本');
  return lines.join('\n');
}
