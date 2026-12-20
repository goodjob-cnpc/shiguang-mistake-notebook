import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Camera,
  Upload,
  Mic,
  MicOff,
  Send,
  Sparkles,
  ImagePlus,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { compressImageFile } from '../../utils/imageUtils';
import { TactileButton } from '../ui/TactileButton';

function getToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function InboxDropZone() {
  const addInboxItem = useAppStore((s) => s.addInboxItem);
  const pushToast = useAppStore((s) => s.pushToast);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const [textInput, setTextInput] = useState('');
  const [dragging, setDragging] = useState(false);
  const [listening, setListening] = useState(false);
  const [compressing, setCompressing] = useState(false);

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
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (files.length === 0) {
      pushToast('请拖入 JPG / PNG 试卷或截屏图片', 'warning');
      return;
    }
    files.forEach((file) => {
      void enqueueImageBlob(file, 'upload', '电脑拖拽导入');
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

  const handleToggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) {
      pushToast('当前浏览器不支持免费语音识别，建议使用 Chrome 或 Edge', 'warning');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'zh-CN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          addInboxItem({
            id: `voice_${Date.now()}`,
            kind: 'voice',
            sourceChannel: 'voice',
            sourceLabel: '语音转文字',
            content: transcript,
            createdAt: getToday(),
          });
          pushToast(`语音已入队：「${transcript}」`, 'success');
        }
      };
      rec.onerror = () => {
        pushToast('语音识别未成功，请确认已授权麦克风', 'warning');
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
      pushToast('正在聆听，说完自动收入收集箱...', 'info');
    } catch {
      pushToast('无法启动语音识别', 'danger');
      setListening(false);
    }
  };

  const handleQuickSample = (sampleType: 'math' | 'physics' | 'reflection') => {
    if (sampleType === 'math') {
      addInboxItem({
        id: `smp_m_${Date.now()}`,
        kind: 'photo',
        sourceChannel: 'camera',
        sourceLabel: '手机拍卷',
        content:
          '一个长方体鱼缸，长 8dm、宽 5dm、高 6dm（无盖），做这个鱼缸至少需要多少平方分米玻璃？',
        createdAt: getToday(),
      });
    } else if (sampleType === 'physics') {
      addInboxItem({
        id: `smp_p_${Date.now()}`,
        kind: 'screenshot',
        sourceChannel: 'paste',
        sourceLabel: 'iPad 截屏',
        content:
          '【初中物理超前】串联电路中，如果一个开关断开，两盏小灯泡会同时熄灭吗？',
        createdAt: getToday(),
      });
    } else {
      addInboxItem({
        id: `smp_r_${Date.now()}`,
        kind: 'voice',
        sourceChannel: 'voice',
        sourceLabel: '睡前语音杂说',
        content:
          '今天做 PET 阅读发现，先看题干划关键词再去文章定位，正确率高了好多！',
        createdAt: getToday(),
      });
    }
    pushToast('已投入 1 条示例资料到待整理队列', 'info');
  };

  return (
    <section className="bg-white rounded-3xl p-5 border-2 border-card-border border-b-4 space-y-4">
      <div className="flex items-center gap-2">
        <ImagePlus className="w-5 h-5 text-brand-dark" />
        <h2 className="text-sm sm:text-base font-black text-slate-800">
          网页端补充入口（拍照 / 拖拽 / 粘贴截图 / 语音）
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
            : '拖入试卷照片 / iPad 截屏，或直接按 Ctrl+V / Cmd+V 粘贴截图'}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <TactileButton
            variant="primary"
            size="sm"
            className="min-h-[42px]"
            onClick={() => cameraInputRef.current?.click()}
          >
            <Camera className="w-4 h-4" />
            手机拍试卷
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
            variant={listening ? 'danger' : 'warning'}
            size="sm"
            className="min-h-[42px]"
            onClick={handleToggleVoice}
          >
            {listening ? (
              <>
                <MicOff className="w-4 h-4" />
                停止录音
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                免费语音转文字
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

      {/* 快捷体验示例 */}
      <div className="pt-2 border-t-2 border-card-border space-y-2">
        <div className="inline-flex items-center gap-1 text-[11px] font-black text-slate-400">
          <Sparkles className="w-3.5 h-3.5" />
          一键填充示例（快速体验整理闭环）
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => handleQuickSample('math')}
            className="min-h-[44px] p-2.5 rounded-2xl bg-brand-light/60 border-2 border-brand/25 text-left hover:border-brand transition cursor-pointer"
          >
            <div className="text-xs font-black text-brand-dark">+ 数学错题</div>
            <div className="text-[10px] font-bold text-slate-500 mt-0.5">
              无盖鱼缸表面积
            </div>
          </button>
          <button
            type="button"
            onClick={() => handleQuickSample('physics')}
            className="min-h-[44px] p-2.5 rounded-2xl bg-advanced-light/60 border-2 border-advanced/25 text-left hover:border-advanced transition cursor-pointer"
          >
            <div className="text-xs font-black text-advanced-dark">+ 初中物理</div>
            <div className="text-[10px] font-bold text-slate-500 mt-0.5">
              串联电路断开判断
            </div>
          </button>
          <button
            type="button"
            onClick={() => handleQuickSample('reflection')}
            className="min-h-[44px] p-2.5 rounded-2xl bg-pending-light/70 border-2 border-pending/30 text-left hover:border-pending transition cursor-pointer"
          >
            <div className="text-xs font-black text-pending-dark">+ 睡前杂说</div>
            <div className="text-[10px] font-bold text-slate-500 mt-0.5">
              PET 阅读划关键词
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
