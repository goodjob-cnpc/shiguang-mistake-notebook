import { useEffect } from 'react';
import { X, Star, Sparkles, Target, RotateCcw, CheckCircle2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  formatGradeDisplay,
  type KnowledgeNode,
  type KnowledgeSource,
} from '../../types/schema';
import { XiaoSiFox } from '../mascot/XiaoSiFox';
import { TactileButton } from '../ui/TactileButton';

const SOURCE_LABEL: Record<KnowledgeSource, string> = {
  mistake_linked: '关联错题自动标注',
  manual: '手动点亮',
  quiz_verified: 'AI 闯关验证通过',
  seed: '知识底座预置节点',
};

interface KnowledgeNodeModalProps {
  node: KnowledgeNode | null;
  onClose: () => void;
}

export function KnowledgeNodeModal({ node, onClose }: KnowledgeNodeModalProps) {
  const mistakes = useAppStore((s) => s.mistakes);
  const setKnowledgeNodeStatus = useAppStore((s) => s.setKnowledgeNodeStatus);
  const drillDownToMistakes = useAppStore((s) => s.drillDownToMistakes);
  const launchQuizForKnowledgeNode = useAppStore((s) => s.launchQuizForKnowledgeNode);

  useEffect(() => {
    if (!node) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [node, onClose]);

  if (!node) return null;

  const linkedMistakes = mistakes.filter((m) => m.knowledgeNodeId === node.id);
  const linkedPendingCount = linkedMistakes.filter((m) => m.status === 'pending').length;

  const statusMeta =
    node.status === 'mastered'
      ? {
          label: '🟢 已掌握',
          cls: 'bg-mastered-light text-mastered-dark border-mastered/40',
          foxMood: 'celebrate' as const,
          desc: '这个知识点已被你稳稳拿下！可以再测一次巩固，或按需重置为未验证。',
        }
      : node.status === 'need_work'
        ? {
            label: '🟠 待攻克',
            cls: 'bg-pending-light text-pending-dark border-pending/40',
            foxMood: 'thinking' as const,
            desc:
              linkedPendingCount > 0
                ? `当前关联了 ${linkedPendingCount} 道待攻克错题。建议先去消灭错题，或直接手动核销并同步完成关联错题。`
                : '当前标记为薄弱待攻克，可以让 AI 出题巩固，或手动核销为已掌握。',
          }
        : {
            label: '⚪ 未验证',
            cls: 'bg-unverified-light text-slate-600 border-slate-300',
            foxMood: 'happy' as const,
            desc: '还没在这个知识点上做过验证题。如果你已经学会了可以手动点亮，或让小思狐 AI 立刻出题检验！',
          };

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kp-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl border-2 border-card-border border-b-4 shadow-2xl max-w-md w-full p-5 sm:p-6 animate-pop">
        {/* 头部 */}
        <div className="flex items-start justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-pending-light border-2 border-pending/40 flex items-center justify-center shrink-0">
              <XiaoSiFox size={36} mood={statusMeta.foxMood} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span
                  className={[
                    'text-[11px] font-black px-2 py-0.5 rounded-lg border',
                    statusMeta.cls,
                  ].join(' ')}
                >
                  {statusMeta.label}
                </span>
                <span className="text-[11px] font-bold text-slate-400">
                  {formatGradeDisplay(node.grade)} · {node.subject} · {node.module}
                </span>
              </div>
              <h3
                id="kp-modal-title"
                className="text-base sm:text-lg font-black text-slate-800 leading-snug"
              >
                {node.name}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="w-9 h-9 rounded-xl bg-unverified-light border border-slate-200 text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 描述与来源 */}
        <div className="rounded-2xl bg-canvas border border-card-border p-3.5 mb-4 space-y-1.5">
          <p className="text-xs font-semibold text-slate-600 leading-relaxed">
            {statusMeta.desc}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-400 pt-1">
            <span>所属体系：{node.system}{node.isExtension ? '（拓展专题）' : ''}</span>
            <span>来源：{SOURCE_LABEL[node.source]} · 更新于 {node.updatedAt}</span>
          </div>
        </div>

        {/* 操作按钮区 */}
        <div className="flex flex-col gap-2.5">
          {node.status === 'unverified' && (
            <>
              <TactileButton
                variant="success"
                fullWidth
                onClick={() => {
                  setKnowledgeNodeStatus(node.id, 'mastered', 'manual', false);
                  onClose();
                }}
              >
                <Star className="w-4 h-4 fill-white" />
                手动标记为已掌握（+5 智慧星）
              </TactileButton>
              <TactileButton
                variant="advanced"
                fullWidth
                onClick={() => {
                  onClose();
                  launchQuizForKnowledgeNode(node);
                }}
              >
                <Sparkles className="w-4 h-4" />
                让 AI 针对该知识点出题检验
              </TactileButton>
            </>
          )}

          {node.status === 'need_work' && (
            <>
              {linkedMistakes.length > 0 && (
                <TactileButton
                  variant="primary"
                  fullWidth
                  onClick={() => {
                    onClose();
                    drillDownToMistakes(
                      { knowledgeNodeId: node.id },
                      `知识点「${node.name}」`,
                    );
                  }}
                >
                  <Target className="w-4 h-4" />
                  跳转消灭关联错题（{linkedPendingCount > 0 ? `${linkedPendingCount} 题待攻克` : `${linkedMistakes.length} 题`}）
                </TactileButton>
              )}
              <TactileButton
                variant="success"
                fullWidth
                onClick={() => {
                  setKnowledgeNodeStatus(node.id, 'mastered', 'manual', true);
                  onClose();
                }}
              >
                <CheckCircle2 className="w-4 h-4" />
                手动核销为已掌握（+10 智慧星）
              </TactileButton>
              <TactileButton
                variant="advanced"
                fullWidth
                onClick={() => {
                  onClose();
                  launchQuizForKnowledgeNode(node);
                }}
              >
                <Sparkles className="w-4 h-4" />
                让 AI 出题巩固检验
              </TactileButton>
            </>
          )}

          {node.status === 'mastered' && (
            <>
              <TactileButton
                variant="advanced"
                fullWidth
                onClick={() => {
                  onClose();
                  launchQuizForKnowledgeNode(node);
                }}
              >
                <Sparkles className="w-4 h-4" />
                再测一次巩固掌握度
              </TactileButton>
              <TactileButton
                variant="surface"
                fullWidth
                onClick={() => {
                  setKnowledgeNodeStatus(node.id, 'unverified', 'manual', false);
                  onClose();
                }}
              >
                <RotateCcw className="w-4 h-4" />
                重置为未验证状态
              </TactileButton>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] w-full rounded-2xl text-xs font-extrabold text-slate-500 hover:bg-unverified-light transition cursor-pointer"
          >
            先等等
          </button>
        </div>
      </div>
    </div>
  );
}
