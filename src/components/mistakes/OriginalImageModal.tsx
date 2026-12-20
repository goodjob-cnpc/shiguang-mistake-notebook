import { useEffect } from 'react';
import { X, FileImage, Sparkles } from 'lucide-react';
import { formatGradeDisplay, type Mistake } from '../../types/schema';
import { MathText } from '../ui/MathText';
import { MistakeDiagram } from './MistakeDiagram';

interface OriginalImageModalProps {
  mistake: Mistake | null;
  onClose: () => void;
}

export function OriginalImageModal({ mistake, onClose }: OriginalImageModalProps) {
  useEffect(() => {
    if (!mistake) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mistake, onClose]);

  if (!mistake) return null;

  return (
    <div
      className="no-print fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="original-image-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl border-2 border-card-border border-b-4 shadow-2xl max-w-2xl w-full p-5 sm:p-6 my-auto animate-pop">
        <div className="flex items-start justify-between gap-3 pb-3.5 mb-4 border-b-2 border-card-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-brand-light border border-brand/30 flex items-center justify-center shrink-0">
              <FileImage className="w-5 h-5 text-brand-dark" />
            </div>
            <div className="min-w-0">
              <h3
                id="original-image-title"
                className="text-base sm:text-lg font-black text-slate-800 truncate"
              >
                原卷大图预览
              </h3>
              <p className="text-[11px] font-bold text-slate-500 truncate">
                {formatGradeDisplay(mistake.grade)} · {mistake.subject} · 来源：{mistake.source} · {mistake.createdAt}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭原卷预览"
            className="w-10 h-10 rounded-2xl bg-unverified-light border border-slate-200 text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mistake.originalImageUrl ? (
          <div className="rounded-2xl overflow-hidden border-2 border-slate-200 bg-slate-50">
            <img
              src={mistake.originalImageUrl}
              alt="试卷原图"
              className="w-full h-auto max-h-[65vh] object-contain mx-auto"
            />
          </div>
        ) : (
          /* 预置演示题的高保真纸质原卷扫描模拟卡 */
          <div className="rounded-2xl border-2 border-slate-300 bg-[#FAF9F5] p-5 sm:p-6 shadow-inner space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-dashed border-slate-300 text-[11px] font-bold text-slate-500">
              <span>原卷扫描模拟预览（点击放大验证）</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-advanced-light text-advanced-dark">
                <Sparkles className="w-3 h-3" />
                已保留原卷痕迹供对照复盘
              </span>
            </div>

            <div className="text-sm sm:text-base font-medium text-slate-900 leading-relaxed font-serif">
              <MathText text={mistake.questionText} />
            </div>

            {mistake.diagramType && (
              <div className="p-4 rounded-xl bg-white border border-slate-300 flex justify-center">
                <MistakeDiagram
                  type={mistake.diagramType}
                  className="max-w-[340px]"
                />
              </div>
            )}

            {/* 模拟红笔圈画错解区 */}
            <div className="relative rounded-xl border-2 border-danger/60 bg-danger-light/60 p-3.5 rotate-[-0.4deg]">
              <div className="text-[11px] font-black text-danger-dark mb-1">
                原卷手写错解痕迹（红笔批改标记）：
              </div>
              <div className="text-xs sm:text-sm font-bold text-rose-900 leading-relaxed line-through decoration-danger/70">
                <MathText text={mistake.wrongAnswer} />
              </div>
              <span className="inline-block mt-1.5 text-[10px] font-black px-2 py-0.5 rounded-full border border-danger text-danger bg-white">
                错因批注：{mistake.errorDimension}类 · {mistake.errorTag}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
