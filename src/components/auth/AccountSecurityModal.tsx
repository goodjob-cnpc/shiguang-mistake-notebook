import { useEffect, useState, type FormEvent } from 'react';
import {
  X,
  ShieldCheck,
  KeyRound,
  Users,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Download,
  Archive,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import {
  changeAccountPassword,
  checkPasswordStrength,
  exportAllUsersBackup,
  exportMyBackup,
  fetchAdminUsers,
  resetMemberPassword,
  type AdminUserSummary,
} from '../../services/authCloudApi';
import { TactileButton } from '../ui/TactileButton';

export function AccountSecurityModal() {
  const isOpen = useAppStore((s) => s.isSecurityModalOpen);
  const closeSecurityModal = useAppStore((s) => s.closeSecurityModal);
  const authUser = useAppStore((s) => s.authUser);
  const authToken = useAppStore((s) => s.authToken);
  const setAuthSession = useAppStore((s) => s.setAuthSession);
  const logoutAccount = useAppStore((s) => s.logoutAccount);
  const pushToast = useAppStore((s) => s.pushToast);

  const isOwner = authUser?.role === 'owner';

  const [tab, setTab] = useState<'self' | 'members' | 'backup'>('self');
  const [exportingSelf, setExportingSelf] = useState(false);
  const [exportingAll, setExportingAll] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const [members, setMembers] = useState<AdminUserSummary[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [memberNewPwd, setMemberNewPwd] = useState('');
  const [memberConfirmPwd, setMemberConfirmPwd] = useState('');
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTab('self');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setMemberNewPwd('');
    setMemberConfirmPwd('');
    setFeedback(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSecurityModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closeSecurityModal]);

  useEffect(() => {
    if (!isOpen || !isOwner || tab !== 'members' || !authToken) return;
    let cancelled = false;
    setLoadingMembers(true);
    setFeedback(null);
    void fetchAdminUsers(authToken)
      .then((list) => {
        if (cancelled) return;
        const onlyMembers = list.filter((u) => u.role === 'member');
        setMembers(onlyMembers);
        if (onlyMembers.length > 0 && !onlyMembers.some((m) => m.id === selectedMemberId)) {
          setSelectedMemberId(onlyMembers[0].id);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : '读取成员列表失败',
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingMembers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isOwner, tab, authToken, selectedMemberId]);

  if (!isOpen || !authUser) return null;

  const strength = checkPasswordStrength(newPassword);
  const memberStrength = checkPasswordStrength(memberNewPwd);

  const handleChangeOwnPassword = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!currentPassword) {
      setFeedback({ type: 'error', text: '请输入当前密码' });
      return;
    }
    if (!strength.ok) {
      setFeedback({ type: 'error', text: strength.error ?? '新密码强度不足' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: '两次输入的新密码不一致' });
      return;
    }
    if (newPassword === currentPassword) {
      setFeedback({ type: 'error', text: '新密码不能与当前密码相同' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await changeAccountPassword(
        authToken,
        currentPassword,
        newPassword,
        confirmPassword,
      );
      // 保留当前设备登录态（无缝替换为新版本签名会话），其他设备旧会话已立即失效
      setAuthSession(authUser, res.sessionToken, res.expiresAt);
      useAppStore.getState().setCloudWorkspaceLoaded(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: res.message });
      pushToast('密码修改成功，其他设备的旧会话已全部失效', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '修改密码失败';
      if (msg.includes('401') && msg.includes('Unauthorized')) {
        logoutAccount(true);
        pushToast('登录状态已失效，请重新登录', 'warning');
        return;
      }
      setFeedback({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetMember = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!selectedMemberId) {
      setFeedback({ type: 'error', text: '请选择需要重置密码的成员账号' });
      return;
    }
    if (!memberStrength.ok) {
      setFeedback({ type: 'error', text: memberStrength.error ?? '新密码强度不足' });
      return;
    }
    if (memberNewPwd !== memberConfirmPwd) {
      setFeedback({ type: 'error', text: '两次输入的新密码不一致' });
      return;
    }

    setResetting(true);
    try {
      const res = await resetMemberPassword(authToken, selectedMemberId, memberNewPwd);
      setMemberNewPwd('');
      setMemberConfirmPwd('');
      setFeedback({
        type: 'success',
        text: `已重置 @${res.targetUsername} 的密码，其旧登录会话已全部失效`,
      });
      pushToast(`成员 @${res.targetUsername} 密码已重置`, 'success');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : '重置失败，请重试',
      });
    } finally {
      setResetting(false);
    }
  };

  const triggerJsonDownload = (filename: string, rawJson: string) => {
    const blob = new Blob([rawJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportSelf = async () => {
    if (!authToken || !authUser) return;
    setFeedback(null);
    setExportingSelf(true);
    try {
      const result = await exportMyBackup(authToken, authUser.username);
      triggerJsonDownload(result.filename, result.rawJson);
      setFeedback({ type: 'success', text: `${result.summaryText}（文件：${result.filename}）` });
      pushToast('我的全部数据备份已开始下载', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导出失败，请稍后重试';
      if (msg.includes('401')) {
        logoutAccount(true);
        pushToast('登录状态已失效，请重新登录', 'warning');
        return;
      }
      setFeedback({ type: 'error', text: msg });
    } finally {
      setExportingSelf(false);
    }
  };

  const handleExportAll = async () => {
    if (!authToken || !isOwner) return;
    setFeedback(null);
    setExportingAll(true);
    try {
      const result = await exportAllUsersBackup(authToken);
      triggerJsonDownload(result.filename, result.rawJson);
      setFeedback({ type: 'success', text: `${result.summaryText}（文件：${result.filename}）` });
      pushToast('全部用户数据备份已开始下载', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导出失败，请稍后重试';
      if (msg.includes('401')) {
        logoutAccount(true);
        pushToast('登录状态已失效，请重新登录', 'warning');
        return;
      }
      setFeedback({ type: 'error', text: msg });
    } finally {
      setExportingAll(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSecurityModal();
      }}
    >
      <div className="bg-white rounded-3xl border-2 border-card-border border-b-4 shadow-2xl w-full max-w-md p-5 sm:p-6 my-auto animate-pop space-y-4">
        {/* 头部 */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b-2 border-card-border">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-brand-light border border-brand/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-brand-dark" />
            </div>
            <div>
              <h2
                id="security-modal-title"
                className="text-base sm:text-lg font-black text-slate-800 leading-tight"
              >
                账号安全与数据备份
              </h2>
              <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                当前登录：@{authUser.username}（{isOwner ? '主账号' : '成员账号'}）
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeSecurityModal}
            aria-label="关闭账号安全弹窗"
            className="w-9 h-9 rounded-xl bg-unverified-light border border-slate-200 text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab 切换（所有用户可见「修改密码」「数据备份」，仅 owner 可见「重置成员」） */}
        <div
          className={[
            'grid gap-1.5 p-1 rounded-2xl bg-canvas border border-card-border',
            isOwner ? 'grid-cols-3' : 'grid-cols-2',
          ].join(' ')}
        >
          <button
            type="button"
            onClick={() => {
              setTab('self');
              setFeedback(null);
            }}
            className={[
              'min-h-[38px] rounded-xl text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1 transition cursor-pointer',
              tab === 'self'
                ? 'bg-brand text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-700',
            ].join(' ')}
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>改密码</span>
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setTab('members');
                setFeedback(null);
              }}
              className={[
                'min-h-[38px] rounded-xl text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1 transition cursor-pointer',
                tab === 'members'
                  ? 'bg-advanced text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-700',
              ].join(' ')}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>重置成员</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTab('backup');
              setFeedback(null);
            }}
            className={[
              'min-h-[38px] rounded-xl text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1 transition cursor-pointer',
              tab === 'backup'
                ? 'bg-mastered text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-700',
            ].join(' ')}
          >
            <Archive className="w-3.5 h-3.5 shrink-0" />
            <span>数据备份</span>
          </button>
        </div>

        {feedback && (
          <div
            className={[
              'rounded-2xl border-2 px-3.5 py-2.5 text-xs font-bold flex items-start gap-2',
              feedback.type === 'success'
                ? 'bg-mastered-light border-mastered/40 text-mastered-dark'
                : 'bg-danger-light border-danger/30 text-danger',
            ].join(' ')}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {tab === 'self' ? (
          <form onSubmit={(e) => void handleChangeOwnPassword(e)} className="space-y-3">
            <div>
              <label
                htmlFor="sec-cur-pwd"
                className="block text-xs font-extrabold text-slate-700 mb-1"
              >
                当前密码
              </label>
              <input
                id="sec-cur-pwd"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="输入当前登录密码"
                className="w-full min-h-[42px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
                required
              />
            </div>

            <div>
              <label
                htmlFor="sec-new-pwd"
                className="block text-xs font-extrabold text-slate-700 mb-1"
              >
                新密码
              </label>
              <input
                id="sec-new-pwd"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="至少 8 位，含字母/数字/符号至少 2 种"
                className="w-full min-h-[42px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
                required
              />
              <div className="flex flex-wrap gap-2 mt-1.5 text-[11px] font-bold">
                <span className={strength.hasLength ? 'text-mastered-dark' : 'text-slate-400'}>
                  {strength.hasLength ? '✓' : '○'} 至少 8 位
                </span>
                <span className={strength.hasClasses ? 'text-mastered-dark' : 'text-slate-400'}>
                  {strength.hasClasses ? '✓' : '○'} 至少 2 种字符类型
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="sec-confirm-pwd"
                className="block text-xs font-extrabold text-slate-700 mb-1"
              >
                确认新密码
              </label>
              <input
                id="sec-confirm-pwd"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="请再次输入新密码"
                className="w-full min-h-[42px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-brand"
                required
              />
            </div>

            <p className="text-[11px] font-semibold text-slate-400 leading-relaxed">
              修改成功后，本机将自动刷新登录凭证保持在线，其他手机/电脑上的旧会话将立即失效。
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <TactileButton variant="surface" onClick={closeSecurityModal}>
                取消
              </TactileButton>
              <TactileButton type="submit" variant="primary" disabled={submitting}>
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                确认修改密码
              </TactileButton>
            </div>
          </form>
        ) : tab === 'members' ? (
          <form onSubmit={(e) => void handleResetMember(e)} className="space-y-3">
            {loadingMembers ? (
              <div className="py-6 text-center text-xs font-bold text-slate-400 inline-flex w-full items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                正在读取成员列表...
              </div>
            ) : members.length === 0 ? (
              <div className="py-6 text-center text-xs font-bold text-slate-400 rounded-2xl bg-canvas border border-dashed border-card-border">
                暂无可重置的成员账号
              </div>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="sec-member-select"
                    className="block text-xs font-extrabold text-slate-700 mb-1"
                  >
                    选择成员账号
                  </label>
                  <select
                    id="sec-member-select"
                    value={selectedMemberId}
                    onChange={(e) => setSelectedMemberId(e.target.value)}
                    className="w-full min-h-[42px] rounded-2xl border-2 border-card-border bg-canvas px-3 text-sm font-bold text-slate-800 focus:outline-none focus:border-advanced cursor-pointer"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName || m.username}（@{m.username}）
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="sec-member-new-pwd"
                    className="block text-xs font-extrabold text-slate-700 mb-1"
                  >
                    设置新密码
                  </label>
                  <input
                    id="sec-member-new-pwd"
                    type="password"
                    autoComplete="new-password"
                    value={memberNewPwd}
                    onChange={(e) => setMemberNewPwd(e.target.value)}
                    placeholder="至少 8 位，含字母/数字/符号至少 2 种"
                    className="w-full min-h-[42px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-advanced"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="sec-member-confirm-pwd"
                    className="block text-xs font-extrabold text-slate-700 mb-1"
                  >
                    确认新密码
                  </label>
                  <input
                    id="sec-member-confirm-pwd"
                    type="password"
                    autoComplete="new-password"
                    value={memberConfirmPwd}
                    onChange={(e) => setMemberConfirmPwd(e.target.value)}
                    placeholder="请再次输入新密码"
                    className="w-full min-h-[42px] rounded-2xl border-2 border-card-border bg-canvas px-3.5 text-sm font-bold text-slate-800 focus:outline-none focus:border-advanced"
                    required
                  />
                </div>

                <p className="text-[11px] font-semibold text-slate-400 leading-relaxed">
                  重置后，该成员所有设备的旧登录会话将立即失效，需使用新密码重新登录。
                </p>

                <div className="flex justify-end gap-2 pt-1">
                  <TactileButton variant="surface" onClick={closeSecurityModal}>
                    关闭
                  </TactileButton>
                  <TactileButton type="submit" variant="advanced" disabled={resetting}>
                    {resetting && <Loader2 className="w-4 h-4 animate-spin" />}
                    重置成员密码
                  </TactileButton>
                </div>
              </>
            )}
          </form>
        ) : (
          <div className="space-y-3.5">
            <div className="rounded-2xl bg-canvas border-2 border-card-border p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-black text-slate-700">
                <Archive className="w-4 h-4 text-mastered-dark shrink-0" />
                <span>学期归档与备份说明</span>
              </div>
              <ul className="space-y-1.5 text-[11px] font-semibold text-slate-500 leading-relaxed list-disc pl-4">
                <li>
                  导出 JSON 包含个人档案、全部错题、日常杂说、AI 闯关记录、知识点点亮进度、待打印队列与云端收集箱未整理项。
                </li>
                <li>
                  建议每学期末或升年级前导出一次，按「2026秋-六年级上」等格式留档；升年级后历史记录仍保留在成长时间轴中。
                </li>
                <li>
                  安全保证：导出文件已严格剔除密码哈希、盐值、邀请码、会话令牌与 API 密钥。
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <TactileButton
                variant="success"
                fullWidth
                disabled={exportingSelf || exportingAll}
                onClick={() => void handleExportSelf()}
              >
                {exportingSelf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                导出我的全部备份 (JSON)
              </TactileButton>

              {isOwner && (
                <TactileButton
                  variant="advanced"
                  fullWidth
                  disabled={exportingSelf || exportingAll}
                  onClick={() => void handleExportAll()}
                >
                  {exportingAll ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Users className="w-4 h-4" />
                  )}
                  导出全部用户备份 (JSON · 主账号)
                </TactileButton>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <TactileButton variant="surface" onClick={closeSecurityModal}>
                关闭
              </TactileButton>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
