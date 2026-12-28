import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BrandLogo } from '../../components/brand/BrandLogo'
import { ViewportPageShell } from '../../components/layout/ViewportPageShell'
import { FALLBACK_COMPENDIUM } from '../../hooks/useCompendium'
import { usePageMeta } from '../../hooks/usePageMeta'
import { api, type CompendiumPayload } from '../../services/api'
import { INITIAL_ATTRIBUTE_POINTS, MAX_INITIAL_ATTRIBUTE } from '../../lib/characterOptions'
import {
  MAX_CHARACTER_LEVEL,
  SECOND_SUBCLASS_CHOICE_LEVEL,
  SUBCLASS_CHOICE_LEVEL,
} from '../../lib/characterProgression'
import {
  INITIAL_APTITUDE_POINTS,
  MAX_APTITUDE_DOTS,
  MAX_CRAFT_FAMILIES,
  MAX_SPECIALIZATIONS,
  MAX_SPECIALIZATIONS_PER_ORIGIN,
} from '../../lib/valdombraRules'

function buildCodexSections(rules: CompendiumPayload['rules']): ReadonlyArray<{
  icon: string
  title: string
  items: ReadonlyArray<{ id: string; content: ReactNode }>
}> {
  const minLevel = rules.allowLevelZero ? 0 : 1
  const maxLevel = rules.maxLevel ?? MAX_CHARACTER_LEVEL
  const subclassLevel = rules.subclassLevel ?? SUBCLASS_CHOICE_LEVEL
  const secondarySubclassLevel = rules.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL

  return [
    {
      icon: 'vpn_key',
      title: '1. Acesso, conta e segurança',
      items: [
        {
          id: 'auth',
          content: (
            <>
              Entre com seu <strong>e-mail e senha</strong> ou conecte sua <strong>conta Google</strong>; contas novas passam por confirmação de e-mail e podem redefinir a senha pela tela de recuperação ou nas Configurações.
            </>
          ),
        },
        {
          id: 'profile',
          content: (
            <>
              Personalize retrato, banner, nome de usuário, biografia, feudo de origem, preferências narrativas e <strong>visibilidade do perfil</strong> (Privado por padrão, Corte ou Aberto).
            </>
          ),
        },
        {
          id: 'lgpd',
          content: (
            <>
              Controle seus dados pessoais (<strong>LGPD</strong>) diretamente nas Configurações: exporte todas as informações da sua conta em relatório legível ou solicite a exclusão definitiva com confirmação.
            </>
          ),
        },
        {
          id: 'admin',
          content: (
            <>
              O <strong>Portal do Narrador</strong> é restrito exclusivamente a contas com permissão de narrador ou administrador.
            </>
          ),
        },
      ],
    },
    {
      icon: 'badge',
      title: '2. Fichas, espécies e evolução',
      items: [
        {
          id: 'wizard',
          content: (
            <>
              Forje personagens em <strong>6 etapas guiadas</strong> — Linhagem, Identidade, Arquétipo, Atributos, <strong>Aptidões</strong> e Consagração — escolhendo entre <strong>Vampiros</strong> com Sangue, <strong>Mortais e Caçadores</strong> ou <strong>Outras espécies</strong> como Feéricos com Glamour, Essência dos Sonhos e virtudes Nobreza, Coragem e Esperteza.
            </>
          ),
        },
        {
          id: 'attrs',
          content: (
            <>
              Na criação, distribua até <strong>{INITIAL_ATTRIBUTE_POINTS} pontos livres entre os 9 atributos</strong> — até {MAX_INITIAL_ATTRIBUTE} pontos em cada atributo — confira as virtudes automáticas e distribua <strong>{INITIAL_APTITUDE_POINTS} pontos iniciais em aptidões</strong> (até {MAX_APTITUDE_DOTS} por aptidão), além de até <strong>{MAX_CRAFT_FAMILIES} famílias de ofício</strong>, até <strong>{MAX_SPECIALIZATIONS} especializações</strong> (máximo de {MAX_SPECIALIZATIONS_PER_ORIGIN} por ofício de origem), 1 idioma adicional e 1 alcunha opcional.
            </>
          ),
        },
        {
          id: 'edits',
          content: (
            <>
              Os campos de identidade como Facção, Conceito e Residência permitem até <strong>2 edições pelo jogador</strong>; <strong>Religião, Linhagem, Atributos, Perícias, Virtudes e Antecedentes</strong> ficam protegidos após a criação e só evoluem por nível ou pelo narrador.
            </>
          ),
        },
        {
          id: 'inv',
          content: (
            <>
              O inventário conta com <strong>6 slots corporais</strong> — Cabeça, Tronco, Mãos, Pés, Anéis e Acessório — carga padrão de <strong>28 kg</strong>, durabilidade, ações separadas de Equipar, Usar, Consumir e Descartar, habilidades próprias e histórico auditável. A opção <strong>Baixar Ficha A4</strong> exporta a ficha completa no modelo gótico da espécie.
            </>
          ),
        },
        {
          id: 'evo',
          content: (
            <>
              A evolução vai do <strong>nível {minLevel} ao {maxLevel}</strong> em curva linear de{' '}
              <strong>+25 XP por nível</strong> (0→1 exige 25 XP, 1→2 exige 50 XP, 2→3 exige 75 XP, até 500 XP no 19→20),
              liberando a <strong>Subclasse I no nível {subclassLevel}</strong> e a{' '}
              <strong>Subclasse II no nível {secondarySubclassLevel}</strong>. Encaminhe a ficha ao narrador quando
              precisar de aprovação ou atualização presencial, escolha sua ficha ativa para a mesa e, acima de 10 fichas,
              fixe até 3 destaques no Início.
            </>
          ),
        },
      ],
    },
    {
      icon: 'casino',
      title: '3. Sessões e mesa ao vivo',
      items: [
        {
          id: 'rooms',
          content: (
            <>
              Explore <strong>mesas públicas</strong> da corte ou desbloqueie <strong>mesas privadas</strong> informando o código secreto da sala — após o primeiro desbloqueio válido, você pode sair e retornar sem redigitar até o fechamento ou troca do código pelo mestre.
            </>
          ),
        },
        {
          id: 'gate',
          content: (
            <>
              Para entrar na <strong>Mesa ao Vivo</strong>, quatro condições precisam estar ativas: sessão não encerrada, participação confirmada por você, horário agendado atingido e sala aberta pelo narrador.
            </>
          ),
        },
        {
          id: 'live',
          content: (
            <>
              Durante a sessão ao vivo, use a <strong>rolagem rápida</strong> combinando Atributo + Habilidade ou Ofício (d10), acompanhe Rodada e Iniciativa sincronizadas pelo servidor, Teatro da mente (NPCs em cena), Objetivos do ato, Condições ativas, declarações na Crônica e Espólios.
            </>
          ),
        },
        {
          id: 'torpor',
          content: (
            <>
              Se a Vitalidade chegar a 0, vampiros entram em <strong>Torpor</strong> e demais espécies ficam <strong>Incapacitadas</strong>, travando combate, habilidades, rolagens e troca de ficha até recuperação. No <strong>Modo Descanso</strong>, combates, habilidades e compras da mesa ficam pausados.
            </>
          ),
        },
      ],
    },
    {
      icon: 'storefront',
      title: '4. Moedas, Mercado e Ferreiro',
      items: [
        {
          id: 'wallet',
          content: (
            <>
              Sua carteira acompanha saldos reais em <strong>ouro, prata e bronze</strong> com extrato completo de recompensas, leilões e compras; todas as moedas da plataforma são exclusivamente virtuais e sem valor financeiro real.
            </>
          ),
        },
        {
          id: 'market',
          content: (
            <>
              No <strong>Mercado</strong>, equipamentos, consumíveis e serviços de ofício validam estoque em tempo real, requisito de nível e cobrança exata por moeda; para finalizar compras é necessário estar sentado com seu personagem em uma mesa aberta (fora do Modo Descanso).
            </>
          ),
        },
        {
          id: 'blacksmith',
          content: (
            <>
              Dentro da mesa ao vivo, o <strong>Ferreiro</strong> oferece itens exclusivos da sessão e <strong>Leilões em tempo real</strong> onde você disputa relíquias em ouro, prata ou bronze e pode acionar Desistir com estorno automático do lance.
            </>
          ),
        },
      ],
    },
    {
      icon: 'menu_book',
      title: '5. Glossário, Bestiário e Arquivos',
      items: [
        {
          id: 'glossary',
          content: (
            <>
              O <strong>Glossário</strong> reúne tomos taumatúrgicos, amuletos, relíquias e crônicas filtráveis por raridade; você pode <strong>Salvar no grimório</strong> seus favoritos e <strong>Vincular à ficha</strong> (grimórios viram habilidades próprias; amuletos e relíquias entram direto na ficha escolhida).
            </>
          ),
        },
        {
          id: 'bestiary',
          content: (
            <>
              O <strong>Bestiário</strong> revela criaturas em três camadas de conhecimento (<strong>Conhecidas, Classificado e Rumores</strong>) com atributos, ataques e revelações liberadas para a sua mesa, mantendo em sigilo as notas internas do narrador.
            </>
          ),
        },
        {
          id: 'downloads',
          content: (
            <>
              Em <strong>Arquivos</strong> ficam os Acontecimentos Passados, Fichas oficiais imprimíveis em PDF por espécie e os livros de cada clã no Compêndio — use <strong>Renovar links</strong> caso algum download temporário expire.
            </>
          ),
        },
      ],
    },
    {
      icon: 'group',
      title: '6. Alianças, conquistas e suporte',
      items: [
        {
          id: 'alliances',
          content: (
            <>
              Na aba <strong>Alianças</strong>, busque jogadores e narradores por nome, nome de usuário ou identificador de aliado, gerencie convites recebidos e enviados e visite perfis públicos da corte conforme a privacidade escolhida por cada membro.
            </>
          ),
        },
        {
          id: 'badges',
          content: (
            <>
              Acompanhe alertas pelo sino de <strong>Notificações</strong> no topo, desbloqueie conquistas no mural da crônica e visualize suas estatísticas, gráfico radar de 8 eixos e índice de equilíbrio no Perfil.
            </>
          ),
        },
        {
          id: 'support',
          content: (
            <>
              Precisa de ajuda com acesso, regras legais ou privacidade sob a LGPD? Consulte a <strong>Política de Privacidade</strong>, os <strong>Termos de Uso</strong> com Aviso Dark Pack ou a tela de <strong>Recuperação de Senha</strong> pelos atalhos abaixo.
            </>
          ),
        },
      ],
    },
  ]
}

const PRACTICAL_EXAMPLES = [
  {
    title: 'Exemplo 1 · Caçada Noturna',
    detail:
      'O vampiro combina Percepção + Investigação ou Furtividade na parada d10 para localizar uma presa discreta. Ao vencer, recupera Pontos de Sangue; falhas críticas podem aplicar condições como Exposto ou Fome Intensa na cena.',
  },
  {
    title: 'Exemplo 2 · Intriga na Corte',
    detail:
      'Em audiência feudal, o jogador soma Manipulação ou Carisma + Etiqueta (ou Especialização em Nobreza) e rola os d10 na mesa ao vivo. Posição social e Ofício registrados na Identidade concedem contexto narrativo direto ao mestre.',
  },
  {
    title: 'Exemplo 3 · Torpor e Condições',
    detail:
      'Quando a Vitalidade chega a 0 em combate, o vampiro entra em Torpor (e mortais ficam Incapacitados), bloqueando ações e troca de ficha até receber vitae, cura ou intervenção do narrador na mesa.',
  },
  {
    title: 'Exemplo 4 · Encerramento de Ato',
    detail:
      'Quando o narrador fecha a sessão, condições temporárias de combate ou cena expiram automaticamente, efeitos medidos em minutos reais pausam até a reabertura e o ato entra no Histórico permanente de cada personagem sentado.',
  },
] as const

const COMPENDIUM_INITIAL_LIMIT = 24

export default function CodexHelpPage() {
  usePageMeta({
    title: 'Códice e Guia Completo · As Crônicas de Beladona',
    description:
      'Guia completo de regras, criação de fichas, mesa ao vivo, economia, privacidade (LGPD) e compêndio oficial de As Crônicas de Beladona.',
  })
  const [compendium, setCompendium] = useState<CompendiumPayload>(FALLBACK_COMPENDIUM)
  const [cat, setCat] = useState<'attributes' | 'abilities' | 'crafts' | 'resources' | 'conditions'>('attributes')
  const [search, setSearch] = useState('')
  const [showAllEntries, setShowAllEntries] = useState(false)

  useEffect(() => {
    let active = true
    void api
      .getCompendium()
      .then((res) => {
        if (active && res?.attributes?.length) setCompendium(res)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const rules = compendium.rules
  const codexSections = useMemo(() => buildCodexSections(rules), [rules])

  const quickHighlights = useMemo(
    () => {
      const minLevel = rules.allowLevelZero ? 0 : 1
      const maxLevel = rules.maxLevel ?? MAX_CHARACTER_LEVEL
      const subclassLevel = rules.subclassLevel ?? SUBCLASS_CHOICE_LEVEL
      const secondarySubclassLevel = rules.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL
      return [
        {
          label: 'Progressão',
          value: `Nível ${minLevel} ao ${maxLevel}`,
          detail: `Subclasse I no nível ${subclassLevel} · Subclasse II no ${secondarySubclassLevel}`,
        },
        {
          label: 'Atributos iniciais',
          value: `${INITIAL_ATTRIBUTE_POINTS} pontos livres`,
          detail: `Distribuídos entre os 9 atributos (máx. ${MAX_INITIAL_ATTRIBUTE} por atributo)`,
        },
        {
          label: 'Equipamento e carga',
          value: '6 slots · 28 kg',
          detail: 'Cabeça, Tronco, Mãos, Pés, Anéis e Acessório',
        },
        {
          label: 'Mesa ao vivo',
          value: '4 travas de entrada',
          detail: 'Sessão ativa, presença, horário atingido e sala aberta',
        },
      ]
    },
    [rules],
  )

  const filteredEntries = useMemo(() => {
    const list = compendium[cat] ?? []
    const q = search.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        (e.groupName ?? '').toLowerCase().includes(q),
    )
  }, [cat, compendium, search])

  const visibleEntries = useMemo(() => {
    if (showAllEntries || search.trim().length > 0) return filteredEntries
    return filteredEntries.slice(0, COMPENDIUM_INITIAL_LIMIT)
  }, [filteredEntries, search, showAllEntries])

  const hasMoreEntries = !search.trim() && filteredEntries.length > COMPENDIUM_INITIAL_LIMIT

  return (
    <ViewportPageShell>
      <div className="flex w-full flex-1 flex-col justify-between gap-6 py-2 text-on-surface">
        <header className="card-surface flex flex-wrap items-center justify-between gap-4 p-6 sm:p-7">
          <Link
            to="/"
            className="group flex min-w-0 items-center gap-3.5 rounded-md transition hover:opacity-90"
            aria-label="Voltar para a página inicial"
            title="Voltar para a página inicial"
          >
            <BrandLogo size="sm" withGlow className="h-12 w-12 shrink-0 transition group-hover:scale-105 sm:h-14 sm:w-14" />
            <div className="min-w-0">
              <p className="font-label-sm text-xs font-semibold tracking-[0.2em] text-secondary uppercase">
                Guia Completo da Crônica
              </p>
              <h1 className="font-headline-lg text-2xl text-on-surface transition group-hover:text-secondary sm:text-3xl">
                Códice de Beladona
              </h1>
            </div>
          </Link>

          <nav aria-label="Atalhos do Códice" className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href="#regras-ativas"
              className="rounded-md border border-outline-variant/50 bg-surface-container-low px-3 py-1.5 font-medium text-on-surface-variant transition hover:border-secondary/60 hover:text-secondary"
            >
              Regras rápidas
            </a>
            <a
              href="#compendio"
              className="rounded-md border border-outline-variant/50 bg-surface-container-low px-3 py-1.5 font-medium text-on-surface-variant transition hover:border-secondary/60 hover:text-secondary"
            >
              Compêndio
            </a>
            <Link
              to="/privacidade"
              className="rounded-md border border-outline-variant/50 bg-surface-container-low px-3 py-1.5 font-medium text-on-surface-variant transition hover:border-secondary/60 hover:text-secondary"
            >
              Privacidade
            </Link>
            <Link
              to="/termos"
              className="rounded-md border border-outline-variant/50 bg-surface-container-low px-3 py-1.5 font-medium text-on-surface-variant transition hover:border-secondary/60 hover:text-secondary"
            >
              Termos
            </Link>
          </nav>
        </header>

        <section
          id="regras-ativas"
          aria-label="Resumo das regras ativas"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {quickHighlights.map((item) => (
            <div
              key={item.label}
              className="card-surface flex flex-col justify-between gap-1.5 border-secondary/25 p-4"
            >
              <p className="font-label-sm text-[11px] font-semibold tracking-[0.14em] text-secondary uppercase">
                {item.label}
              </p>
              <p className="font-serif text-base font-semibold text-on-surface">{item.value}</p>
              <p className="text-xs leading-relaxed text-on-surface-variant">{item.detail}</p>
            </div>
          ))}
        </section>

        <div className="grid flex-1 items-start gap-4 md:grid-cols-2">
          {codexSections.map((sec) => (
            <section key={sec.title} className="card-surface flex flex-col justify-start space-y-3 p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-secondary/40 bg-secondary/10 text-secondary">
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    {sec.icon}
                  </span>
                </span>
                <h2 className="font-serif text-base font-semibold text-on-surface">{sec.title}</h2>
              </div>
              <ul className="space-y-2 text-xs leading-relaxed text-on-surface-variant sm:text-sm">
                {sec.items.map((line) => (
                  <li key={line.id} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-secondary" aria-hidden="true" />
                    <span className="[&_strong]:font-semibold [&_strong]:text-text-primary">{line.content}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section id="compendio" className="card-surface space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-label-sm text-xs tracking-[0.18em] text-secondary uppercase">
                Referência Rápida Aprovada
              </p>
              <h2 className="font-serif text-xl text-on-surface">Compêndio de Regras e Exemplos de Mesa</h2>
            </div>
            <div className="relative w-full max-w-xs">
              <span className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-text-muted" aria-hidden="true">
                search
              </span>
              <input
                aria-label="Filtrar termo no compêndio"
                className="input-feudal input-feudal--icon w-full text-xs normal-case"
                placeholder="Filtrar termo no compêndio…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="font-label-sm text-[11px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              Exemplos práticos de mesa
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {PRACTICAL_EXAMPLES.map((ex) => (
                <article
                  key={ex.title}
                  className="rounded-lg border border-border-subtle bg-bg-inset/70 p-3.5 text-xs leading-relaxed"
                >
                  <h3 className="font-serif text-sm font-semibold text-secondary">{ex.title}</h3>
                  <p className="mt-1.5 text-on-surface-variant">{ex.detail}</p>
                </article>
              ))}
            </div>
          </div>

          <div className="space-y-4 border-t border-border-subtle pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'attributes', label: `Atributos (${compendium.attributes.length})` },
                    { id: 'abilities', label: `Habilidades (${compendium.abilities.length})` },
                    { id: 'crafts', label: `Ofícios (${compendium.crafts.length})` },
                    { id: 'resources', label: `Recursos (${compendium.resources.length})` },
                    { id: 'conditions', label: `Condições (${compendium.conditions.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setCat(tab.id)
                      setShowAllEntries(false)
                    }}
                    className={`tab-feudal py-1.5 uppercase ${
                      cat === tab.id ? 'tab-feudal--active' : ''
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-outline">
                Exibindo {visibleEntries.length} de {filteredEntries.length} termo{filteredEntries.length === 1 ? '' : 's'}
              </span>
            </div>

            {visibleEntries.length === 0 ? (
              <div className="rounded-lg border border-border-subtle bg-bg-inset/50 p-4 text-center text-xs text-on-surface-variant">
                Nenhum termo encontrado nesta categoria para &ldquo;{search.trim()}&rdquo;. Tente outra aba ou limpe a busca.
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleEntries.map((entry) => {
                  const example =
                    entry.metadata && typeof entry.metadata.example === 'string' && entry.metadata.example.trim()
                      ? entry.metadata.example.trim()
                      : ''
                  return (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-border-subtle bg-bg-inset/55 p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-serif text-sm text-on-surface">{entry.name}</span>
                        <span className="badge-gold shrink-0">
                          {entry.groupName || 'geral'}
                        </span>
                      </div>
                      <p className="mt-1 text-on-surface-variant">{entry.description}</p>
                      {example ? (
                        <p className="mt-1.5 text-[11px] text-outline">Ex.: {example}</p>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}

            {hasMoreEntries ? (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setShowAllEntries((prev) => !prev)}
                  className="btn-secondary text-xs"
                >
                  {showAllEntries
                    ? 'Mostrar menos'
                    : `Ver todos os ${filteredEntries.length} termos desta categoria`}
                </button>
              </div>
            ) : null}
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-outline">
          <span>Pronto para iniciar sua jornada? Clique no brasão para voltar ao início ou acesse sua conta.</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/termos" className="text-secondary hover:underline">
              Termos de Uso
            </Link>
            <Link to="/privacidade" className="text-secondary hover:underline">
              Privacidade (LGPD)
            </Link>
            <Link to="/auth/recover" className="text-secondary hover:underline">
              Recuperar senha
            </Link>
            <Link to="/auth/login" className="text-secondary hover:underline">
              Entrar ou Cadastrar →
            </Link>
          </div>
        </footer>
      </div>
    </ViewportPageShell>
  )
}
