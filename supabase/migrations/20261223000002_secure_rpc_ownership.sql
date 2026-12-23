-- Restrict SECURITY DEFINER RPCs to a dedicated, non-login role.
-- Run after the tree-boundary migration.

-- 1. Create a dedicated role with no client login or RLS bypass.
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_catalog.pg_roles
		WHERE rolname = 'semechki_rpc_owner'
	) THEN
		CREATE ROLE semechki_rpc_owner
			NOLOGIN
			NOINHERIT
			NOBYPASSRLS
			NOCREATEDB
			NOCREATEROLE
			NOREPLICATION;
	END IF;
END
$$;

ALTER ROLE semechki_rpc_owner
	NOLOGIN NOINHERIT NOBYPASSRLS
	NOCREATEDB NOCREATEROLE NOREPLICATION;

-- 2. Grant only the privileges required by the RPC implementations.
GRANT USAGE ON SCHEMA public, private, extensions
	TO semechki_rpc_owner;

GRANT SELECT ON TABLE private.christmas_config
	TO semechki_rpc_owner;

GRANT SELECT, INSERT ON TABLE public.ornaments
	TO semechki_rpc_owner;

GRANT SELECT, INSERT, UPDATE ON TABLE private.submission_limits
	TO semechki_rpc_owner;

GRANT EXECUTE ON FUNCTION extensions.digest(text, text)
	TO semechki_rpc_owner;

-- 3. Add RLS policies exclusively for the RPC owner.
CREATE POLICY rpc_owner_select_ornaments
	ON public.ornaments
	FOR SELECT TO semechki_rpc_owner
	USING (true);

CREATE POLICY rpc_owner_insert_ornaments
	ON public.ornaments
	FOR INSERT TO semechki_rpc_owner
	WITH CHECK (true);

CREATE POLICY rpc_owner_select_config
	ON private.christmas_config
	FOR SELECT TO semechki_rpc_owner
	USING (true);

CREATE POLICY rpc_owner_select_submission_limits
	ON private.submission_limits
	FOR SELECT TO semechki_rpc_owner
	USING (true);

CREATE POLICY rpc_owner_insert_submission_limits
	ON private.submission_limits
	FOR INSERT TO semechki_rpc_owner
	WITH CHECK (true);

CREATE POLICY rpc_owner_update_submission_limits
	ON private.submission_limits
	FOR UPDATE TO semechki_rpc_owner
	USING (true)
	WITH CHECK (true);

-- 4. Replace submit_wish with a concurrency-safe implementation.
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
	v_ip text;
	v_ip_hash text;
	v_id uuid;
BEGIN
	-- Validate all user-controlled values before accessing the database.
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

	-- Serialize submissions so the global limit cannot be exceeded
	-- by simultaneous requests.
	PERFORM pg_catalog.pg_advisory_xact_lock(20261223, 1);

	-- Obtain the timestamp only after acquiring the lock.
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

	-- Hash the first forwarded address; never persist the raw IP.
	BEGIN
		v_ip := COALESCE(
			current_setting('request.headers', true)::jsonb
				->> 'x-forwarded-for',
			'unknown'
		);
	EXCEPTION WHEN OTHERS THEN
		v_ip := 'unknown';
	END;

	v_ip_hash := pg_catalog.encode(
		extensions.digest(
			pg_catalog.split_part(v_ip, ',', 1),
			'sha256'
		),
		'hex'
	);

	-- Atomic per-address hourly rate limit.
	INSERT INTO private.submission_limits (
		ip_hash,
		window_start,
		submission_count
	)
	VALUES (v_ip_hash, v_now, 1)
	ON CONFLICT (ip_hash) DO UPDATE
	SET
		submission_count = CASE
			WHEN private.submission_limits.window_start
				<= v_now - INTERVAL '1 hour'
			THEN 1
			ELSE private.submission_limits.submission_count + 1
		END,
		window_start = CASE
			WHEN private.submission_limits.window_start
				<= v_now - INTERVAL '1 hour'
			THEN v_now
			ELSE private.submission_limits.window_start
		END
	RETURNING submission_count INTO v_count;

	IF v_count > 5 THEN
		RAISE EXCEPTION 'Please wait before submitting another wish'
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

-- 5. Revoke PUBLIC execution and explicitly preserve intended RPC access.
REVOKE ALL ON FUNCTION public.get_tree_ornaments()
	FROM PUBLIC;

REVOKE ALL ON FUNCTION public.submit_wish(
	text, text, integer, integer, double precision, double precision
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_tree_ornaments()
	TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_wish(
	text, text, integer, integer, double precision, double precision
) TO anon, authenticated;

-- 6. Temporarily grant the migration role membership in the new owner
-- and CREATE on public, as required for ALTER FUNCTION OWNER.
GRANT CREATE ON SCHEMA public TO semechki_rpc_owner;
GRANT semechki_rpc_owner TO postgres;

ALTER FUNCTION public.get_tree_ornaments()
	OWNER TO semechki_rpc_owner;

ALTER FUNCTION public.submit_wish(
	text, text, integer, integer, double precision, double precision
) OWNER TO semechki_rpc_owner;

-- 7. Remove the temporary ownership-transfer privileges.
REVOKE semechki_rpc_owner FROM postgres;
REVOKE CREATE ON SCHEMA public FROM semechki_rpc_owner;
