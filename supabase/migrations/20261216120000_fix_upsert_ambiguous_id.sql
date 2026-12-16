-- Corrige erro PostgreSQL 42702 ("column reference 'id' is ambiguous") em beladona_upsert_campaign_document
-- ao inserir um documento novo (p_expected_revision IS NULL ou <= 0, ex.: 'court', 'player-filters', 'visual-restore-points').
-- Motivo: RETURNS TABLE (id text, revision bigint) declara variável PL/pgSQL 'id' que colide com ON CONFLICT (id).
-- Idempotente e não destrutiva: segura para reexecutar em bancos existentes ou novos.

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
begin
  if p_expected_revision is null or p_expected_revision <= 0 then
    insert into public."DocumentosCampanha" (id, payload, updated_at, revision)
    values (p_id, p_payload, now(), 1)
    on conflict do nothing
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
