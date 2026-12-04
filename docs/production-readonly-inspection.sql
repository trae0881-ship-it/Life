-- Catalog inventory only. Run only after production identity and read-only
-- permissions have passed docs/production-readonly-preflight.sql.
-- Every executable statement in this file is SELECT-only.

SELECT
  ns.nspname AS schema_name,
  rel.relname AS relation_name,
  rel.relkind AS relation_kind,
  pg_catalog.pg_get_userbyid(rel.relowner) AS relation_owner,
  rel.relrowsecurity AS row_level_security_enabled,
  rel.relforcerowsecurity AS row_level_security_forced
FROM pg_catalog.pg_class AS rel
JOIN pg_catalog.pg_namespace AS ns ON ns.oid = rel.relnamespace
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname !~ '^pg_toast'
  AND rel.relkind IN ('r', 'p')
ORDER BY ns.nspname, rel.relname;

SELECT
  ns.nspname AS schema_name,
  rel.relname AS table_name,
  att.attnum AS ordinal_position,
  att.attname AS column_name,
  pg_catalog.format_type(att.atttypid, att.atttypmod) AS data_type,
  NOT att.attnotnull AS is_nullable,
  pg_catalog.pg_get_expr(def.adbin, def.adrelid) AS column_default
FROM pg_catalog.pg_attribute AS att
JOIN pg_catalog.pg_class AS rel ON rel.oid = att.attrelid
JOIN pg_catalog.pg_namespace AS ns ON ns.oid = rel.relnamespace
LEFT JOIN pg_catalog.pg_attrdef AS def
  ON def.adrelid = rel.oid
  AND def.adnum = att.attnum
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname !~ '^pg_toast'
  AND rel.relkind IN ('r', 'p')
  AND att.attnum > 0
  AND NOT att.attisdropped
ORDER BY ns.nspname, rel.relname, att.attnum;

SELECT
  ns.nspname AS schema_name,
  enum_type.typname AS enum_name,
  enum_value.enumsortorder AS sort_order,
  enum_value.enumlabel AS enum_value
FROM pg_catalog.pg_type AS enum_type
JOIN pg_catalog.pg_namespace AS ns ON ns.oid = enum_type.typnamespace
JOIN pg_catalog.pg_enum AS enum_value ON enum_value.enumtypid = enum_type.oid
ORDER BY ns.nspname, enum_type.typname, enum_value.enumsortorder;

SELECT
  ns.nspname AS schema_name,
  rel.relname AS table_name,
  constraint_info.conname AS constraint_name,
  constraint_info.contype AS constraint_type,
  pg_catalog.pg_get_constraintdef(constraint_info.oid, true) AS definition,
  constraint_info.convalidated AS is_validated
FROM pg_catalog.pg_constraint AS constraint_info
JOIN pg_catalog.pg_class AS rel ON rel.oid = constraint_info.conrelid
JOIN pg_catalog.pg_namespace AS ns ON ns.oid = rel.relnamespace
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname !~ '^pg_toast'
ORDER BY ns.nspname, rel.relname, constraint_info.conname;

SELECT
  schemaname AS schema_name,
  tablename AS table_name,
  indexname AS index_name,
  indexdef AS definition
FROM pg_catalog.pg_indexes
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
  AND schemaname !~ '^pg_toast'
ORDER BY schemaname, tablename, indexname;

SELECT
  schemaname AS schema_name,
  tablename AS table_name,
  policyname AS policy_name,
  permissive,
  roles,
  cmd AS command,
  qual AS using_expression,
  with_check AS check_expression
FROM pg_catalog.pg_policies
ORDER BY schemaname, tablename, policyname;

SELECT
  ns.nspname AS schema_name,
  rel.relname AS table_name,
  trigger_info.tgname AS trigger_name,
  pg_catalog.pg_get_triggerdef(trigger_info.oid, true) AS definition
FROM pg_catalog.pg_trigger AS trigger_info
JOIN pg_catalog.pg_class AS rel ON rel.oid = trigger_info.tgrelid
JOIN pg_catalog.pg_namespace AS ns ON ns.oid = rel.relnamespace
WHERE NOT trigger_info.tgisinternal
  AND ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname !~ '^pg_toast'
ORDER BY ns.nspname, rel.relname, trigger_info.tgname;

SELECT
  expected.object_kind,
  expected.object_name,
  CASE
    WHEN expected.object_kind = 'TABLE' THEN EXISTS (
      SELECT 1
      FROM pg_catalog.pg_class AS rel
      JOIN pg_catalog.pg_namespace AS ns ON ns.oid = rel.relnamespace
      WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
        AND ns.nspname !~ '^pg_toast'
        AND rel.relkind IN ('r', 'p')
        AND rel.relname = expected.object_name
    )
    ELSE EXISTS (
      SELECT 1
      FROM pg_catalog.pg_type AS enum_type
      JOIN pg_catalog.pg_namespace AS ns ON ns.oid = enum_type.typnamespace
      WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
        AND ns.nspname !~ '^pg_toast'
        AND enum_type.typtype = 'e'
        AND enum_type.typname = expected.object_name
    )
  END AS object_exists,
  CASE
    WHEN expected.object_kind = 'TABLE' THEN (
      SELECT string_agg(ns.nspname, ', ' ORDER BY ns.nspname)
      FROM pg_catalog.pg_class AS rel
      JOIN pg_catalog.pg_namespace AS ns ON ns.oid = rel.relnamespace
      WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
        AND ns.nspname !~ '^pg_toast'
        AND rel.relkind IN ('r', 'p')
        AND rel.relname = expected.object_name
    )
    ELSE (
      SELECT string_agg(ns.nspname, ', ' ORDER BY ns.nspname)
      FROM pg_catalog.pg_type AS enum_type
      JOIN pg_catalog.pg_namespace AS ns ON ns.oid = enum_type.typnamespace
      WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
        AND ns.nspname !~ '^pg_toast'
        AND enum_type.typtype = 'e'
        AND enum_type.typname = expected.object_name
    )
  END AS existing_schemas
FROM (
  VALUES
    ('TABLE', 'LearningCourse'),
    ('TABLE', 'YouTubeChannel'),
    ('TABLE', 'LearningLesson'),
    ('TABLE', 'LearningProgress'),
    ('ENUM', 'LearningCourseStatus'),
    ('ENUM', 'LearningDifficulty'),
    ('ENUM', 'LearningLessonSource')
) AS expected(object_kind, object_name)
ORDER BY expected.object_kind, expected.object_name;

SELECT
  ns.nspname AS schema_name,
  rel.relname AS relation_name,
  rel.relkind AS relation_kind
FROM pg_catalog.pg_class AS rel
JOIN pg_catalog.pg_namespace AS ns ON ns.oid = rel.relnamespace
WHERE rel.relname = '_prisma_migrations'
  AND ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname !~ '^pg_toast'
ORDER BY ns.nspname;
