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
