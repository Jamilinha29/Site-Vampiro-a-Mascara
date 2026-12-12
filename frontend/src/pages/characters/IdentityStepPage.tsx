import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useCompendium } from '../../hooks/useCompendium'
import {
  CHARACTER_CLASS_OPTIONS,
  SOCIAL_RANK_BY_SPECIES,
} from '../../lib/characterOptions'
import { api } from '../../services/api'
import {
  useCharacterWizardStore,
  wizardHasFaith,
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

export default function IdentityStepPage() {
  const store = useCharacterWizardStore()
  const { compendium } = useCompendium()
  const showFaithSection = store.faithOrientation !== 'depois' && store.faithOrientation !== null
  const hasFaith = wizardHasFaith(store)
  const isNoble = store.socialRank === 'Nobre'

  const [craftFamily, setCraftFamily] = useState('')
  const [craftQuery, setCraftQuery] = useState('')

  // Mescla condições sociais padrão da espécie com condições do grupo Social aprovadas no catálogo
  const ranks = useMemo(() => {
    const base = [...(SOCIAL_RANK_BY_SPECIES[store.species ?? ''] ?? [])]
    const seen = new Set(base.map((s) => s.toLowerCase()))
    for (const cond of compendium.conditions) {
      if ((cond.groupName ?? '').toLowerCase() !== 'social') continue
      if (cond.status && cond.status !== 'approved') continue
      const target = String(cond.metadata?.targetScope ?? '').toLowerCase()
      const matchesSpecies =
        !target ||
        target.includes('aprovad') ||
        (store.species === 'mortal' && target.includes('mortal')) ||
        (store.species === 'vampiro' && target.includes('vampiro')) ||
        (store.species === 'outros' && target.includes('outros'))
      if (matchesSpecies && !seen.has(cond.name.toLowerCase())) {
        seen.add(cond.name.toLowerCase())
        base.push(cond.name)
      }
    }
    return base
  }, [store.species, compendium.conditions])

  const craftFamilies = useMemo(() => {
    const set = new Set<string>()
    for (const c of compendium.crafts) {
      if (c.groupName) set.add(c.groupName)
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [compendium.crafts])

  const filteredCrafts = useMemo(() => {
    const q = craftQuery.trim().toLowerCase()
    return compendium.crafts.filter((c) => {
      if (craftFamily && (c.groupName ?? '') !== craftFamily) return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        (c.groupName ?? '').toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      )
    })
  }, [compendium.crafts, craftFamily, craftQuery])

  const selectedCraftObj = useMemo(
    () => compendium.crafts.find((c) => (c.itemKey ?? c.name) === store.craftKey || c.name === store.craftName) ?? null,
    [compendium.crafts, store.craftKey, store.craftName],
  )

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

  const { data: cathedrals = [], isLoading: cathedralsLoading } = useQuery({
    queryKey: ['catalog-cathedrals', lockedPath ?? 'none'],
    queryFn: () => api.getCatalogCathedrals(lockedPath ?? undefined),
    enabled: showFaithSection && !!lockedPath,
  })

  return (
    <CharacterWizardLayout>
      {showFaithSection && lockedPath ? (
        <Section number="01" title="Dogma Espiritual">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-secondary bg-secondary/10 px-4 py-4">
              <span className="font-serif text-base text-on-surface">{FAITH_CARDS[lockedPath].label}</span>
              <span className="mt-1 block text-xs leading-relaxed text-on-surface-variant">
                {FAITH_CARDS[lockedPath].desc}
              </span>
            </div>
          </div>

          <div className="mt-4 rounded border border-secondary/30 bg-secondary/5 p-4">
            <p className="text-[10px] font-bold tracking-wider text-secondary uppercase">
              Catedrais
            </p>
            {cathedralsLoading ? (
              <p className="mt-2 text-sm text-on-surface-variant">Carregando catedrais…</p>
            ) : cathedrals.length === 0 ? (
              <p className="mt-2 text-sm text-on-surface-variant">
                Nenhuma catedral neste caminho. O narrador cadastra em Referências → Fé, com o caminho Luz ou Trevas.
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
                        className={`w-full rounded border px-3 py-2 text-left text-xs transition ${
                          selected
                            ? 'border-primary-container bg-primary-container/10'
                            : 'border-outline-variant/30 bg-surface-container-lowest/40 hover:border-outline-variant'
                        }`}
                      >
                        <p className="text-sm text-on-surface">{c.name}</p>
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
              className="input-feudal mt-1 pl-4 normal-case"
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
              className="input-feudal mt-1 pl-4 normal-case"
              value={store.characterClass ?? ''}
              onChange={(e) => store.setCharacterClass(e.target.value || null)}
            >
              <option value="">Selecionar…</option>
              {CHARACTER_CLASS_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          {compendium.rules.allowLevelZero ? (
            <label className="block">
              <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
                Nível inicial na crônica
              </span>
              <select
                className="input-feudal mt-1 pl-4 normal-case"
                value={store.startLevel}
                onChange={(e) => store.setStartLevel(Number(e.target.value) === 0 ? 0 : 1)}
              >
                <option value={1}>Nível 1 (Padrão)</option>
                <option value={0}>Nível 0 (Aprendiz / Iniciante)</option>
              </select>
            </label>
          ) : null}

          {isNoble ? (
            <Field
              label="Senhor Feudal / Sire de Sangue"
              required
              value={store.sire}
              maxLength={160}
              onChange={(v) => store.setIdentity({ sire: v })}
              placeholder="Ex.: Conde Vencel Rikard de Buda"
            />
          ) : null}

          {hasFaith ? (
            <Field
              label="Conceito Primordial Sintético"
              value={store.concept}
              maxLength={240}
              onChange={(v) => store.setIdentity({ concept: v })}
              placeholder="Ex.: Diplomata Cruzado Rejeitado"
            />
          ) : null}

          <Field
            label="Feudo / Origem ou Residência"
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
        </div>
      </Section>

      <Section
        number={showFaithSection ? '03' : '02'}
        title="Ofício Principal"
      >
        <p className="mb-3 text-xs text-on-surface-variant">
          1 escolha. Ocupação ou profissão do personagem, independente da Classe e da Condição social.
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block">
            <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
              Família do ofício
            </span>
            <select
              className="input-feudal mt-1 pl-3 normal-case"
              value={craftFamily}
              onChange={(e) => setCraftFamily(e.target.value)}
            >
              <option value="">Todas as famílias ({compendium.crafts.length})</option>
              {craftFamilies.map((fam) => (
                <option key={fam} value={fam}>
                  {fam}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
              Buscar ofício
            </span>
            <input
              className="input-feudal mt-1 pl-3 normal-case"
              placeholder="Ex.: Ferreiro, Boticário, Escriba…"
              value={craftQuery}
              onChange={(e) => setCraftQuery(e.target.value)}
            />
          </label>

          <label className="block">
            <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
              Ofício selecionado
            </span>
            <select
              className="input-feudal mt-1 pl-3 normal-case"
              aria-label="Ofício principal"
              value={store.craftKey ?? ''}
              onChange={(e) => {
                const key = e.target.value
                if (!key) {
                  store.setCraft(null, null)
                  return
                }
                const found = compendium.crafts.find((c) => (c.itemKey ?? c.name) === key)
                store.setCraft(key, found?.name ?? key)
              }}
            >
              <option value="">Sem ofício declarado…</option>
              {filteredCrafts.map((c) => {
                const k = c.itemKey ?? c.name
                return (
                  <option key={c.id} value={k}>
                    {c.name} ({c.groupName})
                  </option>
                )
              })}
            </select>
          </label>
        </div>

        {selectedCraftObj ? (
          <div className="mt-3 rounded border border-secondary/35 bg-secondary/5 px-4 py-3 text-xs">
            <p className="font-serif text-sm text-on-surface">
              {selectedCraftObj.name}{' '}
              <span className="text-secondary">· {selectedCraftObj.groupName}</span>
            </p>
            <p className="mt-1 text-on-surface-variant">{selectedCraftObj.description}</p>
            {selectedCraftObj.parentKey ? (
              <p className="mt-1 text-[11px] text-secondary">
                Competência associada em Aptidões: <code>{selectedCraftObj.parentKey}</code>
              </p>
            ) : null}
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
        className="input-feudal mt-1 pl-4 normal-case"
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
