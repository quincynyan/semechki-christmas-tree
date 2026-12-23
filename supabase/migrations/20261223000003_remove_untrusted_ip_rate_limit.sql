-- Remove the per-IP limiter because X-Forwarded-For is client-spoofable.
-- Preserve the global submission cap and all existing RPC security.

-- Temporarily assume the existing function owner role.
GRANT semechki_rpc_owner TO postgres;
GRANT CREATE ON SCHEMA public TO semechki_rpc_owner;
SET ROLE semechki_rpc_owner;

CREATE OR REPLACE FUNCTION public.submit_wish(
	p_display_name text,
	p_message text,
	p_sprite_col integer,
	p_sprite_row integer,
	p_position_x double precision,
	p_position_y double precision
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
	v_now timestamptz;
	v_reveal timestamptz;
	v_max integer;
	v_count integer;
	v_id uuid;
BEGIN
	-- Validate all user-controlled values.
	IF p_display_name IS NULL
		OR char_length(btrim(p_display_name)) NOT BETWEEN 1 AND 32
		OR p_message IS NULL
		OR char_length(btrim(p_message)) NOT BETWEEN 1 AND 1024
		OR p_sprite_col IS NULL
		OR p_sprite_col NOT BETWEEN 0 AND 6
		OR p_sprite_row IS NULL
		OR p_sprite_row NOT BETWEEN 0 AND 3
		OR p_position_x IS NULL
		OR p_position_y IS NULL
		OR abs(p_position_x) = 'Infinity'::double precision
		OR abs(p_position_y) = 'Infinity'::double precision
		OR p_position_x NOT BETWEEN 0.1 AND 0.9
		OR p_position_y NOT BETWEEN 0.08 AND 0.91
		OR p_position_x < 0.5 - (0.10 + ((p_position_y - 0.08) / 0.83) * 0.39)
		OR p_position_x > 0.5 + (0.10 + ((p_position_y - 0.08) / 0.83) * 0.39)
	THEN
		RAISE EXCEPTION 'Invalid wish payload'
			USING ERRCODE = '22023';
	END IF;

	-- Serialize submissions to enforce the global limit under concurrency.
	PERFORM pg_catalog.pg_advisory_xact_lock(20261223, 1);

	-- Read the clock only after acquiring the lock.
	v_now := pg_catalog.clock_timestamp();

	SELECT reveal_at, max_submissions
	INTO v_reveal, v_max
	FROM private.christmas_config
	WHERE id = true;

	v_reveal := COALESCE(
		v_reveal,
		TIMESTAMPTZ '2026-12-25 09:00:00+01:00'
	);

	v_max := COALESCE(v_max, 200);

	IF v_now >= v_reveal THEN
		RAISE EXCEPTION 'Submissions are closed'
			USING ERRCODE = '22023';
	END IF;

	SELECT count(*)
	INTO v_count
	FROM public.ornaments;

	IF v_count >= v_max THEN
		RAISE EXCEPTION 'The tree has reached its submission limit'
			USING ERRCODE = '22023';
	END IF;

	INSERT INTO public.ornaments (
		author,
		message,
		sprite_col,
		sprite_row,
		position_x,
		position_y
	)
	VALUES (
		btrim(p_display_name),
		btrim(p_message),
		p_sprite_col,
		p_sprite_row,
		p_position_x,
		p_position_y
	)
	RETURNING id INTO v_id;

	RETURN jsonb_build_object('id', v_id);
END;
$$;

-- Return to the migration role and remove temporary membership.
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM semechki_rpc_owner;
REVOKE semechki_rpc_owner FROM postgres;

-- Preserve the intended RPC permissions.
REVOKE ALL ON FUNCTION public.submit_wish(
	text, text, integer, integer, double precision, double precision
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.submit_wish(
	text, text, integer, integer, double precision, double precision
) TO anon, authenticated;

-- The table and its RLS policies are no longer needed.
DROP TABLE private.submission_limits;
