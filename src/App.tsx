import { useEffect, useRef } from 'react';
import { AppShell } from './components/layout/AppShell';
import { AuthGateView } from './components/auth/AuthGateView';
import { useAppStore } from './store/useAppStore';
import {
  ackWeChatEndpoint,
  getActiveCloudToken,
  hasRealAIEngine,
  hasValidCloudSession,
  organizeInboxBatch,
  pullCloudInboxWithMeta,
  resolveSyncEndpointUrl,
} from './services/aiEngine';
import {
  fetchCloudWorkspace,
  saveCloudWorkspace,
  type KnowledgeOverrideEntry,
} from './services/authCloudApi';
import { GrowthView } from './views/GrowthView';
import { MistakesView } from './views/MistakesView';
import { SEED_MISTAKES } from './data/seed';
import { InboxView } from './views/InboxView';
import { SprintView } from './views/SprintView';
import { PracticeView } from './views/PracticeView';
import { QuickCaptureView } from './views/QuickCaptureView';
import type { KnowledgeNode } from './types/schema';

const SEED_IDS = new Set(SEED_MISTAKES.map((m) => m.id));

function buildKnowledgeOverrides(
  nodes: KnowledgeNode[],
): Record<string, KnowledgeOverrideEntry> {
  const overrides: Record<string, KnowledgeOverrideEntry> = {};
  nodes.forEach((n) => {
    if (n.status !== 'unverified' || n.source !== 'seed') {
      overrides[n.id] = {
        status: n.status,
        source: n.source,
        updatedAt: n.updatedAt,
      };
    }
  });
  return overrides;
}

export function App() {
  const activeTab = useAppStore((s) => s.activeTab);
  const authUser = useAppStore((s) => s.authUser);
  const authToken = useAppStore((s) => s.authToken);
  const authExpiresAt = useAppStore((s) => s.authExpiresAt);
  const cloudWorkspaceLoaded = useAppStore((s) => s.cloudWorkspaceLoaded);

  const inFlightRef = useRef(false);
  const hashHandledRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const lastSavedSnapshotRef = useRef<string>('');
  const lastSaveErrorRef = useRef<string>('');

  const isCaptureMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'capture';

  const isAuthenticated = Boolean(
    authUser && authToken && (!authExpiresAt || authExpiresAt > Date.now()),
  );

  // 1. 仅允许 #clean=1 清理旧演示数据；严禁从 URL hash 读取或暴露任何密钥/Token
  useEffect(() => {
    if (isCaptureMode || hashHandledRef.current) return;
    hashHandledRef.current = true;

    const hash = window.location.hash;
    if (!hash || hash.length < 2) return;
    const params = new URLSearchParams(hash.slice(1));
    if (params.get('clean') === '1') {
      const store = useAppStore.getState();
      if (store.mistakes.some((m) => SEED_IDS.has(m.id) || m.id.startsWith('m_seed_'))) {
        store.clearBusinessData();
      }
    }
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  }, [isCaptureMode]);

  // 1.5 探测云端 Worker /health 状态（不泄露任何密钥）
  useEffect(() => {
    if (isCaptureMode) return;
    const endpoint = resolveSyncEndpointUrl(useAppStore.getState().aiConfig.syncEndpointUrl);
    let healthUrl = '';
    try {
      healthUrl = `${new URL(endpoint).origin}/health`;
    } catch {
      return;
    }
    void fetch(healthUrl)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { configured?: { geminiProxy?: boolean } } | null) => {
        if (typeof data?.configured?.geminiProxy === 'boolean') {
          useAppStore.getState().setCloudGeminiConfigured(data.configured.geminiProxy);
        }
      })
      .catch(() => {
        // ignore network hiccup
      });
  }, [isCaptureMode]);

  // 2. 登录后加载用户专属云端工作区（若主账号首次升级且本机有旧错题则自动无损上云）
  useEffect(() => {
    if (isCaptureMode || !isAuthenticated || !authUser || !authToken) return;
    let cancelled = false;

    const loadWorkspace = async () => {
      const store = useAppStore.getState();
      store.setCloudSyncStatus('syncing');
      try {
        const ws = await fetchCloudWorkspace(authToken);
        if (cancelled) return;

        const latest = useAppStore.getState();
        const localHasRealMistakes =
          latest.mistakes.length > 0 &&
          latest.mistakes.every((m) => !SEED_IDS.has(m.id) && !m.id.startsWith('m_seed_'));

        if (
          authUser.role === 'owner' &&
          ws.version <= 1 &&
          ws.mistakes.length === 0 &&
          localHasRealMistakes
        ) {
          const payload = {
            profile: latest.userProfile,
            mistakes: latest.mistakes,
            reflections: latest.reflections,
            quizRecords: latest.quizRecords,
            knowledgeNodeOverrides: buildKnowledgeOverrides(latest.knowledgeNodes),
            selectedPrintMistakeIds: latest.selectedPrintMistakeIds,
          };
          const saved = await saveCloudWorkspace(authToken, payload);
          if (cancelled) return;
          lastSavedSnapshotRef.current = JSON.stringify(payload);
          useAppStore.getState().setCloudWorkspaceVersion(saved.version);
          useAppStore.getState().setCloudWorkspaceLoaded(true);
          useAppStore.getState().setCloudSyncStatus('synced');
          useAppStore.getState().pushToast('已将本机历史错题自动迁移至你的云端账号！', 'success');
        } else {
          latest.hydrateFromCloudWorkspace(ws);
          lastSavedSnapshotRef.current = JSON.stringify({
            profile: useAppStore.getState().userProfile,
            mistakes: useAppStore.getState().mistakes,
            reflections: useAppStore.getState().reflections,
            quizRecords: useAppStore.getState().quizRecords,
            knowledgeNodeOverrides: buildKnowledgeOverrides(
              useAppStore.getState().knowledgeNodes,
            ),
            selectedPrintMistakeIds: useAppStore.getState().selectedPrintMistakeIds,
            sprintGuides: useAppStore.getState().sprintGuides,
          });
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('401')) {
          useAppStore.getState().logoutAccount(true);
          useAppStore.getState().pushToast('登录状态已过期，请重新登录', 'warning');
          return;
        }
        useAppStore.getState().setCloudSyncStatus('error');
        useAppStore.getState().setCloudWorkspaceLoaded(true);
        useAppStore
          .getState()
          .pushToast(`云端工作区加载失败：${msg || '请稍后重试'}`, 'warning');
      }
    };

    void loadWorkspace();
    return () => {
      cancelled = true;
    };
  }, [isCaptureMode, isAuthenticated, authUser, authToken]);

  // 3. 监听当前用户业务数据变更，防抖自动回写云端 D1 工作区
  useEffect(() => {
    if (isCaptureMode || !isAuthenticated || !cloudWorkspaceLoaded || !authToken) {
      return;
    }

    const unsubscribe = useAppStore.subscribe((state) => {
      if (!state.cloudWorkspaceLoaded || !state.authToken) return;
      const payload = {
        profile: state.userProfile,
        mistakes: state.mistakes,
        reflections: state.reflections,
        quizRecords: state.quizRecords,
        knowledgeNodeOverrides: buildKnowledgeOverrides(state.knowledgeNodes),
        selectedPrintMistakeIds: state.selectedPrintMistakeIds,
        sprintGuides: state.sprintGuides,
      };
      const serialized = JSON.stringify(payload);
      if (serialized === lastSavedSnapshotRef.current) return;

      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        const currentToken = useAppStore.getState().authToken;
        if (!currentToken) return;
        useAppStore.getState().setCloudSyncStatus('syncing');
        void saveCloudWorkspace(currentToken, payload)
          .then((res) => {
            lastSavedSnapshotRef.current = serialized;
            lastSaveErrorRef.current = '';
            useAppStore.getState().setCloudWorkspaceVersion(res.version);
            useAppStore.getState().setCloudSyncStatus('synced');
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : '网络异常，请稍后重试';
            if (msg.includes('401')) {
              useAppStore.getState().logoutAccount(true);
              useAppStore.getState().pushToast('登录已过期，请重新登录', 'warning');
              return;
            }
            useAppStore.getState().setCloudSyncStatus('error');
            if (lastSaveErrorRef.current !== msg) {
              lastSaveErrorRef.current = msg;
              useAppStore
                .getState()
                .pushToast(`云端保存失败：${msg}`, 'warning');
            }
          });
      }, 1200);
    });

    return () => {
      unsubscribe();
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [isCaptureMode, isAuthenticated, cloudWorkspaceLoaded, authToken]);

  // 4. 全局零点击全自动流水线：仅在登录且云端工作区已加载后自动拉取专属收集箱 → AI 批改并归档
  useEffect(() => {
    if (isCaptureMode || !isAuthenticated || !cloudWorkspaceLoaded) return;

    const runAutoPipeline = async () => {
      if (inFlightRef.current) return;
      const store = useAppStore.getState();
      const { aiConfig } = store;
      const endpoint = aiConfig.syncEndpointUrl.trim();
      const activeToken = store.authToken || getActiveCloudToken(aiConfig);
      const canPullCloud = Boolean(activeToken && hasValidCloudSession(aiConfig));
      const canAutoOrganize = Boolean(
        (aiConfig.autoOrganize ?? true) && hasRealAIEngine(aiConfig),
      );

      if (!canPullCloud && !(canAutoOrganize && store.inboxItems.length > 0)) {
        return;
      }

      inFlightRef.current = true;
      try {
        if (canPullCloud) {
          store.setAutoSyncState('pulling', '正在自动检查专属收集箱的新资料...');
          try {
            const { items: pulled, feishuSync } = await pullCloudInboxWithMeta(
              endpoint,
              activeToken,
            );
            if (pulled.length > 0) {
              const added = useAppStore.getState().addInboxItems(pulled);
              if (added > 0) {
                useAppStore
                  .getState()
                  .pushToast(`已自动拉取 ${added} 条新资料`, 'info');
              }
            } else if (feishuSync?.error) {
              console.warn('Feishu auto-pull warning:', feishuSync.error);
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : '';
            if (msg.includes('401')) {
              useAppStore.getState().logoutAccount(true);
              return;
            }
            console.warn('Cloud auto-pull skipped:', err);
          }
        }

        const latestState = useAppStore.getState();
        if (
          (latestState.aiConfig.autoOrganize ?? true) &&
          latestState.inboxItems.length > 0 &&
          hasRealAIEngine(latestState.aiConfig)
        ) {
          const itemsToProcess = [...latestState.inboxItems];
          const processedIds = itemsToProcess.map((i) => i.id);
          const cloudIds = itemsToProcess
            .filter(
              (i) =>
                i.sourceChannel === 'wechat_agent' ||
                i.sourceChannel === 'feishu_bot' ||
                i.sourceChannel === 'quick_capture',
            )
            .map((i) => i.id);

          latestState.setAutoSyncState(
            'organizing',
            `正在智能批改与二次校验 ${itemsToProcess.length} 份资料并归类错题...`,
          );

          const result = await organizeInboxBatch(
            itemsToProcess,
            {
              userProfile: latestState.userProfile,
              knowledgeNodes: latestState.knowledgeNodes,
            },
            {
              ...latestState.aiConfig,
              enableLocalFallback: false,
            },
          );

          const afterState = useAppStore.getState();
          afterState.commitOrganizedResults(
            result.mistakes,
            result.reflections,
            processedIds,
          );
          afterState.setLastOrganizeReport(result);

          const ackToken = afterState.authToken || getActiveCloudToken(afterState.aiConfig);
          if (afterState.aiConfig.syncEndpointUrl.trim() && ackToken && cloudIds.length > 0) {
            void ackWeChatEndpoint(
              afterState.aiConfig.syncEndpointUrl,
              ackToken,
              cloudIds,
            );
          }

          afterState.pushToast(
            `全自动批改归档完成！新增 ${result.mistakes.length} 道错题、${result.reflections.length} 条杂说`,
            'success',
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '请稍后重试';
        if (msg.includes('401')) {
          useAppStore.getState().logoutAccount(true);
        } else {
          useAppStore
            .getState()
            .pushToast(`自动批改暂未完成：${msg}`, 'warning');
        }
      } finally {
        useAppStore.getState().setAutoSyncState('idle', null);
        inFlightRef.current = false;
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runAutoPipeline();
    }, 350);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runAutoPipeline();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onTriggerAutoPipeline = () => {
      void runAutoPipeline();
    };
    window.addEventListener('shiguang:trigger-auto-pipeline', onTriggerAutoPipeline);

    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runAutoPipeline();
      }
    }, 60_000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('shiguang:trigger-auto-pipeline', onTriggerAutoPipeline);
    };
  }, [isCaptureMode, isAuthenticated, cloudWorkspaceLoaded]);

  if (isCaptureMode) {
    return <QuickCaptureView />;
  }

  if (!isAuthenticated) {
    return <AuthGateView />;
  }

  return (
    <AppShell>
      {activeTab === 'mistakes' ? (
        <MistakesView />
      ) : activeTab === 'inbox' ? (
        <InboxView />
      ) : activeTab === 'sprint' ? (
        <SprintView />
      ) : activeTab === 'practice' ? (
        <PracticeView />
      ) : (
        <GrowthView />
      )}
    </AppShell>
  );
}

export default App;
