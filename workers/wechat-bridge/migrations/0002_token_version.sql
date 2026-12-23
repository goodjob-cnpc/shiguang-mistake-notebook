-- 拾光 V2.0 账号安全升级：增加会话版本号用于改密/重置密码后立即吊销旧会话
-- 不修改任何现有用户的密码哈希与业务数据

ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
