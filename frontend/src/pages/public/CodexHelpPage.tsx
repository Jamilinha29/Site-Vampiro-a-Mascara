import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrandLogo } from '../../components/brand/BrandLogo'
import { ViewportPageShell } from '../../components/layout/ViewportPageShell'
import { FALLBACK_COMPENDIUM } from '../../hooks/useCompendium'
import { usePageMeta } from '../../hooks/usePageMeta'
import { api, type CompendiumPayload } from '../../services/api'

function buildCodexSections(rules: CompendiumPayload['rules']) {
  const maxLevel = rules.maxLevel ?? 10
  const subclassLevel = rules.subclassLevel ?? 5
  const secondarySubclassLevel = rules.secondarySubclassLevel ?? 7

  return [
    {
      icon: 'vpn_key',
      title: '1. Acesso, conta e segurança',
      items: [
        'Entre com seu e-mail e senha ou conecte sua conta Google; contas novas passam por confirmação de e-mail e podem redefinir a senha pela tela de recuperação ou nas Configurações.',
        'Personalize retrato, banner, nome de usuário, biografia, feudo de origem, preferências narrativas e visibilidade do perfil (Privado por padrão, Corte ou Aberto).',
        'Controle seus dados pessoais (LGPD) diretamente nas Configurações: exporte todas as informações da sua conta em arquivo JSON ou solicite a exclusão definitiva com confirmação.',
        'O Portal do Narrador é restrito exclusivamente a contas com permissão de narrador ou administrador.',
      ],
    },
    {
      icon: 'badge',
      title: '2. Fichas, espécies e evolução',
      items: [
        'Forje personagens em 6 etapas guiadas (Linhagem, Identidade, Arquétipo, Atributos, Habilidades e Consagração) escolhendo entre Vampiros (Sangue), Mortais/Caçadores (Mana) ou Outras espécies como Feéricos (Glamour, Essência dos Sonhos e virtudes Nobreza, Coragem e Esperteza).',
        'Na criação, distribua atributos com prioridade 7 / 5 / 3 (Físico, Social e Mental, de 1 a 5) e aptidões com o teto da iniciação: 2 Talentos, 4 Perícias, 2 Conhecimentos, 1 Especialidade, 1 Ofício, 1 idioma adicional e 1 alcunha opcional.',
        'Os campos de identidade (Casa e legado, Conceito e Residência) permitem até 2 edições pelo jogador; Fé e Clã ficam protegidos e só podem ser alterados pelo narrador.',
        'O inventário conta com 6 slots corporais (Cabeça, Tronco, Mãos, Pés, Anéis e Acessório), carga padrão de 28 kg, durabilidade, ações separadas (Equipar, Usar, Consumir e Descartar), habilidades próprias (com custo de mana ou sangue) e histórico auditável. A impressão da ficha pede a cor do papel (branca, bege ou dark) e sai no modelo gótico da espécie, já preenchido.',
        `A evolução vai do nível 0 ao ${maxLevel}, liberando a Subclasse I no nível ${subclassLevel} e a Subclasse II no nível ${secondarySubclassLevel}. Envie a ficha para revisão do narrador, escolha sua ficha ativa para a mesa e, acima de 10 fichas, fixe até 3 destaques no Início.`,
      ],
    },
    {
      icon: 'casino',
      title: '3. Sessões e mesa ao vivo',
      items: [
        'Explore mesas públicas da corte ou desbloqueie mesas privadas informando o código secreto da sala — após o primeiro desbloqueio válido, você pode sair e retornar sem redigitar até o fechamento ou troca do código pelo mestre.',
        'Para entrar na Mesa ao Vivo, quatro condições precisam estar ativas: sessão não encerrada, participação confirmada por você, horário agendado atingido e sala aberta pelo narrador.',
        'Durante a sessão ao vivo, use a rolagem rápida combinando Atributo + Habilidade ou Ofício (d10), acompanhe Rodada e Iniciativa sincronizadas pelo servidor, Teatro da mente (NPCs em cena), Objetivos do ato, Condições ativas, declarações na Crônica e Espólios.',
        'Se a Vitalidade chegar a 0, vampiros entram em Torpor e demais espécies ficam Incapacitadas, travando combate, habilidades, rolagens e troca de ficha até recuperação. Quando o narrador ativa o Modo Descanso, combates, habilidades e compras da mesa ficam pausados.',
      ],
    },
    {
      icon: 'storefront',
      title: '4. Moedas, Mercado e Ferreiro',
      items: [
        'Sua carteira acompanha saldos reais em ouro, prata e bronze com extrato completo de recompensas, leilões e compras; todas as moedas da plataforma são exclusivamente virtuais e sem valor financeiro real.',
        'No Mercado, equipamentos, consumíveis e serviços de ofício validam estoque em tempo real, requisito de nível e cobrança exata por moeda; para finalizar compras é necessário estar sentado com seu personagem em uma mesa aberta (fora do Modo Descanso).',
        'Dentro da mesa ao vivo, o Ferreiro oferece itens exclusivos da sessão e Leilões em tempo real onde você disputa relíquias em ouro, prata ou bronze e pode acionar Desistir com estorno automático do lance.',
      ],
    },
    {
      icon: 'menu_book',
      title: '5. Glossário, Bestiário e Arquivos',
      items: [
        'O Glossário reúne tomos taumatúrgicos, amuletos, relíquias e crônicas filtráveis por raridade; você pode Salvar no grimório seus favoritos e Vincular à ficha (grimórios viram habilidades próprias; amuletos e relíquias entram direto na ficha escolhida).',
        'O Bestiário revela criaturas em três camadas de conhecimento (Conhecidas, Classificado e Rumores) com atributos, ataques e revelações liberadas para a sua mesa, mantendo em sigilo as notas internas do narrador.',
        'Em Arquivos ficam os Acontecimentos Passados (resumo narrativo, criaturas abatidas e feitos de cada ato encerrado), Fichas oficiais imprimíveis em PDF por espécie e os livros de cada clã no Compêndio — use Renovar links caso algum download temporário expire.',
      ],
    },
    {
      icon: 'group',
      title: '6. Alianças, conquistas e suporte',
      items: [
        'Na aba Alianças, busque jogadores e narradores por nome, nome de usuário ou identificador de aliado, gerencie convites recebidos e enviados e visite perfis públicos da corte conforme a privacidade escolhida por cada membro.',
        'Acompanhe alertas pelo sino de Notificações no topo, desbloqueie conquistas no mural da crônica e visualize suas estatísticas, gráfico radar de 8 eixos e índice de equilíbrio no Perfil.',
        'Precisa de ajuda com acesso, regras legais ou privacidade (LGPD)? Consulte a Política de Privacidade, os Termos de Uso (com Aviso Dark Pack) ou a tela de Recuperação de Senha pelos atalhos abaixo.',
      ],
    },
  ] as const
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
    () => [
      {
        label: 'Progressão',
        value: `Nível 0 ao ${rules.maxLevel ?? 10}`,
        detail: `Subclasse I no nível ${rules.subclassLevel ?? 5} · Subclasse II no ${rules.secondarySubclassLevel ?? 7}`,
      },
      {
        label: 'Atributos iniciais',
        value: 'Prioridade 7 / 5 / 3',
        detail: 'Físico, Social e Mental (escala 1–5 na criação)',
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
    ],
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

        <div className="grid flex-1 gap-4 md:grid-cols-2">
          {codexSections.map((sec) => (
            <section key={sec.title} className="card-surface flex h-full flex-col justify-start space-y-3 p-5 sm:p-6">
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
                  <li key={line} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-secondary" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section id="compendio" className="card-surface space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-label-sm text-xs tracking-[0.18em] text-secondary uppercase">
                Referência Rápida Aprovada
              </p>
              <h2 className="font-serif text-xl text-on-surface">Compêndio de Regras e Exemplos de Mesa</h2>
            </div>
            <input
              aria-label="Filtrar termo no compêndio"
              className="input-feudal w-full max-w-xs pl-3 text-xs normal-case"
              placeholder="Filtrar termo no compêndio…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {PRACTICAL_EXAMPLES.map((ex) => (
              <article
                key={ex.title}
                className="rounded-lg border border-secondary/30 bg-surface-container-lowest/50 p-3.5 text-xs leading-relaxed"
              >
                <h3 className="font-serif text-sm font-semibold text-secondary">{ex.title}</h3>
                <p className="mt-1.5 text-on-surface-variant">{ex.detail}</p>
              </article>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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
                  className={`rounded border px-3 py-1 text-xs font-semibold uppercase transition ${
                    cat === tab.id
                      ? 'border-secondary bg-secondary/15 text-secondary'
                      : 'border-outline-variant/40 text-on-surface-variant hover:border-secondary/40 hover:text-on-surface'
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
            <div className="rounded-lg border border-outline-variant/35 bg-surface-container-low/40 p-4 text-center text-xs text-on-surface-variant">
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
                    className="rounded border border-outline-variant/35 bg-surface-container-low/40 p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-serif text-sm text-on-surface">{entry.name}</span>
                      <span className="shrink-0 rounded border border-secondary/30 px-1.5 py-0.5 text-[10px] uppercase text-secondary">
                        {entry.groupName || 'geral'}
                      </span>
                    </div>
                    <p className="mt-1 text-on-surface-variant">{entry.description}</p>
                    {example ? (
                      <p className="mt-1.5 text-[11px] text-outline italic">Ex.: {example}</p>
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
              Entrar / Cadastrar →
            </Link>
          </div>
        </footer>
      </div>
    </ViewportPageShell>
  )
}
