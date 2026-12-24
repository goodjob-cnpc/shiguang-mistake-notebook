import type {
  AuthUser,
  Gender,
  Grade,
  KnowledgeSource,
  KnowledgeStatus,
  Mistake,
  QuizRecord,
  Reflection,
  UserProfile,
} from '../types/schema';
import { DEFAULT_SYNC_ENDPOINT_URL, resolveSyncEndpointUrl } from './aiEngine';

export interface KnowledgeOverrideEntry {
  status: KnowledgeStatus;
  source?: KnowledgeSource;
  updatedAt?: string;
}

export interface CloudWorkspacePayload {
  profile: UserProfile;
  mistakes: Mistake[];
  reflections: Reflection[];
  quizRecords: QuizRecord[];
  knowledgeNodeOverrides: Record<string, KnowledgeOverrideEntry>;
  selectedPrintMistakeIds: string[];
  version: number;
  updatedAt: number;
}

export interface AuthSessionResponse {
  sessionToken: string;
  expiresAt: number;
  user: AuthUser;
}

function getApiOrigin(): string {
  try {
    return new URL(resolveSyncEndpointUrl(DEFAULT_SYNC_ENDPOINT_URL)).origin;
  } catch {
    return 'https://shiguang-wechat-bridge.wechat-bridge.workers.dev';
  }
}

function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed')
  );
}

async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (isNetworkFetchError(err)) {
      throw new Error('无法连接云端服务器，请检查网络连接或刷新页面后重试（国内网络直连默认域名可能受限）');
    }
    throw err;
  }
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; remainingAttempts?: number };
    if (data?.error) {
      const extra =
        typeof data.remainingAttempts === 'number' && (res.status === 401 || res.status === 403)
          ? `（剩余 ${data.remainingAttempts} 次机会）`
          : '';
      return `${data.error}${extra}`;
    }
  } catch {
    // ignore parse failure
  }
  return `${fallback}（HTTP ${res.status}）`;
}

export async function loginAccount(
  username: string,
  password: string,
): Promise<AuthSessionResponse> {
  const res = await apiFetch(`${getApiOrigin()}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: username.trim().toLowerCase(),
      password,
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '登录失败'));
  }
  const data = (await res.json()) as {
    sessionToken: string;
    expiresAt: number;
    user: AuthUser;
  };
  return {
    sessionToken: data.sessionToken,
    expiresAt: data.expiresAt,
    user: data.user,
  };
}

export async function registerAccount(params: {
  username: string;
  password: string;
  inviteCode: string;
  name: string;
  nickname?: string;
  currentGrade: Grade;
  gender: Gender;
  school: string;
  motto?: string;
}): Promise<AuthSessionResponse> {
  const res = await apiFetch(`${getApiOrigin()}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...params,
      username: params.username.trim().toLowerCase(),
      inviteCode: params.inviteCode.trim(),
      name: params.name.trim(),
      nickname: params.nickname?.trim() || '小探险家',
      school: params.school.trim() || '未填写学校',
      motto: params.motto?.trim() || '画图审题不着急，步步稳赢！',
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '注册失败'));
  }
  const data = (await res.json()) as {
    sessionToken: string;
    expiresAt: number;
    user: AuthUser;
  };
  return {
    sessionToken: data.sessionToken,
    expiresAt: data.expiresAt,
    user: data.user,
  };
}

export async function fetchCurrentUser(
  token: string,
): Promise<{ user: AuthUser; expiresAt?: number }> {
  const res = await apiFetch(`${getApiOrigin()}/api/auth/me`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(res.status === 401 ? '401 登录已过期，请重新登录' : `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { user: AuthUser; expiresAt?: number };
  return { user: data.user, expiresAt: data.expiresAt };
}

export async function fetchCloudWorkspace(token: string): Promise<CloudWorkspacePayload> {
  const res = await apiFetch(`${getApiOrigin()}/api/workspace`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(res.status === 401 ? '401 登录已过期，请重新登录' : `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { workspace: CloudWorkspacePayload };
  return data.workspace;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  role: 'owner' | 'member';
  displayName: string;
  createdAt: number;
  updatedAt: number;
}

const WEAK_COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'abc12345',
  'a1234567',
  '11111111',
  '00000000',
  'shiguang123',
]);

export function checkPasswordStrength(
  password: string,
  label = '新密码',
): {
  ok: boolean;
  hasLength: boolean;
  hasClasses: boolean;
  error?: string;
} {
  const hasLength = password.length >= 8 && password.length <= 72;
  let classes = 0;
  if (/[a-z]/.test(password)) classes += 1;
  if (/[A-Z]/.test(password)) classes += 1;
  if (/[0-9]/.test(password)) classes += 1;
  if (/[^a-zA-Z0-9\s]/.test(password)) classes += 1;
  const hasClasses = classes >= 2;

  if (password.length < 8) {
    return { ok: false, hasLength: false, hasClasses, error: `${label}长度至少需要 8 位` };
  }
  if (password.length > 72) {
    return { ok: false, hasLength: false, hasClasses, error: `${label}长度不能超过 72 位` };
  }
  if (/^(.)\1+$/.test(password)) {
    return { ok: false, hasLength, hasClasses, error: `${label}不能全部是同一个字符` };
  }
  if (WEAK_COMMON_PASSWORDS.has(password.toLowerCase())) {
    return { ok: false, hasLength, hasClasses, error: `${label}过于常见，请换一个更复杂的组合` };
  }
  if (!hasClasses) {
    return {
      ok: false,
      hasLength,
      hasClasses: false,
      error: `${label}需至少包含大写字母、小写字母、数字、符号中的 2 种`,
    };
  }
  return { ok: true, hasLength, hasClasses };
}

export async function changeAccountPassword(
  token: string,
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): Promise<{ sessionToken: string; expiresAt: number; message: string }> {
  const res = await apiFetch(`${getApiOrigin()}/api/auth/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '修改密码失败'));
  }
  const data = (await res.json()) as {
    sessionToken: string;
    expiresAt: number;
    message?: string;
  };
  return {
    sessionToken: data.sessionToken,
    expiresAt: data.expiresAt,
    message: data.message ?? '密码已更新，其他设备的旧会话已失效',
  };
}

export async function fetchAdminUsers(token: string): Promise<AdminUserSummary[]> {
  const res = await apiFetch(`${getApiOrigin()}/api/admin/users`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '读取成员列表失败'));
  }
  const data = (await res.json()) as { users: AdminUserSummary[] };
  return Array.isArray(data.users) ? data.users : [];
}

export async function resetMemberPassword(
  token: string,
  targetUserId: string,
  newPassword: string,
): Promise<{ message: string; targetUsername: string }> {
  const res = await apiFetch(`${getApiOrigin()}/api/admin/users/reset-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ targetUserId, newPassword }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, '重置密码失败'));
  }
  const data = (await res.json()) as { message?: string; targetUsername: string };
  return {
    targetUsername: data.targetUsername,
    message: data.message ?? '成员密码已重置，旧会话已全部失效',
  };
}

export async function saveCloudWorkspace(
  token: string,
  payload: Omit<CloudWorkspacePayload, 'version' | 'updatedAt'>,
): Promise<{ version: number; updatedAt: number }> {
  const res = await apiFetch(`${getApiOrigin()}/api/workspace`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('401 登录已过期，请重新登录');
    }
    throw new Error(await parseErrorMessage(res, '云端保存失败'));
  }
  const data = (await res.json()) as { version: number; updatedAt: number };
  return { version: data.version, updatedAt: data.updatedAt };
}

export interface BackupArchiveSummary {
  mistakesCount: number;
  masteredMistakesCount: number;
  reflectionsCount: number;
  quizRecordsCount: number;
  knowledgeOverridesCount: number;
  inboxItemsCount: number;
  byGrade: Record<string, number>;
}

export interface BackupDownloadResult {
  filename: string;
  rawJson: string;
  scope: 'self' | 'all_users';
  summaryText: string;
}

function getBackupDateStamp(): string {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

export async function exportMyBackup(
  token: string,
  username: string,
): Promise<BackupDownloadResult> {
  const res = await apiFetch(`${getApiOrigin()}/api/backup/export`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('401 登录已过期，请重新登录');
    }
    throw new Error(await parseErrorMessage(res, '导出备份失败'));
  }
  const rawJson = await res.text();
  const parsed = JSON.parse(rawJson) as { termArchiveSummary?: BackupArchiveSummary };
  const s = parsed.termArchiveSummary;
  const safeUser = username.replace(/[^a-zA-Z0-9_-]/g, '') || 'user';
  return {
    filename: `shiguang-backup-${safeUser}-${getBackupDateStamp()}.json`,
    rawJson,
    scope: 'self',
    summaryText: s
      ? `已导出：错题 ${s.mistakesCount} 道、杂说 ${s.reflectionsCount} 条、闯关记录 ${s.quizRecordsCount} 条、收集箱 ${s.inboxItemsCount} 项`
      : '个人全部数据备份已导出',
  };
}

export async function pushWeeklyReportToFeishu(
  token: string,
  payload: { title: string; text: string },
): Promise<{ messageId: string; sentAt: number }> {
  const res = await apiFetch(`${getApiOrigin()}/api/report/weekly/push-feishu`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      title: payload.title,
      text: payload.text,
    }),
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('401 登录已过期，请重新登录');
    }
    throw new Error(await parseErrorMessage(res, '推送家长周报失败'));
  }
  const data = (await res.json()) as { messageId?: string; sentAt?: number };
  return {
    messageId: data.messageId ?? '',
    sentAt: data.sentAt ?? Date.now(),
  };
}

export async function exportAllUsersBackup(token: string): Promise<BackupDownloadResult> {
  const res = await apiFetch(`${getApiOrigin()}/api/admin/backup/export`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('401 登录已过期，请重新登录');
    }
    throw new Error(await parseErrorMessage(res, '导出全量备份失败'));
  }
  const rawJson = await res.text();
  const parsed = JSON.parse(rawJson) as {
    summary?: {
      totalUsers: number;
      totalMistakes: number;
      totalReflections: number;
      totalQuizRecords: number;
      totalInboxItems: number;
    };
  };
  const s = parsed.summary;
  return {
    filename: `shiguang-all-users-backup-${getBackupDateStamp()}.json`,
    rawJson,
    scope: 'all_users',
    summaryText: s
      ? `已导出 ${s.totalUsers} 个账号：错题 ${s.totalMistakes} 道、杂说 ${s.totalReflections} 条、闯关记录 ${s.totalQuizRecords} 条、收集箱 ${s.totalInboxItems} 项`
      : '全部用户数据备份已导出',
  };
}
