-- =====================================================================
-- Fithaven — Supabase schema
-- Run this once in Supabase Dashboard → SQL Editor → New query → Run.
-- Replaces the old MySQL install.php / all.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- One row per auth user. Merges the old `users` + `user_profiles` tables.
-- Passwords live in Supabase Auth (auth.users), never here.
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text not null check (char_length(username) between 3 and 30),
  email         text not null,
  first_name    text,
  last_name     text,
  full_name     text,
  role          text not null default 'user'     check (role in ('user', 'trainer', 'admin')),
  status        text not null default 'approved' check (status in ('pending', 'approved', 'declined')),
  must_change_password boolean not null default false,
  specialty     text,
  document_path text,
  rate          text,
  weight        numeric(5, 2),
  height        numeric(5, 2),
  age           int check (age is null or age between 1 and 120),
  fitness_goal  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.profiles
  add column if not exists must_change_password boolean not null default false;
create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));

create table if not exists public.workouts (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  workout_type text not null,
  duration     int  not null check (duration > 0),
  notes        text,
  workout_date date not null default current_date,
  created_at   timestamptz not null default now()
);

create table if not exists public.goals (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  goal_title       text not null,
  goal_description text,
  target_date      date,
  achieved         boolean not null default false,
  suggested_by     uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now()
);

-- User ↔ trainer link (was `requests`). A user can have up to 3 trainers.
create table if not exists public.requests (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  trainer_id uuid not null references public.profiles (id) on delete cascade,
  status     text not null default 'accepted' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (user_id, trainer_id)
);

create table if not exists public.suggested_workouts (
  id           bigint generated always as identity primary key,
  trainer_id   uuid not null references public.profiles (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  workout      text not null,
  submitted_at timestamptz not null default now()
);

create table if not exists public.accepted_suggestions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  trainer_id  uuid references public.profiles (id) on delete set null,
  workout     text not null,
  accepted_at timestamptz not null default now()
);

create table if not exists public.testimonials (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  message      text not null check (char_length(message) between 1 and 1000),
  submitted_at timestamptz not null default now()
);

create table if not exists public.messages (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  trainer_id uuid not null references public.profiles (id) on delete cascade,
  sender     text not null check (sender in ('user', 'trainer')),
  body       text not null check (char_length(body) between 1 and 2000),
  sent_at    timestamptz not null default now()
);
create index if not exists messages_pair_idx on public.messages (user_id, trainer_id, sent_at);

-- ---------------------------------------------------------------------
-- 2. HELPER FUNCTIONS (security definer → no RLS recursion)
-- ---------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.password_change_complete()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and must_change_password = false
  );
$$;

create or replace function public.is_linked(p_user uuid, p_trainer uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.requests
    where user_id = p_user and trainer_id = p_trainer and status = 'accepted'
  );
$$;

-- ---------------------------------------------------------------------
-- 3. TRIGGERS
-- ---------------------------------------------------------------------

-- Create a profile whenever someone signs up through Supabase Auth.
-- Only 'user' and 'trainer' can be self-selected; admins are promoted by SQL.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta   jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role text  := coalesce(meta ->> 'role', 'user');
  v_first text := nullif(trim(meta ->> 'first_name'), '');
  v_last  text := nullif(trim(meta ->> 'last_name'), '');
begin
  if v_role not in ('user', 'trainer') then
    v_role := 'user';
  end if;

  insert into public.profiles (id, username, email, first_name, last_name, full_name, role, status, must_change_password, specialty)
  values (
    new.id,
    coalesce(nullif(trim(meta ->> 'username'), ''), split_part(new.email, '@', 1) || '_' || substr(new.id::text, 1, 6)),
    new.email,
    v_first,
    v_last,
    nullif(trim(concat_ws(' ', v_first, v_last)), ''),
    v_role,
    case when v_role = 'trainer' then 'pending' else 'approved' end,
    coalesce(meta ->> 'must_change_password' = 'true', false),
    nullif(trim(meta ->> 'specialty'), '')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Stop non-admins from changing their own role / status / email.
create or replace function public.protect_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.id     := old.id;
    new.role   := old.role;
    new.status := old.status;
    new.email  := old.email;
    new.must_change_password := old.must_change_password;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists protect_profile_trg on public.profiles;
create trigger protect_profile_trg
  before update on public.profiles
  for each row execute function public.protect_profile();

-- Only approved trainers can be selected, and a user may have at most 3.
create or replace function public.check_request()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = new.trainer_id and role = 'trainer' and status = 'approved'
  ) then
    raise exception 'This trainer is not available.';
  end if;

  if (select count(*) from public.requests where user_id = new.user_id and status = 'accepted') >= 3 then
    raise exception 'You can only select up to 3 trainers.';
  end if;
  return new;
end;
$$;

drop trigger if exists check_request_trg on public.requests;
create trigger check_request_trg
  before insert on public.requests
  for each row execute function public.check_request();

-- ---------------------------------------------------------------------
-- 4. RPC FUNCTIONS (called from the browser with supabase.rpc)
-- ---------------------------------------------------------------------

-- Lets people log in with a username instead of an email.
create or replace function public.get_email_for_username(p_username text)
returns text language sql stable security definer set search_path = public as $$
  select email from public.profiles where lower(username) = lower(trim(p_username)) limit 1;
$$;

create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.profiles
    where lower(username) = lower(trim(p_username))
      and id is distinct from auth.uid()
  );
$$;

-- Public testimonials with the author's username (no other profile data exposed).
create or replace function public.public_testimonials(p_limit int default 5)
returns table (id bigint, message text, submitted_at timestamptz, username text)
language sql stable security definer set search_path = public as $$
  select t.id, t.message, t.submitted_at, p.username
  from public.testimonials t
  join public.profiles p on p.id = t.user_id
  order by t.submitted_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- Admin analytics (replaces report.php).
create or replace function public.admin_report()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  result json;
begin
  if not public.is_admin() or not public.password_change_complete() then
    raise exception 'Admins only.';
  end if;

  select json_build_object(
    'roles', (select coalesce(json_agg(r), '[]'::json) from (
                select role, count(*)::int as total from public.profiles group by role order by role) r),
    'pending_trainers', (select count(*)::int from public.profiles where role = 'trainer' and status = 'pending'),
    'total_workouts', (select count(*)::int from public.workouts),
    'total_minutes', (select coalesce(sum(duration), 0)::int from public.workouts),
    'goals_completed', (select count(*)::int from public.goals where achieved),
    'goals_pending', (select count(*)::int from public.goals where not achieved),
    'suggestions_completed', (select count(*)::int from public.accepted_suggestions),
    'popular_workout', (select row_to_json(w) from (
                select workout_type, count(*)::int as total from public.workouts
                group by workout_type order by total desc limit 1) w),
    'testimonials', (select count(*)::int from public.testimonials)
  ) into result;

  return result;
end;
$$;

-- Admin delete: removes the auth account, which cascades to all their data.
create or replace function public.admin_delete_user(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() or not public.password_change_complete() then
    raise exception 'Admins only.';
  end if;
  if exists (select 1 from public.profiles where id = p_id and role = 'admin') then
    raise exception 'Admin accounts are protected.';
  end if;
  delete from auth.users where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------

alter table public.profiles             enable row level security;
alter table public.workouts             enable row level security;
alter table public.goals                enable row level security;
alter table public.requests             enable row level security;
alter table public.suggested_workouts   enable row level security;
alter table public.accepted_suggestions enable row level security;
alter table public.testimonials         enable row level security;
alter table public.messages             enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or (
    public.password_change_complete()
    and (
      public.is_admin()
      or (role = 'trainer' and status = 'approved')
      or public.is_linked(id, auth.uid())
      or public.is_linked(auth.uid(), id)
    )
  )
);
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (public.password_change_complete() and (id = auth.uid() or public.is_admin()))
  with check (public.password_change_complete() and (id = auth.uid() or public.is_admin()));

-- workouts
drop policy if exists workouts_owner on public.workouts;
create policy workouts_owner on public.workouts for all to authenticated
  using (public.password_change_complete() and user_id = auth.uid())
  with check (public.password_change_complete() and user_id = auth.uid());
drop policy if exists workouts_trainer_read on public.workouts;
create policy workouts_trainer_read on public.workouts for select to authenticated
  using (public.password_change_complete() and public.is_linked(user_id, auth.uid()));

-- goals
drop policy if exists goals_owner on public.goals;
create policy goals_owner on public.goals for all to authenticated
  using (public.password_change_complete() and user_id = auth.uid())
  with check (public.password_change_complete() and user_id = auth.uid());
drop policy if exists goals_trainer_read on public.goals;
create policy goals_trainer_read on public.goals for select to authenticated
  using (public.password_change_complete() and public.is_linked(user_id, auth.uid()));
drop policy if exists goals_trainer_suggest on public.goals;
create policy goals_trainer_suggest on public.goals for insert to authenticated
  with check (
    public.password_change_complete()
    and suggested_by = auth.uid()
    and public.is_linked(user_id, auth.uid())
  );

-- requests (user ↔ trainer links)
drop policy if exists requests_select on public.requests;
create policy requests_select on public.requests for select to authenticated
  using (
    public.password_change_complete()
    and (user_id = auth.uid() or trainer_id = auth.uid() or public.is_admin())
  );
drop policy if exists requests_insert on public.requests;
create policy requests_insert on public.requests for insert to authenticated
  with check (public.password_change_complete() and user_id = auth.uid() and status = 'accepted');
drop policy if exists requests_delete on public.requests;
create policy requests_delete on public.requests for delete to authenticated
  using (public.password_change_complete() and (user_id = auth.uid() or trainer_id = auth.uid()));

-- suggested_workouts
drop policy if exists sw_trainer on public.suggested_workouts;
create policy sw_trainer on public.suggested_workouts for all to authenticated
  using (public.password_change_complete() and trainer_id = auth.uid())
  with check (
    public.password_change_complete()
    and trainer_id = auth.uid()
    and public.is_linked(user_id, auth.uid())
  );
drop policy if exists sw_user_select on public.suggested_workouts;
create policy sw_user_select on public.suggested_workouts for select to authenticated
  using (public.password_change_complete() and user_id = auth.uid());
drop policy if exists sw_user_delete on public.suggested_workouts;
create policy sw_user_delete on public.suggested_workouts for delete to authenticated
  using (public.password_change_complete() and user_id = auth.uid());

-- accepted_suggestions
drop policy if exists accepted_owner on public.accepted_suggestions;
create policy accepted_owner on public.accepted_suggestions for all to authenticated
  using (public.password_change_complete() and user_id = auth.uid())
  with check (public.password_change_complete() and user_id = auth.uid());

-- testimonials (read publicly through public_testimonials())
drop policy if exists testimonials_insert on public.testimonials;
create policy testimonials_insert on public.testimonials for insert to authenticated
  with check (public.password_change_complete() and user_id = auth.uid());
drop policy if exists testimonials_delete on public.testimonials;
create policy testimonials_delete on public.testimonials for delete to authenticated
  using (public.password_change_complete() and (user_id = auth.uid() or public.is_admin()));

-- messages
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated
  using (public.password_change_complete() and (user_id = auth.uid() or trainer_id = auth.uid()));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (
    public.password_change_complete()
    and public.is_linked(user_id, trainer_id)
    and (
      (sender = 'user' and user_id = auth.uid())
      or (sender = 'trainer' and trainer_id = auth.uid())
    )
  );

-- ---------------------------------------------------------------------
-- 6. STORAGE — trainer qualification documents (private bucket)
--    Files are stored as  <trainer uuid>/<timestamp>_<filename>
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trainer-docs', 'trainer-docs', false, 5242880,
        array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

drop policy if exists "trainer docs insert own" on storage.objects;
create policy "trainer docs insert own" on storage.objects for insert to authenticated
  with check (
    public.password_change_complete()
    and bucket_id = 'trainer-docs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "trainer docs read own or admin" on storage.objects;
create policy "trainer docs read own or admin" on storage.objects for select to authenticated
  using (
    public.password_change_complete()
    and bucket_id = 'trainer-docs'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

-- ---------------------------------------------------------------------
-- 7. REALTIME — live chat + new suggestion alerts
-- ---------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.suggested_workouts;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------
-- 8. MAKE YOURSELF AN ADMIN (run after you sign up, with your email)
-- ---------------------------------------------------------------------
-- update public.profiles set role = 'admin', status = 'approved' where email = 'you@example.com';
