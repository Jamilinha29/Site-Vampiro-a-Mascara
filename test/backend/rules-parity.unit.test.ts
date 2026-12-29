import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as backendRules from '../../backend/src/services/rpgRulesEngine.js'
import * as frontendRules from '../../frontend/src/lib/rpgRulesEngine.js'
import { resolveServerSheetOrnaments } from '../../backend/src/services/characterSheetPdf.js'
import { listNotificationsForUser } from '../../backend/src/services/notificationStore.js'
import { ensureProfile, updateProfileSettingsAtomic } from '../../backend/src/services/profileStore.js'
import { createScheduledSession } from '../../backend/src/services/sessionsAndCatalogStore.js'

describe('R33 + R16 + R26 — Paridade de regras, ornamentos PDF no servidor e filtro de notificações', () => {
  it('R33: backend e frontend rpgRulesEngine.ts possuem paridade comportamental e de hash SHA-256', () => {
    const backendSrc = readFileSync(
      path.resolve(process.cwd(), 'backend/src/services/rpgRulesEngine.ts'),
      'utf8',
    ).replace(/\r\n/g, '\n')
    const frontendSrc = readFileSync(
      path.resolve(process.cwd(), 'frontend/src/lib/rpgRulesEngine.ts'),
      'utf8',
    ).replace(/\r\n/g, '\n')
    const hashBe = createHash('sha256').update(backendSrc).digest('hex')
    const hashFe = createHash('sha256').update(frontendSrc).digest('hex')
    expect(hashBe).toBe(hashFe)

    // Paridade funcional em funções puras críticas
    expect(backendRules.MAX_CRAFT_FAMILIES).toBe(frontendRules.MAX_CRAFT_FAMILIES)
    expect(backendRules.MAX_SPECIALIZATIONS).toBe(frontendRules.MAX_SPECIALIZATIONS)
    expect(backendRules.MAX_SPECIALIZATIONS_PER_ORIGIN).toBe(frontendRules.MAX_SPECIALIZATIONS_PER_ORIGIN)
    expect(backendRules.totalBronzeFromCoins({ gold: 1, silver: 2, bronze: 35 })).toBe(
      frontendRules.totalBronzeFromCoins({ gold: 1, silver: 2, bronze: 35 }),
    )
    expect(backendRules.normalizeCoinsFromTotalBronze(50235)).toEqual(
      frontendRules.normalizeCoinsFromTotalBronze(50235),
    )
    expect(
      backendRules.getSpeciesTraitsForCharacter({ species: 'Vampiro', clan: 'Brujah', characterClass: 'Cavaleiro' }),
    ).toEqual(
      frontendRules.getSpeciesTraitsForCharacter({ species: 'Vampiro', clan: 'Brujah', characterClass: 'Cavaleiro' }),
    )
  })

  it('R16: resolveServerSheetOrnaments resolve ornamentos locais em memória mantendo payload HTTP enxuto', () => {
    const rawMarkup =
      '<div class="gothic-sheet"><img class="g-page-frame" src="/Impressão_A4/frame.png" /><img class="g-crest-img" src="/Impressão_A4/crest-light.png" /></div>'
    const resolved = resolveServerSheetOrnaments(rawMarkup, '')
    expect(resolved.markup).not.toContain('/Impressão_A4/frame.png')
    expect(resolved.markup).not.toContain('/Impressão_A4/crest-light.png')
    expect(resolved.markup).toContain('data:image/png;base64,')
  })

  it('R26: listNotificationsForUser respeita preferências notifySessions e notifyChronicle', async () => {
    const email = 'notif-pref-test@beladona.test'
    await ensureProfile(email, 'Teste Notif', 'player')
    await createScheduledSession({
      title: 'Sessão Teste Preferência',
      chronicleName: 'Crônica Preferência',
      scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
      narratorEmail: 'narrador.rev@beladona.test',
      listing: 'public',
      modalidade: 'online',
    })

    await updateProfileSettingsAtomic(email, { preferences: { notifySessions: true, notifyChronicle: true } })
    const allEnabled = listNotificationsForUser(email)
    expect(allEnabled.some((n) => n.kind === 'session')).toBe(true)

    await updateProfileSettingsAtomic(email, { preferences: { notifySessions: false, notifyChronicle: false } })
    const muted = listNotificationsForUser(email)
    expect(muted.some((n) => n.kind === 'session')).toBe(false)
    expect(muted.some((n) => n.kind === 'chronicle')).toBe(false)
  })
})
