export interface FeishuEnv {
  FEISHU_APP_ID?: string;
  FEISHU_APP_SECRET?: string;
  FEISHU_VERIFICATION_TOKEN?: string;
  FEISHU_CHAT_ID?: string;
}

export interface FeishuChatSummary {
  chat_id: string;
  name: string;
}

export interface FeishuPullResult {
  enabled: boolean;
  chatsCount: number;
  pulledCount: number;
  items: FeishuStoredItem[];
  newSyncedIds: string[];
  error?: string;
}

export interface FeishuStoredItem {
  id: string;
  kind: 'photo' | 'pdf' | 'audio' | 'text';
  sourceChannel: 'feishu_bot';
  sourceLabel: string;
  content: string;
  imageDataUrl?: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  createdAt: string;
}

const MAX_FEISHU_FILE_BYTES = 4_000_000;

async function arrayBufferToDataUrl(buf: ArrayBuffer, mimeType: string): Promise<string> {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const cleanMime = mimeType.split(';')[0].trim() || 'application/octet-stream';
  return `data:${cleanMime};base64,${btoa(binary)}`;
}

async function getTenantAccessTokenWithError(
  env: FeishuEnv,
): Promise<{ token: string | null; error?: string }> {
  if (!env.FEISHU_APP_ID || !env.FEISHU_APP_SECRET) {
    return { token: null, error: '未配置 FEISHU_APP_ID 或 FEISHU_APP_SECRET' };
  }
  try {
    const res = await fetch(
      'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app_id: env.FEISHU_APP_ID,
          app_secret: env.FEISHU_APP_SECRET,
        }),
      },
    );
    if (!res.ok) {
      return { token: null, error: `飞书鉴权 HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      code?: number;
      msg?: string;
      tenant_access_token?: string;
    };
    if (data.code === 0 && data.tenant_access_token) {
      return { token: data.tenant_access_token };
    }
    return {
      token: null,
      error: `飞书鉴权失败（code ${data.code ?? 'unknown'}: ${data.msg ?? '未知错误'}）`,
    };
  } catch (err) {
    return {
      token: null,
      error: `无法连接飞书接口：${err instanceof Error ? err.message : '网络异常'}`,
    };
  }
}

async function getTenantAccessToken(env: FeishuEnv): Promise<string | null> {
  const { token } = await getTenantAccessTokenWithError(env);
  return token;
}

export async function listFeishuBotChats(
  env: FeishuEnv,
): Promise<{ ok: boolean; chats: FeishuChatSummary[]; error?: string }> {
  const { token, error } = await getTenantAccessTokenWithError(env);
  if (!token) {
    return { ok: false, chats: [], error };
  }
  try {
    const res = await fetch(
      'https://open.feishu.cn/open-apis/im/v1/chats?page_size=50',
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) {
      return { ok: false, chats: [], error: `获取飞书群列表 HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      code?: number;
      msg?: string;
      data?: { items?: { chat_id?: string; name?: string }[] };
    };
    if (data.code !== 0) {
      return {
        ok: false,
        chats: [],
        error: `获取飞书群列表失败（code ${data.code ?? 'unknown'}: ${data.msg ?? '未知错误'}）`,
      };
    }
    const chats: FeishuChatSummary[] = (data.data?.items ?? [])
      .filter((c): c is { chat_id: string; name?: string } => Boolean(c.chat_id))
      .map((c) => ({
        chat_id: c.chat_id,
        name: c.name || '未命名群聊',
      }));
    return { ok: true, chats };
  } catch (err) {
    return {
      ok: false,
      chats: [],
      error: `拉取飞书群列表网络异常：${err instanceof Error ? err.message : '未知错误'}`,
    };
  }
}

async function downloadFeishuMessageResource(
  messageId: string,
  fileKey: string,
  type: 'image' | 'file',
  token: string,
): Promise<{ dataUrl: string; mimeType: string } | null> {
  const res = await fetch(
    `https://open.feishu.cn/open-apis/im/v1/messages/${encodeURIComponent(messageId)}/resources/${encodeURIComponent(fileKey)}?type=${type}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  if (buf.byteLength === 0 || buf.byteLength > MAX_FEISHU_FILE_BYTES) return null;
  const mimeType =
    res.headers.get('Content-Type')?.split(';')[0].trim() ||
    (type === 'image' ? 'image/jpeg' : 'application/octet-stream');
  const dataUrl = await arrayBufferToDataUrl(buf, mimeType);
  return { dataUrl, mimeType };
}

export async function replyFeishuMessage(
  messageId: string,
  text: string,
  env: FeishuEnv,
): Promise<void> {
  if (!messageId || !env.FEISHU_APP_ID || !env.FEISHU_APP_SECRET) return;
  try {
    const token = await getTenantAccessToken(env);
    if (!token) return;
    await fetch(
      `https://open.feishu.cn/open-apis/im/v1/messages/${encodeURIComponent(messageId)}/reply`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          msg_type: 'text',
          content: JSON.stringify({ text }),
        }),
      },
    );
  } catch {
    // 回复失败不影响入库主流程
  }
}

export interface FeishuSendResult {
  ok: boolean;
  messageId?: string;
  code?: number;
  error?: string;
}

const FEISHU_CHAT_ID_RE = /^oc_[a-zA-Z0-9_-]{4,120}$/;

export async function sendFeishuChatMessage(
  env: FeishuEnv,
  chatId: string,
  params: { title?: string; text: string },
): Promise<FeishuSendResult> {
  const safeChatId = chatId.trim();
  if (!FEISHU_CHAT_ID_RE.test(safeChatId)) {
    return { ok: false, error: '无效的飞书群绑定标识' };
  }
  const text = params.text.trim();
  if (!text) {
    return { ok: false, error: '推送内容不能为空' };
  }
  const tokenRes = await getTenantAccessTokenWithError(env);
  if (!tokenRes.token) {
    return { ok: false, error: tokenRes.error ?? '无法获取飞书访问凭证' };
  }
  const title = params.title?.trim() ?? '';
  const body = title
    ? {
        receive_id: safeChatId,
        msg_type: 'post',
        content: JSON.stringify({
          zh_cn: {
            title,
            content: text.split('\n').map((line) => [{ tag: 'text', text: line || ' ' }]),
          },
        }),
      }
    : {
        receive_id: safeChatId,
        msg_type: 'text',
        content: JSON.stringify({ text }),
      };

  try {
    const res = await fetch(
      'https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRes.token}`,
        },
        body: JSON.stringify(body),
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      code?: number;
      msg?: string;
      data?: { message_id?: string };
    };
    if (!res.ok) {
      if (
        data.code === 99991672 ||
        (typeof data.msg === 'string' && /permission|scope|privilege|无权限|权限不足/i.test(data.msg))
      ) {
        return {
          ok: false,
          code: data.code,
          error:
            '飞书应用缺少发送群消息权限（im:message:send_as_bot），请在飞书开放平台开通并发布版本后重试',
        };
      }
      return {
        ok: false,
        code: data.code,
        error: `飞书推送失败（HTTP ${res.status}${data.msg ? `: ${data.msg}` : ''}）`,
      };
    }
    if (data.code === 0) {
      return { ok: true, messageId: data.data?.message_id ?? '' };
    }
    if (
      data.code === 99991672 ||
      (typeof data.msg === 'string' && /permission|scope|privilege|无权限|权限不足/i.test(data.msg))
    ) {
      return {
        ok: false,
        code: data.code,
        error:
          '飞书应用缺少发送群消息权限（im:message:send_as_bot），请在飞书开放平台开通并发布版本后重试',
      };
    }
    return {
      ok: false,
      code: data.code,
      error: `飞书推送失败（code ${data.code ?? 'unknown'}: ${data.msg ?? '未知错误'}）`,
    };
  } catch (err) {
    return {
      ok: false,
      error: `无法连接飞书接口：${err instanceof Error ? err.message : '网络异常'}`,
    };
  }
}

export interface FeishuEventPayload {
  type?: string;
  challenge?: string;
  token?: string;
  header?: {
    event_type?: string;
    token?: string;
  };
  event?: {
    sender?: {
      sender_type?: string;
    };
    message?: {
      message_id?: string;
      message_type?: string;
      chat_id?: string;
      content?: string;
    };
  };
}

export async function parseFeishuMessageEvent(
  payload: FeishuEventPayload,
  env: FeishuEnv,
  today: string,
): Promise<{ item: FeishuStoredItem | null; messageId: string; chatId: string }> {
  const msg = payload.event?.message;
  const messageId = msg?.message_id ?? '';
  const chatId = msg?.chat_id?.trim() ?? '';
  if (payload.event?.sender?.sender_type === 'app') {
    return { item: null, messageId, chatId };
  }
  const messageType = (msg?.message_type ?? '').toLowerCase();
  if (!messageId || !msg?.content) return { item: null, messageId, chatId };

  let parsedContent: Record<string, string> = {};
  try {
    parsedContent = JSON.parse(msg.content) as Record<string, string>;
  } catch {
    return { item: null, messageId, chatId };
  }

  const itemId = `fs_${messageId}`;

  if (messageType === 'text') {
    const text = (parsedContent.text ?? '').trim();
    if (!text) return { item: null, messageId, chatId };
    return {
      messageId,
      chatId,
      item: {
        id: itemId,
        kind: 'text',
        sourceChannel: 'feishu_bot',
        sourceLabel: '飞书小思狐 · 文字',
        content: text,
        createdAt: today,
      },
    };
  }

  const token = await getTenantAccessToken(env);

  if (messageType === 'image' && parsedContent.image_key) {
    const dl = token
      ? await downloadFeishuMessageResource(
          messageId,
          parsedContent.image_key,
          'image',
          token,
        )
      : null;
    return {
      messageId,
      chatId,
      item: {
        id: itemId,
        kind: 'photo',
        sourceChannel: 'feishu_bot',
        sourceLabel: '飞书小思狐 · 图片',
        content: dl
          ? '（飞书发来试卷/错题照片，待 Gemini 识别题干与公式）'
          : '（收到飞书图片，请确认 Worker 已配置 FEISHU_APP_ID/SECRET 且图片 ≤ 4MB）',
        imageDataUrl: dl?.dataUrl,
        attachmentMimeType: dl?.mimeType,
        createdAt: today,
      },
    };
  }

  if (messageType === 'file' && parsedContent.file_key) {
    const fileName = parsedContent.file_name || '试卷文档.pdf';
    const isPdf = fileName.toLowerCase().endsWith('.pdf');
    const dl = token
      ? await downloadFeishuMessageResource(
          messageId,
          parsedContent.file_key,
          'file',
          token,
        )
      : null;
    const mime = isPdf ? 'application/pdf' : (dl?.mimeType ?? 'application/octet-stream');
    return {
      messageId,
      chatId,
      item: {
        id: itemId,
        kind: isPdf ? 'pdf' : 'text',
        sourceChannel: 'feishu_bot',
        sourceLabel: isPdf ? '飞书小思狐 · PDF' : '飞书小思狐 · 文件',
        content: dl
          ? `（飞书发来文档：${fileName}，待 Gemini 解析拆题）`
          : `（收到飞书文件：${fileName}，文件超出 4MB 或尚未配置飞书密钥）`,
        attachmentDataUrl: dl
          ? dl.dataUrl.replace(/^data:[^;]+;/, `data:${mime};`)
          : undefined,
        attachmentName: fileName,
        attachmentMimeType: mime,
        createdAt: today,
      },
    };
  }

  if (messageType === 'audio' && parsedContent.file_key) {
    const dl = token
      ? await downloadFeishuMessageResource(
          messageId,
          parsedContent.file_key,
          'file',
          token,
        )
      : null;
    return {
      messageId,
      chatId,
      item: {
        id: itemId,
        kind: 'audio',
        sourceChannel: 'feishu_bot',
        sourceLabel: '飞书小思狐 · 语音',
        content: dl
          ? '（飞书发来语音消息，待 Gemini 听写并归类）'
          : '（收到飞书语音，尚未配置飞书密钥或超出 4MB）',
        attachmentDataUrl: dl?.dataUrl,
        attachmentName: '飞书语音.opus',
        attachmentMimeType: dl?.mimeType ?? 'audio/ogg',
        createdAt: today,
      },
    };
  }

  return { item: null, messageId, chatId };
}

interface FeishuRawPostElement {
  tag?: string;
  text?: string;
  image_key?: string;
}

interface FeishuRawPostBlock {
  title?: string;
  content?: FeishuRawPostElement[][];
  zh_cn?: { title?: string; content?: FeishuRawPostElement[][] };
  en_us?: { title?: string; content?: FeishuRawPostElement[][] };
}

interface FeishuHistoryMessage {
  message_id?: string;
  msg_type?: string;
  deleted?: boolean;
  sender?: { sender_type?: string };
  body?: { content?: string };
}

const MAX_PULL_CHATS = 5;
const MAX_MEDIA_DOWNLOADS_PER_PULL = 10;

function stripFeishuMentions(raw: string): string {
  return raw.replace(/@_user_\d+/g, '').trim();
}

function extractPostContent(parsed: FeishuRawPostBlock): {
  text: string;
  imageKeys: string[];
} {
  const block =
    parsed.content
      ? parsed
      : (parsed.zh_cn ?? parsed.en_us ?? {});
  const lines: string[] = [];
  if (block.title?.trim()) {
    lines.push(block.title.trim());
  }
  const imageKeys: string[] = [];
  const seenKeys = new Set<string>();
  for (const row of block.content ?? []) {
    if (!Array.isArray(row)) continue;
    const rowParts: string[] = [];
    for (const el of row) {
      if (!el || typeof el !== 'object') continue;
      if (el.tag === 'text' && typeof el.text === 'string') {
        rowParts.push(el.text);
      } else if (el.tag === 'a' && typeof el.text === 'string') {
        rowParts.push(el.text);
      } else if (el.tag === 'img' && el.image_key && !seenKeys.has(el.image_key)) {
        seenKeys.add(el.image_key);
        imageKeys.push(el.image_key);
      }
    }
    const joined = stripFeishuMentions(rowParts.join(''));
    if (joined) lines.push(joined);
  }
  return { text: lines.join('\n').trim(), imageKeys };
}

export async function pullFeishuGroupMessages(
  env: FeishuEnv,
  syncedIdSet: Set<string>,
  today: string,
  options?: { targetChatId?: string | null; excludeChatIds?: Set<string> },
): Promise<FeishuPullResult> {
  if (!env.FEISHU_APP_ID || !env.FEISHU_APP_SECRET) {
    return {
      enabled: false,
      chatsCount: 0,
      pulledCount: 0,
      items: [],
      newSyncedIds: [],
    };
  }

  const tokenRes = await getTenantAccessTokenWithError(env);
  if (!tokenRes.token) {
    return {
      enabled: true,
      chatsCount: 0,
      pulledCount: 0,
      items: [],
      newSyncedIds: [],
      error: tokenRes.error,
    };
  }
  const token = tokenRes.token;

  const explicitChatId = options?.targetChatId?.trim() ?? '';
  let targetChats: FeishuChatSummary[];

  if (explicitChatId && explicitChatId !== '*') {
    // 严格单群隔离：直接拉取绑定群，不调用 listFeishuBotChats 避免越权或多余请求
    targetChats = [{ chat_id: explicitChatId, name: '' }];
  } else {
    const chatsRes = await listFeishuBotChats(env);
    if (!chatsRes.ok) {
      return {
        enabled: true,
        chatsCount: 0,
        pulledCount: 0,
        items: [],
        newSyncedIds: [],
        error: chatsRes.error,
      };
    }

    let candidateChats = env.FEISHU_CHAT_ID?.trim()
      ? chatsRes.chats.filter((c) => c.chat_id === env.FEISHU_CHAT_ID?.trim())
      : chatsRes.chats;
    if (options?.excludeChatIds && options.excludeChatIds.size > 0) {
      candidateChats = candidateChats.filter((c) => !options.excludeChatIds!.has(c.chat_id));
    }
    targetChats = candidateChats.slice(0, MAX_PULL_CHATS);
  }

  const items: FeishuStoredItem[] = [];
  const newSyncedIds: string[] = [];
  let mediaDownloads = 0;

  try {
    for (const chat of targetChats) {
      const msgUrl =
        `https://open.feishu.cn/open-apis/im/v1/messages` +
        `?container_id_type=chat&container_id=${encodeURIComponent(chat.chat_id)}` +
        `&sort_type=ByCreateTimeDesc&page_size=20`;
      const res = await fetch(msgUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        return {
          enabled: true,
          chatsCount: targetChats.length,
          pulledCount: items.length,
          items,
          newSyncedIds,
          error: `拉取飞书消息失败（HTTP ${res.status}）`,
        };
      }
      const data = (await res.json()) as {
        code?: number;
        msg?: string;
        data?: { items?: FeishuHistoryMessage[] };
      };
      if (data.code !== 0) {
        return {
          enabled: true,
          chatsCount: targetChats.length,
          pulledCount: items.length,
          items,
          newSyncedIds,
          error: `拉取飞书消息失败（code ${data.code ?? 'unknown'}: ${data.msg ?? '未知错误'}）`,
        };
      }

      for (const msg of data.data?.items ?? []) {
        const messageId = msg.message_id ?? '';
        if (!messageId || msg.deleted) continue;
        if (syncedIdSet.has(messageId) || newSyncedIds.includes(messageId)) continue;
        if (msg.sender?.sender_type === 'app') continue;

        const msgType = (msg.msg_type ?? '').toLowerCase();
        const rawContent = msg.body?.content ?? '';
        if (!rawContent) continue;

        let parsedContent: Record<string, unknown> = {};
        try {
          parsedContent = JSON.parse(rawContent) as Record<string, unknown>;
        } catch {
          continue;
        }

        const itemId = `fs_${messageId}`;

        if (msgType === 'text') {
          const text = stripFeishuMentions(String(parsedContent.text ?? ''));
          if (!text) continue;
          items.push({
            id: itemId,
            kind: 'text',
            sourceChannel: 'feishu_bot',
            sourceLabel: '飞书收集群 · 文字',
            content: text,
            createdAt: today,
          });
          newSyncedIds.push(messageId);
          continue;
        }

        if (msgType === 'image' && typeof parsedContent.image_key === 'string') {
          let dl: { dataUrl: string; mimeType: string } | null = null;
          if (mediaDownloads < MAX_MEDIA_DOWNLOADS_PER_PULL) {
            mediaDownloads += 1;
            dl = await downloadFeishuMessageResource(
              messageId,
              parsedContent.image_key,
              'image',
              token,
            );
          }
          items.push({
            id: itemId,
            kind: 'photo',
            sourceChannel: 'feishu_bot',
            sourceLabel: '飞书收集群 · 图片',
            content: dl
              ? '（飞书收集群图片，待 Gemini 识别题干与公式）'
              : '（收到飞书图片，超出 4MB 或本次拉取附件上限）',
            imageDataUrl: dl?.dataUrl,
            attachmentMimeType: dl?.mimeType,
            createdAt: today,
          });
          newSyncedIds.push(messageId);
          continue;
        }

        if (msgType === 'file' && typeof parsedContent.file_key === 'string') {
          const fileName =
            typeof parsedContent.file_name === 'string' && parsedContent.file_name.trim()
              ? parsedContent.file_name.trim()
              : '试卷文档.pdf';
          const lower = fileName.toLowerCase();
          const isPdf = lower.endsWith('.pdf');
          const isImage = /\.(png|jpe?g|webp)$/.test(lower);

          let dl: { dataUrl: string; mimeType: string } | null = null;
          if (mediaDownloads < MAX_MEDIA_DOWNLOADS_PER_PULL) {
            mediaDownloads += 1;
            dl = await downloadFeishuMessageResource(
              messageId,
              parsedContent.file_key,
              'file',
              token,
            );
          }

          if (isImage) {
            const mime = lower.endsWith('.png')
              ? 'image/png'
              : lower.endsWith('.webp')
                ? 'image/webp'
                : 'image/jpeg';
            items.push({
              id: itemId,
              kind: 'photo',
              sourceChannel: 'feishu_bot',
              sourceLabel: '飞书收集群 · 图片',
              content: dl
                ? `（飞书发来图片文件：${fileName}，待 Gemini 识别题干与公式）`
                : `（收到飞书图片文件：${fileName}，超出 4MB 或下载失败）`,
              imageDataUrl: dl
                ? dl.dataUrl.replace(/^data:[^;]+;/, `data:${mime};`)
                : undefined,
              attachmentName: fileName,
              attachmentMimeType: mime,
              createdAt: today,
            });
          } else if (isPdf) {
            items.push({
              id: itemId,
              kind: 'pdf',
              sourceChannel: 'feishu_bot',
              sourceLabel: '飞书收集群 · PDF',
              content: dl
                ? `（飞书收集群 PDF：${fileName}，待 Gemini 拆题解析）`
                : `（收到飞书 PDF：${fileName}，超出 4MB 或下载失败）`,
              attachmentDataUrl: dl
                ? dl.dataUrl.replace(/^data:[^;]+;/, 'data:application/pdf;')
                : undefined,
              attachmentName: fileName,
              attachmentMimeType: 'application/pdf',
              createdAt: today,
            });
          } else {
            items.push({
              id: itemId,
              kind: 'text',
              sourceChannel: 'feishu_bot',
              sourceLabel: '飞书收集群 · 文件',
              content: `（收到飞书文件：${fileName}）`,
              attachmentName: fileName,
              attachmentMimeType: dl?.mimeType,
              createdAt: today,
            });
          }
          newSyncedIds.push(messageId);
          continue;
        }

        if (msgType === 'audio' && typeof parsedContent.file_key === 'string') {
          let dl: { dataUrl: string; mimeType: string } | null = null;
          if (mediaDownloads < MAX_MEDIA_DOWNLOADS_PER_PULL) {
            mediaDownloads += 1;
            dl = await downloadFeishuMessageResource(
              messageId,
              parsedContent.file_key,
              'file',
              token,
            );
          }
          items.push({
            id: itemId,
            kind: 'audio',
            sourceChannel: 'feishu_bot',
            sourceLabel: '飞书收集群 · 语音',
            content: dl
              ? '（飞书收集群语音消息，待 Gemini 听写并归类）'
              : '（收到飞书语音，超出 4MB 或下载失败）',
            attachmentDataUrl: dl?.dataUrl,
            attachmentName: '飞书语音.opus',
            attachmentMimeType: dl?.mimeType ?? 'audio/ogg',
            createdAt: today,
          });
          newSyncedIds.push(messageId);
          continue;
        }

        if (msgType === 'post') {
          const { text, imageKeys } = extractPostContent(
            parsedContent as FeishuRawPostBlock,
          );
          if (imageKeys.length > 0) {
            let pushedAny = false;
            for (let i = 0; i < imageKeys.length; i += 1) {
              let dl: { dataUrl: string; mimeType: string } | null = null;
              if (mediaDownloads < MAX_MEDIA_DOWNLOADS_PER_PULL) {
                mediaDownloads += 1;
                dl = await downloadFeishuMessageResource(
                  messageId,
                  imageKeys[i],
                  'image',
                  token,
                );
              }
              if (!dl && !text) continue;
              items.push({
                id: imageKeys.length === 1 ? itemId : `${itemId}_${i + 1}`,
                kind: dl ? 'photo' : 'text',
                sourceChannel: 'feishu_bot',
                sourceLabel:
                  imageKeys.length > 1
                    ? `飞书收集群 · 图文 (${i + 1}/${imageKeys.length})`
                    : dl
                      ? '飞书收集群 · 图文'
                      : '飞书收集群 · 富文本',
                content:
                  text ||
                  (imageKeys.length > 1
                    ? `（飞书收集群第 ${i + 1}/${imageKeys.length} 张图片，待 Gemini 批改识别）`
                    : '（飞书收集群图文消息，待 Gemini 识别）'),
                imageDataUrl: dl?.dataUrl,
                attachmentMimeType: dl?.mimeType,
                createdAt: today,
              });
              pushedAny = true;
            }
            if (pushedAny) newSyncedIds.push(messageId);
          } else if (text) {
            items.push({
              id: itemId,
              kind: 'text',
              sourceChannel: 'feishu_bot',
              sourceLabel: '飞书收集群 · 富文本',
              content: text,
              createdAt: today,
            });
            newSyncedIds.push(messageId);
          }
        }
      }
    }

    return {
      enabled: true,
      chatsCount: targetChats.length,
      pulledCount: items.length,
      items,
      newSyncedIds,
    };
  } catch (err) {
    return {
      enabled: true,
      chatsCount: targetChats.length,
      pulledCount: items.length,
      items,
      newSyncedIds,
      error: `拉取飞书消息异常：${err instanceof Error ? err.message : '未知错误'}`,
    };
  }
}
