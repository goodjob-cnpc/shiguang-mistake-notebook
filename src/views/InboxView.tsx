import { useEffect, useRef } from 'react';
import { Settings, ChevronRight } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { pullFromWeChatEndpoint } from '../services/aiEngine';
import { TactileButton } from '../components/ui/TactileButton';
import { WeChatAgentBridgeCard } from '../components/inbox/WeChatAgentBridgeCard';
import { InboxDropZone } from '../components/inbox/InboxDropZone';
import { InboxQueuePanel } from '../components/inbox/InboxQueuePanel';

export function InboxView() {
  const aiConfig = useAppStore((s) => s.aiConfig);
  const openAISettings = useAppStore((s) => s.openAISettings);
  const addInboxItems = useAppStore((s) => s.addInboxItems);
  const pushToast = useAppStore((s) => s.pushToast);

  const autoPulledRef = useRef(false);

  // 打开收集箱时，若已配置云端同步接口则自动静默拉取一次（含飞书收集群主动拉取）
  useEffect(() => {
    if (autoPulledRef.current) return;
    if (!aiConfig.autoPullWeChat || !aiConfig.syncEndpointUrl.trim()) return;
    autoPulledRef.current = true;

    void pullFromWeChatEndpoint(aiConfig.syncEndpointUrl, aiConfig.webhookToken)
      .then((items) => {
        const added = addInboxItems(items);
        if (added > 0) {
          pushToast(`已自动同步 ${added} 条来自飞书收集群 / 全平台速传的新资料！`, 'success');
        }
      })
      .catch(() => {
        // 静默失败，避免打扰日常使用；手动点同步按钮会提示具体错误
      });
  }, [aiConfig.autoPullWeChat, aiConfig.syncEndpointUrl, aiConfig.webhookToken, addInboxItems, pushToast]);

  const geminiReady = aiConfig.gemini.enabled && Boolean(aiConfig.gemini.apiKey.trim());
  const openaiReady = aiConfig.openai.enabled && Boolean(aiConfig.openai.apiKey.trim());

  return (
    <div className="space-y-6 animate-fade-up">
      {/* 顶部标题栏 */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-slate-800 tracking-tight">
            多端极简收集箱
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
            平时把试卷图、PDF、语音或灵感直接丢进飞书收集群，周末打开这里一键批量结构化入库
          </p>
        </div>

        <TactileButton
          variant="surface"
          onClick={openAISettings}
          className="shrink-0 w-full sm:w-auto"
        >
          <Settings className="w-4 h-4 text-brand-dark" />
          <span>AI 引擎设置</span>
        </TactileButton>
      </section>

      {/* 三级优先 AI 引擎状态条 */}
      <button
        type="button"
        onClick={openAISettings}
        className="w-full text-left bg-white rounded-3xl p-4 border-2 border-card-border border-b-4 hover:border-brand/50 transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs font-black">
          <span className="text-slate-400">当前引擎优先级：</span>
          <span
            className={[
              'px-2.5 py-1 rounded-xl border',
              geminiReady
                ? 'bg-brand-light text-brand-dark border-brand/40'
                : 'bg-unverified-light text-slate-500 border-slate-200',
            ].join(' ')}
          >
            1. Gemini {geminiReady ? '（已就绪）' : '（未填 Key）'}
          </span>
          <span className="text-slate-300">→</span>
          <span
            className={[
              'px-2.5 py-1 rounded-xl border',
              openaiReady
                ? 'bg-pending-light text-pending-dark border-pending/40'
                : 'bg-unverified-light text-slate-500 border-slate-200',
            ].join(' ')}
          >
            2. OpenAI {openaiReady ? '（已就绪）' : '（未填 Key）'}
          </span>
          <span className="text-slate-300">→</span>
          <span
            className={[
              'px-2.5 py-1 rounded-xl border',
              aiConfig.enableLocalFallback
                ? 'bg-mastered-light text-mastered-dark border-mastered/40'
                : 'bg-unverified-light text-slate-400 border-slate-200',
            ].join(' ')}
          >
            3. 本地兜底 {aiConfig.enableLocalFallback ? '（开启）' : '（关闭）'}
          </span>
        </div>

        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-brand-dark shrink-0">
          去配置
          <ChevronRight className="w-4 h-4" />
        </span>
      </button>

      {/* 主体布局：左侧微信智能体桥接 + 网页多入口，右侧待整理队列 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <WeChatAgentBridgeCard />
          <InboxDropZone />
        </div>

        <div className="lg:col-span-5">
          <InboxQueuePanel />
        </div>
      </div>
    </div>
  );
}
