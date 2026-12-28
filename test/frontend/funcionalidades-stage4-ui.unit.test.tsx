import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../frontend/src/components/ui/ToastProvider'
import { api } from '../../frontend/src/services/api'
import { useAuthStore } from '../../frontend/src/stores/authStore'
import type { ProfileCharacterSummary } from '../../frontend/src/types/profile'

function collectTsxFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...collectTsxFiles(full))
    else if (full.endsWith('.tsx')) out.push(full)
  }
  return out
}

function wrap(ui: React.ReactNode, initialPath = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

const SAMPLE_CHAR: ProfileCharacterSummary = {
  id: 'char-pdf-1',
  name: 'Isolde Alquimista',
  species: 'Vampiro',
  clan: 'Tremere',
  characterClass: 'Arcanista',
  level: 3,
  isPrimary: true,
  hp: { current: 14, max: 16 },
  blood: { current: 2, max: 10 },
  mana: { current: 10, max: 12 },
  will: { current: 5, max: 5 },
  xp: { current: 30, toNext: 100 },
  carryCapacityKg: 25,
  balanceStats: { forca: 2, destreza: 2, vigor: 2, inteligencia: 4, raciocinio: 3, oficios: 2 },
  identity: {
    patrons: [],
    craftKey: 'alquimista',
    craftName: 'Alquimista',
    craftFamilies: ['Saúde e Herbalismo'],
    craftSpecializations: [
      {
        oficioOrigemId: 'Saúde e Herbalismo',
        craftKey: 'alquimista',
        craftName: 'Alquimista',
        competenceKey: 'medicina',
        role: 'primary',
        specialtyLevel: 2,
        knowledgePoints: 6,
        lastMentorName: 'Mestre Alquimista Corvus',
      },
    ],
    editCounts: { house: 0, nature: 0, demeanor: 0, concept: 0, residence: 0 },
  },
  inventory: [],
  createdSkills: [],
}

describe('Funcionalidades Avançadas — Etapa 4 UI: Zero JSON, Pontos de Restauração Visuais, PDF e Mobile', () => {
  beforeEach(() => {
    useAuthStore.setState({
      session: {
        accessToken: 'dev-admin',
        userId: 'adm-1',
        email: 'admin@ci.local',
        displayName: 'Admin',
        role: 'admin',
      },
    })
  })

  afterEach(() => {
    cleanup()
    useAuthStore.setState({ session: null })
    vi.restoreAllMocks()
  })

  it('Regra Global #1 (Zero JSON na UI): nenhuma tela .tsx expõe editor, upload ou download de JSON para o usuário', () => {
    const srcRoot = resolve(process.cwd(), 'frontend', 'src')
    const tsxFiles = collectTsxFiles(srcRoot)
    expect(tsxFiles.length).toBeGreaterThan(20)

    const violations: string[] = []
    const forbiddenPatterns = [
      /accept=["'][^"']*json[^"']*["']/i,
      /\.download\s*=\s*['"][^'"]*\.json['"]/i,
      /Importar catálogo JSON/i,
      /Mapeamento de colunas JSON/i,
      /Exportar meus dados \(JSON\)/i,
      /Importar JSON/i,
    ]
    for (const file of tsxFiles) {
      const content = readFileSync(file, 'utf8')
      for (const re of forbiddenPatterns) {
        if (re.test(content)) {
          violations.push(`${file} matched ${re}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('AdminProfilePage exibe Pontos de Restauração da Campanha 100% visuais (sem upload/download JSON)', async () => {
    const AdminProfilePage = (await import('../../frontend/src/pages/admin/AdminProfilePage')).default
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'adm-1',
      email: 'admin@ci.local',
      displayName: 'Admin Crônica',
      handle: '@admin',
      role: 'admin',
      memberSince: '2026-11-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: {
        fiefOrigin: null,
        narrativePreference: null,
        bio: null,
        visibility: 'court',
        notifySessions: true,
        notifyChronicle: true,
        courtTitle: null,
        chronicleSlogan: null,
        archiveFocus: null,
        defaultRpgTitle: null,
      },
      accountMetrics: { characters: 0, sessions: 1, chronicles: 1, totalXp: 0 },
      lineageStats: { charactersCreated: 0, sessionsParticipated: 0, hoursPlayed: 0, chronicleWins: 0, xpAccumulated: 0, favoriteClass: null },
      characters: [],
    })
    vi.spyOn(api, 'adminMesaActivityStats').mockResolvedValue({
      month: { hoursActive: 4, actsClosed: 1 },
      totalSessions: 1,
    } as never)
    vi.spyOn(api, 'adminListScheduledSessions').mockResolvedValue([])
    vi.spyOn(api, 'adminListRestorePoints').mockResolvedValue([
      {
        id: 'rp-1',
        name: 'Antes do Cerco de Morvain',
        createdAt: '2026-12-15T20:00:00.000Z',
        operatorEmail: 'admin@ci.local',
        counts: { profiles: 3, characters: 4, sessions: 2, wallets: 3 },
      },
    ])
    vi.spyOn(api, 'adminListCharacterReviews').mockResolvedValue([])
    vi.spyOn(api, 'adminListNotices').mockResolvedValue([])
    vi.spyOn(api, 'adminListAchievements').mockResolvedValue([])

    wrap(<AdminProfilePage />)
    expect(await screen.findByText(/Pontos de Restauração da Campanha/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Criar Ponto de Restauração/i })).toBeInTheDocument()
    expect(await screen.findByText('Antes do Cerco de Morvain')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restaurar' })).toBeInTheDocument()
    expect(screen.queryByText(/beladona-backup\.json/i)).not.toBeInTheDocument()
  })

  it('CharacterHubPage exibe botão Baixar Ficha em PDF, abas Grimório/Bancada, alerta de Fome Vampírica e barra mobile de 4 abas', async () => {
    const CharacterHubPage = (await import('../../frontend/src/pages/user/CharacterHubPage')).default
    vi.spyOn(api, 'getMeProfile').mockResolvedValue({
      userId: 'u1',
      email: 'jog@ci.local',
      displayName: 'Jogadora',
      handle: '@jog',
      role: 'player',
      memberSince: '2026-11-01T00:00:00.000Z',
      avatarUrl: null,
      bannerUrl: null,
      badges: [],
      preferences: {
        fiefOrigin: null,
        narrativePreference: null,
        bio: null,
        visibility: 'court',
        notifySessions: true,
        notifyChronicle: true,
        courtTitle: null,
        chronicleSlogan: null,
        archiveFocus: null,
        defaultRpgTitle: null,
      },
      accountMetrics: { characters: 1, sessions: 0, chronicles: 0, totalXp: 30 },
      lineageStats: { charactersCreated: 1, sessionsParticipated: 0, hoursPlayed: 0, chronicleWins: 0, xpAccumulated: 30, favoriteClass: 'Arcanista' },
      characters: [SAMPLE_CHAR],
    })
    vi.spyOn(api, 'getCompendium').mockResolvedValue({
      attributes: [],
      aptitudes: [],
      abilities: [],
      crafts: [],
      resources: [],
      conditions: [],
      classProfiles: [],
      rules: {
        version: 1,
        maxLevel: 10,
        subclassLevel: 5,
        secondarySubclassLevel: 7,
        era: 'fantasia_medieval',
        allowEpochDependent: false,
        allowLevelZero: true,
        initiativeRule: 'by_class',
        enabledOptionalGroups: [],
      },
    })

    wrap(
      <Routes>
        <Route path="/user/characters/:characterId" element={<CharacterHubPage />} />
      </Routes>,
      `/user/characters/${SAMPLE_CHAR.id}?view=ficha`,
    )

    expect(await screen.findByRole('button', { name: /Baixar Ficha A4/i })).toBeInTheDocument()
    expect(screen.getByText(/Fome Vampírica e Compulsão/i)).toBeInTheDocument()
    // Seção 13: gatilhos de combate/espécie ficam exclusivamente na mesa ao vivo, não na ficha comum
    expect(screen.queryByRole('button', { name: /Consumir Reserva de Sangue/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Grimório' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bancada de Ofício' })).toBeInTheDocument()
    const mobileNav = screen.getByRole('navigation', { name: /Navegação rápida mobile da ficha/i })
    expect(mobileNav).toHaveTextContent('Combate')
    expect(mobileNav).toHaveTextContent('Atributos')
    expect(mobileNav).toHaveTextContent('Inventário')
    expect(mobileNav).toHaveTextContent('Grimório')
  }, 15_000)
})
