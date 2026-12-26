import { Printer, Sparkles } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { PrintView } from './PrintView';
import { QuizView } from './QuizView';

export function PracticeView() {
  const practiceSubTab = useAppStore((s) => s.practiceSubTab);
  const setPracticeSubTab = useAppStore((s) => s.setPracticeSubTab);

  return (
    <div className="space-y-4 animate-fade-up">
      <div className="no-print bg-white rounded-2xl border border-card-border p-1.5 inline-flex flex-wrap items-center gap-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setPracticeSubTab('print')}
          className={[
            'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-black cursor-pointer transition',
            practiceSubTab === 'print'
              ? 'bg-brand text-white shadow-xs'
              : 'text-slate-600 hover:bg-canvas',
          ].join(' ')}
        >
          <Printer className="w-4 h-4" />
          智能组卷与 A4 打印
        </button>
        <button
          type="button"
          onClick={() => setPracticeSubTab('quiz')}
          className={[
            'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-black cursor-pointer transition',
            practiceSubTab === 'quiz'
              ? 'bg-advanced text-white shadow-xs'
              : 'text-slate-600 hover:bg-canvas',
          ].join(' ')}
        >
          <Sparkles className="w-4 h-4" />
          AI 闯关出题
        </button>
      </div>

      {practiceSubTab === 'print' ? <PrintView /> : <QuizView />}
    </div>
  );
}
