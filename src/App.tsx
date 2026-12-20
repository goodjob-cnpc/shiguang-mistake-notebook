import { useEffect, useRef } from 'react';
import { AppShell } from './components/layout/AppShell';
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
import { GrowthView } from './views/GrowthView';
import { MistakesView } from './views/MistakesView';
import { SEED_MISTAKES } from './data/seed';
import { InboxView } from './views/InboxView';
import { QuizView } from './views/QuizView';
import { PrintView } from './views/PrintView';
import { QuickCaptureView } from './views/QuickCaptureView';

export function App() {
  const activeTab = useAppStore((s) => s.activeTab);
  const inFlightRef = useRef(false);
  const hashHandledRef = useRef(false);

  const isCaptureMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'capture';

  // 1. 仅允许 #clean=1 清理旧演示数据；严禁从 URL hash 读取或暴露任何密钥/Token
  useEffect(() => {
    if (isCaptureMode || hashHandledRef.current) return;
    hashHandledRef.current = true;

    const hash = window.location.hash;
    if (!hash || hash.length < 2) return;
    const params = new URLSearchParams(hash.slice(1));
    if (params.get('clean') === '1') {
      const store = useAppStore.getState();
      const seedIds = new Set(SEED_MISTAKES.map((m) => m.id));
      if (store.mistakes.some((m) => seedIds.has(m.id) || m.id.startsWith('m_seed_'))) {
        store.clearBusinessData();
      }
    }
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    );
  }, [isCaptureMode]);

  // 1.5 探测云端 Worker /health 以准确展示 Gemini 云端代理配置状态（不泄露任何密钥）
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
        // 网络暂不可达时保持默认显示，不打扰使用
      });
  }, [isCaptureMode]);

  // 2. 全局零点击全自动流水线：仅在口令解锁后的有效签名会话下自动拉取飞书收集群 → AI 批改/二次校验并归档
  useEffect(() => {
    if (isCaptureMode) return;

    const runAutoPipeline = async () => {
      if (inFlightRef.current) return;
      const store = useAppStore.getState();
      const { aiConfig } = store;
      const endpoint = aiConfig.syncEndpointUrl.trim();
      const activeToken = getActiveCloudToken(aiConfig);
      const canPullCloud = Boolean(
        aiConfig.autoPullWeChat && hasValidCloudSession(aiConfig),
      );
      const canAutoOrganize = Boolean(
        (aiConfig.autoOrganize ?? true) && hasRealAIEngine(aiConfig),
      );

      if (!canPullCloud && !(canAutoOrganize && store.inboxItems.length > 0)) {
        return;
      }

      inFlightRef.current = true;
      try {
        // Step A：自动拉取云端与飞书收集群新资料
        if (canPullCloud) {
          store.setAutoSyncState('pulling', '正在自动检查飞书收集群与云端收集箱...');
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
              useAppStore.getState().clearCloudSession();
              return;
            }
            console.warn('Cloud auto-pull skipped:', err);
          }
        }

        // Step B：若有待整理资料且已就绪真实 AI 引擎，自动批改、二次校验并归档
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
            `正在自动批改与二次校验 ${itemsToProcess.length} 份资料并归类错题（${latestState.aiConfig.gemini.apiKey.trim() ? latestState.aiConfig.gemini.model : 'Gemini 安全云代理'}）...`,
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

          const ackToken = getActiveCloudToken(afterState.aiConfig);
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
          useAppStore.getState().clearCloudSession();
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
  }, [isCaptureMode]);

  if (isCaptureMode) {
    return <QuickCaptureView />;
  }

  return (
    <AppShell>
      {activeTab === 'growth' ? (
        <GrowthView />
      ) : activeTab === 'mistakes' ? (
        <MistakesView />
      ) : activeTab === 'inbox' ? (
        <InboxView />
      ) : activeTab === 'quiz' ? (
        <QuizView />
      ) : (
        <PrintView />
      )}
    </AppShell>
  );
}

export default App;
