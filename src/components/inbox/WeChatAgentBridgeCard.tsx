import { useState } from 'react';
import {
  Smartphone,
  RefreshCw,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCw,
  ClipboardPaste,
  Loader2,
  ExternalLink,
  Bot,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { pullCloudInboxWithMeta, type RawExternalInboxItem } from '../../services/aiEngine';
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
  const [showFeishuGuide, setShowFeishuGuide] = useState(false);
  const [showImportBox, setShowImportBox] = useState(false);
  const [importText, setImportText] = useState('');
  const [copiedKey, setCopiedKey] = useState<'token' | 'capture' | 'bind' | null>(null);

  const originPath =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  const captureBaseUrl = originPath ? `${originPath}?mode=capture` : '?mode=capture';
  const captureMagicLink =
    aiConfig.syncEndpointUrl.trim() || aiConfig.webhookToken.trim()
      ? `${captureBaseUrl}#endpoint=${encodeURIComponent(aiConfig.syncEndpointUrl.trim())}&token=${encodeURIComponent(aiConfig.webhookToken.trim())}`
      : captureBaseUrl;
  const appBindLink = `${originPath}#endpoint=${encodeURIComponent(aiConfig.syncEndpointUrl.trim())}&token=${encodeURIComponent(aiConfig.webhookToken.trim())}`;

  const handleCopy = async (text: string, key: 'token' | 'capture' | 'bind') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      pushToast(
        key === 'token'
          ? '已复制同步 Token'
          : key === 'capture'
            ? '已复制全平台速传专属链接（含自动绑定参数）'
            : '已复制多端一键绑定链接（在新浏览器打开一次即可免配）',
        'success',
      );
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      pushToast('复制失败，请手动选中复制', 'warning');
    }
  };

  const handleManualSync = async () => {
    if (!aiConfig.syncEndpointUrl.trim()) {
      pushToast('请先填写云端同步接口 URL', 'warning');
      return;
    }
    setSyncing(true);
    try {
      const { items: pulled, feishuSync } = await pullCloudInboxWithMeta(
        aiConfig.syncEndpointUrl,
        aiConfig.webhookToken,
      );
      const added = addInboxItems(pulled);
      if (feishuSync?.error) {
        pushToast(
          added > 0
            ? `已同步 ${added} 条，但飞书拉取异常：${feishuSync.error}`
            : `飞书拉取异常：${feishuSync.error}`,
          'warning',
        );
      } else if (feishuSync?.enabled && feishuSync.chatsCount === 0 && added === 0) {
        pushToast('飞书机器人已连通，请先把机器人拉进你的收集群', 'info');
      } else {
        pushToast(
          added > 0
            ? `已从云端 / 飞书收集群同步 ${added} 条新资料！`
            : '已连接云端收集箱，暂无新投递资料',
          added > 0 ? 'success' : 'info',
        );
      }
    } catch (err) {
      pushToast(
        `同步失败：${err instanceof Error ? err.message : '请检查地址或跨域配置'}`,
        'danger',
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleImportWeChatPayload = () => {
    const raw = importText.trim();
    if (!raw) {
      pushToast('请先粘贴 JSON 或聊天文本内容', 'warning');
      return;
    }

    if (raw.startsWith('{') || raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw) as
          | RawExternalInboxItem[]
          | { items?: RawExternalInboxItem[] };
        const arr = Array.isArray(parsed) ? parsed : (parsed.items ?? []);
        const valid = arr
          .filter((entry) =>
            Boolean(entry.content?.trim() || entry.imageDataUrl || entry.attachmentDataUrl),
          )
          .map((entry, idx) => ({
            id: entry.id || `ext_imp_${Date.now()}_${idx}`,
            kind: entry.kind ?? (entry.imageDataUrl ? 'photo' : 'text'),
            sourceChannel: 'quick_capture' as const,
            sourceLabel: entry.sourceLabel?.trim() || '外部导入',
            content: entry.content?.trim() || '',
            imageDataUrl: entry.imageDataUrl,
            attachmentDataUrl: entry.attachmentDataUrl,
            attachmentName: entry.attachmentName,
            attachmentMimeType: entry.attachmentMimeType,
            createdAt: entry.createdAt || getToday(),
          }));
        if (valid.length > 0) {
          addInboxItems(valid);
          setImportText('');
          setShowImportBox(false);
          pushToast(`成功导入 ${valid.length} 条资料！`, 'success');
          return;
        }
      } catch {
        // 回退按纯文本导入
      }
    }

    addInboxItem({
      id: `ext_txt_${Date.now()}`,
      kind: 'text',
      sourceChannel: 'text',
      sourceLabel: '粘贴文本导入',
      content: raw,
      createdAt: getToday(),
    });
    setImportText('');
    setShowImportBox(false);
    pushToast('已按文本导入收集箱！', 'success');
  };

  return (
    <section className="bg-white rounded-3xl p-5 border-2 border-mastered/40 border-b-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-mastered-light border border-mastered/35 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5 text-mastered-dark" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-slate-800">
                全平台速传 &amp; 飞书机器人桥接
              </h2>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-mastered-light text-mastered-dark border border-mastered/30">
                iOS / Android / PC 通用
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-500 mt-1 leading-relaxed">
              支持 <strong>拍照、选图、PDF（≤4MB）、语音录音、文字灵感</strong> 随手投递到 Cloudflare 云端收集箱，周末打开本页自动拉取并由 <strong>Gemini</strong> 批量结构化整理。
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
              Cloudflare Worker 同步接口 URL
            </label>
            <input
              id="wx-sync-url"
              type="url"
              value={aiConfig.syncEndpointUrl}
              onChange={(e) => updateAIConfig({ syncEndpointUrl: e.target.value })}
              placeholder="https://shiguang-wechat-bridge.wechat-bridge.workers.dev/api/inbox"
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
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={aiConfig.autoPullWeChat}
                onChange={(e) => updateAIConfig({ autoPullWeChat: e.target.checked })}
                className="w-4 h-4 accent-mastered cursor-pointer"
              />
              <span>自动拉取飞书 / 云端新资料</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={aiConfig.autoOrganize ?? true}
                onChange={(e) => updateAIConfig({ autoOrganize: e.target.checked })}
                className="w-4 h-4 accent-brand cursor-pointer"
              />
              <span>拉取后自动批改并归档（免点击）</span>
            </label>
          </div>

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
            立即同步云端收集箱
          </TactileButton>
        </div>
      </div>

      {/* 主推操作：全平台速传链接 + 预览 + 粘贴导入 + 飞书配置 */}
      <div className="flex flex-wrap gap-2">
        <TactileButton
          variant="success"
          size="sm"
          className="min-h-[42px]"
          onClick={() => void handleCopy(captureMagicLink, 'capture')}
        >
          {copiedKey === 'capture' ? (
            <Check className="w-4 h-4" />
          ) : (
            <Copy className="w-4 h-4" />
          )}
          复制手机速传链接
        </TactileButton>

        <TactileButton
          variant="surface"
          size="sm"
          className="min-h-[42px]"
          onClick={() => window.open(captureMagicLink, '_blank', 'noopener,noreferrer')}
        >
          <ExternalLink className="w-4 h-4 text-brand-dark" />
          打开速传页预览
        </TactileButton>

        <TactileButton
          variant="surface"
          size="sm"
          className="min-h-[42px]"
          onClick={() => void handleCopy(appBindLink, 'bind')}
        >
          {copiedKey === 'bind' ? (
            <Check className="w-4 h-4 text-mastered-dark" />
          ) : (
            <Copy className="w-4 h-4 text-advanced-dark" />
          )}
          复制多端一键绑定链接
        </TactileButton>

        <TactileButton
          variant="surface"
          size="sm"
          className="min-h-[42px]"
          onClick={() => setShowImportBox((v) => !v)}
        >
          <ClipboardPaste className="w-4 h-4 text-slate-600" />
          粘贴导入
        </TactileButton>

        <button
          type="button"
          onClick={() => setShowFeishuGuide((v) => !v)}
          className="min-h-[42px] px-3 rounded-2xl text-xs font-extrabold text-brand-dark hover:bg-brand-light inline-flex items-center gap-1 cursor-pointer ml-auto"
        >
          <Bot className="w-4 h-4" />
          <span>{showFeishuGuide ? '收起' : '飞书'}机器人配置</span>
          {showFeishuGuide ? (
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
            placeholder="粘贴 JSON 或整段聊天文字到这里，一键导入队列..."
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

      {/* 飞书收集群主动拉取（免回调）4步指引 */}
      {showFeishuGuide && (
        <div className="rounded-2xl border-2 border-dashed border-brand/35 bg-brand-light/30 p-3.5 space-y-2.5 text-xs font-semibold text-slate-700">
          <div className="font-black text-brand-dark">
            飞书「专属收集群」主动拉取模式（零回调、免域名、免备案、iOS/Android/PC 通用）
          </div>
          <ol className="list-decimal pl-4 space-y-1.5 leading-relaxed text-[11px] sm:text-xs">
            <li>
              登录飞书开放平台（open.feishu.cn）新建 1 个自建应用（个人免费团队可用），开启「机器人」能力。
            </li>
            <li>
              在「权限管理」中勾选以下 4 个只读/资源权限：
              <div className="flex flex-wrap gap-1.5 mt-1">
                <code className="px-1.5 py-0.5 bg-white border border-card-border rounded text-[11px]">im:chat:readonly</code>
                <code className="px-1.5 py-0.5 bg-white border border-card-border rounded text-[11px]">im:message:readonly</code>
                <code className="px-1.5 py-0.5 bg-white border border-card-border rounded text-[11px]">im:message.group_msg</code>
                <code className="px-1.5 py-0.5 bg-white border border-card-border rounded text-[11px]">im:resource</code>
              </div>
            </li>
            <li>
              在「版本管理与发布」发布版本 <code>1.0.0</code>（无需配置事件订阅或回调地址！），将 <code>App ID</code> 与 <code>App Secret</code> 写入 Worker Secret。
            </li>
            <li>
              在飞书新建一个「拾光错题收集箱」群聊并拉入该机器人，以后直接往群里发照片、PDF、语音或文字，点击上方「立即同步云端收集箱」即可自动拉回并去重。
            </li>
          </ol>
          <p className="text-[11px] text-mastered-dark bg-mastered-light border border-mastered/30 rounded-xl p-2 leading-relaxed">
            <strong>无需回调 URL：</strong>由 Cloudflare Worker 主动调用 <code>open.feishu.cn</code> 拉取，彻底避开企业微信 <code>-30065</code> 回调失败问题。
          </p>
        </div>
      )}
    </section>
  );
}
