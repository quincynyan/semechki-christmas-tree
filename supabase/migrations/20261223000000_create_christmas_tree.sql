create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

create table if not exists private.christmas_config (
	id boolean primary key default true,
	reveal_at timestamptz not null,
	max_submissions integer not null default 200,
	constraint christmas_config_singleton check (id)
);

insert into private.christmas_config (id, reveal_at, max_submissions)
values (true, timestamptz '2026-12-25 09:00:00+01:00', 200)
on conflict (id) do nothing;

create table if not exists public.ornaments (
	id uuid primary key default pg_catalog.gen_random_uuid(),
	author text not null,
	message text not null,
	sprite_col smallint not null,
	sprite_row smallint not null,
	position_x double precision not null,
	position_y double precision not null,
	created_at timestamptz not null default clock_timestamp(),
	constraint ornament_author_length check (char_length(author) between 1 and 32),
	constraint ornament_message_length check (char_length(message) between 1 and 1024),
	constraint ornament_sprite_col check (sprite_col between 0 and 6),
	constraint ornament_sprite_row check (sprite_row between 0 and 3),
	constraint ornament_position_x check (position_x between 0.1 and 0.9),
	constraint ornament_position_y check (position_y between 0.08 and 0.91)
);

create table if not exists private.submission_limits (
	ip_hash text not null,
	window_start timestamptz not null,
	submission_count integer not null,
	primary key (ip_hash)
);

alter table public.ornaments enable row level security;
alter table private.christmas_config enable row level security;
alter table private.submission_limits enable row level security;

revoke all on table public.ornaments from anon, authenticated;
revoke all on table private.christmas_config from anon, authenticated;
revoke all on table private.submission_limits from anon, authenticated;

create or replace function public.get_tree_ornaments()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_now timestamptz := clock_timestamp();
	v_reveal timestamptz;
	v_revealed boolean;
	v_ornaments jsonb;
begin
	select reveal_at into v_reveal
	from private.christmas_config
	where id = true;

	v_reveal := coalesce(v_reveal, timestamptz '2026-12-25 09:00:00+01:00');
	v_revealed := v_now >= v_reveal;

	if v_revealed then
		select coalesce(jsonb_agg(jsonb_build_object(
			'id', id,
			'sprite_col', sprite_col,
			'sprite_row', sprite_row,
			'position_x', position_x,
			'position_y', position_y,
			'author', author,
			'message', message,
			'created_at', created_at
		) order by created_at), '[]'::jsonb)
		into v_ornaments
		from public.ornaments;
	else
		select coalesce(jsonb_agg(jsonb_build_object(
			'id', id,
			'sprite_col', sprite_col,
			'sprite_row', sprite_row,
			'position_x', position_x,
			'position_y', position_y
		) order by id), '[]'::jsonb)
		into v_ornaments
		from public.ornaments;
	end if;

	return jsonb_build_object(
		'server_time', v_now,
		'revealed', v_revealed,
		'reveal_at', v_reveal,
		'submissions_open', not v_revealed,
		'ornaments', v_ornaments
	);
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
	or p_position_x is null or p_position_x <> p_position_x
	or p_position_y is null or p_position_y <> p_position_y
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

revoke all on function public.get_tree_ornaments() from public;
revoke all on function public.submit_wish(text, text, integer, integer, double precision, double precision) from public;
grant execute on function public.get_tree_ornaments() to anon, authenticated;
grant execute on function public.submit_wish(text, text, integer, integer, double precision, double precision) to anon, authenticated;

grant usage on schema public to anon, authenticated;
