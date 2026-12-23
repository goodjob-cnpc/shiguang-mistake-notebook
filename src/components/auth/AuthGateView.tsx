import { useState, type FormEvent } from 'react';
import {
  LogIn,
  UserPlus,
  Loader2,
  ShieldCheck,
  Sparkles,
  MessageCircle,
  AlertCircle,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  checkPasswordStrength,
  loginAccount,
  registerAccount,
} from '../../services/authCloudApi';
import { ALL_GRADES, type Gender, type Grade } from '../../types/schema';
import { XiaoSiFox } from '../mascot/XiaoSiFox';
import { TactileButton } from '../ui/TactileButton';

interface AuthGateViewProps {
  compact?: boolean;
}

const GENDER_OPTIONS: Array<{ value: Gender; label: string }> = [
  { value: 'boy', label: '男孩' },
  { value: 'girl', label: '女孩' },
  { value: 'secret', label: '保密' },
];

export function AuthGateView({ compact = false }: AuthGateViewProps) {
  const setAuthSession = useAppStore((s) => s.setAuthSession);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [name, setName] = useState('');
  const [school, setSchool] = useState('');
  const [currentGrade, setCurrentGrade] = useState<Grade>('五年级');
  const [gender, setGender] = useState<Gender>('boy');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!username.trim() || !password) {
      setErrorMsg('请输入账号和密码');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        const res = await loginAccount(username, password);
        setAuthSession(res.user, res.sessionToken, res.expiresAt);
        pushToast(`欢迎回来，${res.user.displayName || res.user.username}！`, 'success');
      } else {
        if (!inviteCode.trim()) {
          setErrorMsg('请输入邀请码');
          setSubmitting(false);
          return;
        }
        const strength = checkPasswordStrength(password, '密码');
        if (!strength.ok) {
          setErrorMsg(strength.error ?? '密码强度不足');
          setSubmitting(false);
          return;
        }
        const res = await registerAccount({
          username,
          password,
          inviteCode,
          name: name.trim() || username.trim(),
          currentGrade,
          gender,
          school: school.trim() || '阳光实验小学',
        });
        setAuthSession(res.user, res.sessionToken, res.expiresAt);
        pushToast(`注册成功！欢迎加入拾光冒险本，${res.user.displayName}`, 'success');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '操作失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={
        compact
          ? 'w-full max-w-md mx-auto py-4'
          : 'min-h-screen bg-canvas flex items-center justify-center p-4 sm:p-6'
      }
    >
      <div className="w-full max-w-md space-y-4">
        {/* 品牌头图 */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-pending-light border-2 border-pending border-b-4 shadow-sm">
            <XiaoSiFox size={46} mood={submitting ? 'thinking' : 'celebrate'} />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-800 tracking-tight">
              拾光 · 冒险成长错题本
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
              {compact
                ? '登录个人账号，随手拍照直传你的专属收集箱'
                : '每人独立错题库与成长档案，跨手机 / iPad / 电脑自动云同步'}
            </p>
          </div>
        </div>

        {/* 主登录注册卡片 */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-card-border border-b-4 space-y-4 shadow-sm">
          {/* Tab 切换 */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-canvas border border-card-border">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setErrorMsg('');
              }}
              className={[
                'min-h-[40px] rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer',
                tab === 'login'
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-700',
              ].join(' ')}
            >
              <LogIn className="w-4 h-4" />
              账号登录
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setErrorMsg('');
              }}
              className={[
                'min-h-[40px] rounded-xl text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer',
                tab === 'register'
                  ? 'bg-advanced text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-700',
              ].join(' ')}
            >
              <UserPlus className="w-4 h-4" />
              邀请码注册
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-danger-light border-2 border-danger/30 px-3.5 py-2.5 text-xs font-bold text-danger flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div>
              <label
                htmlFor="auth-username"
                className="block text-xs font-extrabold text-slate-700 mb-1"
              >
                账号
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="3~24 位字母或数字（如 student01）"
                className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
                required
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-extrabold text-slate-700 mb-1"
              >
                密码
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  tab === 'login'
                    ? '请输入登录密码'
                    : '至少 8 位，含字母/数字/符号至少 2 种'
                }
                className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
                required
              />
              {tab === 'register' && (() => {
                const pwdStrength = checkPasswordStrength(password, '密码');
                return (
                  <div className="flex flex-wrap gap-2 mt-1.5 text-[11px] font-bold">
                    <span
                      className={
                        pwdStrength.hasLength ? 'text-mastered-dark' : 'text-slate-400'
                      }
                    >
                      {pwdStrength.hasLength ? '✓' : '○'} 至少 8 位
                    </span>
                    <span
                      className={
                        pwdStrength.hasClasses ? 'text-mastered-dark' : 'text-slate-400'
                      }
                    >
                      {pwdStrength.hasClasses ? '✓' : '○'} 至少 2 种字符类型
                    </span>
                  </div>
                );
              })()}
            </div>

            {tab === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="auth-invite"
                    className="block text-xs font-extrabold text-slate-700 mb-1"
                  >
                    专属邀请码
                  </label>
                  <input
                    id="auth-invite"
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="请联系管理员获取邀请码"
                    className="w-full min-h-[44px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-advanced"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-extrabold text-slate-700 mb-1"
                    >
                      孩子姓名
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="例如：嘟嘟"
                      className="w-full min-h-[42px] rounded-2xl border-2 border-card-border bg-canvas px-3 text-sm font-bold text-slate-800 focus:outline-none focus:border-advanced"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="auth-grade"
                      className="block text-xs font-extrabold text-slate-700 mb-1"
                    >
                      当前年级
                    </label>
                    <select
                      id="auth-grade"
                      value={currentGrade}
                      onChange={(e) => setCurrentGrade(e.target.value as Grade)}
                      className="w-full min-h-[42px] rounded-2xl border-2 border-card-border bg-canvas px-2.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-advanced cursor-pointer"
                    >
                      {ALL_GRADES.map((g) => (
                        <option key={g.grade} value={g.grade}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-extrabold text-slate-700 mb-1">
                      性别
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {GENDER_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setGender(opt.value)}
                          className={[
                            'min-h-[40px] rounded-xl border-2 text-xs font-black transition cursor-pointer',
                            gender === opt.value
                              ? 'bg-advanced-light border-advanced text-advanced-dark'
                              : 'bg-white border-card-border text-slate-500',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="auth-school"
                      className="block text-xs font-extrabold text-slate-700 mb-1"
                    >
                      学校（选填）
                    </label>
                    <input
                      id="auth-school"
                      type="text"
                      value={school}
                      onChange={(e) => setSchool(e.target.value)}
                      placeholder="例如：实验小学"
                      className="w-full min-h-[40px] rounded-2xl border-2 border-card-border bg-canvas px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-advanced"
                    />
                  </div>
                </div>
              </>
            )}

            <TactileButton
              type="submit"
              variant={tab === 'login' ? 'primary' : 'advanced'}
              size="lg"
              fullWidth
              disabled={submitting}
              className="mt-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {tab === 'login' ? '正在登录...' : '正在创建档案...'}
                </>
              ) : tab === 'login' ? (
                <>
                  <Sparkles className="w-4 h-4" />
                  进入我的错题本
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  创建专属成长档案
                </>
              )}
            </TactileButton>
          </form>

          {/* 预留微信登录入口 */}
          <div className="pt-3 border-t-2 border-card-border space-y-2">
            <button
              type="button"
              disabled
              className="w-full min-h-[42px] rounded-2xl border-2 border-dashed border-mastered/40 bg-mastered-light/40 text-mastered-dark/70 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
            >
              <MessageCircle className="w-4 h-4" />
              微信一键登录（已预留接口，即将开放）
            </button>
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-mastered" />
              <span>账号数据独立云端加密隔离 · AI 服务后台统一托管</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
