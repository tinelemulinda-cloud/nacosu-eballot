// The whole database, including the election rules.
// Rules that must never be broken (one vote each, no reopening, keyholder approval)
// live here as database functions, so each one either happens completely or not at all.
// Safe to run more than once.
export const VERSION = 12;
export const SCHEMA = String.raw`
create table if not exists admins (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  pass text,
  is_owner boolean not null default false,
  invite_hash text,
  invite_expires timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists one_owner on admins (is_owner) where is_owner;

create table if not exists elections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  institution text not null,
  title text not null,
  is_test boolean not null,
  quorum int not null default 2 check (quorum between 2 and 5),
  status text not null default 'draft' check (status in ('draft','open','closed','published')),
  closes_at timestamptz not null,
  opened_at timestamptz,
  ended_at timestamptz,
  published_at timestamptz,
  results jsonb,
  fingerprint text,
  created_at timestamptz not null default now()
);
create table if not exists members (
  election_id uuid not null references elections on delete cascade,
  admin_id uuid not null references admins,
  primary key (election_id, admin_id)
);
create table if not exists positions (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references elections on delete cascade,
  ord int not null,
  title text not null,
  seats int not null default 1 check (seats between 1 and 20),
  only_group text -- a group, or "group / subgroup", e.g. "Southern" or "Southern / Choma"
);
create table if not exists candidates (
  id uuid primary key default gen_random_uuid(),
  position_id uuid not null references positions on delete cascade,
  ord int not null,
  name text not null,
  detail text not null default ''
);
create table if not exists voters (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references elections on delete cascade,
  student_no text not null,
  name text not null,
  group_name text not null default 'General',
  subgroup text not null default '',
  email text,
  has_voted boolean not null default false,
  unique (election_id, student_no)
);
drop table if exists otps; -- short-lived codes only
create table if not exists codes (
  voter_id uuid not null references voters on delete cascade,
  purpose text not null check (purpose in ('vote','sign')),
  hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  primary key (voter_id, purpose)
);
-- Ballots and receipts hold no voter, no time and no link to each other.
create table if not exists ballots (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references elections on delete cascade,
  choices jsonb not null
);
create index if not exists ballots_election on ballots (election_id);
create table if not exists receipts (
  election_id uuid not null references elections on delete cascade,
  code text not null,
  primary key (election_id, code)
);
create table if not exists approvals (
  election_id uuid not null references elections on delete cascade,
  action text not null,
  admin_id uuid not null references admins,
  at timestamptz not null default now(),
  primary key (election_id, action, admin_id)
);
create table if not exists audit (
  id bigserial primary key,
  election_id uuid not null references elections on delete cascade,
  at timestamptz not null default now(),
  actor text not null,
  message text not null,
  hash text not null
);
create index if not exists audit_election on audit (election_id, id);
create table if not exists rate_limits (
  key text primary key,
  started timestamptz not null,
  n int not null
);

-- Everything the full system adds to the voting core. Safe on a database that already has the core.
create sequence if not exists ussd_seq start 101;
alter table elections add column if not exists kind text not null default 'union';
alter table elections add column if not exists union_name text not null default '';
alter table elections add column if not exists logo text;
alter table elections add column if not exists listed boolean not null default false;
alter table elections add column if not exists noms_open boolean not null default false;
alter table elections add column if not exists petition_days int not null default 3;
alter table elections add column if not exists pay_info text not null default '';
alter table elections add column if not exists fee_serial int not null default 0;
alter table elections add column if not exists acc_serials jsonb not null default '{}';
alter table elections add column if not exists ballot_serial int not null default 0;
alter table elections add column if not exists ussd_code int not null default nextval('ussd_seq');
alter table positions add column if not exists fee int not null default 0;
alter table positions add column if not exists need_support int not null default 0;
alter table positions add column if not exists min_year int not null default 0;
alter table positions add column if not exists active boolean not null default true;
alter table voters add column if not exists year int not null default 0;
alter table voters add column if not exists union_name text not null default '';
alter table voters add column if not exists ussd_pin text;
alter table voters add column if not exists nom_pin text; -- chosen by the student, for nominations only, never for voting
alter table voters add column if not exists paper boolean not null default false;

create table if not exists nominations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  election_id uuid not null references elections on delete cascade,
  position_id uuid not null references positions,
  voter_id uuid not null references voters,
  manifesto text not null default '',
  due int not null,
  claim jsonb,
  status text not null default 'collecting' check (status in ('collecting','submitted','approved','rejected','withdrawn')),
  reason text not null default '',
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  decided_at timestamptz
);
alter table nominations add column if not exists photo text;
alter table nominations add column if not exists about text not null default '';
alter table admins add column if not exists reset_hash text;
alter table admins add column if not exists reset_expires timestamptz;
alter table nominations add column if not exists pic text; -- changes whenever the photo does
create unique index if not exists one_open_nomination on nominations (voter_id) where status in ('collecting','submitted','approved');
create index if not exists nominations_election on nominations (election_id);
alter table candidates add column if not exists nom_id uuid references nominations;
create table if not exists supporters (
  nom_id uuid not null references nominations on delete cascade,
  voter_id uuid not null references voters on delete cascade,
  at timestamptz not null default now(),
  primary key (nom_id, voter_id)
);
create table if not exists payments (
  nom_id uuid primary key references nominations,
  election_id uuid not null references elections on delete cascade,
  receipt_no text not null,
  amount int not null,
  method text not null,
  reference text not null,
  payer_end text not null default '',
  practice boolean not null,
  confirmed_by text not null,
  at timestamptz not null default now(),
  unique (election_id, receipt_no)
);
-- Mobile money requests sent to candidates' phones. A payment counts only once it is in "payments".
alter table elections add column if not exists pay_online boolean not null default false;
create table if not exists deposits (
  id uuid primary key,
  nom_id uuid not null references nominations on delete cascade,
  election_id uuid not null references elections on delete cascade,
  amount int not null,
  method text not null,
  payer_end text not null,
  live boolean not null,
  status text not null default 'pending' check (status in ('pending','completed','failed','review','handled')),
  reason text not null default '',
  txid text not null default '',
  created_at timestamptz not null default now(),
  checked_at timestamptz
);
create unique index if not exists one_pending_deposit on deposits (nom_id) where status = 'pending';
-- Which payment company. MoneyWise payments are a "payment link" (ext_id) with a checkout page (ext_url).
alter table deposits add column if not exists provider text not null default 'pawapay';
alter table deposits add column if not exists ext_id text;
alter table deposits add column if not exists ext_url text;
create unique index if not exists deposits_ext on deposits (ext_id) where ext_id is not null;
create index if not exists deposits_election on deposits (election_id, status);
create table if not exists petitions (
  id uuid primary key default gen_random_uuid(),
  nom_id uuid not null references nominations on delete cascade,
  voter_id uuid not null references voters on delete cascade,
  grounds text not null,
  at timestamptz not null default now(),
  outcome text check (outcome in ('upheld','dismissed')),
  note text not null default '',
  unique (nom_id, voter_id)
);
create table if not exists accreditations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  election_id uuid not null references elections on delete cascade,
  cat text not null,
  name text not null,
  org text not null,
  id_type text not null,
  id_no text not null,
  phone text not null,
  photo text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','revoked')),
  acc_no text,
  ver text unique,
  valid_until timestamptz,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists one_accreditation on accreditations (election_id, id_no) where status in ('pending','approved');
create unique index if not exists acc_number on accreditations (election_id, acc_no) where acc_no is not null;

-- Count one attempt; true while still under the limit.
create or replace function hit(p_key text, p_limit int, p_seconds int) returns boolean language plpgsql as $$
declare c int;
begin
  insert into rate_limits as r values (p_key, now(), 1)
  on conflict (key) do update set
    n = case when r.started < now() - make_interval(secs => p_seconds) then 1 else r.n + 1 end,
    started = case when r.started < now() - make_interval(secs => p_seconds) then now() else r.started end
  returning n into c;
  return c <= p_limit;
end $$;

-- Each entry is chained to the one before it, so a changed or deleted entry shows.
create or replace function add_log(p_election uuid, p_actor text, p_message text) returns void language plpgsql as $$
declare prev text; t timestamptz := clock_timestamp();
begin
  perform pg_advisory_xact_lock(hashtext(p_election::text));
  select hash into prev from audit where election_id = p_election order by id desc limit 1;
  insert into audit (election_id, at, actor, message, hash) values (p_election, t, p_actor, p_message,
    encode(sha256(convert_to(coalesce(prev,'') || '|' || extract(epoch from t)::text || '|' || p_actor || '|' || p_message, 'UTF8')), 'hex'));
end $$;

create or replace function log_intact(p_election uuid) returns boolean language sql stable as $$
  select coalesce(bool_and(hash = encode(sha256(convert_to(coalesce(prev,'') || '|' || extract(epoch from at)::text || '|' || actor || '|' || message, 'UTF8')), 'hex')), true)
  from (select *, lag(hash) over (order by id) prev from audit where election_id = p_election) x
$$;

-- Every change to the set-up. Only while in draft, only by a commission member.
-- Any change cancels approvals already given to open, so nobody approves one ballot and gets another.
create or replace function save_setup(p_election uuid, p_admin uuid, p_kind text, p_data jsonb) returns jsonb language plpgsql as $$
declare e elections; who text; pos jsonb; pid uuid; i int := 0; n int := 0;
begin
  select * into e from elections where id = p_election for update;
  if not found then raise exception 'RULE:Election not found.'; end if;
  select a.name into who from admins a where a.id = p_admin and
    (exists (select 1 from members m where m.election_id = e.id and m.admin_id = a.id) or (p_kind = 'member' and a.is_owner));
  if who is null then raise exception 'RULE:You are not on this commission.'; end if;
  if e.status <> 'draft' then raise exception 'RULE:Voting has opened, so the set-up is locked.'; end if;
  delete from approvals where election_id = e.id;

  if p_kind = 'settings' then
    update elections set closes_at = (p_data->>'closes_at')::timestamptz, quorum = (p_data->>'quorum')::int where id = e.id;
    perform add_log(e.id, who, 'Settings saved: closes ' || to_char((p_data->>'closes_at')::timestamptz at time zone 'Africa/Lusaka', 'YYYY-MM-DD HH24:MI') || ', ' || (p_data->>'quorum') || ' approvals needed');
  elsif p_kind = 'details' then
    update elections set union_name = p_data->>'union_name', pay_info = p_data->>'pay_info', petition_days = (p_data->>'petition_days')::int,
      logo = case when p_data ? 'logo' then p_data->>'logo' else logo end where id = e.id;
    perform add_log(e.id, who, 'Union details saved: ' || (p_data->>'union_name') || ', petitions within ' || (p_data->>'petition_days') || ' days');
  elsif p_kind = 'stage' then
    update elections set listed = (p_data->>'listed')::boolean, noms_open = (p_data->>'noms_open')::boolean and (p_data->>'listed')::boolean where id = e.id returning * into e;
    if e.noms_open and not exists (select 1 from positions where election_id = e.id) then raise exception 'RULE:Add the posts before opening nominations.'; end if;
    if e.noms_open and not exists (select 1 from voters where election_id = e.id) then raise exception 'RULE:Add the voters'' register before opening nominations.'; end if;
    perform add_log(e.id, who, case when e.noms_open then 'Nominations opened' when e.listed then 'Shown to students, nominations closed' else 'Hidden from students' end);
  elsif p_kind in ('ballot','posts') then
    if exists (select 1 from nominations where election_id = e.id) then raise exception 'RULE:Nominations have been filed, so the posts cannot be replaced.'; end if;
    delete from positions where election_id = e.id;
    for pos in select * from jsonb_array_elements(p_data) loop
      i := i + 1;
      insert into positions (election_id, ord, title, seats, only_group, fee, need_support, min_year) values (e.id, i, pos->>'title', (pos->>'seats')::int, nullif(pos->>'only_group',''),
        coalesce((pos->>'fee')::int, 0), coalesce((pos->>'need_support')::int, 0), coalesce((pos->>'min_year')::int, 0)) returning id into pid;
      insert into candidates (position_id, ord, name, detail)
        select pid, c.o, c.v->>'name', coalesce(c.v->>'detail','') from jsonb_array_elements(coalesce(pos->'candidates','[]'::jsonb)) with ordinality c(v, o);
    end loop;
    perform add_log(e.id, who, case when p_kind = 'ballot' then 'Ballot saved: ' else 'Posts saved: ' end || i || ' positions');
  elsif p_kind = 'rules' then
    update positions p set fee = (v->>'fee')::int, need_support = (v->>'need_support')::int, min_year = (v->>'min_year')::int
      from jsonb_array_elements(p_data) v where p.id = (v->>'id')::uuid and p.election_id = e.id;
    get diagnostics n = row_count;
    perform add_log(e.id, who, 'Nomination rules saved for ' || n || ' posts');
  elsif p_kind = 'build' then
    if not exists (select 1 from nominations where election_id = e.id and status = 'approved') then raise exception 'RULE:No candidate has been declared duly nominated yet.'; end if;
    delete from candidates c using positions p where c.position_id = p.id and p.election_id = e.id;
    insert into candidates (position_id, ord, name, detail, nom_id)
      select m.position_id, row_number() over (partition by m.position_id order by v.name, m.id), v.name,
        coalesce(nullif(v.union_name,''), v.group_name || case when v.year > 0 then ', year ' || v.year else '' end), m.id
      from nominations m join voters v on v.id = m.voter_id where m.election_id = e.id and m.status = 'approved';
    update positions p set active = exists (select 1 from candidates c where c.position_id = p.id) where p.election_id = e.id;
    update elections set noms_open = false where id = e.id;
    select count(*) into n from positions where election_id = e.id and active;
    select count(*) into i from positions where election_id = e.id and not active;
    perform add_log(e.id, who, 'Ballot built from nominations: ' || n || ' posts, ' || i || ' with no nominee. Nominations closed');
  elsif p_kind = 'voters' then
    insert into voters (election_id, student_no, name, group_name, subgroup, email, year, union_name)
      select e.id, v->>'student_no', v->>'name', v->>'group', v->>'subgroup', nullif(v->>'email',''), coalesce((v->>'year')::int, 0), coalesce(v->>'union','') from jsonb_array_elements(p_data) v
    on conflict (election_id, student_no) do update set name = excluded.name, group_name = excluded.group_name, subgroup = excluded.subgroup, email = excluded.email, year = excluded.year, union_name = excluded.union_name;
    get diagnostics n = row_count;
    perform add_log(e.id, who, 'Register: ' || n || ' voters added or updated');
  elsif p_kind = 'remove_voter' then
    if exists (select 1 from nominations m join voters v on v.id = m.voter_id where v.election_id = e.id and v.student_no = p_data->>'student_no') then raise exception 'RULE:This student has filed a nomination, so they cannot be removed.'; end if;
    delete from voters where election_id = e.id and student_no = p_data->>'student_no';
    get diagnostics n = row_count;
    if n = 0 then raise exception 'RULE:That number is not on the register.'; end if;
    perform add_log(e.id, who, 'Register: removed ' || (p_data->>'student_no'));
  elsif p_kind = 'clear_voters' then
    if exists (select 1 from nominations where election_id = e.id) then raise exception 'RULE:Nominations have been filed, so the register cannot be cleared.'; end if;
    delete from voters where election_id = e.id;
    get diagnostics n = row_count;
    perform add_log(e.id, who, 'Register cleared: ' || n || ' voters removed');
  elsif p_kind = 'member' then
    insert into admins (email, name) values (p_data->>'email', p_data->>'name') on conflict (email) do nothing;
    select id into pid from admins where email = p_data->>'email';
    update admins set invite_hash = p_data->>'invite_hash', invite_expires = now() + interval '7 days' where id = pid and pass is null;
    get diagnostics n = row_count;
    insert into members values (e.id, pid) on conflict do nothing;
    perform add_log(e.id, who, 'Commission member added: ' || (p_data->>'email'));
  else raise exception 'RULE:Unknown change.';
  end if;
  return jsonb_build_object('n', n);
end $$;

-- Cast one ballot. The election row is share-locked, so no vote can slip in during closing.
create or replace function cast_vote(p_voter uuid, p_choices jsonb, p_receipt text) returns void language plpgsql as $$
declare v voters; e elections; p record; c jsonb; n int := 0;
begin
  select * into v from voters where id = p_voter;
  if not found then raise exception 'RULE:You are not on the register.'; end if;
  if v.paper then raise exception 'RULE:You were given a paper ballot, so you cannot vote online.'; end if;
  select * into e from elections where id = v.election_id for share;
  if e.status <> 'open' or now() >= e.closes_at then raise exception 'RULE:Voting is closed.'; end if;
  for p in select * from positions where election_id = e.id and active and (only_group is null or only_group in (v.group_name, v.group_name || ' / ' || v.subgroup)) loop
    if not p_choices ? p.id::text then raise exception 'RULE:Choose a candidate or abstain for %.', p.title; end if;
    c := p_choices->(p.id::text); -- a list of candidates; an empty list means abstain
    if jsonb_typeof(c) <> 'array' then raise exception 'RULE:That ballot is not valid.'; end if;
    if jsonb_array_length(c) > p.seats then raise exception 'RULE:Too many choices for %.', p.title; end if;
    if jsonb_array_length(c) <> (select count(*) from candidates where position_id = p.id and c ? id::text) then
      raise exception 'RULE:That is not a candidate for %.', p.title; end if;
    n := n + 1;
  end loop;
  if n <> (select count(*) from jsonb_object_keys(p_choices)) then raise exception 'RULE:This ballot has a position you cannot vote for.'; end if;
  update voters set has_voted = true, ussd_pin = null where id = v.id and not has_voted and not paper;
  if not found then raise exception 'RULE:You have already voted.'; end if;
  insert into ballots (election_id, choices) values (e.id, p_choices);
  insert into receipts values (e.id, p_receipt);
end $$;

create or replace function count_results(p_election uuid) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', p.title, 'seats', p.seats, 'only_group', p.only_group,
    'abstain', (select count(*) from ballots b where b.election_id = p_election and b.choices->(p.id::text) = '[]'::jsonb),
    'candidates', (select jsonb_agg(jsonb_build_object('name', c.name, 'detail', c.detail, 'votes',
        (select count(*) from ballots b where b.election_id = p_election and b.choices->(p.id::text) ? c.id::text)) order by c.ord)
      from candidates c where c.position_id = p.id)) order by p.ord), '[]'::jsonb)
  from positions p where p.election_id = p_election and p.active
$$;

-- Keyholder approval. The step happens only when enough different members approve within one hour.
-- Steps go one way: draft, open, closed, published. There is no reopening.
create or replace function approve(p_election uuid, p_admin uuid, p_action text, p_mail boolean) returns jsonb language plpgsql as $$
declare e elections; who text; n int; problem text; arr jsonb[]; codes text[]; res jsonb; fp text;
begin
  select * into e from elections where id = p_election for update;
  if not found then raise exception 'RULE:Election not found.'; end if;
  select a.name into who from admins a join members m on m.admin_id = a.id where a.id = p_admin and m.election_id = e.id;
  if who is null then raise exception 'RULE:Only commission members can approve this.'; end if;

  if p_action = 'open' then
    if e.status <> 'draft' then raise exception 'RULE:Voting has already opened.'; end if;
    select case
      when e.closes_at <= now() then 'Set a closing time in the future.'
      when not exists (select 1 from positions where election_id = e.id and active) then 'Add the ballot first.'
      when exists (select 1 from nominations m where m.election_id = e.id and m.status = 'approved' and not exists (select 1 from candidates c where c.nom_id = m.id)) then 'Build the ballot from the approved nominations first.'
      when exists (select 1 from nominations where election_id = e.id and status = 'submitted') then 'Decide every submitted nomination first.'
      when exists (select 1 from petitions t join nominations m on m.id = t.nom_id where m.election_id = e.id and m.status = 'approved' and t.outcome is null) then 'Decide every petition first.'
      when exists (select 1 from positions p where p.election_id = e.id and p.active and not exists (select 1 from candidates c where c.position_id = p.id)) then 'Every position needs a candidate.'
      when not exists (select 1 from voters where election_id = e.id) then 'Add the voters'' register first.'
      when exists (select 1 from positions p where p.election_id = e.id and p.active and p.only_group is not null and not exists (select 1 from voters v where v.election_id = e.id and p.only_group in (v.group_name, v.group_name || ' / ' || v.subgroup))) then 'A position is limited to a group with no voters. Check the spelling.'
      when (select count(*) from members m join admins a on a.id = m.admin_id where m.election_id = e.id and a.pass is not null) < e.quorum then 'Not enough commission members have accepted their invitations.'
      when not e.is_test and exists (select 1 from nominations where election_id = e.id and status = 'approved' and decided_at + make_interval(days => e.petition_days) > now()) then 'The petition period is still running for a candidate.'
      when not e.is_test and not p_mail then 'Email is not set up, so voters could not get their codes.'
    end into problem;
    if problem is not null then raise exception 'RULE:%', problem; end if;
  elsif p_action = 'extend' then
    if e.status <> 'open' or now() >= e.closes_at then raise exception 'RULE:Voting time can only be extended while voting is open.'; end if;
  elsif p_action = 'close' then
    if e.status <> 'open' then raise exception 'RULE:Voting is not open.'; end if;
  elsif p_action = 'publish' then
    if e.status <> 'closed' then raise exception 'RULE:Close and seal the vote first.'; end if;
  else raise exception 'RULE:Unknown step.';
  end if;

  delete from approvals where election_id = e.id and at < now() - interval '1 hour';
  insert into approvals (election_id, action, admin_id) values (e.id, p_action, p_admin) on conflict do nothing;
  if found then perform add_log(e.id, who, 'Approved: ' || p_action); end if;
  select count(*) into n from approvals where election_id = e.id and action = p_action;
  if n < e.quorum then return jsonb_build_object('done', false, 'have', n, 'need', e.quorum); end if;

  delete from approvals where election_id = e.id and action = p_action;
  if p_action = 'open' then
    update elections set status = 'open', opened_at = now(), listed = true, noms_open = false where id = e.id;
    perform add_log(e.id, 'System', 'Voting opened. Register: ' || (select count(*) from voters where election_id = e.id) || ' voters');
  elsif p_action = 'extend' then
    update elections set closes_at = closes_at + interval '1 hour' where id = e.id;
    perform add_log(e.id, 'System', 'Voting extended by one hour');
  elsif p_action = 'close' then
    update elections set status = 'closed', ended_at = least(now(), closes_at) where id = e.id;
    -- Rewrite ballots and receipts in random order, so storage order says nothing about who voted when.
    select array_agg(choices order by random()) into arr from ballots where election_id = e.id;
    delete from ballots where election_id = e.id;
    insert into ballots (election_id, choices) select e.id, x from unnest(arr) x;
    select array_agg(code order by random()) into codes from receipts where election_id = e.id;
    delete from receipts where election_id = e.id;
    insert into receipts select e.id, x from unnest(codes) x;
    delete from codes where voter_id in (select id from voters where election_id = e.id);
    update voters set ussd_pin = null where election_id = e.id;
    perform add_log(e.id, 'System', 'Voting closed and sealed. Ballots: ' || coalesce(array_length(arr, 1), 0));
  elsif p_action = 'publish' then
    res := count_results(e.id);
    select encode(sha256(convert_to(res::text || '|' || coalesce(string_agg(code, ',' order by code collate "C"), ''), 'UTF8')), 'hex') into fp from receipts where election_id = e.id;
    update elections set status = 'published', published_at = now(), results = res, fingerprint = fp where id = e.id;
    perform add_log(e.id, 'System', 'Results published. Fingerprint ' || fp);
  end if;
  return jsonb_build_object('done', true);
end $$;

-- Which posts a voter may stand for, support and vote for.
create or replace function in_scope(p_group text, v voters) returns boolean language sql immutable as $$
  select p_group is null or p_group in (v.group_name, v.group_name || ' / ' || v.subgroup)
$$;

-- Own union signed, and how many other supporters or unions.
create or replace function support_of(p_nom uuid, out own boolean, out n int) language sql stable as $$
  select case when e.kind = 'council' then exists (select 1 from supporters s join voters x on x.id = s.voter_id where s.nom_id = m.id and x.union_name = v.union_name) else true end,
    (select case when e.kind = 'council' then count(distinct x.union_name) filter (where x.union_name <> v.union_name) else count(*) end from supporters s join voters x on x.id = s.voter_id where s.nom_id = m.id)::int
  from nominations m join voters v on v.id = m.voter_id join elections e on e.id = m.election_id where m.id = p_nom
$$;

create or replace function file_nom(p_voter uuid, p_position uuid, p_manifesto text, p_code text) returns uuid language plpgsql as $$
declare v voters; e elections; p positions; nid uuid;
begin
  select * into v from voters where id = p_voter;
  select * into e from elections where id = v.election_id for share;
  if e.status <> 'draft' or not e.noms_open then raise exception 'RULE:Nominations are not open.'; end if;
  select * into p from positions where id = p_position and election_id = e.id;
  if not found or not in_scope(p.only_group, v) then raise exception 'RULE:You cannot stand for that post.'; end if;
  if v.year < p.min_year then raise exception 'RULE:Not eligible: % needs at least year % of study. The register shows year %.', p.title, p.min_year, v.year; end if;
  if exists (select 1 from nominations where voter_id = v.id and status in ('collecting','submitted','approved')) then raise exception 'RULE:You already have a nomination open.'; end if;
  insert into nominations (code, election_id, position_id, voter_id, manifesto, due) values (p_code, e.id, p.id, v.id, p_manifesto, p.fee) returning id into nid;
  perform add_log(e.id, v.name, 'Nomination opened for ' || p.title || ' (' || p_code || ')');
  return nid;
end $$;

create or replace function sign_nom(p_voter uuid, p_code text) returns void language plpgsql as $$
declare v voters; m nominations; e elections; p positions; c voters;
begin
  select * into v from voters where id = p_voter;
  select * into m from nominations where code = p_code and election_id = v.election_id for update;
  if not found or m.status <> 'collecting' then raise exception 'RULE:No nomination with that code is collecting supporters.'; end if;
  select * into e from elections where id = m.election_id;
  if e.status <> 'draft' or not e.noms_open then raise exception 'RULE:Nominations are not open.'; end if;
  if m.voter_id = v.id then raise exception 'RULE:A candidate cannot sign their own nomination.'; end if;
  select * into p from positions where id = m.position_id;
  if not in_scope(p.only_group, v) then raise exception 'RULE:Only % can support this candidate.', p.only_group; end if;
  if e.kind = 'council' and exists (select 1 from supporters s join voters x on x.id = s.voter_id where s.nom_id = m.id and x.union_name = v.union_name) then
    raise exception 'RULE:Your union has already endorsed this candidate.'; end if;
  insert into supporters (nom_id, voter_id) values (m.id, v.id) on conflict do nothing;
  if not found then raise exception 'RULE:You have already signed for this candidate.'; end if;
end $$;

-- A fee is confirmed once, gets the next receipt number, and is never edited.
create or replace function confirm_fee(p_nom uuid, p_admin uuid) returns text language plpgsql as $$
declare m nominations; e elections; who text := 'Practice payment'; no text;
begin
  select * into m from nominations where id = p_nom for update;
  select * into e from elections where id = m.election_id for update;
  if p_admin is not null then
    select a.name into who from admins a join members x on x.admin_id = a.id where a.id = p_admin and x.election_id = e.id;
    if who is null then raise exception 'RULE:Only commission members can confirm payments.'; end if;
  elsif not e.is_test then raise exception 'RULE:The commission must confirm this payment.'; end if;
  if m.status not in ('collecting','submitted') then raise exception 'RULE:This nomination is already decided.'; end if;
  if m.due = 0 then raise exception 'RULE:This post has no fee.'; end if;
  if m.claim is null then raise exception 'RULE:The candidate has not entered their payment details.'; end if;
  if exists (select 1 from payments where nom_id = m.id) then raise exception 'RULE:This fee is already paid.'; end if;
  if not e.is_test and exists (select 1 from payments where election_id = e.id and lower(reference) = lower(m.claim->>'reference')) then raise exception 'RULE:That transaction reference was already used for another candidate.'; end if;
  update elections set fee_serial = fee_serial + 1 where id = e.id returning * into e;
  no := coalesce(nullif(e.union_name,''), 'EB') || '/NF/' || to_char(now() at time zone 'Africa/Lusaka', 'YYYY') || '/' || lpad(e.fee_serial::text, 4, '0');
  insert into payments (nom_id, election_id, receipt_no, amount, method, reference, payer_end, practice, confirmed_by)
    values (m.id, e.id, no, m.due, m.claim->>'method', m.claim->>'reference', coalesce(m.claim->>'payer_end',''), e.is_test, who);
  perform add_log(e.id, who, 'Nomination fee K' || m.due || ' confirmed for ' || m.code || ', receipt ' || no);
  return no;
end $$;

create or replace function open_deposit(p_id uuid, p_nom uuid, p_method text, p_end text, p_live boolean, p_mode text) returns void language plpgsql as $$
declare m nominations; e elections;
begin
  select * into m from nominations where id = p_nom for update;
  select * into e from elections where id = m.election_id;
  if e.is_test = p_live or (p_live and not e.pay_online) then raise exception 'RULE:Online payment is not available for this election.'; end if;
  if m.status <> 'collecting' or e.status <> 'draft' then raise exception 'RULE:This nomination can no longer be paid for.'; end if;
  if m.due = 0 or exists (select 1 from payments where nom_id = m.id) then raise exception 'RULE:There is no fee to pay.'; end if;
  if m.claim is not null then raise exception 'RULE:The commission is already checking a payment for you.'; end if;
  if exists (select 1 from deposits where nom_id = m.id and status = 'review') then raise exception 'RULE:The commission is already checking a payment for you.'; end if;
  if exists (select 1 from deposits where nom_id = m.id and status = 'pending') then raise exception 'RULE:A payment request is already waiting on a phone. Approve it, or wait for it to expire.'; end if;
  insert into deposits (id, nom_id, election_id, amount, method, payer_end, live) values (p_id, m.id, e.id, m.due, p_method, p_end, p_live);
end $$;

create or replace function fail_deposit(p_id uuid, p_reason text) returns void language sql as $$
  update deposits set status = 'failed', reason = p_reason where id = p_id and status = 'pending'
$$;

-- The payment company says the money arrived. It becomes a receipt, or goes to the commission if it can no longer be used.
create or replace function complete_deposit(p_id uuid, p_match boolean, p_tx text) returns void language plpgsql as $$
declare d deposits; m nominations; e elections; no text; bad text;
begin
  if (select acc_id from deposits where id = p_id) is not null then perform complete_acc_deposit(p_id, p_match, p_tx); return; end if;
  select n.* into m from nominations n join deposits x on x.nom_id = n.id where x.id = p_id for update of n;
  select * into d from deposits where id = p_id for update;
  if d.status not in ('pending','failed') then return; end if;
  select * into e from elections where id = d.election_id for update;
  bad := case when not p_match then 'The amount received does not match the fee.' when exists (select 1 from payments where nom_id = m.id) then 'The fee was already paid another way.'
    when m.status not in ('collecting','submitted') then 'The nomination was ' || m.status || ' before the money arrived.' end;
  if bad is not null then
    update deposits set status = 'review', reason = bad, txid = p_tx where id = d.id;
    perform add_log(e.id, 'System', 'Online payment K' || d.amount || ' received for ' || m.code || ' needs a decision: ' || bad); return;
  end if;
  update elections set fee_serial = fee_serial + 1 where id = e.id returning * into e;
  no := coalesce(nullif(e.union_name,''), 'EB') || '/NF/' || to_char(now() at time zone 'Africa/Lusaka', 'YYYY') || '/' || lpad(e.fee_serial::text, 4, '0');
  insert into payments (nom_id, election_id, receipt_no, amount, method, reference, payer_end, practice, confirmed_by)
    values (m.id, e.id, no, d.amount, d.method, coalesce(nullif(p_tx,''), d.id::text), d.payer_end, not d.live, case when d.provider = 'moneywise' then 'MoneyWise, automatically' when d.live then 'pawaPay, automatically' else 'pawaPay test system' end);
  update deposits set status = 'completed', reason = '', txid = p_tx where id = d.id;
  update nominations set claim = null where id = m.id;
  perform add_log(e.id, 'System', 'Nomination fee K' || d.amount || ' received by ' || d.method || ' for ' || m.code || ', receipt ' || no || case when d.live then '' else ' (test money)' end);
end $$;

create or replace function submit_nom(p_voter uuid) returns void language plpgsql as $$
declare m nominations; p positions; e elections; s record;
begin
  select * into m from nominations where voter_id = p_voter and status = 'collecting' for update;
  if not found then raise exception 'RULE:You have no nomination to submit.'; end if;
  select * into e from elections where id = m.election_id;
  if e.status <> 'draft' or not e.noms_open then raise exception 'RULE:Nominations are not open.'; end if;
  select * into p from positions where id = m.position_id;
  select * into s from support_of(m.id);
  if not s.own then raise exception 'RULE:Your own union must endorse you first.'; end if;
  if s.n < p.need_support then raise exception 'RULE:You have % of % supporters.', s.n, p.need_support; end if;
  if m.due > 0 and not exists (select 1 from payments where nom_id = m.id) then raise exception 'RULE:Pay the nomination fee first.'; end if;
  update nominations set status = 'submitted', submitted_at = now() where id = m.id;
  perform add_log(e.id, 'System', 'Nomination submitted: ' || m.code || ', ' || s.n || ' verified supporters');
end $$;

create or replace function decide_nom(p_admin uuid, p_nom uuid, p_ok boolean, p_reason text) returns void language plpgsql as $$
declare m nominations; e elections; who text; nm text;
begin
  select * into m from nominations where id = p_nom;
  select * into e from elections where id = m.election_id for update;
  select * into m from nominations where id = p_nom for update;
  select a.name into who from admins a join members x on x.admin_id = a.id where a.id = p_admin and x.election_id = e.id;
  if who is null then raise exception 'RULE:Only commission members can decide nominations.'; end if;
  if e.status <> 'draft' then raise exception 'RULE:Voting has opened, so nominations are locked.'; end if;
  if m.status <> 'submitted' then raise exception 'RULE:This nomination is not waiting for a decision.'; end if;
  if m.voter_id in (select v.id from voters v join admins a on lower(a.email) = lower(v.email) where a.id = p_admin) then raise exception 'RULE:You cannot decide your own nomination.'; end if;
  update nominations set status = case when p_ok then 'approved' else 'rejected' end, reason = p_reason, decided_at = now() where id = m.id;
  delete from approvals where election_id = e.id;
  select name into nm from voters where id = m.voter_id;
  perform add_log(e.id, who, case when p_ok then 'Declared duly nominated: ' else 'Nomination rejected: ' end || nm || ' (' || m.code || ')' || case when p_ok then '' else '. ' || p_reason end);
end $$;

create or replace function file_petition(p_voter uuid, p_nom uuid, p_grounds text) returns void language plpgsql as $$
declare v voters; m nominations; e elections;
begin
  select * into v from voters where id = p_voter;
  select * into m from nominations where id = p_nom and election_id = v.election_id;
  select * into e from elections where id = v.election_id for share;
  if m.id is null or m.status <> 'approved' or e.status <> 'draft' or now() >= m.decided_at + make_interval(days => e.petition_days) then raise exception 'RULE:This nomination can no longer be petitioned.'; end if;
  insert into petitions (nom_id, voter_id, grounds) values (m.id, v.id, p_grounds) on conflict do nothing;
  if not found then raise exception 'RULE:You have already petitioned against this nomination.'; end if;
  perform add_log(e.id, 'System', 'Petition filed against ' || m.code);
end $$;

create or replace function decide_petition(p_admin uuid, p_petition uuid, p_uphold boolean, p_note text) returns void language plpgsql as $$
declare t petitions; m nominations; e elections; who text;
begin
  select * into t from petitions where id = p_petition for update;
  select * into m from nominations where id = t.nom_id;
  select * into e from elections where id = m.election_id for update;
  select a.name into who from admins a join members x on x.admin_id = a.id where a.id = p_admin and x.election_id = e.id;
  if who is null then raise exception 'RULE:Only commission members can decide petitions.'; end if;
  if e.status <> 'draft' or t.outcome is not null then raise exception 'RULE:This petition is already decided.'; end if;
  update petitions set outcome = case when p_uphold then 'upheld' else 'dismissed' end, note = p_note where id = t.id;
  if p_uphold then
    update nominations set status = 'rejected', reason = 'Petition upheld: ' || p_note where id = m.id;
    delete from candidates where nom_id = m.id;
    update positions p set active = false where p.id = m.position_id and not exists (select 1 from candidates c where c.position_id = p.id);
  end if;
  delete from approvals where election_id = e.id;
  perform add_log(e.id, who, 'Petition against ' || m.code || case when p_uphold then ' upheld. ' else ' dismissed. ' end || p_note);
end $$;

create or replace function decide_acc(p_admin uuid, p_acc uuid, p_to text, p_ver text) returns void language plpgsql as $$
declare a accreditations; e elections; who text; n int; no text;
begin
  select * into a from accreditations where id = p_acc;
  select * into e from elections where id = a.election_id for update;
  select * into a from accreditations where id = p_acc for update;
  select x.name into who from admins x join members m on m.admin_id = x.id where x.id = p_admin and m.election_id = e.id;
  if who is null then raise exception 'RULE:Only commission members can decide accreditation.'; end if;
  if not ((a.status = 'pending' and p_to in ('approved','rejected')) or (a.status = 'approved' and p_to = 'revoked')) then raise exception 'RULE:That change is not possible.'; end if;
  if p_to = 'approved' then
    n := coalesce((e.acc_serials->>a.cat)::int, 0) + 1;
    update elections set acc_serials = jsonb_set(acc_serials, array[a.cat], to_jsonb(n)) where id = e.id;
    no := coalesce(nullif(e.union_name,''), 'EB') || '/EC/' || a.cat || '/' || lpad(n::text, 4, '0');
    update accreditations set status = 'approved', acc_no = no, ver = p_ver, valid_until = greatest(e.closes_at, now()) + interval '14 days', decided_at = now(), due = case when a.cat in ('AG','OB','MD') then coalesce((e.acc_fees->>a.cat)::int, 0) else 0 end where id = a.id;
  else update accreditations set status = p_to, decided_at = now() where id = a.id; end if;
  perform add_log(e.id, who, 'Accreditation ' || p_to || ': ' || coalesce(no, a.acc_no, a.code));
end $$;

-- A student given a paper ballot is blocked from voting online, and the other way round.
create or replace function issue_paper(p_admin uuid, p_election uuid, p_student text) returns void language plpgsql as $$
declare e elections; who text; v voters;
begin
  select * into e from elections where id = p_election for share;
  select x.name into who from admins x join members m on m.admin_id = x.id where x.id = p_admin and m.election_id = e.id;
  if who is null then raise exception 'RULE:Only commission members can issue paper ballots.'; end if;
  if e.status <> 'open' or now() >= e.closes_at then raise exception 'RULE:Paper ballots can only be issued while voting is open.'; end if;
  select * into v from voters where election_id = e.id and student_no = p_student for update;
  if not found then raise exception 'RULE:That number is not on the register.'; end if;
  if v.has_voted then raise exception 'RULE:This student has already voted online.'; end if;
  if v.paper then raise exception 'RULE:This student already has a paper ballot.'; end if;
  update voters set paper = true, ussd_pin = null where id = v.id;
  perform add_log(e.id, who, 'Paper ballot issued to ' || p_student);
end $$;

create or replace function print_ballots(p_admin uuid, p_election uuid, p_n int) returns int language plpgsql as $$
declare who text; last int;
begin
  select x.name into who from admins x join members m on m.admin_id = x.id where x.id = p_admin and m.election_id = p_election;
  if who is null then raise exception 'RULE:Only commission members can print ballot papers.'; end if;
  update elections set ballot_serial = ballot_serial + p_n where id = p_election returning ballot_serial into last;
  perform add_log(p_election, who, 'Ballot papers printed: ' || lpad((last - p_n + 1)::text, 6, '0') || ' to ' || lpad(last::text, 6, '0'));
  return last - p_n + 1;
end $$;

alter table voters add column if not exists rem_open boolean not null default false;
alter table voters add column if not exists rem_last boolean not null default false;
create table if not exists words (lang text primary key check (lang in ('bem','nya','toi','loz')), data jsonb not null, edited_by text not null default '', checked_by text not null default '', approved_at timestamptz);
create table if not exists backup_cfg (one boolean primary key default true check (one), salt text not null, pub text not null, set_at timestamptz not null default now(), last_at timestamptz, last_bytes int, last_note text not null default '');
create table if not exists eb_version (v int not null);
-- Deleting an election. The owner downloads its record first; a short note of it is kept here for good.
alter table elections add column if not exists archived_at timestamptz;
create table if not exists deleted_elections (
  id uuid primary key, slug text not null, title text not null, institution text not null, kind text not null, is_test boolean not null,
  status text not null, results jsonb, fingerprint text, voters int not null, voted int not null, nominations int not null,
  fees int not null, log_head text, created_at timestamptz not null, deleted_at timestamptz not null default now(), deleted_by text not null
);
create or replace function delete_election(p_id uuid, p_by text) returns void language plpgsql as $$
declare e elections; nv int; nd int; nn int; fee int; head text;
begin
  select * into e from elections where id = p_id for update;
  if not found then raise exception 'RULE:This election no longer exists.'; end if;
  if e.status = 'open' then raise exception 'RULE:Voting has started. Close voting and seal the ballots before you delete this election.'; end if;
  if exists (select 1 from deposits where election_id = e.id and status in ('pending','review')) then
    raise exception 'RULE:A nomination fee payment is still waiting or needs checking. Deal with it on the Nominations tab first.'; end if;
  if e.archived_at is null or e.archived_at < now() - interval '1 hour' then raise exception 'RULE:Download the election record first. Then delete within the hour.'; end if;
  select count(*), count(*) filter (where has_voted) into nv, nd from voters where election_id = e.id;
  select count(*) into nn from nominations where election_id = e.id;
  select coalesce(sum(amount), 0) + (select coalesce(sum(amount), 0) from acc_payments where election_id = e.id and not practice) into fee from payments where election_id = e.id and not practice;
  select hash into head from audit where election_id = e.id order by id desc limit 1;
  insert into deleted_elections (id, slug, title, institution, kind, is_test, status, results, fingerprint, voters, voted, nominations, fees, log_head, created_at, deleted_by)
    values (e.id, e.slug, e.title, e.institution, e.kind, e.is_test, e.status, e.results, e.fingerprint, nv, nd, nn, fee, head, e.created_at, p_by);
  delete from candidates where position_id in (select id from positions where election_id = e.id);
  delete from payments where election_id = e.id;
  delete from elections where id = e.id;
end $$;
-- Accreditation fees. The commission sets one amount for each paying category. The fee is fixed when an
-- application is approved, and the card is only valid once it is paid.
alter table elections add column if not exists acc_fees jsonb not null default '{}';
alter table elections add column if not exists acc_fee_serial int not null default 0;
alter table accreditations add column if not exists due int not null default 0;
alter table accreditations add column if not exists claim jsonb;
create table if not exists acc_payments (
  acc_id uuid primary key references accreditations on delete cascade,
  election_id uuid not null references elections on delete cascade,
  receipt_no text not null, amount int not null, method text not null, reference text not null, payer_end text not null default '',
  practice boolean not null, confirmed_by text not null, at timestamptz not null default now(),
  unique (election_id, receipt_no)
);
alter table deposits alter column nom_id drop not null;
alter table deposits add column if not exists acc_id uuid references accreditations on delete cascade;
do $$ begin alter table deposits add constraint deposit_for_one check (num_nonnulls(nom_id, acc_id) = 1); exception when duplicate_object then null; end $$;
create unique index if not exists one_pending_acc_deposit on deposits (acc_id) where status = 'pending';

create or replace function acc_receipt(e elections) returns text language sql as $$
  select coalesce(nullif(e.union_name,''), 'EB') || '/AF/' || to_char(now() at time zone 'Africa/Lusaka', 'YYYY') || '/' || lpad(e.acc_fee_serial::text, 4, '0')
$$;
create or replace function confirm_acc_fee(p_acc uuid, p_admin uuid) returns text language plpgsql as $$
declare a accreditations; e elections; who text := 'Practice payment'; no text;
begin
  select * into a from accreditations where id = p_acc for update;
  if not found then raise exception 'RULE:Not found.'; end if;
  select * into e from elections where id = a.election_id for update;
  if p_admin is not null then
    select x.name into who from admins x join members m on m.admin_id = x.id where x.id = p_admin and m.election_id = e.id;
    if who is null then raise exception 'RULE:Only commission members can confirm payments.'; end if;
  elsif not e.is_test then raise exception 'RULE:The commission must confirm this payment.'; end if;
  if a.status <> 'approved' then raise exception 'RULE:Only approved applications pay the fee.'; end if;
  if a.due = 0 then raise exception 'RULE:There is no fee for this accreditation.'; end if;
  if a.claim is null then raise exception 'RULE:No payment details have been entered.'; end if;
  if exists (select 1 from acc_payments where acc_id = a.id) then raise exception 'RULE:This fee is already paid.'; end if;
  if not e.is_test and (exists (select 1 from acc_payments where election_id = e.id and lower(reference) = lower(a.claim->>'reference'))
    or exists (select 1 from payments where election_id = e.id and lower(reference) = lower(a.claim->>'reference'))) then raise exception 'RULE:That transaction reference was already used.'; end if;
  update elections set acc_fee_serial = acc_fee_serial + 1 where id = e.id returning * into e; no := acc_receipt(e);
  insert into acc_payments (acc_id, election_id, receipt_no, amount, method, reference, payer_end, practice, confirmed_by)
    values (a.id, e.id, no, a.due, a.claim->>'method', a.claim->>'reference', coalesce(a.claim->>'payer_end',''), e.is_test, who);
  perform add_log(e.id, who, 'Accreditation fee K' || a.due || ' confirmed for ' || a.acc_no || ', receipt ' || no);
  return no;
end $$;
create or replace function open_acc_deposit(p_id uuid, p_acc uuid, p_method text, p_end text, p_live boolean, p_mode text) returns void language plpgsql as $$
declare a accreditations; e elections;
begin
  select * into a from accreditations where id = p_acc for update;
  select * into e from elections where id = a.election_id;
  if e.is_test = p_live or (p_live and not e.pay_online) then raise exception 'RULE:Online payment is not available for this election.'; end if;
  if a.status <> 'approved' or e.status not in ('draft','open') then raise exception 'RULE:This accreditation can no longer be paid for.'; end if;
  if a.due = 0 or exists (select 1 from acc_payments where acc_id = a.id) then raise exception 'RULE:There is no fee to pay.'; end if;
  if a.claim is not null or exists (select 1 from deposits where acc_id = a.id and status = 'review') then raise exception 'RULE:The commission is already checking a payment for you.'; end if;
  if exists (select 1 from deposits where acc_id = a.id and status = 'pending') then raise exception 'RULE:A payment is already waiting. Finish it, or wait for it to expire.'; end if;
  insert into deposits (id, acc_id, election_id, amount, method, payer_end, live) values (p_id, a.id, e.id, a.due, p_method, p_end, p_live);
end $$;
create or replace function complete_acc_deposit(p_id uuid, p_match boolean, p_tx text) returns void language plpgsql as $$
declare d deposits; a accreditations; e elections; no text; bad text;
begin
  select c.* into a from accreditations c join deposits x on x.acc_id = c.id where x.id = p_id for update of c;
  select * into d from deposits where id = p_id for update;
  if d.status not in ('pending','failed') then return; end if;
  select * into e from elections where id = d.election_id for update;
  bad := case when not p_match then 'The amount received does not match the fee.' when exists (select 1 from acc_payments where acc_id = a.id) then 'The fee was already paid another way.'
    when a.status <> 'approved' then 'The accreditation was ' || a.status || ' before the money arrived.' end;
  if bad is not null then
    update deposits set status = 'review', reason = bad, txid = p_tx where id = d.id;
    perform add_log(e.id, 'System', 'Online payment K' || d.amount || ' received for ' || a.code || ' needs a decision: ' || bad); return;
  end if;
  update elections set acc_fee_serial = acc_fee_serial + 1 where id = e.id returning * into e; no := acc_receipt(e);
  insert into acc_payments (acc_id, election_id, receipt_no, amount, method, reference, payer_end, practice, confirmed_by)
    values (a.id, e.id, no, d.amount, d.method, coalesce(nullif(p_tx,''), d.id::text), d.payer_end, not d.live, case when d.provider = 'moneywise' then 'MoneyWise, automatically' when d.live then 'pawaPay, automatically' else 'pawaPay test system' end);
  update deposits set status = 'completed', reason = '', txid = p_tx where id = d.id;
  perform add_log(e.id, 'System', 'Accreditation fee K' || d.amount || ' paid online for ' || a.acc_no || ', receipt ' || no);
end $$;
delete from eb_version; insert into eb_version values (12);
`;
