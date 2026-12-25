import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, randomBytes } from 'node:crypto';
import {
  computeWeComSignature,
  verifyWeComSignature,
  decryptWeComMessage,
  extractEncryptFromXml,
  parseWeComXml,
} from '../src/crypto.ts';
import worker from '../src/index.ts';

function encryptForWeCom(encodingAesKey, plainText, corpId) {
  const key = Buffer.from(`${encodingAesKey}=`, 'base64');
  const iv = key.subarray(0, 16);
  const rand16 = randomBytes(16);
  const msgBuf = Buffer.from(plainText, 'utf8');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(msgBuf.length, 0);
  const corpBuf = Buffer.from(corpId, 'utf8');
  const raw = Buffer.concat([rand16, lenBuf, msgBuf, corpBuf]);

  // WeCom PKCS#7 padding with 32-byte block size
  const blockSize = 32;
  const padLen = blockSize - (raw.length % blockSize);
  const padBuf = Buffer.alloc(padLen, padLen);
  const padded = Buffer.concat([raw, padBuf]);

  const cipher = createCipheriv('aes-256-cbc', key, iv);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded), cipher.final()]).toString('base64');
}

test('verifyWeComSignature matches sorted SHA1 digest', () => {
  const token = 'TestToken123';
  const ts = '1700000000';
  const nonce = 'nonce999';
  const echostr = 'abcEncryptedEcho==';
  const sig = computeWeComSignature(token, ts, nonce, echostr);
  assert.equal(verifyWeComSignature(token, ts, nonce, echostr, sig), true);
  assert.equal(verifyWeComSignature(token, ts, nonce, echostr, 'deadbeef'), false);
});

test('decryptWeComMessage handles echostr and exact 32-byte boundary padding', () => {
  const key = randomBytes(32).toString('base64').replace(/=+$/, '');
  const corpId = 'wwe5a440079be08f07';

  // Exact multiple of 32 bytes triggers full 32-byte PKCS#7 pad
  // header=16 + len=4 + corpId=18 => 38 bytes; + 26 bytes msg = 64 bytes
  const msg26 = 'a'.repeat(26);
  const encBoundary = encryptForWeCom(key, msg26, corpId);
  const decBoundary = decryptWeComMessage(key, encBoundary, corpId);
  assert.equal(decBoundary.message, msg26);
  assert.equal(decBoundary.receiveId, corpId);

  const echoText = 'echostr_ok_123456';
  const encEcho = encryptForWeCom(key, echoText, corpId);
  const decEcho = decryptWeComMessage(key, encEcho, corpId);
  assert.equal(decEcho.message, echoText);
  assert.throws(
    () => decryptWeComMessage(key, encEcho, 'ww_wrong_corp'),
    /CorpId mismatch/,
  );
});

test('extractEncryptFromXml and parseWeComXml handle text, image, and voice XML', () => {
  const outer = `<xml><ToUserName><![CDATA[wwe5a440079be08f07]]></ToUserName><Encrypt><![CDATA[ENC_DATA==]]></Encrypt><AgentID>1000002</AgentID></xml>`;
  assert.equal(extractEncryptFromXml(outer), 'ENC_DATA==');

  const textXml = `<xml>
    <ToUserName><![CDATA[wwe5a440079be08f07]]></ToUserName>
    <FromUserName><![CDATA[user_01]]></FromUserName>
    <CreateTime>1700000000</CreateTime>
    <MsgType><![CDATA[text]]></MsgType>
    <Content><![CDATA[今天数学题没看清无盖]]></Content>
    <MsgId>1234567890</MsgId>
  </xml>`;
  const parsedText = parseWeComXml(textXml);
  assert.equal(parsedText.msgType, 'text');
  assert.equal(parsedText.content, '今天数学题没看清无盖');
  assert.equal(parsedText.msgId, '1234567890');

  const imageXml = `<xml>
    <FromUserName><![CDATA[user_01]]></FromUserName>
    <MsgType><![CDATA[image]]></MsgType>
    <PicUrl><![CDATA[https://example.com/test.jpg]]></PicUrl>
    <MediaId><![CDATA[MEDIA_99]]></MediaId>
    <MsgId>999</MsgId>
  </xml>`;
  const parsedImage = parseWeComXml(imageXml);
  assert.equal(parsedImage.msgType, 'image');
  assert.equal(parsedImage.picUrl, 'https://example.com/test.jpg');
  assert.equal(parsedImage.mediaId, 'MEDIA_99');

  const voiceXml = `<xml>
    <FromUserName><![CDATA[user_01]]></FromUserName>
    <MsgType><![CDATA[voice]]></MsgType>
    <Recognition><![CDATA[记得画线段图]]></Recognition>
    <MsgId>888</MsgId>
  </xml>`;
  const parsedVoice = parseWeComXml(voiceXml);
  assert.equal(parsedVoice.msgType, 'voice');
  assert.equal(parsedVoice.recognition, '记得画线段图');
});

test('Worker /api/inbox handles multipart/form-data, imageBase64, text/plain, GET, and ACK', async () => {
  const store = new Map();
  const env = {
    INBOX_KV: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => {
        store.set(k, v);
      },
    },
    SYNC_TOKEN: 'sg_test_token',
  };
  const ctx = { waitUntil: () => {} };
  const authHeaders = { 'X-Shiguang-Token': 'sg_test_token' };

  // 1. multipart/form-data image upload (iOS Shortcut style)
  const form = new FormData();
  form.append('file', new Blob([Buffer.from('fake-jpeg-bytes')], { type: 'image/jpeg' }), 'paper.jpg');
  form.append('content', '无盖鱼缸题目');
  form.append('sourceLabel', 'iPhone 快捷指令');
  let res = await worker.fetch(
    new Request('https://example.com/api/inbox', {
      method: 'POST',
      headers: authHeaders,
      body: form,
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const r1 = await res.json();
  assert.equal(r1.added, 1);

  // 2. JSON with raw multiline imageBase64
  res = await worker.fetch(
    new Request('https://example.com/api/inbox', {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'b64_item_1',
        imageBase64: 'YWJj\r\nZGVm',
        content: 'base64 换行测试',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  // 3. text/plain quick note
  res = await worker.fetch(
    new Request('https://example.com/api/inbox', {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'text/plain' },
      body: '今天物理终于弄懂并联了',
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  // 4. GET verify all 3 items
  res = await worker.fetch(
    new Request('https://example.com/api/inbox', { headers: authHeaders }),
    env,
    ctx,
  );
  const list = await res.json();
  assert.equal(list.items.length, 3);
  const b64Item = list.items.find((i) => i.id === 'b64_item_1');
  assert.equal(b64Item.imageDataUrl, 'data:image/jpeg;base64,YWJjZGVm');
  const formItem = list.items.find((i) => i.content === '无盖鱼缸题目');
  assert.equal(formItem.imageDataUrl.startsWith('data:image/jpeg;base64,'), true);

  // 5. ACK clears all 3 items
  res = await worker.fetch(
    new Request('https://example.com/api/inbox/ack', {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: list.items.map((i) => i.id) }),
    }),
    env,
    ctx,
  );
  const ack = await res.json();
  assert.equal(ack.removed, 3);
  assert.equal(ack.remaining, 0);
});

test('Worker /api/inbox handles PDF and audio multipart uploads and /feishu/webhook events', async () => {
  const store = new Map();
  const pending = [];
  const env = {
    INBOX_KV: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => {
        store.set(k, v);
      },
    },
    SYNC_TOKEN: 'sg_test_token',
    FEISHU_VERIFICATION_TOKEN: 'fs_verify_123',
  };
  const ctx = {
    waitUntil: (p) => {
      pending.push(p);
    },
  };
  const authHeaders = { 'X-Shiguang-Token': 'sg_test_token' };

  // 1. PDF multipart upload
  const pdfForm = new FormData();
  pdfForm.append(
    'file',
    new Blob([Buffer.from('%PDF-1.4 fake')], { type: 'application/pdf' }),
    'math-exam.pdf',
  );
  pdfForm.append('content', '期中数学试卷');
  let res = await worker.fetch(
    new Request('https://example.com/api/inbox', {
      method: 'POST',
      headers: authHeaders,
      body: pdfForm,
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  // 2. Audio multipart upload
  const audioForm = new FormData();
  audioForm.append(
    'file',
    new Blob([Buffer.from('fake-audio-bytes')], { type: 'audio/webm' }),
    'note.webm',
  );
  res = await worker.fetch(
    new Request('https://example.com/api/inbox', {
      method: 'POST',
      headers: authHeaders,
      body: audioForm,
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  // 3. Feishu url_verification challenge
  res = await worker.fetch(
    new Request('https://example.com/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'url_verification',
        token: 'fs_verify_123',
        challenge: 'chal_abc_999',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const chalJson = await res.json();
  assert.equal(chalJson.challenge, 'chal_abc_999');

  // 4. Feishu invalid token & missing token rejected with 403
  res = await worker.fetch(
    new Request('https://example.com/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'url_verification',
        token: 'wrong_token',
        challenge: 'chal_bad',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 403);

  res = await worker.fetch(
    new Request('https://example.com/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'url_verification',
        challenge: 'chal_missing_token',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 403);

  res = await worker.fetch(
    new Request('https://example.com/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        header: { event_type: 'im.message.receive_v1', token: '   ' },
        event: { message: { message_id: 'om_bad', message_type: 'text', content: '{"text":"x"}' } },
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 403);

  // 5. Feishu im.message.receive_v1 text message
  res = await worker.fetch(
    new Request('https://example.com/feishu/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        header: {
          event_type: 'im.message.receive_v1',
          token: 'fs_verify_123',
        },
        event: {
          message: {
            message_id: 'om_test_001',
            message_type: 'text',
            content: JSON.stringify({ text: '今天英语 PET 阅读错在同义替换' }),
          },
        },
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  await Promise.all(pending);

  // 6. Verify all 3 items exist with correct kinds and channels
  res = await worker.fetch(
    new Request('https://example.com/api/inbox', { headers: authHeaders }),
    env,
    ctx,
  );
  const list = await res.json();
  assert.equal(list.items.length, 3);
  const pdfItem = list.items.find((i) => i.kind === 'pdf');
  assert.equal(pdfItem.attachmentName, 'math-exam.pdf');
  assert.equal(pdfItem.attachmentDataUrl.startsWith('data:application/pdf;base64,'), true);
  const audioItem = list.items.find((i) => i.kind === 'audio');
  assert.equal(audioItem.attachmentMimeType, 'audio/webm');
  assert.equal(audioItem.attachmentDataUrl.startsWith('data:audio/webm;base64,'), true);
  const feishuItem = list.items.find((i) => i.id === 'fs_om_test_001');
  assert.equal(feishuItem.sourceChannel, 'feishu_bot');
  assert.equal(feishuItem.content, '今天英语 PET 阅读错在同义替换');
});

test('Worker Feishu Pull Mode syncs text/image/pdf/audio/post, deduplicates across ACK, and exposes /api/feishu/test', async () => {
  const store = new Map();
  const env = {
    INBOX_KV: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => {
        store.set(k, v);
      },
    },
    SYNC_TOKEN: 'sg_test_token',
    FEISHU_APP_ID: 'cli_test_app',
    FEISHU_APP_SECRET: 'secret_test_value',
  };
  const ctx = { waitUntil: () => {} };
  const authHeaders = { 'X-Shiguang-Token': 'sg_test_token' };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const reqUrl = String(input);
    if (reqUrl.includes('/auth/v3/tenant_access_token/internal')) {
      return new Response(
        JSON.stringify({ code: 0, tenant_access_token: 'tok_mock_123' }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (reqUrl.includes('/im/v1/chats?')) {
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            items: [{ chat_id: 'oc_study_group', name: '拾光错题收集箱' }],
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (reqUrl.includes('/im/v1/messages?')) {
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            items: [
              {
                message_id: 'om_app_skip',
                msg_type: 'text',
                sender: { sender_type: 'app' },
                body: { content: JSON.stringify({ text: '机器人自己发的回执' }) },
              },
              {
                message_id: 'om_pull_text',
                msg_type: 'text',
                sender: { sender_type: 'user' },
                body: { content: JSON.stringify({ text: '@_user_1 行程问题没画线段图' }) },
              },
              {
                message_id: 'om_pull_img',
                msg_type: 'image',
                sender: { sender_type: 'user' },
                body: { content: JSON.stringify({ image_key: 'img_v3_1' }) },
              },
              {
                message_id: 'om_pull_pdf',
                msg_type: 'file',
                sender: { sender_type: 'user' },
                body: {
                  content: JSON.stringify({
                    file_key: 'file_pdf_1',
                    file_name: 'unit5.pdf',
                  }),
                },
              },
              {
                message_id: 'om_pull_audio',
                msg_type: 'audio',
                sender: { sender_type: 'user' },
                body: { content: JSON.stringify({ file_key: 'file_aud_1' }) },
              },
              {
                message_id: 'om_pull_post',
                msg_type: 'post',
                sender: { sender_type: 'user' },
                body: {
                  content: JSON.stringify({
                    zh_cn: {
                      title: '物理错题',
                      content: [
                        [{ tag: 'text', text: '并联电路各支路互不影响' }],
                        [{ tag: 'img', image_key: 'img_v3_post' }],
                        [{ tag: 'img', image_key: 'img_v3_post_2' }],
                      ],
                    },
                  }),
                },
              },
            ],
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (reqUrl.includes('/resources/img_v3_1?type=image')) {
      return new Response(Buffer.from('fake-img-1'), {
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }
    if (reqUrl.includes('/resources/img_v3_post?type=image')) {
      return new Response(Buffer.from('fake-img-post'), {
        headers: { 'Content-Type': 'image/png' },
      });
    }
    if (reqUrl.includes('/resources/img_v3_post_2?type=image')) {
      return new Response(Buffer.from('fake-img-post-2'), {
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }
    if (reqUrl.includes('/resources/file_pdf_1?type=file')) {
      return new Response(Buffer.from('%PDF-1.4 mock'), {
        headers: { 'Content-Type': 'application/octet-stream' },
      });
    }
    if (reqUrl.includes('/resources/file_aud_1?type=file')) {
      return new Response(Buffer.from('fake-opus'), {
        headers: { 'Content-Type': 'audio/ogg' },
      });
    }
    throw new Error(`Unexpected fetch URL in test: ${reqUrl}`);
  };

  try {
    // 0. /api/feishu/test
    let res = await worker.fetch(
      new Request('https://example.com/api/feishu/test', { headers: authHeaders }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
    const testJson = await res.json();
    assert.equal(testJson.ok, true);
    assert.equal(testJson.chats.length, 1);
    assert.equal(testJson.chats[0].chat_id, 'oc_study_group');

    // 1. First GET /api/inbox pulls all 5 user messages (skips app message)
    res = await worker.fetch(
      new Request('https://example.com/api/inbox', { headers: authHeaders }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
    const first = await res.json();
    assert.equal(first.feishuSync.enabled, true);
    assert.equal(first.feishuSync.chatsCount, 1);
    assert.equal(first.feishuSync.pulledCount, 6);
    assert.equal(first.items.length, 6);
    assert.equal(first.items.some((i) => i.id === 'fs_om_app_skip'), false);

    const textItem = first.items.find((i) => i.id === 'fs_om_pull_text');
    assert.equal(textItem.content, '行程问题没画线段图');

    const imgItem = first.items.find((i) => i.id === 'fs_om_pull_img');
    assert.equal(imgItem.kind, 'photo');
    assert.equal(imgItem.imageDataUrl.startsWith('data:image/jpeg;base64,'), true);

    const pdfItem = first.items.find((i) => i.id === 'fs_om_pull_pdf');
    assert.equal(pdfItem.kind, 'pdf');
    assert.equal(pdfItem.attachmentName, 'unit5.pdf');
    assert.equal(pdfItem.attachmentDataUrl.startsWith('data:application/pdf;base64,'), true);

    const audioItem = first.items.find((i) => i.id === 'fs_om_pull_audio');
    assert.equal(audioItem.kind, 'audio');
    assert.equal(audioItem.attachmentDataUrl.startsWith('data:audio/ogg;base64,'), true);

    const postItem = first.items.find((i) => i.id === 'fs_om_pull_post_1');
    assert.equal(postItem.kind, 'photo');
    assert.equal(postItem.content.includes('物理错题'), true);
    assert.equal(postItem.content.includes('并联电路各支路互不影响'), true);
    assert.equal(postItem.imageDataUrl.startsWith('data:image/png;base64,'), true);
    const postItem2 = first.items.find((i) => i.id === 'fs_om_pull_post_2');
    assert.equal(postItem2.kind, 'photo');
    assert.equal(postItem2.imageDataUrl.startsWith('data:image/jpeg;base64,'), true);

    // 2. Second GET /api/inbox does not duplicate
    res = await worker.fetch(
      new Request('https://example.com/api/inbox', { headers: authHeaders }),
      env,
      ctx,
    );
    const second = await res.json();
    assert.equal(second.feishuSync.pulledCount, 0);
    assert.equal(second.items.length, 6);

    // 3. ACK removes all 6; third GET stays empty thanks to feishu_synced_ids
    res = await worker.fetch(
      new Request('https://example.com/api/inbox/ack', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: first.items.map((i) => i.id) }),
      }),
      env,
      ctx,
    );
    const ack = await res.json();
    assert.equal(ack.removed, 6);

    res = await worker.fetch(
      new Request('https://example.com/api/inbox', { headers: authHeaders }),
      env,
      ctx,
    );
    const third = await res.json();
    assert.equal(third.feishuSync.pulledCount, 0);
    assert.equal(third.items.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Worker POST /api/gemini enforces auth and relays Gemini generateContent', async () => {
  const store = new Map();
  const env = {
    INBOX_KV: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => {
        store.set(k, v);
      },
    },
    SYNC_TOKEN: 'sg_test_token',
    GEMINI_API_KEY: 'mock_gemini_key',
  };
  const ctx = { waitUntil: () => {} };

  // 1. Unauthorized without token
  let res = await worker.fetch(
    new Request('https://example.com/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gemini-3.5-flash-lite', body: {} }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 401);

  // 2. Authorized relay succeeds
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  globalThis.fetch = async (input) => {
    capturedUrl = String(input);
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  try {
    res = await worker.fetch(
      new Request('https://example.com/api/gemini', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Shiguang-Token': 'sg_test_token',
        },
        body: JSON.stringify({
          model: 'gemini-3.5-flash-lite',
          body: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }] },
        }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
    assert.equal(capturedUrl.includes('gemini-3.5-flash-lite:generateContent'), true);
    assert.equal(capturedUrl.includes('key=mock_gemini_key'), true);
    const json = await res.json();
    assert.equal(json.candidates[0].content.parts[0].text, '{"ok":true}');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Worker enforces CORS allowlist, blocks query ?token=, supports passcode login HMAC sessions, brute-force lockout, and Gemini daily limit', async () => {
  const store = new Map();
  const env = {
    INBOX_KV: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => {
        store.set(k, v);
      },
    },
    SYNC_TOKEN: 'sg_rotated_server_token',
    APP_PASSCODE: 'SG-TEST1234',
    SESSION_SECRET: 'hmac_secret_for_unit_tests_only',
    GEMINI_API_KEY: 'mock_gemini_key',
    GEMINI_DAILY_LIMIT: '2',
  };
  const ctx = { waitUntil: () => {} };

  // 1. Untrusted browser Origin blocked with 403
  let res = await worker.fetch(
    new Request('https://example.com/api/inbox', {
      headers: { Origin: 'https://evil.example.com' },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 403);

  // 2. ?token= query param is rejected with 401
  res = await worker.fetch(
    new Request('https://example.com/api/inbox?token=sg_rotated_server_token', {
      headers: { Origin: 'https://goodjob-cnpc.github.io' },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 401);
  assert.equal(
    res.headers.get('Access-Control-Allow-Origin'),
    'https://goodjob-cnpc.github.io',
  );

  // 2b. Netlify proxy domain Origin is also allowed by CORS allowlist
  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'OPTIONS',
      headers: { Origin: 'https://shiguang-notebook.netlify.app' },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 204);
  assert.equal(
    res.headers.get('Access-Control-Allow-Origin'),
    'https://shiguang-notebook.netlify.app',
  );

  // 2c. Custom domain Origins are allowed by CORS allowlist
  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'OPTIONS',
      headers: { Origin: 'https://51882026.xyz' },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 204);
  assert.equal(
    res.headers.get('Access-Control-Allow-Origin'),
    'https://51882026.xyz',
  );

  // 3. Brute-force lockout: 5 failed logins -> 6th returns 429
  for (let i = 0; i < 5; i += 1) {
    res = await worker.fetch(
      new Request('https://example.com/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '1.2.3.4',
          Origin: 'https://goodjob-cnpc.github.io',
        },
        body: JSON.stringify({ passcode: 'WRONG' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 401);
  }
  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '1.2.3.4',
        Origin: 'https://goodjob-cnpc.github.io',
      },
      body: JSON.stringify({ passcode: 'SG-TEST1234' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 429);

  // 4. Valid login from another IP issues sgs1.* signed session token
  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '5.6.7.8',
        Origin: 'https://goodjob-cnpc.github.io',
      },
      body: JSON.stringify({ passcode: 'SG-TEST1234' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const loginData = await res.json();
  assert.equal(loginData.sessionToken.startsWith('sgs1.'), true);

  // 5. Session token unlocks /api/auth/verify & /api/inbox; tampered fails 401
  res = await worker.fetch(
    new Request('https://example.com/api/auth/verify', {
      headers: { Authorization: `Bearer ${loginData.sessionToken}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  res = await worker.fetch(
    new Request('https://example.com/api/auth/verify', {
      headers: { Authorization: `Bearer ${loginData.sessionToken}tamper` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 401);

  // 6. Gemini daily limit (set to 2 in test env) returns 429 on 3rd call
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ candidates: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  try {
    for (let i = 0; i < 2; i += 1) {
      res = await worker.fetch(
        new Request('https://example.com/api/gemini', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${loginData.sessionToken}`,
          },
          body: JSON.stringify({ model: 'gemini-3.5-flash-lite', body: {} }),
        }),
        env,
        ctx,
      );
      assert.equal(res.status, 200);
    }
    res = await worker.fetch(
      new Request('https://example.com/api/gemini', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${loginData.sessionToken}`,
        },
        body: JSON.stringify({ model: 'gemini-3.5-flash-lite', body: {} }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 429);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function createMockD1(options = {}) {
  const users = new Map();
  const workspaces = new Map();
  const mistakes = new Map(); // key: `${user_id}::${id}`
  const inbox = new Map(); // key: `${user_id}::${id}`
  const rateLimits = new Map(); // key: string -> { count, reset_at }
  let simulateOwnerRaceLeft = options.simulateOwnerRaceCount ?? 0;

  function makeStmt(sql, params = []) {
    const s = sql.replace(/\s+/g, ' ').trim();
    return {
      bind: (...args) => makeStmt(sql, args),
      first: async () => {
        if (s.startsWith('INSERT INTO rate_limits')) {
          const [key, nextReset, nowCheck1, nowCheck2, nextResetUpdate] = params;
          const cur = rateLimits.get(key);
          if (!cur || cur.reset_at <= nowCheck1 || cur.reset_at <= nowCheck2) {
            const next = { count: 1, reset_at: cur ? nextResetUpdate : nextReset };
            rateLimits.set(key, next);
            return { ...next };
          }
          const next = { count: cur.count + 1, reset_at: cur.reset_at };
          rateLimits.set(key, next);
          return { ...next };
        }
        if (s.startsWith('SELECT COUNT(*) AS cnt FROM users')) {
          return { cnt: users.size };
        }
        if (s.startsWith('SELECT id, username, password_hash') && s.includes('WHERE username = ?')) {
          for (const u of users.values()) {
            if (u.username === params[0]) return { ...u };
          }
          return null;
        }
        if (s.startsWith('SELECT id, username, password_hash') && s.includes('WHERE id = ?')) {
          const u = users.get(params[0]);
          return u ? { ...u } : null;
        }
        if (s.startsWith('SELECT id, username, password_hash') && s.includes('WHERE feishu_chat_id = ?')) {
          for (const u of users.values()) {
            if (u.feishu_chat_id === params[0]) return { ...u };
          }
          return null;
        }
        if (
          s.startsWith('SELECT id, username, role, display_name, created_at, updated_at FROM users WHERE id = ?')
        ) {
          const u = users.get(params[0]);
          return u
            ? {
                id: u.id,
                username: u.username,
                role: u.role,
                display_name: u.display_name,
                created_at: u.created_at,
                updated_at: u.updated_at,
              }
            : null;
        }
        if (s.startsWith('SELECT version FROM user_workspaces WHERE user_id = ?')) {
          const ws = workspaces.get(params[0]);
          return ws ? { version: ws.version } : null;
        }
        if (s.startsWith('SELECT profile_json, reflections_json')) {
          const ws = workspaces.get(params[0]);
          return ws ? { ...ws } : null;
        }
        if (s.startsWith('SELECT COUNT(*) AS cnt FROM user_inbox_items WHERE user_id = ?')) {
          let cnt = 0;
          for (const row of inbox.values()) {
            if (row.user_id === params[0]) cnt += 1;
          }
          return { cnt };
        }
        return null;
      },
      all: async () => {
        if (s.startsWith('SELECT id FROM user_mistakes WHERE user_id = ?')) {
          const list = Array.from(mistakes.values())
            .filter((m) => m.user_id === params[0])
            .map((m) => ({ id: m.id }));
          return { results: list };
        }
        if (s.startsWith('SELECT data_json FROM user_mistakes WHERE user_id = ?')) {
          const list = Array.from(mistakes.values())
            .filter((m) => m.user_id === params[0])
            .sort((a, b) => b.updated_at - a.updated_at)
            .map((m) => ({ data_json: m.data_json }));
          return { results: list };
        }
        if (s.startsWith('SELECT id FROM user_inbox_items WHERE user_id = ?')) {
          const list = Array.from(inbox.values())
            .filter((r) => r.user_id === params[0])
            .map((r) => ({ id: r.id }));
          return { results: list };
        }
        if (s.startsWith('SELECT id, kind, source_channel')) {
          const list = Array.from(inbox.values())
            .filter((r) => r.user_id === params[0])
            .sort((a, b) => b.inserted_at - a.inserted_at)
            .slice(0, params[1] ?? 100);
          return { results: list };
        }
        if (s.startsWith('SELECT id, feishu_chat_id FROM users WHERE feishu_chat_id IS NOT NULL')) {
          const list = Array.from(users.values())
            .filter((u) => u.feishu_chat_id && u.feishu_chat_id !== '*')
            .map((u) => ({ id: u.id, feishu_chat_id: u.feishu_chat_id }));
          return { results: list };
        }
        if (s.startsWith('SELECT id, username, role, display_name, created_at, updated_at FROM users')) {
          const list = Array.from(users.values())
            .sort((a, b) => a.created_at - b.created_at)
            .map((u) => ({
              id: u.id,
              username: u.username,
              role: u.role,
              display_name: u.display_name,
              created_at: u.created_at,
              updated_at: u.updated_at,
            }));
          return { results: list };
        }
        return { results: [] };
      },
      run: async () => {
        if (s.startsWith('DELETE FROM rate_limits WHERE key = ?')) {
          rateLimits.delete(params[0]);
        } else if (s.startsWith('INSERT INTO users') && s.includes('SELECT ?, ?, ?, ?')) {
          if (simulateOwnerRaceLeft > 0) {
            simulateOwnerRaceLeft -= 1;
            throw new Error('UNIQUE constraint failed: idx_users_single_owner (users.role)');
          }
          for (const u of users.values()) {
            if (u.username === params[1]) {
              throw new Error('UNIQUE constraint failed: users.username');
            }
          }
          const hasOwner = Array.from(users.values()).some((u) => u.role === 'owner');
          const role = hasOwner ? 'member' : 'owner';
          users.set(params[0], {
            id: params[0],
            username: params[1],
            password_hash: params[2],
            password_salt: params[3],
            role,
            display_name: params[4],
            feishu_chat_id: hasOwner ? null : params[5],
            wechat_openid: null,
            wechat_unionid: null,
            token_version: 0,
            created_at: params[6],
            updated_at: params[7],
          });
        } else if (s.startsWith('INSERT INTO users')) {
          for (const u of users.values()) {
            if (u.username === params[1]) {
              throw new Error('UNIQUE constraint failed: users.username');
            }
          }
          const isExplicitMember = s.includes("'member'");
          const role = isExplicitMember ? 'member' : params[4];
          if (role === 'owner' && Array.from(users.values()).some((u) => u.role === 'owner')) {
            throw new Error('UNIQUE constraint failed: idx_users_single_owner (users.role)');
          }
          users.set(params[0], {
            id: params[0],
            username: params[1],
            password_hash: params[2],
            password_salt: params[3],
            role,
            display_name: isExplicitMember ? params[4] : params[5],
            feishu_chat_id: isExplicitMember ? null : params[6],
            wechat_openid: null,
            wechat_unionid: null,
            token_version: 0,
            created_at: isExplicitMember ? params[5] : params[7],
            updated_at: isExplicitMember ? params[6] : params[8],
          });
        } else if (s.startsWith('UPDATE users SET password_hash = ?')) {
          const u = users.get(params[4]);
          if (u) {
            u.password_hash = params[0];
            u.password_salt = params[1];
            u.token_version = params[2];
            u.updated_at = params[3];
          }
        } else if (s.startsWith('UPDATE users SET feishu_chat_id = ?')) {
          const [chatId, updatedAt, userId] = params;
          if (chatId && chatId !== '*') {
            for (const other of users.values()) {
              if (other.id !== userId && other.feishu_chat_id === chatId) {
                throw new Error('UNIQUE constraint failed: idx_users_unique_feishu_chat');
              }
            }
          }
          const u = users.get(userId);
          if (u) {
            u.feishu_chat_id = chatId;
            u.updated_at = updatedAt;
          }
        } else if (s.startsWith('INSERT INTO user_workspaces') && s.includes('ON CONFLICT')) {
          const hasSprint = s.includes('sprint_guides_json');
          workspaces.set(params[0], {
            user_id: params[0],
            profile_json: params[1],
            reflections_json: params[2],
            quiz_records_json: params[3],
            knowledge_overrides_json: params[4],
            selected_print_ids_json: params[5],
            sprint_guides_json: hasSprint ? params[6] : '[]',
            version: hasSprint ? params[7] : params[6],
            updated_at: hasSprint ? params[8] : params[7],
          });
        } else if (s.startsWith('INSERT INTO user_workspaces')) {
          workspaces.set(params[0], {
            user_id: params[0],
            profile_json: params[1],
            reflections_json: '[]',
            quiz_records_json: '[]',
            knowledge_overrides_json: '{}',
            selected_print_ids_json: '[]',
            sprint_guides_json: '[]',
            version: 1,
            updated_at: params[2],
          });
        } else if (s.startsWith('DELETE FROM user_mistakes WHERE user_id = ? AND id = ?')) {
          mistakes.delete(`${params[0]}::${params[1]}`);
        } else if (s.startsWith('DELETE FROM user_mistakes WHERE user_id = ?')) {
          for (const [k, v] of mistakes.entries()) {
            if (v.user_id === params[0]) mistakes.delete(k);
          }
        } else if (s.startsWith('INSERT OR REPLACE INTO user_mistakes')) {
          mistakes.set(`${params[1]}::${params[0]}`, {
            id: params[0],
            user_id: params[1],
            data_json: params[2],
            created_at: params[3],
            updated_at: params[4],
          });
        } else if (s.startsWith('UPDATE users SET display_name')) {
          const u = users.get(params[2]);
          if (u) {
            u.display_name = params[0];
            u.updated_at = params[1];
          }
        } else if (s.startsWith('INSERT OR IGNORE INTO user_inbox_items')) {
          const key = `${params[1]}::${params[0]}`;
          if (!inbox.has(key)) {
            inbox.set(key, {
              id: params[0],
              user_id: params[1],
              kind: params[2],
              source_channel: params[3],
              source_label: params[4],
              content: params[5],
              image_data_url: params[6],
              attachment_data_url: params[7],
              attachment_name: params[8],
              attachment_mime_type: params[9],
              created_at: params[10],
              inserted_at: params[11],
            });
          }
        } else if (s.startsWith('DELETE FROM user_inbox_items WHERE user_id = ? AND id = ?')) {
          inbox.delete(`${params[0]}::${params[1]}`);
        }
        return { success: true };
      },
    };
  }

  return {
    prepare: (sql) => makeStmt(sql),
    batch: async (stmts) => {
      const results = [];
      for (const st of stmts) {
        results.push(await st.run());
      }
      return results;
    },
  };
}

test('Worker multi-user D1 auth, workspace isolation, Feishu owner-only pull, and per-user Gemini quota', async () => {
  const kvStore = new Map();
  const mockDb = createMockD1();
  const env = {
    INBOX_KV: {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => {
        kvStore.set(k, v);
      },
    },
    DB: mockDb,
    INVITE_CODE: 'SG-INVITE-99',
    SESSION_SECRET: 'multi_user_test_hmac_secret',
    FEISHU_APP_ID: 'cli_test_feishu',
    FEISHU_APP_SECRET: 'secret_test_feishu',
    GEMINI_API_KEY: 'mock_gemini_key',
    GEMINI_DAILY_LIMIT: '10',
    GEMINI_USER_DAILY_LIMIT: '1',
  };
  const ctx = { waitUntil: () => {} };

  // 0. Health reports multi-user+d1 and database configured
  let res = await worker.fetch(new Request('https://example.com/health'), env, ctx);
  const health = await res.json();
  assert.equal(health.authMode, 'multi-user+d1');
  assert.equal(health.configured.database, true);

  // 1. Register rejected with wrong invite code
  res = await worker.fetch(
    new Request('https://example.com/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.1' },
      body: JSON.stringify({
        username: 'xixi',
        password: 'StudyPass123',
        inviteCode: 'WRONG',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 403);

  // 2. First user becomes owner
  res = await worker.fetch(
    new Request('https://example.com/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.2' },
      body: JSON.stringify({
        username: 'xixi',
        password: 'StudyPass123',
        inviteCode: 'SG-INVITE-99',
        name: '希希',
        currentGrade: '六年级',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 201);
  const regA = await res.json();
  assert.equal(regA.user.role, 'owner');
  assert.equal(regA.sessionToken.startsWith('sgs2.'), true);

  // 3. Duplicate username rejected
  res = await worker.fetch(
    new Request('https://example.com/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.2' },
      body: JSON.stringify({
        username: 'XiXi',
        password: 'StudyPass123',
        inviteCode: 'SG-INVITE-99',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 409);

  // 4. Second user becomes member
  res = await worker.fetch(
    new Request('https://example.com/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.3' },
      body: JSON.stringify({
        username: 'dudu',
        password: 'StudyPass456',
        inviteCode: 'SG-INVITE-99',
        name: '嘟嘟',
        currentGrade: '四年级',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 201);
  const regB = await res.json();
  assert.equal(regB.user.role, 'member');

  // 5. Login succeeds with correct password & fails with wrong password
  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.4' },
      body: JSON.stringify({ username: 'xixi', password: 'wrong' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 401);

  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.4' },
      body: JSON.stringify({ username: 'xixi', password: 'StudyPass123' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const loginA = await res.json();
  assert.equal(loginA.user.username, 'xixi');

  // 6. Workspace isolation: User A saves mistakes, User B cannot see them
  res = await worker.fetch(
    new Request('https://example.com/api/workspace', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginA.sessionToken}`,
      },
      body: JSON.stringify({
        profile: { name: '希希', currentGrade: '六年级', stars: 45 },
        mistakes: [{ id: 'm_a1', questionText: '希希专属错题', createdAt: '2026-12-23' }],
        reflections: [{ id: 'r_a1', content: '希希杂说' }],
        quizRecords: [],
        knowledgeNodeOverrides: { gs_5_app_01: { status: 'mastered' } },
        selectedPrintMistakeIds: ['m_a1'],
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const savedA = await res.json();
  assert.equal(savedA.version, 2);

  res = await worker.fetch(
    new Request('https://example.com/api/workspace', {
      headers: { Authorization: `Bearer ${regB.sessionToken}` },
    }),
    env,
    ctx,
  );
  const wsB = await res.json();
  assert.equal(wsB.workspace.profile.name, '嘟嘟');
  assert.equal(wsB.workspace.mistakes.length, 0);
  assert.equal(wsB.workspace.reflections.length, 0);
  assert.deepEqual(wsB.workspace.knowledgeNodeOverrides, {});

  // 7. Inbox isolation & Feishu owner-only pull
  res = await worker.fetch(
    new Request('https://example.com/api/inbox', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regB.sessionToken}`,
      },
      body: JSON.stringify({ id: 'b_note_1', content: '嘟嘟的私密错题笔记' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  const originalFetch = globalThis.fetch;
  let feishuCalls = 0;
  globalThis.fetch = async (input) => {
    const reqUrl = String(input);
    if (reqUrl.includes('open.feishu.cn')) {
      feishuCalls += 1;
      if (reqUrl.includes('tenant_access_token')) {
        return new Response(JSON.stringify({ code: 0, tenant_access_token: 'tok' }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (reqUrl.includes('/im/v1/chats?')) {
        return new Response(
          JSON.stringify({ code: 0, data: { items: [{ chat_id: 'oc_1', name: '群' }] } }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (reqUrl.includes('/im/v1/messages?')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              items: [
                {
                  message_id: 'om_owner_only',
                  msg_type: 'text',
                  sender: { sender_type: 'user' },
                  body: { content: JSON.stringify({ text: '希希飞书群资料' }) },
                },
              ],
            },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }
    }
    return new Response(JSON.stringify({ candidates: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    // Member B GET /api/inbox must NOT trigger Feishu pull and sees only own item
    res = await worker.fetch(
      new Request('https://example.com/api/inbox', {
        headers: { Authorization: `Bearer ${regB.sessionToken}` },
      }),
      env,
      ctx,
    );
    const inboxB = await res.json();
    assert.equal(feishuCalls, 0);
    assert.equal(inboxB.items.length, 1);
    assert.equal(inboxB.items[0].id, 'b_note_1');

    // Owner A GET /api/inbox DOES pull Feishu message and does NOT see B's item
    res = await worker.fetch(
      new Request('https://example.com/api/inbox', {
        headers: { Authorization: `Bearer ${loginA.sessionToken}` },
      }),
      env,
      ctx,
    );
    const inboxA = await res.json();
    assert.equal(feishuCalls > 0, true);
    assert.equal(inboxA.items.some((i) => i.id === 'b_note_1'), false);
    assert.equal(inboxA.items.some((i) => i.content === '希希飞书群资料'), true);

    // 8. Per-user Gemini quota: A allowed 1, blocked on 2nd; B still allowed 1
    res = await worker.fetch(
      new Request('https://example.com/api/gemini', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${loginA.sessionToken}`,
        },
        body: JSON.stringify({ model: 'gemini-3.5-flash-lite', body: {} }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);

    res = await worker.fetch(
      new Request('https://example.com/api/gemini', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${loginA.sessionToken}`,
        },
        body: JSON.stringify({ model: 'gemini-3.5-flash-lite', body: {} }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 429);

    res = await worker.fetch(
      new Request('https://example.com/api/gemini', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${regB.sessionToken}`,
        },
        body: JSON.stringify({ model: 'gemini-3.5-flash-lite', body: {} }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Worker password security: change-password, weak checks, lockout, token_version revocation, owner reset vs member 403', async () => {
  const kvStore = new Map();
  const mockDb = createMockD1();
  const env = {
    INBOX_KV: {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => {
        kvStore.set(k, v);
      },
    },
    DB: mockDb,
    INVITE_CODE: 'SG-SEC-INVITE',
    SESSION_SECRET: 'sec_unit_test_hmac_secret',
  };
  const ctx = { waitUntil: () => {} };

  // Register owner & member
  let res = await worker.fetch(
    new Request('https://example.com/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1' },
      body: JSON.stringify({
        username: 'owner_acc',
        password: 'OldOwner123',
        inviteCode: 'SG-SEC-INVITE',
        name: '主账号',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 201);
  const ownerReg = await res.json();

  res = await worker.fetch(
    new Request('https://example.com/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.2' },
      body: JSON.stringify({
        username: 'member_acc',
        password: 'OldMember123',
        inviteCode: 'SG-SEC-INVITE',
        name: '成员账号',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 201);
  const memberReg = await res.json();

  // Member gets a second device session
  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.3' },
      body: JSON.stringify({ username: 'member_acc', password: 'OldMember123' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const memberSession2 = (await res.json()).sessionToken;

  // 1. Weak password rejected (short, single class, common, same as current, mismatch)
  for (const badPayload of [
    { currentPassword: 'OldMember123', newPassword: 'Ab1', confirmPassword: 'Ab1' },
    { currentPassword: 'OldMember123', newPassword: 'abcdefgh', confirmPassword: 'abcdefgh' },
    { currentPassword: 'OldMember123', newPassword: 'password123', confirmPassword: 'password123' },
    { currentPassword: 'OldMember123', newPassword: 'OldMember123', confirmPassword: 'OldMember123' },
    { currentPassword: 'OldMember123', newPassword: 'NewStrong99!', confirmPassword: 'Mismatch99!' },
  ]) {
    res = await worker.fetch(
      new Request('https://example.com/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '10.0.0.2',
          Authorization: `Bearer ${memberReg.sessionToken}`,
        },
        body: JSON.stringify(badPayload),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 400);
  }

  // 2. Wrong current password -> 401 x5 -> 429 lockout
  for (let i = 0; i < 5; i += 1) {
    res = await worker.fetch(
      new Request('https://example.com/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '10.0.0.99',
          Authorization: `Bearer ${memberReg.sessionToken}`,
        },
        body: JSON.stringify({
          currentPassword: 'WrongPassword1',
          newPassword: 'NewStrong99!',
          confirmPassword: 'NewStrong99!',
        }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 401);
  }
  res = await worker.fetch(
    new Request('https://example.com/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '10.0.0.99',
        Authorization: `Bearer ${memberReg.sessionToken}`,
      },
      body: JSON.stringify({
        currentPassword: 'OldMember123',
        newPassword: 'NewStrong99!',
        confirmPassword: 'NewStrong99!',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 429);

  // 3. Change password success from normal IP -> revokes old sessions, returns fresh session
  res = await worker.fetch(
    new Request('https://example.com/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '10.0.0.2',
        Authorization: `Bearer ${memberReg.sessionToken}`,
      },
      body: JSON.stringify({
        currentPassword: 'OldMember123',
        newPassword: 'NewStrong99!',
        confirmPassword: 'NewStrong99!',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const chgData = await res.json();
  assert.equal(chgData.sessionToken.startsWith('sgs2.'), true);

  // Old sessions immediately fail with 401
  for (const oldTok of [memberReg.sessionToken, memberSession2]) {
    res = await worker.fetch(
      new Request('https://example.com/api/auth/me', {
        headers: { Authorization: `Bearer ${oldTok}` },
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 401);
  }

  // Newly re-issued current session stays valid (200)
  res = await worker.fetch(
    new Request('https://example.com/api/auth/me', {
      headers: { Authorization: `Bearer ${chgData.sessionToken}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  // Old password fails login; new password succeeds login
  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.4' },
      body: JSON.stringify({ username: 'member_acc', password: 'OldMember123' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 401);

  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.4' },
      body: JSON.stringify({ username: 'member_acc', password: 'NewStrong99!' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const memberReloginTok = (await res.json()).sessionToken;

  // 4. Member attempting admin list or reset-password is rejected with 403
  res = await worker.fetch(
    new Request('https://example.com/api/admin/users', {
      headers: { Authorization: `Bearer ${memberReloginTok}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 403);

  res = await worker.fetch(
    new Request('https://example.com/api/admin/users/reset-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memberReloginTok}`,
      },
      body: JSON.stringify({
        targetUserId: ownerReg.user.id,
        newPassword: 'HackedPassword1',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 403);

  // 5. Owner lists users (no hash/salt leaked)
  res = await worker.fetch(
    new Request('https://example.com/api/admin/users', {
      headers: { Authorization: `Bearer ${ownerReg.sessionToken}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const adminUsers = await res.json();
  assert.equal(adminUsers.users.length, 2);
  assert.equal('password_hash' in adminUsers.users[0], false);
  assert.equal('password_salt' in adminUsers.users[0], false);

  // 6. Owner cannot reset non-existent user (generic 400) or owner itself (400)
  res = await worker.fetch(
    new Request('https://example.com/api/admin/users/reset-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '10.0.0.1',
        Authorization: `Bearer ${ownerReg.sessionToken}`,
      },
      body: JSON.stringify({
        targetUsername: 'no_such_user_xyz',
        newPassword: 'ResetPassword88',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 400);

  res = await worker.fetch(
    new Request('https://example.com/api/admin/users/reset-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '10.0.0.1',
        Authorization: `Bearer ${ownerReg.sessionToken}`,
      },
      body: JSON.stringify({
        targetUserId: ownerReg.user.id,
        newPassword: 'ResetPassword88',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 400);

  // 7. Owner resets member password -> member's old session & password invalidated
  res = await worker.fetch(
    new Request('https://example.com/api/admin/users/reset-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '10.0.0.1',
        Authorization: `Bearer ${ownerReg.sessionToken}`,
      },
      body: JSON.stringify({
        targetUserId: memberReg.user.id,
        newPassword: 'OwnerReset88!',
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  // Both member tokens now rejected with 401
  for (const tok of [chgData.sessionToken, memberReloginTok]) {
    res = await worker.fetch(
      new Request('https://example.com/api/auth/me', {
        headers: { Authorization: `Bearer ${tok}` },
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 401);
  }

  // Member old password fails, reset password succeeds
  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.5' },
      body: JSON.stringify({ username: 'member_acc', password: 'NewStrong99!' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 401);

  res = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.5' },
      body: JSON.stringify({ username: 'member_acc', password: 'OwnerReset88!' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
});

test('Worker security hardening: >500 mistakes batched without truncation, unified register password policy, atomic owner race, atomic concurrent rate limit, and clean backup export', async () => {
  const kvStore = new Map();
  const mockDb = createMockD1({ simulateOwnerRaceCount: 1 });
  const env = {
    INBOX_KV: {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => {
        kvStore.set(k, v);
      },
    },
    DB: mockDb,
    INVITE_CODE: 'SG-HARDEN-INVITE-999',
    SESSION_SECRET: 'harden_test_hmac_secret',
    FEISHU_VERIFICATION_TOKEN: 'fs_tok_strict',
  };
  const ctx = { waitUntil: () => {} };

  // 1. Register enforces unified password strength (rejects weak passwords)
  for (const weakPwd of ['123456', 'abcdefgh', 'password123', '11111111']) {
    const weakRes = await worker.fetch(
      new Request('https://example.com/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '20.0.0.1' },
        body: JSON.stringify({
          username: 'weakuser',
          password: weakPwd,
          inviteCode: 'SG-HARDEN-INVITE-999',
        }),
      }),
      env,
      ctx,
    );
    assert.equal(weakRes.status, 400);
  }

  // 2. Concurrent registration produces EXACTLY 1 owner and 1 member (including simulated unique constraint race)
  const [raceRes1, raceRes2] = await Promise.all([
    worker.fetch(
      new Request('https://example.com/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '20.0.0.2' },
        body: JSON.stringify({
          username: 'race_a',
          password: 'RaceStrong123!',
          inviteCode: 'SG-HARDEN-INVITE-999',
          name: '竞赛甲',
          currentGrade: '六年级',
        }),
      }),
      env,
      ctx,
    ),
    worker.fetch(
      new Request('https://example.com/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '20.0.0.3' },
        body: JSON.stringify({
          username: 'race_b',
          password: 'RaceStrong456!',
          inviteCode: 'SG-HARDEN-INVITE-999',
          name: '竞赛乙',
          currentGrade: '初一',
        }),
      }),
      env,
      ctx,
    ),
  ]);
  assert.equal(raceRes1.status, 201);
  assert.equal(raceRes2.status, 201);
  const raceA = await raceRes1.json();
  const raceB = await raceRes2.json();
  const roles = [raceA.user.role, raceB.user.role].sort();
  assert.deepEqual(roles, ['member', 'owner']);
  const owner = raceA.user.role === 'owner' ? raceA : raceB;
  const member = raceA.user.role === 'member' ? raceA : raceB;

  // 3. Atomic concurrent rate limit prevents bypass (10 parallel wrong logins -> 5x 401, 5x 429)
  const burstResults = await Promise.all(
    Array.from({ length: 10 }, () =>
      worker.fetch(
        new Request('https://example.com/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '20.0.0.99' },
          body: JSON.stringify({ username: member.user.username, password: 'WrongPassword1!' }),
        }),
        env,
        ctx,
      ),
    ),
  );
  const statuses = burstResults.map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 401).length, 5);
  assert.equal(statuses.filter((s) => s === 429).length, 5);

  // Concurrent wrong change-password attempts also hit atomic lockout
  const chgBurst = await Promise.all(
    Array.from({ length: 8 }, () =>
      worker.fetch(
        new Request('https://example.com/api/auth/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': '20.0.0.88',
            Authorization: `Bearer ${member.sessionToken}`,
          },
          body: JSON.stringify({
            currentPassword: 'WrongCurrent1!',
            newPassword: 'UpdatedStrong88!',
            confirmPassword: 'UpdatedStrong88!',
          }),
        }),
        env,
        ctx,
      ),
    ),
  );
  assert.equal(chgBurst.filter((r) => r.status === 401).length, 5);
  assert.equal(chgBurst.filter((r) => r.status === 429).length, 3);

  // 4. Workspace save with 550 mistakes persists ALL 550 (zero silent truncation) and removes stale deletions cleanly
  const manyMistakes = Array.from({ length: 550 }, (_, i) => ({
    id: `m_bulk_${i}`,
    grade: i < 300 ? '六年级' : '初一',
    subject: '数学',
    status: i % 2 === 0 ? 'mastered' : 'pending',
    questionText: `第 ${i + 1} 题`,
    createdAt: '2026-12-23',
  }));
  let res = await worker.fetch(
    new Request('https://example.com/api/workspace', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner.sessionToken}`,
      },
      body: JSON.stringify({
        profile: { name: '竞赛甲', currentGrade: '六年级' },
        mistakes: manyMistakes,
        reflections: [{ id: 'r_bulk_1', content: '期末总结杂说' }],
        quizRecords: [{ id: 'q_bulk_1', score: 90 }],
        knowledgeNodeOverrides: { gs_5_app_01: { status: 'mastered' } },
        selectedPrintMistakeIds: ['m_bulk_0'],
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  res = await worker.fetch(
    new Request('https://example.com/api/workspace', {
      headers: { Authorization: `Bearer ${owner.sessionToken}` },
    }),
    env,
    ctx,
  );
  const loadedWs = await res.json();
  assert.equal(loadedWs.workspace.mistakes.length, 550);

  // Over hard limit (2001) returns explicit 413 instead of truncating
  const tooMany = Array.from({ length: 2001 }, (_, i) => ({ id: `m_over_${i}` }));
  res = await worker.fetch(
    new Request('https://example.com/api/workspace', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner.sessionToken}`,
      },
      body: JSON.stringify({ profile: { name: '竞赛甲' }, mistakes: tooMany }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 413);
  const overErr = await res.json();
  assert.equal(overErr.code, 'WORKSPACE_TOO_LARGE');

  // Verify deleting 1 mistake reduces count to 549 cleanly
  res = await worker.fetch(
    new Request('https://example.com/api/workspace', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner.sessionToken}`,
      },
      body: JSON.stringify({
        profile: { name: '竞赛甲', currentGrade: '六年级' },
        mistakes: manyMistakes.slice(1),
        reflections: [{ id: 'r_bulk_1', content: '期末总结杂说' }],
        quizRecords: [{ id: 'q_bulk_1', score: 90 }],
        knowledgeNodeOverrides: { gs_5_app_01: { status: 'mastered' } },
        selectedPrintMistakeIds: ['m_bulk_1'],
      }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  res = await worker.fetch(
    new Request('https://example.com/api/workspace', {
      headers: { Authorization: `Bearer ${owner.sessionToken}` },
    }),
    env,
    ctx,
  );
  assert.equal((await res.json()).workspace.mistakes.length, 549);

  // 5. Add inbox item for member & verify backup export endpoints + zero sensitive field leaks
  res = await worker.fetch(
    new Request('https://example.com/api/inbox', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${member.sessionToken}`,
      },
      body: JSON.stringify({ id: 'bak_inbox_1', content: '成员收集箱待整理笔记' }),
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);

  // Member self export
  res = await worker.fetch(
    new Request('https://example.com/api/backup/export', {
      headers: { Authorization: `Bearer ${member.sessionToken}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Disposition')?.includes('attachment'), true);
  const memberBakText = await res.text();
  for (const forbidden of [
    'password_hash',
    'password_salt',
    'inviteCode',
    'sessionToken',
    'wechat_openid',
    'wechat_unionid',
    'feishu_chat_id',
    'SG-HARDEN-INVITE-999',
    'RaceStrong456!',
    'RaceStrong123!',
  ]) {
    assert.equal(memberBakText.includes(forbidden), false, `Leak detected: ${forbidden}`);
  }
  const memberBak = JSON.parse(memberBakText);
  assert.equal(memberBak.scope, 'self');
  assert.equal(memberBak.user.username, member.user.username);
  assert.equal(memberBak.archiveGuide.archiveByTerm.length > 0, true);
  assert.equal(memberBak.inboxItems.length, 1);
  assert.equal(memberBak.workspace.mistakes.length, 0);

  // Member calling admin export -> 403
  res = await worker.fetch(
    new Request('https://example.com/api/admin/backup/export', {
      headers: { Authorization: `Bearer ${member.sessionToken}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 403);

  // Owner calling admin export -> 200 with all users and zero sensitive fields
  res = await worker.fetch(
    new Request('https://example.com/api/admin/backup/export', {
      headers: { Authorization: `Bearer ${owner.sessionToken}` },
    }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const allBakText = await res.text();
  for (const forbidden of [
    'password_hash',
    'password_salt',
    'inviteCode',
    'sessionToken',
    'wechat_openid',
    'wechat_unionid',
    'feishu_chat_id',
    'SG-HARDEN-INVITE-999',
    'RaceStrong456!',
    'RaceStrong123!',
  ]) {
    assert.equal(allBakText.includes(forbidden), false, `Leak detected in admin export: ${forbidden}`);
  }
  const allBak = JSON.parse(allBakText);
  assert.equal(allBak.scope, 'all_users');
  assert.equal(allBak.userCount, 2);
  assert.equal(allBak.summary.totalMistakes, 549);
  assert.equal(allBak.summary.totalInboxItems, 1);
  assert.equal(allBak.users.length, 2);
});

test('Worker multi-group Feishu isolation: per-user pull, per-chat dedup, webhook routing, admin binding, and owner-only /api/feishu/test', async () => {
  const kvStore = new Map();
  const mockDb = createMockD1();
  const pending = [];
  const env = {
    INBOX_KV: {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => {
        kvStore.set(k, v);
      },
    },
    DB: mockDb,
    INVITE_CODE: 'SG-GROUP-INVITE-888',
    SESSION_SECRET: 'group_isolation_hmac_secret',
    FEISHU_APP_ID: 'cli_group_test',
    FEISHU_APP_SECRET: 'sec_group_test',
    FEISHU_VERIFICATION_TOKEN: 'fs_group_verify_tok',
  };
  const ctx = { waitUntil: (p) => pending.push(p) };

  const registerUser = async (username, name, ip) => {
    const r = await worker.fetch(
      new Request('https://example.com/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
        body: JSON.stringify({
          username,
          password: 'GroupStrong123!',
          inviteCode: 'SG-GROUP-INVITE-888',
          name,
          currentGrade: '六年级',
        }),
      }),
      env,
      ctx,
    );
    assert.equal(r.status, 201);
    return r.json();
  };

  const xixi = await registerUser('xixi', '希希', '30.0.0.1');
  const xiaomei = await registerUser('xiaomei', '小美', '30.0.0.2');
  const xiaoshuai = await registerUser('xiaoshuai', '小帅', '30.0.0.3');
  const unbound = await registerUser('guest4', '访客', '30.0.0.4');
  assert.equal(xixi.user.role, 'owner');
  assert.equal(xiaomei.user.role, 'member');

  // 1. /api/feishu/test is owner-only in multi-user mode
  const originalFetch = globalThis.fetch;
  const fetchedContainers = [];
  let listChatsCalls = 0;
  let totalFeishuCalls = 0;
  const chatMessages = {
    oc_xixi_group: [{ message_id: 'om_xixi_1', text: '希希的数学错题' }],
    oc_mei_group: [{ message_id: 'om_mei_1', text: '小美的英语错题' }],
    oc_shuai_group: [{ message_id: 'om_shuai_1', text: '小帅的物理错题' }],
    oc_legacy_group: [{ message_id: 'om_legacy_1', text: '旧群历史消息' }],
  };

  globalThis.fetch = async (input) => {
    const reqUrl = String(input);
    if (reqUrl.includes('open.feishu.cn')) {
      totalFeishuCalls += 1;
      if (reqUrl.includes('tenant_access_token')) {
        return new Response(JSON.stringify({ code: 0, tenant_access_token: 'tok_g' }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (reqUrl.includes('/im/v1/chats?')) {
        listChatsCalls += 1;
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              items: [
                { chat_id: 'oc_xixi_group', name: '希希群' },
                { chat_id: 'oc_mei_group', name: '小美群' },
                { chat_id: 'oc_shuai_group', name: '小帅群' },
                { chat_id: 'oc_legacy_group', name: '旧群' },
              ],
            },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (reqUrl.includes('/im/v1/messages?')) {
        const u = new URL(reqUrl);
        const cid = u.searchParams.get('container_id');
        fetchedContainers.push(cid);
        const msgs = (chatMessages[cid] ?? []).map((m) => ({
          message_id: m.message_id,
          msg_type: 'text',
          sender: { sender_type: 'user' },
          body: { content: JSON.stringify({ text: m.text }) },
        }));
        return new Response(JSON.stringify({ code: 0, data: { items: msgs } }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (reqUrl.includes('/reply')) {
        return new Response(JSON.stringify({ code: 0 }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }
    throw new Error(`Unexpected fetch: ${reqUrl}`);
  };

  try {
    let res = await worker.fetch(
      new Request('https://example.com/api/feishu/test', {
        headers: { Authorization: `Bearer ${xiaomei.sessionToken}` },
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 403);

    res = await worker.fetch(
      new Request('https://example.com/api/feishu/test', {
        headers: { Authorization: `Bearer ${xixi.sessionToken}` },
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).chats.length, 4);

    // 2. Admin binding endpoint: member rejected (403), invalid ID rejected (400), owner binds 3 distinct groups (200), duplicate rejected (409)
    res = await worker.fetch(
      new Request('https://example.com/api/admin/users/feishu-chat', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${xiaomei.sessionToken}`,
        },
        body: JSON.stringify({ targetUsername: 'xiaomei', feishuChatId: 'oc_mei_group' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 403);

    res = await worker.fetch(
      new Request('https://example.com/api/admin/users/feishu-chat', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${xixi.sessionToken}`,
        },
        body: JSON.stringify({ targetUsername: 'xiaomei', feishuChatId: 'bad_id' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 400);

    for (const [username, chatId] of [
      ['xixi', 'oc_xixi_group'],
      ['xiaomei', 'oc_mei_group'],
      ['xiaoshuai', 'oc_shuai_group'],
    ]) {
      res = await worker.fetch(
        new Request('https://example.com/api/admin/users/feishu-chat', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${xixi.sessionToken}`,
          },
          body: JSON.stringify({ targetUsername: username, feishuChatId: chatId }),
        }),
        env,
        ctx,
      );
      assert.equal(res.status, 200);
    }

    res = await worker.fetch(
      new Request('https://example.com/api/admin/users/feishu-chat', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${xixi.sessionToken}`,
        },
        body: JSON.stringify({ targetUsername: 'guest4', feishuChatId: 'oc_mei_group' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 409);

    // 3. Per-user pull: each bound user pulls strictly their own group, without calling listFeishuBotChats
    listChatsCalls = 0;
    fetchedContainers.length = 0;
    for (const [acc, expectedCid, expectedText] of [
      [xixi, 'oc_xixi_group', '希希的数学错题'],
      [xiaomei, 'oc_mei_group', '小美的英语错题'],
      [xiaoshuai, 'oc_shuai_group', '小帅的物理错题'],
    ]) {
      res = await worker.fetch(
        new Request('https://example.com/api/inbox', {
          headers: { Authorization: `Bearer ${acc.sessionToken}` },
        }),
        env,
        ctx,
      );
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.feishuSync.enabled, true);
      assert.equal(data.feishuSync.chatsCount, 1);
      assert.equal(data.feishuSync.pulledCount, 1);
      assert.equal(data.items.length, 1);
      assert.equal(data.items[0].content, expectedText);
      assert.equal(fetchedContainers[fetchedContainers.length - 1], expectedCid);
    }
    assert.equal(listChatsCalls, 0);
    assert.deepEqual(fetchedContainers, ['oc_xixi_group', 'oc_mei_group', 'oc_shuai_group']);

    // Verify per-chat dedup isolation: re-pulling xiaomei does not duplicate or touch xiaoshuai
    res = await worker.fetch(
      new Request('https://example.com/api/inbox', {
        headers: { Authorization: `Bearer ${xiaomei.sessionToken}` },
      }),
      env,
      ctx,
    );
    assert.equal((await res.json()).feishuSync.pulledCount, 0);
    assert.equal(kvStore.has('feishu_synced_chat_oc_xixi_group'), true);
    assert.equal(kvStore.has('feishu_synced_chat_oc_mei_group'), true);
    assert.equal(kvStore.has('feishu_synced_chat_oc_shuai_group'), true);

    // 4. Unbound 4th user triggers 0 Feishu calls and receives 0 items
    const callsBeforeUnbound = totalFeishuCalls;
    res = await worker.fetch(
      new Request('https://example.com/api/inbox', {
        headers: { Authorization: `Bearer ${unbound.sessionToken}` },
      }),
      env,
      ctx,
    );
    const unboundInbox = await res.json();
    assert.equal(totalFeishuCalls, callsBeforeUnbound);
    assert.equal(unboundInbox.items.length, 0);
    assert.equal(unboundInbox.feishuSync.enabled, false);

    // 5. Webhook routes each chat_id to its bound user & ignores unknown chat_id
    for (const [cid, mid, text] of [
      ['oc_mei_group', 'om_wh_mei', 'Webhook给小美'],
      ['oc_shuai_group', 'om_wh_shuai', 'Webhook给小帅'],
      ['oc_unknown_group', 'om_wh_unk', 'Webhook未知群'],
    ]) {
      res = await worker.fetch(
        new Request('https://example.com/feishu/webhook', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            header: { event_type: 'im.message.receive_v1', token: 'fs_group_verify_tok' },
            event: {
              message: {
                message_id: mid,
                chat_id: cid,
                message_type: 'text',
                content: JSON.stringify({ text }),
              },
            },
          }),
        }),
        env,
        ctx,
      );
      assert.equal(res.status, 200);
    }
    await Promise.all(pending);

    const checkSkip = async (tok) =>
      (
        await (
          await worker.fetch(
            new Request('https://example.com/api/inbox?skipFeishu=1', {
              headers: { Authorization: `Bearer ${tok}` },
            }),
            env,
            ctx,
          )
        ).json()
      ).items.map((i) => i.content);

    const xixiItems = await checkSkip(xixi.sessionToken);
    const meiItems = await checkSkip(xiaomei.sessionToken);
    const shuaiItems = await checkSkip(xiaoshuai.sessionToken);
    const unboundItems = await checkSkip(unbound.sessionToken);

    assert.equal(xixiItems.includes('Webhook给小美'), false);
    assert.equal(xixiItems.includes('Webhook给小帅'), false);
    assert.equal(xixiItems.includes('Webhook未知群'), false);
    assert.equal(meiItems.includes('Webhook给小美'), true);
    assert.equal(meiItems.includes('Webhook给小帅'), false);
    assert.equal(shuaiItems.includes('Webhook给小帅'), true);
    assert.equal(shuaiItems.includes('Webhook给小美'), false);
    assert.equal(unboundItems.length, 0);

    // 6. Backup exports still exclude feishu_chat_id
    const selfBak = await (
      await worker.fetch(
        new Request('https://example.com/api/backup/export', {
          headers: { Authorization: `Bearer ${xiaomei.sessionToken}` },
        }),
        env,
        ctx,
      )
    ).text();
    const allBak = await (
      await worker.fetch(
        new Request('https://example.com/api/admin/backup/export', {
          headers: { Authorization: `Bearer ${xixi.sessionToken}` },
        }),
        env,
        ctx,
      )
    ).text();
    assert.equal(selfBak.includes('feishu_chat_id'), false);
    assert.equal(selfBak.includes('oc_mei_group'), false);
    assert.equal(allBak.includes('feishu_chat_id'), false);
    assert.equal(allBak.includes('oc_xixi_group'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Worker weekly report Feishu push enforces auth, strict per-user chat binding, daily quota, and ignores app sender webhooks', async () => {
  const kvStore = new Map();
  const mockDb = createMockD1();
  const pending = [];
  const env = {
    INBOX_KV: {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => {
        kvStore.set(k, v);
      },
    },
    DB: mockDb,
    INVITE_CODE: 'SG-REPORT-INVITE-999',
    SESSION_SECRET: 'weekly_report_push_secret',
    FEISHU_APP_ID: 'cli_report_test',
    FEISHU_APP_SECRET: 'sec_report_test',
    FEISHU_VERIFICATION_TOKEN: 'fs_report_verify_tok',
  };
  const ctx = { waitUntil: (p) => pending.push(p) };

  const registerUser = async (username, name, ip) => {
    const r = await worker.fetch(
      new Request('https://example.com/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
        body: JSON.stringify({
          username,
          password: 'ReportStrong123!',
          inviteCode: 'SG-REPORT-INVITE-999',
          name,
          currentGrade: '六年级',
        }),
      }),
      env,
      ctx,
    );
    assert.equal(r.status, 201);
    return r.json();
  };

  const owner = await registerUser('owner_rp', '甲同学', '40.0.0.1');
  const memberBound = await registerUser('member_rp', '乙同学', '40.0.0.2');
  const memberUnbound = await registerUser('unbound_rp', '丙同学', '40.0.0.3');

  // Bind distinct groups for owner and memberBound
  for (const [uname, cid] of [
    ['owner_rp', 'oc_owner_rp_grp'],
    ['member_rp', 'oc_member_rp_grp'],
  ]) {
    const bindRes = await worker.fetch(
      new Request('https://example.com/api/admin/users/feishu-chat', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner.sessionToken}`,
        },
        body: JSON.stringify({ targetUsername: uname, feishuChatId: cid }),
      }),
      env,
      ctx,
    );
    assert.equal(bindRes.status, 200);
  }

  // 1. /api/auth/login & /api/auth/me expose feishuBound boolean without leaking chat_id
  const loginRes = await worker.fetch(
    new Request('https://example.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '40.0.0.10' },
      body: JSON.stringify({ username: 'member_rp', password: 'ReportStrong123!' }),
    }),
    env,
    ctx,
  );
  assert.equal(loginRes.status, 200);
  const loginJson = await loginRes.json();
  assert.equal(loginJson.user.feishuBound, true);
  assert.equal(JSON.stringify(loginJson).includes('oc_member_rp_grp'), false);

  const unboundMeRes = await worker.fetch(
    new Request('https://example.com/api/auth/me', {
      headers: { Authorization: `Bearer ${memberUnbound.sessionToken}` },
    }),
    env,
    ctx,
  );
  const unboundMeJson = await unboundMeRes.json();
  assert.equal(unboundMeJson.user.feishuBound, false);

  const sentMessages = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('/auth/v3/tenant_access_token/internal')) {
      return new Response(
        JSON.stringify({ code: 0, tenant_access_token: 't_mock_report' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (u.includes('/im/v1/messages?receive_id_type=chat_id')) {
      const payload = JSON.parse(String(init.body || '{}'));
      sentMessages.push(payload);
      return new Response(
        JSON.stringify({ code: 0, data: { message_id: `om_sent_${sentMessages.length}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    // 2. Unauthenticated rejected (401)
    let res = await worker.fetch(
      new Request('https://example.com/api/report/weekly/push-feishu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'T', text: 'B' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 401);

    // 3. Unbound account rejected (400) with zero outbound Feishu calls
    res = await worker.fetch(
      new Request('https://example.com/api/report/weekly/push-feishu', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${memberUnbound.sessionToken}`,
        },
        body: JSON.stringify({ title: '周报', text: '内容' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 400);
    assert.equal(sentMessages.length, 0);

    // 4. Empty text rejected (400)
    res = await worker.fetch(
      new Request('https://example.com/api/report/weekly/push-feishu', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${memberBound.sessionToken}`,
        },
        body: JSON.stringify({ title: '周报', text: '   ' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 400);

    // 5. Spoofed chatId in body is ignored — strictly routed to bound group only
    res = await worker.fetch(
      new Request('https://example.com/api/report/weekly/push-feishu', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${memberBound.sessionToken}`,
        },
        body: JSON.stringify({
          chatId: 'oc_owner_rp_grp',
          title: '拾光家长周报 · 乙同学',
          text: '第一行\n第二行',
        }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
    const pushJson = await res.json();
    assert.equal(pushJson.ok, true);
    assert.equal(JSON.stringify(pushJson).includes('oc_member_rp_grp'), false);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].receive_id, 'oc_member_rp_grp');
    assert.equal(sentMessages[0].msg_type, 'post');

    // 6. Per-user daily limit: 4 more succeed (total 5), 6th returns 429
    for (let i = 0; i < 4; i += 1) {
      res = await worker.fetch(
        new Request('https://example.com/api/report/weekly/push-feishu', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${memberBound.sessionToken}`,
          },
          body: JSON.stringify({ text: `推送 ${i + 2}` }),
        }),
        env,
        ctx,
      );
      assert.equal(res.status, 200);
    }
    res = await worker.fetch(
      new Request('https://example.com/api/report/weekly/push-feishu', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${memberBound.sessionToken}`,
        },
        body: JSON.stringify({ text: '第6次超出' }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 429);
    assert.equal(sentMessages.length, 5);

    // 7. Webhook ignores messages sent by app (bot) so pushed reports never echo back into inbox
    res = await worker.fetch(
      new Request('https://example.com/feishu/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          header: { event_type: 'im.message.receive_v1', token: 'fs_report_verify_tok' },
          event: {
            sender: { sender_type: 'app' },
            message: {
              message_id: 'om_bot_echo_1',
              chat_id: 'oc_member_rp_grp',
              message_type: 'text',
              content: JSON.stringify({ text: '拾光家长周报回流测试' }),
            },
          },
        }),
      }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
    await Promise.all(pending);

    const inboxAfter = await (
      await worker.fetch(
        new Request('https://example.com/api/inbox?skipFeishu=1', {
          headers: { Authorization: `Bearer ${memberBound.sessionToken}` },
        }),
        env,
        ctx,
      )
    ).json();
    assert.equal(inboxAfter.items.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Worker persists sprintGuides per user in workspace and includes sprintGuidesCount in backup export', async () => {
  const kvStore = new Map();
  const mockDb = createMockD1();
  const env = {
    INBOX_KV: {
      get: async (k) => kvStore.get(k) ?? null,
      put: async (k, v) => {
        kvStore.set(k, v);
      },
    },
    DB: mockDb,
    INVITE_CODE: 'SG-SPRINT-INVITE-777',
    SESSION_SECRET: 'sprint_guides_secret',
  };
  const ctx = { waitUntil: () => {} };

  const reg = async (username, ip) => {
    const r = await worker.fetch(
      new Request('https://example.com/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
        body: JSON.stringify({
          username,
          password: 'SprintStrong123!',
          inviteCode: 'SG-SPRINT-INVITE-777',
          name: username,
          currentGrade: '六年级',
        }),
      }),
      env,
      ctx,
    );
    assert.equal(r.status, 201);
    return r.json();
  };

  const userA = await reg('sprint_a', '50.0.0.1');
  const userB = await reg('sprint_b', '50.0.0.2');

  const putRes = await worker.fetch(
    new Request('https://example.com/api/workspace', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.sessionToken}`,
      },
      body: JSON.stringify({
        profile: { name: 'A同学', currentGrade: '六年级' },
        mistakes: [],
        reflections: [],
        quizRecords: [],
        knowledgeNodeOverrides: {},
        selectedPrintMistakeIds: [],
        sprintGuides: [{ id: 'sg_a_1', title: 'A专属语文手册', items: [] }],
      }),
    }),
    env,
    ctx,
  );
  assert.equal(putRes.status, 200);

  const wsA = await (
    await worker.fetch(
      new Request('https://example.com/api/workspace', {
        headers: { Authorization: `Bearer ${userA.sessionToken}` },
      }),
      env,
      ctx,
    )
  ).json();
  const wsB = await (
    await worker.fetch(
      new Request('https://example.com/api/workspace', {
        headers: { Authorization: `Bearer ${userB.sessionToken}` },
      }),
      env,
      ctx,
    )
  ).json();

  assert.equal(wsA.workspace.sprintGuides.length, 1);
  assert.equal(wsA.workspace.sprintGuides[0].id, 'sg_a_1');
  assert.equal(wsB.workspace.sprintGuides.length, 0);

  const bakA = await (
    await worker.fetch(
      new Request('https://example.com/api/backup/export', {
        headers: { Authorization: `Bearer ${userA.sessionToken}` },
      }),
      env,
      ctx,
    )
  ).json();
  assert.equal(bakA.termArchiveSummary.sprintGuidesCount, 1);
  assert.equal(bakA.workspace.sprintGuides[0].title, 'A专属语文手册');
});
