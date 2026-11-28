create type public.app_role as enum ('admin', 'driver', 'employee');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  full_name text not null,
  personnel_id text,
  phone text,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant update (phone, avatar_url) on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create or replace function public.admin_exists()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where role = 'admin') $$;
grant execute on function public.admin_exists() to anon, authenticated;

create policy "Users read own roles" on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

create policy "Users read own profile, admins read all" on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy "Users update own contact" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public
as $$ begin new.updated_at = now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  plate_number text not null unique,
  model text not null,
  color text,
  capacity integer not null default 4 check (capacity > 0 and capacity < 60),
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.vehicles to authenticated;
grant all on public.vehicles to service_role;
alter table public.vehicles enable row level security;
create policy "Admins insert vehicles" on public.vehicles for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins update vehicles" on public.vehicles for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins delete vehicles" on public.vehicles for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create table public.drivers (
  id uuid primary key references public.profiles(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  monthly_salary bigint not null default 0 check (monthly_salary >= 0),
  start_address text,
  start_lat double precision,
  start_lng double precision,
  created_at timestamptz not null default now()
);
create unique index drivers_vehicle_unique on public.drivers(vehicle_id) where vehicle_id is not null;
grant select on public.drivers to authenticated;
grant all on public.drivers to service_role;
alter table public.drivers enable row level security;
create policy "Driver or admin reads driver" on public.drivers for select to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(), 'admin'));

create policy "Admins read vehicles, drivers read their own" on public.vehicles for select to authenticated
  using (
    public.has_role(auth.uid(), 'admin')
    or exists (select 1 from public.drivers d where d.vehicle_id = vehicles.id and d.id = auth.uid())
  );

create table public.employees (
  id uuid primary key references public.profiles(id) on delete cascade,
  department text,
  home_address text,
  home_lat double precision,
  home_lng double precision,
  transport_preference text not null default 'both' check (transport_preference in ('both','morning','afternoon','none')),
  gender text check (gender is null or gender in ('male','female')),
  created_at timestamptz not null default now()
);
grant select on public.employees to authenticated;
grant all on public.employees to service_role;
alter table public.employees enable row level security;
create policy "Employee or admin reads employee" on public.employees for select to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(), 'admin'));

create table public.company_settings (
  id integer primary key default 1 check (id = 1),
  workplace_name text not null default 'کارخانه فولاد گهرزمین',
  workplace_address text not null default 'استان کرمان، شهرستان بردسیر، کارخانه فولاد گهرزمین',
  workplace_lat double precision not null default 29.9275,
  workplace_lng double precision not null default 56.5722,
  morning_arrival_time time not null default '07:00',
  afternoon_departure_time time not null default '16:00',
  company_phone text,
  sms_enabled boolean not null default false,
  sms_auto_send boolean not null default true,
  sms_notify_passengers boolean not null default false,
  sms_provider text,
  sms_sender text,
  updated_at timestamptz not null default now()
);
grant select, update on public.company_settings to authenticated;
grant all on public.company_settings to service_role;
alter table public.company_settings enable row level security;
create policy "Signed-in read settings" on public.company_settings for select to authenticated using (true);
create policy "Admins update settings" on public.company_settings for update to authenticated using (public.has_role(auth.uid(), 'admin'));
insert into public.company_settings (id) values (1);

create policy "Users read own avatar, admins read all" on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.profiles p where p.id = auth.uid() and p.avatar_url = storage.objects.name)
      or public.has_role(auth.uid(), 'admin')
    )
  );
create policy "Users upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_role(auth.uid(), 'admin')));
create policy "Users update own avatar" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_role(auth.uid(), 'admin')));
create policy "Users delete own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.has_role(auth.uid(), 'admin')));

create table public.missions (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'mission' check (kind in ('morning','afternoon','mission')),
  mission_date date not null default current_date,
  departure_time time not null,
  arrival_time time,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  driver_name text not null default '',
  driver_phone text,
  vehicle_label text,
  origin_label text not null,
  origin_lat double precision,
  origin_lng double precision,
  destination_label text not null,
  destination_lat double precision,
  destination_lng double precision,
  distance_km numeric(9,2),
  duration_min integer,
  route_geometry jsonb,
  status text not null default 'scheduled' check (status in ('scheduled','done','cancelled')),
  notes text,
  sms_sent_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index missions_date_idx on public.missions(mission_date, kind);
create index missions_driver_idx on public.missions(driver_id, mission_date);
grant select, insert, update, delete on public.missions to authenticated;
grant all on public.missions to service_role;
alter table public.missions enable row level security;

create table public.mission_stops (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  seq integer not null,
  employee_id uuid references public.employees(id) on delete set null,
  passenger_name text not null,
  passenger_phone text,
  address text,
  lat double precision,
  lng double precision,
  eta time,
  unique (mission_id, seq)
);
create index mission_stops_employee_idx on public.mission_stops(employee_id);
grant select, insert, update, delete on public.mission_stops to authenticated;
grant all on public.mission_stops to service_role;
alter table public.mission_stops enable row level security;

create or replace function public.is_mission_driver(_mission_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.missions where id = _mission_id and driver_id = _user_id) $$;

create or replace function public.is_mission_passenger(_mission_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.mission_stops where mission_id = _mission_id and employee_id = _user_id) $$;

create policy "Admins, the driver and passengers read missions" on public.missions for select to authenticated
  using (public.has_role(auth.uid(), 'admin') or driver_id = auth.uid() or public.is_mission_passenger(id, auth.uid()));
create policy "Admins insert missions" on public.missions for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins update missions" on public.missions for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins delete missions" on public.missions for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create policy "Admins, the driver and the passenger read stops" on public.mission_stops for select to authenticated
  using (public.has_role(auth.uid(), 'admin') or employee_id = auth.uid() or public.is_mission_driver(mission_id, auth.uid()));
create policy "Admins insert stops" on public.mission_stops for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins update stops" on public.mission_stops for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins delete stops" on public.mission_stops for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create table public.rewards_penalties (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.profiles(id) on delete cascade,
  person_name text not null default '',
  person_role public.app_role not null default 'employee',
  kind text not null check (kind in ('reward','penalty')),
  amount bigint not null default 0 check (amount >= 0),
  reason text not null,
  occurred_on date not null default current_date,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index rewards_person_idx on public.rewards_penalties(person_id);
grant select, insert, update, delete on public.rewards_penalties to authenticated;
grant all on public.rewards_penalties to service_role;
alter table public.rewards_penalties enable row level security;

create or replace function public.rewards_fill_person()
returns trigger language plpgsql security definer set search_path = public
as $$
declare r public.app_role;
begin
  select full_name into new.person_name from public.profiles where id = new.person_id;
  select role into r from public.user_roles where user_id = new.person_id order by role limit 1;
  if r is not null then new.person_role := r; end if;
  new.person_name := coalesce(new.person_name, '');
  return new;
end $$;
create trigger rewards_fill_person before insert or update of person_id on public.rewards_penalties
  for each row execute function public.rewards_fill_person();

create policy "Everyone reads rewards, only the person reads their penalties" on public.rewards_penalties for select to authenticated
  using (kind = 'reward' or person_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy "Admins insert rewards" on public.rewards_penalties for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins update rewards" on public.rewards_penalties for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins delete rewards" on public.rewards_penalties for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  sender_name text not null default '',
  sender_role public.app_role not null default 'employee',
  subject text not null check (char_length(subject) between 1 and 150),
  body text not null check (char_length(body) between 1 and 4000),
  read_at timestamptz,
  reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index messages_sender_idx on public.messages(sender_id, created_at desc);
create index messages_unread_idx on public.messages(created_at desc) where read_at is null;
grant select, insert, update, delete on public.messages to authenticated;
grant all on public.messages to service_role;
alter table public.messages enable row level security;

create or replace function public.messages_before_insert()
returns trigger language plpgsql security definer set search_path = public
as $$
declare r public.app_role;
begin
  select full_name into new.sender_name from public.profiles where id = new.sender_id;
  select role into r from public.user_roles where user_id = new.sender_id and role in ('driver','employee') order by role limit 1;
  if r is not null then new.sender_role := r; end if;
  new.sender_name := coalesce(new.sender_name, '');
  new.read_at := null;
  new.reply := null;
  new.replied_at := null;
  new.created_at := now();
  return new;
end $$;
create trigger messages_before_insert before insert on public.messages
  for each row execute function public.messages_before_insert();

create policy "Senders read own messages, admins read all" on public.messages for select to authenticated
  using (sender_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy "Drivers and employees send messages" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and (public.has_role(auth.uid(), 'driver') or public.has_role(auth.uid(), 'employee')));
create policy "Admins update messages" on public.messages for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins delete messages" on public.messages for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create table public.sms_outbox (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references public.missions(id) on delete set null,
  recipient_name text,
  recipient_phone text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued','sent','failed','not_configured')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index sms_outbox_created_idx on public.sms_outbox(created_at desc);
grant select, insert, update, delete on public.sms_outbox to authenticated;
grant all on public.sms_outbox to service_role;
alter table public.sms_outbox enable row level security;
create policy "Admins read sms" on public.sms_outbox for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins insert sms" on public.sms_outbox for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins update sms" on public.sms_outbox for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins delete sms" on public.sms_outbox for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create table public.ride_restrictions (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  unique (driver_id, employee_id)
);
grant select, insert, update, delete on public.ride_restrictions to authenticated;
grant all on public.ride_restrictions to service_role;
alter table public.ride_restrictions enable row level security;
create policy "Admins read ride restrictions" on public.ride_restrictions for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins insert ride restrictions" on public.ride_restrictions for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "Admins update ride restrictions" on public.ride_restrictions for update to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "Admins delete ride restrictions" on public.ride_restrictions for delete to authenticated using (public.has_role(auth.uid(), 'admin'));