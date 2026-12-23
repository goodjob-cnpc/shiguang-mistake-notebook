import { InboxDropZone } from '../components/inbox/InboxDropZone';
import { InboxQueuePanel } from '../components/inbox/InboxQueuePanel';
import { WeChatAgentBridgeCard } from '../components/inbox/WeChatAgentBridgeCard';

export function InboxView() {
  return (
    <div className="space-y-6 animate-fade-up">
      {/* 顶部标题栏 */}
      <section>
        <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-slate-800 tracking-tight">
          多端极简收集箱
        </h1>
        <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
          随时拍照、上传 PDF、录音或粘贴文字，系统会在后台自动批改并归类到你的专属错题库
        </p>
      </section>

      {/* 主体布局：左侧多端收集与快捷入口，右侧待整理队列 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <WeChatAgentBridgeCard />
          <InboxDropZone />
        </div>

        <div className="lg:col-span-5">
          <InboxQueuePanel />
        </div>
      </div>
    </div>
  );
}
