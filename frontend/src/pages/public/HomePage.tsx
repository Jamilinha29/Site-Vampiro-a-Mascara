import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type TouchEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { BrandLogo } from '../../components/brand/BrandLogo'
import { usePageMeta } from '../../hooks/usePageMeta'
import { isSessionExpired, useAuthStore } from '../../stores/authStore'

const PILLARS = [
  {
    icon: 'badge',
    eyebrow: 'Grimório',
    title: 'Criação guiada em 6 etapas',
    text: 'Monte Vampiros, Caçadores ou Outras espécies com clã, fé, atributos, habilidades próprias, inventário com bônus automáticos e subclasses nos níveis 5 e 7.',
  },
  {
    icon: 'casino',
    eyebrow: 'Mesa virtual ao vivo',
    title: 'Cada ato em tempo real',
    text: 'Confirme presença, entre em mesas abertas ou exclusivas da sua campanha, role dados abertos ou secretos, declare ações e acompanhe ameaças da cena.',
  },
  {
    icon: 'storefront',
    eyebrow: 'Ferreiro',
    title: 'Carteira, loja e leilões',
    text: 'Gerencie ouro, prata e bronze com extrato completo, adquira equipamentos no Mercado e dispute itens raros nos leilões do Ferreiro durante a sessão.',
  },
  {
    icon: 'menu_book',
    eyebrow: 'Glossário',
    title: 'Conhecimento em camadas',
    text: 'Consulte grimórios, amuletos e relíquias da campanha e explore criaturas do Bestiário separadas entre Conhecidas, Classificado e Rumores.',
  },
  {
    icon: 'folder_open',
    eyebrow: 'Arquivos da crônica',
    title: 'Compêndio e memória dos atos',
    text: 'Baixe fichas oficiais por espécie, leia os livros dos clãs no Compêndio e revisite resumos e feitos em Acontecimentos Passados.',
  },
  {
    icon: 'diversity_3',
    eyebrow: 'Alianças',
    title: 'Conecte-se à corte',
    text: 'Encontre aliados e narradores em Alianças, acompanhe mesas exclusivas do seu grupo e exiba suas conquistas no mural.',
  },
] as const

const CHRONICLE_STEPS = [
  {
    step: '01',
    icon: 'person_edit',
    title: 'Forje sua linhagem',
    text: 'Entre com e-mail ou Google, percorra as 6 etapas da ficha guiada e envie seu personagem para a revisão do narrador.',
  },
  {
    step: '02',
    icon: 'diversity_3',
    title: 'Conecte-se à corte',
    text: 'Adicione aliados e mestres em Alianças, confirme presença nas sessões agendadas e prepare seu grupo antes de a cena abrir.',
  },
  {
    step: '03',
    icon: 'auto_stories',
    title: 'Viva cada ato ao vivo',
    text: 'Role dados na mesa virtual, negocie no Ferreiro e acompanhe o Bestiário, o Compêndio e os Acontecimentos Passados.',
  },
] as const

const FOOTER_LINK_COLUMNS = [
  {
    title: 'Crônica',
    links: [
      { label: 'Início', to: '/#topo' },
      { label: 'Universo', to: '/#universo' },
      { label: 'Recursos', to: '/#plataforma' },
      { label: 'Primeiros passos', to: '/#jornada' },
      { label: 'Códice completo', to: '/ajuda/codice' },
      { label: 'Termos de uso', to: '/termos' },
      { label: 'Privacidade (LGPD)', to: '/privacidade' },
    ],
  },
  {
    title: 'Área do Jogador',
    links: [
      { label: 'Entrar na crônica', to: '/auth/login' },
      { label: 'Criar conta', to: '/auth/register' },
      { label: 'Recuperar senha', to: '/auth/recover' },
      { label: 'Painel do jogador', to: '/user' },
      { label: 'Forjar personagem', to: '/user/characters/new/lineage' },
      { label: 'Sessões e mesas', to: '/user/sessions' },
    ],
  },
] as const

const PAGE_CONTAINER = 'w-full min-w-0 px-[clamp(1.25rem,4vw,4.5rem)]'

const FULL_SECTION_CLASS =
  'flex min-h-[calc(100svh-7.5rem)] items-center scroll-mt-32 md:min-h-[calc(100svh-5rem)] md:scroll-mt-[5.5rem]'

const RESOURCES_SECTION_CLASS =
  'flex min-h-[calc(76svh-5rem)] items-center scroll-mt-32 md:min-h-[calc(76svh-5rem)] md:scroll-mt-[5.5rem]'

const NAV_LINKS = [
  { id: 'topo', href: '#topo', label: 'Início' },
  { id: 'universo', href: '#universo', label: 'Universo' },
  { id: 'plataforma', href: '#plataforma', label: 'Recursos' },
  { id: 'jornada', href: '#jornada', label: 'Primeiros passos' },
] as const

type HomeSectionId = (typeof NAV_LINKS)[number]['id']

const SECTION_IDS: readonly HomeSectionId[] = NAV_LINKS.map((item) => item.id)

const NAV_LINK_BASE =
  'relative inline-flex items-center justify-center whitespace-nowrap px-1.5 py-2 font-label-sm text-[11px] font-semibold tracking-[0.15em] uppercase transition-colors duration-180 motion-reduce:transition-none after:absolute after:inset-x-1 after:bottom-0.5 after:h-[2px] after:origin-center after:bg-secondary after:transition-transform after:duration-180 motion-reduce:after:transition-none focus-visible:text-secondary focus-visible:after:scale-x-100 sm:px-2.5 sm:text-[13px] sm:tracking-[0.2em]'

const NAV_LINK_ACTIVE = 'text-secondary after:scale-x-100'
const NAV_LINK_INACTIVE =
  'text-on-surface-variant hover:text-secondary after:scale-x-0 hover:after:scale-x-100'

function isHomeSectionId(value: string): value is HomeSectionId {
  return (SECTION_IDS as readonly string[]).includes(value)
}

function getInitialSectionFromHash(): HomeSectionId {
  if (typeof window === 'undefined') return 'topo'
  const hash = window.location.hash.replace(/^#/, '')
  return isHomeSectionId(hash) ? hash : 'topo'
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function getCarouselCardsPerView(): number {
  if (typeof window === 'undefined') return 3
  const width = window.innerWidth || 1024
  if (width >= 1024) return 3
  if (width >= 768) return 2
  return 1
}

export default function HomePage() {
  usePageMeta({
    title: 'As Crônicas de Beladona — RPG de Fantasia Sombria',
    description:
      'Forje sua ficha guiada em 6 etapas, participe de mesas virtuais ao vivo, negocie no Ferreiro e consulte o acervo de As Crônicas de Beladona.',
  })
  const session = useAuthStore((s) => s.session)
  const logout = useAuthStore((s) => s.logout)
  const activeSession = session && !isSessionExpired(session) ? session : null
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search)
    const rawHash = location.hash.replace(/^#/, '')
    const hashParams = new URLSearchParams(rawHash)
    const authType = (searchParams.get('type') || hashParams.get('type') || '').toLowerCase()
    const hasAuthParams = Boolean(
      searchParams.get('token_hash') ||
        searchParams.get('code') ||
        searchParams.get('error_code') ||
        searchParams.get('error_description') ||
        hashParams.get('access_token') ||
        hashParams.get('token_hash') ||
        hashParams.get('error_description') ||
        authType === 'recovery' ||
        authType === 'signup' ||
        authType === 'magiclink' ||
        authType === 'invite' ||
        authType === 'email_change',
    )
    if (!hasAuthParams) return
    const target = authType === 'recovery' ? '/auth/recover' : '/auth/callback'
    navigate(`${target}${location.search}${location.hash}`, { replace: true })
  }, [location.hash, location.search, navigate])

  const headerRef = useRef<HTMLElement | null>(null)
  const scrollLockUntilRef = useRef(0)
  const [activeSection, setActiveSection] = useState<HomeSectionId>(getInitialSectionFromHash)

  const [pinnedCardKey, setPinnedCardKey] = useState<string | null>(null)
  const touchGestureRef = useRef<{ key: string; x: number; y: number } | null>(null)
  const lastTouchToggleAtRef = useRef(0)

  const carouselTrackRef = useRef<HTMLDivElement | null>(null)
  const carouselSyncLockUntilRef = useRef(0)
  const [cardsPerView, setCardsPerView] = useState<number>(getCarouselCardsPerView)
  const [carouselPage, setCarouselPage] = useState(0)
  const totalCarouselPages = Math.max(1, Math.ceil(PILLARS.length / cardsPerView))
  const safeCarouselPage = Math.min(carouselPage, totalCarouselPages - 1)

  useEffect(() => {
    let rafId = 0

    const syncActiveSection = () => {
      if (Date.now() < scrollLockUntilRef.current) return
      const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 80
      const scrollY = window.scrollY ?? window.pageYOffset ?? 0

      if (scrollY <= 16) {
        setActiveSection('topo')
        return
      }

      const threshold = headerHeight + Math.min((window.innerHeight || 720) * 0.3, 180)
      let current: HomeSectionId = 'topo'

      for (const id of SECTION_IDS) {
        const el = document.getElementById(id)
        if (!el) continue
        if (el.getBoundingClientRect().top <= threshold) {
          current = id
        }
      }

      setActiveSection(current)
    }

    const onScroll = () => {
      if (rafId) return
      rafId = window.requestAnimationFrame(() => {
        rafId = 0
        syncActiveSection()
      })
    }

    const onResize = () => {
      const nextPerView = getCarouselCardsPerView()
      setCardsPerView(nextPerView)
      setCarouselPage((prev) => Math.min(prev, Math.max(0, Math.ceil(PILLARS.length / nextPerView) - 1)))
      onScroll()
    }

    const onHashChange = () => {
      const hash = window.location.hash.replace(/^#/, '')
      if (isHomeSectionId(hash)) {
        setActiveSection(hash)
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    window.addEventListener('hashchange', onHashChange)

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [])

  function scrollToSection(sectionId: HomeSectionId, event?: MouseEvent<HTMLAnchorElement>) {
    if (event) {
      event.preventDefault()
    }

    setActiveSection(sectionId)
    const reduceMotion = prefersReducedMotion()
    scrollLockUntilRef.current = Date.now() + (reduceMotion ? 80 : 650)

    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState(null, '', `#${sectionId}`)
      } catch {
        // ignora ambientes sem history.replaceState disponível
      }

      const target = document.getElementById(sectionId)
      if (target) {
        const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 0
        const top =
          sectionId === 'topo'
            ? 0
            : Math.max(0, target.getBoundingClientRect().top + (window.scrollY ?? 0) - headerHeight)
        try {
          window.scrollTo({
            top,
            behavior: reduceMotion ? 'auto' : 'smooth',
          })
        } catch {
          // fallback para ambientes jsdom sem scrollTo implementado
        }
      }
    }
  }

  function goToCarouselPage(nextPage: number) {
    const clamped = Math.max(0, Math.min(totalCarouselPages - 1, nextPage))
    setCarouselPage(clamped)

    const track = carouselTrackRef.current
    if (!track) return

    const reduceMotion = prefersReducedMotion()
    carouselSyncLockUntilRef.current = Date.now() + (reduceMotion ? 80 : 450)

    const targetCardIndex = Math.min(PILLARS.length - 1, clamped * cardsPerView)
    const targetCard = track.children[targetCardIndex] as HTMLElement | undefined
    const padLeft =
      typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? parseFloat(window.getComputedStyle(track).paddingLeft || '0') || 0
        : 0
    const targetLeft =
      targetCard && targetCard.offsetLeft > 0
        ? Math.max(0, targetCard.offsetLeft - track.offsetLeft - padLeft)
        : clamped * track.clientWidth

    try {
      if (typeof track.scrollTo === 'function') {
        track.scrollTo({
          left: targetLeft,
          behavior: reduceMotion ? 'auto' : 'smooth',
        })
      } else {
        track.scrollLeft = targetLeft
      }
    } catch {
      track.scrollLeft = targetLeft
    }
  }

  function handleCarouselScroll() {
    if (Date.now() < carouselSyncLockUntilRef.current) return
    const track = carouselTrackRef.current
    if (!track || track.clientWidth <= 0) return
    const maxScroll = Math.max(1, track.scrollWidth - track.clientWidth)
    const ratio = Math.max(0, Math.min(1, track.scrollLeft / maxScroll))
    const nextPage = Math.round(ratio * (totalCarouselPages - 1))
    setCarouselPage(nextPage)
  }

  function handleResourceCardFocus(index: number) {
    const pageForCard = Math.floor(index / cardsPerView)
    if (pageForCard !== safeCarouselPage) {
      goToCarouselPage(pageForCard)
    }
  }

  function toggleCardTouch(key: string) {
    lastTouchToggleAtRef.current = Date.now()
    setPinnedCardKey((prev) => (prev === key ? null : key))
  }

  function isInteractiveTarget(target: EventTarget | null): boolean {
    return Boolean((target as HTMLElement | null)?.closest('a, button'))
  }

  function handleCardPointerDown(event: PointerEvent<HTMLElement>, key: string) {
    if (event.pointerType !== 'touch' || isInteractiveTarget(event.target)) return
    touchGestureRef.current = { key, x: event.clientX, y: event.clientY }
  }

  function handleCardPointerUp(event: PointerEvent<HTMLElement>, key: string) {
    if (event.pointerType !== 'touch' || isInteractiveTarget(event.target)) return
    const start = touchGestureRef.current
    touchGestureRef.current = null
    if (start && start.key === key) {
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
      if (moved >= 10) return
    }
    toggleCardTouch(key)
  }

  function handleCardTouchStart(event: TouchEvent<HTMLElement>, key: string) {
    if (isInteractiveTarget(event.target)) return
    const touch = event.changedTouches[0]
    if (!touch) return
    touchGestureRef.current = { key, x: touch.clientX, y: touch.clientY }
  }

  function handleCardTouchEnd(event: TouchEvent<HTMLElement>, key: string) {
    if (isInteractiveTarget(event.target)) return
    if (Date.now() - lastTouchToggleAtRef.current < 250) {
      touchGestureRef.current = null
      return
    }
    const touch = event.changedTouches[0]
    const start = touchGestureRef.current
    touchGestureRef.current = null
    if (touch && start && start.key === key) {
      const moved = Math.hypot(touch.clientX - start.x, touch.clientY - start.y)
      if (moved >= 10) return
    }
    toggleCardTouch(key)
  }

  function handleCardPointerCancel() {
    touchGestureRef.current = null
  }

  const canGoPrev = safeCarouselPage > 0
  const canGoNext = safeCarouselPage < totalCarouselPages - 1

  return (
    <div className="min-h-svh min-h-dvh w-full min-w-0 bg-surface-container-lowest text-on-surface">
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-md focus:border focus:border-secondary focus:bg-surface-container focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-on-surface focus:shadow-lg"
      >
        Pular para o conteúdo principal
      </a>
      <header
        ref={headerRef}
        className="safe-pt sticky top-0 z-50 border-b border-border-subtle bg-bg-base/85 backdrop-blur-md"
        style={{ backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' }}
      >
        <div
          className={`${PAGE_CONTAINER} flex min-h-[5rem] items-center justify-between gap-4 py-2.5 md:grid md:grid-cols-[1fr_auto_1fr]`}
        >
          <Link
            to="/"
            onClick={(event) => scrollToSection('topo', event)}
            className="flex min-w-0 items-center gap-3.5 justify-self-start transition hover:opacity-90"
          >
            <BrandLogo size="sm" withGlow className="h-11 w-11 shrink-0 sm:h-13 sm:w-13" />
            <div className="min-w-0 leading-tight">
              <p className="truncate font-label-sm text-xs font-semibold tracking-[0.18em] text-outline uppercase">
                As Crônicas de
              </p>
              <p className="truncate font-serif text-xl font-semibold text-on-surface sm:text-2xl">Beladona</p>
            </div>
          </Link>

          <nav
            className="hidden items-center justify-center gap-4 justify-self-center md:flex lg:gap-8"
            aria-label="Seções iniciais"
          >
            {NAV_LINKS.map((item) => {
              const isActive = activeSection === item.id
              return (
                <a
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'location' : undefined}
                  onClick={(event) => scrollToSection(item.id, event)}
                  className={`${NAV_LINK_BASE} ${isActive ? NAV_LINK_ACTIVE : NAV_LINK_INACTIVE}`}
                >
                  {item.label}
                </a>
              )
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2 justify-self-end">
            {activeSession ? (
              <>
                <Link
                  to={activeSession.role === 'admin' || activeSession.role === 'narrator' ? '/admin' : '/user'}
                  className="btn-primary px-3.5 py-2 text-xs sm:px-4"
                >
                  Ir ao painel
                </Link>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="btn-secondary rounded-md tracking-wide normal-case"
                  title="Encerrar sessão atual"
                >
                  Sair
                </button>
              </>
            ) : (
              <Link
                to="/auth/login"
                className="btn-auth-submit px-3.5 py-2 text-xs sm:px-4 sm:text-[13px]"
              >
                Entrar ou Cadastrar
              </Link>
            )}
          </div>
        </div>

        <nav
          className={`${PAGE_CONTAINER} flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-outline-variant/20 py-1.5 sm:gap-x-5 md:hidden`}
          aria-label="Seções iniciais no celular"
        >
          {NAV_LINKS.map((item) => {
            const isActive = activeSection === item.id
            return (
              <a
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'location' : undefined}
                onClick={(event) => scrollToSection(item.id, event)}
                className={`${NAV_LINK_BASE} ${isActive ? NAV_LINK_ACTIVE : NAV_LINK_INACTIVE}`}
              >
                {item.label}
              </a>
            )
          })}
        </nav>
      </header>

      <main id="conteudo-principal">
      <section
        id="topo"
        className={`relative ${FULL_SECTION_CLASS} overflow-hidden border-b border-outline-variant/20`}
      >
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_75%_at_78%_45%,rgba(158,27,45,0.24),transparent_72%)]"
          aria-hidden
        />
        <div className={`${PAGE_CONTAINER} relative grid w-full items-center gap-8 py-12 md:py-16 lg:grid-cols-12 lg:gap-12 lg:py-20`}>
          <div className="lg:col-span-7">
            <p className="flex items-center gap-3 font-label-sm text-xs font-semibold tracking-[0.22em] text-secondary uppercase">
              <span className="h-px w-8 bg-secondary/60" aria-hidden />
              Fantasia sombria · Investigação · RPG
            </p>
            <h1 className="mt-4 font-serif text-4xl leading-[1.06] font-semibold tracking-tight text-on-surface sm:text-5xl lg:text-6xl xl:text-[4.25rem]">
              Há segredos que só a noite{' '}
              <span className="font-normal text-secondary italic">revela.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-on-surface-variant sm:text-lg">
              Forje sua ficha guiada, participe de mesas ao vivo, negocie no Ferreiro e consulte o acervo completo em As
              Crônicas de Beladona.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to={activeSession ? '/user/characters/new/lineage' : '/auth/login'}
                state={activeSession ? undefined : { from: '/user/characters/new/lineage' }}
                className="btn-primary px-5 py-2.5 text-xs sm:text-sm"
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">auto_fix_high</span>
                Forjar personagem
              </Link>
              <Link
                to="/ajuda/codice"
                className="btn-secondary px-5 py-2.5 text-xs sm:text-sm"
              >
                <span className="material-symbols-outlined text-base text-secondary" aria-hidden="true">menu_book</span>
                Consultar o códice
              </Link>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center lg:col-span-5">
            <p className="mb-3 font-label-sm text-xs tracking-[0.28em] text-outline uppercase">
              Sangue · Memória · Poder
            </p>
            <div className="relative flex aspect-square w-56 items-center justify-center sm:w-64 lg:w-72 xl:w-80">
              <div className="pointer-events-none absolute inset-0 rounded-full border border-outline-variant/25" aria-hidden />
              <div
                className="pointer-events-none absolute inset-5 rounded-full border border-secondary/20"
                aria-hidden
              />
              <div
                className="pointer-events-none absolute inset-8 rounded-full bg-primary-container/15 blur-2xl"
                aria-hidden
              />
              <BrandLogo size="hero" withGlow className="relative z-10 h-40 sm:h-48 lg:h-52 xl:h-56" />
            </div>
            <p className="mt-3 font-label-sm text-xs tracking-[0.28em] text-outline uppercase">
              Crônicas de Beladona
            </p>
            <span className="mt-1 text-sm text-secondary/70" aria-hidden>
              ✦
            </span>
          </div>
        </div>
      </section>

      <section
        id="universo"
        className="flex items-center scroll-mt-32 border-b border-border-subtle bg-surface/35 md:scroll-mt-[5.5rem]"
        style={{ paddingBlock: 'clamp(4.5rem, 8vw, 7rem)' }}
      >
        <div className={`${PAGE_CONTAINER} grid w-full items-center gap-10 md:grid-cols-12 lg:gap-14`}>
          <div className="md:col-span-5">
            <p className="font-label-sm text-xs font-semibold tracking-[0.2em] text-secondary uppercase">
              Além do que se vê
            </p>
            <h2 className="mt-2 font-serif text-3xl leading-tight font-semibold text-on-surface sm:text-4xl">
              Entre o conhecido e o <span className="font-normal text-secondary italic">inexplicável.</span>
            </h2>
          </div>
          <div className="space-y-4 md:col-span-7">
            <p className="text-base leading-relaxed text-on-surface-variant">
              Ambientada na Idade das Trevas, a crônica reúne vampiros de diferentes clãs, caçadores mortais e outras
              criaturas ocultas em disputas de poder, pactos de sangue, caminhos de fé e mistérios conduzidos pelo
              narrador.
            </p>
            <p className="text-base leading-relaxed text-on-surface-variant">
              Cada ato encerrado permanece registrado em Acontecimentos Passados, ameaças surgem em camadas no
              Bestiário e cada clã reúne seus próprios livros no Compêndio.
            </p>
            <Link
              to="/ajuda/codice"
              className="btn-secondary mt-3 inline-flex rounded-md border-outline-variant/50 px-5"
            >
              <span className="material-symbols-outlined text-lg text-secondary" aria-hidden="true">menu_book</span>
              Consultar o códice
            </Link>
          </div>
        </div>
      </section>

      <section id="plataforma" className={RESOURCES_SECTION_CLASS}>
        <div className={`${PAGE_CONTAINER} w-full py-12 md:py-14 lg:py-16`}>
          <div className="md:px-14">
            <p className="font-label-sm text-xs font-semibold tracking-[0.2em] text-secondary uppercase">
              Sua mesa, conectada
            </p>
            <h2 className="mt-2 font-serif text-3xl font-semibold text-on-surface sm:text-4xl">
              Tudo o que a sua jornada precisa.
            </h2>
          </div>

          <div
            className="home-carousel-region relative mt-9 md:px-14"
            role="region"
            aria-roledescription="carrossel"
            aria-label="Recursos da crônica"
            data-carousel-page={safeCarouselPage}
          >
            <button
              type="button"
              onClick={() => goToCarouselPage(safeCarouselPage - 1)}
              disabled={!canGoPrev}
              aria-label="Recursos anteriores"
              className="home-carousel-arrow absolute top-1/2 left-0 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-outline-variant/45 bg-surface-container/90 text-on-surface-variant shadow-lg backdrop-blur-sm md:inline-flex"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden>
                chevron_left
              </span>
            </button>

            <div
              ref={carouselTrackRef}
              onScroll={handleCarouselScroll}
              className="home-carousel-track -mx-1 -my-2 flex snap-x snap-mandatory scroll-pl-1 items-stretch gap-6 overflow-x-auto scroll-smooth px-1 py-2"
            >
              {PILLARS.map((card, index) => {
                const cardKey = `resource:${card.title}`
                const isTouchPinned = pinnedCardKey === cardKey
                return (
                  <article
                    key={card.title}
                    tabIndex={0}
                    data-resource-card="true"
                    data-touch-active={isTouchPinned ? 'true' : 'false'}
                    onFocus={() => handleResourceCardFocus(index)}
                    onPointerDown={(event) => handleCardPointerDown(event, cardKey)}
                    onPointerUp={(event) => handleCardPointerUp(event, cardKey)}
                    onPointerCancel={handleCardPointerCancel}
                    onTouchStart={(event) => handleCardTouchStart(event, cardKey)}
                    onTouchEnd={(event) => handleCardTouchEnd(event, cardKey)}
                    onTouchCancel={handleCardPointerCancel}
                    className="home-resource-card w-full shrink-0 snap-start rounded-lg border border-outline-variant/30 bg-surface-container-low/70 p-6 md:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)] lg:p-7"
                  >
                    <span className="home-resource-card__glow" aria-hidden />
                    <div className="relative z-10">
                      <span className="home-resource-card__icon inline-flex h-11 w-11 items-center justify-center rounded-md border border-outline-variant/40 bg-surface-container text-secondary">
                        <span className="material-symbols-outlined text-xl" aria-hidden>
                          {card.icon}
                        </span>
                      </span>
                      <p className="mt-5 font-label-sm text-[11px] tracking-[0.18em] text-outline uppercase">
                        {card.eyebrow}
                      </p>
                      <h3 className="mt-2 font-serif text-xl font-semibold text-on-surface">{card.title}</h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-on-surface-variant">{card.text}</p>
                    </div>
                  </article>
                )
              })}
            </div>

            <button
              type="button"
              onClick={() => goToCarouselPage(safeCarouselPage + 1)}
              disabled={!canGoNext}
              aria-label="Próximos recursos"
              className="home-carousel-arrow absolute top-1/2 right-0 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-outline-variant/45 bg-surface-container/90 text-on-surface-variant shadow-lg backdrop-blur-sm md:inline-flex"
            >
              <span className="material-symbols-outlined text-xl" aria-hidden>
                chevron_right
              </span>
            </button>

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => goToCarouselPage(safeCarouselPage - 1)}
                disabled={!canGoPrev}
                aria-label="Recursos anteriores no celular"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-outline-variant/40 bg-surface-container/80 text-on-surface-variant transition hover:border-[#a48554] hover:text-secondary disabled:opacity-30 md:hidden"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden>
                  chevron_left
                </span>
              </button>

              <div className="flex items-center gap-1" role="tablist" aria-label="Páginas de recursos">
                {Array.from({ length: totalCarouselPages }, (_, idx) => {
                  const isCurrent = idx === safeCarouselPage
                  return (
                    <button
                      key={idx}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      aria-label={`Página ${idx + 1} de recursos`}
                      onClick={() => goToCarouselPage(idx)}
                      className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
                    >
                      <span
                        aria-hidden="true"
                        className={`block h-1.5 rounded-full transition-all duration-180 motion-reduce:transition-none ${
                          isCurrent
                            ? 'w-7 bg-[#a48554]'
                            : 'w-2 bg-outline-variant/55 hover:bg-outline/80'
                        }`}
                      />
                    </button>
                  )
                })}
              </div>

              <button
                type="button"
                onClick={() => goToCarouselPage(safeCarouselPage + 1)}
                disabled={!canGoNext}
                aria-label="Próximos recursos no celular"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-outline-variant/40 bg-surface-container/80 text-on-surface-variant transition hover:border-[#a48554] hover:text-secondary disabled:opacity-30 md:hidden"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden>
                  chevron_right
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section
        id="jornada"
        className={`${FULL_SECTION_CLASS} border-t border-outline-variant/20 bg-surface-container-low/30`}
      >
        <div className={`${PAGE_CONTAINER} w-full py-12 md:py-16 lg:py-20`}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-label-sm text-xs font-semibold tracking-[0.2em] text-secondary uppercase">
                Primeiros passos
              </p>
              <h2 className="mt-2 font-serif text-3xl font-semibold text-on-surface sm:text-4xl">
                Do primeiro registro à mesa ao vivo
              </h2>
            </div>
            <Link
              to="/ajuda/codice"
              className="font-label-sm text-xs tracking-[0.14em] text-secondary uppercase transition hover:underline"
            >
              Ler o códice completo →
            </Link>
          </div>

          <div className="relative mt-8 grid gap-6 md:grid-cols-3 lg:gap-8">
            <div
              className="pointer-events-none absolute top-[2.85rem] right-[16%] left-[16%] hidden h-px bg-gradient-to-r from-border-subtle via-accent-gold/55 to-border-subtle md:block"
              aria-hidden="true"
            />
            {CHRONICLE_STEPS.map((item, stepIdx) => {
              const cardKey = `step:${item.step}`
              const isTouchPinned = pinnedCardKey === cardKey
              return (
                <article
                  key={item.step}
                  tabIndex={0}
                  data-step-card="true"
                  data-touch-active={isTouchPinned ? 'true' : 'false'}
                  onPointerDown={(event) => handleCardPointerDown(event, cardKey)}
                  onPointerUp={(event) => handleCardPointerUp(event, cardKey)}
                  onPointerCancel={handleCardPointerCancel}
                  onTouchStart={(event) => handleCardTouchStart(event, cardKey)}
                  onTouchEnd={(event) => handleCardTouchEnd(event, cardKey)}
                  onTouchCancel={handleCardPointerCancel}
                  className="home-resource-card relative z-10 rounded-lg border border-border-subtle bg-surface/85 p-6 lg:p-8"
                >
                  <span className="home-resource-card__glow" aria-hidden />
                  <div className="relative z-10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="home-resource-card__icon inline-flex h-11 w-11 items-center justify-center rounded-md border border-border-strong bg-bg-inset text-secondary">
                        <span className="material-symbols-outlined text-xl" aria-hidden>
                          {item.icon}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-inset px-2.5 py-0.5 font-label-sm text-[11px] font-semibold tracking-[0.18em] text-secondary">
                        ATO {item.step}
                        {stepIdx < CHRONICLE_STEPS.length - 1 ? (
                          <span className="material-symbols-outlined hidden text-xs text-text-muted md:inline" aria-hidden="true">
                            arrow_forward
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <h3 className="mt-5 font-serif text-xl font-semibold text-on-surface">{item.title}</h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-on-surface-variant">{item.text}</p>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </section>
      </main>

      <footer
        id="suporte"
        className="safe-pb scroll-mt-32 border-t border-border-strong bg-bg-inset pt-12 pb-8 text-on-surface md:scroll-mt-[5.5rem] md:pt-14"
      >
        <div className={PAGE_CONTAINER}>
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="flex flex-col items-start gap-4 lg:col-span-4">
              <Link
                to="/"
                onClick={(event) => scrollToSection('topo', event)}
                className="flex items-center gap-3 transition hover:opacity-90"
              >
                <BrandLogo size="sm" withGlow className="h-12 w-12 shrink-0" />
                <div className="leading-tight">
                  <p className="font-label-sm text-[11px] font-semibold tracking-[0.2em] text-outline uppercase">
                    As Crônicas de
                  </p>
                  <p className="font-serif text-xl font-semibold text-on-surface">Beladona</p>
                </div>
              </Link>
              <p className="max-w-xs text-xs leading-relaxed text-on-surface-variant">
                Crônica sombria de investigação, evolução de personagens e mesas conduzidas ao vivo.
              </p>
            </div>

            <div className="grid gap-8 sm:grid-cols-2 lg:col-span-8">
              {FOOTER_LINK_COLUMNS.map((col) => (
                <div key={col.title}>
                  <p className="font-label-sm text-xs font-bold tracking-[0.18em] text-secondary uppercase">
                    {col.title}
                  </p>
                  <ul className="mt-3.5 space-y-2 text-sm text-on-surface-variant">
                    {col.links.map((item) => {
                      const anchorId = item.to.startsWith('/#') ? item.to.slice(2) : null
                      return (
                        <li key={item.label}>
                          {anchorId ? (
                            <a
                              href={`#${anchorId}`}
                              onClick={
                                isHomeSectionId(anchorId)
                                  ? (event) => scrollToSection(anchorId, event)
                                  : undefined
                              }
                              className="transition hover:text-secondary"
                            >
                              {item.label}
                            </a>
                          ) : !activeSession && (item.to.startsWith('/user') || item.to.startsWith('/admin')) ? (
                            <Link
                              to="/auth/login"
                              state={{ from: item.to }}
                              className="transition hover:text-secondary"
                            >
                              {item.label}
                            </Link>
                          ) : (
                            <Link
                              to={item.to}
                              className="transition hover:text-secondary"
                            >
                              {item.label}
                            </Link>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-5 text-xs text-text-muted">
            <span>© 2026 As Crônicas de Beladona · Desenvolvido por Jamili Gabriela</span>
            <span>Projeto de fã não oficial — World of Darkness Dark Pack · Mesa ao vivo</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
