BEGIN;

DO $$
DECLARE
	v_author constant text := 'local-collision-test';
	v_first_x double precision;
	v_first_y double precision;
	v_second_x double precision;
	v_second_y double precision;
	v_edge_x double precision;
	v_edge_y double precision;
	v_half_width double precision;
	v_collision_rejected boolean := false;
	v_boundary_rejected boolean := false;
BEGIN
	UPDATE private.christmas_config
	SET reveal_at = pg_catalog.clock_timestamp() + INTERVAL '1 hour'
	WHERE id = true;

	WITH candidates AS (
		SELECT x::double precision AS x, y::double precision AS y
		FROM pg_catalog.generate_series(0.15, 0.85, 0.01) AS xs(x)
		CROSS JOIN pg_catalog.generate_series(0.10, 0.90, 0.01) AS ys(y)
		WHERE
			x >= 0.5 - (0.10 + ((y - 0.08) / 0.83) * 0.39)
			AND x <= 0.5 + (0.10 + ((y - 0.08) / 0.83) * 0.39)
			AND NOT EXISTS (
				SELECT 1
				FROM public.ornaments AS existing
				WHERE
					((x - existing.position_x) * 256)
						* ((x - existing.position_x) * 256)
					+ ((y - existing.position_y) * 384)
						* ((y - existing.position_y) * 384)
					< 812.25
			)
	)
	SELECT x, y
	INTO v_first_x, v_first_y
	FROM candidates
	ORDER BY y, x
	LIMIT 1;

	IF v_first_x IS NULL THEN
		RAISE EXCEPTION 'No safe local fixture position found';
	END IF;

	PERFORM public.submit_wish(
		v_author, 'temporary database fixture', 0, 0, v_first_x, v_first_y
	);

	BEGIN
		PERFORM public.submit_wish(
			v_author, 'overlap fixture', 1, 0, v_first_x, v_first_y
		);
	EXCEPTION WHEN SQLSTATE '22023' THEN
		IF SQLERRM NOT LIKE 'That spot is too close to another bauble%' THEN
			RAISE;
		END IF;
		v_collision_rejected := true;
	END;

	IF NOT v_collision_rejected THEN
		RAISE EXCEPTION 'Overlapping database placement was not rejected';
	END IF;

	WITH candidates AS (
		SELECT x::double precision AS x, y::double precision AS y
		FROM pg_catalog.generate_series(0.15, 0.85, 0.01) AS xs(x)
		CROSS JOIN pg_catalog.generate_series(0.10, 0.90, 0.01) AS ys(y)
		WHERE
			x >= 0.5 - (0.10 + ((y - 0.08) / 0.83) * 0.39)
			AND x <= 0.5 + (0.10 + ((y - 0.08) / 0.83) * 0.39)
			AND NOT EXISTS (
				SELECT 1
				FROM public.ornaments AS existing
				WHERE
					((x - existing.position_x) * 256)
						* ((x - existing.position_x) * 256)
					+ ((y - existing.position_y) * 384)
						* ((y - existing.position_y) * 384)
					< 812.25
			)
	)
	SELECT candidate.x, candidate.y
	INTO v_second_x, v_second_y
	FROM candidates AS candidate
	WHERE
		((candidate.x - v_first_x) * 256)
			* ((candidate.x - v_first_x) * 256)
		+ ((candidate.y - v_first_y) * 384)
			* ((candidate.y - v_first_y) * 384)
		>= 812.25
	ORDER BY candidate.y, candidate.x
	LIMIT 1;

	IF v_second_x IS NULL THEN
		RAISE EXCEPTION 'No separated local fixture position found';
	END IF;

	PERFORM public.submit_wish(
		v_author, 'separated fixture', 2, 0, v_second_x, v_second_y
	);

	WITH candidates AS (
		SELECT
			x::double precision AS x,
			y::double precision AS y,
			0.10 + ((y - 0.08) / 0.83) * 0.39 AS half_width
		FROM pg_catalog.generate_series(0.15, 0.85, 0.005) AS xs(x)
		CROSS JOIN pg_catalog.generate_series(0.10, 0.90, 0.005) AS ys(y)
	)
	SELECT candidate.x, candidate.y, candidate.half_width
	INTO v_edge_x, v_edge_y, v_half_width
	FROM candidates AS candidate
	WHERE
		candidate.x >= 0.5 - candidate.half_width
		AND candidate.x <= 0.5 + candidate.half_width
		AND (
			pg_catalog.abs(candidate.x - (0.5 - candidate.half_width)) <= 0.003
			OR pg_catalog.abs(candidate.x - (0.5 + candidate.half_width)) <= 0.003
		)
		AND NOT EXISTS (
			SELECT 1
			FROM public.ornaments AS existing
			WHERE
				((candidate.x - existing.position_x) * 256)
					* ((candidate.x - existing.position_x) * 256)
				+ ((candidate.y - existing.position_y) * 384)
					* ((candidate.y - existing.position_y) * 384)
				< 812.25
		)
	ORDER BY candidate.y, candidate.x
	LIMIT 1;

	IF v_edge_x IS NULL THEN
		RAISE EXCEPTION 'No safe near-boundary local fixture position found';
	END IF;

	PERFORM public.submit_wish(
		v_author, 'tree edge fixture', 3, 0, v_edge_x, v_edge_y
	);

	BEGIN
		PERFORM public.submit_wish(
			v_author,
			'outside boundary fixture',
			4,
			0,
			v_edge_x + CASE WHEN v_edge_x < 0.5 THEN -0.01 ELSE 0.01 END,
			v_edge_y
		);
	EXCEPTION WHEN SQLSTATE '22023' THEN
		IF SQLERRM <> 'Invalid wish payload' THEN
			RAISE;
		END IF;
		v_boundary_rejected := true;
	END;

	IF NOT v_boundary_rejected THEN
		RAISE EXCEPTION 'Out-of-boundary database placement was not rejected';
	END IF;
END;
$$;

DO $$
BEGIN
	IF pg_catalog.has_table_privilege('anon', 'public.ornaments', 'SELECT')
		OR NOT pg_catalog.has_function_privilege(
			'anon', 'public.get_tree_ornaments()', 'EXECUTE'
		)
		OR NOT pg_catalog.has_function_privilege(
			'anon',
			'public.submit_wish(text,text,integer,integer,double precision,double precision)',
			'EXECUTE'
		)
	THEN
		RAISE EXCEPTION 'Public RPC-only access grants were incorrect';
	END IF;

	IF NOT (
		SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
		FROM pg_catalog.pg_proc
		WHERE oid = 'public.get_tree_ornaments()'::regprocedure
	)
	OR NOT (
		SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
		FROM pg_catalog.pg_proc
		WHERE oid = 'public.submit_wish(text,text,integer,integer,double precision,double precision)'::regprocedure
	)
	THEN
		RAISE EXCEPTION 'RPC security-definer configuration was incorrect';
	END IF;
END;
$$;

SET LOCAL ROLE anon;

DO $$
DECLARE
	v_response jsonb;
	v_ornament jsonb;
BEGIN
	v_response := public.get_tree_ornaments();

	IF v_response->>'revealed' <> 'false'
		OR v_response->>'submissions_open' <> 'true'
	THEN
		RAISE EXCEPTION 'Pre-reveal RPC state was incorrect';
	END IF;

	FOR v_ornament IN
		SELECT ornaments.value
		FROM pg_catalog.jsonb_array_elements(v_response->'ornaments')
			AS ornaments(value)
	LOOP
		IF v_ornament - ARRAY[
				'id', 'author', 'sprite_col', 'sprite_row', 'position_x', 'position_y'
			] <> '{}'::jsonb
			OR NOT (v_ornament ? 'id')
			OR NOT (v_ornament ? 'author')
			OR NOT (v_ornament ? 'sprite_col')
			OR NOT (v_ornament ? 'sprite_row')
			OR NOT (v_ornament ? 'position_x')
			OR NOT (v_ornament ? 'position_y')
			OR (v_ornament ? 'message')
			OR (v_ornament ? 'created_at')
		THEN
			RAISE EXCEPTION 'Pre-reveal ornament fields were incorrect';
		END IF;
	END LOOP;

	IF pg_catalog.jsonb_array_length(v_response->'ornaments') = 0 THEN
		RAISE EXCEPTION 'Pre-reveal fixture ornaments were missing';
	END IF;
END;
$$;

RESET ROLE;

UPDATE private.christmas_config
SET reveal_at = pg_catalog.clock_timestamp() - INTERVAL '1 second'
WHERE id = true;

SET LOCAL ROLE anon;

DO $$
DECLARE
	v_response jsonb;
	v_ornament jsonb;
BEGIN
	v_response := public.get_tree_ornaments();

	IF v_response->>'revealed' <> 'true'
		OR v_response->>'submissions_open' <> 'false'
	THEN
		RAISE EXCEPTION 'Post-reveal RPC state was incorrect';
	END IF;

	FOR v_ornament IN
		SELECT ornaments.value
		FROM pg_catalog.jsonb_array_elements(v_response->'ornaments')
			AS ornaments(value)
	LOOP
		IF v_ornament - ARRAY[
				'id', 'author', 'sprite_col', 'sprite_row', 'position_x',
				'position_y', 'message', 'created_at'
			] <> '{}'::jsonb
			OR NOT (v_ornament ? 'id')
			OR NOT (v_ornament ? 'author')
			OR NOT (v_ornament ? 'sprite_col')
			OR NOT (v_ornament ? 'sprite_row')
			OR NOT (v_ornament ? 'position_x')
			OR NOT (v_ornament ? 'position_y')
			OR NOT (v_ornament ? 'message')
			OR NOT (v_ornament ? 'created_at')
		THEN
			RAISE EXCEPTION 'Post-reveal ornament fields were incorrect';
		END IF;
	END LOOP;
END;
$$;

ROLLBACK;
