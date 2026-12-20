import { useEffect, useRef } from 'react';
import { AppShell } from './components/layout/AppShell';
import { useAppStore } from './store/useAppStore';
import {
  ackWeChatEndpoint,
  hasRealAIEngine,
  organizeInboxBatch,
  pullCloudInboxWithMeta,
} from './services/aiEngine';
import { GrowthView } from './views/GrowthView';
import { MistakesView } from './views/MistakesView';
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

  // 1. 支持通过 URL hash 一键自动绑定云端同步配置（#endpoint=...&token=...&clean=1）
  useEffect(() => {
    if (isCaptureMode || hashHandledRef.current) return;
    hashHandledRef.current = true;

    const hash = window.location.hash;
    if (!hash || hash.length < 2) return;
    const params = new URLSearchParams(hash.slice(1));
    const endpoint = params.get('endpoint')?.trim();
    const token = params.get('token')?.trim();
    const shouldClean = params.get('clean') === '1';

    if (endpoint || token || shouldClean) {
      const store = useAppStore.getState();
      if (shouldClean) {
        const hasSeedData = store.mistakes.some((m) => m.id.startsWith('m_seed_'));
        if (hasSeedData) {
          store.clearBusinessData();
        }
      }
      store.updateAIConfig({
        ...(endpoint ? { syncEndpointUrl: endpoint } : {}),
        ...(token ? { webhookToken: token } : {}),
        autoPullWeChat: true,
        autoOrganize: true,
      });
      store.pushToast(
        shouldClean
          ? '已自动绑定云端与 Gemini 代理，并清理旧演示数据（档案已保留）'
          : '已自动绑定云端收集箱与 Gemini 代理，开启全自动同步批改！',
        'success',
      );
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }, [isCaptureMode]);

  // 2. 全局零点击全自动流水线：自动拉取飞书收集群 / 云端收集箱 → 自动交由 AI 批改/二次校验并归档
  useEffect(() => {
    if (isCaptureMode) return;

    const runAutoPipeline = async () => {
      if (inFlightRef.current) return;
      const store = useAppStore.getState();
      const { aiConfig } = store;
      const endpoint = aiConfig.syncEndpointUrl.trim();
      const token = aiConfig.webhookToken.trim();
      const canPullCloud = Boolean(
        aiConfig.autoPullWeChat &&
          endpoint &&
          token &&
          token !== 'sg_demo_wechat_sync',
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
              token,
            );
            if (pulled.length > 0) {
              const added = useAppStore.getState().addInboxItems(pulled);
              if (added > 0) {
                useAppStore
                  .getState()
                  .pushToast(`已自动拉取 ${added} 条新资料`, 'info');
              }
            } else if (feishuSync?.error) {
              // 静默不打扰；手动点同步会提示详情
              console.warn('Feishu auto-pull warning:', feishuSync.error);
            }
          } catch (err) {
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
            `正在自动批改与二次校验 ${itemsToProcess.length} 份资料并归类错题（${latestState.aiConfig.gemini.apiKey.trim() ? latestState.aiConfig.gemini.model : 'Gemini 云端代理'}）...`,
          );

          const result = await organizeInboxBatch(
            itemsToProcess,
            {
              userProfile: latestState.userProfile,
              knowledgeNodes: latestState.knowledgeNodes,
            },
            latestState.aiConfig,
          );

          const afterState = useAppStore.getState();
          afterState.commitOrganizedResults(
            result.mistakes,
            result.reflections,
            processedIds,
          );
          afterState.setLastOrganizeReport(result);

          if (latestState.aiConfig.syncEndpointUrl.trim() && cloudIds.length > 0) {
            void ackWeChatEndpoint(
              latestState.aiConfig.syncEndpointUrl,
              latestState.aiConfig.webhookToken,
              cloudIds,
            );
          }

          afterState.pushToast(
            `全自动批改归档完成！新增 ${result.mistakes.length} 道错题、${result.reflections.length} 条杂说`,
            'success',
          );
        }
      } catch (err) {
        useAppStore
          .getState()
          .pushToast(
            `自动批改暂未完成：${err instanceof Error ? err.message : '请稍后重试'}`,
            'warning',
          );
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

    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runAutoPipeline();
      }
    }, 60_000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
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
