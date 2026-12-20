export interface FeishuEnv {
  FEISHU_APP_ID?: string;
  FEISHU_APP_SECRET?: string;
  FEISHU_VERIFICATION_TOKEN?: string;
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

async function getTenantAccessToken(env: FeishuEnv): Promise<string | null> {
  if (!env.FEISHU_APP_ID || !env.FEISHU_APP_SECRET) return null;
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
  if (!res.ok) return null;
  const data = (await res.json()) as { code?: number; tenant_access_token?: string };
  return data.code === 0 && data.tenant_access_token ? data.tenant_access_token : null;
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

export interface FeishuEventPayload {
  type?: string;
  challenge?: string;
  token?: string;
  header?: {
    event_type?: string;
    token?: string;
  };
  event?: {
    message?: {
      message_id?: string;
      message_type?: string;
      content?: string;
    };
  };
}

export async function parseFeishuMessageEvent(
  payload: FeishuEventPayload,
  env: FeishuEnv,
  today: string,
): Promise<{ item: FeishuStoredItem | null; messageId: string }> {
  const msg = payload.event?.message;
  const messageId = msg?.message_id ?? '';
  const messageType = (msg?.message_type ?? '').toLowerCase();
  if (!messageId || !msg?.content) return { item: null, messageId };

  let parsedContent: Record<string, string> = {};
  try {
    parsedContent = JSON.parse(msg.content) as Record<string, string>;
  } catch {
    return { item: null, messageId };
  }

  const itemId = `fs_${messageId}`;

  if (messageType === 'text') {
    const text = (parsedContent.text ?? '').trim();
    if (!text) return { item: null, messageId };
    return {
      messageId,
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

  return { item: null, messageId };
}
