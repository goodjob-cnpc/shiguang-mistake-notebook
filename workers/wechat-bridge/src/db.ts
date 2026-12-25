export interface D1ResultMeta {
  changes?: number;
}

export interface D1PreparedStatementLike {
  bind: (...values: unknown[]) => D1PreparedStatementLike;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<{ results?: T[]; meta?: D1ResultMeta }>;
  run: () => Promise<{ success?: boolean; meta?: D1ResultMeta }>;
}

export interface D1DatabaseLike {
  prepare: (sql: string) => D1PreparedStatementLike;
  batch: (statements: D1PreparedStatementLike[]) => Promise<unknown[]>;
}

export interface DbUserRow {
  id: string;
  username: string;
  password_hash: string;
  password_salt: string;
  role: 'owner' | 'member';
  display_name: string;
  feishu_chat_id: string | null;
  wechat_openid: string | null;
  wechat_unionid: string | null;
  token_version: number;
  created_at: number;
  updated_at: number;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  role: 'owner' | 'member';
  displayName: string;
  createdAt: number;
  updatedAt: number;
}

export interface StoredInboxRecord {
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

export interface KnowledgeOverrideEntry {
  status: 'mastered' | 'need_work' | 'unverified';
  source?: string;
  updatedAt?: string;
}

export interface WorkspacePayload {
  profile: Record<string, unknown>;
  mistakes: Array<Record<string, unknown> & { id?: string; createdAt?: string }>;
  reflections: Array<Record<string, unknown>>;
  quizRecords: Array<Record<string, unknown>>;
  knowledgeNodeOverrides: Record<string, KnowledgeOverrideEntry>;
  selectedPrintMistakeIds: string[];
  sprintGuides?: Array<Record<string, unknown>>;
  version: number;
  updatedAt: number;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const MAX_WORKSPACE_MISTAKES = 2000;
export const MAX_SPRINT_GUIDES = 12;
const MISTAKE_BATCH_SIZE = 100;
export const BACKUP_EXPORT_VERSION = '1.0';

export const SEMESTER_ARCHIVE_GUIDE = {
  title: '拾光 · 学期归档与备份说明',
  version: BACKUP_EXPORT_VERSION,
  recommendedTiming:
    '建议在每学期结束、升年级前、或进行重要数据清理前导出一份 JSON 离线备份并妥善保存。',
  archiveByTerm: [
    '1. 备份内容包含：用户基础档案、全部错题（含题干/解析/变式/错因/掌握状态）、日常杂说、AI 闯关记录、知识点点亮进度、待打印队列以及云端收集箱未整理项。',
    '2. 每条错题与杂说均记录了 grade（年级）、stage（学段）、subject（学科）和 createdAt（日期），可按「学期-年级」命名留档（例如：2026秋-六年级上）。',
    '3. 升年级前建议先导出一份完整备份，再在应用内切换「当前年级」，历史阶段数据会继续保留在成长时间轴中。',
    '4. 安全说明：导出文件已严格剔除密码哈希、盐值、邀请码、会话令牌、API 密钥及外部群绑定凭证，可放心保存至个人电脑或网盘。',
  ],
};

export class WorkspaceTooLargeError extends Error {
  status = 413;
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceTooLargeError';
  }
}

export class UsernameTakenError extends Error {
  status = 409;
  constructor(message = '该账号已被注册，请直接登录或更换账号名') {
    super(message);
    this.name = 'UsernameTakenError';
  }
}

export class FeishuChatAlreadyBoundError extends Error {
  status = 409;
  constructor(message = '该飞书群已绑定到其他账号，请先解绑后再试') {
    super(message);
    this.name = 'FeishuChatAlreadyBoundError';
  }
}

export interface RateLimitCheckResult {
  allowed: boolean;
  count: number;
  resetAt: number;
  remainingAttempts: number;
}

export async function consumeRateLimit(
  db: D1DatabaseLike,
  key: string,
  maxAttempts: number,
  windowMs: number,
  now = Date.now(),
): Promise<RateLimitCheckResult> {
  const nextReset = now + windowMs;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
       RETURNING count, reset_at`,
    )
    .bind(key, nextReset, now, now, nextReset)
    .first<{ count: number; reset_at: number }>();

  const count = Number(row?.count ?? 1);
  const resetAt = Number(row?.reset_at ?? nextReset);
  return {
    allowed: count <= maxAttempts,
    count,
    resetAt,
    remainingAttempts: Math.max(0, maxAttempts - count),
  };
}

export async function resetRateLimit(db: D1DatabaseLike, key: string): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
}

export async function countUsers(db: D1DatabaseLike): Promise<number> {
  const row = await db.prepare('SELECT COUNT(*) AS cnt FROM users').first<{ cnt: number }>();
  return Number(row?.cnt ?? 0);
}

export async function findUserByUsername(
  db: D1DatabaseLike,
  username: string,
): Promise<DbUserRow | null> {
  const row = await db
    .prepare(
      `SELECT id, username, password_hash, password_salt, role, display_name,
              feishu_chat_id, wechat_openid, wechat_unionid, token_version,
              created_at, updated_at
       FROM users WHERE username = ? LIMIT 1`,
    )
    .bind(username.toLowerCase())
    .first<DbUserRow>();
  return row ? { ...row, token_version: Number(row.token_version ?? 0) } : null;
}

export async function findUserById(
  db: D1DatabaseLike,
  userId: string,
): Promise<DbUserRow | null> {
  const row = await db
    .prepare(
      `SELECT id, username, password_hash, password_salt, role, display_name,
              feishu_chat_id, wechat_openid, wechat_unionid, token_version,
              created_at, updated_at
       FROM users WHERE id = ? LIMIT 1`,
    )
    .bind(userId)
    .first<DbUserRow>();
  return row ? { ...row, token_version: Number(row.token_version ?? 0) } : null;
}

export async function findUserByFeishuChatId(
  db: D1DatabaseLike,
  chatId: string,
): Promise<DbUserRow | null> {
  const trimmed = chatId.trim();
  if (!trimmed || trimmed === '*') return null;
  const row = await db
    .prepare(
      `SELECT id, username, password_hash, password_salt, role, display_name,
              feishu_chat_id, wechat_openid, wechat_unionid, token_version,
              created_at, updated_at
       FROM users WHERE feishu_chat_id = ? LIMIT 1`,
    )
    .bind(trimmed)
    .first<DbUserRow>();
  return row ? { ...row, token_version: Number(row.token_version ?? 0) } : null;
}

export async function listBoundFeishuChatIds(
  db: D1DatabaseLike,
  excludeUserId?: string,
): Promise<string[]> {
  const res = await db
    .prepare(
      `SELECT id, feishu_chat_id FROM users
       WHERE feishu_chat_id IS NOT NULL AND feishu_chat_id != '' AND feishu_chat_id != '*'`,
    )
    .all<{ id: string; feishu_chat_id: string }>();
  return (res.results ?? [])
    .filter((row) => (!excludeUserId || row.id !== excludeUserId) && Boolean(row.feishu_chat_id?.trim()))
    .map((row) => row.feishu_chat_id.trim());
}

export async function updateUserFeishuChatId(
  db: D1DatabaseLike,
  userId: string,
  feishuChatId: string | null,
): Promise<{ ok: boolean }> {
  const normalized = feishuChatId?.trim() || null;
  const now = Date.now();
  try {
    await db
      .prepare('UPDATE users SET feishu_chat_id = ?, updated_at = ? WHERE id = ?')
      .bind(normalized, now, userId)
      .run();
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('idx_users_unique_feishu_chat') ||
      (msg.toUpperCase().includes('UNIQUE') && msg.includes('feishu_chat_id'))
    ) {
      throw new FeishuChatAlreadyBoundError();
    }
    throw err;
  }
}

export async function listUsersForAdmin(
  db: D1DatabaseLike,
): Promise<AdminUserSummary[]> {
  const res = await db
    .prepare(
      `SELECT id, username, role, display_name, created_at, updated_at
       FROM users ORDER BY created_at ASC`,
    )
    .all<{
      id: string;
      username: string;
      role: 'owner' | 'member';
      display_name: string;
      created_at: number;
      updated_at: number;
    }>();
  return (res.results ?? []).map((row) => ({
    id: row.id,
    username: row.username,
    role: row.role === 'owner' ? 'owner' : 'member',
    displayName: row.display_name,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }));
}

export async function updateUserPasswordAndBumpVersion(
  db: D1DatabaseLike,
  userId: string,
  passwordHash: string,
  passwordSalt: string,
): Promise<{ newTokenVersion: number } | null> {
  const current = await findUserById(db, userId);
  if (!current) return null;
  const newTokenVersion = Number(current.token_version ?? 0) + 1;
  const now = Date.now();
  await db
    .prepare(
      `UPDATE users SET password_hash = ?, password_salt = ?, token_version = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(passwordHash, passwordSalt, newTokenVersion, now, userId)
    .run();
  return { newTokenVersion };
}

export async function createUserWithWorkspace(
  db: D1DatabaseLike,
  params: {
    id: string;
    username: string;
    passwordHash: string;
    passwordSalt: string;
    role?: 'owner' | 'member';
    displayName: string;
    feishuChatId: string | null;
    profile: Record<string, unknown>;
  },
): Promise<DbUserRow> {
  const now = Date.now();
  const normalizedUsername = params.username.toLowerCase();

  const buildWorkspaceStmt = () =>
    db
      .prepare(
        `INSERT INTO user_workspaces (
          user_id, profile_json, reflections_json, quiz_records_json,
          knowledge_overrides_json, selected_print_ids_json, version, updated_at
        ) VALUES (?, ?, '[]', '[]', '{}', '[]', 1, ?)`,
      )
      .bind(params.id, JSON.stringify(params.profile), now);

  const insertAtomicRoleBatch = () =>
    db.batch([
      db
        .prepare(
          `INSERT INTO users (
            id, username, password_hash, password_salt, role, display_name,
            feishu_chat_id, wechat_openid, wechat_unionid, created_at, updated_at
          )
          SELECT ?, ?, ?, ?,
            CASE WHEN EXISTS (SELECT 1 FROM users WHERE role = 'owner') THEN 'member' ELSE 'owner' END,
            ?,
            CASE WHEN EXISTS (SELECT 1 FROM users WHERE role = 'owner') THEN NULL ELSE ? END,
            NULL, NULL, ?, ?`,
        )
        .bind(
          params.id,
          normalizedUsername,
          params.passwordHash,
          params.passwordSalt,
          params.displayName,
          params.feishuChatId,
          now,
          now,
        ),
      buildWorkspaceStmt(),
    ]);

  const insertExplicitMemberBatch = () =>
    db.batch([
      db
        .prepare(
          `INSERT INTO users (
            id, username, password_hash, password_salt, role, display_name,
            feishu_chat_id, wechat_openid, wechat_unionid, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'member', ?, NULL, NULL, NULL, ?, ?)`,
        )
        .bind(
          params.id,
          normalizedUsername,
          params.passwordHash,
          params.passwordSalt,
          params.displayName,
          now,
          now,
        ),
      buildWorkspaceStmt(),
    ]);

  try {
    if (params.role === 'member') {
      await insertExplicitMemberBatch();
    } else {
      await insertAtomicRoleBatch();
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('users.username')) {
      throw new UsernameTakenError();
    }
    if (
      msg.includes('idx_users_single_owner') ||
      (msg.toUpperCase().includes('UNIQUE') && msg.includes('role'))
    ) {
      try {
        await insertExplicitMemberBatch();
      } catch (retryErr) {
        const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        if (retryMsg.includes('users.username')) {
          throw new UsernameTakenError();
        }
        throw retryErr;
      }
    } else {
      throw err;
    }
  }

  const created = await findUserById(db, params.id);
  if (created) return created;

  const fallbackRole: 'owner' | 'member' = params.role === 'owner' ? 'owner' : 'member';
  return {
    id: params.id,
    username: normalizedUsername,
    password_hash: params.passwordHash,
    password_salt: params.passwordSalt,
    role: fallbackRole,
    display_name: params.displayName,
    feishu_chat_id: fallbackRole === 'owner' ? params.feishuChatId : null,
    wechat_openid: null,
    wechat_unionid: null,
    token_version: 0,
    created_at: now,
    updated_at: now,
  };
}

export async function getUserWorkspace(
  db: D1DatabaseLike,
  userId: string,
): Promise<WorkspacePayload | null> {
  let ws: {
    profile_json: string;
    reflections_json: string;
    quiz_records_json: string;
    knowledge_overrides_json: string;
    selected_print_ids_json: string;
    sprint_guides_json?: string;
    version: number;
    updated_at: number;
  } | null = null;

  try {
    ws = await db
      .prepare(
        `SELECT profile_json, reflections_json, quiz_records_json,
                knowledge_overrides_json, selected_print_ids_json, sprint_guides_json,
                version, updated_at
         FROM user_workspaces WHERE user_id = ? LIMIT 1`,
      )
      .bind(userId)
      .first();
  } catch {
    // 兼容尚未执行 0005 迁移的旧库或 mock D1
    ws = await db
      .prepare(
        `SELECT profile_json, reflections_json, quiz_records_json,
                knowledge_overrides_json, selected_print_ids_json, version, updated_at
         FROM user_workspaces WHERE user_id = ? LIMIT 1`,
      )
      .bind(userId)
      .first();
  }

  if (!ws) return null;

  const mistakeRows = await db
    .prepare(
      `SELECT data_json FROM user_mistakes
       WHERE user_id = ? ORDER BY updated_at DESC`,
    )
    .bind(userId)
    .all<{ data_json: string }>();

  const mistakes = (mistakeRows.results ?? [])
    .map((r) => safeParseJson<Record<string, unknown> | null>(r.data_json, null))
    .filter((item): item is Record<string, unknown> => Boolean(item));

  return {
    profile: safeParseJson<Record<string, unknown>>(ws.profile_json, {}),
    mistakes,
    reflections: safeParseJson<Array<Record<string, unknown>>>(ws.reflections_json, []),
    quizRecords: safeParseJson<Array<Record<string, unknown>>>(ws.quiz_records_json, []),
    knowledgeNodeOverrides: safeParseJson<Record<string, KnowledgeOverrideEntry>>(
      ws.knowledge_overrides_json,
      {},
    ),
    selectedPrintMistakeIds: safeParseJson<string[]>(ws.selected_print_ids_json, []),
    sprintGuides: safeParseJson<Array<Record<string, unknown>>>(ws.sprint_guides_json, []),
    version: Number(ws.version ?? 1),
    updatedAt: Number(ws.updated_at ?? Date.now()),
  };
}

export async function saveUserWorkspace(
  db: D1DatabaseLike,
  userId: string,
  payload: {
    profile: Record<string, unknown>;
    mistakes: Array<Record<string, unknown> & { id?: string; createdAt?: string }>;
    reflections: Array<Record<string, unknown>>;
    quizRecords: Array<Record<string, unknown>>;
    knowledgeNodeOverrides: Record<string, KnowledgeOverrideEntry>;
    selectedPrintMistakeIds: string[];
    sprintGuides?: Array<Record<string, unknown>>;
  },
): Promise<{ version: number; updatedAt: number }> {
  const now = Date.now();
  const current = await db
    .prepare('SELECT version FROM user_workspaces WHERE user_id = ? LIMIT 1')
    .bind(userId)
    .first<{ version: number }>();
  const nextVersion = Number(current?.version ?? 0) + 1;

  const displayName =
    typeof payload.profile?.name === 'string' ? payload.profile.name.trim() : '';

  const incomingMistakes = Array.isArray(payload.mistakes) ? payload.mistakes : [];
  if (incomingMistakes.length > MAX_WORKSPACE_MISTAKES) {
    throw new WorkspaceTooLargeError(
      `错题数量（${incomingMistakes.length} 条）超过单次云端保存安全上限（${MAX_WORKSPACE_MISTAKES} 条），已阻止保存以避免数据截断，请先导出备份并按学期归档`,
    );
  }

  // 去重并保留原始顺序（第 0 条最新），全量分批写入避免静默截断与单批超限
  const normalizedMistakes: Array<{
    id: string;
    json: string;
    createdAt: string;
    updatedAt: number;
  }> = [];
  const incomingIdSet = new Set<string>();
  incomingMistakes.forEach((m, idx) => {
    const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `m_${now}_${idx}`;
    if (incomingIdSet.has(id)) return;
    incomingIdSet.add(id);
    const createdAt = typeof m.createdAt === 'string' ? m.createdAt : '';
    normalizedMistakes.push({
      id,
      json: JSON.stringify(m),
      createdAt,
      updatedAt: now - idx,
    });
  });

  // 1. 先分批 upsert 全量错题（写入完成前不清空旧数据，避免中途失败导致丢数据）
  for (let i = 0; i < normalizedMistakes.length; i += MISTAKE_BATCH_SIZE) {
    const chunk = normalizedMistakes.slice(i, i + MISTAKE_BATCH_SIZE);
    await db.batch(
      chunk.map((item) =>
        db
          .prepare(
            `INSERT OR REPLACE INTO user_mistakes (id, user_id, data_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(item.id, userId, item.json, item.createdAt, item.updatedAt),
      ),
    );
  }

  // 2. 仅删除本次列表里已不存在的旧错题（同样分批执行）
  const existingRows = await db
    .prepare('SELECT id FROM user_mistakes WHERE user_id = ?')
    .bind(userId)
    .all<{ id: string }>();
  const staleIds = (existingRows.results ?? [])
    .map((r) => r.id)
    .filter((id) => !incomingIdSet.has(id));
  for (let i = 0; i < staleIds.length; i += MISTAKE_BATCH_SIZE) {
    const chunk = staleIds.slice(i, i + MISTAKE_BATCH_SIZE);
    await db.batch(
      chunk.map((id) =>
        db
          .prepare('DELETE FROM user_mistakes WHERE user_id = ? AND id = ?')
          .bind(userId, id),
      ),
    );
  }

  const safeSprintGuides = Array.isArray(payload.sprintGuides)
    ? payload.sprintGuides.slice(0, MAX_SPRINT_GUIDES)
    : [];

  // 3. 全部错题写入成功后，再提交工作区元数据与显示名更新
  const metaStatements: D1PreparedStatementLike[] = [
    db
      .prepare(
        `INSERT INTO user_workspaces (
          user_id, profile_json, reflections_json, quiz_records_json,
          knowledge_overrides_json, selected_print_ids_json, sprint_guides_json, version, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          profile_json = excluded.profile_json,
          reflections_json = excluded.reflections_json,
          quiz_records_json = excluded.quiz_records_json,
          knowledge_overrides_json = excluded.knowledge_overrides_json,
          selected_print_ids_json = excluded.selected_print_ids_json,
          sprint_guides_json = excluded.sprint_guides_json,
          version = excluded.version,
          updated_at = excluded.updated_at`,
      )
      .bind(
        userId,
        JSON.stringify(payload.profile ?? {}),
        JSON.stringify(payload.reflections ?? []),
        JSON.stringify(payload.quizRecords ?? []),
        JSON.stringify(payload.knowledgeNodeOverrides ?? {}),
        JSON.stringify(payload.selectedPrintMistakeIds ?? []),
        JSON.stringify(safeSprintGuides),
        nextVersion,
        now,
      ),
  ];

  if (displayName) {
    metaStatements.push(
      db
        .prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?')
        .bind(displayName, now, userId),
    );
  }

  await db.batch(metaStatements);
  return { version: nextVersion, updatedAt: now };
}

export async function readUserInbox(
  db: D1DatabaseLike,
  userId: string,
  limit = 100,
): Promise<StoredInboxRecord[]> {
  const res = await db
    .prepare(
      `SELECT id, kind, source_channel, source_label, content,
              image_data_url, attachment_data_url, attachment_name,
              attachment_mime_type, created_at
       FROM user_inbox_items
       WHERE user_id = ?
       ORDER BY inserted_at DESC
       LIMIT ?`,
    )
    .bind(userId, limit)
    .all<{
      id: string;
      kind: StoredInboxRecord['kind'];
      source_channel: string;
      source_label: string;
      content: string;
      image_data_url: string | null;
      attachment_data_url: string | null;
      attachment_name: string | null;
      attachment_mime_type: string | null;
      created_at: string;
    }>();

  return (res.results ?? []).map((row) => ({
    id: row.id,
    kind: row.kind,
    sourceChannel: row.source_channel || 'quick_capture',
    sourceLabel: row.source_label || '全平台速传',
    content: row.content || '',
    imageDataUrl: row.image_data_url ?? undefined,
    attachmentDataUrl: row.attachment_data_url ?? undefined,
    attachmentName: row.attachment_name ?? undefined,
    attachmentMimeType: row.attachment_mime_type ?? undefined,
    createdAt: row.created_at,
  }));
}

export async function insertUserInboxItems(
  db: D1DatabaseLike,
  userId: string,
  items: StoredInboxRecord[],
): Promise<number> {
  if (items.length === 0) return 0;
  const existingRes = await db
    .prepare('SELECT id FROM user_inbox_items WHERE user_id = ?')
    .bind(userId)
    .all<{ id: string }>();
  const existingIds = new Set((existingRes.results ?? []).map((r) => r.id));
  const uniqueNew = items.filter((item) => !existingIds.has(item.id));
  if (uniqueNew.length === 0) return 0;

  const now = Date.now();
  const statements = uniqueNew.map((item, idx) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO user_inbox_items (
          id, user_id, kind, source_channel, source_label, content,
          image_data_url, attachment_data_url, attachment_name,
          attachment_mime_type, created_at, inserted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        item.id,
        userId,
        item.kind,
        item.sourceChannel || 'quick_capture',
        item.sourceLabel,
        item.content,
        item.imageDataUrl ?? null,
        item.attachmentDataUrl ?? null,
        item.attachmentName ?? null,
        item.attachmentMimeType ?? null,
        item.createdAt,
        now - idx,
      ),
  );
  await db.batch(statements);
  return uniqueNew.length;
}

export async function deleteUserInboxItems(
  db: D1DatabaseLike,
  userId: string,
  ids: string[],
): Promise<number> {
  if (ids.length === 0) return 0;
  const before = await db
    .prepare('SELECT COUNT(*) AS cnt FROM user_inbox_items WHERE user_id = ?')
    .bind(userId)
    .first<{ cnt: number }>();

  const statements = ids.map((id) =>
    db
      .prepare('DELETE FROM user_inbox_items WHERE user_id = ? AND id = ?')
      .bind(userId, id),
  );
  await db.batch(statements);

  const after = await db
    .prepare('SELECT COUNT(*) AS cnt FROM user_inbox_items WHERE user_id = ?')
    .bind(userId)
    .first<{ cnt: number }>();
  return Math.max(0, Number(before?.cnt ?? 0) - Number(after?.cnt ?? 0));
}

export interface BackupTermArchiveSummary {
  mistakesCount: number;
  masteredMistakesCount: number;
  reflectionsCount: number;
  quizRecordsCount: number;
  knowledgeOverridesCount: number;
  sprintGuidesCount?: number;
  inboxItemsCount: number;
  byGrade: Record<string, number>;
}

export interface SingleUserBackupData {
  user: AdminUserSummary;
  termArchiveSummary: BackupTermArchiveSummary;
  workspace: WorkspacePayload;
  inboxItems: StoredInboxRecord[];
}

export interface UserBackupExportPayload extends SingleUserBackupData {
  exportVersion: string;
  exportedAt: string;
  scope: 'self';
  archiveGuide: typeof SEMESTER_ARCHIVE_GUIDE;
}

export interface AllUsersBackupExportPayload {
  exportVersion: string;
  exportedAt: string;
  scope: 'all_users';
  archiveGuide: typeof SEMESTER_ARCHIVE_GUIDE;
  userCount: number;
  summary: {
    totalUsers: number;
    totalMistakes: number;
    totalReflections: number;
    totalQuizRecords: number;
    totalInboxItems: number;
  };
  users: SingleUserBackupData[];
}

function summarizeTermArchive(
  workspace: WorkspacePayload,
  inboxItems: StoredInboxRecord[],
): BackupTermArchiveSummary {
  const byGrade: Record<string, number> = {};
  let masteredMistakesCount = 0;
  for (const m of workspace.mistakes) {
    const grade = typeof m.grade === 'string' && m.grade.trim() ? m.grade.trim() : '未标注年级';
    byGrade[grade] = (byGrade[grade] ?? 0) + 1;
    if (m.status === 'mastered') masteredMistakesCount += 1;
  }
  return {
    mistakesCount: workspace.mistakes.length,
    masteredMistakesCount,
    reflectionsCount: workspace.reflections.length,
    quizRecordsCount: workspace.quizRecords.length,
    knowledgeOverridesCount: Object.keys(workspace.knowledgeNodeOverrides ?? {}).length,
    sprintGuidesCount: Array.isArray(workspace.sprintGuides) ? workspace.sprintGuides.length : 0,
    inboxItemsCount: inboxItems.length,
    byGrade,
  };
}

async function buildSingleUserBackup(
  db: D1DatabaseLike,
  userSummary: AdminUserSummary,
): Promise<SingleUserBackupData> {
  const ws = (await getUserWorkspace(db, userSummary.id)) ?? {
    profile: {},
    mistakes: [],
    reflections: [],
    quizRecords: [],
    knowledgeNodeOverrides: {},
    selectedPrintMistakeIds: [],
    sprintGuides: [],
    version: 0,
    updatedAt: 0,
  };
  const inboxItems = await readUserInbox(db, userSummary.id, 1000);
  // 严格只保留白名单基础字段，绝不包含 password_hash/password_salt/wechat_openid/feishu_chat_id 等
  const safeUser: AdminUserSummary = {
    id: userSummary.id,
    username: userSummary.username,
    role: userSummary.role === 'owner' ? 'owner' : 'member',
    displayName: userSummary.displayName,
    createdAt: Number(userSummary.createdAt ?? 0),
    updatedAt: Number(userSummary.updatedAt ?? 0),
  };
  return {
    user: safeUser,
    termArchiveSummary: summarizeTermArchive(ws, inboxItems),
    workspace: ws,
    inboxItems,
  };
}

export async function exportUserBackup(
  db: D1DatabaseLike,
  userId: string,
): Promise<UserBackupExportPayload | null> {
  const row = await db
    .prepare(
      `SELECT id, username, role, display_name, created_at, updated_at
       FROM users WHERE id = ? LIMIT 1`,
    )
    .bind(userId)
    .first<{
      id: string;
      username: string;
      role: 'owner' | 'member';
      display_name: string;
      created_at: number;
      updated_at: number;
    }>();
  if (!row) return null;

  const data = await buildSingleUserBackup(db, {
    id: row.id,
    username: row.username,
    role: row.role === 'owner' ? 'owner' : 'member',
    displayName: row.display_name,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  });

  return {
    exportVersion: BACKUP_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    scope: 'self',
    archiveGuide: SEMESTER_ARCHIVE_GUIDE,
    ...data,
  };
}

export async function exportAllUsersBackup(
  db: D1DatabaseLike,
): Promise<AllUsersBackupExportPayload> {
  const users = await listUsersForAdmin(db);
  const exports: SingleUserBackupData[] = [];
  let totalMistakes = 0;
  let totalReflections = 0;
  let totalQuizRecords = 0;
  let totalInboxItems = 0;

  for (const user of users) {
    const item = await buildSingleUserBackup(db, user);
    exports.push(item);
    totalMistakes += item.termArchiveSummary.mistakesCount;
    totalReflections += item.termArchiveSummary.reflectionsCount;
    totalQuizRecords += item.termArchiveSummary.quizRecordsCount;
    totalInboxItems += item.termArchiveSummary.inboxItemsCount;
  }

  return {
    exportVersion: BACKUP_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    scope: 'all_users',
    archiveGuide: SEMESTER_ARCHIVE_GUIDE,
    userCount: exports.length,
    summary: {
      totalUsers: exports.length,
      totalMistakes,
      totalReflections,
      totalQuizRecords,
      totalInboxItems,
    },
    users: exports,
  };
}
