import { useEffect, useState, type FormEvent } from 'react';
import { X, Plus, RotateCcw, Sparkles, Save } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { PRESET_ADVANCED_TOPICS } from '../../data/seed';
import {
  ALL_GRADES,
  type AccountThemeId,
  type Gender,
  type Grade,
} from '../../types/schema';
import { ACCOUNT_THEME_LIST, resolveAccountTheme } from '../../utils/userIdentity';
import { AvatarBadge } from '../mascot/AvatarBadge';
import { TactileButton } from '../ui/TactileButton';

const GENDER_OPTIONS: { value: Gender; label: string; desc: string }[] = [
  { value: 'boy', label: '男孩', desc: '蓝帽小探险家' },
  { value: 'girl', label: '女孩', desc: '星紫小探险家' },
  { value: 'secret', label: '保密', desc: '小思狐头像' },
];

export function ProfileModal() {
  const isOpen = useAppStore((s) => s.isProfileModalOpen);
  const authUser = useAppStore((s) => s.authUser);
  const userProfile = useAppStore((s) => s.userProfile);
  const closeProfileModal = useAppStore((s) => s.closeProfileModal);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const resetDemoData = useAppStore((s) => s.resetDemoData);
  const clearBusinessData = useAppStore((s) => s.clearBusinessData);
  const pushToast = useAppStore((s) => s.pushToast);

  const [name, setName] = useState(userProfile.name);
  const [nickname, setNickname] = useState(userProfile.nickname);
  const [gender, setGender] = useState<Gender>(userProfile.gender);
  const [themeId, setThemeId] = useState<AccountThemeId>(
    resolveAccountTheme(authUser, userProfile).id,
  );
  const [school, setSchool] = useState(userProfile.school);
  const [currentGrade, setCurrentGrade] = useState<Grade>(userProfile.currentGrade);
  const [motto, setMotto] = useState(userProfile.motto);
  const [advancedTopics, setAdvancedTopics] = useState<string[]>(userProfile.advancedTopics);
  const [customTopic, setCustomTopic] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(userProfile.name);
      setNickname(userProfile.nickname);
      setGender(userProfile.gender);
      setThemeId(resolveAccountTheme(authUser, userProfile).id);
      setSchool(userProfile.school);
      setCurrentGrade(userProfile.currentGrade);
      setMotto(userProfile.motto);
      setAdvancedTopics(userProfile.advancedTopics);
      setCustomTopic('');
      setConfirmReset(false);
    }
  }, [isOpen, userProfile]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeProfileModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closeProfileModal]);

  if (!isOpen) return null;

  const toggleTopic = (topic: string) => {
    setAdvancedTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic],
    );
  };

  const handleAddCustomTopic = () => {
    const trimmed = customTopic.trim();
    if (!trimmed) return;
    if (advancedTopics.includes(trimmed)) {
      pushToast(`「${trimmed}」已在超前探索标签中`, 'info');
      setCustomTopic('');
      return;
    }
    setAdvancedTopics((prev) => [...prev, trimmed]);
    setCustomTopic('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanNickname = nickname.trim();
    const cleanSchool = school.trim();

    if (!cleanName || !cleanNickname || !cleanSchool) {
      pushToast('请完整填写姓名、昵称和就读学校哦', 'warning');
      return;
    }

    updateProfile({
      name: cleanName,
      nickname: cleanNickname,
      gender,
      themeId,
      school: cleanSchool,
      currentGrade,
      motto: motto.trim() || '画图审题不着急，步步稳赢！',
      advancedTopics,
    });
  };

  const allTopicChips = Array.from(
    new Set([...PRESET_ADVANCED_TOPICS, ...advancedTopics]),
  );

  const primaryGrades = ALL_GRADES.filter((g) => g.stage === '小学');
  const middleGrades = ALL_GRADES.filter((g) => g.stage === '初中');
  const highGrades = ALL_GRADES.filter((g) => g.stage === '高中');

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeProfileModal();
      }}
    >
      <div className="bg-white rounded-3xl border-2 border-card-border border-b-4 shadow-2xl w-full max-w-xl p-5 sm:p-6 my-auto animate-pop">
        {/* 头部 */}
        <div className="flex items-start justify-between gap-3 pb-4 mb-4 border-b-2 border-card-border">
          <div className="flex items-center gap-3">
            <AvatarBadge gender={gender} themeId={themeId} size="md" />
            <div>
              <h2
                id="profile-modal-title"
                className="text-lg font-black text-slate-800 leading-tight"
              >
                探险家个人档案
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                修改后自动同步至你的云端账号，联动首页时间轴与各模块数据
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeProfileModal}
            aria-label="关闭档案编辑器"
            className="w-10 h-10 rounded-2xl bg-unverified-light border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-700 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 表单 */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="profile-name"
                className="block text-xs font-extrabold text-slate-700 mb-1.5"
              >
                真实姓名 <span className="text-brand font-bold">（同步打印卷头）</span>
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="例如：乐乐"
                className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
              />
            </div>

            <div>
              <label
                htmlFor="profile-nickname"
                className="block text-xs font-extrabold text-slate-700 mb-1.5"
              >
                冒险昵称
              </label>
              <input
                id="profile-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                required
                placeholder="例如：小探险家"
                className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
              />
            </div>
          </div>

          {/* 性别与头像联动 */}
          <div>
            <span className="block text-xs font-extrabold text-slate-700 mb-1.5">
              性别 <span className="text-advanced font-bold">（实时联动卡通头像风格）</span>
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {GENDER_OPTIONS.map((opt) => {
                const active = gender === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setGender(opt.value)}
                    className={[
                      'min-h-[44px] flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 p-2.5 rounded-2xl border-2 border-b-4 transition cursor-pointer',
                      active
                        ? 'bg-brand-light border-brand text-brand-dark'
                        : 'bg-white border-card-border text-slate-600 hover:bg-pending-light/40',
                    ].join(' ')}
                  >
                    <AvatarBadge gender={opt.value} themeId={themeId} size="sm" className="w-8 h-8 rounded-xl border-b-2" />
                    <div className="text-center sm:text-left leading-tight">
                      <div className="text-xs font-black">{opt.label}</div>
                      <div className="text-[10px] font-semibold opacity-75 hidden sm:block">
                        {opt.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 专属主题色（多用户尤其是同年级账号强视觉区分） */}
          <div>
            <span className="block text-xs font-extrabold text-slate-700 mb-1.5">
              专属主题色 <span className="text-brand font-bold">（同年级账号一眼区分，防录错人）</span>
            </span>
            <div className="grid grid-cols-5 gap-2">
              {ACCOUNT_THEME_LIST.map((t) => {
                const active = themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    className={[
                      'min-h-[42px] px-2 py-1.5 rounded-2xl border-2 text-[11px] font-black transition cursor-pointer flex flex-col items-center justify-center gap-1',
                      active
                        ? `${t.ribbonBgClass} ${t.cardBorderClass} ${t.ribbonTextClass} border-b-4`
                        : 'bg-white border-card-border text-slate-500 hover:bg-canvas',
                    ].join(' ')}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span className={`w-2.5 h-2.5 rounded-full ${t.dotClass}`} />
                      <span>{t.emblem}</span>
                    </span>
                    <span className="truncate">{t.teamTag}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="profile-school"
                className="block text-xs font-extrabold text-slate-700 mb-1.5"
              >
                就读学校
              </label>
              <input
                id="profile-school"
                type="text"
                value={school}
                onChange={(e) => setSchool(e.target.value)}
                required
                placeholder="例如：阳光实验小学"
                className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
              />
            </div>

            <div>
              <label
                htmlFor="profile-grade"
                className="block text-xs font-extrabold text-slate-700 mb-1.5"
              >
                当前年级 <span className="text-pending-dark font-bold">（联动时间轴与卷头）</span>
              </label>
              <select
                id="profile-grade"
                value={currentGrade}
                onChange={(e) => setCurrentGrade(e.target.value as Grade)}
                className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-white px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand cursor-pointer"
              >
                <optgroup label="小学阶段（1~6 年级）">
                  {primaryGrades.map((g) => (
                    <option key={g.grade} value={g.grade}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="初中阶段">
                  {middleGrades.map((g) => (
                    <option key={g.grade} value={g.grade}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="高中阶段">
                  {highGrades.map((g) => (
                    <option key={g.grade} value={g.grade}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-motto"
              className="block text-xs font-extrabold text-slate-700 mb-1.5"
            >
              学习宣言
            </label>
            <input
              id="profile-motto"
              type="text"
              value={motto}
              onChange={(e) => setMotto(e.target.value)}
              placeholder="例如：画图审题不着急，步步稳赢！"
              className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
            />
          </div>

          {/* 超前探索领域标签 */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-700">
                <Sparkles className="w-3.5 h-3.5 text-advanced" />
                正在超前探索的领域标签（可多选 / 自定义新增）
              </span>
              <span className="text-[11px] font-bold text-advanced">
                已选 {advancedTopics.length} 项
              </span>
            </div>
            <div className="flex flex-wrap gap-2 mb-2.5">
              {allTopicChips.map((topic) => {
                const active = advancedTopics.includes(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => toggleTopic(topic)}
                    className={[
                      'min-h-[36px] px-3 py-1 rounded-xl border-2 text-xs font-extrabold transition cursor-pointer inline-flex items-center gap-1',
                      active
                        ? 'bg-advanced-light border-advanced text-advanced-dark'
                        : 'bg-unverified-light border-slate-200 text-slate-500 hover:border-advanced/50 hover:text-advanced-dark',
                    ].join(' ')}
                  >
                    <span>{active ? '✓' : '+'}</span>
                    <span>{topic}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTopic();
                  }
                }}
                placeholder="输入自定义超前领域，如：信息学奥赛..."
                className="flex-1 min-h-[40px] rounded-xl border-2 border-card-border bg-white px-3 text-xs font-bold text-slate-700 focus:outline-none focus:border-advanced"
              />
              <TactileButton
                variant="advanced"
                size="sm"
                className="min-h-[40px] shrink-0"
                onClick={handleAddCustomTopic}
              >
                <Plus className="w-3.5 h-3.5" />
                添加
              </TactileButton>
            </div>
          </div>

          {/* 底部操作区 */}
          <div className="pt-3 border-t-2 border-card-border flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
            {confirmReset ? (
              <div className="flex flex-wrap items-center gap-2">
                <TactileButton
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    clearBusinessData();
                    setConfirmReset(false);
                  }}
                >
                  确认清空学习数据
                </TactileButton>
                <button
                  type="button"
                  onClick={() => {
                    resetDemoData();
                    setConfirmReset(false);
                  }}
                  className="text-[11px] font-bold text-slate-400 hover:text-slate-700 cursor-pointer px-1.5 py-1"
                >
                  重置档案
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-700 cursor-pointer px-2 py-1"
                >
                  取消
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-danger transition cursor-pointer py-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  清空全部学习数据
                </button>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <TactileButton
                variant="surface"
                onClick={closeProfileModal}
                className="flex-1 sm:flex-none"
              >
                取消
              </TactileButton>
              <TactileButton
                type="submit"
                variant="success"
                className="flex-1 sm:flex-none"
              >
                <Save className="w-4 h-4" />
                保存探险档案
              </TactileButton>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
