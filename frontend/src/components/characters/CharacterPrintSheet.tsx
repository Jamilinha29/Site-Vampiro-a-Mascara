import type { ReactNode } from 'react'
import type { ProfileCharacterSummary } from '../../types/profile'
import { resolveResourceProfile, resolveSheetKind, type SheetKind } from '../../lib/characterSheetKind'
import { ABILITY_GROUPS, ATTRIBUTE_GROUPS } from '../../stores/characterWizardStore'
import { SHEET_VIRTUES } from '../../lib/characterSheetStats'
import { resolveCharacterClass } from '../../lib/characterOptions'
import './characterPrint.css'
import type { SheetPrintTheme } from './downloadCharacterSheet'

export type { SheetPrintTheme }

const THEMES: { id: SheetPrintTheme; label: string; hint: string; paper: string; ink: string }[] = [
  { id: 'white', label: 'Branca', hint: 'Letras pretas', paper: '#fbfbf8', ink: '#161616' },
  { id: 'beige', label: 'Bege', hint: 'Letras pretas', paper: '#f0e2c4', ink: '#1a140e' },
  { id: 'dark', label: 'Dark', hint: 'Letras brancas', paper: '#141311', ink: '#f4f0e6' },
]

const MAGIC_CLASSES = new Set(['Clérigo', 'Feiticeiro', 'Bardo', 'Arcanista', 'Devoto'])
const MAGIC_WORD = /cl[eé]rig|feiticeir|arcan|bardo|devoto|mago|maga|brux|necrom|thaumat|invoc|druida/i

const ANTECEDENTS = [
  'Recursos',
  'Refúgio',
  'Domínio',
  'Aliados',
  'Contatos',
  'Influência',
  'Reputação',
  'Mentor',
  'Séquito',
] as const

const BANNER: Record<SheetKind, string> = {
  vampire: 'VAMPÍRICO',
  mortal: 'MORTAL',
  other: 'OUTRAS RAÇAS',
}

type SheetProps = {
  character: ProfileCharacterSummary
  playerName?: string
  theme: SheetPrintTheme
  stamp?: string | null
}

function sheetUsesMagic(character: ProfileCharacterSummary) {
  const names = [resolveCharacterClass(character), character.subclass, character.secondarySubclass]
  return names.some((name) => Boolean(name && (MAGIC_CLASSES.has(name) || MAGIC_WORD.test(name))))
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <section className="gothic-page">
      <div className="g-frame">{children}</div>
    </section>
  )
}

function SheetHeader({ kind }: { kind: SheetKind }) {
  return (
    <header className="g-head">
      <h1 className="g-title">
        <img className="g-orn g-star" src="/Impressão_A4/star.png" alt="" />
        VAMPIRO
        <img className="g-orn g-star" src="/Impressão_A4/star.png" alt="" />
      </h1>
      <p className="g-sub">A MÁSCARA — IDADE DAS TREVAS</p>
      <img className="g-orn g-divider" src="/Impressão_A4/divider.png" alt="" />
      <div className="g-banner-wrap">
        <p className="g-banner">{BANNER[kind]}</p>
      </div>
    </header>
  )
}

function Band({ children }: { children: string }) {
  return (
    <h2 className="g-band">
      <span>{children}</span>
    </h2>
  )
}

function IdLine({ label, value }: { label: string; value?: string | number | null }) {
  const shown = value == null ? '' : String(value).trim()
  return (
    <p className="g-line">
      <span className="g-lab">{label}</span>
      <span className="g-val">{shown}</span>
    </p>
  )
}

function EmptyDots({ count = 5 }: { count?: number }) {
  return (
    <span className="g-dots" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <i key={index} className="g-dot" />
      ))}
    </span>
  )
}

function EmptyMarks({ count, kind }: { count: number; kind: 'sq' | 'drop' }) {
  return (
    <span className="g-track" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <i key={index} className={kind === 'sq' ? 'g-sq' : 'g-drop'} />
      ))}
    </span>
  )
}

function AbilityColumn({ title, labels }: { title: string; labels: string[] }) {
  return (
    <div>
      <h3 className="g-col-title">{title}</h3>
      {labels.map((label) => (
        <div key={label} className="g-ab">
          <span className="g-ab-name">{label}</span>
          <EmptyDots />
        </div>
      ))}
    </div>
  )
}

function WriteLines({ count = 5 }: { count?: number }) {
  return (
    <div className="g-lines">
      {Array.from({ length: count }, (_, index) => (
        <p key={index} className="g-rule-line" />
      ))}
    </div>
  )
}

function InventoryLines() {
  return (
    <div className="g-lines g-inv">
      <div className="g-inv-head">
        <span>Item</span>
        <span>Qtd.</span>
        <span>Descrição</span>
      </div>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="g-inv-row">
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  )
}

function BlankFields({ labels }: { labels: string[] }) {
  return (
    <div className="g-lines">
      {labels.map((label) => (
        <p key={label} className="g-line">
          <span className="g-lab">{label}</span>
          <span className="g-val" />
        </p>
      ))}
    </div>
  )
}

function PageOne({ character, playerName }: { character: ProfileCharacterSummary; playerName?: string }) {
  const kind = resolveSheetKind(character.species)
  const resources = resolveResourceProfile(character.species)
  const virtues = resources.showDreamEssence
    ? [
        { key: 'nobreza', label: 'Nobreza' },
        { key: 'coragem', label: 'Coragem' },
        { key: 'esperteza', label: 'Esperteza' },
      ]
    : SHEET_VIRTUES
  const talentos = ABILITY_GROUPS.find((group) => group.category === 'Talentos')
  const pericias = ABILITY_GROUPS.find((group) => group.category === 'Perícias')
  const conhecimentos = ABILITY_GROUPS.find((group) => group.category === 'Conhecimentos')

  return (
    <Frame>
      <SheetHeader kind={kind} />
      <div className="g-body">
        <div className="g-top">
          <div className="g-portrait">
            {character.portraitUrl ? <img src={character.portraitUrl} alt="" /> : <span>Retrato</span>}
          </div>
          <div className="g-id">
            <div>
              <IdLine label="Nome:" value={character.name} />
              <IdLine label="Jogador:" value={playerName} />
              <IdLine label="Crônica:" value={character.identity?.chronicleName || 'Beladona'} />
              <IdLine label="Natureza:" value={character.identity?.nature} />
              <IdLine label="Comportamento:" value={character.identity?.demeanor} />
              <IdLine label="Conceito:" value={character.identity?.concept} />
            </div>
            <div>
              <IdLine label="Linhagem:" value={character.clan} />
              <IdLine label="Nível:" value={character.level} />
              <IdLine label="Classe:" value={resolveCharacterClass(character)} />
              <IdLine label="CA:" />
              <IdLine label="HP:" />
              <IdLine label="XP:" />
              <IdLine label="Próximo nível:" />
            </div>
          </div>
        </div>

        <section>
          <Band>ATRIBUTOS</Band>
          <div className="g-panel">
            {ATTRIBUTE_GROUPS.map((group) => (
              <div key={group.category} className="g-attr-col">
                <h3>{group.category}</h3>
                {group.items.map((item) => (
                  <div key={item.key} className="g-ab">
                    <span className="g-ab-name">{item.label}</span>
                    <EmptyDots />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>

        <div className="g-vitals">
          <div>
            <strong>Vitalidade</strong>
            <EmptyMarks count={10} kind="sq" />
          </div>
          {resources.showWill ? (
            <div>
              <strong>Força de Vontade</strong>
              <EmptyMarks count={10} kind="sq" />
            </div>
          ) : null}
          {resources.showMana ? (
            <div>
              <strong>{resources.manaLabel}</strong>
              <EmptyMarks count={10} kind="sq" />
            </div>
          ) : null}
          {resources.showDreamEssence ? (
            <div>
              <strong>{resources.secondaryEssenceLabel ?? 'Essência'}</strong>
              <EmptyMarks count={10} kind="sq" />
            </div>
          ) : null}
        </div>

        <section className="g-abilities">
          <Band>HABILIDADES</Band>
          <div className="g-panel">
            <AbilityColumn title="Talentos" labels={talentos?.items.map((item) => item.label) ?? []} />
            <AbilityColumn title="Perícias" labels={pericias?.items.map((item) => item.label) ?? []} />
            <AbilityColumn title="Conhecimentos" labels={conhecimentos?.items.map((item) => item.label) ?? []} />
          </div>
        </section>

        <div className="g-pair g-from-next">
          <div className="g-box">
            <h3>Identidade</h3>
            <BlankFields labels={['Raça', 'Condição social', 'Profissão', 'Facção', 'Senhor', 'Patrono']} />
          </div>
          <div className="g-box">
            <h3>Registro</h3>
            <BlankFields labels={['Religião', 'Residência', 'Idioma adicional', 'Subclasse I', 'Subclasse II']} />
          </div>
        </div>

        <div className="g-bottom">
          {resources.showBlood ? (
            <article>
              <h3>PONTOS DE SANGUE</h3>
              <EmptyMarks count={10} kind="drop" />
            </article>
          ) : null}
          <article>
            <h3>HUMANIDADE</h3>
            <EmptyMarks count={10} kind="sq" />
          </article>
          <article>
            <h3>VIRTUDES</h3>
            {virtues.map((virtue) => (
              <div key={virtue.key} className="g-virtue">
                <span>{virtue.label}</span>
                <EmptyDots />
              </div>
            ))}
          </article>
        </div>
      </div>
    </Frame>
  )
}

function PageTwo({ character }: { character: ProfileCharacterSummary }) {
  const kind = resolveSheetKind(character.species)
  const magic = sheetUsesMagic(character)
  return (
    <Frame>
      <SheetHeader kind={kind} />
      <div className="g-body g-sheet-2">
        <div className="g-pair">
          <div className="g-box">
            <h3>Vantagens</h3>
            <WriteLines />
          </div>
          <div className="g-box">
            <h3>Defeitos</h3>
            <WriteLines />
          </div>
        </div>
        <div className="g-pair">
          <div className="g-box">
            <h3>Antecedentes</h3>
            <div className="g-lines">
              {ANTECEDENTS.map((label) => (
                <div key={label} className="g-ab">
                  <span className="g-ab-name">{label}</span>
                  <EmptyDots />
                </div>
              ))}
            </div>
          </div>
          <div className="g-box">
            <h3>Patrimônio</h3>
            <WriteLines />
          </div>
        </div>
        <div className="g-pair">
          <div className="g-box">
            <h3>Habilidades</h3>
            <WriteLines />
          </div>
          <div className="g-box">
            <h3>Inventário</h3>
            <InventoryLines />
          </div>
        </div>
        <div className="g-pair">
          <div className="g-box">
            <h3>Gastos</h3>
            <p className="g-lab g-lab-block">Dinheiro</p>
            <WriteLines />
          </div>
          <div className="g-box">
            <h3>{magic ? 'Magias' : 'Condições'}</h3>
            <WriteLines />
          </div>
        </div>
        <div className="g-pair g-tall">
          <div className="g-box">
            <h3>História</h3>
            <WriteLines />
          </div>
          <div className="g-box">
            <h3>Descrição</h3>
            <WriteLines />
          </div>
        </div>
      </div>
    </Frame>
  )
}

export function CharacterPrintSheet({ character, playerName, theme }: SheetProps) {
  return (
    <div className="gothic-sheet" data-theme={theme}>
      <PageOne character={character} playerName={playerName} />
      <PageTwo character={character} />
    </div>
  )
}

export function CharacterPrintDialog({
  open,
  theme,
  character,
  playerName,
  onTheme,
  onClose,
  onDownload,
  onPrint,
  downloading = false,
}: {
  open: boolean
  theme: SheetPrintTheme
  character: ProfileCharacterSummary
  playerName?: string
  onTheme: (theme: SheetPrintTheme) => void
  onClose: () => void
  onDownload?: () => void
  onPrint?: () => void
  downloading?: boolean
}) {
  if (!open) return null
  const kind = resolveSheetKind(character.species)
  const handlePrimaryDownload = onDownload ?? onPrint
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-sheet-title"
      onClick={onClose}
    >
      <div
        className="card-surface flex max-h-[92vh] w-full max-w-3xl flex-col gap-4 overflow-hidden p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div>
          <h2 id="download-sheet-title" className="font-headline-sm text-lg text-on-surface">
            Baixar ficha
          </h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            Escolha a cor do papel para baixar duas folhas A4 no modelo {BANNER[kind].toLowerCase()}. Só a
            identificação e o retrato saem preenchidos; o restante fica em branco para anotar na mesa. Você também pode
            salvar direto em PDF pelo navegador.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Cor da ficha">
          {THEMES.map((item) => {
            const selected = theme === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onTheme(item.id)}
                className={`rounded border px-3 py-3 text-left transition ${
                  selected ? 'border-accent-primary ring-1 ring-accent-primary' : 'border-outline-variant/50 hover:border-border-strong'
                }`}
              >
                <span
                  className="mb-2 flex h-12 items-end rounded border px-2 py-1 font-serif text-sm"
                  style={{ background: item.paper, color: item.ink, borderColor: item.ink }}
                >
                  Vampiro
                </span>
                <span className="block text-sm font-semibold text-on-surface">{item.label}</span>
                <span className="block text-xs text-on-surface-variant">{item.hint}</span>
              </button>
            )
          })}
        </div>
        <div className="min-h-0 flex-1 overflow-auto rounded border border-outline-variant/40 bg-black/40 p-3">
          <div style={{ height: 'calc(594mm * 0.38)', width: 'calc(210mm * 0.38)' }} className="mx-auto">
            <div style={{ transform: 'scale(0.38)', transformOrigin: 'top left', width: '210mm' }}>
              <CharacterPrintSheet character={character} playerName={playerName} theme={theme} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          {onPrint && onDownload ? (
            <button type="button" className="btn-secondary text-xs" disabled={downloading} onClick={onPrint}>
              <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">picture_as_pdf</span>
              Salvar em PDF
            </button>
          ) : null}
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={downloading}
            onClick={handlePrimaryDownload}
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">download</span>
            {downloading ? 'Gerando ficha…' : 'Baixar ficha'}
          </button>
        </div>
      </div>
    </div>
  )
}
