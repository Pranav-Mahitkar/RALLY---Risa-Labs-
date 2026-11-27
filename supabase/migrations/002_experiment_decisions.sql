-- Explicit adaptation fields used on Strategy slide 3 and in the experiment workspace.
alter table experiments add column if not exists critical_variable text;
alter table experiments add column if not exists corrective_action text;
