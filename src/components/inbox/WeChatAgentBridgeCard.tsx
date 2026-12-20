import { useState } from 'react';
import {
  MessageCircle,
  RefreshCw,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCw,
  ClipboardPaste,
  Loader2,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { pullFromWeChatEndpoint, type RawExternalInboxItem } from '../../services/aiEngine';
import { TactileButton } from '../ui/TactileButton';

function getToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function WeChatAgentBridgeCard() {
  const aiConfig = useAppStore((s) => s.aiConfig);
  const updateAIConfig = useAppStore((s) => s.updateAIConfig);
  const regenerateWebhookToken = useAppStore((s) => s.regenerateWebhookToken);
  const addInboxItem = useAppStore((s) => s.addInboxItem);
  const addInboxItems = useAppStore((s) => s.addInboxItems);
  const pushToast = useAppStore((s) => s.pushToast);

  const [syncing, setSyncing] = useState(false);
  const [showProtocol, setShowProtocol] = useState(false);
  const [showImportBox, setShowImportBox] = useState(false);
  const [importText, setImportText] = useState('');
  const [copiedKey, setCopiedKey] = useState<'token' | 'prompt' | null>(null);

  const webhookSpec = JSON.stringify(
    {
      token: aiConfig.webhookToken,
      items: [
        {
          kind: 'photo',
          sourceLabel: '微信 AI 智能体',
          content: '题目文字或孩子发来的语音转写',
          imageDataUrl: 'data:image/jpeg;base64,...（可选）',
        },
      ],
    },
    null,
    2,
  );

  const agentInstruction = `当我在微信给你发试卷照片、错题截图或学习反思时，请直接帮我原样整理成如下 JSON（不要多问分类，我周末回网页统一让 Gemini 批处理）：\n${webhookSpec}\n如果已配置云端收集箱 Webhook，请 POST 到：${aiConfig.syncEndpointUrl || '<你的免费云函数 URL>'}，请求头带上 X-Shiguang-Token: ${aiConfig.webhookToken}`;

  const handleCopy = async (text: string, key: 'token' | 'prompt') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      pushToast(key === 'token' ? '已复制同步 Token' : '已复制微信智能体接入指令', 'success');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      pushToast('复制失败，请手动选中复制', 'warning');
    }
  };

  const handleManualSync = async () => {
    if (!aiConfig.syncEndpointUrl.trim()) {
      pushToast('请先填写云端同步 URL，或直接点下方「模拟微信智能体推送」体验', 'warning');
      return;
    }
    setSyncing(true);
    try {
      const pulled = await pullFromWeChatEndpoint(
        aiConfig.syncEndpointUrl,
        aiConfig.webhookToken,
      );
      const added = addInboxItems(pulled);
      pushToast(
        added > 0
          ? `已从微信 AI 智能体同步 ${added} 条新资料！`
          : '已连接同步接口，暂无新的微信投递资料',
        added > 0 ? 'success' : 'info',
      );
    } catch (err) {
      pushToast(
        `同步失败：${err instanceof Error ? err.message : '请检查地址或跨域配置'}`,
        'danger',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleSimulateWeChatPush = () => {
    const samples = [
      {
        kind: 'photo' as const,
        content:
          '【微信智能体转入】一个长方体鱼缸，长 8dm、宽 5dm、高 6dm（无盖），做这个鱼缸至少需要多少平方分米玻璃？孩子算成了 6 个面。',
      },
      {
        kind: 'text' as const,
        content:
          '【微信智能体转入】串联电路中，如果一个开关断开，两盏小灯泡会同时熄灭吗？（初中物理超前预习笔记）',
      },
      {
        kind: 'voice' as const,
        content:
          '今天睡前跟孩子聊完，发现做 PET 阅读时先看题干划关键词再去定位，正确率提高好多。',
      },
    ];
    const pick = samples[Math.floor(Math.random() * samples.length)];
    addInboxItem({
      id: `wx_sim_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      kind: pick.kind,
      sourceChannel: 'wechat_agent',
      sourceLabel: '微信 AI 智能体',
      content: pick.content,
      createdAt: getToday(),
    });
    pushToast('已模拟收到 1 条来自「微信 AI 智能体」的投递！', 'info');
  };

  const handleImportWeChatPayload = () => {
    const raw = importText.trim();
    if (!raw) {
      pushToast('请先粘贴微信智能体返回的 JSON 或聊天内容', 'warning');
      return;
    }

    // 优先按 JSON 解析，失败则按纯文本条目入队
    if (raw.startsWith('{') || raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw) as
          | RawExternalInboxItem[]
          | { items?: RawExternalInboxItem[] };
        const arr = Array.isArray(parsed) ? parsed : (parsed.items ?? []);
        const valid = arr
          .filter((entry) => Boolean(entry.content?.trim() || entry.imageDataUrl))
          .map((entry, idx) => ({
            id: entry.id || `wx_imp_${Date.now()}_${idx}`,
            kind: entry.kind ?? (entry.imageDataUrl ? 'photo' : 'text'),
            sourceChannel: 'wechat_agent' as const,
            sourceLabel: entry.sourceLabel?.trim() || '微信 AI 智能体',
            content: entry.content?.trim() || '',
            imageDataUrl: entry.imageDataUrl,
            createdAt: entry.createdAt || getToday(),
          }));
        if (valid.length > 0) {
          addInboxItems(valid);
          setImportText('');
          setShowImportBox(false);
          pushToast(`成功导入 ${valid.length} 条微信智能体资料！`, 'success');
          return;
        }
      } catch {
        // 回退按纯文本导入
      }
    }

    addInboxItem({
      id: `wx_txt_${Date.now()}`,
      kind: 'text',
      sourceChannel: 'wechat_agent',
      sourceLabel: '微信转发导入',
      content: raw,
      createdAt: getToday(),
    });
    setImportText('');
    setShowImportBox(false);
    pushToast('已按微信转发文本导入收集箱！', 'success');
  };

  return (
    <section className="bg-white rounded-3xl p-5 border-2 border-mastered/40 border-b-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-mastered-light border border-mastered/35 flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5 text-mastered-dark" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-slate-800">
                微信 AI 智能体直传桥接（免开网页收集）
              </h2>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-mastered-light text-mastered-dark border border-mastered/30">
                推荐主入口
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-500 mt-1 leading-relaxed">
              平时拍照/语音直接发给你的微信 AI 智能体暂存，周末打开本网页自动拉取并由 <strong>Gemini</strong> 批量结构化入库。
            </p>
          </div>
        </div>
      </div>

      {/* 云端同步地址与 Token 配置 */}
      <div className="rounded-2xl bg-canvas border-2 border-card-border p-3.5 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-8">
            <label
              htmlFor="wx-sync-url"
              className="block text-[11px] font-extrabold text-slate-600 mb-1"
            >
              免费云端同步接口 URL（P2 接入 Cloudflare / Netlify / Supabase）
            </label>
            <input
              id="wx-sync-url"
              type="url"
              value={aiConfig.syncEndpointUrl}
              onChange={(e) => updateAIConfig({ syncEndpointUrl: e.target.value })}
              placeholder="https://your-site.netlify.app/.netlify/functions/inbox"
              className="w-full min-h-[40px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-700 focus:outline-none focus:border-mastered"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
              专属 Sync Token
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={aiConfig.webhookToken}
                onChange={(e) => updateAIConfig({ webhookToken: e.target.value })}
                placeholder="粘贴 Worker 的 SYNC_TOKEN"
                className="flex-1 min-w-0 min-h-[40px] rounded-xl border-2 border-card-border bg-white px-2.5 text-[11px] font-mono font-bold text-slate-600 focus:outline-none focus:border-mastered"
              />
              <button
                type="button"
                title="复制 Token"
                onClick={() => handleCopy(aiConfig.webhookToken, 'token')}
                className="w-10 h-10 rounded-xl border-2 border-card-border bg-white hover:bg-mastered-light text-slate-600 inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                {copiedKey === 'token' ? (
                  <Check className="w-4 h-4 text-mastered-dark" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                title="重新生成 Token"
                onClick={regenerateWebhookToken}
                className="w-10 h-10 rounded-xl border-2 border-card-border bg-white hover:bg-pending-light text-slate-600 inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={aiConfig.autoPullWeChat}
              onChange={(e) => updateAIConfig({ autoPullWeChat: e.target.checked })}
              className="w-4 h-4 accent-mastered cursor-pointer"
            />
            <span>打开收集箱时自动拉取微信智能体新资料</span>
          </label>

          <TactileButton
            variant="surface"
            size="sm"
            onClick={handleManualSync}
            disabled={syncing}
            className="min-h-[38px]"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            立即同步微信投递
          </TactileButton>
        </div>
      </div>

      {/* 本地即刻体验 + 导入微信记录 */}
      <div className="flex flex-wrap gap-2">
        <TactileButton
          variant="success"
          size="sm"
          className="min-h-[42px]"
          onClick={handleSimulateWeChatPush}
        >
          <MessageCircle className="w-4 h-4" />
          模拟微信智能体推送
        </TactileButton>

        <TactileButton
          variant="surface"
          size="sm"
          className="min-h-[42px]"
          onClick={() => setShowImportBox((v) => !v)}
        >
          <ClipboardPaste className="w-4 h-4 text-brand-dark" />
          粘贴微信内容 / JSON 导入
        </TactileButton>

        <button
          type="button"
          onClick={() => setShowProtocol((v) => !v)}
          className="min-h-[42px] px-3 rounded-2xl text-xs font-extrabold text-slate-500 hover:bg-canvas inline-flex items-center gap-1 cursor-pointer ml-auto"
        >
          <span>{showProtocol ? '收起' : '查看'}接入指令</span>
          {showProtocol ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* 粘贴导入框 */}
      {showImportBox && (
        <div className="rounded-2xl border-2 border-brand/30 bg-brand-light/30 p-3.5 space-y-2.5">
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={3}
            placeholder="把微信智能体整理的 JSON（或整段聊天记录）粘贴到这里，一键入队..."
            className="w-full rounded-xl border-2 border-card-border bg-white p-3 text-xs font-semibold text-slate-700 focus:outline-none focus:border-brand resize-y"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImportBox(false)}
              className="px-3 py-1.5 text-xs font-bold text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              取消
            </button>
            <TactileButton variant="primary" size="sm" onClick={handleImportWeChatPayload}>
              确认导入队列
            </TactileButton>
          </div>
        </div>
      )}

      {/* 给微信 AI 智能体的接入指令与 JSON 协议 */}
      {showProtocol && (
        <div className="rounded-2xl border-2 border-dashed border-mastered/40 bg-mastered-light/30 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black text-mastered-dark">
              可直接复制给你的微信 AI 智能体（扣子 / Dify / 企业微信 / iOS 快捷指令）
            </span>
            <button
              type="button"
              onClick={() => handleCopy(agentInstruction, 'prompt')}
              className="min-h-[32px] px-2.5 rounded-xl bg-white border border-mastered/40 text-mastered-dark text-[11px] font-black inline-flex items-center gap-1 cursor-pointer hover:bg-mastered-light"
            >
              {copiedKey === 'prompt' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              复制接入指令
            </button>
          </div>
          <pre className="p-3 rounded-xl bg-slate-900 text-emerald-200 text-[11px] overflow-x-auto leading-relaxed">
            {webhookSpec}
          </pre>
        </div>
      )}
    </section>
  );
}
