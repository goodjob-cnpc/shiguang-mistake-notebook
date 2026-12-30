import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  CLEAN_KNOWLEDGE_NODES,
  DEFAULT_PROFILE,
  SEED_KNOWLEDGE_NODES,
  SEED_MISTAKES,
  SEED_REFLECTIONS,
} from '../data/seed';
import { DEFAULT_SYNC_ENDPOINT_URL } from '../services/aiEngine';
import type { CloudWorkspacePayload } from '../services/authCloudApi';
import {
  createInitialReviewState,
  markMistakeClearedManually,
  recordMistakeReview,
  restoreClearedMistake,
} from '../services/reviewQueue';
import { MAX_SAVED_DICTATION_SHEETS } from '../services/dictationEngine';
import {
  MAX_SAVED_DIAGNOSTIC_REPORTS,
  MAX_SAVED_QUICK_SHEETS,
  matchKnowledgeNodeForSprintItem,
} from '../services/sprintEngine';
import {
  getStageByGrade,
  type AIConfig,
  type AuthUser,
  type DictationVerdict,
  type ErrorDimension,
  type Grade,
  type InboxItem,
  type KnowledgeNode,
  type KnowledgeSource,
  type KnowledgeStatus,
  type KnowledgeSystem,
  type Mistake,
  type NavTab,
  type NavTabTarget,
  type OrganizeReport,
  type PracticeSubTab,
  type QuizRecord,
  type Reflection,
  type SprintDiagnosticReport,
  type SprintDictationSheet,
  type SprintGuide,
  type SprintPointMastery,
  type SprintQuickSheet,
  type SprintTopicDeepDive,
  type Subject,
  type UserProfile,
} from '../types/schema';

export type ToastTone = 'success' | 'info' | 'warning' | 'danger';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

export interface MistakeFilters {
  grade: Grade | '全部';
  subject: string;
  knowledgeNodeId: string | null;
  dimension: ErrorDimension | '全部';
  status: '全部' | 'due_today' | 'pending' | 'mastered' | 'needs_tagging';
  keyword: string;
}

export interface PendingPrintLaunch {
  title: string;
  mistakeIds: string[];
  autoStartQuiz: boolean;
}

export interface MistakeTagPatch {
  grade?: Grade;
  subject?: Subject;
  errorDimension?: ErrorDimension;
  errorTag?: string;
  knowledgeNodeId?: string | null;
  correctAnswer?: string;
  questionText?: string;
}

export interface QuizTarget {
  knowledgeNodeId: string;
  nodeName: string;
  system: KnowledgeSystem;
  grade: Grade;
  subject: Subject;
  module: string;
}

const SEED_MISTAKE_ID_SET = new Set(SEED_MISTAKES.map((m) => m.id));

export const DEFAULT_MISTAKE_FILTERS: MistakeFilters = {
  grade: '全部',
  subject: '全部',
  knowledgeNodeId: null,
  dimension: '全部',
  status: '全部',
  keyword: '',
};

function generateToken(): string {
  return `sg_${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;
}

export const DEFAULT_AI_CONFIG: AIConfig = {
  gemini: {
    enabled: true,
    apiKey: '',
    model: 'gemini-3.5-flash-lite',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  openai: {
    enabled: true,
    apiKey: '',
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
  },
  enableLocalFallback: true,
  webhookToken: '',
  cloudSessionToken: '',
  cloudSessionExpiresAt: 0,
  syncEndpointUrl: DEFAULT_SYNC_ENDPOINT_URL,
  autoPullWeChat: true,
  autoOrganize: true,
};

interface PersistedSlice {
  authUser: AuthUser | null;
  authToken: string;
  authExpiresAt: number;
  userProfile: UserProfile;
  knowledgeNodes: KnowledgeNode[];
  mistakes: Mistake[];
  reflections: Reflection[];
  quizRecords: QuizRecord[];
  inboxItems: InboxItem[];
  selectedPrintMistakeIds: string[];
  sprintGuides: SprintGuide[];
  aiConfig: AIConfig;
}

interface AppState extends PersistedSlice {
  // 非持久化 UI 状态
  activeTab: NavTab;
  practiceSubTab: PracticeSubTab;
  selectedTimelineGrade: Grade;
  selectedKnowledgeSystem: KnowledgeSystem;
  mistakeFilters: MistakeFilters;
  pendingQuizTarget: QuizTarget | null;
  pendingPrintLaunch: PendingPrintLaunch | null;
  isProfileModalOpen: boolean;
  isSecurityModalOpen: boolean;
  isAISettingsOpen: boolean;
  isMobileDrawerOpen: boolean;
  autoSyncStage: 'idle' | 'pulling' | 'organizing';
  autoSyncMessage: string | null;
  cloudGeminiConfigured: boolean;
  cloudWorkspaceLoaded: boolean;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  cloudWorkspaceVersion: number;
  lastOrganizeReport: OrganizeReport | null;
  toasts: ToastItem[];

  // Actions
  setAuthSession: (user: AuthUser, token: string, expiresAt: number) => void;
  setCloudSyncStatus: (status: 'idle' | 'syncing' | 'synced' | 'error') => void;
  setCloudWorkspaceVersion: (version: number) => void;
  setCloudWorkspaceLoaded: (loaded: boolean) => void;
  hydrateFromCloudWorkspace: (payload: CloudWorkspacePayload) => void;
  logoutAccount: (silent?: boolean) => void;
  setActiveTab: (tab: NavTabTarget) => void;
  setPracticeSubTab: (sub: PracticeSubTab) => void;
  setSelectedTimelineGrade: (grade: Grade) => void;
  setSelectedKnowledgeSystem: (system: KnowledgeSystem) => void;
  setKnowledgeNodeStatus: (
    nodeId: string,
    status: KnowledgeStatus,
    source?: KnowledgeSource,
    alsoClearLinkedMistakes?: boolean,
  ) => void;
  drillDownToMistakes: (partial: Partial<MistakeFilters>, reasonLabel?: string) => void;
  setMistakeFilter: (partial: Partial<MistakeFilters>) => void;
  resetMistakeFilters: () => void;
  toggleMistakeStatus: (mistakeId: string) => void;
  recordMistakeReviewResult: (
    mistakeId: string,
    isCorrect: boolean,
    options?: { silentToast?: boolean },
  ) => { newlyCleared: boolean; intervalDays: number; consecutiveCorrect: number } | null;
  updateMistakeTags: (mistakeId: string, patch: MistakeTagPatch) => void;
  batchUpdateMistakeTags: (mistakeIds: string[], patch: MistakeTagPatch) => void;
  deleteMistake: (mistakeId: string) => void;
  togglePrintMistake: (mistakeId: string) => void;
  setSelectedPrintMistakeIds: (ids: string[]) => void;
  launchReviewPaperFromDue: (mistakeIds: string[], autoStartQuiz: boolean) => void;
  clearPendingPrintLaunch: () => void;
  launchQuizForKnowledgeNode: (node: KnowledgeNode) => void;
  clearPendingQuizTarget: () => void;
  openProfileModal: () => void;
  closeProfileModal: () => void;
  openSecurityModal: () => void;
  closeSecurityModal: () => void;
  openAISettings: () => void;
  closeAISettings: () => void;
  updateAIConfig: (partial: Partial<AIConfig>) => void;
  clearCloudSession: () => void;
  regenerateWebhookToken: () => void;
  addInboxItem: (item: InboxItem) => void;
  addInboxItems: (items: InboxItem[]) => number;
  removeInboxItem: (id: string) => void;
  clearInbox: () => void;
  commitOrganizedResults: (
    newMistakes: Mistake[],
    newReflections: Reflection[],
    processedIds: string[],
  ) => void;
  commitQuizResult: (
    record: QuizRecord,
    masteredNodeIds: string[],
    wrongNodeIds: string[],
    earnedStars: number,
  ) => void;
  importQuizWrongsToMistakes: (newMistakes: Mistake[]) => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setAutoSyncState: (
    stage: 'idle' | 'pulling' | 'organizing',
    message?: string | null,
  ) => void;
  setCloudGeminiConfigured: (val: boolean) => void;
  setLastOrganizeReport: (report: OrganizeReport | null) => void;
  updateProfile: (partial: Partial<Omit<UserProfile, 'id' | 'stage'>>) => void;
  pushToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: string) => void;
  clearBusinessData: () => void;
  upsertSprintGuide: (guide: SprintGuide) => void;
  deleteSprintGuide: (guideId: string) => void;
  setSprintItemMastery: (
    guideId: string,
    itemId: string,
    mastery: SprintPointMastery,
  ) => void;
  saveSprintTopicDeepDive: (
    guideId: string,
    itemId: string,
    deepDive: SprintTopicDeepDive,
  ) => void;
  saveSprintDiagnosticReport: (
    guideId: string,
    report: SprintDiagnosticReport,
  ) => void;
  saveSprintQuickSheet: (guideId: string, sheet: SprintQuickSheet) => void;
  rateSprintQuickSheetItem: (
    guideId: string,
    sheetId: string,
    itemId: string,
    rating: 'passed' | 'fuzzy',
  ) => void;
  saveSprintDictationSheet: (
    guideId: string,
    sheet: SprintDictationSheet,
  ) => void;
  deleteSprintDictationSheet: (guideId: string, sheetId: string) => void;
  updateDictationEntryVerdict: (
    guideId: string,
    sheetId: string,
    entryId: string,
    patch: { verdict?: DictationVerdict; studentWritten?: string; errorNote?: string },
  ) => void;
  addMistakeFromSprintPractice: (mistake: Mistake) => void;
  addMistakesBatchFromSprint: (mistakes: Mistake[]) => number;
  loadDemoData: () => void;
  resetDemoData: () => void;
}

const INITIAL_PERSISTED: PersistedSlice = {
  authUser: null,
  authToken: '',
  authExpiresAt: 0,
  userProfile: DEFAULT_PROFILE,
  knowledgeNodes: CLEAN_KNOWLEDGE_NODES,
  mistakes: [],
  reflections: [],
  quizRecords: [],
  inboxItems: [],
  selectedPrintMistakeIds: [],
  sprintGuides: [],
  aiConfig: DEFAULT_AI_CONFIG,
};

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      ...INITIAL_PERSISTED,
      activeTab: 'mistakes',
      practiceSubTab: 'print',
      selectedTimelineGrade: DEFAULT_PROFILE.currentGrade,
      selectedKnowledgeSystem: '小学数学-高思',
      mistakeFilters: { ...DEFAULT_MISTAKE_FILTERS },
      pendingQuizTarget: null,
      pendingPrintLaunch: null,
      isProfileModalOpen: false,
      isSecurityModalOpen: false,
      isAISettingsOpen: false,
      isMobileDrawerOpen: false,
      autoSyncStage: 'idle',
      autoSyncMessage: null,
      cloudGeminiConfigured: true,
      cloudWorkspaceLoaded: false,
      cloudSyncStatus: 'idle',
      cloudWorkspaceVersion: 0,
      lastOrganizeReport: null,
      toasts: [],

      setAuthSession: (user, token, expiresAt) => {
        set((state) => ({
          authUser: user,
          authToken: token,
          authExpiresAt: expiresAt,
          cloudWorkspaceLoaded: false,
          cloudSyncStatus: 'idle',
          aiConfig: {
            ...state.aiConfig,
            syncEndpointUrl: state.aiConfig.syncEndpointUrl?.trim() || DEFAULT_SYNC_ENDPOINT_URL,
            cloudSessionToken: token,
            cloudSessionExpiresAt: expiresAt,
            webhookToken: '',
            autoPullWeChat: true,
            autoOrganize: true,
          },
        }));
      },

      setCloudSyncStatus: (status) => set({ cloudSyncStatus: status }),
      setCloudWorkspaceVersion: (version) => set({ cloudWorkspaceVersion: version }),
      setCloudWorkspaceLoaded: (loaded) => set({ cloudWorkspaceLoaded: loaded }),

      hydrateFromCloudWorkspace: (payload) => {
        const overrides = payload.knowledgeNodeOverrides ?? {};
        const mergedNodes = CLEAN_KNOWLEDGE_NODES.map((node) => {
          const ov = overrides[node.id];
          if (!ov) return { ...node };
          return {
            ...node,
            status: ov.status ?? node.status,
            source: ov.source ?? node.source,
            updatedAt: ov.updatedAt ?? node.updatedAt,
          };
        });
        const mergedGrade: Grade = payload.profile?.currentGrade ?? DEFAULT_PROFILE.currentGrade;
        const mergedProfile: UserProfile = {
          ...DEFAULT_PROFILE,
          ...payload.profile,
          currentGrade: mergedGrade,
          stage: getStageByGrade(mergedGrade),
          advancedTopics: Array.isArray(payload.profile?.advancedTopics)
            ? payload.profile.advancedTopics
            : [],
          stars: typeof payload.profile?.stars === 'number' ? payload.profile.stars : 0,
        };
        set({
          userProfile: mergedProfile,
          selectedTimelineGrade: mergedGrade,
          knowledgeNodes: mergedNodes,
          mistakes: Array.isArray(payload.mistakes) ? payload.mistakes : [],
          reflections: Array.isArray(payload.reflections) ? payload.reflections : [],
          quizRecords: Array.isArray(payload.quizRecords) ? payload.quizRecords : [],
          selectedPrintMistakeIds: Array.isArray(payload.selectedPrintMistakeIds)
            ? payload.selectedPrintMistakeIds
            : [],
          sprintGuides: Array.isArray(payload.sprintGuides) ? payload.sprintGuides : [],
          cloudWorkspaceVersion: payload.version ?? 1,
          cloudWorkspaceLoaded: true,
          cloudSyncStatus: 'synced',
          lastOrganizeReport: null,
          mistakeFilters: { ...DEFAULT_MISTAKE_FILTERS },
          pendingQuizTarget: null,
          pendingPrintLaunch: null,
        });
      },

      logoutAccount: (silent = false) => {
        set((state) => ({
          authUser: null,
          authToken: '',
          authExpiresAt: 0,
          cloudWorkspaceLoaded: false,
          cloudSyncStatus: 'idle',
          cloudWorkspaceVersion: 0,
          userProfile: { ...DEFAULT_PROFILE },
          knowledgeNodes: CLEAN_KNOWLEDGE_NODES.map((n) => ({ ...n })),
          mistakes: [],
          reflections: [],
          quizRecords: [],
          inboxItems: [],
          selectedPrintMistakeIds: [],
          sprintGuides: [],
          selectedTimelineGrade: DEFAULT_PROFILE.currentGrade,
          mistakeFilters: { ...DEFAULT_MISTAKE_FILTERS },
          pendingQuizTarget: null,
          pendingPrintLaunch: null,
          isProfileModalOpen: false,
          isSecurityModalOpen: false,
          isAISettingsOpen: false,
          isMobileDrawerOpen: false,
          lastOrganizeReport: null,
          activeTab: 'mistakes',
          practiceSubTab: 'print',
          aiConfig: {
            ...state.aiConfig,
            cloudSessionToken: '',
            cloudSessionExpiresAt: 0,
            webhookToken: '',
          },
        }));
        if (!silent) {
          get().pushToast('已安全退出当前账号', 'info');
        }
      },

      setActiveTab: (tab) => {
        set((state) => {
          if (tab === 'print' || tab === 'quiz') {
            return {
              activeTab: 'practice' as NavTab,
              practiceSubTab: tab,
              isMobileDrawerOpen: false,
            };
          }
          return {
            activeTab: tab,
            isMobileDrawerOpen: false,
            selectedTimelineGrade:
              tab === 'growth'
                ? state.userProfile.currentGrade
                : state.selectedTimelineGrade,
          };
        });
      },

      setPracticeSubTab: (sub) => {
        set({
          practiceSubTab: sub,
          activeTab: 'practice',
          isMobileDrawerOpen: false,
        });
      },

      setSelectedTimelineGrade: (grade) => {
        set({ selectedTimelineGrade: grade });
      },

      setSelectedKnowledgeSystem: (system) => {
        set({ selectedKnowledgeSystem: system });
      },

      setKnowledgeNodeStatus: (
        nodeId,
        status,
        source = 'manual',
        alsoClearLinkedMistakes = false,
      ) => {
        const node = get().knowledgeNodes.find((n) => n.id === nodeId);
        if (!node) return;

        const prevStatus = node.status;
        const today = getTodayIsoDate();
        let starDelta = 0;
        if (prevStatus === 'unverified' && status === 'mastered') {
          starDelta = 5;
        } else if (prevStatus === 'need_work' && status === 'mastered') {
          starDelta = 10;
        }

        let clearedCount = 0;
        set((state) => {
          const nextMistakes = alsoClearLinkedMistakes && status === 'mastered'
            ? state.mistakes.map((m) => {
                if (m.knowledgeNodeId === nodeId && m.status === 'pending') {
                  clearedCount += 1;
                  return { ...m, status: 'mastered' as const };
                }
                return m;
              })
            : state.mistakes;

          return {
            knowledgeNodes: state.knowledgeNodes.map((n) =>
              n.id === nodeId
                ? { ...n, status, source, updatedAt: today }
                : n,
            ),
            mistakes: nextMistakes,
            userProfile:
              starDelta > 0
                ? { ...state.userProfile, stars: state.userProfile.stars + starDelta }
                : state.userProfile,
          };
        });

        if (status === 'mastered') {
          const extra =
            clearedCount > 0 ? `，同步核销 ${clearedCount} 道关联错题` : '';
          const starTip = starDelta > 0 ? `，智慧星 +${starDelta}` : '';
          get().pushToast(`已点亮「${node.name}」${extra}${starTip}！`, 'success');
        } else if (status === 'unverified') {
          get().pushToast(`已将「${node.name}」重置为未验证状态`, 'info');
        } else {
          get().pushToast(`已将「${node.name}」标记为待攻克`, 'warning');
        }
      },

      drillDownToMistakes: (partial, reasonLabel) => {
        set({
          mistakeFilters: {
            ...DEFAULT_MISTAKE_FILTERS,
            ...partial,
          },
          activeTab: 'mistakes',
          isMobileDrawerOpen: false,
        });
        if (reasonLabel) {
          get().pushToast(`已定位到错题筛选：${reasonLabel}`, 'info');
        }
      },

      setMistakeFilter: (partial) => {
        set((state) => ({
          mistakeFilters: {
            ...state.mistakeFilters,
            ...partial,
          },
        }));
      },

      resetMistakeFilters: () => {
        set({ mistakeFilters: { ...DEFAULT_MISTAKE_FILTERS } });
      },

      toggleMistakeStatus: (mistakeId) => {
        const state = get();
        const target = state.mistakes.find((m) => m.id === mistakeId);
        if (!target) return;

        const nextStatus: Mistake['status'] =
          target.status === 'mastered' ? 'pending' : 'mastered';
        const today = getTodayIsoDate();
        const nextMistakes = state.mistakes.map((m) => {
          if (m.id !== mistakeId) return m;
          return nextStatus === 'mastered'
            ? markMistakeClearedManually(m, today)
            : restoreClearedMistake(m, today);
        });

        let linkedNodeUpdated = false;
        let linkedNodeName = '';
        const nodeId = target.knowledgeNodeId;

        const nextNodes = nodeId
          ? state.knowledgeNodes.map((node) => {
              if (node.id !== nodeId) return node;
              linkedNodeName = node.name;
              if (nextStatus === 'mastered') {
                const hasOtherPending = nextMistakes.some(
                  (m) => m.knowledgeNodeId === nodeId && m.status === 'pending',
                );
                if (!hasOtherPending && node.status !== 'mastered') {
                  linkedNodeUpdated = true;
                  return {
                    ...node,
                    status: 'mastered' as const,
                    source: 'mistake_linked' as const,
                    updatedAt: today,
                  };
                }
              } else if (node.status !== 'need_work') {
                linkedNodeUpdated = true;
                return {
                  ...node,
                  status: 'need_work' as const,
                  source: 'mistake_linked' as const,
                  updatedAt: today,
                };
              }
              return node;
            })
          : state.knowledgeNodes;

        const starDelta = nextStatus === 'mastered' ? 10 : 0;
        set({
          mistakes: nextMistakes,
          knowledgeNodes: nextNodes,
          userProfile:
            starDelta > 0
              ? { ...state.userProfile, stars: state.userProfile.stars + starDelta }
              : state.userProfile,
        });

        if (nextStatus === 'mastered') {
          const mapTip = linkedNodeUpdated
            ? `，知识点「${linkedNodeName}」已同步点亮`
            : '';
          get().pushToast(`太棒了！错题已核销（Cleared），智慧星 +10${mapTip}！`, 'success');
        } else {
          const mapTip = linkedNodeUpdated
            ? `，知识点「${linkedNodeName}」已标记为待攻克`
            : '';
          get().pushToast(`已恢复至今日待复习队列（第 1 天档）${mapTip}`, 'info');
        }
      },

      recordMistakeReviewResult: (mistakeId, isCorrect, options) => {
        const state = get();
        const target = state.mistakes.find((m) => m.id === mistakeId);
        if (!target) return null;

        const today = getTodayIsoDate();
        const outcome = recordMistakeReview(target, isCorrect, today);
        const nextMistakes = state.mistakes.map((m) =>
          m.id === mistakeId ? outcome.mistake : m,
        );

        let linkedNodeUpdated = false;
        let linkedNodeName = '';
        const nodeId = target.knowledgeNodeId;
        const nextNodes = nodeId
          ? state.knowledgeNodes.map((node) => {
              if (node.id !== nodeId) return node;
              linkedNodeName = node.name;
              if (outcome.isCleared) {
                const hasOtherPending = nextMistakes.some(
                  (m) => m.knowledgeNodeId === nodeId && m.status === 'pending',
                );
                if (!hasOtherPending && node.status !== 'mastered') {
                  linkedNodeUpdated = true;
                  return {
                    ...node,
                    status: 'mastered' as const,
                    source: 'mistake_linked' as const,
                    updatedAt: today,
                  };
                }
              } else if (!isCorrect && node.status !== 'need_work') {
                linkedNodeUpdated = true;
                return {
                  ...node,
                  status: 'need_work' as const,
                  source: 'mistake_linked' as const,
                  updatedAt: today,
                };
              }
              return node;
            })
          : state.knowledgeNodes;

        const starDelta = isCorrect ? (outcome.newlyCleared ? 10 : 5) : 0;
        set({
          mistakes: nextMistakes,
          knowledgeNodes: nextNodes,
          userProfile:
            starDelta > 0
              ? { ...state.userProfile, stars: state.userProfile.stars + starDelta }
              : state.userProfile,
        });

        if (!options?.silentToast) {
          if (isCorrect) {
            if (outcome.newlyCleared) {
              const mapTip = linkedNodeUpdated
                ? `，知识点「${linkedNodeName}」已同步点亮`
                : '';
              get().pushToast(
                `连续 2 次独立做对！错题正式核销（Cleared），智慧星 +10${mapTip}！`,
                'success',
              );
            } else {
              get().pushToast(
                `独立做对！已推进至 ${outcome.intervalDays} 天间隔（当前 ${outcome.consecutiveCorrect}/2，下次 ${outcome.nextReviewDate}），智慧星 +5`,
                'success',
              );
            }
          } else {
            get().pushToast(
              `答错已重置回第 1 天复习间隔（下次 ${outcome.nextReviewDate}，连对归零），继续加油！`,
              'warning',
            );
          }
        }

        return {
          newlyCleared: outcome.newlyCleared,
          intervalDays: outcome.intervalDays,
          consecutiveCorrect: outcome.consecutiveCorrect,
        };
      },

      updateMistakeTags: (mistakeId, patch) => {
        get().batchUpdateMistakeTags([mistakeId], patch);
      },

      deleteMistake: (mistakeId) => {
        set((state) => ({
          mistakes: state.mistakes.filter((m) => m.id !== mistakeId),
          selectedPrintMistakeIds: state.selectedPrintMistakeIds.filter(
            (id) => id !== mistakeId,
          ),
        }));
        get().pushToast('已从错题本移出该题', 'info');
      },

      batchUpdateMistakeTags: (mistakeIds, patch) => {
        if (mistakeIds.length === 0) return;
        const idSet = new Set(mistakeIds);
        const today = getTodayIsoDate();
        const linkedKpId = patch.knowledgeNodeId;

        set((state) => {
          const nextMistakes = state.mistakes.map((m) => {
            if (!idSet.has(m.id)) return m;
            const nextGrade = patch.grade ?? m.grade;
            const nextSubject = patch.subject ?? m.subject;
            const nextDim = patch.errorDimension ?? m.errorDimension;
            const nextTag = patch.errorTag?.trim() || (m.errorTag === '待补标' ? '已补标巩固' : m.errorTag);
            const nextKp =
              patch.knowledgeNodeId !== undefined ? patch.knowledgeNodeId : m.knowledgeNodeId;
            const nextCorrectAnswer =
              patch.correctAnswer !== undefined && patch.correctAnswer.trim()
                ? patch.correctAnswer.trim()
                : m.correctAnswer;
            const nextQuestionText =
              patch.questionText !== undefined && patch.questionText.trim()
                ? patch.questionText.trim()
                : m.questionText;
            return {
              ...m,
              grade: nextGrade,
              stage: getStageByGrade(nextGrade),
              subject: nextSubject,
              errorDimension: nextDim,
              errorTag: nextTag,
              knowledgeNodeId: nextKp,
              correctAnswer: nextCorrectAnswer,
              questionText: nextQuestionText,
              needsTagging: false,
              taggingReason: undefined,
              updatedAt: today,
            };
          });

          const nextNodes = linkedKpId
            ? state.knowledgeNodes.map((n) =>
                n.id === linkedKpId && n.status === 'unverified'
                  ? {
                      ...n,
                      status: 'need_work' as const,
                      source: 'mistake_linked' as const,
                      updatedAt: today,
                    }
                  : n,
              )
            : state.knowledgeNodes;

          return {
            mistakes: nextMistakes,
            knowledgeNodes: nextNodes,
          };
        });

        get().pushToast(
          mistakeIds.length === 1
            ? '补标完成！已同步更新错题分类与云端档案'
            : `已批量完成 ${mistakeIds.length} 道错题的补标与归类！`,
          'success',
        );
      },

      launchReviewPaperFromDue: (mistakeIds, autoStartQuiz) => {
        const cleanIds = Array.from(new Set(mistakeIds));
        if (cleanIds.length === 0) {
          get().pushToast('今天没有到期的复习错题啦！', 'info');
          return;
        }
        set({
          selectedPrintMistakeIds: cleanIds,
          pendingPrintLaunch: {
            title: `拾光 · 今日到期错题核销复习卷（${cleanIds.length}题）`,
            mistakeIds: cleanIds,
            autoStartQuiz,
          },
          activeTab: 'practice',
          practiceSubTab: 'print',
          isMobileDrawerOpen: false,
        });
        get().pushToast(
          autoStartQuiz
            ? `已载入今日到期 ${cleanIds.length} 题，即将开启在线核销闯关！`
            : `已用今日到期 ${cleanIds.length} 题生成复习卷，可直接打印或在线作答`,
          'success',
        );
      },

      clearPendingPrintLaunch: () => {
        set({ pendingPrintLaunch: null });
      },

      togglePrintMistake: (mistakeId) => {
        const exists = get().selectedPrintMistakeIds.includes(mistakeId);
        set((state) => ({
          selectedPrintMistakeIds: exists
            ? state.selectedPrintMistakeIds.filter((id) => id !== mistakeId)
            : [...state.selectedPrintMistakeIds, mistakeId],
        }));
        get().pushToast(
          exists ? '已从 A4 打印待选卷中移出' : '已加入 A4 打印待选卷',
          'info',
        );
      },

      setSelectedPrintMistakeIds: (ids) => {
        set({ selectedPrintMistakeIds: Array.from(new Set(ids)) });
      },

      launchQuizForKnowledgeNode: (node) => {
        set({
          pendingQuizTarget: {
            knowledgeNodeId: node.id,
            nodeName: node.name,
            system: node.system,
            grade: node.grade,
            subject: node.subject,
            module: node.module,
          },
          activeTab: 'practice',
          practiceSubTab: 'quiz',
          isMobileDrawerOpen: false,
        });
        get().pushToast(`已锁定检验考点「${node.name}」，即将进入 AI 闯关`, 'info');
      },

      clearPendingQuizTarget: () => {
        set({ pendingQuizTarget: null });
      },

      openProfileModal: () => set({ isProfileModalOpen: true }),
      closeProfileModal: () => set({ isProfileModalOpen: false }),
      openSecurityModal: () => set({ isSecurityModalOpen: true, isMobileDrawerOpen: false }),
      closeSecurityModal: () => set({ isSecurityModalOpen: false }),
      openAISettings: () => set({ isAISettingsOpen: true, isMobileDrawerOpen: false }),
      closeAISettings: () => set({ isAISettingsOpen: false }),

      updateAIConfig: (partial) => {
        set((state) => ({
          aiConfig: {
            ...state.aiConfig,
            ...partial,
          },
        }));
      },

      clearCloudSession: () => {
        set((state) => ({
          aiConfig: {
            ...state.aiConfig,
            webhookToken: '',
            cloudSessionToken: '',
            cloudSessionExpiresAt: 0,
          },
        }));
        get().pushToast('已锁定并退出云端安全会话', 'info');
      },

      regenerateWebhookToken: () => {
        const nextToken = generateToken();
        set((state) => ({
          aiConfig: {
            ...state.aiConfig,
            webhookToken: nextToken,
          },
        }));
        get().pushToast('已生成新的微信同步 Token', 'info');
      },

      addInboxItem: (item) => {
        set((state) => ({
          inboxItems: [item, ...state.inboxItems],
        }));
      },

      addInboxItems: (items) => {
        const existingIds = new Set(get().inboxItems.map((i) => i.id));
        const uniqueNew = items.filter((i) => !existingIds.has(i.id));
        if (uniqueNew.length > 0) {
          set((state) => ({
            inboxItems: [...uniqueNew, ...state.inboxItems],
          }));
        }
        return uniqueNew.length;
      },

      removeInboxItem: (id) => {
        set((state) => ({
          inboxItems: state.inboxItems.filter((i) => i.id !== id),
        }));
      },

      clearInbox: () => {
        set({ inboxItems: [] });
        get().pushToast('已清空待整理队列', 'info');
      },

      commitOrganizedResults: (newMistakes, newReflections, processedIds) => {
        const processedSet = new Set(processedIds);
        const today = getTodayIsoDate();
        const normalizedMistakes = newMistakes.map((m) =>
          m.reviewState
            ? m
            : {
                ...m,
                updatedAt: m.updatedAt ?? today,
                reviewState: createInitialReviewState(m.createdAt || today, today),
              },
        );
        const linkedKpIds = new Set(
          normalizedMistakes
            .map((m) => m.knowledgeNodeId)
            .filter((id): id is string => Boolean(id)),
        );
        const starReward = processedIds.length * 5;

        set((state) => ({
          mistakes: [...normalizedMistakes, ...state.mistakes],
          selectedPrintMistakeIds: Array.from(
            new Set([
              ...normalizedMistakes.map((m) => m.id),
              ...state.selectedPrintMistakeIds,
            ]),
          ),
          reflections: [...newReflections, ...state.reflections],
          knowledgeNodes: state.knowledgeNodes.map((node) => {
            if (linkedKpIds.has(node.id) && node.status === 'unverified') {
              return {
                ...node,
                status: 'need_work' as const,
                source: 'mistake_linked' as const,
                updatedAt: today,
              };
            }
            return node;
          }),
          inboxItems: state.inboxItems.filter((item) => !processedSet.has(item.id)),
          userProfile: {
            ...state.userProfile,
            stars: state.userProfile.stars + starReward,
          },
        }));
      },

      commitQuizResult: (record, masteredNodeIds, wrongNodeIds, earnedStars) => {
        const masteredSet = new Set(masteredNodeIds);
        const wrongSet = new Set(wrongNodeIds);
        const today = getTodayIsoDate();

        set((state) => ({
          quizRecords: [record, ...state.quizRecords],
          knowledgeNodes: state.knowledgeNodes.map((node) => {
            if (masteredSet.has(node.id)) {
              return {
                ...node,
                status: 'mastered' as const,
                source: 'quiz_verified' as const,
                updatedAt: today,
              };
            }
            if (wrongSet.has(node.id) && node.status !== 'mastered') {
              return {
                ...node,
                status: 'need_work' as const,
                source: 'quiz_verified' as const,
                updatedAt: today,
              };
            }
            return node;
          }),
          userProfile: {
            ...state.userProfile,
            stars: state.userProfile.stars + earnedStars,
          },
        }));
      },

      importQuizWrongsToMistakes: (newMistakes) => {
        if (newMistakes.length === 0) return;
        const today = getTodayIsoDate();
        const withReview = newMistakes.map((m) =>
          m.reviewState
            ? m
            : {
                ...m,
                updatedAt: m.updatedAt ?? today,
                reviewState: createInitialReviewState(m.createdAt || today, today),
              },
        );
        set((state) => ({
          mistakes: [...withReview, ...state.mistakes],
          selectedPrintMistakeIds: Array.from(
            new Set([
              ...withReview.map((m) => m.id),
              ...state.selectedPrintMistakeIds,
            ]),
          ),
        }));
        get().pushToast(
          `已将 ${withReview.length} 道闯关错题收入复习队列并加入 A4 打印待选！`,
          'success',
        );
      },

      setMobileDrawerOpen: (open) => set({ isMobileDrawerOpen: open }),

      updateProfile: (partial) => {
        const prev = get().userProfile;
        const nextGrade = partial.currentGrade ?? prev.currentGrade;
        const nextProfile: UserProfile = {
          ...prev,
          ...partial,
          currentGrade: nextGrade,
          stage: getStageByGrade(nextGrade),
        };

        const gradeChanged = nextGrade !== prev.currentGrade;
        set((state) => ({
          userProfile: nextProfile,
          selectedTimelineGrade: gradeChanged
            ? nextGrade
            : state.selectedTimelineGrade,
          isProfileModalOpen: false,
        }));

        get().pushToast(
          gradeChanged
            ? `档案已保存！已自动联动时间轴与打印卷头至「${nextProfile.currentGrade}」`
            : '探险家档案已保存，打印卷头与全局信息已同步！',
          'success',
        );
      },

      pushToast: (message, tone = 'success') => {
        const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        set((state) => ({
          toasts: [...state.toasts, { id, message, tone }],
        }));
        window.setTimeout(() => {
          get().dismissToast(id);
        }, 2800);
      },

      dismissToast: (id) => {
        set((state) => ({
          toasts: state.toasts.filter((t) => t.id !== id),
        }));
      },

      setAutoSyncState: (stage, message = null) => {
        set({ autoSyncStage: stage, autoSyncMessage: message });
      },

      setCloudGeminiConfigured: (val) => {
        set({ cloudGeminiConfigured: val });
      },

      setLastOrganizeReport: (report) => {
        set({ lastOrganizeReport: report });
      },

      clearBusinessData: () => {
        set((state) => ({
          mistakes: [],
          reflections: [],
          quizRecords: [],
          inboxItems: [],
          selectedPrintMistakeIds: [],
          sprintGuides: [],
          knowledgeNodes: CLEAN_KNOWLEDGE_NODES.map((n) => ({ ...n })),
          userProfile: {
            ...state.userProfile,
            stars: 0,
          },
          mistakeFilters: { ...DEFAULT_MISTAKE_FILTERS },
          pendingQuizTarget: null,
          pendingPrintLaunch: null,
          isProfileModalOpen: false,
        }));
        get().pushToast(
          '已清空全部学习数据，个人档案与 AI/云同步配置均已保留',
          'success',
        );
      },

      upsertSprintGuide: (guide) => {
        set((state) => {
          const rest = state.sprintGuides.filter(
            (g) =>
              g.id !== guide.id &&
              !(
                g.grade === guide.grade &&
                g.term === guide.term &&
                g.subject === guide.subject &&
                g.edition === guide.edition &&
                g.region === guide.region
              ),
          );
          return { sprintGuides: [guide, ...rest].slice(0, 12) };
        });
      },

      deleteSprintGuide: (guideId) => {
        set((state) => ({
          sprintGuides: state.sprintGuides.filter((g) => g.id !== guideId),
        }));
        get().pushToast('已移除该份考点手册', 'info');
      },

      setSprintItemMastery: (guideId, itemId, mastery) => {
        const today = getTodayIsoDate();
        let linkedNodeId: string | null = null;
        set((state) => {
          const sprintGuides = state.sprintGuides.map((g) => {
            if (g.id !== guideId) return g;
            return {
              ...g,
              updatedAt: today,
              items: g.items.map((item) => {
                if (item.id !== itemId) return item;
                linkedNodeId = item.linkedNodeId ?? null;
                return { ...item, mastery };
              }),
            };
          });
          const knowledgeNodes = linkedNodeId
            ? state.knowledgeNodes.map((node) => {
                if (node.id !== linkedNodeId) return node;
                const status: KnowledgeStatus =
                  mastery === 'mastered'
                    ? 'mastered'
                    : mastery === 'weak' || mastery === 'fuzzy'
                      ? 'need_work'
                      : node.status;
                return { ...node, status, source: 'manual' as KnowledgeSource, updatedAt: today };
              })
            : state.knowledgeNodes;
          return { sprintGuides, knowledgeNodes };
        });
      },

      saveSprintTopicDeepDive: (guideId, itemId, deepDive) => {
        const today = getTodayIsoDate();
        set((state) => ({
          sprintGuides: state.sprintGuides.map((g) => {
            if (g.id !== guideId) return g;
            return {
              ...g,
              updatedAt: today,
              items: g.items.map((item) =>
                item.id === itemId ? { ...item, deepDive } : item,
              ),
            };
          }),
        }));
      },

      saveSprintDiagnosticReport: (guideId, report) => {
        const today = getTodayIsoDate();
        const resultByTopic = new Map(report.topicResults.map((r) => [r.topicId, r]));

        set((state) => {
          const nodeStatusUpdates = new Map<string, KnowledgeStatus>();

          const sprintGuides = state.sprintGuides.map((g) => {
            if (g.id !== guideId) return g;
            const nextItems = g.items.map((item) => {
              const res = resultByTopic.get(item.id);
              if (!res) return item;
              const resolvedNodeId =
                item.linkedNodeId ??
                matchKnowledgeNodeForSprintItem(
                  item.title,
                  item.section,
                  g.grade,
                  g.subject,
                  state.knowledgeNodes,
                );
              if (resolvedNodeId) {
                nodeStatusUpdates.set(
                  resolvedNodeId,
                  res.light === 'green' ? 'mastered' : 'need_work',
                );
              }
              return {
                ...item,
                linkedNodeId: resolvedNodeId,
                mastery: res.mastery,
              };
            });

            const existingReports = g.diagnosticReports ?? [];
            const nextReports = [
              report,
              ...existingReports.filter((r) => r.id !== report.id),
            ].slice(0, MAX_SAVED_DIAGNOSTIC_REPORTS);

            return {
              ...g,
              updatedAt: today,
              items: nextItems,
              diagnosticReports: nextReports,
            };
          });

          const knowledgeNodes =
            nodeStatusUpdates.size > 0
              ? state.knowledgeNodes.map((node) => {
                  const nextStatus = nodeStatusUpdates.get(node.id);
                  if (!nextStatus) return node;
                  return {
                    ...node,
                    status: nextStatus,
                    source: 'quiz_verified' as KnowledgeSource,
                    updatedAt: today,
                  };
                })
              : state.knowledgeNodes;

          return {
            sprintGuides,
            knowledgeNodes,
            userProfile: {
              ...state.userProfile,
              stars: state.userProfile.stars + 15,
            },
          };
        });
      },

      saveSprintQuickSheet: (guideId, sheet) => {
        const today = getTodayIsoDate();
        set((state) => ({
          sprintGuides: state.sprintGuides.map((g) => {
            if (g.id !== guideId) return g;
            const existing = g.quickSheets ?? [];
            const nextSheets = [
              sheet,
              ...existing.filter((s) => s.id !== sheet.id && s.unitLabel !== sheet.unitLabel),
            ].slice(0, MAX_SAVED_QUICK_SHEETS);
            return { ...g, updatedAt: today, quickSheets: nextSheets };
          }),
        }));
      },

      rateSprintQuickSheetItem: (guideId, sheetId, itemId, rating) => {
        const today = getTodayIsoDate();
        set((state) => ({
          sprintGuides: state.sprintGuides.map((g) => {
            if (g.id !== guideId) return g;
            return {
              ...g,
              updatedAt: today,
              quickSheets: (g.quickSheets ?? []).map((sheet) => {
                if (sheet.id !== sheetId) return sheet;
                return {
                  ...sheet,
                  items: sheet.items.map((item) =>
                    item.id === itemId ? { ...item, selfRating: rating } : item,
                  ),
                };
              }),
            };
          }),
        }));
      },

      saveSprintDictationSheet: (guideId, sheet) => {
        const today = getTodayIsoDate();
        set((state) => ({
          sprintGuides: state.sprintGuides.map((g) => {
            if (g.id !== guideId) return g;
            const existing = g.dictationSheets ?? [];
            const nextSheets = [
              sheet,
              ...existing.filter((s) => s.id !== sheet.id),
            ].slice(0, MAX_SAVED_DICTATION_SHEETS);
            return { ...g, updatedAt: today, dictationSheets: nextSheets };
          }),
        }));
      },

      deleteSprintDictationSheet: (guideId, sheetId) => {
        const today = getTodayIsoDate();
        set((state) => ({
          sprintGuides: state.sprintGuides.map((g) => {
            if (g.id !== guideId) return g;
            return {
              ...g,
              updatedAt: today,
              dictationSheets: (g.dictationSheets ?? []).filter((s) => s.id !== sheetId),
            };
          }),
        }));
        get().pushToast('已移除该份听写卷', 'info');
      },

      updateDictationEntryVerdict: (guideId, sheetId, entryId, patch) => {
        const today = getTodayIsoDate();
        set((state) => ({
          sprintGuides: state.sprintGuides.map((g) => {
            if (g.id !== guideId) return g;
            return {
              ...g,
              updatedAt: today,
              dictationSheets: (g.dictationSheets ?? []).map((sheet) => {
                if (sheet.id !== sheetId) return sheet;
                return {
                  ...sheet,
                  gradedAt: today,
                  entries: sheet.entries.map((entry) =>
                    entry.id === entryId ? { ...entry, ...patch } : entry,
                  ),
                };
              }),
            };
          }),
        }));
      },

      addMistakeFromSprintPractice: (mistake) => {
        const exists = get().mistakes.some(
          (m) => m.questionText === mistake.questionText && m.subject === mistake.subject,
        );
        if (exists) {
          get().pushToast('该道典型易错题已在错题库中', 'info');
          return;
        }
        set((state) => ({
          mistakes: [mistake, ...state.mistakes],
          selectedPrintMistakeIds: state.selectedPrintMistakeIds.includes(mistake.id)
            ? state.selectedPrintMistakeIds
            : [mistake.id, ...state.selectedPrintMistakeIds],
        }));
        get().pushToast('已收入错题本并排入第 1 天核销复习队列！', 'success');
      },

      addMistakesBatchFromSprint: (incoming) => {
        if (incoming.length === 0) return 0;
        let addedCount = 0;
        set((state) => {
          const existingKeys = new Set(
            state.mistakes.map((m) => `${m.subject}::${m.questionText}`),
          );
          const fresh: Mistake[] = [];
          for (const m of incoming) {
            const key = `${m.subject}::${m.questionText}`;
            if (existingKeys.has(key)) continue;
            existingKeys.add(key);
            fresh.push(m);
          }
          addedCount = fresh.length;
          if (fresh.length === 0) return {};
          const freshIds = fresh.map((m) => m.id);
          return {
            mistakes: [...fresh, ...state.mistakes],
            selectedPrintMistakeIds: [
              ...freshIds,
              ...state.selectedPrintMistakeIds.filter((id) => !freshIds.includes(id)),
            ],
          };
        });
        if (addedCount > 0) {
          get().pushToast(`已批量收入 ${addedCount} 道题到错题本并排入第 1 天核销队列！`, 'success');
        } else {
          get().pushToast('所选题目均已在错题库中', 'info');
        }
        return addedCount;
      },

      loadDemoData: () => {
        set((state) => ({
          knowledgeNodes: SEED_KNOWLEDGE_NODES.map((n) => ({ ...n })),
          mistakes: SEED_MISTAKES.map((m) => ({ ...m })),
          reflections: SEED_REFLECTIONS.map((r) => ({ ...r })),
          quizRecords: [],
          inboxItems: [],
          selectedPrintMistakeIds: SEED_MISTAKES.filter(
            (m) => m.status === 'pending',
          ).map((m) => m.id),
          userProfile: {
            ...state.userProfile,
            stars: 120,
          },
          mistakeFilters: { ...DEFAULT_MISTAKE_FILTERS },
          pendingQuizTarget: null,
          pendingPrintLaunch: null,
          isProfileModalOpen: false,
        }));
        get().pushToast('已载入演示示例数据（档案与 AI 配置保持不变）', 'info');
      },

      resetDemoData: () => {
        set((state) => ({
          ...INITIAL_PERSISTED,
          aiConfig: state.aiConfig,
          selectedTimelineGrade: DEFAULT_PROFILE.currentGrade,
          selectedKnowledgeSystem: '小学数学-高思',
          mistakeFilters: { ...DEFAULT_MISTAKE_FILTERS },
          pendingQuizTarget: null,
          pendingPrintLaunch: null,
          isProfileModalOpen: false,
        }));
        get().pushToast('已恢复纯净初始状态（AI 与云同步配置已保留）', 'info');
      },
    }),
    {
      name: 'shiguang-adventure-store-v1',
      storage: createJSONStorage(() => {
        const safeStorage: StateStorage = {
          getItem: (name) => {
            try {
              return window.localStorage.getItem(name);
            } catch {
              return null;
            }
          },
          setItem: (name, value) => {
            try {
              window.localStorage.setItem(name, value);
            } catch {
              // 若原图过多触发 QuotaExceededError，优先剥离暂存队列中的大附件以保全档案/AI配置/错题库
              try {
                const parsed = JSON.parse(value) as {
                  state?: {
                    inboxItems?: Record<string, unknown>[];
                    mistakes?: Record<string, unknown>[];
                  };
                };
                if (parsed.state?.inboxItems) {
                  parsed.state.inboxItems = parsed.state.inboxItems.map((item) => {
                    const copy = { ...item };
                    delete copy.imageDataUrl;
                    delete copy.attachmentDataUrl;
                    return copy;
                  });
                }
                const compact = JSON.stringify(parsed);
                try {
                  window.localStorage.setItem(name, compact);
                } catch {
                  // 二次兜底：若仍然超额，剥离错题冗余原图字符串以保证结构化文字与配置安全落盘
                  if (parsed.state?.mistakes) {
                    parsed.state.mistakes = parsed.state.mistakes.map((m) => {
                      const copy = { ...m };
                      delete copy.originalImageUrl;
                      return copy;
                    });
                  }
                  window.localStorage.setItem(name, JSON.stringify(parsed));
                }
              } catch {
                // 静默忽略极端存储异常，避免白屏崩溃
              }
            }
          },
          removeItem: (name) => {
            try {
              window.localStorage.removeItem(name);
            } catch {
              // ignore
            }
          },
        };
        return safeStorage;
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.setSelectedTimelineGrade(state.userProfile.currentGrade);
        const legacyToken = state.aiConfig.webhookToken?.trim() ?? '';
        const patch: Partial<AIConfig> = {};
        const rawSyncUrl = state.aiConfig.syncEndpointUrl?.trim() ?? '';
        if (
          !rawSyncUrl ||
          rawSyncUrl.includes('.workers.dev') ||
          rawSyncUrl.includes('shiguang-notebook.netlify.app')
        ) {
          patch.syncEndpointUrl = DEFAULT_SYNC_ENDPOINT_URL;
        }
        const curModel = state.aiConfig.gemini?.model?.trim() ?? '';
        if (!curModel || /^gemini-(1\.5|2\.0|2\.5)-flash/i.test(curModel)) {
          patch.gemini = {
            ...state.aiConfig.gemini,
            model: 'gemini-3.5-flash-lite',
          };
        }
        if (
          legacyToken === 'sg_demo_wechat_sync' ||
          legacyToken.startsWith('sg_yRry')
        ) {
          patch.webhookToken = '';
        }
        if (
          state.aiConfig.cloudSessionToken &&
          state.aiConfig.cloudSessionExpiresAt &&
          state.aiConfig.cloudSessionExpiresAt <= Date.now()
        ) {
          patch.cloudSessionToken = '';
          patch.cloudSessionExpiresAt = 0;
        }
        if (Object.keys(patch).length > 0) {
          state.updateAIConfig(patch);
        }
        if (
          state.authExpiresAt &&
          state.authExpiresAt <= Date.now()
        ) {
          state.logoutAccount(true);
        }
        // 自动清除旧版内置示例错题，或此前因旧模型 404 降级生成的飞书离线占位错题（绝不误删真实 AI 错题）
        if (
          state.mistakes.length > 0 &&
          (state.mistakes.every((m) => SEED_MISTAKE_ID_SET.has(m.id)) ||
            state.mistakes.every(
              (m) => m.id.startsWith('m_loc_') && m.source.includes('飞书收集群'),
            ))
        ) {
          state.clearBusinessData();
        }
      },
      partialize: (state) => ({
        authUser: state.authUser,
        authToken: state.authToken,
        authExpiresAt: state.authExpiresAt,
        userProfile: state.userProfile,
        knowledgeNodes: state.knowledgeNodes,
        mistakes: state.mistakes,
        reflections: state.reflections,
        quizRecords: state.quizRecords,
        inboxItems: state.inboxItems,
        selectedPrintMistakeIds: state.selectedPrintMistakeIds,
        sprintGuides: state.sprintGuides,
        aiConfig: state.aiConfig,
      }),
    },
  ),
);
