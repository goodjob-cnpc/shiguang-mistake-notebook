import { useEffect, useState } from 'react';
import {
  X,
  Sparkles,
  KeyRound,
  Cpu,
  HardDrive,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Save,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  getActiveCloudToken,
  getWorkerGeminiProxyUrl,
  hasCloudGeminiProxy,
  testGeminiConnection,
  testOpenAIConnection,
} from '../../services/aiEngine';
import { TactileButton } from '../ui/TactileButton';

const GEMINI_MODEL_PRESETS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-3-flash-preview',
  'gemini-4-hydrogen',
];

const OPENAI_MODEL_PRESETS = [
  'gpt-4o-mini',
  'gpt-4o',
  'gpt-4.1-mini',
];

interface TestFeedback {
  status: 'idle' | 'loading' | 'ok' | 'error';
  message?: string;
}

export function AISettingsModal() {
  const isOpen = useAppStore((s) => s.isAISettingsOpen);
  const aiConfig = useAppStore((s) => s.aiConfig);
  const closeAISettings = useAppStore((s) => s.closeAISettings);
  const updateAIConfig = useAppStore((s) => s.updateAIConfig);
  const pushToast = useAppStore((s) => s.pushToast);

  const [geminiEnabled, setGeminiEnabled] = useState(aiConfig.gemini.enabled);
  const [geminiKey, setGeminiKey] = useState(aiConfig.gemini.apiKey);
  const [geminiModel, setGeminiModel] = useState(aiConfig.gemini.model);
  const [geminiBaseUrl, setGeminiBaseUrl] = useState(aiConfig.gemini.baseUrl);

  const [openaiEnabled, setOpenaiEnabled] = useState(aiConfig.openai.enabled);
  const [openaiKey, setOpenaiKey] = useState(aiConfig.openai.apiKey);
  const [openaiModel, setOpenaiModel] = useState(aiConfig.openai.model);
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState(aiConfig.openai.baseUrl);

  const [enableLocalFallback, setEnableLocalFallback] = useState(
    aiConfig.enableLocalFallback,
  );

  const [geminiTest, setGeminiTest] = useState<TestFeedback>({ status: 'idle' });
  const [openaiTest, setOpenaiTest] = useState<TestFeedback>({ status: 'idle' });

  useEffect(() => {
    if (isOpen) {
      setGeminiEnabled(aiConfig.gemini.enabled);
      setGeminiKey(aiConfig.gemini.apiKey);
      setGeminiModel(aiConfig.gemini.model);
      setGeminiBaseUrl(aiConfig.gemini.baseUrl);

      setOpenaiEnabled(aiConfig.openai.enabled);
      setOpenaiKey(aiConfig.openai.apiKey);
      setOpenaiModel(aiConfig.openai.model);
      setOpenaiBaseUrl(aiConfig.openai.baseUrl);

      setEnableLocalFallback(aiConfig.enableLocalFallback);
      setGeminiTest({ status: 'idle' });
      setOpenaiTest({ status: 'idle' });
    }
  }, [isOpen, aiConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAISettings();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closeAISettings]);

  if (!isOpen) return null;

  const handleTestGemini = async () => {
    setGeminiTest({ status: 'loading' });
    const proxyUrl = getWorkerGeminiProxyUrl(aiConfig.syncEndpointUrl);
    const activeToken = getActiveCloudToken(aiConfig);
    const proxy =
      proxyUrl && activeToken ? { proxyUrl, token: activeToken } : undefined;
    const result = await testGeminiConnection(
      {
        enabled: geminiEnabled,
        apiKey: geminiKey,
        model: geminiModel,
        baseUrl: geminiBaseUrl,
      },
      proxy,
    );
    setGeminiTest({
      status: result.ok ? 'ok' : 'error',
      message: result.message,
    });
  };

  const handleTestOpenAI = async () => {
    setOpenaiTest({ status: 'loading' });
    const result = await testOpenAIConnection({
      enabled: openaiEnabled,
      apiKey: openaiKey,
      model: openaiModel,
      baseUrl: openaiBaseUrl,
    });
    setOpenaiTest({
      status: result.ok ? 'ok' : 'error',
      message: result.message,
    });
  };

  const handleSave = () => {
    updateAIConfig({
      gemini: {
        enabled: geminiEnabled,
        apiKey: geminiKey.trim(),
        model: geminiModel.trim() || 'gemini-3.5-flash-lite',
        baseUrl:
          geminiBaseUrl.trim() ||
          'https://generativelanguage.googleapis.com/v1beta',
      },
      openai: {
        enabled: openaiEnabled,
        apiKey: openaiKey.trim(),
        model: openaiModel.trim() || 'gpt-4o-mini',
        baseUrl: openaiBaseUrl.trim() || 'https://api.openai.com/v1',
      },
      enableLocalFallback,
    });
    closeAISettings();
    pushToast('AI 引擎优先级配置已保存（仅存本机浏览器）', 'success');
  };

  return (
    <div
      className="no-print fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAISettings();
      }}
    >
      <div className="bg-white rounded-3xl border-2 border-card-border border-b-4 shadow-2xl w-full max-w-2xl p-5 sm:p-6 my-auto animate-pop space-y-4">
        {/* 头部 */}
        <div className="flex items-start justify-between gap-3 pb-3.5 border-b-2 border-card-border">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-advanced-light border-2 border-advanced/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-advanced-dark" />
            </div>
            <div>
              <h2
                id="ai-settings-title"
                className="text-lg font-black text-slate-800 leading-tight"
              >
                AI 引擎优先级设置
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                自动按 <strong>1. Gemini → 2. OpenAI → 3. 本地兜底</strong> 顺序尝试与降级
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeAISettings}
            aria-label="关闭 AI 设置"
            className="w-10 h-10 rounded-2xl bg-unverified-light border border-slate-200 text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3.5 max-h-[62vh] overflow-y-auto pr-1">
          {/* 优先级 1：Google AI Studio (Gemini) */}
          <div className="rounded-2xl border-2 border-brand/35 bg-brand-light/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-brand text-white text-[11px] font-black">
                  优先级 1
                </span>
                <span className="text-sm font-black text-slate-800 inline-flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-brand-dark" />
                  Google AI Studio (Gemini)
                </span>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-700 cursor-pointer">
                <span>启用</span>
                <input
                  type="checkbox"
                  checked={geminiEnabled}
                  onChange={(e) => setGeminiEnabled(e.target.checked)}
                  className="w-4 h-4 accent-brand cursor-pointer"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {hasCloudGeminiProxy(aiConfig) && (
                <div className="sm:col-span-2 rounded-xl bg-mastered-light border border-mastered/35 px-3 py-2 text-[11px] font-bold text-mastered-dark">
                  已通过安全口令会话启用云端 Gemini 代理（API Key 仅存于后端加密 Secrets，本机无需重复填写）。
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  API Key（免费额度充足，推荐拍卷 OCR / LaTeX 公式识别）
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="粘贴 Google AI Studio 密钥（AIzaSy... 或 AQ....）"
                  className="w-full min-h-[42px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  模型名称
                </label>
                <input
                  type="text"
                  list="gemini-model-presets"
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-brand"
                />
                <datalist id="gemini-model-presets">
                  {GEMINI_MODEL_PRESETS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  Base URL（默认官方接口）
                </label>
                <input
                  type="text"
                  value={geminiBaseUrl}
                  onChange={(e) => setGeminiBaseUrl(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-700 focus:outline-none focus:border-brand"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold flex items-center gap-1.5 min-h-[20px]">
                {geminiTest.status === 'ok' && (
                  <span className="text-mastered-dark inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {geminiTest.message}
                  </span>
                )}
                {geminiTest.status === 'error' && (
                  <span className="text-danger-dark inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {geminiTest.message}
                  </span>
                )}
              </div>

              <TactileButton
                variant="surface"
                size="sm"
                onClick={handleTestGemini}
                disabled={geminiTest.status === 'loading'}
              >
                {geminiTest.status === 'loading' && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                测试 Gemini 连通性
              </TactileButton>
            </div>
          </div>

          {/* 优先级 2：OpenAI 兼容接口 */}
          <div className="rounded-2xl border-2 border-pending/40 bg-pending-light/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-pending text-amber-950 text-[11px] font-black">
                  优先级 2
                </span>
                <span className="text-sm font-black text-slate-800 inline-flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-pending-dark" />
                  OpenAI（兼容官方或中转 / 智谱 / 百炼）
                </span>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-700 cursor-pointer">
                <span>启用</span>
                <input
                  type="checkbox"
                  checked={openaiEnabled}
                  onChange={(e) => setOpenaiEnabled(e.target.checked)}
                  className="w-4 h-4 accent-pending cursor-pointer"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  API Key（Gemini 未配置或失败时自动切换至此）
                </label>
                <input
                  type="password"
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder="sk-..."
                  className="w-full min-h-[42px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-pending"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  模型名称
                </label>
                <input
                  type="text"
                  list="openai-model-presets"
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-pending"
                />
                <datalist id="openai-model-presets">
                  {OPENAI_MODEL_PRESETS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  Base URL
                </label>
                <input
                  type="text"
                  value={openaiBaseUrl}
                  onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-700 focus:outline-none focus:border-pending"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold flex items-center gap-1.5 min-h-[20px]">
                {openaiTest.status === 'ok' && (
                  <span className="text-mastered-dark inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {openaiTest.message}
                  </span>
                )}
                {openaiTest.status === 'error' && (
                  <span className="text-danger-dark inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {openaiTest.message}
                  </span>
                )}
              </div>

              <TactileButton
                variant="surface"
                size="sm"
                onClick={handleTestOpenAI}
                disabled={openaiTest.status === 'loading'}
              >
                {openaiTest.status === 'loading' && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                测试 OpenAI 连通性
              </TactileButton>
            </div>
          </div>

          {/* 优先级 3：本地离线兜底引擎 */}
          <div className="rounded-2xl border-2 border-mastered/35 bg-mastered-light/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-mastered text-white text-[11px] font-black">
                  优先级 3
                </span>
                <span className="text-sm font-black text-slate-800 inline-flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4 text-mastered-dark" />
                  本地离线兜底引擎
                </span>
              </div>
              <p className="text-[11px] font-semibold text-slate-600 leading-relaxed">
                未填 Key 或云端接口报错/超时时自动降级，零费用也能跑通收集箱整理与入库全闭环。
              </p>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-700 cursor-pointer shrink-0">
              <span>自动兜底</span>
              <input
                type="checkbox"
                checked={enableLocalFallback}
                onChange={(e) => setEnableLocalFallback(e.target.checked)}
                className="w-4 h-4 accent-mastered cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* 底部隐私说明与保存 */}
        <div className="pt-3 border-t-2 border-card-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
            <ShieldCheck className="w-4 h-4 text-mastered shrink-0" />
            <span>所有 API Key 仅保存在本机浏览器 localStorage，直连官方接口</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <TactileButton variant="surface" onClick={closeAISettings}>
              取消
            </TactileButton>
            <TactileButton variant="success" onClick={handleSave}>
              <Save className="w-4 h-4" />
              保存设置
            </TactileButton>
          </div>
        </div>
      </div>
    </div>
  );
}
