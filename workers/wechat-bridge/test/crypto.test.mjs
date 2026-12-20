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

  // 4. Feishu invalid token rejected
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
