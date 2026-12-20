import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  FileText,
  Mic,
  Square,
  Send,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Loader2,
  Cloud,
  HardDrive,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { compressImageFile } from '../utils/imageUtils';
import { XiaoSiFox } from '../components/mascot/XiaoSiFox';
import { TactileButton } from '../components/ui/TactileButton';

const MAX_ATTACHMENT_BYTES = 4_000_000;

function getToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, base64] = dataUrl.split(',');
  const mimeMatch = meta?.match(/^data:([^;]+);base64$/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64 ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

interface CaptureLog {
  id: string;
  label: string;
  mode: 'cloud' | 'local';
  time: string;
}

export function QuickCaptureView() {
  const aiConfig = useAppStore((s) => s.aiConfig);
  const updateAIConfig = useAppStore((s) => s.updateAIConfig);
  const addInboxItem = useAppStore((s) => s.addInboxItem);

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const [text, setText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [logs, setLogs] = useState<CaptureLog[]>([]);
  const [configLoadedFromHash, setConfigLoadedFromHash] = useState(false);

  // 自动读取 URL hash 中的 #endpoint=...&token=... 并写入 localStorage，随后清除 hash
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || hash.length < 2) return;
    const params = new URLSearchParams(hash.slice(1));
    const endpoint = params.get('endpoint')?.trim();
    const token = params.get('token')?.trim();
    if (endpoint || token) {
      updateAIConfig({
        ...(endpoint ? { syncEndpointUrl: endpoint } : {}),
        ...(token ? { webhookToken: token } : {}),
      });
      setConfigLoadedFromHash(true);
      setStatusMsg({
        type: 'success',
        text: '已自动导入云端同步配置，本机可直接免登录速传！',
      });
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }, [updateAIConfig]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const hasCloudConfig = Boolean(aiConfig.syncEndpointUrl.trim());

  const pushLog = (label: string, mode: 'cloud' | 'local') => {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setLogs((prev) => [{ id: `${Date.now()}`, label, mode, time }, ...prev].slice(0, 6));
  };

  const uploadToCloudOrLocal = async (params: {
    kind: 'photo' | 'pdf' | 'audio' | 'text';
    sourceLabel: string;
    content: string;
    file?: Blob;
    fileName?: string;
    mimeType?: string;
    imageDataUrl?: string;
    attachmentDataUrl?: string;
  }) => {
    setUploading(true);
    setStatusMsg(null);
    const noteText = text.trim() || params.content;

    try {
      const endpoint = aiConfig.syncEndpointUrl.trim();
      if (endpoint) {
        const form = new FormData();
        form.append('kind', params.kind);
        form.append('sourceChannel', 'quick_capture');
        form.append('sourceLabel', params.sourceLabel);
        form.append('content', noteText);
        if (params.file) {
          form.append('file', params.file, params.fileName || 'upload.bin');
        }

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: aiConfig.webhookToken.trim()
            ? { 'X-Shiguang-Token': aiConfig.webhookToken.trim() }
            : undefined,
          body: form,
        });

        if (!res.ok) {
          throw new Error(`云端返回 HTTP ${res.status}`);
        }
        setText('');
        setStatusMsg({
          type: 'success',
          text: `已上传至云端收集箱（${params.sourceLabel}），周末打开电脑自动拉取整理！`,
        });
        pushLog(params.sourceLabel, 'cloud');
        return;
      }

      // 未配置云端地址时保存在本机队列
      addInboxItem({
        id: `qc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        kind: params.kind,
        sourceChannel: 'quick_capture',
        sourceLabel: params.sourceLabel,
        content: noteText,
        imageDataUrl: params.imageDataUrl,
        attachmentDataUrl: params.attachmentDataUrl,
        attachmentName: params.fileName,
        attachmentMimeType: params.mimeType,
        createdAt: getToday(),
      });
      setText('');
      setStatusMsg({
        type: 'warning',
        text: '当前未配置云端地址，已暂存本机收集箱（可通过电脑端复制专属速传链接自动绑定）。',
      });
      pushLog(params.sourceLabel, 'local');
    } catch (err) {
      // 网络失败时兜底存入本机队列
      addInboxItem({
        id: `qc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        kind: params.kind,
        sourceChannel: 'quick_capture',
        sourceLabel: `${params.sourceLabel}（离线暂存）`,
        content: noteText,
        imageDataUrl: params.imageDataUrl,
        attachmentDataUrl: params.attachmentDataUrl,
        attachmentName: params.fileName,
        attachmentMimeType: params.mimeType,
        createdAt: getToday(),
      });
      setStatusMsg({
        type: 'error',
        text: `云端上传失败（${err instanceof Error ? err.message : '网络异常'}），已自动暂存本机收集箱。`,
      });
      pushLog(params.sourceLabel, 'local');
    } finally {
      setUploading(false);
    }
  };

  const handleImageFile = async (file: File, label: string) => {
    try {
      setUploading(true);
      const compressedDataUrl = await compressImageFile(file);
      const blob = dataUrlToBlob(compressedDataUrl);
      await uploadToCloudOrLocal({
        kind: 'photo',
        sourceLabel: label,
        content: '（速传试卷/错题照片，待 Gemini 识别题干与公式）',
        file: blob,
        fileName: 'capture.jpg',
        mimeType: 'image/jpeg',
        imageDataUrl: compressedDataUrl,
      });
    } catch (err) {
      setUploading(false);
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : '图片处理失败',
      });
    }
  };

  const handlePdfFile = async (file: File) => {
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setStatusMsg({
        type: 'error',
        text: 'PDF 超过 4MB，请压缩或分拆后再上传。',
      });
      return;
    }
    try {
      const dataUrl = await readBlobAsDataUrl(file);
      await uploadToCloudOrLocal({
        kind: 'pdf',
        sourceLabel: `全平台速传 · PDF`,
        content: `（PDF 文档：${file.name}，待 Gemini 拆题解析）`,
        file,
        fileName: file.name,
        mimeType: 'application/pdf',
        attachmentDataUrl: dataUrl,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'PDF 读取失败',
      });
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
    setRecordSeconds(0);
  };

  const handleToggleRecord = async () => {
    if (recording) {
      stopRecording();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatusMsg({
        type: 'error',
        text: '当前浏览器不支持录音，请改用系统语音输入法在下方文本框输入。',
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        if (blob.size === 0) return;
        if (blob.size > MAX_ATTACHMENT_BYTES) {
          setStatusMsg({
            type: 'error',
            text: '录音超过 4MB，请分段录制。',
          });
          return;
        }
        const ext = resolvedMime.includes('mp4') ? 'm4a' : 'webm';
        void readBlobAsDataUrl(blob).then((dataUrl) =>
          uploadToCloudOrLocal({
            kind: 'audio',
            sourceLabel: '全平台速传 · 语音',
            content: '（速传语音录音，待 Gemini 听写并归类）',
            file: blob,
            fileName: `voice-${Date.now()}.${ext}`,
            mimeType: resolvedMime,
            attachmentDataUrl: dataUrl,
          }),
        );
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setStatusMsg({
        type: 'error',
        text: '未能开启麦克风，请允许浏览器麦克风权限。',
      });
    }
  };

  const handleSubmitText = () => {
    const cleaned = text.trim();
    if (!cleaned) {
      setStatusMsg({ type: 'warning', text: '请先输入文字内容再发送。' });
      return;
    }
    void uploadToCloudOrLocal({
      kind: 'text',
      sourceLabel: '全平台速传 · 文字',
      content: cleaned,
    });
  };

  const openFullApp = () => {
    window.location.href = window.location.pathname;
  };

  return (
    <div className="min-h-screen bg-canvas px-4 py-5 sm:py-8">
      <div className="max-w-md mx-auto space-y-4">
        {/* 极简顶部 */}
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-pending-light border-2 border-pending/40 flex items-center justify-center shrink-0">
              <XiaoSiFox size={30} mood={uploading ? 'thinking' : 'happy'} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-black text-slate-800 leading-tight truncate">
                拾光速传
              </h1>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold mt-0.5 text-slate-500">
                {hasCloudConfig ? (
                  <>
                    <Cloud className="w-3.5 h-3.5 text-mastered-dark" />
                    <span className="text-mastered-dark">云端收集箱已连接</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3.5 h-3.5 text-pending-dark" />
                    <span className="text-pending-dark">本机暂存模式</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={openFullApp}
            className="min-h-[38px] px-3 rounded-2xl bg-white border-2 border-card-border text-xs font-black text-slate-600 inline-flex items-center gap-1 hover:border-brand transition cursor-pointer shrink-0"
          >
            <span>完整版</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </header>

        {/* 状态反馈 */}
        {statusMsg && (
          <div
            className={[
              'rounded-2xl border-2 p-3 text-xs font-bold flex items-start gap-2',
              statusMsg.type === 'success'
                ? 'bg-mastered-light border-mastered/40 text-mastered-dark'
                : statusMsg.type === 'warning'
                  ? 'bg-pending-light border-pending/40 text-amber-950'
                  : 'bg-danger-light border-danger/40 text-danger',
            ].join(' ')}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{statusMsg.text}</span>
          </div>
        )}

        {configLoadedFromHash && (
          <p className="text-[11px] font-bold text-slate-500 text-center">
            提示：把本页添加到手机桌面或微信浮窗，下次打开直接点按钮即可！
          </p>
        )}

        {/* 隐藏文件选择 */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleImageFile(f, '全平台速传 · 拍卷');
            e.target.value = '';
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleImageFile(f, '全平台速传 · 图片');
            e.target.value = '';
          }}
        />
        <input
          ref={pdfRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handlePdfFile(f);
            e.target.value = '';
          }}
        />

        {/* 四大跨平台采集按钮 */}
        <section className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => cameraRef.current?.click()}
            className="min-h-[104px] rounded-3xl bg-brand text-white border-2 border-brand-dark border-b-4 p-4 flex flex-col items-center justify-center gap-2 font-black text-sm active:translate-y-[2px] active:border-b-2 transition cursor-pointer disabled:opacity-60"
          >
            <Camera className="w-7 h-7" />
            <span>拍试卷</span>
          </button>

          <button
            type="button"
            disabled={uploading}
            onClick={() => galleryRef.current?.click()}
            className="min-h-[104px] rounded-3xl bg-white text-brand-dark border-2 border-card-border border-b-4 p-4 flex flex-col items-center justify-center gap-2 font-black text-sm hover:bg-brand-light active:translate-y-[2px] active:border-b-2 transition cursor-pointer disabled:opacity-60"
          >
            <ImageIcon className="w-7 h-7" />
            <span>选图片</span>
          </button>

          <button
            type="button"
            disabled={uploading}
            onClick={() => pdfRef.current?.click()}
            className="min-h-[104px] rounded-3xl bg-white text-advanced-dark border-2 border-card-border border-b-4 p-4 flex flex-col items-center justify-center gap-2 font-black text-sm hover:bg-advanced-light active:translate-y-[2px] active:border-b-2 transition cursor-pointer disabled:opacity-60"
          >
            <FileText className="w-7 h-7" />
            <span>传 PDF</span>
            <span className="text-[10px] font-bold text-slate-400">≤ 4MB</span>
          </button>

          <button
            type="button"
            disabled={uploading}
            onClick={() => void handleToggleRecord()}
            className={[
              'min-h-[104px] rounded-3xl border-2 border-b-4 p-4 flex flex-col items-center justify-center gap-2 font-black text-sm active:translate-y-[2px] active:border-b-2 transition cursor-pointer disabled:opacity-60',
              recording
                ? 'bg-danger text-white border-red-700 animate-pulse'
                : 'bg-pending-light text-amber-950 border-pending/60',
            ].join(' ')}
          >
            {recording ? (
              <>
                <Square className="w-7 h-7" />
                <span>停止 {recordSeconds}s</span>
              </>
            ) : (
              <>
                <Mic className="w-7 h-7 text-pending-dark" />
                <span>录音语音</span>
              </>
            )}
          </button>
        </section>

        {/* 文本 / 灵感输入 */}
        <section className="bg-white rounded-3xl p-4 border-2 border-card-border border-b-4 space-y-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="顺手写一句题干、错因或学习灵感（也可以先写附言再点上面拍照/传 PDF）..."
            className="w-full rounded-2xl border-2 border-card-border bg-canvas p-3 text-sm font-bold text-slate-700 focus:outline-none focus:border-brand resize-none"
          />
          <TactileButton
            variant="success"
            size="lg"
            fullWidth
            disabled={uploading || !text.trim()}
            onClick={handleSubmitText}
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                正在上传...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                发送文字 / 杂说
              </>
            )}
          </TactileButton>
        </section>

        {/* 本次速传记录 */}
        {logs.length > 0 && (
          <section className="bg-white rounded-3xl p-4 border-2 border-card-border space-y-2">
            <div className="text-xs font-black text-slate-500">本次已投递</div>
            <ul className="space-y-1.5">
              {logs.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between text-xs font-bold text-slate-700 bg-canvas rounded-xl px-3 py-2"
                >
                  <span className="truncate">{entry.label}</span>
                  <span className="text-[11px] shrink-0 ml-2 text-slate-400">
                    {entry.mode === 'cloud' ? '☁️ 已上云' : '📱 本地'} · {entry.time}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="text-center text-[11px] font-bold text-slate-400 pt-1">
          兼容 iOS Safari / Android Chrome / 微信浮窗 · 不填表不分类
        </p>
      </div>
    </div>
  );
}
