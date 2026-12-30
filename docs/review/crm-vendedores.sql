-- Additive CRM rollout; no changes to existing accounts or advertising plans.
begin;
create table public.crm_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  business_name text not null check (char_length(business_name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  active boolean not null default true,
  must_change_password boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.crm_memberships enable row level security;
revoke all on public.crm_memberships from public, anon, authenticated;
grant select on public.crm_memberships to authenticated;
grant all on public.crm_memberships to service_role;
create policy crm_membership_read on public.crm_memberships for select to authenticated
using (user_id = (select auth.uid()) or (select public.fn_es_admin()));

create table public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.crm_memberships(user_id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  phone text not null default '' check (char_length(phone) <= 40),
  email text not null default '' check (char_length(email) <= 254),
  interest text not null default '' check (char_length(interest) <= 250),
  budget numeric(14,2) check (budget >= 0),
  stage text not null default 'new' check (stage in ('new','contacted','negotiating','won','lost')),
  followup_date date,
  expiration_date date,
  notes text not null default '' check (char_length(notes) <= 4000),
  created_at timestamptz not null default now()
);
alter table public.crm_contacts enable row level security;
revoke all on public.crm_contacts from public, anon, authenticated;
grant select, insert, update, delete on public.crm_contacts to authenticated;
grant all on public.crm_contacts to service_role;
create policy crm_contact_owner on public.crm_contacts for all to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.crm_memberships m where m.user_id = (select auth.uid()) and m.active and not m.must_change_password))
with check (owner_id = (select auth.uid()) and exists (select 1 from public.crm_memberships m where m.user_id = (select auth.uid()) and m.active and not m.must_change_password));
create index crm_contacts_owner_followup on public.crm_contacts(owner_id, followup_date);
create index crm_contacts_owner_expiration on public.crm_contacts(owner_id, expiration_date);
commit;
