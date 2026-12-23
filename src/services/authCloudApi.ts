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
import { DEFAULT_SYNC_ENDPOINT_URL } from './aiEngine';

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
    return new URL(DEFAULT_SYNC_ENDPOINT_URL).origin;
  } catch {
    return 'https://shiguang-wechat-bridge.wechat-bridge.workers.dev';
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
  const res = await fetch(`${getApiOrigin()}/api/auth/login`, {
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
  const res = await fetch(`${getApiOrigin()}/api/auth/register`, {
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
  const res = await fetch(`${getApiOrigin()}/api/auth/me`, {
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
  const res = await fetch(`${getApiOrigin()}/api/workspace`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(res.status === 401 ? '401 登录已过期，请重新登录' : `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { workspace: CloudWorkspacePayload };
  return data.workspace;
}

export async function saveCloudWorkspace(
  token: string,
  payload: Omit<CloudWorkspacePayload, 'version' | 'updatedAt'>,
): Promise<{ version: number; updatedAt: number }> {
  const res = await fetch(`${getApiOrigin()}/api/workspace`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(res.status === 401 ? '401 登录已过期，请重新登录' : `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { version: number; updatedAt: number };
  return { version: data.version, updatedAt: data.updatedAt };
}
