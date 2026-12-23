-- 拾光 V2.0 安全加固：确保全局最多只有一个 owner，并提供 D1 原子限流计数表
-- 严格增量变更，不修改任何现有用户的密码哈希与业务数据

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_single_owner
  ON users (role) WHERE role = 'owner';

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
