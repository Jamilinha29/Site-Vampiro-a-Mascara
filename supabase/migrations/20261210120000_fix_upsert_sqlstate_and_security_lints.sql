-- Corrige loop infinito de retry no PostgREST (CPU ~93% + bilhões de set_config + 107 MB/dia de logs)
-- e resolve alertas de segurança do Supabase Database Linter.
-- Idempotente e não destrutiva: segura para reexecutar em bancos existentes ou novos.

-- 1) Troca SQLSTATE '40001' (serialization_failure) por 'PT409' (HTTP 409 Conflict no PostgREST).
-- Motivo: o PostgREST/hasql-transaction tenta reexecutar automaticamente e sem limite qualquer
-- transação que lança SQLSTATE 40001 ou 40P01, travando o worker em loop infinito interno
-- (localhost:5432) ao ocorrer um único conflito de revisão em beladona_upsert_campaign_document.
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
declare
  v_rev bigint;
begin
  if p_expected_revision is null or p_expected_revision <= 0 then
    insert into public."DocumentosCampanha" (id, payload, updated_at, revision)
    values (p_id, p_payload, now(), 1)
    on conflict (id) do nothing
    returning "DocumentosCampanha".revision into v_rev;

    if v_rev is not null then
      return query select p_id, v_rev;
      return;
    end if;

    raise exception 'DOCUMENT_CONFLICT' using errcode = 'PT409';
  end if;

  update public."DocumentosCampanha"
  set payload = p_payload,
      updated_at = now(),
      revision = "DocumentosCampanha".revision + 1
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

-- 2) Fixa search_path imutável em public.set_updated_at() (resolve lint 0011_function_search_path_mutable)
do $$
begin
  if to_regprocedure('public.set_updated_at()') is not null then
    execute 'alter function public.set_updated_at() set search_path = public';
  end if;
end $$;

-- 3) Remove policies SELECT amplas de listagem em buckets públicos (resolve lint 0025_public_bucket_allows_listing).
-- Buckets marcados com public = true continuam servindo URLs diretas (/storage/v1/object/public/...)
-- normalmente sem precisar de policy SELECT em storage.objects; uploads/remoções usam service_role no backend.
drop policy if exists "leitura publica perfil" on storage.objects;
drop policy if exists "leitura publica loja glossario" on storage.objects;
