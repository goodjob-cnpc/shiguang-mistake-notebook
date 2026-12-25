-- 拾光冲刺复习中心：为每个用户的工作区新增高频考点手册云端缓存列（纯增量，不触碰任何既有数据）
ALTER TABLE user_workspaces ADD COLUMN sprint_guides_json TEXT NOT NULL DEFAULT '[]';
