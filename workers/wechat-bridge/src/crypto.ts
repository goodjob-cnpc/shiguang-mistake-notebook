import { createHash, createDecipheriv } from 'node:crypto';

/**
 * 校验企业微信消息签名：
 * sha1(sort([token, timestamp, nonce, encryptOrEchostr]).join('')) === msgSignature
 */
export function computeWeComSignature(
  token: string,
  timestamp: string,
  nonce: string,
  encryptOrEchostr: string,
): string {
  const sorted = [token, timestamp, nonce, encryptOrEchostr].sort().join('');
  return createHash('sha1').update(sorted, 'utf8').digest('hex');
}

export function verifyWeComSignature(
  token: string,
  timestamp: string,
  nonce: string,
  encryptOrEchostr: string,
  msgSignature: string,
): boolean {
  if (!token || !timestamp || !nonce || !encryptOrEchostr || !msgSignature) {
    return false;
  }
  const expected = computeWeComSignature(token, timestamp, nonce, encryptOrEchostr);
  return expected === msgSignature.trim().toLowerCase();
}

/**
 * 解密企业微信 AES-256-CBC 加密消息（32 字节块 PKCS#7 填充）
 * 明文格式：16 字节随机串 + 4 字节网络字节序长度 + msg + receiveId(CorpId)
 */
export function decryptWeComMessage(
  encodingAesKey: string,
  encryptedBase64: string,
  expectedCorpId?: string,
): { message: string; receiveId: string } {
  const normalizedKey = encodingAesKey.trim();
  const key = Buffer.from(`${normalizedKey}=`, 'base64');
  if (key.length !== 32) {
    throw new Error(`Invalid EncodingAESKey length: expected 32 bytes, got ${key.length}`);
  }
  const iv = key.subarray(0, 16);

  const decipher = createDecipheriv('aes-256-cbc', key, iv);
  decipher.setAutoPadding(false);

  const encryptedBuf = Buffer.from(encryptedBase64.trim(), 'base64');
  const decrypted = Buffer.concat([decipher.update(encryptedBuf), decipher.final()]);

  // 手动校验并剥离 PKCS#7 填充（企业微信块大小 32 字节，pad 范围 1..32）
  if (decrypted.length === 0) {
    throw new Error('Decrypted payload is empty');
  }
  const padLen = decrypted[decrypted.length - 1];
  if (padLen < 1 || padLen > 32 || padLen > decrypted.length) {
    throw new Error(`Invalid PKCS#7 padding length: ${padLen}`);
  }
  for (let i = decrypted.length - padLen; i < decrypted.length; i += 1) {
    if (decrypted[i] !== padLen) {
      throw new Error('Corrupted PKCS#7 padding bytes');
    }
  }
  const unpadded = decrypted.subarray(0, decrypted.length - padLen);

  if (unpadded.length < 20) {
    throw new Error('Unpadded WeCom payload is too short');
  }

  const msgLen = unpadded.readUInt32BE(16);
  const msgStart = 20;
  const msgEnd = msgStart + msgLen;
  if (msgEnd > unpadded.length) {
    throw new Error('Declared message length exceeds decrypted payload');
  }

  const message = unpadded.subarray(msgStart, msgEnd).toString('utf8');
  const receiveId = unpadded.subarray(msgEnd).toString('utf8');

  if (expectedCorpId && receiveId && receiveId !== expectedCorpId) {
    throw new Error(`CorpId mismatch: expected ${expectedCorpId}, got ${receiveId}`);
  }

  return { message, receiveId };
}

function readXmlTag(xml: string, tag: string): string {
  const cdataRegex = new RegExp(`<${tag}>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>\\s*<\\/${tag}>`, 'i');
  const cdataMatch = xml.match(cdataRegex);
  if (cdataMatch) return cdataMatch[1].trim();

  const plainRegex = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const plainMatch = xml.match(plainRegex);
  return plainMatch ? plainMatch[1].trim() : '';
}

export function extractEncryptFromXml(xml: string): string {
  return readXmlTag(xml, 'Encrypt');
}

export interface ParsedWeComMessage {
  toUserName: string;
  fromUserName: string;
  createTime: string;
  msgType: string;
  content: string;
  picUrl: string;
  mediaId: string;
  recognition: string;
  msgId: string;
}

export function parseWeComXml(xml: string): ParsedWeComMessage {
  return {
    toUserName: readXmlTag(xml, 'ToUserName'),
    fromUserName: readXmlTag(xml, 'FromUserName'),
    createTime: readXmlTag(xml, 'CreateTime'),
    msgType: readXmlTag(xml, 'MsgType').toLowerCase(),
    content: readXmlTag(xml, 'Content'),
    picUrl: readXmlTag(xml, 'PicUrl'),
    mediaId: readXmlTag(xml, 'MediaId'),
    recognition: readXmlTag(xml, 'Recognition'),
    msgId: readXmlTag(xml, 'MsgId'),
  };
}
