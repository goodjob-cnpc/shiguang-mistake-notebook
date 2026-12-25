import {
  decryptWeComMessage,
  extractEncryptFromXml,
  parseWeComXml,
  verifyWeComSignature,
} from './crypto.ts';
import {
  listFeishuBotChats,
  parseFeishuMessageEvent,
  pullFeishuGroupMessages,
  replyFeishuMessage,
  sendFeishuChatMessage,
  type FeishuEventPayload,
} from './feishu.ts';
import {
  consumeRateLimit,
  createUserWithWorkspace,
  deleteUserInboxItems,
  exportAllUsersBackup,
  exportUserBackup,
  FeishuChatAlreadyBoundError,
  findUserByFeishuChatId,
  findUserById,
  findUserByUsername,
  getUserWorkspace,
  insertUserInboxItems,
  listBoundFeishuChatIds,
  listUsersForAdmin,
  MAX_WORKSPACE_MISTAKES,
  readUserInbox,
  resetRateLimit,
  saveUserWorkspace,
  updateUserFeishuChatId,
  updateUserPasswordAndBumpVersion,
  UsernameTakenError,
  WorkspaceTooLargeError,
  type D1DatabaseLike,
  type KnowledgeOverrideEntry,
} from './db.ts';
import {
  getClientIp,
  getCorsHeaders,
  hashPassword,
  isForbiddenBrowserOrigin,
  signSessionToken,
  signUserSessionToken,
  timingSafeEqualStr,
  validatePasswordStrength,
  verifyPassword,
  verifySessionToken,
  verifyUserSessionToken,
} from './security.ts';

interface KVNamespaceLike {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string) => Promise<void>;
}

interface ExecutionContextLike {
  waitUntil: (promise: Promise<unknown>) => void;
}

export interface Env {
  INBOX_KV: KVNamespaceLike;
  DB?: D1DatabaseLike;
  WECOM_CORP_ID?: string;
  WECOM_AGENT_ID?: string;
  WECOM_TOKEN?: string;
  WECOM_ENCODING_AES_KEY?: string;
  WECOM_APP_SECRET?: string;
  FEISHU_APP_ID?: string;
  FEISHU_APP_SECRET?: string;
  FEISHU_VERIFICATION_TOKEN?: string;
  FEISHU_CHAT_ID?: string;
  GEMINI_API_KEY?: string;
  GEMINI_DAILY_LIMIT?: string;
  GEMINI_USER_DAILY_LIMIT?: string;
  INVITE_CODE?: string;
  APP_PASSCODE?: string;
  SESSION_SECRET?: string;
  SYNC_TOKEN?: string;
}

interface StoredInboxItem {
  id: string;
  kind: 'photo' | 'screenshot' | 'pdf' | 'audio' | 'voice' | 'text';
  sourceChannel?: string;
  sourceLabel: string;
  content: string;
  imageDataUrl?: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  createdAt: string;
}

const KV_KEY_INBOX = 'inbox_items';
const KV_KEY_FEISHU_SYNCED = 'feishu_synced_ids';
const MAX_STORED_ITEMS = 100;
const MAX_SYNCED_IDS = 500;
const MAX_IMAGE_BYTES = 1_500_000;
const MAX_ATTACHMENT_BYTES = 4_000_000;
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
const DEFAULT_GEMINI_DAILY_LIMIT = 100;
const DEFAULT_GEMINI_USER_DAILY_LIMIT = 60;
const USERNAME_RE = /^[a-zA-Z0-9_-]{3,24}$/;

function getInviteCode(env: Env): string {
  return env.INVITE_CODE?.trim() || env.APP_PASSCODE?.trim() || '';
}

function getStageForGrade(grade: string): string {
  if (grade === '初一' || grade === '初二' || grade === '初三') return '初中';
  if (grade === '高一' || grade === '高二' || grade === '高三') return '高中';
  return '小学';
}

function jsonResponse(request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...getCorsHeaders(request),
    },
  });
}

function getTodayDateString(): string {
  const now = new Date(Date.now() + 8 * 3600 * 1000); // UTC+8
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

function extractRequestToken(request: Request): string {
  const authHeader = request.headers.get('Authorization')?.trim() ?? '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return request.headers.get('X-Shiguang-Token')?.trim() ?? '';
}

function getSessionSecret(env: Env): string {
  return env.SESSION_SECRET?.trim() || env.SYNC_TOKEN?.trim() || env.APP_PASSCODE?.trim() || '';
}

async function verifyApiAuth(
  request: Request,
  env: Env,
): Promise<{
  ok: boolean;
  userId?: string;
  username?: string;
  role?: 'owner' | 'member';
  expiresAt?: number;
}> {
  const token = extractRequestToken(request);
  if (!token) return { ok: false };

  const sessionSecret = getSessionSecret(env);

  // 1. V2.0 多用户 HMAC-SHA256 会话（sgs2.*），绑定 D1 时实时校验 token_version 与角色
  if (token.startsWith('sgs2.') && sessionSecret) {
    const check = await verifyUserSessionToken(token, sessionSecret);
    if (check.valid && check.userId && check.username) {
      if (env.DB) {
        const dbUser = await findUserById(env.DB, check.userId);
        if (!dbUser) return { ok: false };
        if (Number(check.tokenVersion ?? 0) !== Number(dbUser.token_version ?? 0)) {
          return { ok: false };
        }
        return {
          ok: true,
          userId: dbUser.id,
          username: dbUser.username,
          role: dbUser.role,
          expiresAt: check.expiresAt,
        };
      }
      return {
        ok: true,
        userId: check.userId,
        username: check.username,
        role: check.role ?? 'member',
        expiresAt: check.expiresAt,
      };
    }
    return { ok: false };
  }

  // 2. 兼容旧版单用户口令会话（sgs1.*）
  if (token.startsWith('sgs1.') && sessionSecret) {
    const check = await verifySessionToken(token, sessionSecret);
    if (check.valid) return { ok: true, expiresAt: check.expiresAt };
    return { ok: false };
  }

  // 3. 服务端自动化脚本/快捷指令兼容（仅允许请求头传入轮换后的 SYNC_TOKEN，禁止 URL ?token=）
  const expectedSync = env.SYNC_TOKEN?.trim();
  if (expectedSync && timingSafeEqualStr(token, expectedSync)) {
    return { ok: true };
  }
  return { ok: false };
}

interface RateLimitState {
  count: number;
  resetAt: number;
}

async function readRateLimit(env: Env, key: string): Promise<RateLimitState | null> {
  const raw = await env.INBOX_KV.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as RateLimitState;
    if (typeof parsed.count === 'number' && typeof parsed.resetAt === 'number') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function consumeAuthRateLimit(
  env: Env,
  key: string,
  maxAttempts = LOGIN_MAX_ATTEMPTS,
  windowMs = LOGIN_LOCKOUT_MS,
): Promise<{ allowed: boolean; count: number; resetAt: number; remainingAttempts: number }> {
  const now = Date.now();
  if (env.DB) {
    return consumeRateLimit(env.DB, key, maxAttempts, windowMs, now);
  }
  const existing = await readRateLimit(env, key);
  const nextCount = existing && now < existing.resetAt ? existing.count + 1 : 1;
  const resetAt = existing && now < existing.resetAt ? existing.resetAt : now + windowMs;
  await env.INBOX_KV.put(key, JSON.stringify({ count: nextCount, resetAt }));
  return {
    allowed: nextCount <= maxAttempts,
    count: nextCount,
    resetAt,
    remainingAttempts: Math.max(0, maxAttempts - nextCount),
  };
}

async function clearAuthRateLimit(env: Env, key: string): Promise<void> {
  if (env.DB) {
    await resetRateLimit(env.DB, key);
    return;
  }
  await env.INBOX_KV.put(key, JSON.stringify({ count: 0, resetAt: 0 }));
}

async function readInbox(env: Env): Promise<StoredInboxItem[]> {
  const raw = await env.INBOX_KV.get(KV_KEY_INBOX);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredInboxItem[]) : [];
  } catch {
    return [];
  }
}

async function writeInbox(env: Env, items: StoredInboxItem[]): Promise<void> {
  const trimmed = items.slice(0, MAX_STORED_ITEMS);
  await env.INBOX_KV.put(KV_KEY_INBOX, JSON.stringify(trimmed));
}

async function readSyncedFeishuIds(
  env: Env,
  kvKey = KV_KEY_FEISHU_SYNCED,
): Promise<string[]> {
  const raw = await env.INBOX_KV.get(kvKey);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

async function writeSyncedFeishuIds(
  env: Env,
  ids: string[],
  kvKey = KV_KEY_FEISHU_SYNCED,
): Promise<void> {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
    if (unique.length >= MAX_SYNCED_IDS) break;
  }
  await env.INBOX_KV.put(kvKey, JSON.stringify(unique));
}

async function arrayBufferToDataUrl(buf: ArrayBuffer, contentType: string): Promise<string> {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const mime = contentType.split(';')[0].trim() || 'image/jpeg';
  return `data:${mime};base64,${btoa(binary)}`;
}

async function getWeComAccessToken(env: Env): Promise<string | null> {
  if (!env.WECOM_CORP_ID || !env.WECOM_APP_SECRET) return null;
  const res = await fetch(
    `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${encodeURIComponent(env.WECOM_CORP_ID)}&corpsecret=${encodeURIComponent(env.WECOM_APP_SECRET)}`,
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { errcode?: number; access_token?: string };
  return data.errcode === 0 && data.access_token ? data.access_token : null;
}

async function fetchImageAsDataUrl(
  picUrl: string,
  mediaId: string,
  env: Env,
): Promise<string | undefined> {
  // 1. 优先尝试直接拉取 PicUrl
  if (picUrl) {
    try {
      const res = await fetch(picUrl);
      if (res.ok) {
        const contentType = res.headers.get('Content-Type') ?? 'image/jpeg';
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 0 && buf.byteLength <= MAX_IMAGE_BYTES) {
          return await arrayBufferToDataUrl(buf, contentType);
        }
      }
    } catch {
      // 回退尝试 media/get
    }
  }

  // 2. 若已配置 WECOM_APP_SECRET，使用官方 media/get 接口下载
  if (mediaId && env.WECOM_APP_SECRET) {
    try {
      const accessToken = await getWeComAccessToken(env);
      if (!accessToken) return undefined;
      const res = await fetch(
        `https://qyapi.weixin.qq.com/cgi-bin/media/get?access_token=${encodeURIComponent(accessToken)}&media_id=${encodeURIComponent(mediaId)}`,
      );
      if (res.ok) {
        const contentType = res.headers.get('Content-Type') ?? 'image/jpeg';
        if (!contentType.includes('application/json')) {
          const buf = await res.arrayBuffer();
          if (buf.byteLength > 0 && buf.byteLength <= MAX_IMAGE_BYTES) {
            return await arrayBufferToDataUrl(buf, contentType);
          }
        }
      }
    } catch {
      return undefined;
    }
  }

  return undefined;
}

async function sendWeComReply(
  toUser: string,
  text: string,
  env: Env,
): Promise<void> {
  if (!toUser || !env.WECOM_AGENT_ID || !env.WECOM_APP_SECRET) return;
  try {
    const accessToken = await getWeComAccessToken(env);
    if (!accessToken) return;
    await fetch(
      `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          touser: toUser,
          msgtype: 'text',
          agentid: Number(env.WECOM_AGENT_ID),
          text: { content: text },
        }),
      },
    );
  } catch {
    // 回执失败不影响收件主链路
  }
}

async function processIncomingWeComXml(xml: string, env: Env): Promise<void> {
  const msg = parseWeComXml(xml);
  if (!['text', 'image', 'voice'].includes(msg.msgType)) return;

  const itemId = msg.msgId
    ? `wx_${msg.msgId}`
    : `wx_${msg.createTime || Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const currentItems = await readInbox(env);
  if (currentItems.some((item) => item.id === itemId)) return;

  let newItem: StoredInboxItem | null = null;
  if (msg.msgType === 'text' && msg.content) {
    newItem = {
      id: itemId,
      kind: 'text',
      sourceLabel: '微信小思狐 · 文字',
      content: msg.content,
      createdAt: getTodayDateString(),
    };
  } else if (msg.msgType === 'image') {
    const imageDataUrl = await fetchImageAsDataUrl(msg.picUrl, msg.mediaId, env);
    newItem = {
      id: itemId,
      kind: 'photo',
      sourceLabel: '微信小思狐 · 拍照',
      content: imageDataUrl
        ? '（微信发来试卷/错题照片，待 AI 识别题干与公式）'
        : '（收到微信图片；如需自动存图请配置 WECOM_APP_SECRET 或压缩后重发）',
      imageDataUrl,
      createdAt: getTodayDateString(),
    };
  } else if (msg.msgType === 'voice') {
    newItem = {
      id: itemId,
      kind: 'voice',
      sourceLabel: '微信小思狐 · 语音',
      content:
        msg.recognition || '（收到一条微信语音消息；开启企业微信语音识别后自动转文字）',
      createdAt: getTodayDateString(),
    };
  }

  if (!newItem) return;

  const updated = [newItem, ...currentItems];
  await writeInbox(env, updated);

  await sendWeComReply(
    msg.fromUserName,
    `✅ 已收到！已存入拾光收集箱（待整理 ${updated.length} 条），周末打开错题本即可一键归档。`,
    env,
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContextLike,
  ): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const resJson = (body: unknown, status = 200) => jsonResponse(request, body, status);

    if (request.method === 'OPTIONS') {
      if (isForbiddenBrowserOrigin(request)) {
        return resJson({ error: 'Origin not allowed' }, 403);
      }
      return new Response(null, { status: 204, headers: getCorsHeaders(request) });
    }

    // 针对所有 /api/* 路由强制执行严格 Origin 白名单（放行无 Origin 的服务端调用）
    if (pathname.startsWith('/api/') && isForbiddenBrowserOrigin(request)) {
      return resJson({ error: 'Origin not allowed' }, 403);
    }

    // 1. 健康检查（仅返回布尔状态，不泄露任何密钥）
    if (pathname === '/' || pathname === '/health') {
      return resJson({
        ok: true,
        service: 'shiguang-wechat-bridge',
        authMode: 'multi-user+d1',
        feishuMode: 'pull+webhook',
        configured: {
          database: Boolean(env.DB),
          inviteCode: Boolean(getInviteCode(env)),
          passcode: Boolean(env.APP_PASSCODE),
          sessionSecret: Boolean(env.SESSION_SECRET),
          syncToken: Boolean(env.SYNC_TOKEN),
          feishuAppId: Boolean(env.FEISHU_APP_ID),
          feishuAppSecret: Boolean(env.FEISHU_APP_SECRET),
          geminiProxy: Boolean(env.GEMINI_API_KEY),
        },
      });
    }

    // 1.05 多用户邀请码注册（POST /api/auth/register）
    if (pathname === '/api/auth/register' && request.method === 'POST') {
      if (!env.DB) {
        return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
      }
      const expectedInvite = getInviteCode(env);
      if (!expectedInvite) {
        return resJson({ error: '服务端尚未配置邀请码 INVITE_CODE' }, 500);
      }

      const ip = getClientIp(request);
      const rlKey = `rl_reg_${ip}`;
      const rl = await consumeAuthRateLimit(env, rlKey, LOGIN_MAX_ATTEMPTS, LOGIN_LOCKOUT_MS);
      if (!rl.allowed) {
        const retryAfterSec = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
        return resJson(
          { error: `尝试次数过多，请 ${Math.ceil(retryAfterSec / 60)} 分钟后再试`, retryAfterSec },
          429,
        );
      }

      let body: {
        username?: string;
        password?: string;
        inviteCode?: string;
        name?: string;
        nickname?: string;
        currentGrade?: string;
        gender?: string;
        school?: string;
        motto?: string;
      } = {};
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return resJson({ error: '请求格式错误' }, 400);
      }

      const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim() : '';
      if (!inviteCode || !timingSafeEqualStr(inviteCode, expectedInvite)) {
        return resJson(
          {
            error: '邀请码不正确',
            remainingAttempts: rl.remainingAttempts,
          },
          403,
        );
      }

      await clearAuthRateLimit(env, rlKey);

      const rawUsername = typeof body.username === 'string' ? body.username.trim() : '';
      if (!USERNAME_RE.test(rawUsername)) {
        return resJson(
          { error: '账号需为 3~24 位字母、数字、下划线或连字符' },
          400,
        );
      }
      const username = rawUsername.toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const strength = validatePasswordStrength(password, '密码');
      if (!strength.ok) {
        return resJson({ error: strength.error ?? '密码强度不足' }, 400);
      }

      const exists = await findUserByUsername(env.DB, username);
      if (exists) {
        return resJson({ error: '该账号已被注册，请直接登录或更换账号名' }, 409);
      }

      const feishuChatIdCandidate = env.FEISHU_CHAT_ID?.trim() || '*';

      const userId = `u_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const name = (typeof body.name === 'string' ? body.name.trim() : '') || username;
      const nickname = (typeof body.nickname === 'string' ? body.nickname.trim() : '') || '小探险家';
      const currentGrade =
        (typeof body.currentGrade === 'string' ? body.currentGrade.trim() : '') || '五年级';
      const gender =
        body.gender === 'girl' || body.gender === 'secret' ? body.gender : 'boy';
      const school = (typeof body.school === 'string' ? body.school.trim() : '') || '未填写学校';
      const motto =
        (typeof body.motto === 'string' ? body.motto.trim() : '') ||
        '画图审题不着急，步步稳赢！';

      const { hash, salt } = await hashPassword(password);
      const profile = {
        id: userId,
        name,
        nickname,
        gender,
        school,
        currentGrade,
        stage: getStageForGrade(currentGrade),
        motto,
        advancedTopics: [],
        stars: 0,
      };

      let created;
      try {
        created = await createUserWithWorkspace(env.DB, {
          id: userId,
          username,
          passwordHash: hash,
          passwordSalt: salt,
          displayName: name,
          feishuChatId: feishuChatIdCandidate,
          profile,
        });
      } catch (err) {
        if (err instanceof UsernameTakenError) {
          return resJson({ error: err.message }, 409);
        }
        throw err;
      }

      const { token: sessionToken, expiresAt } = await signUserSessionToken(
        getSessionSecret(env),
        {
          id: created.id,
          username: created.username,
          role: created.role,
          tokenVersion: Number(created.token_version ?? 0),
        },
      );

      return resJson(
        {
          ok: true,
          sessionToken,
          expiresAt,
          user: {
            id: created.id,
            username: created.username,
            role: created.role,
            displayName: created.display_name,
            wechatBound: Boolean(created.wechat_openid),
            feishuBound: Boolean(
              created.feishu_chat_id &&
                created.feishu_chat_id.trim() !== '' &&
                created.feishu_chat_id.trim() !== '*',
            ),
          },
        },
        201,
      );
    }

    // 1.1 登录获取 7 天 HMAC 签名会话（支持 V2 多用户 username+password，兼容旧版 passcode）
    if (pathname === '/api/auth/login' && request.method === 'POST') {
      const ip = getClientIp(request);
      const rlKey = `rl_login_${ip}`;
      const rl = await consumeAuthRateLimit(env, rlKey, LOGIN_MAX_ATTEMPTS, LOGIN_LOCKOUT_MS);
      if (!rl.allowed) {
        const retryAfterSec = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
        return resJson(
          { error: `输错次数过多，请 ${Math.ceil(retryAfterSec / 60)} 分钟后再试`, retryAfterSec },
          429,
        );
      }

      let body: { username?: string; password?: string; passcode?: string } = {};
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return resJson({ error: '请求格式错误' }, 400);
      }

      // 分支 A：V2.0 多用户账号密码登录
      if (typeof body.username === 'string' && body.username.trim()) {
        if (!env.DB) {
          return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
        }
        const username = body.username.trim().toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';
        const userRow = await findUserByUsername(env.DB, username);
        const passOk = userRow
          ? await verifyPassword(password, userRow.password_hash, userRow.password_salt)
          : false;

        if (!userRow || !passOk) {
          return resJson(
            {
              error: '账号或密码不正确',
              remainingAttempts: rl.remainingAttempts,
            },
            401,
          );
        }

        await clearAuthRateLimit(env, rlKey);
        const { token: sessionToken, expiresAt } = await signUserSessionToken(
          getSessionSecret(env),
          {
            id: userRow.id,
            username: userRow.username,
            role: userRow.role,
            tokenVersion: Number(userRow.token_version ?? 0),
          },
        );
        return resJson({
          ok: true,
          sessionToken,
          expiresAt,
          user: {
            id: userRow.id,
            username: userRow.username,
            role: userRow.role,
            displayName: userRow.display_name,
            wechatBound: Boolean(userRow.wechat_openid),
            feishuBound: Boolean(
              userRow.feishu_chat_id &&
                userRow.feishu_chat_id.trim() !== '' &&
                userRow.feishu_chat_id.trim() !== '*',
            ),
          },
        });
      }

      // 分支 B：兼容旧版单用户口令登录（保留向后兼容）
      if (!env.APP_PASSCODE?.trim()) {
        return resJson({ error: '请输入账号和密码登录' }, 400);
      }
      const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';

      if (!passcode || !timingSafeEqualStr(passcode, env.APP_PASSCODE.trim())) {
        return resJson(
          {
            error: '口令不正确',
            remainingAttempts: rl.remainingAttempts,
          },
          401,
        );
      }

      await clearAuthRateLimit(env, rlKey);
      const { token: sessionToken, expiresAt } = await signSessionToken(getSessionSecret(env));
      return resJson({ ok: true, sessionToken, expiresAt });
    }

    // 1.15 验证当前会话是否有效（GET /api/auth/verify）
    if (pathname === '/api/auth/verify' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      return resJson({ ok: true, expiresAt: auth.expiresAt, userId: auth.userId });
    }

    // 1.16 获取当前登录用户信息（GET /api/auth/me）
    if (pathname === '/api/auth/me' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (!env.DB) {
        return resJson({ error: 'Database not configured' }, 500);
      }
      const userRow = await findUserById(env.DB, auth.userId);
      if (!userRow) {
        return resJson({ error: 'User not found' }, 404);
      }
      return resJson({
        ok: true,
        expiresAt: auth.expiresAt,
        user: {
          id: userRow.id,
          username: userRow.username,
          role: userRow.role,
          displayName: userRow.display_name,
          wechatBound: Boolean(userRow.wechat_openid),
          feishuBound: Boolean(
            userRow.feishu_chat_id &&
              userRow.feishu_chat_id.trim() !== '' &&
              userRow.feishu_chat_id.trim() !== '*',
          ),
        },
      });
    }

    // 1.17 登录后自助修改密码（POST /api/auth/change-password，递增 token_version 使其他设备会话立即失效）
    if (pathname === '/api/auth/change-password' && request.method === 'POST') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (!env.DB) {
        return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
      }

      let body: {
        currentPassword?: string;
        newPassword?: string;
        confirmPassword?: string;
      } = {};
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return resJson({ error: '请求格式错误' }, 400);
      }

      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword =
        typeof body.confirmPassword === 'string' ? body.confirmPassword : undefined;

      if (!currentPassword || !newPassword) {
        return resJson({ error: '请填写当前密码和新密码' }, 400);
      }
      if (confirmPassword !== undefined && newPassword !== confirmPassword) {
        return resJson({ error: '两次输入的新密码不一致' }, 400);
      }

      const strength = validatePasswordStrength(newPassword);
      if (!strength.ok) {
        return resJson({ error: strength.error ?? '新密码强度不足' }, 400);
      }
      if (newPassword === currentPassword) {
        return resJson({ error: '新密码不能与当前密码相同' }, 400);
      }

      const ip = getClientIp(request);
      const rlKey = `rl_chgpwd_${auth.userId}_${ip}`;
      const rl = await consumeAuthRateLimit(env, rlKey, LOGIN_MAX_ATTEMPTS, LOGIN_LOCKOUT_MS);
      if (!rl.allowed) {
        const retryAfterSec = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
        return resJson(
          {
            error: `验证失败次数过多，请 ${Math.ceil(retryAfterSec / 60)} 分钟后再试`,
            retryAfterSec,
          },
          429,
        );
      }

      const userRow = await findUserById(env.DB, auth.userId);
      const curOk = userRow
        ? await verifyPassword(currentPassword, userRow.password_hash, userRow.password_salt)
        : false;
      if (!userRow || !curOk) {
        return resJson(
          {
            error: '当前密码不正确',
            remainingAttempts: rl.remainingAttempts,
          },
          401,
        );
      }

      const { hash, salt } = await hashPassword(newPassword);
      const updated = await updateUserPasswordAndBumpVersion(env.DB, userRow.id, hash, salt);
      if (!updated) {
        return resJson({ error: '操作无法完成，请稍后重试' }, 400);
      }
      await clearAuthRateLimit(env, rlKey);

      // 为当前请求重新签发新版本会话（其他所有旧设备会话因 token_version 不匹配立即失效）
      const { token: sessionToken, expiresAt } = await signUserSessionToken(
        getSessionSecret(env),
        {
          id: userRow.id,
          username: userRow.username,
          role: userRow.role,
          tokenVersion: updated.newTokenVersion,
        },
      );
      return resJson({
        ok: true,
        sessionToken,
        expiresAt,
        message: '密码已更新，其他设备的旧会话已全部失效',
      });
    }

    // 1.18 主账号查看成员列表（GET /api/admin/users，仅 owner，绝不返回任何哈希或盐值）
    if (pathname === '/api/admin/users' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (auth.role !== 'owner') {
        return resJson({ error: '无权执行该操作' }, 403);
      }
      if (!env.DB) {
        return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
      }
      const users = await listUsersForAdmin(env.DB);
      return resJson({ ok: true, users });
    }

    // 1.19 主账号重置成员密码（POST /api/admin/users/reset-password，仅 owner 可重置 member）
    if (pathname === '/api/admin/users/reset-password' && request.method === 'POST') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (auth.role !== 'owner') {
        return resJson({ error: '无权执行该操作' }, 403);
      }
      if (!env.DB) {
        return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
      }

      const ip = getClientIp(request);
      const rlKey = `rl_admin_rst_${auth.userId}_${ip}`;
      const rl = await consumeAuthRateLimit(env, rlKey, 15, LOGIN_LOCKOUT_MS);
      if (!rl.allowed) {
        return resJson({ error: '操作过于频繁，请稍后再试' }, 429);
      }

      let body: {
        targetUserId?: string;
        targetUsername?: string;
        newPassword?: string;
      } = {};
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return resJson({ error: '请求格式错误' }, 400);
      }

      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const strength = validatePasswordStrength(newPassword);
      if (!strength.ok) {
        return resJson({ error: strength.error ?? '新密码强度不足' }, 400);
      }

      const targetId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
      const targetUsername =
        typeof body.targetUsername === 'string' ? body.targetUsername.trim().toLowerCase() : '';
      if (!targetId && !targetUsername) {
        return resJson({ error: '操作无法完成，请检查目标账号或参数' }, 400);
      }

      const targetRow = targetId
        ? await findUserById(env.DB, targetId)
        : await findUserByUsername(env.DB, targetUsername);

      // 使用统一泛化提示，避免泄露目标账号状态细节
      if (!targetRow) {
        return resJson({ error: '操作无法完成，请检查目标账号或参数' }, 400);
      }
      if (targetRow.role === 'owner') {
        return resJson({ error: '主账号请通过「修改密码」自行更新' }, 400);
      }

      const { hash, salt } = await hashPassword(newPassword);
      const updated = await updateUserPasswordAndBumpVersion(env.DB, targetRow.id, hash, salt);
      if (!updated) {
        return resJson({ error: '操作无法完成，请检查目标账号或参数' }, 400);
      }

      return resJson({
        ok: true,
        targetUserId: targetRow.id,
        targetUsername: targetRow.username,
        message: '成员密码已重置，该成员的旧会话已全部失效',
      });
    }

    // 1.19b 主账号绑定/解绑用户专属飞书群（PUT /api/admin/users/feishu-chat，仅 owner）
    if (pathname === '/api/admin/users/feishu-chat' && request.method === 'PUT') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (auth.role !== 'owner') {
        return resJson({ error: '无权执行该操作' }, 403);
      }
      if (!env.DB) {
        return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
      }

      let body: {
        targetUserId?: string;
        targetUsername?: string;
        feishuChatId?: string | null;
      } = {};
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return resJson({ error: '请求格式错误' }, 400);
      }

      const rawChatId =
        body.feishuChatId === null || body.feishuChatId === undefined
          ? ''
          : typeof body.feishuChatId === 'string'
            ? body.feishuChatId.trim()
            : '__INVALID__';
      if (rawChatId && !/^oc_[a-zA-Z0-9_-]{4,100}$/.test(rawChatId)) {
        return resJson({ error: '飞书群 ID 格式不正确' }, 400);
      }

      const targetId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
      const targetUsername =
        typeof body.targetUsername === 'string' ? body.targetUsername.trim().toLowerCase() : '';
      if (!targetId && !targetUsername) {
        return resJson({ error: '操作无法完成，请检查目标账号或参数' }, 400);
      }

      const targetRow = targetId
        ? await findUserById(env.DB, targetId)
        : await findUserByUsername(env.DB, targetUsername);
      if (!targetRow) {
        return resJson({ error: '操作无法完成，请检查目标账号或参数' }, 400);
      }

      const normalized = rawChatId || null;
      try {
        await updateUserFeishuChatId(env.DB, targetRow.id, normalized);
      } catch (err) {
        if (err instanceof FeishuChatAlreadyBoundError) {
          return resJson({ error: err.message }, 409);
        }
        throw err;
      }

      return resJson({
        ok: true,
        userId: targetRow.id,
        username: targetRow.username,
        feishuChatId: normalized,
      });
    }

    // 1.2 读取当前用户独立云端工作区（GET /api/workspace）
    if (pathname === '/api/workspace' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (!env.DB) {
        return resJson({ error: 'Database not configured' }, 500);
      }
      const ws = await getUserWorkspace(env.DB, auth.userId);
      if (!ws) {
        return resJson({ error: 'Workspace not found' }, 404);
      }
      return resJson({ ok: true, workspace: ws });
    }

    // 1.25 保存当前用户独立云端工作区（PUT /api/workspace）
    if (pathname === '/api/workspace' && request.method === 'PUT') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (!env.DB) {
        return resJson({ error: 'Database not configured' }, 500);
      }
      try {
        const body = (await request.json()) as {
          profile?: Record<string, unknown>;
          mistakes?: Array<Record<string, unknown> & { id?: string; createdAt?: string }>;
          reflections?: Array<Record<string, unknown>>;
          quizRecords?: Array<Record<string, unknown>>;
          knowledgeNodeOverrides?: Record<string, KnowledgeOverrideEntry>;
          selectedPrintMistakeIds?: string[];
          sprintGuides?: Array<Record<string, unknown>>;
        };
        const mistakes = Array.isArray(body.mistakes) ? body.mistakes : [];
        if (mistakes.length > MAX_WORKSPACE_MISTAKES) {
          return resJson(
            {
              error: `错题数量（${mistakes.length} 条）超过单次云端保存安全上限（${MAX_WORKSPACE_MISTAKES} 条），已阻止保存以避免数据截断，请先导出备份并按学期归档`,
              code: 'WORKSPACE_TOO_LARGE',
              maxMistakes: MAX_WORKSPACE_MISTAKES,
            },
            413,
          );
        }
        const saved = await saveUserWorkspace(env.DB, auth.userId, {
          profile: body.profile ?? {},
          mistakes,
          reflections: Array.isArray(body.reflections) ? body.reflections : [],
          quizRecords: Array.isArray(body.quizRecords) ? body.quizRecords : [],
          knowledgeNodeOverrides:
            body.knowledgeNodeOverrides && typeof body.knowledgeNodeOverrides === 'object'
              ? body.knowledgeNodeOverrides
              : {},
          selectedPrintMistakeIds: Array.isArray(body.selectedPrintMistakeIds)
            ? body.selectedPrintMistakeIds
            : [],
          sprintGuides: Array.isArray(body.sprintGuides) ? body.sprintGuides : [],
        });
        return resJson({ ok: true, ...saved });
      } catch (err) {
        if (err instanceof WorkspaceTooLargeError) {
          return resJson(
            {
              error: err.message,
              code: 'WORKSPACE_TOO_LARGE',
              maxMistakes: MAX_WORKSPACE_MISTAKES,
            },
            413,
          );
        }
        return resJson({ error: 'Invalid workspace payload' }, 400);
      }
    }

    // 1.26 一键导出当前用户全部数据备份（GET /api/backup/export，不含任何敏感字段）
    if (pathname === '/api/backup/export' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (!env.DB) {
        return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
      }
      const backup = await exportUserBackup(env.DB, auth.userId);
      if (!backup) {
        return resJson({ error: 'User not found' }, 404);
      }
      const safeName = backup.user.username.replace(/[^a-zA-Z0-9_-]/g, '');
      const filename = `shiguang-backup-${safeName || 'user'}-${getTodayDateString()}.json`;
      return new Response(JSON.stringify(backup, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
          ...getCorsHeaders(request),
        },
      });
    }

    // 1.27 主账号一键导出全部用户备份（GET /api/admin/backup/export，仅 owner，不含任何敏感字段）
    if (pathname === '/api/admin/backup/export' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (auth.role !== 'owner') {
        return resJson({ error: '无权执行该操作' }, 403);
      }
      if (!env.DB) {
        return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
      }
      const backup = await exportAllUsersBackup(env.DB);
      const filename = `shiguang-all-users-backup-${getTodayDateString()}.json`;
      return new Response(JSON.stringify(backup, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
          ...getCorsHeaders(request),
        },
      });
    }

    // 1.28 推送家长周报至当前登录学生绑定的专属飞书群（POST /api/report/weekly/push-feishu）
    if (pathname === '/api/report/weekly/push-feishu' && request.method === 'POST') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok || !auth.userId) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (!env.DB) {
        return resJson({ error: '服务端尚未绑定 D1 数据库' }, 500);
      }
      const userRow = await findUserById(env.DB, auth.userId);
      const chatId = userRow?.feishu_chat_id?.trim() ?? '';
      if (!chatId || chatId === '*') {
        return resJson(
          { error: '当前账号尚未绑定专属飞书收集群，请联系主账号绑定后再推送' },
          400,
        );
      }
      if (!env.FEISHU_APP_ID || !env.FEISHU_APP_SECRET) {
        return resJson({ error: '服务端尚未配置飞书机器人凭证' }, 400);
      }

      let body: { title?: string; text?: string } = {};
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return resJson({ error: '请求格式错误' }, 400);
      }
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > 4000) {
        return resJson({ error: '周报正文不能为空且需在 4000 字以内' }, 400);
      }
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';

      const rlKey = `rl_weekly_push_${auth.userId}_${getTodayDateString()}`;
      const rl = await consumeAuthRateLimit(env, rlKey, 5, 24 * 3600 * 1000);
      if (!rl.allowed) {
        return resJson(
          { error: '今日家长周报推送次数已达上限（5 次），请明天再试' },
          429,
        );
      }

      const result = await sendFeishuChatMessage(env, chatId, {
        title: title || undefined,
        text,
      });
      if (!result.ok) {
        return resJson({ ok: false, error: result.error ?? '飞书推送失败' }, 502);
      }
      return resJson({
        ok: true,
        messageId: result.messageId ?? '',
        sentAt: Date.now(),
      });
    }

    // 1.3 受保护的 Gemini 多模态代理接口（POST /api/gemini，密钥仅存 Worker Secrets + 单用户 & 全局双重限流）
    if (pathname === '/api/gemini' && request.method === 'POST') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (!env.GEMINI_API_KEY?.trim()) {
        return resJson({ error: 'Worker 尚未配置 GEMINI_API_KEY Secret' }, 400);
      }

      const today = getTodayDateString();
      const quotaKey = `rl_gemini_${today}`;
      const dailyLimit = Math.max(
        1,
        Number(env.GEMINI_DAILY_LIMIT) || DEFAULT_GEMINI_DAILY_LIMIT,
      );
      const currentQuota = await readRateLimit(env, quotaKey);
      const usedCount = currentQuota ? currentQuota.count : 0;
      if (usedCount >= dailyLimit) {
        return resJson(
          { error: `今日云端 AI 额度已达安全上限（${dailyLimit} 次），请明天再试` },
          429,
        );
      }

      if (auth.userId) {
        const userQuotaKey = `rl_gemini_u_${auth.userId}_${today}`;
        const userLimit = Math.max(
          1,
          Number(env.GEMINI_USER_DAILY_LIMIT) || DEFAULT_GEMINI_USER_DAILY_LIMIT,
        );
        const userQuota = await readRateLimit(env, userQuotaKey);
        const userUsed = userQuota ? userQuota.count : 0;
        if (userUsed >= userLimit) {
          return resJson(
            { error: `你的账号今日 AI 使用次数已达上限（${userLimit} 次），请明天再试` },
            429,
          );
        }
        await env.INBOX_KV.put(
          userQuotaKey,
          JSON.stringify({ count: userUsed + 1, resetAt: Date.now() + 24 * 3600 * 1000 }),
        );
      }

      await env.INBOX_KV.put(
        quotaKey,
        JSON.stringify({ count: usedCount + 1, resetAt: Date.now() + 24 * 3600 * 1000 }),
      );

      try {
        const reqPayload = (await request.json()) as {
          model?: string;
          body?: unknown;
        };
        const rawModel = (reqPayload.model || 'gemini-3.5-flash-lite').trim();
        const model =
          /^gemini-(1\.5|2\.0|2\.5)-flash/i.test(rawModel) || !rawModel
            ? 'gemini-3.5-flash-lite'
            : rawModel;
        const upstreamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY.trim())}`;
        const upstreamRes = await fetch(upstreamUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reqPayload.body ?? {}),
        });
        const text = await upstreamRes.text();
        return new Response(text, {
          status: upstreamRes.status,
          headers: {
            'Content-Type': upstreamRes.headers.get('Content-Type') || 'application/json; charset=utf-8',
            ...getCorsHeaders(request),
          },
        });
      } catch (err) {
        return resJson(
          { error: `Gemini 代理请求失败：${err instanceof Error ? err.message : 'unknown'}` },
          502,
        );
      }
    }

    // 1.2 飞书主动拉取连通性测试（GET /api/feishu/test，多用户模式下仅 owner 可调用）
    if (pathname === '/api/feishu/test' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      if (env.DB && auth.userId && auth.role !== 'owner') {
        return resJson({ error: '无权执行该操作' }, 403);
      }
      if (!env.FEISHU_APP_ID || !env.FEISHU_APP_SECRET) {
        return resJson(
          { ok: false, chats: [], error: '尚未配置 FEISHU_APP_ID 或 FEISHU_APP_SECRET' },
          400,
        );
      }
      const result = await listFeishuBotChats(env);
      return resJson(result, result.ok ? 200 : 502);
    }

    // 1.5 飞书个人免费机器人事件回调（POST /feishu/webhook）
    if (pathname === '/feishu/webhook' && request.method === 'POST') {
      try {
        const payload = (await request.json()) as FeishuEventPayload;
        const incomingToken = String(payload.token ?? payload.header?.token ?? '').trim();
        const expectedToken = env.FEISHU_VERIFICATION_TOKEN?.trim() ?? '';
        if (
          expectedToken &&
          (!incomingToken || !timingSafeEqualStr(incomingToken, expectedToken))
        ) {
          return resJson({ error: 'Invalid verification token' }, 403);
        }

        // 飞书 URL 校验
        if (payload.type === 'url_verification' && payload.challenge) {
          return resJson({ challenge: payload.challenge });
        }

        // 处理接收消息事件
        if (payload.header?.event_type === 'im.message.receive_v1') {
          ctx.waitUntil(
            (async () => {
              const { item, messageId, chatId } = await parseFeishuMessageEvent(
                payload,
                env,
                getTodayDateString(),
              );
              if (!item) return;
              if (env.DB) {
                if (!chatId) return;
                const targetUser = await findUserByFeishuChatId(env.DB, chatId);
                if (!targetUser) return;
                const dedupKey = `feishu_synced_chat_${chatId}`;
                const perChatIds = await readSyncedFeishuIds(env, dedupKey);
                const legacyIds =
                  targetUser.role === 'owner'
                    ? await readSyncedFeishuIds(env, KV_KEY_FEISHU_SYNCED)
                    : [];
                if (
                  messageId &&
                  (perChatIds.includes(messageId) || legacyIds.includes(messageId))
                ) {
                  return;
                }
                const inserted = await insertUserInboxItems(env.DB, targetUser.id, [item]);
                if (messageId) {
                  await writeSyncedFeishuIds(env, [messageId, ...perChatIds], dedupKey);
                }
                if (inserted > 0) {
                  await replyFeishuMessage(
                    messageId,
                    `小思狐已收到！已存入「${targetUser.display_name || targetUser.username}」的拾光收集箱，打开网页即可自动批改归档。`,
                    env,
                  );
                }
                return;
              }
              const current = await readInbox(env);
              if (current.some((x) => x.id === item.id)) return;
              const updated = [item, ...current];
              await writeInbox(env, updated);
              if (messageId) {
                const syncedIds = await readSyncedFeishuIds(env);
                await writeSyncedFeishuIds(env, [messageId, ...syncedIds]);
              }
              await replyFeishuMessage(
                messageId,
                `小思狐已收到！已存入拾光收集箱（待整理 ${updated.length} 条），周末打开网页即可一键整理。`,
                env,
              );
            })(),
          );
        }

        return resJson({ ok: true });
      } catch {
        return resJson({ error: 'Invalid Feishu event payload' }, 400);
      }
    }

    // 2. 企业微信回调 URL 验证（GET）
    if (pathname === '/wecom/callback' && request.method === 'GET') {
      const msgSignature = url.searchParams.get('msg_signature') ?? '';
      const timestamp = url.searchParams.get('timestamp') ?? '';
      const nonce = url.searchParams.get('nonce') ?? '';
      const echostr = url.searchParams.get('echostr') ?? '';

      if (!env.WECOM_TOKEN || !env.WECOM_ENCODING_AES_KEY) {
        return new Response('Missing WeCom secrets', { status: 500 });
      }
      if (!verifyWeComSignature(env.WECOM_TOKEN, timestamp, nonce, echostr, msgSignature)) {
        return new Response('Invalid signature', { status: 403 });
      }

      try {
        const { message } = decryptWeComMessage(
          env.WECOM_ENCODING_AES_KEY,
          echostr,
          env.WECOM_CORP_ID,
        );
        return new Response(message, {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      } catch (err) {
        return new Response(
          `Decrypt failed: ${err instanceof Error ? err.message : 'unknown'}`,
          { status: 400 },
        );
      }
    }

    // 3. 企业微信加密消息回调（POST）
    if (pathname === '/wecom/callback' && request.method === 'POST') {
      const msgSignature = url.searchParams.get('msg_signature') ?? '';
      const timestamp = url.searchParams.get('timestamp') ?? '';
      const nonce = url.searchParams.get('nonce') ?? '';

      if (!env.WECOM_TOKEN || !env.WECOM_ENCODING_AES_KEY) {
        return new Response('Missing WeCom secrets', { status: 500 });
      }

      const rawBody = await request.text();
      const encrypted = extractEncryptFromXml(rawBody);
      if (!verifyWeComSignature(env.WECOM_TOKEN, timestamp, nonce, encrypted, msgSignature)) {
        return new Response('Invalid signature', { status: 403 });
      }

      try {
        const { message: innerXml } = decryptWeComMessage(
          env.WECOM_ENCODING_AES_KEY,
          encrypted,
          env.WECOM_CORP_ID,
        );
        ctx.waitUntil(processIncomingWeComXml(innerXml, env));
        return new Response('success', {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      } catch (err) {
        return new Response(
          `Decrypt failed: ${err instanceof Error ? err.message : 'unknown'}`,
          { status: 400 },
        );
      }
    }

    // 4. 网页端拉取收集箱（GET /api/inbox，按用户隔离；仅 owner / 绑定群账号触发飞书拉取）
    if (pathname === '/api/inbox' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      const useD1Inbox = Boolean(env.DB && auth.userId);
      let items: StoredInboxItem[] = useD1Inbox
        ? await readUserInbox(env.DB!, auth.userId!)
        : await readInbox(env);
      let feishuSync: {
        enabled: boolean;
        chatsCount: number;
        pulledCount: number;
        error?: string;
      } = {
        enabled: false,
        chatsCount: 0,
        pulledCount: 0,
      };

      // 多用户隔离：仅当账号显式绑定了 feishu_chat_id 时才拉取其专属飞书群消息
      let canPullFeishu = true;
      let boundChatId = '';
      let isOwnerAccount = false;
      if (useD1Inbox) {
        const userRow = await findUserById(env.DB!, auth.userId!);
        boundChatId = userRow?.feishu_chat_id?.trim() ?? '';
        isOwnerAccount = userRow?.role === 'owner';
        canPullFeishu = Boolean(boundChatId);
      }

      const skipFeishu = url.searchParams.get('skipFeishu') === '1';
      if (!skipFeishu && canPullFeishu && env.FEISHU_APP_ID && env.FEISHU_APP_SECRET) {
        const usePerChatDedup = useD1Inbox && Boolean(boundChatId) && boundChatId !== '*';
        const dedupKey = usePerChatDedup
          ? `feishu_synced_chat_${boundChatId}`
          : KV_KEY_FEISHU_SYNCED;
        const primarySyncedIds = await readSyncedFeishuIds(env, dedupKey);
        const legacySyncedIds =
          usePerChatDedup && isOwnerAccount
            ? await readSyncedFeishuIds(env, KV_KEY_FEISHU_SYNCED)
            : [];
        const syncedSet = new Set([...primarySyncedIds, ...legacySyncedIds]);

        let pullOptions: { targetChatId?: string | null; excludeChatIds?: Set<string> } | undefined;
        if (usePerChatDedup) {
          pullOptions = { targetChatId: boundChatId };
        } else if (useD1Inbox && boundChatId === '*') {
          const otherBoundIds = await listBoundFeishuChatIds(env.DB!, auth.userId!);
          pullOptions = { excludeChatIds: new Set(otherBoundIds) };
        }

        const pullResult = await pullFeishuGroupMessages(
          env,
          syncedSet,
          getTodayDateString(),
          pullOptions,
        );
        feishuSync = {
          enabled: pullResult.enabled,
          chatsCount: pullResult.chatsCount,
          pulledCount: pullResult.pulledCount,
          ...(pullResult.error ? { error: pullResult.error } : {}),
        };

        if (pullResult.items.length > 0) {
          if (useD1Inbox) {
            await insertUserInboxItems(env.DB!, auth.userId!, pullResult.items);
            items = await readUserInbox(env.DB!, auth.userId!);
          } else {
            const existingIds = new Set(items.map((i) => i.id));
            const uniqueNew = pullResult.items.filter((i) => !existingIds.has(i.id));
            if (uniqueNew.length > 0) {
              items = [...uniqueNew, ...items];
              await writeInbox(env, items);
            }
          }
        }
        if (pullResult.newSyncedIds.length > 0) {
          await writeSyncedFeishuIds(
            env,
            [...pullResult.newSyncedIds, ...primarySyncedIds],
            dedupKey,
          );
        }
      }

      return resJson({ items, feishuSync });
    }

    // 5. 外部入口直传（POST /api/inbox，兼容 iOS 快捷指令表单/纯文本/JSON/裸 Base64）
    if (pathname === '/api/inbox' && request.method === 'POST') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      try {
        const today = getTodayDateString();
        const contentType = (request.headers.get('Content-Type') ?? '').toLowerCase();
        let incoming: StoredInboxItem[] = [];

        if (contentType.includes('multipart/form-data')) {
          const form = await request.formData();
          const fileField = form.get('file') ?? form.get('image');
          let imageDataUrl: string | undefined;
          let attachmentDataUrl: string | undefined;
          let attachmentName: string | undefined;
          let attachmentMimeType: string | undefined;
          let detectedKind: StoredInboxItem['kind'] | undefined;

          if (fileField && typeof fileField === 'object' && 'arrayBuffer' in fileField) {
            const blob = fileField as Blob & { name?: string };
            const mime = (blob.type || '').split(';')[0].trim().toLowerCase();
            const isPdf =
              mime === 'application/pdf' ||
              Boolean(blob.name?.toLowerCase().endsWith('.pdf'));
            const isAudio = mime.startsWith('audio/');
            const buf = await blob.arrayBuffer();
            const maxAllowed = isPdf || isAudio ? MAX_ATTACHMENT_BYTES : MAX_IMAGE_BYTES;

            if (buf.byteLength > maxAllowed) {
              return resJson(
                {
                  error: isPdf || isAudio
                    ? '文件超过 4MB，请压缩后重试或分批上传'
                    : '图片超过 1.5MB，请先压缩再上传',
                },
                413,
              );
            }
            if (buf.byteLength > 0) {
              const resolvedMime =
                mime || (isPdf ? 'application/pdf' : isAudio ? 'audio/webm' : 'image/jpeg');
              const dataUrl = await arrayBufferToDataUrl(buf, resolvedMime);
              attachmentMimeType = resolvedMime;
              attachmentName = blob.name;
              if (isPdf) {
                attachmentDataUrl = dataUrl;
                detectedKind = 'pdf';
              } else if (isAudio) {
                attachmentDataUrl = dataUrl;
                detectedKind = 'audio';
              } else {
                imageDataUrl = dataUrl;
                detectedKind = 'photo';
              }
            }
          }

          const rawContent = form.get('content');
          const rawLabel = form.get('sourceLabel');
          const rawKind = form.get('kind');
          const rawChannel = form.get('sourceChannel');
          const textContent = typeof rawContent === 'string' ? rawContent.trim() : '';
          const sourceLabel =
            typeof rawLabel === 'string' && rawLabel.trim()
              ? rawLabel.trim()
              : '全平台速传';
          const sourceChannel =
            typeof rawChannel === 'string' && rawChannel.trim()
              ? rawChannel.trim()
              : 'quick_capture';
          const kind: StoredInboxItem['kind'] =
            rawKind === 'photo' ||
            rawKind === 'screenshot' ||
            rawKind === 'pdf' ||
            rawKind === 'audio' ||
            rawKind === 'voice' ||
            rawKind === 'text'
              ? rawKind
              : (detectedKind ?? 'text');

          if (textContent || imageDataUrl || attachmentDataUrl) {
            const defaultDesc =
              kind === 'pdf'
                ? `（PDF 文档：${attachmentName || '试卷.pdf'}，待 Gemini 拆题解析）`
                : kind === 'audio'
                  ? '（语音录音，待 Gemini 听写并归类）'
                  : '（试卷照片，待 Gemini 识别题干与公式）';
            incoming = [
              {
                id: `ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                kind,
                sourceChannel,
                sourceLabel,
                content: textContent || defaultDesc,
                imageDataUrl,
                attachmentDataUrl,
                attachmentName,
                attachmentMimeType,
                createdAt: today,
              },
            ];
          }
        } else if (contentType.includes('text/plain')) {
          const text = (await request.text()).trim();
          if (text) {
            incoming = [
              {
                id: `ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                kind: 'text',
                sourceLabel: 'iPhone 快捷指令',
                content: text,
                createdAt: today,
              },
            ];
          }
        } else {
          const payload = (await request.json()) as {
            items?: (Partial<StoredInboxItem> & { imageBase64?: string })[];
            id?: string;
            content?: string;
            kind?: StoredInboxItem['kind'];
            sourceChannel?: string;
            sourceLabel?: string;
            imageDataUrl?: string;
            imageBase64?: string;
            attachmentDataUrl?: string;
            attachmentName?: string;
            attachmentMimeType?: string;
            createdAt?: string;
          };
          const rawList = Array.isArray(payload.items) ? payload.items : [payload];
          incoming = rawList
            .map((entry, idx) => {
              let imgUrl = entry.imageDataUrl;
              if (!imgUrl && entry.imageBase64) {
                const cleaned = entry.imageBase64.replace(/\s+/g, '');
                if (cleaned) {
                  imgUrl = cleaned.startsWith('data:')
                    ? cleaned
                    : `data:image/jpeg;base64,${cleaned}`;
                }
              }
              return {
                id: entry.id || `ext_${Date.now()}_${idx}`,
                kind:
                  entry.kind ??
                  (entry.attachmentMimeType === 'application/pdf'
                    ? 'pdf'
                    : entry.attachmentMimeType?.startsWith('audio/')
                      ? 'audio'
                      : imgUrl
                        ? 'photo'
                        : 'text'),
                sourceChannel: entry.sourceChannel?.trim() || 'quick_capture',
                sourceLabel: entry.sourceLabel?.trim() || '全平台速传',
                content:
                  entry.content?.trim() ||
                  (imgUrl ? '（试卷图，待 AI 识别题干与公式）' : ''),
                imageDataUrl: imgUrl,
                attachmentDataUrl: entry.attachmentDataUrl,
                attachmentName: entry.attachmentName,
                attachmentMimeType: entry.attachmentMimeType,
                createdAt: entry.createdAt || today,
              };
            })
            .filter((entry) =>
              Boolean(entry.content || entry.imageDataUrl || entry.attachmentDataUrl),
            );
        }

        if (incoming.length === 0) {
          return resJson({ error: 'Empty payload: provide content or image' }, 400);
        }

        if (env.DB && auth.userId) {
          const added = await insertUserInboxItems(env.DB, auth.userId, incoming);
          const allAfter = await readUserInbox(env.DB, auth.userId);
          return resJson({ ok: true, added, total: allAfter.length });
        }

        const current = await readInbox(env);
        const existingIds = new Set(current.map((i) => i.id));
        const uniqueNew = incoming.filter((i) => !existingIds.has(i.id));
        const next = [...uniqueNew, ...current];
        await writeInbox(env, next);
        return resJson({ ok: true, added: uniqueNew.length, total: next.length });
      } catch {
        return resJson({ error: 'Invalid request payload' }, 400);
      }
    }

    // 6. 网页归档后清理已处理条目（POST /api/inbox/ack）
    if (pathname === '/api/inbox/ack' && request.method === 'POST') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      try {
        const payload = (await request.json()) as { ids?: string[] };
        const ids = Array.isArray(payload.ids) ? payload.ids.map((id) => String(id)) : [];
        if (env.DB && auth.userId) {
          const removed = await deleteUserInboxItems(env.DB, auth.userId, ids);
          const rest = await readUserInbox(env.DB, auth.userId);
          return resJson({ ok: true, removed, remaining: rest.length });
        }
        const ackSet = new Set(ids);
        const current = await readInbox(env);
        const remaining = current.filter((item) => !ackSet.has(item.id));
        await writeInbox(env, remaining);
        return resJson({
          ok: true,
          removed: current.length - remaining.length,
          remaining: remaining.length,
        });
      } catch {
        return resJson({ error: 'Invalid JSON payload' }, 400);
      }
    }

    return resJson({ error: 'Not Found' }, 404);
  },
};
