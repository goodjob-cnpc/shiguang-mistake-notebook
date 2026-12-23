import { useState } from 'react';
import {
  RefreshCw,
  ClipboardPaste,
  Loader2,
  ExternalLink,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  getActiveCloudToken,
  pullCloudInboxWithMeta,
  resolveSyncEndpointUrl,
  type RawExternalInboxItem,
} from '../../services/aiEngine';
import { TactileButton } from '../ui/TactileButton';

function getToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function WeChatAgentBridgeCard() {
  const authUser = useAppStore((s) => s.authUser);
  const authToken = useAppStore((s) => s.authToken);
  const aiConfig = useAppStore((s) => s.aiConfig);
  const logoutAccount = useAppStore((s) => s.logoutAccount);
  const addInboxItem = useAppStore((s) => s.addInboxItem);
  const addInboxItems = useAppStore((s) => s.addInboxItems);
  const pushToast = useAppStore((s) => s.pushToast);

  const [syncing, setSyncing] = useState(false);
  const [showImportBox, setShowImportBox] = useState(false);
  const [importText, setImportText] = useState('');

  const captureCleanUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?mode=capture`
      : '?mode=capture';

  const handleManualSync = async () => {
    const activeToken = authToken || getActiveCloudToken(aiConfig);
    if (!activeToken) {
      pushToast('登录状态已过期，请重新登录', 'warning');
      return;
    }
    setSyncing(true);
    try {
      const { items: pulled, feishuSync } = await pullCloudInboxWithMeta(
        resolveSyncEndpointUrl(aiConfig.syncEndpointUrl),
        activeToken,
      );
      const added = addInboxItems(pulled);
      if (feishuSync?.error) {
        pushToast(
          added > 0
            ? `已同步 ${added} 条新资料，部分外部渠道暂未联通`
            : '已检查专属收集箱，外部渠道稍后再试',
          'warning',
        );
      } else {
        pushToast(
          added > 0
            ? `已同步 ${added} 条新资料！`
            : '专属收集箱已是最新，暂无新资料',
          added > 0 ? 'success' : 'info',
        );
      }
      if (added > 0) {
        window.dispatchEvent(new Event('shiguang:trigger-auto-pipeline'));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '请稍后重试';
      if (msg.includes('401')) {
        logoutAccount(true);
        pushToast('登录已过期，请重新登录', 'warning');
      } else {
        pushToast(`同步失败：${msg}`, 'danger');
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleImportPayload = () => {
    const raw = importText.trim();
    if (!raw) {
      pushToast('请先粘贴文本内容', 'warning');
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
    pushToast('已导入待整理队列！', 'success');
  };

  return (
    <section className="bg-white rounded-3xl p-5 border-2 border-mastered/35 border-b-4 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-2xl bg-mastered-light border border-mastered/30 flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5 text-mastered-dark" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-black text-slate-800">
            多端快捷收集
          </h2>
          <p className="text-xs font-semibold text-slate-500 mt-1 leading-relaxed">
            手机拍照、PDF 或文字会自动同步到「{authUser?.displayName || authUser?.username || '当前账号'}」的专属收集箱，打开网页自动批改归档。
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <TactileButton
          variant="primary"
          size="sm"
          className="min-h-[42px]"
          onClick={() => window.open(captureCleanUrl, '_blank', 'noopener,noreferrer')}
        >
          <Smartphone className="w-4 h-4" />
          打开手机速传页
          <ExternalLink className="w-3.5 h-3.5 opacity-80" />
        </TactileButton>

        <TactileButton
          variant="surface"
          size="sm"
          className="min-h-[42px]"
          onClick={() => void handleManualSync()}
          disabled={syncing}
        >
          {syncing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RefreshCw className="w-4 h-4 text-mastered-dark" />
          )}
          立即同步新资料
        </TactileButton>

        <TactileButton
          variant="surface"
          size="sm"
          className="min-h-[42px]"
          onClick={() => setShowImportBox((v) => !v)}
        >
          <ClipboardPaste className="w-4 h-4 text-slate-600" />
          粘贴文字 / 导入
        </TactileButton>
      </div>

      {showImportBox && (
        <div className="rounded-2xl border-2 border-brand/30 bg-brand-light/30 p-3.5 space-y-2.5">
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={3}
            placeholder="粘贴题干、反思记录或聊天文字到这里，一键导入整理队列..."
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
            <TactileButton variant="primary" size="sm" onClick={handleImportPayload}>
              确认导入队列
            </TactileButton>
          </div>
        </div>
      )}
    </section>
  );
}
