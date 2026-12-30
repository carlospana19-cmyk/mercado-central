-- Preserve customer records as company data even if an employee leaves.
begin;
alter table public.crm_contacts alter column owner_id drop not null;
alter table public.crm_contacts drop constraint crm_contacts_owner_id_fkey;
alter table public.crm_contacts add constraint crm_contacts_owner_id_fkey foreign key(owner_id) references public.crm_memberships(user_id) on delete set null;
alter table public.crm_contacts add column archived_at timestamptz;
revoke delete on public.crm_contacts from public, anon, authenticated;
-- Audit is private; administrators use the authenticated server endpoint.
create table public.crm_transfer_history(
 id uuid primary key default gen_random_uuid(),
 contact_id uuid not null references public.crm_contacts(id) on delete cascade,
 from_owner uuid,
 to_owner uuid not null,
 actor_id uuid not null,
 transferred_at timestamptz not null default now()
);
alter table public.crm_transfer_history enable row level security;
revoke all on public.crm_transfer_history from public, anon, authenticated;
grant select,insert on public.crm_transfer_history to service_role;
create index crm_transfer_history_contact_idx on public.crm_transfer_history(contact_id,transferred_at desc);
-- Invoker only, not a privilege escalation. Lock memberships in a consistent order.
create function public.crm_transfer_contacts(p_actor uuid,p_source uuid,p_target uuid,p_contact uuid default null)
returns integer language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
 if not exists(select 1 from public.profiles where id=p_actor and is_admin is true) then raise exception 'CRM_FORBIDDEN' using errcode='42501'; end if;
 if p_target is null or p_source is not distinct from p_target then raise exception 'CRM_INVALID' using errcode='22023'; end if;
 perform user_id from public.crm_memberships where user_id=p_source or user_id=p_target order by user_id for update;
 if p_source is not null and not exists(select 1 from public.crm_memberships where user_id=p_source and not active) then raise exception 'CRM_SOURCE_ACTIVE' using errcode='22023'; end if;
 if not exists(select 1 from public.crm_memberships where user_id=p_target and active and not must_change_password) then raise exception 'CRM_TARGET_INACTIVE' using errcode='22023'; end if;
 with moved as (
   update public.crm_contacts set owner_id=p_target
   where owner_id is not distinct from p_source and (p_contact is null or id=p_contact)
   returning id
 )
 insert into public.crm_transfer_history(contact_id,from_owner,to_owner,actor_id)
 select id,p_source,p_target,p_actor from moved;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.crm_transfer_contacts(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.crm_transfer_contacts(uuid,uuid,uuid,uuid) to service_role;
commit;
