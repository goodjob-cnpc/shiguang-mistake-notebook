export type Stage = '小学' | '初中' | '高中';

export type Grade =
  | '一年级'
  | '二年级'
  | '三年级'
  | '四年级'
  | '五年级'
  | '六年级'
  | '初一'
  | '初二'
  | '初三'
  | '高一'
  | '高二'
  | '高三';

export type Gender = 'boy' | 'girl' | 'secret';

export type AccountThemeId = 'ocean' | 'emerald' | 'violet' | 'amber' | 'rose';

export type KnowledgeSystem =
  | '国家课标教材'
  | '小学数学-高思'
  | '初中数理化'
  | '英语 KET/PET'
  | '高中先修';

export type KnowledgeStatus = 'mastered' | 'need_work' | 'unverified';

export type KnowledgeSource = 'mistake_linked' | 'manual' | 'quiz_verified' | 'seed';

export type ErrorDimension = '方法' | '习惯' | '心理' | '审题';

export type Subject = '数学' | '语文' | '英语' | '英语 KET/PET' | '物理' | '化学' | '科学';

export type NavTab = 'mistakes' | 'inbox' | 'sprint' | 'practice' | 'growth';

export type PracticeSubTab = 'print' | 'quiz';

export type NavTabTarget = NavTab | PracticeSubTab;

export interface GradeMeta {
  grade: Grade;
  stage: Stage;
  label: string;
  short: string;
  order: number;
}

export const ALL_GRADES: GradeMeta[] = [
  { grade: '一年级', stage: '小学', label: '小学一年级', short: '小一', order: 1 },
  { grade: '二年级', stage: '小学', label: '小学二年级', short: '小二', order: 2 },
  { grade: '三年级', stage: '小学', label: '小学三年级', short: '小三', order: 3 },
  { grade: '四年级', stage: '小学', label: '小学四年级', short: '小四', order: 4 },
  { grade: '五年级', stage: '小学', label: '小学五年级', short: '小五', order: 5 },
  { grade: '六年级', stage: '小学', label: '小学六年级', short: '小六', order: 6 },
  { grade: '初一', stage: '初中', label: '初一', short: '初一', order: 7 },
  { grade: '初二', stage: '初中', label: '初二', short: '初二', order: 8 },
  { grade: '初三', stage: '初中', label: '初三', short: '初三', order: 9 },
  { grade: '高一', stage: '高中', label: '高一', short: '高一', order: 10 },
  { grade: '高二', stage: '高中', label: '高二', short: '高二', order: 11 },
  { grade: '高三', stage: '高中', label: '高三', short: '高三', order: 12 },
];

export function getGradeMeta(grade: Grade): GradeMeta {
  return ALL_GRADES.find((item) => item.grade === grade) ?? ALL_GRADES[4];
}

export function getStageByGrade(grade: Grade): Stage {
  return getGradeMeta(grade).stage;
}

export function formatGradeDisplay(grade: Grade): string {
  return getGradeMeta(grade).label;
}

export interface AuthUser {
  id: string;
  username: string;
  role: 'owner' | 'member';
  displayName: string;
  wechatBound?: boolean;
  feishuBound?: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  nickname: string;
  gender: Gender;
  school: string;
  currentGrade: Grade;
  stage: Stage;
  motto: string;
  advancedTopics: string[];
  stars: number;
  /** 账号视觉主题色（用于多用户尤其是同年级账号强区分） */
  themeId?: AccountThemeId;
}

export interface KnowledgeNode {
  id: string;
  system: KnowledgeSystem;
  grade: Grade;
  subject: Subject;
  module: string;
  name: string;
  isExtension?: boolean;
  status: KnowledgeStatus;
  source: KnowledgeSource;
  updatedAt: string;
}

export interface MistakeVariant {
  type: '同源换数' | '逆向题' | '拔高题';
  question: string;
  answer: string;
  analysis: string;
}

export interface MistakeReviewState {
  /** 复习间隔档位：0 -> 1天，1 -> 3天，2 -> 7天，3 -> 15天 */
  intervalStep: 0 | 1 | 2 | 3;
  /** 连续独立做对次数（>= 2 即核销 Cleared） */
  consecutiveCorrect: number;
  /** 下次计划复习日期 YYYY-MM-DD */
  nextReviewDate: string | null;
  /** 最近一次复习日期 YYYY-MM-DD */
  lastReviewedAt?: string;
  /** 正式核销日期 YYYY-MM-DD */
  clearedAt?: string;
  /** 累计复习次数 */
  totalReviews: number;
  /** 历史存量错题自动入队标记 */
  autoEnqueued?: boolean;
}

export interface Mistake {
  id: string;
  grade: Grade;
  stage: Stage;
  subject: Subject;
  isAdvanced: boolean;
  knowledgeNodeId: string | null;
  errorDimension: ErrorDimension;
  errorTag: string;
  source: string;
  questionText: string;
  diagramType?: 'trapezoid' | 'optics';
  diagramUrl?: string;
  originalImageUrl?: string;
  wrongAnswer: string;
  correctAnswer: string;
  solutionSteps: string[];
  mnemonic: string;
  variants: MistakeVariant[];
  gradingSource?: 'auto_graded' | 'recheck_confirmed' | 'recheck_missed_error';
  gradingNote?: string;
  status: 'pending' | 'mastered';
  createdAt: string;
  updatedAt?: string;
  /** 1/3/7/15 天核销间隔队列状态 */
  reviewState?: MistakeReviewState;
  /** 收集箱先归档后补标标记 */
  needsTagging?: boolean;
  taggingReason?: string;
  /** 1~3 条具体易错点排查 */
  pitfalls?: string[];
}

export type PaperGradingStatus = 'ungraded_auto_graded' | 'graded_rechecked' | 'mixed';

export interface PaperGradingQuestion {
  questionNo: string;
  studentAnswer: string;
  correctAnswer: string;
  originalMark?: 'correct' | 'wrong' | 'unmarked';
  aiVerdict: 'correct' | 'wrong' | 'uncertain';
  discrepancy?: 'missed_error' | 'false_wrong' | 'none';
  briefReason?: string;
}

export interface PaperGradingAudit {
  itemIndex: number;
  paperTitle: string;
  subject: Subject;
  gradingStatus: PaperGradingStatus;
  totalChecked: number;
  correctCount: number;
  wrongCount: number;
  discrepancyCount: number;
  summary: string;
  questions: PaperGradingQuestion[];
}

export interface Reflection {
  id: string;
  grade: Grade;
  subject: Subject | '通用';
  content: string;
  linkedDimension: ErrorDimension;
  createdAt: string;
}

export interface QuizRecord {
  id: string;
  targetGrade: Grade;
  subject: Subject;
  score: number;
  masteredNodeIds: string[];
  wrongQuestionIds: string[];
  summary: string;
  createdAt: string;
}

export type QuizQuestionType = 'choice' | 'fill' | 'self_eval';

export type QuizStrategy = 'unverified' | 'need_work' | 'comprehensive';

export interface QuizQuestion {
  id: string;
  type: QuizQuestionType;
  grade: Grade;
  subject: Subject;
  knowledgeNodeId: string | null;
  knowledgeNodeName: string;
  questionText: string;
  options?: string[];
  answer: string;
  acceptableAnswers?: string[];
  analysis: string;
  mnemonic: string;
}

export interface QuizNodeReport {
  knowledgeNodeId: string | null;
  nodeName: string;
  correct: number;
  total: number;
  rate: number;
}

export type InboxSourceChannel =
  | 'camera'
  | 'upload'
  | 'paste'
  | 'voice'
  | 'text'
  | 'wechat_agent'
  | 'feishu_bot'
  | 'quick_capture'
  | 'ima';

export type InboxItemKind =
  | 'photo'
  | 'screenshot'
  | 'pdf'
  | 'audio'
  | 'voice'
  | 'text';

export interface InboxItem {
  id: string;
  kind: InboxItemKind;
  sourceChannel: InboxSourceChannel;
  sourceLabel: string;
  content: string;
  imageDataUrl?: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  createdAt: string;
}

export type AIEngineUsed = 'gemini' | 'openai' | 'local';

export interface GeminiEngineConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface OpenAIEngineConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface OrganizeReport {
  engineUsed: AIEngineUsed;
  modelName: string;
  fallbackReason?: string;
  gradingAudits: PaperGradingAudit[];
  mistakes: Mistake[];
  reflections: Reflection[];
}

export interface AIConfig {
  gemini: GeminiEngineConfig;
  openai: OpenAIEngineConfig;
  enableLocalFallback: boolean;
  webhookToken: string;
  cloudSessionToken?: string;
  cloudSessionExpiresAt?: number;
  syncEndpointUrl: string;
  autoPullWeChat: boolean;
  autoOrganize?: boolean;
}

export interface TimelineStageInfo {
  grade: Grade;
  stage: Stage;
  short: string;
  title: string;
  icon: string;
  milestoneSummary: string;
  conqueredHighlight: string;
  habitImproved: string;
  sampleQuote: string;
  advanceKeyword?: string;
}

export type ExamFrequency = 'high' | 'medium' | 'low';

export type SprintTerm = '上学期' | '下学期';

export type SprintPointMastery = 'unreviewed' | 'mastered' | 'fuzzy' | 'weak';

export type SprintDiagnosticLight = 'green' | 'yellow' | 'red';

export type SprintDiagnosticTier = '概念辨析' | '典型应用' | '易错陷阱';

export interface SprintDiagnosticQuestion extends SprintPracticeQuestion {
  topicId: string;
  topicTitle: string;
  section: string;
  tier: SprintDiagnosticTier;
}

export interface SprintDiagnosticTopicResult {
  topicId: string;
  topicTitle: string;
  section: string;
  linkedNodeId?: string | null;
  correctCount: number;
  totalCount: number;
  uncertainCount: number;
  light: SprintDiagnosticLight;
  mastery: SprintPointMastery;
}

export interface SprintDiagnosticReport {
  id: string;
  guideId: string;
  createdAt: string;
  engineUsed: AIEngineUsed;
  fallbackReason?: string;
  topicIds: string[];
  questions: SprintDiagnosticQuestion[];
  answers: Record<string, string>;
  uncertainIds: string[];
  topicResults: SprintDiagnosticTopicResult[];
  totalQuestions: number;
  correctCount: number;
  uncertainCount: number;
  summary: string;
}

export type SprintQuickSheetItemType = '口答' | '默写' | '填空' | '选择' | '判断' | '速算';

export interface SprintQuickSheetItem {
  id: string;
  type: SprintQuickSheetItemType;
  prompt: string;
  options?: string[];
  answer: string;
  tip?: string;
  estMinutes: number;
  sourceTopicTitle?: string;
  selfRating?: 'passed' | 'fuzzy';
}

export interface SprintQuickSheet {
  id: string;
  guideId: string;
  unitLabel: string;
  title: string;
  subject: Subject;
  grade: Grade;
  term: SprintTerm;
  excludedEssay: boolean;
  estimatedMinutes: number;
  items: SprintQuickSheetItem[];
  engineUsed: AIEngineUsed;
  fallbackReason?: string;
  createdAt: string;
}

export type DictationMode = 'pinyin_to_word' | 'word_to_pinyin' | 'cn_to_en';

export type DictationVerdict = 'ungraded' | 'correct' | 'wrong' | 'uncertain';

export interface SprintDictationEntry {
  id: string;
  unit: string;
  prompt: string;
  answer: string;
  highlightChar?: string;
  hint?: string;
  pitfallTip?: string;
  studentWritten?: string;
  verdict: DictationVerdict;
  errorNote?: string;
}

export interface SprintDictationSheet {
  id: string;
  guideId: string;
  title: string;
  subject: Subject;
  grade: Grade;
  term: SprintTerm;
  mode: DictationMode;
  unitLabel: string;
  round: number;
  sourceSheetId?: string;
  entries: SprintDictationEntry[];
  engineUsed: AIEngineUsed;
  fallbackReason?: string;
  createdAt: string;
  gradedAt?: string;
}

export interface SprintPracticeQuestion {
  id: string;
  question: string;
  options?: string[];
  answer: string;
  analysis: string;
  pitfallTip?: string;
}

export interface SprintEssayMaterial {
  theme: string;
  angle: string;
  example: string;
}

export interface SprintTopicDeepDive {
  topicKey: string;
  conceptExplain: string;
  examPatterns: string[];
  pitfalls: string[];
  mnemonic: string;
  essayMaterials?: SprintEssayMaterial[];
  questions: SprintPracticeQuestion[];
  engineUsed: AIEngineUsed;
  generatedAt: string;
  fallbackReason?: string;
}

export interface SprintKnowledgeItem {
  id: string;
  section: string;
  title: string;
  frequency: ExamFrequency;
  summary: string;
  examTypes: string[];
  pitfalls: string[];
  /** 语文古诗文/阅读要素/作文素材等附加记忆卡片 */
  extraLabel?: string;
  extraContent?: string;
  mastery: SprintPointMastery;
  linkedNodeId?: string | null;
  deepDive?: SprintTopicDeepDive;
}

export interface SprintGuide {
  id: string;
  grade: Grade;
  term: SprintTerm;
  subject: Subject;
  edition: string;
  region: string;
  title: string;
  overview: string;
  sections: string[];
  items: SprintKnowledgeItem[];
  diagnosticReports?: SprintDiagnosticReport[];
  quickSheets?: SprintQuickSheet[];
  dictationSheets?: SprintDictationSheet[];
  engineUsed: AIEngineUsed;
  fallbackReason?: string;
  createdAt: string;
  updatedAt: string;
}
