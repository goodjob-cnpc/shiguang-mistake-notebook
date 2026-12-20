import { AppShell } from './components/layout/AppShell';
import { useAppStore } from './store/useAppStore';
import { GrowthView } from './views/GrowthView';
import { MistakesView } from './views/MistakesView';
import { InboxView } from './views/InboxView';
import { QuizView } from './views/QuizView';
import { PrintView } from './views/PrintView';

export function App() {
  const activeTab = useAppStore((s) => s.activeTab);

  return (
    <AppShell>
      {activeTab === 'growth' ? (
        <GrowthView />
      ) : activeTab === 'mistakes' ? (
        <MistakesView />
      ) : activeTab === 'inbox' ? (
        <InboxView />
      ) : activeTab === 'quiz' ? (
        <QuizView />
      ) : (
        <PrintView />
      )}
    </AppShell>
  );
}

export default App;
