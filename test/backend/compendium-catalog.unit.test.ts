import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  deleteReference,
  hydrateReferenceCatalog,
  kindFromSheet,
  listEffectiveReference,
  mergeReferenceKind,
  listReference,
  previewReferenceKind,
  resetReferenceCatalogForTests,
  upsertReference,
} from '../../backend/src/services/compendiumCatalogStore.js'
import { normalizeRarity } from '../../backend/src/services/catalogSync.js'
import { readJsonFile, writeJsonFile } from '../../backend/src/services/localJsonStorage.js'

const FILE = 'reference-catalog.json'

describe('mergeReferenceKind', () => {
  beforeEach(() => {
    resetReferenceCatalogForTests()
  })

  it('adds new catalog rows without wiping existing ones', async () => {
    await mergeReferenceKind('magic', [{ name: 'Arcana', description: 'Magia arcana' }])
    await mergeReferenceKind('magic', [{ name: 'Divina', description: 'Magia divina' }])
    const names = listReference('magic').map((row) => row.name)
    expect(names).toContain('Arcana')
    expect(names).toContain('Divina')
  })

  it('skips duplicate name with same description', async () => {
    const first = await mergeReferenceKind('relic', [{ name: 'Talismã', description: 'Proteção' }])
    const second = await mergeReferenceKind('relic', [{ name: 'Talismã', description: 'Proteção' }])
    expect(first.added).toBe(1)
    expect(second.skipped).toBe(1)
    expect(listReference('relic').filter((r) => r.name === 'Talismã')).toHaveLength(1)
  })

  it('updates description when name matches but text differs', async () => {
    await mergeReferenceKind('faith', [{ name: 'Luz', description: 'Versão A' }])
    const updated = await mergeReferenceKind('faith', [{ name: 'Luz', description: 'Versão B' }])
    expect(updated.updated).toBe(1)
    expect(listReference('faith').find((r) => r.name === 'Luz')?.description).toBe('Versão B')
  })

  it('deletes an entry from the catalog by id', async () => {
    await mergeReferenceKind('magic', [{ name: 'Necromancia', description: 'Rituais da morte' }])
    const created = listReference('magic').find((r) => r.name === 'Necromancia')
    expect(created).toBeTruthy()
    expect(await deleteReference(created!.id)).toBe(true)
    expect(listReference('magic').some((r) => r.id === created!.id)).toBe(false)
    expect(await deleteReference('inexistente')).toBe(false)
  })
})

describe('reference catalog file snapshot', () => {
  let tmpDir: string | null = null

  beforeEach(() => {
    resetReferenceCatalogForTests()
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beladona-ref-'))
    process.env.BELADONA_DATA_DIR = tmpDir
  })

  afterEach(() => {
    delete process.env.BELADONA_DATA_DIR
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
    tmpDir = null
  })

  it('persists merged rows to local json backup when data dir is configured', async () => {
    await mergeReferenceKind('equipment_type', [{ name: 'Armadura', description: 'Peças de proteção' }])
    const local = readJsonFile<Array<{ name: string }>>(FILE)
    expect(local?.some((row) => row.name === 'Armadura')).toBe(true)
  })

  it('persists edits and deletions across snapshot reloads without resurrecting removed items', async () => {
    const saved = await upsertReference({
      kind: 'magic',
      name: 'Taumaturgia',
      description: 'Versão inicial',
    })
    const edited = await upsertReference({
      id: saved.id,
      kind: 'magic',
      name: 'Taumaturgia',
      description: 'Versão atualizada',
    })
    expect(edited.id).toBe(saved.id)
    expect(readJsonFile<Array<{ id: string; description: string }>>(FILE)).toEqual([
      expect.objectContaining({ id: saved.id, description: 'Versão atualizada' }),
    ])

    const kept = await upsertReference({
      kind: 'magic',
      name: 'Necromancia',
      description: 'Mantida',
    })
    expect(await deleteReference(saved.id)).toBe(true)

    const diskRows = readJsonFile<Array<{ id: string; name: string }>>(FILE)
    expect(diskRows?.map((r) => r.id)).toEqual([kept.id])

    // Simula reinicialização lendo o arquivo salvo em disco
    writeJsonFile(FILE, diskRows)
    resetReferenceCatalogForTests()
    writeJsonFile(FILE, diskRows)
    await hydrateReferenceCatalog()
    expect(listReference('magic').map((r) => r.name)).toEqual(['Necromancia'])
  })

  it('syncMode=sync adds, updates preserving id, keeps identical, removes absent items and blocks seed resurrection', async () => {
    const kept = await upsertReference({
      kind: 'craft',
      itemKey: 'ferreiro',
      name: 'Ferreiro',
      groupName: 'Metalurgia e Armamento',
      description: 'Forja armas e ferramentas.',
    })
    const toUpdate = await upsertReference({
      kind: 'craft',
      itemKey: 'boticario',
      name: 'Boticário',
      groupName: 'Saúde',
      description: 'Descrição antiga.',
    })
    const obsolete = await upsertReference({
      kind: 'craft',
      itemKey: 'antigo_obsoleto',
      name: 'Antigo Obsoleto',
      groupName: 'Comércio e Hospedagem',
      description: 'Deve ser removido.',
    })
    // Outro catálogo não enviado não pode ser afetado
    const untouched = await upsertReference({
      kind: 'faith',
      name: 'Igreja do Sol',
      faithPath: 'luz',
      description: 'Permanece intacta.',
    })

    const nextBatch = [
      {
        itemKey: 'ferreiro',
        name: 'Ferreiro',
        groupName: 'Metalurgia e Armamento',
        description: 'Forja armas e ferramentas.',
      },
      {
        itemKey: 'boticario',
        name: 'Boticário',
        groupName: 'Saúde e Herbalismo',
        description: 'Prepara elixires e bálsamos.',
      },
      {
        itemKey: 'cacador_serras',
        name: 'Caçador das Serras',
        groupName: 'Campo, Caça e Extração',
        description: 'Rastreia presas nas montanhas.',
      },
    ]

    const preview = previewReferenceKind('craft', nextBatch, 'sync')
    expect(preview.added).toBe(1)
    expect(preview.updated).toBe(1)
    expect(preview.skipped).toBe(1)
    expect(preview.removed).toBeGreaterThanOrEqual(1)
    expect(preview.removedItems.some((item) => item.id === obsolete.id)).toBe(true)

    const applied = await mergeReferenceKind('craft', nextBatch, 'sync')
    expect(applied.added).toBe(1)
    expect(applied.updated).toBe(1)
    expect(applied.skipped).toBe(1)
    expect(applied.removed).toBe(preview.removed)

    // Preserva IDs existentes e nomes completos das famílias compostas (sem truncar em 1 palavra)
    const effectiveCrafts = listEffectiveReference('craft')
    expect(effectiveCrafts).toHaveLength(3)
    expect(effectiveCrafts.find((c) => c.itemKey === 'ferreiro')?.id).toBe(kept.id)
    expect(effectiveCrafts.find((c) => c.itemKey === 'boticario')).toMatchObject({
      id: toUpdate.id,
      groupName: 'Saúde e Herbalismo',
      description: 'Prepara elixires e bálsamos.',
    })
    expect(effectiveCrafts.find((c) => c.itemKey === 'cacador_serras')?.groupName).toBe(
      'Campo, Caça e Extração',
    )
    // Nem o item obsoleto nem os itens ausentes do seed ressuscitam
    expect(effectiveCrafts.some((c) => c.id === obsolete.id)).toBe(false)
    // Aba não enviada permanece intocada
    expect(listReference('faith').map((f) => f.id)).toEqual([untouched.id])

    // Reimportar o mesmo lote em sync é 100% idempotente
    const idempotent = await mergeReferenceKind('craft', nextBatch, 'sync')
    expect(idempotent.added).toBe(0)
    expect(idempotent.updated).toBe(0)
    expect(idempotent.skipped).toBe(3)
    expect(idempotent.removed).toBe(0)

    // Segurança: aba vazia nunca apaga o catálogo existente
    const emptySync = await mergeReferenceKind('craft', [], 'sync')
    expect(emptySync.removed).toBe(0)
    expect(listEffectiveReference('craft')).toHaveLength(3)
  })

  it('syncMode=merge updates changed description/metadata without duplicating, leaves unchanged untouched, preserves empty cells and keeps absent items', async () => {
    const unchangedItem = await upsertReference({
      kind: 'equipment_type',
      name: 'Adaga de Aço',
      description: 'Lâmina curta equilibrada.',
      groupName: 'Armas leves',
      metadata: { rarity: 'comum', priceText: '12 Bronze' },
    })
    const changedItem = await upsertReference({
      kind: 'equipment_type',
      name: 'Espada Longa',
      description: 'Descrição antiga da planilha anterior.',
      groupName: 'Armas marciais',
      metadata: { rarity: 'comum', priceText: '40 Bronze', imageNote: 'mantido-quando-vazio' },
    })
    const oldAbsent = await upsertReference({
      kind: 'equipment_type',
      name: 'Relíquia Antiga',
      description: 'Item que não está na planilha nova mas deve continuar salvo.',
      groupName: 'Especiais',
    })

    const res = await mergeReferenceKind(
      'equipment_type',
      [
        // 1) Idêntico -> mantido sem mexer
        {
          name: 'Adaga de Aço',
          description: 'Lâmina curta equilibrada.',
          groupName: 'Armas leves',
          metadata: { rarity: 'comum', priceText: '12 Bronze' },
        },
        // 2) Mesmo nome com descrição nova e preço alterado, mas imageNote vazio -> atualiza descrição/preço e preserva imageNote sem duplicar
        {
          name: 'Espada Longa',
          description: 'Descrição revisada e mais nova da planilha v7.',
          groupName: 'Armas marciais',
          metadata: { rarity: 'incomum', priceText: '55 Bronze', imageNote: '' },
        },
        // 3) Novo item -> entra
        {
          name: 'Alabarda Real',
          description: 'Arma de haste longa da guarda.',
          groupName: 'Armas pesadas',
          metadata: { rarity: 'raro' },
        },
      ],
      'merge',
    )

    expect(res.added).toBe(1)
    expect(res.updated).toBe(1)
    expect(res.skipped).toBe(1)
    expect(res.removed).toBe(0)

    const all = listReference('equipment_type')
    expect(all).toHaveLength(4) // 3 originais + 1 novo (ZERO duplicação!)
    expect(all.find((e) => e.id === unchangedItem.id)?.updatedAt).toBe(unchangedItem.updatedAt)
    expect(all.find((e) => e.id === changedItem.id)).toMatchObject({
      name: 'Espada Longa',
      description: 'Descrição revisada e mais nova da planilha v7.',
      metadata: { rarity: 'incomum', priceText: '55 Bronze', imageNote: 'mantido-quando-vazio' },
    })
    expect(all.some((e) => e.id === oldAbsent.id)).toBe(true)
  })

  it('maps all 18 v13 sheet names via kindFromSheet', () => {
    const cases: Array<[string, string]> = [
      ['Religiões', 'faith'],
      ['Caçadores', 'mortal_order'],
      ['Monstros', 'monster_type'],
      ['Equipamentos', 'equipment_type'],
      ['Subclasses', 'subclass'],
      ['Atributos', 'attribute'],
      ['Aptidões', 'aptitude'],
      ['Habilidades e Especialidades', 'ability'],
      ['Ofícios', 'craft'],
      ['Recursos', 'resource'],
      ['Condições', 'condition'],
      ['Materiais', 'material'],
      ['NPCs', 'npc'],
      ['Raças', 'race'],
      ['Clãs Vampíricos', 'vampire_clan'],
      ['Bloodlines', 'bloodline'],
      ['Contos e Mitos', 'myth'],
      ['Regras de XP', 'xp_rule'],
    ]
    for (const [sheetName, expected] of cases) {
      expect(kindFromSheet(sheetName)).toBe(expected)
    }
  })
})

describe('normalizeRarity', () => {
  it('reconhece Incomum antes de Comum e guarda o mapeamento interno', () => {
    expect(normalizeRarity('Incomum')).toBe('incomum')
    expect(normalizeRarity('Comum')).toBe('comum')
    expect(normalizeRarity('Raro')).toBe('raro')
    expect(normalizeRarity('Ritualístico')).toBe('raro')
    expect(normalizeRarity('Épico')).toBe('proibido')
  })
})
