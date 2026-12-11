-- Endurecimento aditivo (Fase 2 — Auditoria Master):
-- 1. CHECK constraint NOT VALID em EntidadesCronica.kind (idempotente)
-- 2. Revogação defensiva de privilégios diretos de anon/authenticated nas tabelas de public
--    (todo acesso de runtime passa pelo backend Express com service_role)
-- 3. Índices de manutenção/auditoria em AuditoriaOperacoes e OperacoesIdempotentes
-- 4. Trigger de imutabilidade (append-only) em AuditoriaOperacoes com search_path fixo

-- 1) CHECK constraint NOT VALID em EntidadesCronica.kind / chronicle_entities.kind
do $$
declare
  tbl text;
  cname text;
begin
  foreach tbl in array array['EntidadesCronica', 'chronicle_entities']
  loop
    if to_regclass('public."' || tbl || '"') is not null then
      cname := tbl || '_kind_allowed_check';
      if not exists (
        select 1
        from pg_constraint
        where conrelid = to_regclass('public."' || tbl || '"')
          and conname = cname
      ) then
        execute format(
          'alter table public.%I add constraint %I check (kind in (''npc'',''monster'',''equipment'',''consumable'',''archive'',''download'')) not valid',
          tbl,
          cname
        );
      end if;
    end if;
  end loop;
end $$;

-- 2) Defesa em profundidade: revogar acesso direto de anon/authenticated às tabelas public
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

-- 3) Índices adicionais para consultas de auditoria e limpeza de idempotência
do $$
begin
  if to_regclass('public."AuditoriaOperacoes"') is not null then
    create index if not exists auditoria_operacoes_created_idx
      on public."AuditoriaOperacoes" (created_at desc);
  end if;
  if to_regclass('public."OperacoesIdempotentes"') is not null then
    create index if not exists operacoes_idempotentes_created_idx
      on public."OperacoesIdempotentes" (created_at);
  end if;
end $$;

-- 4) Imutabilidade da trilha de auditoria (append-only; permite expurgo apenas via GUC explícito)
create or replace function public.beladona_guard_audit_immutability()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('beladona.allow_audit_purge', true) = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  raise exception 'AuditoriaOperacoes é somente inclusão (append-only).'
    using errcode = '42501';
end;
$$;

do $$
begin
  if to_regclass('public."AuditoriaOperacoes"') is not null then
    drop trigger if exists trg_auditoria_operacoes_immutable on public."AuditoriaOperacoes";
    create trigger trg_auditoria_operacoes_immutable
      before update or delete on public."AuditoriaOperacoes"
      for each row
      execute function public.beladona_guard_audit_immutability();
  end if;
end $$;
