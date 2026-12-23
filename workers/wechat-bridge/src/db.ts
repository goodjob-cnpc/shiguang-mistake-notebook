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
    role: 'owner' | 'member';
    displayName: string;
    feishuChatId: string | null;
    profile: Record<string, unknown>;
  },
): Promise<DbUserRow> {
  const now = Date.now();
  const normalizedUsername = params.username.toLowerCase();
  await db.batch([
    db
      .prepare(
        `INSERT INTO users (
          id, username, password_hash, password_salt, role, display_name,
          feishu_chat_id, wechat_openid, wechat_unionid, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      )
      .bind(
        params.id,
        normalizedUsername,
        params.passwordHash,
        params.passwordSalt,
        params.role,
        params.displayName,
        params.feishuChatId,
        now,
        now,
      ),
    db
      .prepare(
        `INSERT INTO user_workspaces (
          user_id, profile_json, reflections_json, quiz_records_json,
          knowledge_overrides_json, selected_print_ids_json, version, updated_at
        ) VALUES (?, ?, '[]', '[]', '{}', '[]', 1, ?)`,
      )
      .bind(params.id, JSON.stringify(params.profile), now),
  ]);

  return {
    id: params.id,
    username: normalizedUsername,
    password_hash: params.passwordHash,
    password_salt: params.passwordSalt,
    role: params.role,
    display_name: params.displayName,
    feishu_chat_id: params.feishuChatId,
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
  const ws = await db
    .prepare(
      `SELECT profile_json, reflections_json, quiz_records_json,
              knowledge_overrides_json, selected_print_ids_json, version, updated_at
       FROM user_workspaces WHERE user_id = ? LIMIT 1`,
    )
    .bind(userId)
    .first<{
      profile_json: string;
      reflections_json: string;
      quiz_records_json: string;
      knowledge_overrides_json: string;
      selected_print_ids_json: string;
      version: number;
      updated_at: number;
    }>();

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

  const statements: D1PreparedStatementLike[] = [
    db
      .prepare(
        `INSERT INTO user_workspaces (
          user_id, profile_json, reflections_json, quiz_records_json,
          knowledge_overrides_json, selected_print_ids_json, version, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          profile_json = excluded.profile_json,
          reflections_json = excluded.reflections_json,
          quiz_records_json = excluded.quiz_records_json,
          knowledge_overrides_json = excluded.knowledge_overrides_json,
          selected_print_ids_json = excluded.selected_print_ids_json,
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
        nextVersion,
        now,
      ),
    db.prepare('DELETE FROM user_mistakes WHERE user_id = ?').bind(userId),
  ];

  // 逐行写入错题，保留顺序时间戳（第 0 条最新），避免单行超过 D1 1MB 限制
  const safeMistakes = (payload.mistakes ?? []).slice(0, 500);
  safeMistakes.forEach((m, idx) => {
    const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `m_${now}_${idx}`;
    const createdAt = typeof m.createdAt === 'string' ? m.createdAt : '';
    statements.push(
      db
        .prepare(
          `INSERT OR REPLACE INTO user_mistakes (id, user_id, data_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(id, userId, JSON.stringify(m), createdAt, now - idx),
    );
  });

  if (displayName) {
    statements.push(
      db
        .prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?')
        .bind(displayName, now, userId),
    );
  }

  await db.batch(statements);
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
