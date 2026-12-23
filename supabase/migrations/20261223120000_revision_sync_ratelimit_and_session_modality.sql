-- Migração estritamente aditiva e idempotente (Revisão Integral R01–R44):
-- 1) Alinha DocumentosCampanha.revision com payload->>'revision' e elimina risco de deriva/deadlock CAS (R03),
--    preservando #variable_conflict use_column + ON CONFLICT DO NOTHING (sem 42702) e ERRCODE 'PT409'.
-- 2) Blindagem de concorrência em beladona_check_rate_limit contra DELETE simultâneo de beladona_reset_rate_limit
--    e correção do cálculo de retry_after_sec ao virar a janela.
-- 3) Paridade aditiva de SessoesAgendadas para modalidade ('online' | 'presencial') e retroactive_record (R37–R38).
-- Zero alterações destrutivas: segura para reexecutar em bancos existentes ou novos.

-- 1) Repara eventuais linhas pré-existentes de DocumentosCampanha cuja revisão interna no JSONB
--    tenha ficado acima da coluna revision (ex.: sincronização inicial local -> remoto).
do $$
begin
  if to_regclass('public."DocumentosCampanha"') is not null then
    update public."DocumentosCampanha"
    set revision = (payload->>'revision')::bigint,
        payload = jsonb_set(payload, '{revision}', to_jsonb((payload->>'revision')::bigint), false)
    where jsonb_typeof(payload) = 'object'
      and (payload->>'revision') ~ '^[0-9]{1,15}$'
      and (payload->>'revision')::bigint > revision;
  end if;
end $$;

-- 2) RPC atômica de upsert CAS com revisão monotônica sincronizada entre coluna e envelope JSONB (R03)
create or replace function public.beladona_upsert_campaign_document(
  p_id text,
  p_payload jsonb,
  p_expected_revision bigint default null
)
returns table (id text, revision bigint)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_rev bigint;
  v_payload_rev bigint;
  v_next_rev bigint;
  v_payload jsonb;
begin
  if p_payload is not null
     and jsonb_typeof(p_payload) = 'object'
     and (p_payload->>'revision') ~ '^[0-9]{1,15}$' then
    v_payload_rev := (p_payload->>'revision')::bigint;
  else
    v_payload_rev := null;
  end if;

  if p_expected_revision is null or p_expected_revision <= 0 then
    v_next_rev := greatest(1::bigint, coalesce(v_payload_rev, 1::bigint));
    v_payload := case
      when p_payload is not null and jsonb_typeof(p_payload) = 'object' and p_payload ? 'revision'
        then jsonb_set(p_payload, '{revision}', to_jsonb(v_next_rev), false)
      else p_payload
    end;

    insert into public."DocumentosCampanha" (id, payload, updated_at, revision)
    values (p_id, v_payload, now(), v_next_rev)
    on conflict do nothing
    returning "DocumentosCampanha".revision into v_rev;

    if v_rev is not null then
      return query select p_id, v_rev;
      return;
    end if;

    raise exception 'DOCUMENT_CONFLICT' using errcode = 'PT409';
  end if;

  v_next_rev := greatest(p_expected_revision + 1, coalesce(v_payload_rev, p_expected_revision + 1));
  v_payload := case
    when p_payload is not null and jsonb_typeof(p_payload) = 'object' and p_payload ? 'revision'
      then jsonb_set(p_payload, '{revision}', to_jsonb(v_next_rev), false)
    else p_payload
  end;

  update public."DocumentosCampanha"
  set payload = v_payload,
      updated_at = now(),
      revision = v_next_rev
  where "DocumentosCampanha".id = p_id
    and "DocumentosCampanha".revision = p_expected_revision
  returning "DocumentosCampanha".revision into v_rev;

  if v_rev is null then
    raise exception 'DOCUMENT_CONFLICT' using errcode = 'PT409';
  end if;

  return query select p_id, v_rev;
end;
$$;

revoke all on function public.beladona_upsert_campaign_document(text, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.beladona_upsert_campaign_document(text, jsonb, bigint) to service_role;

-- 3) RPC compartilhada de rate-limit resiliente a reset concorrente e skew de relógio
create or replace function public.beladona_check_rate_limit(
  p_key text,
  p_window_ms bigint,
  p_max_tries integer
)
returns table (allowed boolean, remaining integer, retry_after_sec integer)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_now timestamptz := clock_timestamp();
  v_window_ms bigint := greatest(1::bigint, coalesce(p_window_ms, 1::bigint));
  v_max_tries integer := greatest(0, coalesce(p_max_tries, 0));
  v_row public."TentativasCodigoMesa"%rowtype;
  v_elapsed_ms bigint;
begin
  loop
    insert into public."TentativasCodigoMesa" (rate_key, attempt_count, window_started_at, updated_at)
    values (p_key, 0, v_now, v_now)
    on conflict (rate_key) do nothing;

    select * into v_row
    from public."TentativasCodigoMesa"
    where "TentativasCodigoMesa".rate_key = p_key
    for update;

    exit when found;
  end loop;

  v_elapsed_ms := greatest(0::bigint, floor(extract(epoch from (v_now - v_row.window_started_at)) * 1000)::bigint);
  if v_elapsed_ms > v_window_ms then
    v_row.attempt_count := 0;
    v_row.window_started_at := v_now;
    v_elapsed_ms := 0;
  end if;

  if v_row.attempt_count >= v_max_tries then
    update public."TentativasCodigoMesa"
    set attempt_count = v_row.attempt_count,
        window_started_at = v_row.window_started_at,
        updated_at = v_now
    where "TentativasCodigoMesa".rate_key = p_key;

    return query select false, 0, greatest(1, ceil((v_window_ms - v_elapsed_ms) / 1000.0)::integer);
    return;
  end if;

  v_row.attempt_count := v_row.attempt_count + 1;
  update public."TentativasCodigoMesa"
  set attempt_count = v_row.attempt_count,
      window_started_at = v_row.window_started_at,
      updated_at = v_now
  where "TentativasCodigoMesa".rate_key = p_key;

  return query select true, greatest(0, v_max_tries - v_row.attempt_count), 0;
end;
$$;

revoke all on function public.beladona_check_rate_limit(text, bigint, integer) from public, anon, authenticated;
grant execute on function public.beladona_check_rate_limit(text, bigint, integer) to service_role;

-- 4) Paridade aditiva em SessoesAgendadas / scheduled_sessions (R37–R38: Online vs. Presencial + registro retroativo)
do $$
declare
  tbl text;
  cname text;
begin
  foreach tbl in array array['SessoesAgendadas', 'scheduled_sessions']
  loop
    if to_regclass('public."' || tbl || '"') is not null then
      execute format(
        'alter table public.%I add column if not exists modalidade text not null default %L',
        tbl,
        'online'
      );
      execute format(
        'alter table public.%I add column if not exists retroactive_record boolean not null default false',
        tbl
      );
      cname := tbl || '_modalidade_check';
      if not exists (
        select 1
        from pg_constraint
        where conrelid = to_regclass('public."' || tbl || '"')
          and conname = cname
      ) then
        execute format(
          'alter table public.%I add constraint %I check (modalidade in (''online'', ''presencial'')) not valid',
          tbl,
          cname
        );
      end if;
    end if;
  end loop;
end $$;
