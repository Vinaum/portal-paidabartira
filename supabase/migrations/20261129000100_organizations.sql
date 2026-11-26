-- Organizações: a raiz do núcleo financeiro e da governança.
--
-- República e Associação são duas entidades independentes. Cada tabela
-- financeira ou de governança leva `organization_id` e aponta para a
-- organização por chave estrangeira composta, de modo que uma linha de uma
-- entidade nunca consiga referenciar conta, categoria ou cobrança de outra.
--
-- Dados jurídicos (CNPJ, representante) ficam em tabela separada, que membros
-- comuns não leem. A República pode não ter CNPJ: `legal_status` diz isso sem
-- que o sistema suponha o mesmo CNPJ para as duas entidades.
--
-- Estado desta etapa: o acesso a estas tabelas ainda usa as permissões globais
-- (`settings.manage`). O acesso por escopo de organização chega na Etapa 3.

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  kind text not null check (kind in ('republica', 'associacao', 'outra')),
  name text not null check (char_length(btrim(name)) between 3 and 120),
  status text not null default 'ativa' check (status in ('ativa', 'inativa')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.organizations enable row level security;
create trigger organizations_touch before update on public.organizations
  for each row execute function private.touch_updated_at();

insert into public.organizations (id, slug, kind, name) values
  ('00000000-0000-4000-8000-000000000001', 'republica', 'republica', 'República Paidabartira'),
  ('00000000-0000-4000-8000-000000000002', 'associacao', 'associacao', 'Associação Paidabartira');

create table public.organization_legal (
  organization_id uuid primary key references public.organizations (id) on delete restrict,
  legal_status text not null default 'a_definir'
    check (legal_status in ('a_definir', 'com_cnpj', 'sem_cnpj')),
  legal_name text check (char_length(legal_name) <= 160),
  cnpj text check (cnpj ~ '^[0-9]{14}$'),
  representative_id uuid references public.members (id) on delete set null,
  updated_by uuid references public.members (id) on delete set null,
  updated_at timestamptz not null default now(),
  -- sem CNPJ declarado, não há número guardado; com CNPJ, ele é obrigatório.
  constraint organization_legal_cnpj_consistent check (
    (legal_status = 'com_cnpj' and cnpj is not null)
    or (legal_status <> 'com_cnpj' and cnpj is null)
  )
);
alter table public.organization_legal enable row level security;
create trigger organization_legal_touch before update on public.organization_legal
  for each row execute function private.touch_updated_at();

insert into public.organization_legal (organization_id)
select id from public.organizations;

-- A auditoria registra só o status e se há CNPJ; nunca o número nem o nome.
create function private.audit_organization_legal() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (
    (select auth.uid()), 'update', 'organization_legal', new.organization_id::text,
    jsonb_build_object(
      'legal_status', new.legal_status,
      'has_cnpj', new.cnpj is not null,
      'has_representative', new.representative_id is not null
    )
  );
  return new;
end;
$$;
create trigger organization_legal_audit after update on public.organization_legal
  for each row execute function private.audit_organization_legal();

-- ---------------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------------
-- Integrantes ativos veem o nome e o tipo das entidades (nada sensível).
grant select on public.organizations to authenticated;
grant update (name, status) on public.organizations to authenticated;

create policy organizations_select on public.organizations
  for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.id = (select auth.uid()) and m.status = 'active'
  ));
create policy organizations_update on public.organizations
  for update to authenticated
  using ((select private.has_permission('settings.manage')))
  with check ((select private.has_permission('settings.manage')));

create function private.audit_organization() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (
    (select auth.uid()), 'update', 'organizations', new.id::text,
    jsonb_build_object('slug', new.slug, 'name', new.name, 'status', new.status)
  );
  return new;
end;
$$;
create trigger organizations_audit after update on public.organizations
  for each row execute function private.audit_organization();

grant select on public.organization_legal to authenticated;
grant update (legal_status, legal_name, cnpj, representative_id, updated_by)
  on public.organization_legal to authenticated;

create policy organization_legal_select on public.organization_legal
  for select to authenticated
  using ((select private.has_permission('settings.manage')));
create policy organization_legal_update on public.organization_legal
  for update to authenticated
  using ((select private.has_permission('settings.manage')))
  with check (
    (select private.has_permission('settings.manage'))
    and updated_by = (select auth.uid())
  );
