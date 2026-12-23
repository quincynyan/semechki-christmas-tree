-- Match PostgreSQL trimming and validation to JavaScript String.trim().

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
	v_display_name text;
	v_message text;
	v_trim_chars CONSTANT text :=
		pg_catalog.chr(9) || pg_catalog.chr(10) || pg_catalog.chr(11)
		|| pg_catalog.chr(12) || pg_catalog.chr(13) || ' '
		|| pg_catalog.chr(160) || pg_catalog.chr(5760)
		|| pg_catalog.chr(8192) || pg_catalog.chr(8193)
		|| pg_catalog.chr(8194) || pg_catalog.chr(8195)
		|| pg_catalog.chr(8196) || pg_catalog.chr(8197)
		|| pg_catalog.chr(8198) || pg_catalog.chr(8199)
		|| pg_catalog.chr(8200) || pg_catalog.chr(8201)
		|| pg_catalog.chr(8202) || pg_catalog.chr(8232)
		|| pg_catalog.chr(8233) || pg_catalog.chr(8239)
		|| pg_catalog.chr(8287) || pg_catalog.chr(12288)
		|| pg_catalog.chr(65279);
BEGIN
	v_display_name := pg_catalog.btrim(p_display_name, v_trim_chars);
	v_message := pg_catalog.btrim(p_message, v_trim_chars);

	-- Validate all user-controlled values.
	IF p_display_name IS NULL
		OR pg_catalog.char_length(v_display_name) NOT BETWEEN 1 AND 32
		OR p_message IS NULL
		OR pg_catalog.char_length(v_message) NOT BETWEEN 1 AND 1024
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
		v_display_name,
		v_message,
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
