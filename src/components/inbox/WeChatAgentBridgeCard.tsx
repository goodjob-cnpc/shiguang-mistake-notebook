import { useState, type FormEvent } from 'react';
import {
  ShieldCheck,
  Lock,
  Unlock,
  RefreshCw,
  LogOut,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Loader2,
  ExternalLink,
  Bot,
  Smartphone,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  getActiveCloudToken,
  hasValidCloudSession,
  loginWithPasscode,
  pullCloudInboxWithMeta,
  resolveSyncEndpointUrl,
  type RawExternalInboxItem,
} from '../../services/aiEngine';
import { TactileButton } from '../ui/TactileButton';

function getToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatExpiry(ts?: number): string {
  if (!ts) return '7 天有效';
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `有效至 ${mm}-${dd} ${hh}:${min}`;
}

export function WeChatAgentBridgeCard() {
  const aiConfig = useAppStore((s) => s.aiConfig);
  const updateAIConfig = useAppStore((s) => s.updateAIConfig);
  const clearCloudSession = useAppStore((s) => s.clearCloudSession);
  const addInboxItem = useAppStore((s) => s.addInboxItem);
  const addInboxItems = useAppStore((s) => s.addInboxItems);
  const pushToast = useAppStore((s) => s.pushToast);

  const [passcode, setPasscode] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showFeishuGuide, setShowFeishuGuide] = useState(false);
  const [showImportBox, setShowImportBox] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [importText, setImportText] = useState('');

  const isUnlocked = hasValidCloudSession(aiConfig);
  const captureCleanUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?mode=capture`
      : '?mode=capture';

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) {
      pushToast('请输入你的个人访问口令', 'warning');
      return;
    }
    setUnlocking(true);
    try {
      const resolvedUrl = resolveSyncEndpointUrl(aiConfig.syncEndpointUrl);
      const { sessionToken, expiresAt } = await loginWithPasscode(
        resolvedUrl,
        passcode,
      );
      updateAIConfig({
        syncEndpointUrl: resolvedUrl,
        cloudSessionToken: sessionToken,
        cloudSessionExpiresAt: expiresAt,
        webhookToken: '',
        autoPullWeChat: true,
        autoOrganize: true,
      });
      setPasscode('');
      pushToast('安全会话已解锁，正在同步飞书收集群...', 'success');

      // 解锁后顺手触发一次即时同步
      const { items: pulled, feishuSync } = await pullCloudInboxWithMeta(
        resolvedUrl,
        sessionToken,
      );
      const added = addInboxItems(pulled);
      if (feishuSync?.error) {
        pushToast(`飞书拉取提示：${feishuSync.error}`, 'warning');
      } else if (added > 0) {
        pushToast(`已拉取 ${added} 条新资料，即将自动批改归档！`, 'success');
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : '口令验证失败，请重试',
        'danger',
      );
    } finally {
      setUnlocking(false);
    }
  };

  const handleManualSync = async () => {
    const activeToken = getActiveCloudToken(aiConfig);
    if (!isUnlocked || !activeToken) {
      pushToast('请先输入个人访问口令解锁云端会话', 'warning');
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
      const msg = err instanceof Error ? err.message : '请稍后重试';
      if (msg.includes('401')) {
        clearCloudSession();
      } else {
        pushToast(`同步失败：${msg}`, 'danger');
      }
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
            {isUnlocked ? (
              <ShieldCheck className="w-5 h-5 text-mastered-dark" />
            ) : (
              <Lock className="w-5 h-5 text-slate-600" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-slate-800">
                全平台速传 &amp; 飞书收集群（安全加密会话）
              </h2>
              <span
                className={[
                  'text-[10px] font-black px-2 py-0.5 rounded-full border',
                  isUnlocked
                    ? 'bg-mastered-light text-mastered-dark border-mastered/30'
                    : 'bg-unverified-light text-slate-500 border-slate-200',
                ].join(' ')}
              >
                {isUnlocked ? '已安全解锁' : '口令锁定中'}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-500 mt-1 leading-relaxed">
              所有后端密钥仅存于 Cloudflare 加密 Secrets；页面与链接均<strong>不暴露任何明文 URL 或 Token</strong>，输入个人口令后签发 7 天 HMAC 临时会话。
            </p>
          </div>
        </div>
      </div>

      {/* 未解锁：显示口令登录表单 */}
      {!isUnlocked ? (
        <form
          onSubmit={(e) => void handleUnlock(e)}
          className="rounded-2xl bg-canvas border-2 border-card-border p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="password"
              autoComplete="current-password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="输入个人访问口令以解锁飞书同步与云端 Gemini"
              className="flex-1 min-h-[44px] rounded-xl border-2 border-card-border bg-white px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
            />
            <TactileButton
              type="submit"
              variant="success"
              size="md"
              disabled={unlocking}
              className="shrink-0 min-h-[44px]"
            >
              {unlocking ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Unlock className="w-4 h-4" />
              )}
              安全解锁
            </TactileButton>
          </div>
          <p className="text-[11px] font-bold text-slate-400">
            防爆破保护已开启：连续输错 5 次自动锁定 15 分钟；未解锁状态下仍可正常使用本地错题本与离线功能。
          </p>
        </form>
      ) : (
        /* 已解锁：零明文密钥状态面板 */
        <div className="rounded-2xl bg-mastered-light/40 border-2 border-mastered/30 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-black text-mastered-dark inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                云端安全会话已解锁（凭证已隐藏脱敏，{formatExpiry(aiConfig.cloudSessionExpiresAt)}）
              </span>
            </div>

            <button
              type="button"
              onClick={clearCloudSession}
              className="min-h-[34px] px-3 rounded-xl bg-white border border-card-border text-xs font-extrabold text-slate-600 hover:text-danger hover:border-danger/40 inline-flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              锁定退出
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-mastered/20">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiConfig.autoPullWeChat}
                  onChange={(e) => updateAIConfig({ autoPullWeChat: e.target.checked })}
                  className="w-4 h-4 accent-mastered cursor-pointer"
                />
                <span>自动拉取飞书 / 云端新资料</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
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
              onClick={() => void handleManualSync()}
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
      )}

      {/* 常用操作按钮（均不带任何 Token 参数） */}
      <div className="flex flex-wrap gap-2">
        <TactileButton
          variant="surface"
          size="sm"
          className="min-h-[42px]"
          onClick={() => window.open(captureCleanUrl, '_blank', 'noopener,noreferrer')}
        >
          <Smartphone className="w-4 h-4 text-brand-dark" />
          打开手机速传页
          <ExternalLink className="w-3.5 h-3.5 opacity-60" />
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
          onClick={() => setShowAdvanced((v) => !v)}
          className="min-h-[42px] px-3 rounded-2xl text-xs font-extrabold text-slate-500 hover:bg-canvas inline-flex items-center gap-1 cursor-pointer"
        >
          <span>高级设置</span>
          {showAdvanced ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setShowFeishuGuide((v) => !v)}
          className="min-h-[42px] px-3 rounded-2xl text-xs font-extrabold text-brand-dark hover:bg-brand-light inline-flex items-center gap-1 cursor-pointer ml-auto"
        >
          <Bot className="w-4 h-4" />
          <span>{showFeishuGuide ? '收起' : '飞书'}使用说明</span>
          {showFeishuGuide ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* 默认折叠且密码掩码的高级设置 */}
      {showAdvanced && (
        <div className="rounded-2xl border-2 border-card-border bg-canvas p-3.5 space-y-2">
          <label
            htmlFor="adv-sync-url"
            className="block text-[11px] font-extrabold text-slate-600"
          >
            自定义云端同步地址（默认隐藏脱敏，一般无需修改）
          </label>
          <input
            id="adv-sync-url"
            type="password"
            autoComplete="off"
            value={aiConfig.syncEndpointUrl}
            onChange={(e) => updateAIConfig({ syncEndpointUrl: e.target.value })}
            placeholder="https://..."
            className="w-full min-h-[40px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-700 focus:outline-none focus:border-brand"
          />
          <p className="text-[11px] font-bold text-slate-400">
            为防止旁人截屏泄露，主界面已移除所有静态 Token 展示与复制入口；如需吊销全部已登录设备，请直接轮换 Worker 的 APP_PASSCODE / SESSION_SECRET。
          </p>
        </div>
      )}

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

      {/* 飞书收集群说明 */}
      {showFeishuGuide && (
        <div className="rounded-2xl border-2 border-dashed border-brand/35 bg-brand-light/30 p-3.5 space-y-2 text-xs font-semibold text-slate-700">
          <div className="font-black text-brand-dark">
            飞书「专属收集群」主动拉取模式（零回调、免域名、免备案）
          </div>
          <ol className="list-decimal pl-4 space-y-1 leading-relaxed text-[11px] sm:text-xs">
            <li>iPhone / 安卓 / iPad / 电脑打开个人飞书，往「拾光错题收集箱」群发照片、PDF（≤4MB）、语音或文字。</li>
            <li>回到本网页并保持口令解锁状态，打开页面或切回标签页时自动拉取并由 Gemini 批改/二次校验。</li>
            <li>仅将真正做错的题目归类入库，未批改试卷自动批改，已批改试卷自动二次复核纠偏。</li>
          </ol>
        </div>
      )}
    </section>
  );
}
