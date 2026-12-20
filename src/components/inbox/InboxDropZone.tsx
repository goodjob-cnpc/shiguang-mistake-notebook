import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Camera,
  Upload,
  Mic,
  Square,
  Send,
  FileText,
  ImagePlus,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { compressImageFile } from '../../utils/imageUtils';
import { TactileButton } from '../ui/TactileButton';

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

export function InboxDropZone() {
  const addInboxItem = useAppStore((s) => s.addInboxItem);
  const pushToast = useAppStore((s) => s.pushToast);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const [textInput, setTextInput] = useState('');
  const [dragging, setDragging] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [compressing, setCompressing] = useState(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const enqueueImageBlob = async (
    file: Blob,
    sourceChannel: 'camera' | 'upload' | 'paste',
    sourceLabel: string,
  ) => {
    setCompressing(true);
    try {
      const dataUrl = await compressImageFile(file);
      addInboxItem({
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        kind: sourceChannel === 'paste' ? 'screenshot' : 'photo',
        sourceChannel,
        sourceLabel,
        content: textInput.trim() || '（待 AI 识别图片题干与原错解）',
        imageDataUrl: dataUrl,
        createdAt: getToday(),
      });
      if (textInput.trim()) setTextInput('');
      pushToast(`已收入 1 张试卷图（${sourceLabel}，已自动压缩）`, 'info');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : '图片处理失败，请重试',
        'danger',
      );
    } finally {
      setCompressing(false);
    }
  };

  const enqueuePdfFile = async (file: File) => {
    if (file.size > MAX_ATTACHMENT_BYTES) {
      pushToast('PDF 超过 4MB，请压缩或拆分后上传', 'warning');
      return;
    }
    try {
      const dataUrl = await readBlobAsDataUrl(file);
      addInboxItem({
        id: `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        kind: 'pdf',
        sourceChannel: 'upload',
        sourceLabel: 'PDF 试卷导入',
        content: textInput.trim() || `（PDF 文档：${file.name}，待 Gemini 拆题解析）`,
        attachmentDataUrl: dataUrl,
        attachmentName: file.name,
        attachmentMimeType: 'application/pdf',
        createdAt: getToday(),
      });
      if (textInput.trim()) setTextInput('');
      pushToast(`已收入 PDF：${file.name}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'PDF 读取失败', 'danger');
    }
  };

  // 支持全局 Ctrl+V / Cmd+V 粘贴截图直接入队
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        const hasImage = Array.from(e.clipboardData?.items ?? []).some((item) =>
          item.type.startsWith('image/'),
        );
        if (!hasImage) return;
      }

      const items = Array.from(e.clipboardData?.items ?? []);
      const imageItem = items.find((item) => item.type.startsWith('image/'));
      if (imageItem) {
        const blob = imageItem.getAsFile();
        if (blob) {
          e.preventDefault();
          void enqueueImageBlob(blob, 'paste', '剪贴板截图');
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const allFiles = Array.from(e.dataTransfer.files);
    const imageFiles = allFiles.filter((f) => f.type.startsWith('image/'));
    const pdfFiles = allFiles.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (imageFiles.length === 0 && pdfFiles.length === 0) {
      pushToast('请拖入 JPG / PNG 图片或 PDF 试卷（≤ 4MB）', 'warning');
      return;
    }
    imageFiles.forEach((file) => {
      void enqueueImageBlob(file, 'upload', '电脑拖拽导入');
    });
    pdfFiles.forEach((file) => {
      void enqueuePdfFile(file);
    });
  };

  const handleSubmitText = () => {
    const val = textInput.trim();
    if (!val) {
      pushToast('先输入一句话思考、杂说或题干哦', 'warning');
      return;
    }
    addInboxItem({
      id: `txt_${Date.now()}`,
      kind: 'text',
      sourceChannel: 'text',
      sourceLabel: '随手文本录入',
      content: val,
      createdAt: getToday(),
    });
    setTextInput('');
    pushToast('已丢进待整理队列！', 'info');
  };

  const handleToggleRecord = async () => {
    if (recording) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setRecording(false);
      setRecordSeconds(0);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      pushToast('当前浏览器不支持录音，请使用 Chrome / Safari 或手机速传页', 'warning');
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
          pushToast('录音超过 4MB，请分段录制', 'warning');
          return;
        }
        const ext = resolvedMime.includes('mp4') ? 'm4a' : 'webm';
        void readBlobAsDataUrl(blob).then((dataUrl) => {
          addInboxItem({
            id: `aud_${Date.now()}`,
            kind: 'audio',
            sourceChannel: 'voice',
            sourceLabel: '语音录音',
            content: textInput.trim() || '（语音录音，待 Gemini 听写并归类）',
            attachmentDataUrl: dataUrl,
            attachmentName: `voice-${Date.now()}.${ext}`,
            attachmentMimeType: resolvedMime,
            createdAt: getToday(),
          });
          if (textInput.trim()) setTextInput('');
          pushToast('录音已入队，可交由 Gemini 自动听写归档', 'success');
        });
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
      pushToast('正在录音，再次点击停止并自动入队...', 'info');
    } catch {
      pushToast('未能开启麦克风，请允许浏览器麦克风权限', 'warning');
      setRecording(false);
    }
  };

  return (
    <section className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-4">
      <div className="flex items-center gap-2">
        <ImagePlus className="w-5 h-5 text-brand-dark" />
        <h2 className="text-sm sm:text-base font-black text-slate-800">
          网页端全能入口（拍照 / 图片 / PDF / 录音 / 粘贴截图）
        </h2>
      </div>

      {/* 隐藏文件输入 */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void enqueueImageBlob(file, 'camera', '手机拍照');
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          Array.from(e.target.files ?? []).forEach((file) => {
            void enqueueImageBlob(file, 'upload', '相册/图片上传');
          });
          e.target.value = '';
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          Array.from(e.target.files ?? []).forEach((file) => {
            void enqueuePdfFile(file);
          });
          e.target.value = '';
        }}
      />

      {/* 拖拽 & 粘贴上传区 */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={[
          'rounded-2xl border-2 border-dashed p-5 text-center transition space-y-3',
          dragging
            ? 'border-brand bg-brand-light'
            : 'border-card-border bg-canvas hover:border-brand/50',
        ].join(' ')}
      >
        <div className="text-xs sm:text-sm font-bold text-slate-600">
          {compressing
            ? '正在压缩试卷图片以节省存储...'
            : '拖入试卷照片 / PDF（≤ 4MB），或直接按 Ctrl+V / Cmd+V 粘贴截图'}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <TactileButton
            variant="primary"
            size="sm"
            className="min-h-[42px]"
            onClick={() => cameraInputRef.current?.click()}
          >
            <Camera className="w-4 h-4" />
            拍试卷
          </TactileButton>
          <TactileButton
            variant="surface"
            size="sm"
            className="min-h-[42px]"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-4 h-4" />
            上传图片
          </TactileButton>
          <TactileButton
            variant="surface"
            size="sm"
            className="min-h-[42px]"
            onClick={() => pdfInputRef.current?.click()}
          >
            <FileText className="w-4 h-4 text-advanced-dark" />
            上传 PDF
          </TactileButton>
          <TactileButton
            variant={recording ? 'danger' : 'warning'}
            size="sm"
            className="min-h-[42px]"
            onClick={() => void handleToggleRecord()}
          >
            {recording ? (
              <>
                <Square className="w-4 h-4" />
                停止录音 {recordSeconds}s
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                录制语音
              </>
            )}
          </TactileButton>
        </div>
      </div>

      {/* 文本输入（杂说 / 附言 / 题干） */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSubmitText();
          }}
          placeholder="随手输入日常思考、错题附言或题目文字..."
          className="flex-1 min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-4 text-xs sm:text-sm font-bold text-slate-700 focus:outline-none focus:border-brand"
        />
        <TactileButton
          variant="primary"
          size="md"
          onClick={handleSubmitText}
          className="shrink-0"
        >
          <Send className="w-4 h-4" />
          丢进收集箱
        </TactileButton>
      </div>
    </section>
  );
}
