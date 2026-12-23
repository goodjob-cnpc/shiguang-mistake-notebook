-- 拾光 V2.0 多用户与数据隔离表结构（预留微信 OpenID / UnionID 关联登录）

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  display_name TEXT NOT NULL DEFAULT '',
  feishu_chat_id TEXT DEFAULT NULL,
  wechat_openid TEXT UNIQUE DEFAULT NULL,
  wechat_unionid TEXT DEFAULT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_workspaces (
  user_id TEXT PRIMARY KEY,
  profile_json TEXT NOT NULL,
  reflections_json TEXT NOT NULL DEFAULT '[]',
  quiz_records_json TEXT NOT NULL DEFAULT '[]',
  knowledge_overrides_json TEXT NOT NULL DEFAULT '{}',
  selected_print_ids_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_mistakes (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_mistakes_user_updated
  ON user_mistakes (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS user_inbox_items (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  source_channel TEXT NOT NULL,
  source_label TEXT NOT NULL,
  content TEXT NOT NULL,
  image_data_url TEXT,
  attachment_data_url TEXT,
  attachment_name TEXT,
  attachment_mime_type TEXT,
  created_at TEXT NOT NULL,
  inserted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_inbox_user_inserted
  ON user_inbox_items (user_id, inserted_at DESC);
