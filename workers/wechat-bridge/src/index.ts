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
  type FeishuEventPayload,
} from './feishu.ts';
import {
  getClientIp,
  getCorsHeaders,
  isForbiddenBrowserOrigin,
  signSessionToken,
  timingSafeEqualStr,
  verifySessionToken,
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
): Promise<{ ok: boolean; expiresAt?: number }> {
  const token = extractRequestToken(request);
  if (!token) return { ok: false };

  // 1. 短期 HMAC-SHA256 签名会话（sgs1.*）
  const sessionSecret = getSessionSecret(env);
  if (token.startsWith('sgs1.') && sessionSecret) {
    const check = await verifySessionToken(token, sessionSecret);
    if (check.valid) return { ok: true, expiresAt: check.expiresAt };
    return { ok: false };
  }

  // 2. 服务端自动化脚本/快捷指令兼容（仅允许请求头传入轮换后的 SYNC_TOKEN，禁止 URL ?token=）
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

async function readSyncedFeishuIds(env: Env): Promise<string[]> {
  const raw = await env.INBOX_KV.get(KV_KEY_FEISHU_SYNCED);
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

async function writeSyncedFeishuIds(env: Env, ids: string[]): Promise<void> {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
    if (unique.length >= MAX_SYNCED_IDS) break;
  }
  await env.INBOX_KV.put(KV_KEY_FEISHU_SYNCED, JSON.stringify(unique));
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
        authMode: 'passcode+session',
        feishuMode: 'pull+webhook',
        configured: {
          passcode: Boolean(env.APP_PASSCODE),
          sessionSecret: Boolean(env.SESSION_SECRET),
          syncToken: Boolean(env.SYNC_TOKEN),
          feishuAppId: Boolean(env.FEISHU_APP_ID),
          feishuAppSecret: Boolean(env.FEISHU_APP_SECRET),
          geminiProxy: Boolean(env.GEMINI_API_KEY),
        },
      });
    }

    // 1.1 口令登录获取 7 天 HMAC 签名会话（POST /api/auth/login，含 IP 防爆破锁定）
    if (pathname === '/api/auth/login' && request.method === 'POST') {
      if (!env.APP_PASSCODE?.trim()) {
        return resJson({ error: '服务端尚未配置访问口令 APP_PASSCODE' }, 400);
      }
      const ip = getClientIp(request);
      const rlKey = `rl_login_${ip}`;
      const now = Date.now();
      const existing = await readRateLimit(env, rlKey);
      if (existing && now < existing.resetAt && existing.count >= LOGIN_MAX_ATTEMPTS) {
        const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
        return resJson(
          { error: `输错次数过多，请 ${Math.ceil(retryAfterSec / 60)} 分钟后再试`, retryAfterSec },
          429,
        );
      }

      let passcode = '';
      try {
        const body = (await request.json()) as { passcode?: string };
        passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
      } catch {
        return resJson({ error: '请求格式错误' }, 400);
      }

      if (!passcode || !timingSafeEqualStr(passcode, env.APP_PASSCODE.trim())) {
        const nextCount = existing && now < existing.resetAt ? existing.count + 1 : 1;
        const resetAt =
          existing && now < existing.resetAt ? existing.resetAt : now + LOGIN_LOCKOUT_MS;
        await env.INBOX_KV.put(rlKey, JSON.stringify({ count: nextCount, resetAt }));
        return resJson(
          {
            error: '口令不正确',
            remainingAttempts: Math.max(0, LOGIN_MAX_ATTEMPTS - nextCount),
          },
          401,
        );
      }

      if (existing) {
        await env.INBOX_KV.put(rlKey, JSON.stringify({ count: 0, resetAt: 0 }));
      }
      const { token: sessionToken, expiresAt } = await signSessionToken(getSessionSecret(env));
      return resJson({ ok: true, sessionToken, expiresAt });
    }

    // 1.15 验证当前会话是否有效（GET /api/auth/verify）
    if (pathname === '/api/auth/verify' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      return resJson({ ok: true, expiresAt: auth.expiresAt });
    }

    // 1.3 受保护的 Gemini 多模态代理接口（POST /api/gemini，密钥仅存 Worker Secrets + 每日防盗刷限流）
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

    // 1.2 飞书主动拉取连通性测试（GET /api/feishu/test）
    if (pathname === '/api/feishu/test' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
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
        const incomingToken = payload.token ?? payload.header?.token ?? '';
        if (
          env.FEISHU_VERIFICATION_TOKEN &&
          incomingToken &&
          incomingToken !== env.FEISHU_VERIFICATION_TOKEN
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
              const { item, messageId } = await parseFeishuMessageEvent(
                payload,
                env,
                getTodayDateString(),
              );
              if (!item) return;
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

    // 4. 网页端拉取收集箱（GET /api/inbox，自动触发飞书收集群主动拉取）
    if (pathname === '/api/inbox' && request.method === 'GET') {
      const auth = await verifyApiAuth(request, env);
      if (!auth.ok) {
        return resJson({ error: 'Unauthorized' }, 401);
      }
      let items = await readInbox(env);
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

      const skipFeishu = url.searchParams.get('skipFeishu') === '1';
      if (!skipFeishu && env.FEISHU_APP_ID && env.FEISHU_APP_SECRET) {
        const syncedIds = await readSyncedFeishuIds(env);
        const syncedSet = new Set(syncedIds);
        const pullResult = await pullFeishuGroupMessages(
          env,
          syncedSet,
          getTodayDateString(),
        );
        feishuSync = {
          enabled: pullResult.enabled,
          chatsCount: pullResult.chatsCount,
          pulledCount: pullResult.pulledCount,
          ...(pullResult.error ? { error: pullResult.error } : {}),
        };

        if (pullResult.items.length > 0) {
          const existingIds = new Set(items.map((i) => i.id));
          const uniqueNew = pullResult.items.filter((i) => !existingIds.has(i.id));
          if (uniqueNew.length > 0) {
            items = [...uniqueNew, ...items];
            await writeInbox(env, items);
          }
        }
        if (pullResult.newSyncedIds.length > 0) {
          await writeSyncedFeishuIds(env, [...pullResult.newSyncedIds, ...syncedIds]);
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
        const ackSet = new Set(Array.isArray(payload.ids) ? payload.ids : []);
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
