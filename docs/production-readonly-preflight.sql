-- Preflight only. Run after an owner has confirmed the Railway project,
-- production environment, PostgreSQL service, and a dedicated read-only role.
-- SELECT statements only. Stop if the identity or privilege results are unexpected.

SELECT
  current_database() AS database_name,
  current_user AS effective_user,
  session_user AS login_user,
  inet_server_addr()::text AS server_address,
  inet_server_port() AS server_port,
  current_setting('server_version') AS server_version,
  current_setting('transaction_read_only') AS transaction_read_only;

SELECT
  db_role.rolname AS effective_user,
  db_role.rolsuper AS is_superuser,
  db_role.rolbypassrls AS bypasses_rls,
  db_role.rolcreatedb AS can_create_databases,
  db_role.rolcreaterole AS can_create_roles,
  db_role.rolreplication AS can_replicate,
  has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_schemas,
  has_database_privilege(current_user, current_database(), 'TEMP') AS can_create_temp_objects,
  has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_in_public
FROM pg_catalog.pg_roles AS db_role
WHERE db_role.rolname = current_user;

SELECT
  granted_role.rolname AS reachable_role,
  granted_role.rolsuper AS is_superuser,
  granted_role.rolbypassrls AS bypasses_rls,
  granted_role.rolcreatedb AS can_create_databases,
  granted_role.rolcreaterole AS can_create_roles,
  granted_role.rolreplication AS can_replicate,
  pg_catalog.pg_has_role(session_user, granted_role.oid, 'USAGE') AS privileges_inherited,
  pg_catalog.pg_has_role(session_user, granted_role.oid, 'MEMBER') AS membership_available
FROM pg_catalog.pg_roles AS granted_role
WHERE pg_catalog.pg_has_role(session_user, granted_role.oid, 'MEMBER')
ORDER BY granted_role.rolname;

SELECT
  ns.nspname AS schema_name,
  pg_catalog.pg_get_userbyid(ns.nspowner) AS schema_owner,
  pg_catalog.pg_get_userbyid(ns.nspowner) = current_user AS owns_schema,
  has_schema_privilege(current_user, ns.oid, 'CREATE') AS can_create_objects
FROM pg_catalog.pg_namespace AS ns
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname !~ '^pg_toast'
ORDER BY ns.nspname;

SELECT
  ns.nspname AS schema_name,
  rel.relname AS relation_name,
  pg_catalog.pg_get_userbyid(rel.relowner) AS relation_owner,
  pg_catalog.pg_get_userbyid(rel.relowner) = current_user AS owns_relation,
  has_table_privilege(current_user, rel.oid, 'SELECT') AS can_select_rows,
  has_any_column_privilege(current_user, rel.oid, 'SELECT') AS can_select_columns,
  has_table_privilege(current_user, rel.oid, 'INSERT') AS can_insert,
  has_any_column_privilege(current_user, rel.oid, 'INSERT') AS can_insert_columns,
  has_table_privilege(current_user, rel.oid, 'UPDATE') AS can_update,
  has_any_column_privilege(current_user, rel.oid, 'UPDATE') AS can_update_columns,
  has_table_privilege(current_user, rel.oid, 'DELETE') AS can_delete,
  has_table_privilege(current_user, rel.oid, 'TRUNCATE') AS can_truncate,
  has_table_privilege(current_user, rel.oid, 'REFERENCES') AS can_add_references,
  has_table_privilege(current_user, rel.oid, 'TRIGGER') AS can_create_triggers
FROM pg_catalog.pg_class AS rel
JOIN pg_catalog.pg_namespace AS ns ON ns.oid = rel.relnamespace
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema')
  AND ns.nspname !~ '^pg_toast'
  AND rel.relkind IN ('r', 'p', 'v', 'm', 'f')
ORDER BY ns.nspname, rel.relname;
