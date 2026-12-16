import type { ChronicleEntity } from '../../types/chronicle'
import { defaultCreatureStats } from '../../lib/glossaryCatalog'

const STAT_KEYS = [
  { key: 'for' as const, label: 'FOR' },
  { key: 'des' as const, label: 'DES' },
  { key: 'vig' as const, label: 'VIG' },
  { key: 'int' as const, label: 'INT' },
  { key: 'sab' as const, label: 'SAB' },
  { key: 'car' as const, label: 'CAR' },
]

export type MonsterSheetForm = Pick<
  ChronicleEntity,
  | 'creatureSize'
  | 'creatureSpeed'
  | 'creatureSenses'
  | 'defenseNote'
  | 'primaryAttackName'
  | 'primaryAttackDesc'
  | 'secondaryAttackName'
  | 'secondaryAttackDesc'
  | 'sceneTrigger'
  | 'narratorNotes'
  | 'signs'
  | 'weaknesses'
  | 'resistances'
  | 'phasesCount'
  | 'phase2Name'
  | 'baseXp'
  | 'creatureStats'
  | 'passiveTraits'
>

type Props = MonsterSheetForm & {
  passiveText: string
  onChange: (patch: Partial<MonsterSheetForm> & { passiveText?: string }) => void
}

export function GlossaryMonsterSheetFields({
  creatureSize,
  creatureSpeed,
  creatureSenses,
  defenseNote,
  primaryAttackName,
  primaryAttackDesc,
  secondaryAttackName,
  secondaryAttackDesc,
  sceneTrigger,
  narratorNotes,
  signs,
  weaknesses,
  resistances,
  phasesCount,
  phase2Name,
  baseXp,
  creatureStats,
  passiveText,
  onChange,
}: Props) {
  const stats = creatureStats ?? defaultCreatureStats()

  return (
    <div className="space-y-4 rounded border border-secondary/30 bg-surface-container-lowest/30 p-4">
      <p className="font-label-sm text-xs text-secondary uppercase">Ficha tática · bestiário</p>

      <div className="grid gap-3 md:grid-cols-3">
        <label className="block text-xs uppercase text-on-surface-variant">
          Tamanho
          <input
            className="input-feudal mt-1 normal-case"
            value={creatureSize ?? 'Médio'}
            onChange={(e) => onChange({ creatureSize: e.target.value })}
          />
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Velocidade
          <input
            className="input-feudal mt-1 normal-case"
            value={creatureSpeed ?? '9 m'}
            onChange={(e) => onChange({ creatureSpeed: e.target.value })}
          />
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Sentidos
          <input
            className="input-feudal mt-1 normal-case"
            value={creatureSenses ?? 'Visão noturna'}
            onChange={(e) => onChange({ creatureSenses: e.target.value })}
          />
        </label>
      </div>

      <div>
        <p className="text-xs uppercase text-on-surface-variant">Atributos · 1 a 10</p>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {STAT_KEYS.map(({ key, label }) => (
            <label key={key} className="text-center text-[10px] uppercase text-on-surface-variant">
              {label}
              <input
                type="number"
                min={1}
                max={10}
                className="input-feudal mt-1 w-full pl-2 text-center text-sm"
                value={stats[key]}
                onChange={(e) =>
                  onChange({
                    creatureStats: { ...stats, [key]: Math.min(10, Math.max(1, Number(e.target.value) || 1)) },
                  })
                }
              />
            </label>
          ))}
        </div>
      </div>

      <label className="block text-xs uppercase text-on-surface-variant">
        Defesa e armadura na ficha
        <input
          className="input-feudal mt-1 normal-case"
          value={defenseNote ?? ''}
          onChange={(e) => onChange({ defenseNote: e.target.value })}
          placeholder="Ex: 1 pt absorção leve"
        />
      </label>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-xs uppercase text-on-surface-variant">
          Nome do ataque principal
          <input
            className="input-feudal mt-1 normal-case"
            value={primaryAttackName ?? ''}
            onChange={(e) => onChange({ primaryAttackName: e.target.value })}
          />
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Nome do ataque secundário
          <input
            className="input-feudal mt-1 normal-case"
            value={secondaryAttackName ?? ''}
            onChange={(e) => onChange({ secondaryAttackName: e.target.value })}
          />
        </label>
      </div>
      <label className="block text-xs uppercase text-on-surface-variant">
        Descrição do ataque principal
        <textarea
          className="input-feudal textarea-compact mt-1 normal-case"
          value={primaryAttackDesc ?? ''}
          onChange={(e) => onChange({ primaryAttackDesc: e.target.value })}
        />
      </label>
      <label className="block text-xs uppercase text-on-surface-variant">
        Descrição do ataque secundário
        <textarea
          className="input-feudal textarea-compact mt-1 normal-case"
          value={secondaryAttackDesc ?? ''}
          onChange={(e) => onChange({ secondaryAttackDesc: e.target.value })}
        />
      </label>
      <label className="block text-xs uppercase text-on-surface-variant">
        Gatilho de cena
        <textarea
          className="input-feudal textarea-compact mt-1 normal-case"
          value={sceneTrigger ?? ''}
          onChange={(e) => onChange({ sceneTrigger: e.target.value })}
        />
      </label>
      <label className="block text-xs uppercase text-on-surface-variant">
        Traços passivos, um por linha
        <textarea
          className="input-feudal textarea-compact mt-1 normal-case"
          value={passiveText}
          onChange={(e) => onChange({ passiveText: e.target.value })}
          placeholder="Natureza: Colosso"
        />
      </label>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="block text-xs uppercase text-on-surface-variant">
          Fases do Boss (1 ou 2)
          <select
            className="input-feudal mt-1 normal-case"
            value={phasesCount ?? 1}
            onChange={(e) => onChange({ phasesCount: Number(e.target.value) === 2 ? 2 : 1 })}
          >
            <option value={1}>1 Fase</option>
            <option value={2}>2 Fases (Boss)</option>
          </select>
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Nome / Postura na Fase 2
          <input
            className="input-feudal mt-1 normal-case"
            value={phase2Name ?? ''}
            onChange={(e) => onChange({ phase2Name: e.target.value })}
            placeholder="Ex: Forma Desperta"
          />
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          XP Base (inteiro)
          <input
            type="number"
            min={0}
            step={1}
            className="input-feudal mt-1 normal-case"
            value={baseXp ?? 0}
            onChange={(e) => onChange({ baseXp: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
          />
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="block text-xs uppercase text-on-surface-variant">
          Sinais / Indícios (Névoa)
          <input
            className="input-feudal mt-1 normal-case"
            value={signs ?? ''}
            onChange={(e) => onChange({ signs: e.target.value })}
            placeholder="Rastros, cheiro de cinza…"
          />
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Fraquezas (Névoa)
          <input
            className="input-feudal mt-1 normal-case"
            value={weaknesses ?? ''}
            onChange={(e) => onChange({ weaknesses: e.target.value })}
            placeholder="Prata, fogo bento…"
          />
        </label>
        <label className="block text-xs uppercase text-on-surface-variant">
          Resistências (Névoa)
          <input
            className="input-feudal mt-1 normal-case"
            value={resistances ?? ''}
            onChange={(e) => onChange({ resistances: e.target.value })}
            placeholder="Imune a veneno…"
          />
        </label>
      </div>
      <label className="block text-xs uppercase text-on-surface-variant">
        Notas secretas do narrador
        <textarea
          className="input-feudal textarea-compact mt-1 normal-case"
          value={narratorNotes ?? ''}
          onChange={(e) => onChange({ narratorNotes: e.target.value })}
        />
      </label>
    </div>
  )
}
