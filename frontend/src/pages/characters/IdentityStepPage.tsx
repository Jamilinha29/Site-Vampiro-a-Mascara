import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useToast } from '../../components/ui/useToast'
import { useCompendium } from '../../hooks/useCompendium'
import {
  CHARACTER_CLASS_OPTIONS,
  initialVirtuesForClass,
  SOCIAL_RANK_BY_SPECIES,
} from '../../lib/characterOptions'
import {
  craftIncomeTierForFamily,
  CRAFT_SHOP_DISCOUNT_PERCENT,
  foldLookup,
  getOfficialClassProfile,
  initialToolForCraft,
  isMagicClassProfile,
  MAX_CRAFT_FAMILIES,
  MAX_SPECIALIZATIONS,
  normalizeCraftCompetenceKey,
  OFFICIAL_CRAFT_FAMILIES,
  resolveCanonicalCraftFamily,
} from '../../lib/rpgRulesEngine'
import { api, ApiError } from '../../services/api'
import {
  countVisualLines,
  enforceLineAndCharLimit,
  exceedsLineOrCharLimit,
  LORE_FULL_LIMIT,
  LORE_SUMMARY_LIMIT,
  MAX_LORE_CHARS,
  MAX_LORE_LINES,
  MAX_LORE_SUMMARY_CHARS,
  MAX_LORE_SUMMARY_LINES,
} from '../../lib/loreLimits'
import {
  useCharacterWizardStore,
  type FaithPathChoice,
} from '../../stores/characterWizardStore'
import { CharacterWizardLayout } from './CharacterWizardLayout'

const FAITH_CARDS: Record<FaithPathChoice, { label: string; desc: string }> = {
  luz: {
    label: 'Caminho Iluminado',
    desc: 'Fé da Luz. Escolha uma catedral publicada pelo narrador.',
  },
  trevas: {
    label: 'Caminho Negro',
    desc: 'Fé das Trevas. Escolha uma catedral publicada pelo narrador.',
  },
}

function formatClassVirtueBonus(characterClass: string | null): string | null {
  const v = initialVirtuesForClass(characterClass)
  const parts: string[] = []
  if (v.conscience > 0) parts.push(`Consciência +${v.conscience}`)
  if (v.selfControl > 0) parts.push(`Autocontrole +${v.selfControl}`)
  if (v.courage > 0) parts.push(`Coragem +${v.courage}`)
  return parts.length ? parts.join(' · ') : null
}

export default function IdentityStepPage() {
  const store = useCharacterWizardStore()
  const { compendium } = useCompendium()
  const { push } = useToast()
  const showFaithSection = store.faithOrientation !== 'depois' && store.faithOrientation !== null
  const isNoble = store.socialRank === 'Nobre'

  const [craftQuery, setCraftQuery] = useState('')
  const [craftWarning, setCraftWarning] = useState<string | null>(null)

  const initiativeMode = compendium.rules.initiativeRule ?? 'by_class'
  const classProfile = useMemo(
    () => getOfficialClassProfile(store.characterClass),
    [store.characterClass],
  )

  // Mescla condições sociais padrão da espécie com condições do grupo Social e Sociais no catálogo
  const ranks = useMemo(() => {
    const base = [...(SOCIAL_RANK_BY_SPECIES[store.species ?? ''] ?? [])]
    const seen = new Set(base.map((s) => foldLookup(s)))
    for (const cond of compendium.conditions) {
      const grpFold = foldLookup(cond.groupName ?? (typeof cond.metadata?.rawGroup === 'string' ? cond.metadata.rawGroup : ''))
      if (grpFold !== 'social' && grpFold !== 'sociais') continue
      if (/fera de baixo escal/i.test(cond.name)) continue
      const target = foldLookup(String(cond.metadata?.targetScope ?? ''))
      const matchesSpecies =
        !target ||
        target.includes('todos') ||
        target.includes('todas') ||
        target.includes('qualquer') ||
        target.includes('aprovad') ||
        (store.species === 'mortal' && (target.includes('mortal') || target.includes('humano'))) ||
        (store.species === 'vampiro' && target.includes('vampiro')) ||
        (store.species === 'outros' &&
          (target.includes('outros') ||
            target.includes('elfo') ||
            target.includes('anao') ||
            target.includes('feerico') ||
            target.includes('licantropo')))
      const condFold = foldLookup(cond.name)
      if (matchesSpecies && condFold && !seen.has(condFold)) {
        seen.add(condFold)
        base.push(cond.name)
      }
    }
    return base
  }, [store.species, compendium.conditions])

  // Agrupa os ofícios do catálogo nas 16 famílias oficiais v13
  const craftsByFamily = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        id: string
        key: string
        name: string
        family: string
        competenceKey: string
        description: string
      }>
    >()
    for (const fam of OFFICIAL_CRAFT_FAMILIES) {
      map.set(fam, [])
    }
    for (const c of compendium.crafts) {
      const canonicalFamily =
        resolveCanonicalCraftFamily(c.groupName) ?? ((c.groupName ?? '').trim() || 'Construção e Artesanato')
      const rawComp =
        typeof c.metadata?.competenceKey === 'string' && c.metadata.competenceKey
          ? c.metadata.competenceKey
          : c.parentKey ?? ''
      const compKey = normalizeCraftCompetenceKey(rawComp)
      const list = map.get(canonicalFamily) ?? []
      list.push({
        id: c.id,
        key: c.itemKey ?? c.name,
        name: c.name,
        family: canonicalFamily,
        competenceKey: compKey,
        description: c.description,
      })
      map.set(canonicalFamily, list)
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    }
    return map
  }, [compendium.crafts])

  const competenceLabelMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of [...(compendium.aptitudes ?? []), ...compendium.abilities]) {
      if (row.itemKey) map.set(row.itemKey, row.name)
    }
    return map
  }, [compendium.aptitudes, compendium.abilities])

  const selectedFamilies = store.craftFamilies
  const selectedSpecs = store.craftSpecializations
  const primarySpec = selectedSpecs[0] ?? null
  const primaryFamily =
    resolveCanonicalCraftFamily(primarySpec?.oficioOrigemId) ??
    resolveCanonicalCraftFamily(selectedFamilies[0]) ??
    null
  const starterTool = useMemo(
    () =>
      primaryFamily
        ? initialToolForCraft({
            family: primaryFamily,
            craftKey: primarySpec?.craftKey ?? store.craftKey,
            craftName: primarySpec?.craftName ?? store.craftName,
          })
        : null,
    [primaryFamily, primarySpec?.craftKey, primarySpec?.craftName, store.craftKey, store.craftName],
  )
  const incomeTier = useMemo(() => craftIncomeTierForFamily(primaryFamily), [primaryFamily])

  const classBonusLabel = formatClassVirtueBonus(store.characterClass)

  const faithPath = useCharacterWizardStore((s) => s.faithPath)
  const setFaithPath = useCharacterWizardStore((s) => s.setFaithPath)
  const lockedPath: FaithPathChoice | null =
    store.faithOrientation === 'verdadeira'
      ? 'luz'
      : store.faithOrientation === 'paganismo'
        ? 'trevas'
        : faithPath

  useEffect(() => {
    if (lockedPath && faithPath !== lockedPath) {
      setFaithPath(lockedPath)
    }
  }, [lockedPath, faithPath, setFaithPath])

  const startLevel = store.startLevel
  const setStartLevel = store.setStartLevel
  useEffect(() => {
    if (compendium.rules.allowLevelZero === false && startLevel === 0) {
      setStartLevel(1)
    }
  }, [compendium.rules.allowLevelZero, startLevel, setStartLevel])

  async function handleClassChange(nextClass: string | null) {
    store.setCharacterClass(nextClass)
    if (!nextClass || !store.draftRollToken) return
    const speciesLabel =
      store.species === 'vampiro'
        ? 'Vampiro'
        : store.species === 'mortal'
          ? 'Mortal'
          : store.otherSpeciesKind
            ? `Outras espécies · ${store.otherSpeciesKind}`
            : 'Mortal'
    try {
      const converted = await api.convertCreationRoll({
        draftRollToken: store.draftRollToken,
        characterClass: nextClass,
        species: speciesLabel,
        attributes: store.attributes,
      })
      store.applyServerRollConversion(converted)
    } catch (err) {
      if (err instanceof ApiError && (err.status === 410 || err.code === 'ROLL_TOKEN_EXPIRED')) {
        store.clearExpiredRollsPreservingDraft()
        push('Suas rolagens anteriores expiraram; seus textos foram preservados. Refaça as rolagens vitais na Etapa 04.', 'info')
      }
    }
  }

  const { data: cathedrals = [], isLoading: cathedralsLoading } = useQuery({
    queryKey: ['catalog-cathedrals', lockedPath ?? 'none'],
    queryFn: () => api.getCatalogCathedrals(lockedPath ?? undefined),
    enabled: showFaithSection && !!lockedPath,
  })

  function handleToggleFamily(family: string) {
    const res = store.toggleCraftFamily(family)
    if (res.action === 'removed' && res.removedSpec) {
      const msg = `Especialização “${res.removedSpec.craftName}” removida automaticamente porque o ofício “${family}” foi desmarcado.`
      setCraftWarning(msg)
      push(msg, 'info')
      return
    }
    if (res.action === 'cap_reached') {
      const msg = `Você já escolheu ${MAX_CRAFT_FAMILIES} ofícios. Desmarque um deles para trocar.`
      setCraftWarning(msg)
      return
    }
    setCraftWarning(null)
  }

  function handleToggleSpec(entry: {
    key: string
    name: string
    family: string
    competenceKey: string
  }) {
    const res = store.toggleCraftSpecialization({
      oficioOrigemId: entry.family,
      craftKey: entry.key,
      craftName: entry.name,
      competenceKey: entry.competenceKey || null,
    })
    if (res === 'origin_locked') {
      setCraftWarning(
        `Limite de 1 especialização em “${entry.family}” atingido — escolha a 2ª especialização em outro ofício.`,
      )
      return
    }
    if (res === 'cap_reached') {
      setCraftWarning(
        `Limite máximo de ${MAX_SPECIALIZATIONS} especializações atingido — desmarque uma para selecionar outra.`,
      )
      return
    }
    setCraftWarning(null)
  }

  return (
    <CharacterWizardLayout>
      {showFaithSection && lockedPath ? (
        <Section number="01" title="Dogma Espiritual">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-accent-primary bg-accent-primary/12 px-4 py-4 shadow-[inset_0_0_0_1px_rgba(158,42,43,0.35)]">
              <span className="font-serif text-base text-on-surface">{FAITH_CARDS[lockedPath].label}</span>
              <span className="mt-1 block text-xs leading-relaxed text-on-surface-variant">
                {FAITH_CARDS[lockedPath].desc}
              </span>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-border-subtle bg-bg-inset/60 p-4">
            <p className="text-[10px] font-bold tracking-wider text-secondary uppercase">
              Catedrais
            </p>
            {cathedralsLoading ? (
              <p className="mt-2 text-sm text-on-surface-variant">Carregando catedrais…</p>
            ) : cathedrals.length === 0 ? (
              <p className="mt-2 text-sm text-on-surface-variant">
                Nenhuma catedral neste caminho. O narrador cadastra em Referências → Religiões, com o alinhamento Luz ou Trevas.
              </p>
            ) : (
              <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {cathedrals.map((c) => {
                  const selected = store.cathedralId === c.id
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => store.setCathedral(c.id, c.name)}
                        className={`h-full w-full rounded-lg border px-3 py-2.5 text-left text-xs transition ${
                          selected
                            ? 'border-accent-primary bg-accent-primary/12 text-text-primary shadow-[inset_0_0_0_1px_rgba(158,42,43,0.35)]'
                            : 'border-border-subtle bg-surface text-text-secondary hover:border-border-strong hover:bg-surface-elevated'
                        }`}
                      >
                        <p className="text-sm font-medium text-on-surface">{c.name}</p>
                        {c.precepts.length ? (
                          <p className="mt-1 text-[10px] text-on-surface-variant">{c.precepts.join(' · ')}</p>
                        ) : null}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </Section>
      ) : null}

      <Section number={showFaithSection ? '02' : '01'} title="Registro">
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label="Nome de Batismo ou Nome de Guerra"
            required
            value={store.name}
            maxLength={120}
            onChange={(v) => store.setIdentity({ name: v })}
            placeholder="Ex.: Aldric von Carstein"
          />
          <Field
            label="Apelido ou alcunha · 1 opcional"
            value={store.title}
            maxLength={80}
            onChange={(v) => store.setIdentity({ title: v })}
            placeholder="Uma identidade pela qual é conhecido"
          />

          <label className="block">
            <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
              Condição social
            </span>
            <select
              className="input-feudal mt-1 normal-case"
              value={store.socialRank ?? ''}
              onChange={(e) => store.setSocialRank(e.target.value || null)}
            >
              <option value="">Selecionar…</option>
              {ranks.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
              Classe
            </span>
            <select
              id="wizard-class-select"
              className="input-feudal mt-1 normal-case"
              value={store.characterClass ?? ''}
              onChange={(e) => void handleClassChange(e.target.value || null)}
            >
              <option value="">Selecionar…</option>
              {CHARACTER_CLASS_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {classBonusLabel ? (
              <span className="mt-1 block text-[11px] text-secondary">
                Virtudes automáticas da classe: {classBonusLabel}
              </span>
            ) : null}
          </label>

          {classProfile ? (
            <div className="rounded-lg border border-secondary/35 bg-bg-inset/70 p-3.5 text-xs md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
                <p className="font-serif text-sm text-on-surface">
                  Dados da Classe · <span className="text-secondary">{classProfile.className}</span>
                </p>
                <span className="badge-neutral">{classProfile.type}</span>
              </div>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex h-full flex-col justify-between rounded border border-border-subtle bg-surface px-2.5 py-2">
                  <p className="text-[10px] font-semibold tracking-wider text-text-muted uppercase">Dado HP</p>
                  <p className="mt-0.5 font-serif text-base text-on-surface">{classProfile.hpDie}</p>
                  <p className="text-[10px] text-on-surface-variant">+ Vigor</p>
                </div>
                {isMagicClassProfile(classProfile.className) ? (
                  <div className="flex h-full flex-col justify-between rounded border border-border-subtle bg-surface px-2.5 py-2">
                    <p className="text-[10px] font-semibold tracking-wider text-text-muted uppercase">Dado Mana</p>
                    <p className="mt-0.5 font-serif text-base text-on-surface">{classProfile.manaDie}</p>
                    <p className="text-[10px] text-on-surface-variant">
                      + {classProfile.manaAttribute === 'raciocinio' ? 'Raciocínio' : 'Inteligência'}
                    </p>
                  </div>
                ) : null}
                <div className="flex h-full flex-col justify-between rounded border border-border-subtle bg-surface px-2.5 py-2">
                  <p className="text-[10px] font-semibold tracking-wider text-text-muted uppercase">Dado CA Base</p>
                  <p className="mt-0.5 font-serif text-base text-on-surface">{classProfile.caDie}</p>
                  <p className="text-[10px] text-on-surface-variant">+ itens defensivos</p>
                </div>
                <div className="flex h-full flex-col justify-between rounded border border-border-subtle bg-surface px-2.5 py-2">
                  <p className="text-[10px] font-semibold tracking-wider text-text-muted uppercase">
                    Iniciativa — {initiativeMode === 'uniform' ? 'Regra Única' : 'Por Classe'}
                  </p>
                  <p className="mt-0.5 font-serif text-sm text-on-surface">
                    {initiativeMode === 'uniform'
                      ? classProfile.initiativeUniform.formula
                      : classProfile.initiativeByClass.formula}
                  </p>
                  <p className="text-[10px] text-on-surface-variant">
                    {initiativeMode === 'uniform'
                      ? `Por classe: ${classProfile.initiativeByClass.formula}`
                      : `Regra única: ${classProfile.initiativeUniform.formula}`}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {compendium.rules.allowLevelZero ? (
            <label className="block">
              <span className="field-label">Nível inicial na crônica</span>
              <select
                className="input-feudal"
                value={store.startLevel}
                onChange={(e) => store.setStartLevel(Number(e.target.value) === 1 ? 1 : 0)}
              >
                <option value={0}>Nível 0 — Aprendiz e Iniciante</option>
                <option value={1}>Nível 1</option>
              </select>
            </label>
          ) : null}

          {isNoble ? (
            <Field
              label="Senhor"
              required
              value={store.sire}
              maxLength={160}
              onChange={(v) => store.setIdentity({ sire: v })}
              placeholder="Ex.: Conde Vencel Rikard de Buda"
            />
          ) : null}

          <Field
            label="Feudo, Origem ou Residência"
            value={store.origin}
            maxLength={160}
            onChange={(v) => store.setIdentity({ origin: v })}
            placeholder="Ex.: Abadia de Beladona, Valáquia"
          />
          <Field
            label="Idioma adicional · 1"
            value={store.extraLanguage}
            maxLength={80}
            onChange={(v) => store.setIdentity({ extraLanguage: v })}
            placeholder="Além do idioma comum da região de origem"
          />
          <label className="block md:col-span-2">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="field-label">Resumo da história — aparece no bloco Passado da ficha A4</span>
              <span className="font-mono text-[11px] text-on-surface-variant">
                {countVisualLines(store.loreSummary, LORE_SUMMARY_LIMIT.charsPerLine)} / {MAX_LORE_SUMMARY_LINES}{' '}
                linhas · {store.loreSummary.length} / {MAX_LORE_SUMMARY_CHARS} caracteres
              </span>
            </span>
            <textarea
              className="input-feudal mt-1 min-h-20 normal-case"
              rows={3}
              maxLength={MAX_LORE_SUMMARY_CHARS}
              value={store.loreSummary}
              onChange={(e) =>
                store.setIdentity({
                  loreSummary: enforceLineAndCharLimit(e.target.value, LORE_SUMMARY_LIMIT),
                })
              }
              placeholder="Resumo curto do passado (até 3 linhas / 150 caracteres) exibido diretamente na Folha 2 da ficha A4…"
            />
          </label>
          <label className="block md:col-span-2">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="field-label">Lore completa (opcional — máximo 1 folha A4)</span>
              <span
                className={`font-mono text-[11px] ${
                  exceedsLineOrCharLimit(store.lore, LORE_FULL_LIMIT)
                    ? 'font-semibold text-warning'
                    : 'text-on-surface-variant'
                }`}
              >
                {countVisualLines(store.lore, LORE_FULL_LIMIT.charsPerLine)} / {MAX_LORE_LINES} linhas ·{' '}
                {store.lore.length} / {MAX_LORE_CHARS} caracteres
              </span>
            </span>
            <textarea
              className="input-feudal mt-1 min-h-28 normal-case"
              value={store.lore}
              onChange={(e) => {
                const raw = e.target.value
                const prevWasLegacyOver = exceedsLineOrCharLimit(store.lore, LORE_FULL_LIMIT)
                if (
                  prevWasLegacyOver &&
                  raw.length < store.lore.length &&
                  countVisualLines(raw, LORE_FULL_LIMIT.charsPerLine) <=
                    Math.max(
                      LORE_FULL_LIMIT.maxLines,
                      countVisualLines(store.lore, LORE_FULL_LIMIT.charsPerLine),
                    )
                ) {
                  store.setIdentity({ lore: raw })
                  return
                }
                store.setIdentity({
                  lore: enforceLineAndCharLimit(raw, LORE_FULL_LIMIT),
                })
              }}
              placeholder="Conte a origem do personagem, acontecimentos marcantes, motivações e laços com Valdombra…"
            />
            {exceedsLineOrCharLimit(store.lore, LORE_FULL_LIMIT) ? (
              <span className="mt-1 block text-[11px] text-warning">
                Este rascunho excede o teto atual de {MAX_LORE_LINES} linhas / {MAX_LORE_CHARS} caracteres. Reduza o texto antes de concluir.
              </span>
            ) : null}
          </label>
        </div>
      </Section>

      <Section
        number={showFaithSection ? '03' : '02'}
        title="Ofícios e Especializações"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-on-surface-variant">
            Escolha até <strong>{MAX_CRAFT_FAMILIES} ofícios distintos</strong> — Principal e Secundário, independentes de Classe e Condição social.
          </p>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-semibold ${
              selectedFamilies.length > 0
                ? 'border-secondary/45 bg-secondary/12 text-secondary'
                : 'border-border-subtle bg-bg-inset text-text-muted'
            }`}
          >
            Ofícios escolhidos: {selectedFamilies.length} de {MAX_CRAFT_FAMILIES}
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {OFFICIAL_CRAFT_FAMILIES.map((family) => {
            const idx = selectedFamilies.findIndex(
              (f) => foldLookup(resolveCanonicalCraftFamily(f) ?? f) === foldLookup(family),
            )
            const chosen = idx >= 0
            const reachedFamilyCap = !chosen && selectedFamilies.length >= MAX_CRAFT_FAMILIES
            const count = craftsByFamily.get(family)?.length ?? 0
            const tier = craftIncomeTierForFamily(family)
            return (
              <button
                key={family}
                type="button"
                disabled={reachedFamilyCap}
                aria-pressed={chosen}
                onClick={() => handleToggleFamily(family)}
                className={`flex flex-col justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition ${
                  chosen
                    ? 'border-accent-primary bg-accent-primary/14 text-text-primary shadow-[inset_0_0_0_1px_rgba(158,42,43,0.35)]'
                    : reachedFamilyCap
                      ? 'cursor-not-allowed border-border-subtle bg-bg-inset/40 text-text-muted opacity-50'
                      : 'cursor-pointer border-border-subtle bg-surface text-text-secondary hover:border-border-strong hover:bg-surface-elevated hover:text-text-primary'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span className="font-medium leading-snug">{family}</span>
                  {chosen ? (
                    <span className="shrink-0 rounded bg-accent-primary px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white uppercase">
                      {idx === 0 ? 'Principal' : 'Secundário'}
                    </span>
                  ) : null}
                </div>
                <span className="mt-1.5 text-[10px] text-on-surface-variant">
                  {count} esp. · {tier?.label}
                </span>
              </button>
            )
          })}
        </div>

        {craftWarning ? (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 px-3.5 py-2.5 text-xs text-warning"
          >
            <span className="material-symbols-outlined shrink-0 text-base" aria-hidden="true">
              warning
            </span>
            <span>{craftWarning}</span>
          </div>
        ) : null}

        {/* Bloco dinâmico logo abaixo dos ofícios escolhidos */}
        <div className="mt-5 rounded-lg border border-border-subtle bg-bg-inset/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2.5">
            <div>
              <h3 className="font-serif text-base text-on-surface">
                Especializações dos Ofícios Escolhidos — até {MAX_SPECIALIZATIONS}, sendo 1 por ofício
              </h3>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Ao escolher 2 ofícios acima, selecione 1 especialização em cada um deles para ativar ambos na ficha.
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                selectedSpecs.length >= MAX_SPECIALIZATIONS
                  ? 'border-success/40 bg-success/12 text-success'
                  : 'border-accent-primary/40 bg-accent-primary/12 text-text-primary'
              }`}
              role="status"
            >
              Especializações selecionadas: {selectedSpecs.length} de {MAX_SPECIALIZATIONS}
            </span>
          </div>

          {selectedFamilies.length === 0 ? (
            <p className="mt-3 text-xs text-on-surface-variant">
              Selecione 1 ou 2 ofícios acima para visualizar e escolher suas especializações.
            </p>
          ) : (
            <>
              <div className="mt-3">
                <input
                  aria-label="Filtrar especializações dos ofícios escolhidos"
                  className="input-feudal w-full max-w-md normal-case"
                  placeholder="Filtrar especialização — ex. Ferreiro, Herbalista, Escriba…"
                  value={craftQuery}
                  onChange={(e) => setCraftQuery(e.target.value)}
                />
              </div>

              <div className="mt-4 space-y-4">
                {selectedFamilies.map((family, famIdx) => {
                  const famFold = foldLookup(resolveCanonicalCraftFamily(family) ?? family)
                  const chosenInFamily = selectedSpecs.find(
                    (s) => foldLookup(resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId) === famFold,
                  )
                  const q = foldLookup(craftQuery)
                  const allOptions = craftsByFamily.get(family) ?? []
                  const visibleOptions = q
                    ? allOptions.filter(
                        (opt) =>
                          foldLookup(opt.name).includes(q) ||
                          foldLookup(opt.description).includes(q) ||
                          foldLookup(opt.competenceKey).includes(q),
                      )
                    : allOptions

                  return (
                    <div
                      key={family}
                      className="rounded-lg border border-border-subtle bg-surface p-3.5"
                    >
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-serif text-sm font-semibold text-on-surface">
                            {family}
                          </span>
                          <span className="badge-neutral">
                            {famIdx === 0 ? 'Ofício Principal' : 'Ofício Secundário'}
                          </span>
                        </div>
                        <span className="text-[11px] text-secondary">
                          {chosenInFamily ? `1 de 1 · ${chosenInFamily.craftName}` : '0 de 1 selecionada'}
                        </span>
                      </div>

                      {chosenInFamily ? (
                        <p className="mb-2.5 flex items-center gap-1.5 rounded border border-secondary/35 bg-secondary/10 px-2.5 py-1.5 text-[11px] text-secondary">
                          <span className="material-symbols-outlined text-sm" aria-hidden="true">lock</span>
                          Limite de 1 especialização neste ofício atingido — escolha a 2ª especialização em outro ofício.
                        </p>
                      ) : null}

                      {visibleOptions.length === 0 ? (
                        <p className="text-xs text-on-surface-variant">
                          Nenhuma especialização encontrada para este filtro em {family}.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {visibleOptions.map((opt) => {
                            const isSelected = selectedSpecs.some(
                              (s) => foldLookup(s.craftKey) === foldLookup(opt.key),
                            )
                            const lockedBySameOrigin = !isSelected && Boolean(chosenInFamily)
                            const lockedByCap = !isSelected && selectedSpecs.length >= MAX_SPECIALIZATIONS
                            const isDisabled = lockedBySameOrigin || lockedByCap
                            const compDisplay =
                              competenceLabelMap.get(opt.competenceKey) ?? opt.competenceKey

                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={isDisabled}
                                aria-pressed={isSelected}
                                title={
                                  lockedBySameOrigin
                                    ? 'Limite de 1 especialização neste ofício atingido — desmarque a atual ou escolha em outro ofício.'
                                    : lockedByCap
                                      ? `Máximo de ${MAX_SPECIALIZATIONS} especializações atingido.`
                                      : opt.description
                                }
                                onClick={() => handleToggleSpec(opt)}
                                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-left text-xs transition ${
                                  isSelected
                                    ? 'cursor-pointer border-accent-primary-hover bg-accent-primary font-semibold text-white shadow-[0_0_10px_-4px_rgba(158,42,43,0.65)]'
                                    : isDisabled
                                      ? 'cursor-not-allowed border-border-subtle bg-bg-inset/40 text-text-muted opacity-45'
                                      : 'cursor-pointer border-border-subtle bg-bg-inset text-text-secondary hover:border-border-strong hover:bg-surface-elevated hover:text-text-primary'
                                }`}
                              >
                                {isDisabled ? (
                                  <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                                    lock
                                  </span>
                                ) : null}
                                <span>{opt.name}</span>
                                {compDisplay ? (
                                  <span
                                    className={`text-[10px] ${
                                      isSelected ? 'text-white/85' : 'text-secondary'
                                    }`}
                                  >
                                    · +1 {compDisplay}
                                  </span>
                                ) : null}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>

        {/* Card resumo dos benefícios concedidos */}
        {selectedFamilies.length > 0 || selectedSpecs.length > 0 ? (
          <div className="mt-4 rounded-lg border border-accent-primary/40 bg-accent-primary/8 p-4 text-xs">
            <p className="font-serif text-sm font-semibold text-on-surface">
              Benefícios Mecânicos dos Ofícios Escolhidos
            </p>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded border border-border-subtle bg-surface/80 p-2.5">
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                  Bônus em Competências
                </p>
                {selectedSpecs.length > 0 ? (
                  <ul className="mt-1 space-y-0.5 text-on-surface">
                    {selectedSpecs.map((spec) => {
                      const comp = spec.competenceKey
                        ? (competenceLabelMap.get(spec.competenceKey) ?? spec.competenceKey)
                        : 'Ofícios'
                      return (
                        <li key={spec.craftKey}>
                          <strong>+1 {comp}</strong>{' '}
                          <span className="text-on-surface-variant">— {spec.craftName}</span>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="mt-1 text-on-surface-variant">Escolha até 2 especializações acima.</p>
                )}
              </div>

              <div className="flex h-full flex-col justify-between rounded border border-border-subtle bg-surface/80 p-2.5">
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                  Ferramenta Inicial — Comum
                </p>
                <p className="mt-1 font-medium text-on-surface">
                  {starterTool ? starterTool.name : '—'}
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  Entregue automaticamente no inventário ao concluir.
                </p>
              </div>

              <div className="flex h-full flex-col justify-between rounded border border-border-subtle bg-surface/80 p-2.5">
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                  Renda entre Sessões
                </p>
                <p className="mt-1 font-medium text-on-surface">
                  {incomeTier ? incomeTier.label : '—'}
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  Baseada no Ofício Principal — {primaryFamily ?? 'nenhum selecionado'}.
                </p>
              </div>

              <div className="flex h-full flex-col justify-between rounded border border-border-subtle bg-surface/80 p-2.5">
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                  Mercado e Reparo
                </p>
                <p className="mt-1 font-medium text-on-surface">
                  −{CRAFT_SHOP_DISCOUNT_PERCENT}% em insumos e serviços
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  Desconto automático e reparo ou produção compatível.
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </Section>
    </CharacterWizardLayout>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  required,
  maxLength,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  required?: boolean
  maxLength?: number
}) {
  return (
    <label className="block">
      <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
        {label}
        {required ? <span className="text-primary"> *</span> : null}
      </span>
      <input
        className="input-feudal mt-1 normal-case"
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  )
}

function Section({
  number,
  title,
  children,
}: {
  number: string
  title: string
  children: ReactNode
}) {
  return (
    <section className="mb-10 last:mb-0">
      <p className="text-[10px] font-bold tracking-[0.2em] text-secondary uppercase">Seção {number}</p>
      <h2 className="mt-1 mb-4 font-serif text-xl text-on-surface md:text-2xl">{title}</h2>
      {children}
    </section>
  )
}
