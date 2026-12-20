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
