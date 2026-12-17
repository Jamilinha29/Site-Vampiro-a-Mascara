import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useToast } from '../ui/useToast'
import {
  SPECIALTY_MASTERY_TIERS,
  evaluateCraftActionPermission,
  filterCraftRecipesForCharacter,
  getSpecialtyMasteryTier,
  isItemCompatibleMaterialForRecipe,
  type FieldCraftRecipe,
} from '../../lib/valdombraRules'
import type { ProfileCharacterSummary } from '../../types/profile'

type Props = {
  character: ProfileCharacterSummary
  sessionId?: string
  onCharacterUpdated?: (updated: ProfileCharacterSummary) => void
}

export function CraftWorkbenchPanel({ character, sessionId, onCharacterUpdated }: Props) {
  const { push } = useToast()
  const specs = useMemo(() => {
    const list = character.identity?.craftSpecializations ?? []
    if (list.length > 0) return list
    if (character.identity?.craftKey || character.identity?.craftName) {
      return [
        {
          oficioOrigemId: character.identity.craftFamilies?.[0] ?? 'Ofício',
          craftKey: character.identity.craftKey || character.identity.craftName || 'oficio',
          craftName: character.identity.craftName || character.identity.craftKey || 'Ofício',
          competenceKey: 'oficios',
          role: 'primary' as const,
          specialtyLevel: 0,
          knowledgePoints: 0,
          lastMentorName: null,
          unlockedRecipes: [] as string[],
        },
      ]
    }
    return []
  }, [character.identity])

  const [selectedCraftKey, setSelectedCraftKey] = useState<string>(() => specs[0]?.craftKey ?? '')
  const [targetItemByRecipe, setTargetItemByRecipe] = useState<Record<string, string>>({})
  const [materialByRecipe, setMaterialByRecipe] = useState<Record<string, string>>({})

  const activeSpec =
    specs.find((s) => s.craftKey === selectedCraftKey) ?? specs[0] ?? null
  const tier = getSpecialtyMasteryTier(activeSpec?.specialtyLevel)

  const gearItems = useMemo(
    () =>
      (character.inventory ?? []).filter(
        (i) => i.category === 'weapon' || i.category === 'armor' || i.durability != null,
      ),
    [character.inventory],
  )
  const materialItems = useMemo(
    () => (character.inventory ?? []).filter((i) => (i.quantity ?? 1) > 0),
    [character.inventory],
  )
  const visibleRecipes = useMemo(() => {
    if (!activeSpec) return []
    const families = [
      activeSpec.oficioOrigemId,
      character.identity?.craftFamilies?.[0],
      character.identity?.craftFamilies?.[1],
    ].filter((v): v is string => Boolean(v && v.trim()))
    const forActive = filterCraftRecipesForCharacter(
      activeSpec.oficioOrigemId ? [activeSpec.oficioOrigemId] : families,
    )
    return forActive.length > 0 ? forActive : filterCraftRecipesForCharacter(families)
  }, [activeSpec, character.identity?.craftFamilies])

  const craftMutation = useMutation({
    mutationFn: (recipe: FieldCraftRecipe) =>
      api.executeCharacterCraft(character.id, {
        craftKey: activeSpec?.craftKey,
        recipeKey: recipe.key,
        targetItemId: targetItemByRecipe[recipe.key] || undefined,
        materialItemId: materialByRecipe[recipe.key] || undefined,
        sessionId,
      }),
    onSuccess: (res) => {
      onCharacterUpdated?.(res.character)
      push(
        `${res.outcomeLabel} · 1d20 ${res.roll.d20} + bônus ${res.roll.attribute + res.roll.aptitude + res.roll.specialtyBonus} = ${res.roll.total} contra CD ${res.roll.difficulty}${res.succeeded ? ' · +1 Conhecimento' : ''}`,
        res.succeeded ? 'success' : 'error',
      )
    },
    onError: (err: Error) => {
      push(err.message || 'Falha ao executar na bancada.', 'error')
    },
  })

  if (!activeSpec) {
    return (
      <div className="rounded-lg border border-outline-variant/35 bg-surface-container-low/40 p-5 text-sm text-on-surface-variant">
        Este personagem não possui especializações de ofício cadastradas para usar a Bancada de Ofício.
      </div>
    )
  }

  const knowledgePts = Math.floor(activeSpec.knowledgePoints ?? 0)
  const knowledgeCap = Math.max(5, (tier.level + 1) * 5)
  const knowledgePct = Math.min(100, Math.floor((knowledgePts * 100) / knowledgeCap))

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-secondary/40 bg-surface-container-low/50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
              Bancada de Ofício e Alquimia de Campo
            </p>
            <h3 className="mt-0.5 font-serif text-lg text-on-surface">
              {activeSpec.craftName} · Nv. {tier.level} — {tier.title}
            </h3>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              {activeSpec.oficioOrigemId} · Bônus na área:{' '}
              <strong className="text-secondary">+{tier.bonus}</strong> · Raridade máxima:{' '}
              <strong className="text-on-surface">{tier.maxRarityLabel}</strong>
            </p>
            {activeSpec.lastMentorName ? (
              <p className="mt-0.5 text-[11px] text-secondary">
                Último NPC Mentor: <strong>{activeSpec.lastMentorName}</strong>
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Sem instrução de Mentor ainda — treine com um NPC Mentor da área na mesa para subir de nível.
              </p>
            )}
          </div>

          {specs.length > 1 ? (
            <label className="text-[10px] uppercase text-on-surface-variant">
              Especialidade ativa
              <select
                className="input-feudal mt-1 block py-1.5 text-xs normal-case"
                value={activeSpec.craftKey}
                onChange={(e) => setSelectedCraftKey(e.target.value)}
              >
                {specs.map((s) => {
                  const sTier = getSpecialtyMasteryTier(s.specialtyLevel)
                  return (
                    <option key={s.craftKey} value={s.craftKey}>
                      {s.craftName} · Nv. {sTier.level} — {sTier.title}
                    </option>
                  )
                })}
              </select>
            </label>
          ) : null}
        </div>

        <div className="mt-3 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Conhecimento prático da especialidade</span>
            <strong className="text-secondary">{knowledgePts} pts</strong>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-container-high">
            <div
              className="h-full rounded-full bg-secondary transition-all"
              style={{ width: `${knowledgePct}%` }}
            />
          </div>
          <p className="text-[11px] text-on-surface-variant">{tier.allowedSummary}</p>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-outline-variant/25 pt-2.5">
          {SPECIALTY_MASTERY_TIERS.map((t) => (
            <span
              key={t.level}
              title={t.allowedSummary}
              className={`rounded border px-2 py-0.5 text-[10px] ${
                t.level === tier.level
                  ? 'border-secondary bg-secondary/20 font-semibold text-secondary'
                  : t.level < tier.level
                    ? 'border-success/40 bg-success/10 text-success'
                    : 'border-outline-variant/30 text-on-surface-variant opacity-75'
              }`}
            >
              Nv. {t.level} {t.title} · +{t.bonus}
            </span>
          ))}
        </div>
      </section>

      {visibleRecipes.length === 0 ? (
        <div className="rounded-lg border border-outline-variant/35 bg-surface-container-low/40 p-4 text-xs text-on-surface-variant">
          Nenhuma receita específica cadastrada para a família de ofício {activeSpec.oficioOrigemId}.
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {visibleRecipes.map((recipe) => {
            const perm = evaluateCraftActionPermission({
              specialtyLevel: tier.level,
              actionKind: recipe.actionKind,
              targetRarity: recipe.rarity,
              isPoison: recipe.isPoison,
              requiresSecretRecipe: recipe.requiresSecretRecipe,
              recipeKey: recipe.key,
              unlockedRecipes: activeSpec.unlockedRecipes,
              familyLabel: activeSpec.oficioOrigemId,
            })
            const needsGearTarget =
              recipe.actionKind === 'repair_minor' ||
              recipe.actionKind === 'repair_full' ||
              recipe.actionKind === 'evolve'
            const needsMaterial = recipe.materialKeywords.length > 0
            const compatibleMaterials = needsMaterial
              ? materialItems.filter((item) => isItemCompatibleMaterialForRecipe(item, recipe))
              : []
            const missingMaterial = needsMaterial && compatibleMaterials.length === 0

            return (
              <li
                key={recipe.key}
                className={`flex flex-col justify-between gap-2.5 rounded-lg border p-3.5 ${
                  perm.allowed && !missingMaterial
                    ? 'border-outline-variant/40 bg-surface-container-low/45'
                    : 'border-outline-variant/25 bg-surface-container-lowest/40 opacity-85'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {!perm.allowed || missingMaterial ? (
                        <span
                          className="material-symbols-outlined text-base text-primary"
                          aria-label="Bloqueado"
                        >
                          lock
                        </span>
                      ) : null}
                      <p className="font-serif text-sm font-semibold text-on-surface">{recipe.name}</p>
                    </div>
                    <span className="rounded border border-outline-variant/40 px-1.5 py-0.5 text-[10px] uppercase text-secondary">
                      Nv. {recipe.requiredLevel} · {recipe.rarity}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant">{recipe.description}</p>
                  <p className="text-[11px] text-on-surface-variant">
                    <strong>Insumo:</strong> {recipe.materialLabel} ·{' '}
                    <strong
                      className="cursor-help underline decoration-dotted"
                      title="Classe de Dificuldade — valor mínimo necessário no teste de 1d20 + Ofício"
                    >
                      CD
                    </strong>{' '}
                    {recipe.difficulty}
                  </p>

                  {!perm.allowed ? (
                    <p className="rounded border border-primary/45 bg-primary/10 px-2.5 py-1.5 text-[11px] font-medium text-primary">
                      {perm.reason}
                    </p>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      {needsGearTarget ? (
                        <select
                          aria-label={`Equipamento alvo para ${recipe.name}`}
                          className="input-feudal w-full py-1 pl-2 text-xs normal-case"
                          value={targetItemByRecipe[recipe.key] ?? ''}
                          onChange={(e) =>
                            setTargetItemByRecipe((prev) => ({ ...prev, [recipe.key]: e.target.value }))
                          }
                        >
                          <option value="">Selecionar equipamento automaticamente…</option>
                          {gearItems.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name} · {item.rarity}
                              {item.durability ? ` · ${item.durability.current} de ${item.durability.max}` : ''}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {needsMaterial ? (
                        missingMaterial ? (
                          <p className="rounded border border-primary/45 bg-primary/10 px-2.5 py-1.5 text-[11px] font-medium text-primary">
                            Material necessário ausente na bolsa
                          </p>
                        ) : (
                          <select
                            aria-label={`Material para ${recipe.name}`}
                            className="input-feudal w-full py-1 pl-2 text-xs normal-case"
                            value={materialByRecipe[recipe.key] ?? ''}
                            onChange={(e) =>
                              setMaterialByRecipe((prev) => ({ ...prev, [recipe.key]: e.target.value }))
                            }
                          >
                            <option value="">Detectar material compatível na bolsa…</option>
                            {compatibleMaterials.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name} · {item.quantity ?? item.charges ?? 1} un.
                              </option>
                            ))}
                          </select>
                        )
                      ) : null}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="btn-primary w-full py-1.5 text-xs"
                  disabled={!perm.allowed || missingMaterial || craftMutation.isPending}
                  onClick={() => craftMutation.mutate(recipe)}
                >
                  {!perm.allowed
                    ? `Bloqueado · Requer Nv. ${perm.requiredLevel}`
                    : missingMaterial
                      ? 'Material necessário ausente na bolsa'
                      : craftMutation.isPending
                        ? 'Executando teste…'
                        : `Executar teste — 1d20 + Ofício +${tier.bonus}`}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
