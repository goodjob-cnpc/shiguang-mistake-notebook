export const ALLOWED_ORIGINS = new Set<string>([
  'https://51882026.xyz',
  'https://www.51882026.xyz',
  'https://goodjob-cnpc.github.io',
  'https://shiguang-notebook.netlify.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin')?.trim() ?? '';
  if (!origin || !ALLOWED_ORIGINS.has(origin)) {
    return {};
  }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Shiguang-Token, Authorization',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

export function isForbiddenBrowserOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin')?.trim() ?? '';
  return Boolean(origin && !ALLOWED_ORIGINS.has(origin));
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const aBytes = textEncoder.encode(a);
  const bBytes = textEncoder.encode(b);
  const len = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  if (xff) return xff;
  return 'unknown';
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function hmacSha256(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(data));
  return new Uint8Array(sig);
}

export async function signSessionToken(
  secret: string,
  ttlSeconds = 7 * 24 * 3600,
): Promise<{ token: string; expiresAt: number }> {
  const nowMs = Date.now();
  const expiresAt = nowMs + ttlSeconds * 1000;
  const payloadJson = JSON.stringify({
    v: 1,
    iat: nowMs,
    exp: expiresAt,
  });
  const payloadB64 = bytesToBase64Url(textEncoder.encode(payloadJson));
  const unsigned = `sgs1.${payloadB64}`;
  const sigBytes = await hmacSha256(secret, unsigned);
  return {
    token: `${unsigned}.${bytesToBase64Url(sigBytes)}`,
    expiresAt,
  };
}

export async function verifySessionToken(
  token: string,
  secret: string,
): Promise<{ valid: boolean; expiresAt?: number }> {
  if (!token || !secret || !token.startsWith('sgs1.')) {
    return { valid: false };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false };
  }
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expectedSigBytes = await hmacSha256(secret, unsigned);
  const expectedSigB64 = bytesToBase64Url(expectedSigBytes);
  if (!timingSafeEqualStr(parts[2], expectedSigB64)) {
    return { valid: false };
  }
  const payloadBytes = base64UrlToBytes(parts[1]);
  if (!payloadBytes) {
    return { valid: false };
  }
  try {
    const payload = JSON.parse(textDecoder.decode(payloadBytes)) as {
      v?: number;
      exp?: number;
    };
    if (payload.v !== 1 || typeof payload.exp !== 'number') {
      return { valid: false };
    }
    if (payload.exp <= Date.now()) {
      return { valid: false };
    }
    return { valid: true, expiresAt: payload.exp };
  } catch {
    return { valid: false };
  }
}

export async function hashPassword(
  password: string,
  saltB64?: string,
): Promise<{ hash: string; salt: string }> {
  const saltBytes = saltB64
    ? base64UrlToBytes(saltB64) ?? crypto.getRandomValues(new Uint8Array(16))
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return {
    hash: bytesToBase64Url(new Uint8Array(derivedBits)),
    salt: bytesToBase64Url(saltBytes),
  };
}

export async function verifyPassword(
  password: string,
  expectedHash: string,
  saltB64: string,
): Promise<boolean> {
  if (!password || !expectedHash || !saltB64) return false;
  const { hash } = await hashPassword(password, saltB64);
  return timingSafeEqualStr(hash, expectedHash);
}

const WEAK_COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'abc12345',
  'a1234567',
  '11111111',
  '00000000',
  'shiguang123',
]);

export function validatePasswordStrength(
  password: string,
  label = '新密码',
): {
  ok: boolean;
  error?: string;
} {
  if (typeof password !== 'string' || password.length < 8) {
    return { ok: false, error: `${label}长度至少需要 8 位` };
  }
  if (password.length > 72) {
    return { ok: false, error: `${label}长度不能超过 72 位` };
  }
  if (/^(.)\1+$/.test(password)) {
    return { ok: false, error: `${label}不能全部是同一个字符` };
  }
  if (WEAK_COMMON_PASSWORDS.has(password.toLowerCase())) {
    return { ok: false, error: `${label}过于常见，请换一个更复杂的组合` };
  }
  let classes = 0;
  if (/[a-z]/.test(password)) classes += 1;
  if (/[A-Z]/.test(password)) classes += 1;
  if (/[0-9]/.test(password)) classes += 1;
  if (/[^a-zA-Z0-9\s]/.test(password)) classes += 1;
  if (classes < 2) {
    return {
      ok: false,
      error: `${label}需至少包含大写字母、小写字母、数字、符号中的 2 种`,
    };
  }
  return { ok: true };
}

export async function signUserSessionToken(
  secret: string,
  user: { id: string; username: string; role: 'owner' | 'member'; tokenVersion?: number },
  ttlSeconds = 7 * 24 * 3600,
): Promise<{ token: string; expiresAt: number }> {
  const nowMs = Date.now();
  const expiresAt = nowMs + ttlSeconds * 1000;
  const payloadJson = JSON.stringify({
    v: 2,
    uid: user.id,
    usr: user.username,
    role: user.role,
    tv: typeof user.tokenVersion === 'number' ? user.tokenVersion : 0,
    iat: nowMs,
    exp: expiresAt,
  });
  const payloadB64 = bytesToBase64Url(textEncoder.encode(payloadJson));
  const unsigned = `sgs2.${payloadB64}`;
  const sigBytes = await hmacSha256(secret, unsigned);
  return {
    token: `${unsigned}.${bytesToBase64Url(sigBytes)}`,
    expiresAt,
  };
}

export async function verifyUserSessionToken(
  token: string,
  secret: string,
): Promise<{
  valid: boolean;
  userId?: string;
  username?: string;
  role?: 'owner' | 'member';
  tokenVersion?: number;
  expiresAt?: number;
}> {
  if (!token || !secret || !token.startsWith('sgs2.')) {
    return { valid: false };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false };
  }
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expectedSigBytes = await hmacSha256(secret, unsigned);
  const expectedSigB64 = bytesToBase64Url(expectedSigBytes);
  if (!timingSafeEqualStr(parts[2], expectedSigB64)) {
    return { valid: false };
  }
  const payloadBytes = base64UrlToBytes(parts[1]);
  if (!payloadBytes) {
    return { valid: false };
  }
  try {
    const payload = JSON.parse(textDecoder.decode(payloadBytes)) as {
      v?: number;
      uid?: string;
      usr?: string;
      role?: string;
      tv?: number;
      exp?: number;
    };
    if (
      payload.v !== 2 ||
      typeof payload.uid !== 'string' ||
      typeof payload.usr !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return { valid: false };
    }
    if (payload.exp <= Date.now()) {
      return { valid: false };
    }
    const role: 'owner' | 'member' = payload.role === 'owner' ? 'owner' : 'member';
    const tokenVersion = typeof payload.tv === 'number' ? payload.tv : 0;
    return {
      valid: true,
      userId: payload.uid,
      username: payload.usr,
      role,
      tokenVersion,
      expiresAt: payload.exp,
    };
  } catch {
    return { valid: false };
  }
}
