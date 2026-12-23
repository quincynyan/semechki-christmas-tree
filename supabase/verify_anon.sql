BEGIN;

SET LOCAL ROLE anon;

-- 1. The anonymous role must not have direct table access.
SELECT
	current_user AS executing_role,
	has_table_privilege(
		current_user,
		'public.ornaments',
		'SELECT'
	) AS can_read_ornaments_directly;

-- 2. The public read RPC must execute successfully.
SELECT public.get_tree_ornaments();

ROLLBACK;
