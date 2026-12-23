-- 拾光 V2.0 飞书多群一对一隔离：确保同一飞书群只能绑定到一个账号
-- 严格增量变更，不修改任何现有用户的密码哈希与业务数据

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_unique_feishu_chat
  ON users (feishu_chat_id)
  WHERE feishu_chat_id IS NOT NULL AND feishu_chat_id != '*';
