import { useMemo, useState } from 'react';
import { Grid3x3, Check, Rocket } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { ALL_GRADES, formatGradeDisplay, type Grade } from '../../types/schema';

const CORE_SUBJECTS = ['数学', '语文', '英语', '物理', '化学', '科学'] as const;
type MatrixSubject = (typeof CORE_SUBJECTS)[number];

const BASE_CORE_GRADES: Grade[] = [
  '四年级',
  '五年级',
  '六年级',
  '初一',
  '初二',
  '初三',
  '高一',
];

function matchSubject(raw: string, col: MatrixSubject): boolean {
  if (col === '英语') {
    return raw === '英语' || raw === '英语 KET/PET';
  }
  return raw === col;
}

export function GradeSubjectMatrix() {
  const mistakes = useAppStore((s) => s.mistakes);
  const userProfile = useAppStore((s) => s.userProfile);
  const drillDownToMistakes = useAppStore((s) => s.drillDownToMistakes);
  const [showAllGrades, setShowAllGrades] = useState(false);

  const visibleGrades = useMemo(() => {
    if (showAllGrades) return ALL_GRADES.map((g) => g.grade);

    const set = new Set<Grade>(BASE_CORE_GRADES);
    set.add(userProfile.currentGrade);
    mistakes.forEach((m) => set.add(m.grade));

    return ALL_GRADES.map((g) => g.grade).filter((grade) => set.has(grade));
  }, [showAllGrades, mistakes, userProfile.currentGrade]);

  return (
    <section className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-pending-light border border-pending/30 flex items-center justify-center shrink-0">
            <Grid3x3 className="w-4 h-4 text-pending-dark" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-800 leading-tight">
              年级 × 科目 成长矩阵
            </h2>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">
              点击任意格子，直接下钻跳转至对应年级与科目的错题列表
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-2xl bg-canvas border-2 border-card-border p-1 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setShowAllGrades(false)}
            className={[
              'min-h-[34px] px-3 rounded-xl text-xs font-black transition cursor-pointer',
              !showAllGrades
                ? 'bg-brand text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-700',
            ].join(' ')}
          >
            核心学段
          </button>
          <button
            type="button"
            onClick={() => setShowAllGrades(true)}
            className={[
              'min-h-[34px] px-3 rounded-xl text-xs font-black transition cursor-pointer',
              showAllGrades
                ? 'bg-brand text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-700',
            ].join(' ')}
          >
            全部 12 年级
          </button>
        </div>
      </div>

      {mistakes.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-card-border bg-canvas px-4 py-3 text-xs font-bold text-slate-500">
          当前还没有错题记录，点击「速传收集」导入试卷、图片、PDF 或语音后，矩阵会自动点亮对应格子。
        </div>
      )}

      {visibleGrades.length === 0 ? null : (
        <div className="overflow-x-auto -mx-1 px-1 pb-1">
        <table className="w-full min-w-[540px] border-separate border-spacing-2">
          <thead>
            <tr>
              <th className="w-28 text-left text-[11px] font-black text-slate-400 px-2 pb-1">
                年级 / 学科
              </th>
              {CORE_SUBJECTS.map((subject) => (
                <th
                  key={subject}
                  className="text-center text-xs font-black text-slate-700 pb-1"
                >
                  {subject}
                  {subject === '英语' && (
                    <span className="block text-[10px] font-bold text-advanced">
                      含 KET/PET
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleGrades.map((grade) => {
              const isCurrentGrade = grade === userProfile.currentGrade;
              return (
                <tr key={grade}>
                  <td className="pr-1">
                    <div
                      className={[
                        'px-2.5 py-2 rounded-xl text-xs font-black whitespace-nowrap flex items-center gap-1.5',
                        isCurrentGrade
                          ? 'bg-brand-light text-brand-dark border border-brand/30'
                          : 'bg-canvas text-slate-700 border border-card-border',
                      ].join(' ')}
                    >
                      <span>{formatGradeDisplay(grade)}</span>
                      {isCurrentGrade && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-brand text-white leading-none">
                          当前
                        </span>
                      )}
                    </div>
                  </td>

                  {CORE_SUBJECTS.map((subject) => {
                    const cellItems = mistakes.filter(
                      (m) => m.grade === grade && matchSubject(m.subject, subject),
                    );
                    const total = cellItems.length;
                    const pending = cellItems.filter((m) => m.status === 'pending').length;
                    const hasAdvanced = cellItems.some((m) => m.isAdvanced);

                    const label = `${formatGradeDisplay(grade)} · ${subject}`;

                    if (total === 0) {
                      return (
                        <td key={subject}>
                          <button
                            type="button"
                            onClick={() =>
                              drillDownToMistakes({ grade, subject }, label)
                            }
                            className="w-full min-h-[44px] rounded-2xl border-2 border-dashed border-slate-200 bg-unverified-light/60 text-slate-400 text-xs font-bold hover:border-brand/40 hover:text-brand-dark transition cursor-pointer"
                            title={`查看 ${label}`}
                          >
                            —
                          </button>
                        </td>
                      );
                    }

                    if (pending > 0) {
                      return (
                        <td key={subject}>
                          <button
                            type="button"
                            onClick={() =>
                              drillDownToMistakes({ grade, subject }, label)
                            }
                            className="relative w-full min-h-[44px] px-2 py-1.5 rounded-2xl border-2 border-b-4 border-pending bg-pending-light text-amber-950 text-xs font-black hover:brightness-97 active:translate-y-[1px] active:border-b-2 transition cursor-pointer flex flex-col items-center justify-center leading-tight"
                            title={`下钻查看 ${label}`}
                          >
                            {hasAdvanced && (
                              <Rocket className="w-3 h-3 text-advanced absolute top-1.5 right-1.5" />
                            )}
                            <span>待攻克 {pending}</span>
                            <span className="text-[10px] font-bold text-pending-dark mt-0.5">
                              共 {total} 题
                            </span>
                          </button>
                        </td>
                      );
                    }

                    return (
                      <td key={subject}>
                        <button
                          type="button"
                          onClick={() =>
                            drillDownToMistakes({ grade, subject }, label)
                          }
                          className="relative w-full min-h-[44px] px-2 py-1.5 rounded-2xl border-2 border-b-4 border-mastered bg-mastered-light text-mastered-dark text-xs font-black hover:brightness-97 active:translate-y-[1px] active:border-b-2 transition cursor-pointer flex flex-col items-center justify-center leading-tight"
                          title={`下钻查看 ${label}`}
                        >
                          {hasAdvanced && (
                            <Rocket className="w-3 h-3 text-advanced absolute top-1.5 right-1.5" />
                          )}
                          <span className="inline-flex items-center gap-0.5">
                            <Check className="w-3.5 h-3.5" />
                            {total} 题清空
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </section>
  );
}
