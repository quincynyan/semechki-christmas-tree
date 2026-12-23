do $$
begin
	if not exists (
		select 1
		from pg_constraint
		where conrelid = 'public.ornaments'::regclass
		and conname = 'ornament_position_inside_tree'
	) then
		alter table public.ornaments
		add constraint ornament_position_inside_tree check (
			position_x >= 0.5 - (0.10 + ((position_y - 0.08) / 0.83) * 0.39)
			and
			position_x <= 0.5 + (0.10 + ((position_y - 0.08) / 0.83) * 0.39)
		);
	end if;
end;
$$;

create or replace function public.submit_wish(
	p_display_name text,
	p_message text,
	p_sprite_col integer,
	p_sprite_row integer,
	p_position_x double precision,
	p_position_y double precision
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_now timestamptz := clock_timestamp();
	v_reveal timestamptz;
	v_max integer;
	v_count integer;
	v_ip text;
	v_ip_hash text;
	v_id uuid;
begin
	if p_display_name is null or char_length(btrim(p_display_name)) between 1 and 32 is false
	or p_message is null or char_length(btrim(p_message)) between 1 and 1024 is false
	or p_sprite_col is null or p_sprite_col not between 0 and 6
	or p_sprite_row is null or p_sprite_row not between 0 and 3
	or p_position_x is null
	or p_position_y is null
	or abs(p_position_x) = 'Infinity'::double precision
	or abs(p_position_y) = 'Infinity'::double precision
	or p_position_x not between 0.1 and 0.9
	or p_position_y not between 0.08 and 0.91
	or p_position_x < 0.5 - (0.10 + ((p_position_y - 0.08) / 0.83) * 0.39)
	or p_position_x > 0.5 + (0.10 + ((p_position_y - 0.08) / 0.83) * 0.39) then
		raise exception 'Invalid wish payload' using errcode = '22023';
	end if;

	select reveal_at, max_submissions
	into v_reveal, v_max
	from private.christmas_config
	where id = true;

	v_reveal := coalesce(v_reveal, timestamptz '2026-12-25 09:00:00+01:00');
	v_max := coalesce(v_max, 200);
	if v_now >= v_reveal then
		raise exception 'Submissions are closed' using errcode = '22023';
	end if;

	select count(*) into v_count from public.ornaments;
	if v_count >= v_max then
		raise exception 'The tree has reached its submission limit' using errcode = '22023';
	end if;

	begin
		v_ip := coalesce(current_setting('request.headers', true)::jsonb->>'x-forwarded-for', 'unknown');
	exception when others then
		v_ip := 'unknown';
	end;
	v_ip_hash := encode(extensions.digest(split_part(v_ip, ',', 1), 'sha256'), 'hex');

	insert into private.submission_limits (ip_hash, window_start, submission_count)
	values (v_ip_hash, v_now, 1)
	on conflict (ip_hash) do update
	set submission_count = case
			when private.submission_limits.window_start <= v_now - interval '1 hour' then 1
			else private.submission_limits.submission_count + 1
		end,
		window_start = case
			when private.submission_limits.window_start <= v_now - interval '1 hour' then v_now
			else private.submission_limits.window_start
		end
	returning submission_count into v_count;

	if v_count > 5 then
		raise exception 'Please wait before submitting another wish' using errcode = '22023';
	end if;

	insert into public.ornaments (
		author, message, sprite_col, sprite_row, position_x, position_y
	) values (
		btrim(p_display_name), btrim(p_message), p_sprite_col, p_sprite_row, p_position_x, p_position_y
	)
	returning id into v_id;

	return jsonb_build_object('id', v_id);
end;
$$;
