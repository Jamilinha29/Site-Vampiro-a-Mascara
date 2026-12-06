// Gerado a partir da planilha oficial de As Crônicas de Beladona (411 registros + 28 telas).
import type { ReferenceEntry } from './referenceCatalog.js'

export type CompendiumScreenDef = {
  key: string
  title: string
  route: string
  placement: string
  currentBehavior: string
  dataGroups: string
  codeRef: string
}

export const COMPENDIUM_SCREENS: readonly CompendiumScreenDef[] = [
  {
    "key": "T01",
    "title": "01. Linhagem & Clã",
    "route": "/user/characters/new/lineage",
    "placement": "Usar a espécie como filtro do catálogo no wizard e na mesa. Conservar o status de clã nas opções de identidade.",
    "currentBehavior": "Escolhe espécie, linhagem/clã e opções especiais como Traído e Expulso.",
    "dataGroups": "Condições de identidade, espécie",
    "codeRef": "pages/characters/LineageStepPage.tsx. lib/characterOptions.ts."
  },
  {
    "key": "T02",
    "title": "02. Identidade & Fé",
    "route": "/user/characters/new/identity",
    "placement": "Inserir Ofício principal em Identidade. Usar escolha por família e nome do ofício, independente de Classe e Condição social.",
    "currentBehavior": "Nome, título, classe e condição social filtrada por espécie. Nobre exige Senhor Feudal / Sire ao concluir.",
    "dataGroups": "Ofício, condição social",
    "codeRef": "pages/characters/IdentityStepPage.tsx:31,129. pages/characters/CharacterWizardLayout.tsx:185."
  },
  {
    "key": "T03",
    "title": "03. Arquétipo & Natureza",
    "route": "/user/characters/new/archetype",
    "placement": "O conceito pode refletir o ofício escolhido na etapa 02. Manter o seletor principal no mesmo ponto da criação.",
    "currentBehavior": "Arquétipo, comportamento e informações narrativas, como conceito e ambição.",
    "dataGroups": "Identidade e recursos narrativos",
    "codeRef": "pages/characters/ArchetypeStepPage.tsx:70,119."
  },
  {
    "key": "T04",
    "title": "04. Atributos & Virtudes",
    "route": "/user/characters/new/attributes",
    "placement": "Acrescentar descrições e exemplos aos nove atributos. Apresentar reservas iniciais compatíveis com a espécie e regras já aplicadas.",
    "currentBehavior": "Nove atributos em três grupos, virtudes e entrada de HP e CA rolados, além de Mana quando o perfil a usa.",
    "dataGroups": "Atributos e reservas iniciais",
    "codeRef": "pages/characters/AttributesStepPage.tsx:23,34,92. lib/characterSheetKind.ts:47."
  },
  {
    "key": "T05",
    "title": "05. Habilidades",
    "route": "/user/characters/new/powers",
    "placement": "Listar as habilidades aprovadas por grupo e época. Abrir detalhes de Ofícios na linha existente. Especialidades vinculadas herdam a perícia-base conforme regra aprovada.",
    "currentBehavior": "Três grupos de habilidades com cotas iniciais. Ofícios já tem uma linha própria. Habilidades Criadas usa bloco separado.",
    "dataGroups": "Talentos, Perícias, Conhecimentos e Ofícios",
    "codeRef": "pages/characters/PowersStepPage.tsx:36,61,120. lib/characterAbilityRules.ts:26."
  },
  {
    "key": "T06",
    "title": "06. Resumo & Conclusão",
    "route": "/user/characters/new/review",
    "placement": "Incluir Ofício principal e especialidades escolhidas. Mostrar no resumo apenas os dados selecionados ou calculados na criação.",
    "currentBehavior": "Resume os atributos em destaque, habilidades pontuadas, vitalidade, identidade, condição social e juramento.",
    "dataGroups": "Atributos, habilidades, ofício, reservas, condição social",
    "codeRef": "pages/characters/ReviewStepPage.tsx:77,101,166,204. pages/characters/CharacterWizardLayout.tsx:229."
  },
  {
    "key": "T07",
    "title": "Central da Ficha e cabeçalho",
    "route": "/user/characters/:characterId?view=ficha",
    "placement": "Mostrar Ofício e Condição social na identidade, especialidades nas habilidades e efeitos persistentes junto às barras. Organizar posses e contatos em Antecedentes & recursos.",
    "currentBehavior": "A ficha tem Identidade, Atributos, Habilidades e Antecedentes & recursos. As barras ficam no cabeçalho da Central.",
    "dataGroups": "Todos os grupos",
    "codeRef": "pages/user/CharacterHubPage.tsx:302,423. components/characters/CharacterSheetPanel.tsx:135,226,250,349."
  },
  {
    "key": "T08",
    "title": "Central da Ficha. Habilidades criadas",
    "route": "/user/characters/:characterId?view=habilidades",
    "placement": "Usar a ficha e a etapa 05 para as habilidades feudais. Fazer referência ao catálogo a partir desta aba quando uma técnica tiver pré-requisito.",
    "currentBehavior": "O componente atual permite criar e editar técnicas com dado, atributo, modificador e custo de Mana.",
    "dataGroups": "Técnicas do personagem",
    "codeRef": "pages/user/CharacterHubPage.tsx:315. components/characters/CreatedSkillsPanel.tsx."
  },
  {
    "key": "T09",
    "title": "Central da Ficha. Inventário",
    "route": "/user/characters/:characterId?view=inventario",
    "placement": "Exibir ferramentas, insumos e provisões como itens ou estoques associados ao personagem. Mostrar desgaste do item no próprio inventário.",
    "currentBehavior": "Guarda itens, equipamento ativo, durabilidade, estados e cargas. /inventory abre a mesma aba.",
    "dataGroups": "Equipamentos, cargas e materiais",
    "codeRef": "pages/user/CharacterHubPage.tsx:43,299. components/characters/CharacterInventoryPanel.tsx. types/profile.ts:34."
  },
  {
    "key": "T10",
    "title": "Mercado do jogador",
    "route": "/user/shop",
    "placement": "Cadastrar serviços de ofícios aprovados como ofertas com tipo, preço e disponibilidade. Consultar o saldo de carteira usado pelo fluxo atual.",
    "currentBehavior": "Mostra produtos e exige saldo e sessão válida para compra. A entrega vai ao personagem que está na mesa.",
    "dataGroups": "Moedas, estoques e serviços de ofício",
    "codeRef": "pages/user/ShopPage.tsx:125,193. backend/src/services/shopPurchase.ts:69."
  },
  {
    "key": "T11",
    "title": "Mesa do jogador",
    "route": "/user/sessions/:sessionId/table",
    "placement": "Exibir efeito, origem e tempo restante junto à ficha. Acrescentar consultas rápidas a atributo, habilidade e ofício, e usar a mesma regra de recurso da ficha.",
    "currentBehavior": "Ficha na sessão mostra HP, Mana/Glamour ou Sangue, Vontade e CA conforme perfil. Tem rolagem livre, habilidades criadas, bolsa e Ferreiro.",
    "dataGroups": "Reservas, efeitos ativos, rolagens e serviços",
    "codeRef": "components/session/PlayerSessionWorkbench.tsx:170,430,579,687,772. pages/user/VirtualTablePage.tsx."
  },
  {
    "key": "T12",
    "title": "Mesa do narrador. Gestão ao vivo",
    "route": "/admin/mesa/:sessionId",
    "placement": "Aplicar e remover condições no alvo certo, com duração e visibilidade. Exibir instâncias em participantes e ameaças, além de registrar as alterações.",
    "currentBehavior": "Tem pausa de descanso, iniciativa, ameaças e NPCs, concessão de XP/itens/moedas e registro de ações.",
    "dataGroups": "Condições, recursos, NPCs e monstros",
    "codeRef": "components/admin/AdminMesaWorkbench.tsx:317,457,492,538,707. components/admin/MesaSceneThreatsPanel.tsx."
  },
  {
    "key": "T13",
    "title": "Catálogos do narrador",
    "route": "/admin/reference",
    "placement": "Estender as categorias e cadastrar definições e metadados do Excel. Ler a mesma lista nas telas do jogador após publicação.",
    "currentBehavior": "Importa CSV para Fé, Ordens mortais, Tipos de monstro, Tipos de equipamento, Magia, Relíquias e Subclasses.",
    "dataGroups": "Definições de todos os grupos",
    "codeRef": "pages/admin/AdminReferencePage.tsx:5,49,315. backend/src/services/referenceCatalog.ts:6."
  },
  {
    "key": "T14",
    "title": "Glossário e Bestiário do jogador",
    "route": "/user/archive",
    "placement": "Oferecer consulta de descrições aprovadas por categoria ou link ao Códice. A informação pública pode ser lida sem exibir valores da ficha.",
    "currentBehavior": "Mostra registros publicados de grimórios, amuletos, relíquias, monstros e NPCs no fluxo de consulta.",
    "dataGroups": "Consulta de regras e verbetes",
    "codeRef": "pages/user/ArchivePage.tsx. components/content/PlayerBestiaryExplorer.tsx."
  },
  {
    "key": "T15",
    "title": "Glossário do narrador",
    "route": "/admin/catalog",
    "placement": "Usar para textos de referência e vínculos entre recursos e entidades publicados. O cadastro mecânico fica em Catálogos (T13).",
    "currentBehavior": "Editor de entidades da crônica. O importador dessa tela recebe JSON.",
    "dataGroups": "Materiais, rituais e textos de consulta",
    "codeRef": "pages/admin/AdminCatalogPage.tsx. components/admin/AdminGlossaryEditor.tsx. components/admin/AdminEntityImportPanel.tsx:104."
  },
  {
    "key": "T16",
    "title": "Campanha e regras",
    "route": "/admin/campaign",
    "placement": "Ativar por versão os grupos, filtros de época, reservas e efeitos aprovados para a campanha.",
    "currentBehavior": "A página controla regras da campanha e segredos por mesa.",
    "dataGroups": "Época, elegibilidade e versionamento",
    "codeRef": "pages/admin/AdminCampaignPage.tsx:14,60,273. backend/src/services/rulesState.ts."
  },
  {
    "key": "T17",
    "title": "Cadastro de monstros e NPCs",
    "route": "/admin/characters/new",
    "placement": "Incluir um seletor de ofício para NPC e opções de catálogo conforme uso. Tratar os seis atributos do bestiário pelo mapeamento próprio.",
    "currentBehavior": "Formulário com saúde, Mana, defesa, habilidades de texto e estado Vivo/Morto. A ficha de criatura usa atributos próprios.",
    "dataGroups": "Atributos do NPC, habilidades, ofício, reservas e condições",
    "codeRef": "pages/admin/AdminCharactersNewPage.tsx. components/admin/GlossaryMonsterSheetFields.tsx. types/chronicle.ts:32,61."
  },
  {
    "key": "T18",
    "title": "Monstros & NPCs cadastrados",
    "route": "/admin/characters",
    "placement": "Ler o ofício e as características permanentes do NPC. Abrir efeitos temporários pelo alvo correspondente da mesa.",
    "currentBehavior": "O acervo abre ficha de combate flutuante com os campos cadastrados.",
    "dataGroups": "Consulta do NPC e estados",
    "codeRef": "pages/admin/AdminCharactersPage.tsx. components/admin/CreatureCombatSheetModal.tsx:75,111,205."
  },
  {
    "key": "T19",
    "title": "Central de downloads do jogador",
    "route": "/user/downloads",
    "placement": "Publicar fichas e guias atualizados como materiais de consulta, quando houver versão aprovada.",
    "currentBehavior": "Já oferece material de regras, fichas e Compêndio em arquivo.",
    "dataGroups": "Fichas imprimíveis e regras",
    "codeRef": "pages/user/DownloadsPage.tsx:193,251."
  },
  {
    "key": "T20",
    "title": "Início do jogador e carteira do menu",
    "route": "/user",
    "placement": "Padronizar o rótulo de Cobre/Bronze. Decidir vínculo por conta ou personagem antes de ajustar concessões e extrato.",
    "currentBehavior": "O extrato aparece no Início. A carteira é usada no menu e soma saldos da conta.",
    "dataGroups": "Ouro, Prata e Cobre/Bronze",
    "codeRef": "pages/user/DashboardPage.tsx:166. components/domain/CurrencyVault.tsx. backend/src/routes/wallets.ts:29."
  },
  {
    "key": "T21",
    "title": "Perfil do jogador. Radar",
    "route": "/user/profile e /user/users/:userId",
    "placement": "Conferir a contribuição de novas habilidades caso sejam usadas no radar. Preservar a leitura coerente de fichas antigas.",
    "currentBehavior": "O perfil usa parte dos atributos e habilidades para calcular o radar. Ofícios entra em dois eixos.",
    "dataGroups": "Atributos e habilidades (indicadores)",
    "codeRef": "pages/user/ProfilePage.tsx:258. lib/characterBalanceProfile.ts. backend/src/services/characterBalance.ts."
  },
  {
    "key": "T22",
    "title": "Mercado do narrador",
    "route": "/admin/shop",
    "placement": "Vincular serviços de produção e reparo aos ofícios selecionados, se a campanha usar esse fluxo.",
    "currentBehavior": "Editor de itens, consumíveis e serviços do mercado.",
    "dataGroups": "Estoques, preços e serviços",
    "codeRef": "pages/admin/AdminShopPage.tsx. components/admin/AdminShopEditor.tsx."
  },
  {
    "key": "T23",
    "title": "Central da Ficha. Histórico",
    "route": "/user/characters/:characterId?view=historico",
    "placement": "Mostrar o histórico de eventos do personagem que o jogador pode consultar após as sessões.",
    "currentBehavior": "A aba de histórico traz apenas texto de preparação no ZIP.",
    "dataGroups": "Aplicação de efeitos e recursos",
    "codeRef": "pages/user/CharacterHubPage.tsx:333. types/chronicle.ts:100."
  },
  {
    "key": "T24",
    "title": "Códice público",
    "route": "/ajuda/codice",
    "placement": "Apresentar as definições públicas aprovadas e exemplos. Reservar registros privados às áreas autenticadas.",
    "currentBehavior": "Página de ajuda pública com seções de orientação.",
    "dataGroups": "Consulta das cinco categorias",
    "codeRef": "pages/public/CodexHelpPage.tsx:62,94."
  },
  {
    "key": "T25",
    "title": "Perfil do narrador. Fichas enviadas",
    "route": "/admin/profile",
    "placement": "Quando uma mudança de regra afetar dados antigos, incluir a indicação de revisão nesse fluxo e manter a ficha como origem dos valores.",
    "currentBehavior": "O painel revisa aprovação de fichas e registra notas ao jogador.",
    "dataGroups": "Revisão de atributos, habilidades e escolhas",
    "codeRef": "pages/admin/AdminProfilePage.tsx. components/admin/AdminCharacterReviews.tsx."
  },
  {
    "key": "T26",
    "title": "Sessões e resumos de atos",
    "route": "/admin/sessions",
    "placement": "Registrar no fechamento o que expirou e os efeitos que devem continuar na ficha, de acordo com a duração definida.",
    "currentBehavior": "Lista mesas em andamento/encerradas e resumos dos atos.",
    "dataGroups": "Expiração e efeitos que atravessam cenas",
    "codeRef": "pages/admin/AdminSessionsPage.tsx:236,330,372. backend/src/services/chronicleStore.ts."
  },
  {
    "key": "T27",
    "title": "Meus Personagens",
    "route": "/user/characters",
    "placement": "Quando houver espaço, exibir o ofício como dado breve nos cartões. A edição fica na ficha.",
    "currentBehavior": "Galeria de personagens com atalhos para ficha e gestão.",
    "dataGroups": "Identificação rápida",
    "codeRef": "pages/user/PlayerCharactersPage.tsx."
  },
  {
    "key": "T28",
    "title": "Central de downloads do narrador",
    "route": "/admin/downloads",
    "placement": "Publicar os arquivos de referência. Conservar a edição do catálogo na rota T13 para alimentar a aplicação.",
    "currentBehavior": "Cadastro e organização de materiais para download.",
    "dataGroups": "Publicação de guias e fichas",
    "codeRef": "pages/admin/AdminDownloadsPage.tsx:147,256,464."
  }
]

export const COMPENDIUM_SEED_ENTRIES: readonly ReferenceEntry[] = [
  {
    "id": "84b312bb-c850-4d8e-abcc-abd8bb286e6d",
    "kind": "attribute",
    "itemKey": "forca",
    "name": "Força",
    "description": "Potência muscular para levantar, empurrar e romper sob esforço.",
    "className": "",
    "faithPath": "",
    "groupName": "Físico",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Físicos",
      "example": "Erguer o portão junto com outro personagem.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 0,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "954acd9e-c23e-4178-a926-f66521e1d555",
    "kind": "attribute",
    "itemKey": "destreza",
    "name": "Destreza",
    "description": "Coordenação, equilíbrio e precisão dos movimentos.",
    "className": "",
    "faithPath": "",
    "groupName": "Físico",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Físicos",
      "example": "Pousar sobre uma viga estreita depois de um salto.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 1,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "990afe57-ad9e-4498-a151-197d8a8c7dc0",
    "kind": "attribute",
    "itemKey": "vigor",
    "name": "Vigor",
    "description": "Resistência física a esforço prolongado e adversidades.",
    "className": "",
    "faithPath": "",
    "groupName": "Físico",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Físicos",
      "example": "Sustentar uma marcha longa sob chuva.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 2,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7e95978c-4b92-4a91-a1b5-4a0452cac222",
    "kind": "attribute",
    "itemKey": "carisma",
    "name": "Carisma",
    "description": "Presença e facilidade para conquistar adesão sincera.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "example": "Convencer a vigília a proteger os moradores.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 3,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "132527da-1f4f-45c9-a2bd-747f13861195",
    "kind": "attribute",
    "itemKey": "manipulacao",
    "name": "Manipulação",
    "description": "Capacidade de influenciar decisões por estratégia, dissimulação ou pressão.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "example": "Conseguir que um cortesão revele de quem recebeu a ordem.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 4,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "090cef69-42f3-4c6a-a281-361e3b798bf2",
    "kind": "attribute",
    "itemKey": "aparencia",
    "name": "Aparência",
    "description": "Impressão que o personagem projeta por seu porte, traje e apresentação.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "example": "Passar por um convidado respeitável em uma recepção.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 5,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6fa22fe1-9567-4858-a043-05d73bcaae45",
    "kind": "attribute",
    "itemKey": "percepcao",
    "name": "Percepção",
    "description": "Capacidade de detectar estímulos, rastros e anomalias ao redor.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "example": "Distinguir passos próximos durante a troca da guarda.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 6,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8d86afee-8178-4138-a4b7-f9a0f0e49526",
    "kind": "attribute",
    "itemKey": "inteligencia",
    "name": "Inteligência",
    "description": "Memória, análise e aplicação de conhecimentos aprendidos.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "example": "Relacionar datas e nomes para interpretar um registro de terras.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 7,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2f8fa4e4-8e55-4542-a4c7-20d2d1bdaddc",
    "kind": "attribute",
    "itemKey": "raciocinio",
    "name": "Raciocínio",
    "description": "Rapidez para julgar uma situação e improvisar sob pressão.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "example": "Perceber a tempo que a saída pela ponte é uma armadilha.",
      "scoreRange": "0–5 pontos",
      "screens": [
        "T04",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 8,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0a7fc265-044e-4e5e-ab88-b7012ca67b8b",
    "kind": "ability",
    "itemKey": "prontidao",
    "name": "Prontidão",
    "description": "Reparar em perigo imediato ou em mudanças discretas na cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Percepção",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 0,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "09b76f75-9441-4a65-ad10-132001197b97",
    "kind": "ability",
    "itemKey": "esportes",
    "name": "Esportes",
    "description": "Executar corridas, escaladas, saltos, natação e outros desafios atléticos. Atletismo é um rótulo possível.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Ajuste de nome opcional",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 1,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9ae61225-b833-4020-a650-d707f91a5283",
    "kind": "ability",
    "itemKey": "briga",
    "name": "Briga",
    "description": "Disputar combate sem armas com golpes, empurrões e agarrões.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Força",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 2,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6ea7f5ca-046a-4a6a-adf5-342842832dac",
    "kind": "ability",
    "itemKey": "esquiva",
    "name": "Esquiva",
    "description": "Desviar de impactos ou sair da trajetória de uma ameaça percebida.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 3,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8f7ec2fe-0b6f-4329-a8c4-d7196c0f99fd",
    "kind": "ability",
    "itemKey": "empatia",
    "name": "Empatia",
    "description": "Ler emoções, desconforto e hesitações em conversas.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Percepção",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 4,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "29f642eb-9313-4275-a6c9-a4e742a8fb59",
    "kind": "ability",
    "itemKey": "expressao",
    "name": "Expressão",
    "description": "Transmitir ideias ou sentimentos por fala, escrita ou imagens.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 5,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "39556d23-ac18-4d75-a4ca-92a5cb7629ab",
    "kind": "ability",
    "itemKey": "intimidacao",
    "name": "Intimidação",
    "description": "Pressionar um interlocutor por autoridade, postura ou reputação.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 6,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "49cb92ec-144e-418c-a933-ed2a4dbb7fd6",
    "kind": "ability",
    "itemKey": "lideranca",
    "name": "Liderança",
    "description": "Organizar aliados, dar ordens claras e sustentar o moral do grupo.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 7,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a609dbef-a2cc-489a-ad41-9e5837f14a80",
    "kind": "ability",
    "itemKey": "manha",
    "name": "Manha",
    "description": "Entender códigos de rua e achar trânsito em mercados paralelos.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Raciocínio",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 8,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "adfd96bb-fff4-466b-aadf-0e5464f3ffac",
    "kind": "ability",
    "itemKey": "labia",
    "name": "Lábia",
    "description": "Improvisar desculpas, desviar uma conversa ou sustentar uma versão enganosa.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Manipulação",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 9,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f3f1d16c-dcb6-46b0-a191-491c03f18d05",
    "kind": "ability",
    "itemKey": "negociacao",
    "name": "Negociação",
    "description": "Barganhar preço, prazo ou contrapartida com interesses declarados.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "labia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Manipulação",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 10,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3b37c759-4178-418a-a171-29b7aceb5b01",
    "kind": "ability",
    "itemKey": "mediacao",
    "name": "Mediação",
    "description": "Encontrar termos aceitáveis em uma disputa entre partes rivais.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "empatia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 11,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b2f8fcfd-efa0-46db-af31-5a3572d4abc8",
    "kind": "ability",
    "itemKey": "disfarce_social",
    "name": "Disfarce social",
    "description": "Sustentar papel, sotaque e conduta coerentes sob questionamento.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "labia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Manipulação",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 12,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "bca5e11d-d374-4ae3-a347-80c7daca5dbb",
    "kind": "ability",
    "itemKey": "leitura_de_multidao",
    "name": "Leitura de multidão",
    "description": "Localizar tensão ou um movimento coordenado em meio a um aglomerado.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "prontidao",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Percepção",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 13,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e3dab2c6-9d18-4639-a80d-0b149b5c6abe",
    "kind": "ability",
    "itemKey": "acrobacia",
    "name": "Acrobacia",
    "description": "Equilibrar-se, amortecer uma queda ou transpor um vão com agilidade.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "esportes",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 14,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d8ef9325-2932-4c3d-a248-452238422486",
    "kind": "ability",
    "itemKey": "natacao",
    "name": "Natação",
    "description": "Nadar com correnteza ou percorrer distância mantendo o fôlego.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "esportes",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Vigor",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 15,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "15abcd51-69c5-4394-acfc-affba095e8ee",
    "kind": "ability",
    "itemKey": "escalada",
    "name": "Escalada",
    "description": "Subir uma parede, rocha ou cabo durante uma travessia.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "esportes",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Força",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 16,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "77ee8c18-2298-418a-a88f-2985500cdd95",
    "kind": "ability",
    "itemKey": "retorica",
    "name": "Oratória",
    "description": "Organizar um discurso que mobilize uma assembleia ou uma praça.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "expressao",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 17,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e5413baa-3165-48a7-a311-72be4c99498f",
    "kind": "ability",
    "itemKey": "inspiracao",
    "name": "Inspirar aliados",
    "description": "Restabelecer a coordenação de um grupo após um revés.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "lideranca",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 18,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "89e606ab-c01f-4392-a2f2-9292b3c9a2c6",
    "kind": "ability",
    "itemKey": "improviso",
    "name": "Improvisação",
    "description": "Encontrar rapidamente uma saída com os meios à mão.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "candidate",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Habilidade candidata",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Raciocínio",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 19,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ca47aa85-232a-4c7f-a696-7419814576e1",
    "kind": "ability",
    "itemKey": "disputa_corporal",
    "name": "Luta agarrada",
    "description": "Controlar a posição de um oponente em uma disputa corporal.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "briga",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Força",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 20,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6a13c186-9621-4fad-a03e-0d4eb378d3ef",
    "kind": "ability",
    "itemKey": "vigilancia",
    "name": "Vigilância",
    "description": "Manter a atenção durante um turno longo de sentinela.",
    "className": "",
    "faithPath": "",
    "groupName": "Talento",
    "status": "specialty",
    "parentKey": "prontidao",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Talentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Percepção",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 21,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "252cd75e-d5e0-465d-a03e-f42457471f59",
    "kind": "ability",
    "itemKey": "empatiaAnimais",
    "name": "Empatia c/ Animais",
    "description": "Acalmar, conduzir e treinar animais com manejo adequado.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 22,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ea728d65-38e3-4ad5-a701-097e8b3b71b5",
    "kind": "ability",
    "itemKey": "oficios",
    "name": "Ofícios",
    "description": "Criar, adaptar ou reparar bens com técnica de ofício. A aba Ofícios detalha as especialidades.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 23,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8f91789d-9f70-4559-ade6-6d2ff182dc68",
    "kind": "ability",
    "itemKey": "conducao",
    "name": "Condução",
    "description": "Conduzir carroças e veículos da época. Montaria e navegação podem detalhar usos distintos.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Ajuste de nome opcional",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 24,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f6622d01-abf2-4868-a898-4775ba10a865",
    "kind": "ability",
    "itemKey": "etiqueta",
    "name": "Etiqueta",
    "description": "Reconhecer cumprimentos, precedências e protocolos sociais.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 25,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d8e853ad-2767-4696-a223-d11efdcccc7e",
    "kind": "ability",
    "itemKey": "armasFogo",
    "name": "Armas de Fogo",
    "description": "Representar uso de armas de fogo em campanhas que as admitam. Filtrar pela época e conservar a chave da ficha.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "depende_epoca",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Depende da época",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 26,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8de1f1cd-9d7a-450e-a04a-bfd9ad07a263",
    "kind": "ability",
    "itemKey": "armasBrancas",
    "name": "Armas Brancas",
    "description": "Representar o manejo de lâminas, armas de haste e outras armas corpo a corpo.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 27,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c041ba2c-8906-479f-af19-f6642cb26b72",
    "kind": "ability",
    "itemKey": "performance",
    "name": "Performance",
    "description": "Atuar, cantar, dançar ou tocar um instrumento diante de público.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 28,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "428c8e35-8b26-4ef4-aac9-091a7bda23d0",
    "kind": "ability",
    "itemKey": "seguranca",
    "name": "Segurança",
    "description": "Avaliar acessos, trancas e a proteção de um lugar.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 29,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e11bbc60-ce20-42e0-a675-73dde9207c26",
    "kind": "ability",
    "itemKey": "furtividade",
    "name": "Furtividade",
    "description": "Mover-se ou se ocultar sem atrair a atenção de quem vigia.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 30,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c9acbc5d-31f7-416e-aad0-10645bed3eba",
    "kind": "ability",
    "itemKey": "sobrevivencia",
    "name": "Sobrevivência",
    "description": "Encontrar abrigo, trilhas e meios de subsistência em terreno hostil.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Percepção",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 31,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "825610b5-d2f7-4fa2-a559-275d0eceb795",
    "kind": "ability",
    "itemKey": "arqueiria",
    "name": "Arqueria",
    "description": "Disparar arcos em caça, competição ou confronto fictício.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "candidate",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Habilidade candidata",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 32,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ce36ffc0-d199-46c7-a95a-cc49c45cc2ad",
    "kind": "ability",
    "itemKey": "bestas",
    "name": "Bestas",
    "description": "Operar bestas em cenas que empreguem armas de projétil.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "arqueiria",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 33,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4a068c14-521e-4c8e-a79d-d074f89aca82",
    "kind": "ability",
    "itemKey": "arremesso",
    "name": "Arremesso",
    "description": "Lançar objetos ou armas leves em um alvo em cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "candidate",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Habilidade candidata",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 34,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c041ecd7-8438-45e1-ad07-c300612e1671",
    "kind": "ability",
    "itemKey": "montaria",
    "name": "Montaria",
    "description": "Controlar a montaria em terreno irregular, tumulto ou perseguição.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "conducao",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 35,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0ec9bd5c-a037-4874-af53-2554a0b77a8c",
    "kind": "ability",
    "itemKey": "navegacao",
    "name": "Navegação",
    "description": "Planejar um rumo fluvial ou marítimo com cartas, costas e astros.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "candidate",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Habilidade candidata",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 36,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3dfb3f6f-ad8d-4c98-a167-34f67f0a8a31",
    "kind": "ability",
    "itemKey": "pilotagem_fluvial",
    "name": "Pilotagem fluvial",
    "description": "Conduzir embarcação rasa sob correnteza e obstáculos.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "navegacao",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 37,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b8ea6092-2a59-4f5f-a990-657581a1ad60",
    "kind": "ability",
    "itemKey": "rastreamento",
    "name": "Rastreamento",
    "description": "Seguir vestígios de passagem e estimar direção e tempo.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "sobrevivencia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Percepção",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 38,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4d2ece49-1a3d-41ad-a3e4-91d74fa6e370",
    "kind": "ability",
    "itemKey": "forrageamento",
    "name": "Forrageamento",
    "description": "Localizar água, alimento ou materiais de abrigo na jornada.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "sobrevivencia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Percepção",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 39,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "bf98c9eb-3140-4b10-ac7c-2aa085dd64d3",
    "kind": "ability",
    "itemKey": "manejo_de_ferais",
    "name": "Manejo de feras",
    "description": "Lidar com animais ariscos ou perigosos dentro do cenário.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "empatiaAnimais",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 40,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "fc3f1a7c-6195-4c7f-ad7c-a74f9d431502",
    "kind": "ability",
    "itemKey": "falcoaria",
    "name": "Falcoaria",
    "description": "Guiar aves de rapina em caça, treinamento ou exibição.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "empatiaAnimais",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 41,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b07b9ae8-c393-4488-ac5d-34533b46d65b",
    "kind": "ability",
    "itemKey": "prestidigitacao",
    "name": "Prestidigitação",
    "description": "Manipular pequenos objetos com discrição em uma cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "candidate",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Habilidade candidata",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 42,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3ebc82cb-163a-4ef3-a034-dfd71e4f0c35",
    "kind": "ability",
    "itemKey": "fechaduras",
    "name": "Fechaduras e armadilhas",
    "description": "Interpretar e lidar, na ficção, com mecanismos de entrada e proteção.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "seguranca",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 43,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d5eaa9f5-060f-4516-a725-0564a882d7c8",
    "kind": "ability",
    "itemKey": "fortificacoes",
    "name": "Fortificações",
    "description": "Inspecionar a cobertura, os acessos e a vigilância de uma fortificação.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "seguranca",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 44,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "512f435b-2263-402c-ad69-d86dc3dddbd8",
    "kind": "ability",
    "itemKey": "camuflagem",
    "name": "Camuflagem",
    "description": "Adequar postura e cobertura para se confundir com o ambiente.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "furtividade",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 45,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b1208c02-6815-4422-a061-2021f7951ea6",
    "kind": "ability",
    "itemKey": "primeiros_socorros",
    "name": "Primeiros socorros",
    "description": "Prestar auxílio imediato dentro das regras ficcionais da crônica.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "medicina",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 46,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "da617bfa-b100-48e9-a35a-18c70db6535b",
    "kind": "ability",
    "itemKey": "danca",
    "name": "Dança",
    "description": "Acompanhar a coreografia de uma festa ou de um espetáculo.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "performance",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 47,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2f823a7b-f262-4203-ab6c-0dff1130be0d",
    "kind": "ability",
    "itemKey": "instrumentos",
    "name": "Instrumentos musicais",
    "description": "Executar uma peça em instrumento conhecido pelo personagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "performance",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 48,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b685a70e-c717-443d-a3cc-c8f5a5008bb7",
    "kind": "ability",
    "itemKey": "cartografia_pratica",
    "name": "Desenho de mapas",
    "description": "Registrar caminhos e acidentes de terreno em um mapa de viagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 49,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "32c91a86-cfd7-47a7-a13c-e2a535fe64b2",
    "kind": "ability",
    "itemKey": "hierarquia_cortes",
    "name": "Protocolo de corte",
    "description": "Agir conforme hierarquias, ritos de recepção e formas de tratamento.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "etiqueta",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Carisma",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 50,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "22c00e65-2205-4dbe-ab6b-c6462f70f6d0",
    "kind": "ability",
    "itemKey": "furtividade_urbana",
    "name": "Infiltração urbana",
    "description": "Circular sem destaque em ruas vigiadas e recintos movimentados.",
    "className": "",
    "faithPath": "",
    "groupName": "Perícia",
    "status": "specialty",
    "parentKey": "furtividade",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Perícias",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Destreza",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 51,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "34de5891-00b1-4b00-aa26-4578d49b1739",
    "kind": "ability",
    "itemKey": "academicos",
    "name": "Acadêmicos",
    "description": "Interpretar registros, obras e tradições de estudo formal.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 52,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "480d2038-debf-4a4a-a18e-4063f374c4f7",
    "kind": "ability",
    "itemKey": "computadores",
    "name": "Computadores",
    "description": "Representar sistemas computacionais em cenários que os utilizem. Conservar a chave para fichas antigas.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "moderna",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Campanha moderna",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 53,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3cec4114-e2a3-4c3e-ab82-bad2df134ea1",
    "kind": "ability",
    "itemKey": "financas",
    "name": "Finanças",
    "description": "Avaliar contas, dívidas, tributos e negócios.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 54,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a59186f4-d4a5-434a-ab36-1c3bdabc6372",
    "kind": "ability",
    "itemKey": "investigacao",
    "name": "Investigação",
    "description": "Comparar indícios, reconstruir os fatos de uma cena e formular hipóteses.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 55,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9d6e163e-7a0a-48b9-a3e4-8e82cc4e37c4",
    "kind": "ability",
    "itemKey": "direito",
    "name": "Direito",
    "description": "Consultar leis, costumes, juramentos e competências de autoridades.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 56,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c09e73c7-d9f5-4660-a577-6de8ba6017da",
    "kind": "ability",
    "itemKey": "linguistica",
    "name": "Linguística",
    "description": "Reconhecer idiomas, dialetos, formas escritas e sentidos prováveis.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 57,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f454824c-51d9-4f5c-acda-64be43c2d070",
    "kind": "ability",
    "itemKey": "medicina",
    "name": "Medicina",
    "description": "Avaliar ferimentos e conduzir cuidados de recuperação na ficção.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 58,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "436811b0-fcd8-417b-a5ff-d6e09d97b1db",
    "kind": "ability",
    "itemKey": "ocultismo",
    "name": "Ocultismo",
    "description": "Interpretar símbolos, relatos esotéricos e tradições sobrenaturais.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 59,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "add16f1f-74c7-4fdd-a774-a2e1f22933b9",
    "kind": "ability",
    "itemKey": "politica",
    "name": "Política",
    "description": "Ler alianças, hierarquias e rivalidades institucionais.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 60,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ae11f2be-4a20-4e7b-a97c-9ee7d6b63c74",
    "kind": "ability",
    "itemKey": "ciencia",
    "name": "Ciência",
    "description": "Investigar fenômenos naturais com os saberes e instrumentos da época. Filosofia Natural é um rótulo possível.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Existe",
      "ambientacaoRaw": "Ajuste de nome opcional",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 61,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c2edcc21-b56f-41cd-a62a-eb54968c760d",
    "kind": "ability",
    "itemKey": "historia",
    "name": "História",
    "description": "Contextualizar eventos, dinastias, guerras e cronologias.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "academicos",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 62,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "77563cfd-2f20-482e-a919-2e503762bc33",
    "kind": "ability",
    "itemKey": "teologia",
    "name": "Teologia",
    "description": "Diferenciar doutrinas, liturgias e disputas religiosas.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "academicos",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 63,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "eaedc561-8a5e-470c-ab2c-fd812c32ca7d",
    "kind": "ability",
    "itemKey": "heraldica",
    "name": "Heráldica",
    "description": "Reconhecer brasões, selos, linhagens e símbolos de vassalagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "academicos",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 64,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0a379784-e421-4bbb-a442-17982b5d5988",
    "kind": "ability",
    "itemKey": "geografia",
    "name": "Geografia",
    "description": "Recordar limites, relevo e rotas que ligam territórios.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "academicos",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 65,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "46d76020-e8c2-4bdf-aa49-de6ec8eae0a1",
    "kind": "ability",
    "itemKey": "astronomia",
    "name": "Astronomia",
    "description": "Interpretar posições celestes para orientar viagem ou calendário.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ciencia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 66,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ee580dcd-382a-48c2-a70b-afb2a3f406e7",
    "kind": "ability",
    "itemKey": "botanica",
    "name": "Botânica e herbologia",
    "description": "Reconhecer plantas, estações e seus usos no cenário.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ciencia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 67,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2df85b73-7ab5-4700-a1d5-d985898f1607",
    "kind": "ability",
    "itemKey": "zoologia",
    "name": "Zoologia",
    "description": "Identificar fauna, hábitos e sinais de passagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ciencia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 68,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "bcd86c9d-cf11-46a5-a0c9-52dddc2c78dd",
    "kind": "ability",
    "itemKey": "mineralogia",
    "name": "Mineralogia",
    "description": "Identificar pedras, minérios e características do terreno.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ciencia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 69,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8b07210e-2a3b-45b0-a707-bbb90fb46724",
    "kind": "ability",
    "itemKey": "engenharia",
    "name": "Engenharia",
    "description": "Avaliar estruturas, moinhos e máquinas de trabalho da época.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ciencia",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 70,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f2c59ebd-b85b-4ee1-a809-d4ae02d95511",
    "kind": "ability",
    "itemKey": "criptografia",
    "name": "Cifras e códigos",
    "description": "Decifrar correspondência e reconhecer padrões que ocultam mensagens.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "linguistica",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 71,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8b2e1525-df3e-4d1b-a335-a495975a26de",
    "kind": "ability",
    "itemKey": "paleografia",
    "name": "Paleografia",
    "description": "Ler grafias antigas e examinar inscrições de outra época.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "linguistica",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 72,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9a3e552c-6478-41a9-a151-e254801f8c16",
    "kind": "ability",
    "itemKey": "direito_feudal",
    "name": "Direito feudal e costumeiro",
    "description": "Determinar obrigações, jurisdição e validade de um pacto feudal.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "direito",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 73,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e8c57c1e-9495-446f-ae22-567460ddf18a",
    "kind": "ability",
    "itemKey": "contabilidade",
    "name": "Contabilidade de feudo",
    "description": "Ler registros de renda, tributos, safras e débitos.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "financas",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 74,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7f2343f4-cec0-4b87-a5b0-50cb48238adf",
    "kind": "ability",
    "itemKey": "anatomia",
    "name": "Anatomia",
    "description": "Reconhecer estruturas corporais em uma investigação ficcional.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "medicina",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 75,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "71290fcd-034b-4cfd-a263-a3ab7ee4ace6",
    "kind": "ability",
    "itemKey": "alquimia",
    "name": "Alquimia",
    "description": "Interpretar princípios alquímicos e efeitos de materiais fantásticos.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ocultismo",
    "era": "fantasia",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Fantasia medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 76,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f61c6129-a75d-4508-a1e0-302563341f4b",
    "kind": "ability",
    "itemKey": "bestiario",
    "name": "Bestiário e folclore",
    "description": "Recordar relatos locais sobre criaturas, sinais e fraquezas narrativas.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ocultismo",
    "era": "fantasia",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Fantasia medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 77,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8c06d95d-38f7-4ae8-ac76-f4e9d6924d6d",
    "kind": "ability",
    "itemKey": "rituais",
    "name": "Ritos e simbologia",
    "description": "Identificar a finalidade de inscrições, círculos ou objetos rituais.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ocultismo",
    "era": "fantasia",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Fantasia medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 78,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f8e0aa59-8a5a-4d6d-ab53-58b0b03a7455",
    "kind": "ability",
    "itemKey": "espiritos",
    "name": "Espíritos e assombrações",
    "description": "Interpretar sinais de assombração e práticas locais de contato.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ocultismo",
    "era": "fantasia",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Fantasia medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 79,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ada5e286-3d81-44cd-afeb-7c6a9846e313",
    "kind": "ability",
    "itemKey": "linhagens_sobrenaturais",
    "name": "Linhagens sobrenaturais",
    "description": "Reconhecer tradições, sinais e rivalidades entre linhagens.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "ocultismo",
    "era": "fantasia",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Fantasia medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 80,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "be3694d3-05c8-49fd-a53f-9f28f2703afc",
    "kind": "ability",
    "itemKey": "estrategia",
    "name": "Estratégia e logística",
    "description": "Planejar suprimentos e desdobramentos de uma campanha ou escolta.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "candidate",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Habilidade candidata",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 81,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "bf650a5b-5cff-4461-acd4-4d164da0982c",
    "kind": "ability",
    "itemKey": "diplomacia_feudal",
    "name": "Diplomacia feudal",
    "description": "Antecipar o efeito de pactos, hostes e casamentos entre casas.",
    "className": "",
    "faithPath": "",
    "groupName": "Conhecimento",
    "status": "specialty",
    "parentKey": "politica",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Conhecimentos",
      "rawStatus": "Especialidade sugerida",
      "ambientacaoRaw": "Base medieval",
      "suggestedAttribute": "Inteligência",
      "screens": [
        "T05",
        "T06",
        "T07",
        "T11",
        "T17",
        "T21"
      ]
    },
    "sortOrder": 82,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "00288576-0c23-4e2d-a878-318d62684650",
    "kind": "craft",
    "itemKey": "ferreiro",
    "name": "Ferreiro",
    "description": "Forja peças utilitárias e conserta ferramentas agrícolas.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 0,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c5175b3b-beee-414d-acdd-ec4d432d77d7",
    "kind": "craft",
    "itemKey": "armeiro",
    "name": "Armeiro",
    "description": "Inspeciona e recupera armaduras e suas peças.",
    "className": "",
    "faithPath": "",
    "groupName": "Armamento",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Armamento",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 1,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e2c44a94-502b-4e83-a67c-d4678f64c03b",
    "kind": "craft",
    "itemKey": "espadeiro",
    "name": "Espadeiro",
    "description": "Encomenda, ajusta e restaura lâminas de prestígio na ficção.",
    "className": "",
    "faithPath": "",
    "groupName": "Armamento",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Armamento",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 2,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "28fb877f-831b-4306-ae0c-70ff23ef6b24",
    "kind": "craft",
    "itemKey": "ferrador",
    "name": "Ferrador",
    "description": "Verifica ferraduras e prepara montarias para a viagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 3,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e832d8a8-48c4-4dda-a56f-1aa7522e75f1",
    "kind": "craft",
    "itemKey": "funileiro",
    "name": "Funileiro",
    "description": "Trabalha chapas para panelas, lanternas e recipientes.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 4,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "215ce851-7e24-4e04-a3e4-5ee4d51fa617",
    "kind": "craft",
    "itemKey": "fundidor",
    "name": "Fundidor",
    "description": "Molda sinos, ferragens e peças de metal para uma encomenda.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 5,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1a979e93-ce6a-4745-a136-530f559493c9",
    "kind": "craft",
    "itemKey": "caldeireiro",
    "name": "Caldeireiro",
    "description": "Produz e mantém caldeirões e recipientes de cobre.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 6,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8e573d19-d204-4be0-a31e-f6737de14459",
    "kind": "craft",
    "itemKey": "serralheiro",
    "name": "Serralheiro",
    "description": "Faz grades, trancas e ferragens para edifícios.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 7,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7471b33d-a8e2-4364-a696-7af9aa2e779a",
    "kind": "craft",
    "itemKey": "chaveiro",
    "name": "Chaveiro",
    "description": "Fabrica ou repara chaves e fechaduras por encomenda.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "fechaduras",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "fechaduras",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 8,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "47fda7a5-449e-4ab0-a1c7-0ceaf1ee6d54",
    "kind": "craft",
    "itemKey": "cuteleiro",
    "name": "Cuteleiro",
    "description": "Produz e afia lâminas de cozinha e de bancada.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 9,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ca102881-7a4d-450a-a86d-0da162589c96",
    "kind": "craft",
    "itemKey": "ourives",
    "name": "Ourives",
    "description": "Trabalha metais preciosos, joias, selos e peças votivas.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 10,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5c69f6f6-45b8-4fb6-a425-ee158046ab77",
    "kind": "craft",
    "itemKey": "lapidador",
    "name": "Lapidador",
    "description": "Corta, avalia e prepara gemas para cravação.",
    "className": "",
    "faithPath": "",
    "groupName": "Metalurgia",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Metalurgia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 11,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7d9d6f5e-a82d-435b-a3fa-ea0bed4752c6",
    "kind": "craft",
    "itemKey": "carpinteiro",
    "name": "Carpinteiro",
    "description": "Repara vigas, portas e estruturas de madeira.",
    "className": "",
    "faithPath": "",
    "groupName": "Madeira",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Madeira",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 12,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2f1a6f2b-0dcf-4886-a334-cf0308bbb05b",
    "kind": "craft",
    "itemKey": "marceneiro",
    "name": "Marceneiro",
    "description": "Faz arcas, móveis e encaixes de acabamento fino.",
    "className": "",
    "faithPath": "",
    "groupName": "Madeira",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Madeira",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 13,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0bd52d04-7e6c-4efb-a667-8fc803044f6e",
    "kind": "craft",
    "itemKey": "tanoeiro",
    "name": "Tanoeiro",
    "description": "Faz barris, tinas e recipientes para transporte.",
    "className": "",
    "faithPath": "",
    "groupName": "Madeira",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Madeira",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 14,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e5300979-07a8-45d9-a282-6f6b36f9dc7b",
    "kind": "craft",
    "itemKey": "rodista",
    "name": "Fabricante de rodas",
    "description": "Produz rodas, eixos e peças para carroças.",
    "className": "",
    "faithPath": "",
    "groupName": "Madeira",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Madeira",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 15,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e2b92969-aded-483a-a582-c8cb6a79cfbe",
    "kind": "craft",
    "itemKey": "cesteiro",
    "name": "Cesteiro",
    "description": "Trança cestos, redes rígidas e recipientes para carga.",
    "className": "",
    "faithPath": "",
    "groupName": "Fibras",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Fibras",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 16,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9ab57bae-4043-4638-abaf-1912ca4053dc",
    "kind": "craft",
    "itemKey": "carvoeiro",
    "name": "Carvoeiro",
    "description": "Abastece oficinas e cozinhas com carvão vegetal.",
    "className": "",
    "faithPath": "",
    "groupName": "Extração",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Extração",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 17,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ef22c74b-485e-4868-a910-0be274f93bd7",
    "kind": "craft",
    "itemKey": "lenhador",
    "name": "Lenhador",
    "description": "Seleciona madeira e organiza o fornecimento para vila ou obra.",
    "className": "",
    "faithPath": "",
    "groupName": "Extração",
    "status": "approved",
    "parentKey": "sobrevivencia",
    "era": "medieval",
    "metadata": {
      "family": "Extração",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "sobrevivencia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 18,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3791675a-981f-496b-a820-1feda83b1750",
    "kind": "craft",
    "itemKey": "pedreiro",
    "name": "Pedreiro",
    "description": "Levanta e repara paredes, pisos e fundações.",
    "className": "",
    "faithPath": "",
    "groupName": "Construção",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Construção",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 19,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "21c6dc02-7dde-4895-a2a8-701709b49a3a",
    "kind": "craft",
    "itemKey": "canteiro",
    "name": "Canteiro de pedra",
    "description": "Talha blocos, inscrições e ornamentos em pedra.",
    "className": "",
    "faithPath": "",
    "groupName": "Construção",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Construção",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 20,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5e4529dd-089b-4d27-ab10-c6ffef16e070",
    "kind": "craft",
    "itemKey": "mestre_de_obras",
    "name": "Mestre de obras",
    "description": "Coordena pessoal, materiais e etapas de uma construção.",
    "className": "",
    "faithPath": "",
    "groupName": "Construção",
    "status": "approved",
    "parentKey": "engenharia",
    "era": "medieval",
    "metadata": {
      "family": "Construção",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "engenharia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 21,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8496bb0b-c09d-44a5-aa29-582434609b26",
    "kind": "craft",
    "itemKey": "moleiro_mecanico",
    "name": "Construtor de moinhos",
    "description": "Avalia a transmissão e conserta a parte mecânica do moinho.",
    "className": "",
    "faithPath": "",
    "groupName": "Construção",
    "status": "approved",
    "parentKey": "engenharia",
    "era": "medieval",
    "metadata": {
      "family": "Construção",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "engenharia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 22,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c4d61cbd-25b2-46e7-a461-9d5f0964afb8",
    "kind": "craft",
    "itemKey": "telhador",
    "name": "Telhador",
    "description": "Repara coberturas após chuva, desgaste ou incêndio.",
    "className": "",
    "faithPath": "",
    "groupName": "Construção",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Construção",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 23,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0f28f27e-de73-40c2-a0eb-79163db14160",
    "kind": "craft",
    "itemKey": "escavador",
    "name": "Escavador de poços",
    "description": "Localiza e prepara locais de captação de água.",
    "className": "",
    "faithPath": "",
    "groupName": "Construção",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Construção",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 24,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f1a279e7-2f04-4572-aa09-2660a1d71713",
    "kind": "craft",
    "itemKey": "mineiro",
    "name": "Mineiro",
    "description": "Reconhece veios e orienta a extração de minério no cenário.",
    "className": "",
    "faithPath": "",
    "groupName": "Mineração",
    "status": "approved",
    "parentKey": "mineralogia",
    "era": "medieval",
    "metadata": {
      "family": "Mineração",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "mineralogia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 25,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1e039f6e-159d-498f-a55b-491929740b9d",
    "kind": "craft",
    "itemKey": "carpinteiro_naval",
    "name": "Carpinteiro naval",
    "description": "Repara casco, convés e peças de madeira de uma embarcação.",
    "className": "",
    "faithPath": "",
    "groupName": "Madeira",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Madeira",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 26,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "57252cd9-4ea1-49fa-a3fb-111fdb410643",
    "kind": "craft",
    "itemKey": "vidraceiro",
    "name": "Vidraceiro",
    "description": "Faz ou conserta vidros e painéis para igrejas e casas.",
    "className": "",
    "faithPath": "",
    "groupName": "Construção",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Construção",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 27,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ea997334-0199-4e68-a543-9dc5a09be96f",
    "kind": "craft",
    "itemKey": "oleiro",
    "name": "Oleiro",
    "description": "Modela jarros, ladrilhos, bilhas e outros utensílios.",
    "className": "",
    "faithPath": "",
    "groupName": "Cerâmica",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Cerâmica",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 28,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d8ec66f3-92d5-4982-a883-8d3d7e0c13df",
    "kind": "craft",
    "itemKey": "tijoleiro",
    "name": "Tijoleiro",
    "description": "Produz tijolos e telhas para obras de porte.",
    "className": "",
    "faithPath": "",
    "groupName": "Construção",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Construção",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 29,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2a711331-048f-48a9-a5db-ab2d48f2f90d",
    "kind": "craft",
    "itemKey": "cavador_de_tumbas",
    "name": "Coveiro",
    "description": "Prepara sepulturas e conhece os acessos do cemitério.",
    "className": "",
    "faithPath": "",
    "groupName": "Funerários",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Funerários",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 30,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8f768d85-7f05-42dd-ae11-31802adfb770",
    "kind": "craft",
    "itemKey": "tecelao",
    "name": "Tecelão",
    "description": "Produz tecidos com fibras adequadas ao clima e ao uso.",
    "className": "",
    "faithPath": "",
    "groupName": "Têxteis",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Têxteis",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 31,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6c48e775-3bb2-4b80-aa3f-795e45dd652b",
    "kind": "craft",
    "itemKey": "fiandeiro",
    "name": "Fiandeiro",
    "description": "Prepara fio para tecelagem e costura.",
    "className": "",
    "faithPath": "",
    "groupName": "Têxteis",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Têxteis",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 32,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "fce335de-2374-4a2a-aeb9-b9d87873228f",
    "kind": "craft",
    "itemKey": "tintureiro",
    "name": "Tintureiro",
    "description": "Tinge lã, linho e outros tecidos por encomenda.",
    "className": "",
    "faithPath": "",
    "groupName": "Têxteis",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Têxteis",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 33,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "221eb62d-069e-43a3-adec-7645e66b91e4",
    "kind": "craft",
    "itemKey": "alfaiate",
    "name": "Alfaiate",
    "description": "Corta e ajusta vestes, uniformes e trajes de corte.",
    "className": "",
    "faithPath": "",
    "groupName": "Têxteis",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Têxteis",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 34,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "14e4c338-86d6-4bcc-acf1-ec6155a83870",
    "kind": "craft",
    "itemKey": "bordador",
    "name": "Bordador",
    "description": "Borda estandartes, insígnias e paramentos.",
    "className": "",
    "faithPath": "",
    "groupName": "Têxteis",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Têxteis",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 35,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b6d100ec-43e0-4c50-a9d8-2dcbf09177f6",
    "kind": "craft",
    "itemKey": "curtidor",
    "name": "Curtidor",
    "description": "Prepara couro para oficinas de vestuário e equipamento.",
    "className": "",
    "faithPath": "",
    "groupName": "Couro",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Couro",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 36,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "758d8c91-e9fb-474c-a60e-3edc79513da1",
    "kind": "craft",
    "itemKey": "sapateiro",
    "name": "Sapateiro",
    "description": "Produz e repara botas, sapatos e peças para viagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Couro",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Couro",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 37,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "56e34d30-01b7-4c5c-ab0b-04194a7e0933",
    "kind": "craft",
    "itemKey": "seleiro",
    "name": "Seleiro",
    "description": "Ajusta selas, arreios e bolsas de montaria.",
    "className": "",
    "faithPath": "",
    "groupName": "Couro",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Couro",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 38,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6f72e5da-c7b4-4c46-a046-fb89e8a33ee4",
    "kind": "craft",
    "itemKey": "luveiro",
    "name": "Luveiro",
    "description": "Faz luvas de trabalho, de proteção ou de cerimônia.",
    "className": "",
    "faithPath": "",
    "groupName": "Couro",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Couro",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 39,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7675365a-aac7-4c45-a0b9-e066a24c5106",
    "kind": "craft",
    "itemKey": "peleiro",
    "name": "Peleiro",
    "description": "Prepara forros, capas e coberturas de pele.",
    "className": "",
    "faithPath": "",
    "groupName": "Couro",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Couro",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 40,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a5c33a03-91bc-4c7d-a45b-191f9542f0ce",
    "kind": "craft",
    "itemKey": "cordoeiro",
    "name": "Cordoeiro",
    "description": "Faz cordas, cabos e redes de acordo com a carga.",
    "className": "",
    "faithPath": "",
    "groupName": "Fibras",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Fibras",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 41,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6dd8531a-00e3-47a9-ab44-cc24140d9319",
    "kind": "craft",
    "itemKey": "veleiro",
    "name": "Fabricante de velas náuticas",
    "description": "Corta e costura velas para barcos e embarcações.",
    "className": "",
    "faithPath": "",
    "groupName": "Têxteis",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Têxteis",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 42,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8ab76ac0-f402-4122-aa2a-927e59df3439",
    "kind": "craft",
    "itemKey": "fabricante_de_flechas",
    "name": "Fabricante de flechas",
    "description": "Fornece conjuntos de flechas do tipo pedido na campanha.",
    "className": "",
    "faithPath": "",
    "groupName": "Armamento",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Armamento",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 43,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "fc1fad49-001b-4cea-a261-141fed096135",
    "kind": "craft",
    "itemKey": "arcoeiro",
    "name": "Fabricante de arcos",
    "description": "Ajusta o arco e recupera equipamentos de arqueria na ficção.",
    "className": "",
    "faithPath": "",
    "groupName": "Armamento",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Armamento",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 44,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "da348ecb-dda4-44c2-a118-851c3acf5079",
    "kind": "craft",
    "itemKey": "agricultor",
    "name": "Agricultor",
    "description": "Planeja plantio e identifica riscos para uma safra.",
    "className": "",
    "faithPath": "",
    "groupName": "Cultivo",
    "status": "approved",
    "parentKey": "sobrevivencia",
    "era": "medieval",
    "metadata": {
      "family": "Cultivo",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "sobrevivencia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 45,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1e9c1327-1598-4a25-abb3-4a062874290c",
    "kind": "craft",
    "itemKey": "hortelao",
    "name": "Hortelão",
    "description": "Cultiva verduras, ervas e plantas de quintal.",
    "className": "",
    "faithPath": "",
    "groupName": "Cultivo",
    "status": "approved",
    "parentKey": "botanica",
    "era": "medieval",
    "metadata": {
      "family": "Cultivo",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "botanica",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 46,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f02e7542-3704-45c4-ab73-75ce89340d26",
    "kind": "craft",
    "itemKey": "viticultor",
    "name": "Viticultor",
    "description": "Mantém vinhedos e organiza a colheita de uvas.",
    "className": "",
    "faithPath": "",
    "groupName": "Cultivo",
    "status": "approved",
    "parentKey": "botanica",
    "era": "medieval",
    "metadata": {
      "family": "Cultivo",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "botanica",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 47,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1bb6c1e5-592a-4457-a57b-9b61e8150e7e",
    "kind": "craft",
    "itemKey": "apicultor",
    "name": "Apicultor",
    "description": "Cuida de colmeias e fornece mel e cera.",
    "className": "",
    "faithPath": "",
    "groupName": "Criação",
    "status": "approved",
    "parentKey": "empatiaAnimais",
    "era": "medieval",
    "metadata": {
      "family": "Criação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "empatiaAnimais",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 48,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "bd2457da-f95e-462f-a7d3-4921f809baf2",
    "kind": "craft",
    "itemKey": "pastor",
    "name": "Pastor de rebanho",
    "description": "Conduz animais e identifica riscos nas rotas do pasto.",
    "className": "",
    "faithPath": "",
    "groupName": "Criação",
    "status": "approved",
    "parentKey": "empatiaAnimais",
    "era": "medieval",
    "metadata": {
      "family": "Criação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "empatiaAnimais",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 49,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9141041e-9880-4fbc-a231-f49117eb1abc",
    "kind": "craft",
    "itemKey": "criador_cavalos",
    "name": "Criador de cavalos",
    "description": "Avalia temperamento e aptidão de montarias.",
    "className": "",
    "faithPath": "",
    "groupName": "Criação",
    "status": "approved",
    "parentKey": "empatiaAnimais",
    "era": "medieval",
    "metadata": {
      "family": "Criação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "empatiaAnimais",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 50,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "36128dcf-2ad2-4e2a-a882-418339f7a351",
    "kind": "craft",
    "itemKey": "tratador",
    "name": "Tratador de estábulo",
    "description": "Cuida da rotina de animais e prepara o estábulo.",
    "className": "",
    "faithPath": "",
    "groupName": "Criação",
    "status": "approved",
    "parentKey": "empatiaAnimais",
    "era": "medieval",
    "metadata": {
      "family": "Criação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "empatiaAnimais",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 51,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6cc2f591-6343-4c1d-a480-108e69dec4de",
    "kind": "craft",
    "itemKey": "falcoeiro",
    "name": "Falcoeiro",
    "description": "Treina aves de rapina para caça e demonstração em corte.",
    "className": "",
    "faithPath": "",
    "groupName": "Caça",
    "status": "approved",
    "parentKey": "falcoaria",
    "era": "medieval",
    "metadata": {
      "family": "Caça",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "falcoaria",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 52,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9f077553-93ee-434f-a1f3-bf1881bcc79e",
    "kind": "craft",
    "itemKey": "cacador",
    "name": "Caçador profissional",
    "description": "Lê rastros e acompanha deslocamentos da fauna.",
    "className": "",
    "faithPath": "",
    "groupName": "Caça",
    "status": "approved",
    "parentKey": "rastreamento",
    "era": "medieval",
    "metadata": {
      "family": "Caça",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "rastreamento",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 53,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ef1e5db1-aa44-4ddf-ac18-30d88b7884e5",
    "kind": "craft",
    "itemKey": "pescador",
    "name": "Pescador",
    "description": "Conhece pontos de pesca e mantém o fornecimento de peixe.",
    "className": "",
    "faithPath": "",
    "groupName": "Pesca",
    "status": "approved",
    "parentKey": "sobrevivencia",
    "era": "medieval",
    "metadata": {
      "family": "Pesca",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "sobrevivencia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 54,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "aae4109b-d46b-4387-a16f-898c903b205e",
    "kind": "craft",
    "itemKey": "moleiro",
    "name": "Moleiro",
    "description": "Mói grãos e administra o serviço do moinho.",
    "className": "",
    "faithPath": "",
    "groupName": "Alimentação",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Alimentação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 55,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3544544f-1cbf-46e0-a0ec-ed377a0bbb63",
    "kind": "craft",
    "itemKey": "padeiro",
    "name": "Padeiro",
    "description": "Prepara pão e rações de viagem por encomenda.",
    "className": "",
    "faithPath": "",
    "groupName": "Alimentação",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Alimentação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 56,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2d32b8fc-cec0-444c-ad75-5ee92b49da9c",
    "kind": "craft",
    "itemKey": "cozinheiro",
    "name": "Cozinheiro",
    "description": "Planeja refeições de caminho, estalagem ou banquete.",
    "className": "",
    "faithPath": "",
    "groupName": "Alimentação",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Alimentação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 57,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "37899f8f-226b-4a27-af3b-3a20cda3fedf",
    "kind": "craft",
    "itemKey": "acougueiro",
    "name": "Açougueiro",
    "description": "Organiza cortes, conservação e venda de carne para a vila.",
    "className": "",
    "faithPath": "",
    "groupName": "Alimentação",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Alimentação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 58,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a6316a61-ed34-4261-aa47-f234b2885f1f",
    "kind": "craft",
    "itemKey": "queijeiro",
    "name": "Queijeiro",
    "description": "Produz e armazena queijos para consumo e comércio.",
    "className": "",
    "faithPath": "",
    "groupName": "Alimentação",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Alimentação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 59,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "fde95f64-9457-4a52-a3df-d6ecaf79b111",
    "kind": "craft",
    "itemKey": "cervejeiro",
    "name": "Cervejeiro",
    "description": "Fornece bebida para mercados, estalagens e festas.",
    "className": "",
    "faithPath": "",
    "groupName": "Alimentação",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Alimentação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 60,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "55f57d7d-0ab6-4bf3-afaa-a285c38e57ce",
    "kind": "craft",
    "itemKey": "vinhateiro",
    "name": "Vinhateiro",
    "description": "Cuida das cubas, da guarda e da distribuição do vinho.",
    "className": "",
    "faithPath": "",
    "groupName": "Alimentação",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Alimentação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 61,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "adf34b71-5d5c-424d-a884-0a6d3cc84fb7",
    "kind": "craft",
    "itemKey": "salineiro",
    "name": "Salineiro",
    "description": "Fornece sal para comércio e conservação de alimentos.",
    "className": "",
    "faithPath": "",
    "groupName": "Extração",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Extração",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 62,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8dad45f8-5e7c-44c4-ac95-0f4664077870",
    "kind": "craft",
    "itemKey": "velador",
    "name": "Fabricante de velas",
    "description": "Produz velas de iluminação para viagens, oficinas e altares.",
    "className": "",
    "faithPath": "",
    "groupName": "Manufatura",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Manufatura",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 63,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "404083b3-4db0-4d53-a065-98d82b30ed97",
    "kind": "craft",
    "itemKey": "saboeiro",
    "name": "Saboeiro",
    "description": "Faz sabão para consumo doméstico, hospitais e banhos públicos.",
    "className": "",
    "faithPath": "",
    "groupName": "Manufatura",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Manufatura",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 64,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "445fdc59-37e5-40c7-a168-3f335743526c",
    "kind": "craft",
    "itemKey": "boticario",
    "name": "Boticário",
    "description": "Gere a botica e identifica preparados de cura do cenário.",
    "className": "",
    "faithPath": "",
    "groupName": "Saúde",
    "status": "approved",
    "parentKey": "medicina",
    "era": "medieval",
    "metadata": {
      "family": "Saúde",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "medicina",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 65,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a6d8896b-c0dd-4aea-adea-c90028ef713e",
    "kind": "craft",
    "itemKey": "herbalista",
    "name": "Herbalista",
    "description": "Localiza e classifica ervas, comprando ou coletando ingredientes.",
    "className": "",
    "faithPath": "",
    "groupName": "Saúde",
    "status": "approved",
    "parentKey": "botanica",
    "era": "medieval",
    "metadata": {
      "family": "Saúde",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "botanica",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 66,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e81e2b32-1720-4f17-af1a-44a831cb9347",
    "kind": "craft",
    "itemKey": "barbeiro_cirurgiao",
    "name": "Barbeiro-cirurgião",
    "description": "Cuida de feridos em vila, corte ou campanha pela regra da mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Saúde",
    "status": "approved",
    "parentKey": "medicina",
    "era": "medieval",
    "metadata": {
      "family": "Saúde",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "medicina",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 67,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "95faf426-2e8f-4489-a8ba-aab480251c33",
    "kind": "craft",
    "itemKey": "curandeiro",
    "name": "Curandeiro",
    "description": "Presta cuidados com os saberes locais e acompanha a recuperação.",
    "className": "",
    "faithPath": "",
    "groupName": "Saúde",
    "status": "approved",
    "parentKey": "medicina",
    "era": "medieval",
    "metadata": {
      "family": "Saúde",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "medicina",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 68,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f2282762-914c-46c6-a95e-828bd5045993",
    "kind": "craft",
    "itemKey": "parteira",
    "name": "Parteira",
    "description": "Acompanha partos e dá apoio às famílias da comunidade.",
    "className": "",
    "faithPath": "",
    "groupName": "Saúde",
    "status": "approved",
    "parentKey": "medicina",
    "era": "medieval",
    "metadata": {
      "family": "Saúde",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "medicina",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 69,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3986d170-25da-4cb8-a500-55e916b10600",
    "kind": "craft",
    "itemKey": "medico",
    "name": "Médico de corte",
    "description": "Investiga enfermidades fictícias e atende a casa que o patrocina.",
    "className": "",
    "faithPath": "",
    "groupName": "Saúde",
    "status": "approved",
    "parentKey": "medicina",
    "era": "medieval",
    "metadata": {
      "family": "Saúde",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "medicina",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 70,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0dd0d1b4-7651-4111-aece-282df8db1306",
    "kind": "craft",
    "itemKey": "cuidador",
    "name": "Cuidador de enfermaria",
    "description": "Acompanha convalescentes e organiza suprimentos de uma enfermaria.",
    "className": "",
    "faithPath": "",
    "groupName": "Saúde",
    "status": "approved",
    "parentKey": "primeiros_socorros",
    "era": "medieval",
    "metadata": {
      "family": "Saúde",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "primeiros_socorros",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 71,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8642b3e0-96db-48de-a9b8-2750ed57a80c",
    "kind": "craft",
    "itemKey": "mercador",
    "name": "Mercador",
    "description": "Compra e revende em rotas ou feiras recorrentes.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "approved",
    "parentKey": "financas",
    "era": "medieval",
    "metadata": {
      "family": "Comércio",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "financas",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 72,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2db45228-3254-4ed4-a08a-420b69fb6c8b",
    "kind": "craft",
    "itemKey": "caixeiro",
    "name": "Atendente de banca",
    "description": "Registra vendas e identifica encomendas de compradores.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "approved",
    "parentKey": "financas",
    "era": "medieval",
    "metadata": {
      "family": "Comércio",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "financas",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 73,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4b0bab27-a5aa-4c4d-a9e6-522f7a31cf81",
    "kind": "craft",
    "itemKey": "cambista",
    "name": "Cambista",
    "description": "Avalia moedas e negocia trocas de numerário.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "approved",
    "parentKey": "financas",
    "era": "medieval",
    "metadata": {
      "family": "Comércio",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "financas",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 74,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6ea23d33-d6d9-4cce-a1d7-a933d7c46657",
    "kind": "craft",
    "itemKey": "avaliador",
    "name": "Avaliador de mercadorias",
    "description": "Atesta qualidade e valor de lotes, joias ou peças de ofício.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "approved",
    "parentKey": "financas",
    "era": "medieval",
    "metadata": {
      "family": "Comércio",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "financas",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 75,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5dcafc25-7d30-4b63-a6f8-ead71b76b1a3",
    "kind": "craft",
    "itemKey": "estalajadeiro",
    "name": "Estalajadeiro",
    "description": "Oferece alojamento e conhece visitantes habituais da rota.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "approved",
    "parentKey": "manha",
    "era": "medieval",
    "metadata": {
      "family": "Comércio",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "manha",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 76,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f9e1dbf1-6dc1-48b6-a144-4a569d62e54e",
    "kind": "craft",
    "itemKey": "taberneiro",
    "name": "Taberneiro",
    "description": "Serve fregueses e percebe rumores em circulação.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "approved",
    "parentKey": "manha",
    "era": "medieval",
    "metadata": {
      "family": "Comércio",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "manha",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 77,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e2d12991-b3f6-4eb8-a1b8-106b5b218f38",
    "kind": "craft",
    "itemKey": "carreteiro",
    "name": "Carreteiro",
    "description": "Transporta mercadorias e conhece trechos transitáveis.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "approved",
    "parentKey": "conducao",
    "era": "medieval",
    "metadata": {
      "family": "Transporte",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "conducao",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 78,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "18c7d583-f258-48a3-a580-b2c3b23cb751",
    "kind": "craft",
    "itemKey": "mensageiro",
    "name": "Mensageiro",
    "description": "Entrega mensagens e conhece pontos de troca na rota.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "approved",
    "parentKey": "montaria",
    "era": "medieval",
    "metadata": {
      "family": "Transporte",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "montaria",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 79,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "01c3912c-1aef-400f-a3fd-44ddcd1a8067",
    "kind": "craft",
    "itemKey": "guia",
    "name": "Guia de caminhos",
    "description": "Encontra desvios e conduz grupos por terreno difícil.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "approved",
    "parentKey": "sobrevivencia",
    "era": "medieval",
    "metadata": {
      "family": "Transporte",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "sobrevivencia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 80,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6466aae5-49a3-4389-af8f-0e7349350ad2",
    "kind": "craft",
    "itemKey": "barqueiro",
    "name": "Barqueiro",
    "description": "Transporta gente e encomendas em rios e travessias.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "approved",
    "parentKey": "pilotagem_fluvial",
    "era": "medieval",
    "metadata": {
      "family": "Transporte",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "pilotagem_fluvial",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 81,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1f15e184-632e-4572-ae75-dcb80f47f316",
    "kind": "craft",
    "itemKey": "marinheiro",
    "name": "Marinheiro",
    "description": "Trabalha na tripulação e executa manobras de viagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "approved",
    "parentKey": "navegacao",
    "era": "medieval",
    "metadata": {
      "family": "Transporte",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "navegacao",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 82,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "300a812d-ff40-4d26-ae1c-8ba1bceb56d9",
    "kind": "craft",
    "itemKey": "piloto_naval",
    "name": "Piloto naval",
    "description": "Orienta a embarcação em correntes, canais e enseadas.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "approved",
    "parentKey": "navegacao",
    "era": "medieval",
    "metadata": {
      "family": "Transporte",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "navegacao",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 83,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "43b6bfbf-a7c7-4235-ab25-054e6f4db01e",
    "kind": "craft",
    "itemKey": "estivador",
    "name": "Estivador",
    "description": "Move e organiza volumes de carga no cais.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "approved",
    "parentKey": "esportes",
    "era": "medieval",
    "metadata": {
      "family": "Transporte",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "esportes",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 84,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e5e2b607-d6aa-4e5b-afa5-619254db7b61",
    "kind": "craft",
    "itemKey": "guardiao_de_armazem",
    "name": "Encarregado de armazém",
    "description": "Confere entradas, saídas e perdas de mantimentos.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "approved",
    "parentKey": "financas",
    "era": "medieval",
    "metadata": {
      "family": "Comércio",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "financas",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 85,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2eb02a53-9924-44e3-a81a-f15f38526c2e",
    "kind": "craft",
    "itemKey": "escriba",
    "name": "Escriba",
    "description": "Registra cartas, acordos, contas e inventários.",
    "className": "",
    "faithPath": "",
    "groupName": "Escrita",
    "status": "approved",
    "parentKey": "linguistica",
    "era": "medieval",
    "metadata": {
      "family": "Escrita",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "linguistica",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 86,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7a4159bc-c9ba-4896-ade7-3e096384d330",
    "kind": "craft",
    "itemKey": "copista",
    "name": "Copista",
    "description": "Transcreve documentos e compara versões manuscritas.",
    "className": "",
    "faithPath": "",
    "groupName": "Escrita",
    "status": "approved",
    "parentKey": "paleografia",
    "era": "medieval",
    "metadata": {
      "family": "Escrita",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "paleografia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 87,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7763a2ed-a9f0-42ad-a06b-617a466212ea",
    "kind": "craft",
    "itemKey": "iluminador",
    "name": "Iluminador",
    "description": "Ilustra, decora e restaura páginas manuscritas.",
    "className": "",
    "faithPath": "",
    "groupName": "Escrita",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Escrita",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 88,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "04fbc9c3-7def-4671-a85e-bda081027509",
    "kind": "craft",
    "itemKey": "encadernador",
    "name": "Encadernador",
    "description": "Fecha, restaura e protege códices e registros.",
    "className": "",
    "faithPath": "",
    "groupName": "Escrita",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Escrita",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 89,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "514c9c0e-f282-45a5-a49e-215665f20783",
    "kind": "craft",
    "itemKey": "cartografo",
    "name": "Cartógrafo",
    "description": "Desenha rotas e atualiza cartas a partir de relatos e medições.",
    "className": "",
    "faithPath": "",
    "groupName": "Escrita",
    "status": "approved",
    "parentKey": "cartografia_pratica",
    "era": "medieval",
    "metadata": {
      "family": "Escrita",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "cartografia_pratica",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 90,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8c7615cb-cefd-42a8-ada9-705854ec18fe",
    "kind": "craft",
    "itemKey": "tradutor",
    "name": "Tradutor e intérprete",
    "description": "Interpreta negociações e documentos em outra língua.",
    "className": "",
    "faithPath": "",
    "groupName": "Escrita",
    "status": "approved",
    "parentKey": "linguistica",
    "era": "medieval",
    "metadata": {
      "family": "Escrita",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "linguistica",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 91,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1095045a-49ff-4b4f-a5ae-c56828b1e62c",
    "kind": "craft",
    "itemKey": "professor",
    "name": "Preceptor",
    "description": "Ensina leitura, cálculo ou etiqueta a aprendizes.",
    "className": "",
    "faithPath": "",
    "groupName": "Ensino",
    "status": "approved",
    "parentKey": "academicos",
    "era": "medieval",
    "metadata": {
      "family": "Ensino",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "academicos",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 92,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d0d71f3c-c679-4e5e-a105-67f16e46e05f",
    "kind": "craft",
    "itemKey": "arquivista",
    "name": "Guardião de arquivos",
    "description": "Localiza cartas antigas e controla o acesso ao acervo.",
    "className": "",
    "faithPath": "",
    "groupName": "Escrita",
    "status": "approved",
    "parentKey": "academicos",
    "era": "medieval",
    "metadata": {
      "family": "Escrita",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "academicos",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 93,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "45fee76d-d89e-41a7-adf8-44955b7ddbd0",
    "kind": "craft",
    "itemKey": "pintor",
    "name": "Pintor",
    "description": "Produz retratos, painéis e decoração narrativa.",
    "className": "",
    "faithPath": "",
    "groupName": "Artes",
    "status": "approved",
    "parentKey": "expressao",
    "era": "medieval",
    "metadata": {
      "family": "Artes",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "expressao",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 94,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b1762638-7677-4611-a9d2-c2586b78d1d0",
    "kind": "craft",
    "itemKey": "escultor",
    "name": "Escultor",
    "description": "Trabalha imagens de pedra, madeira ou outros materiais.",
    "className": "",
    "faithPath": "",
    "groupName": "Artes",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Artes",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 95,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a61b885b-d5f7-4830-a19c-2e5934421bef",
    "kind": "craft",
    "itemKey": "trovador",
    "name": "Trovador",
    "description": "Compõe e apresenta versos, levando notícias entre cortes.",
    "className": "",
    "faithPath": "",
    "groupName": "Artes",
    "status": "approved",
    "parentKey": "performance",
    "era": "medieval",
    "metadata": {
      "family": "Artes",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "performance",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 96,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3c66c5ed-478b-4ae3-a22d-440f4c7fbe8b",
    "kind": "craft",
    "itemKey": "musico",
    "name": "Músico de ofício",
    "description": "Acompanha festas, cortejos e apresentações.",
    "className": "",
    "faithPath": "",
    "groupName": "Artes",
    "status": "approved",
    "parentKey": "instrumentos",
    "era": "medieval",
    "metadata": {
      "family": "Artes",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "instrumentos",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 97,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "aefc1a11-536d-4ef9-af5d-20c1d48e568e",
    "kind": "craft",
    "itemKey": "ator",
    "name": "Ator itinerante",
    "description": "Apresenta cenas e histórias em feiras e praças.",
    "className": "",
    "faithPath": "",
    "groupName": "Artes",
    "status": "approved",
    "parentKey": "performance",
    "era": "medieval",
    "metadata": {
      "family": "Artes",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "performance",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 98,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e8f32a97-e55f-441b-a59e-7d318ec9b1da",
    "kind": "craft",
    "itemKey": "dancarino",
    "name": "Dançarino",
    "description": "Ensina ou apresenta danças em festas e ritos.",
    "className": "",
    "faithPath": "",
    "groupName": "Artes",
    "status": "approved",
    "parentKey": "danca",
    "era": "medieval",
    "metadata": {
      "family": "Artes",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "danca",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 99,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9b01ce19-548e-46b3-a917-4d0b24197328",
    "kind": "craft",
    "itemKey": "impressor",
    "name": "Impressor",
    "description": "Reproduz folhetos e livros onde houver imprensa disponível.",
    "className": "",
    "faithPath": "",
    "groupName": "Escrita",
    "status": "approved",
    "parentKey": "oficios",
    "era": "depende_epoca",
    "metadata": {
      "family": "Escrita",
      "ambientacaoRaw": "Depende da época",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 100,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "fa639e7f-42d4-4db0-adf0-b71d591a48c6",
    "kind": "craft",
    "itemKey": "mordomo",
    "name": "Mordomo",
    "description": "Coordena pessoal, mesa e suprimentos de uma casa.",
    "className": "",
    "faithPath": "",
    "groupName": "Administração",
    "status": "approved",
    "parentKey": "etiqueta",
    "era": "medieval",
    "metadata": {
      "family": "Administração",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "etiqueta",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 101,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "71c3b4cd-f8bd-455d-a12c-7ee7c499efe1",
    "kind": "craft",
    "itemKey": "administrador_feudo",
    "name": "Administrador de feudo",
    "description": "Concilia contas, rendas e obrigações do domínio.",
    "className": "",
    "faithPath": "",
    "groupName": "Administração",
    "status": "approved",
    "parentKey": "contabilidade",
    "era": "medieval",
    "metadata": {
      "family": "Administração",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "contabilidade",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 102,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5a71eab7-707e-457a-a4a5-76ca05e4385d",
    "kind": "craft",
    "itemKey": "arauto",
    "name": "Arauto",
    "description": "Anuncia visitantes, reconhece brasões e dá voz a proclamações.",
    "className": "",
    "faithPath": "",
    "groupName": "Administração",
    "status": "approved",
    "parentKey": "heraldica",
    "era": "medieval",
    "metadata": {
      "family": "Administração",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "heraldica",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 103,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c1000e3c-3f4f-402d-ad3b-22c256ad83e3",
    "kind": "craft",
    "itemKey": "notario",
    "name": "Notário",
    "description": "Formaliza documentos e conhece arquivos de atos públicos.",
    "className": "",
    "faithPath": "",
    "groupName": "Justiça",
    "status": "approved",
    "parentKey": "direito",
    "era": "medieval",
    "metadata": {
      "family": "Justiça",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "direito",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 104,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f1cfecda-0c3e-47b3-a885-93362ad1a80f",
    "kind": "craft",
    "itemKey": "procurador",
    "name": "Procurador",
    "description": "Representa o interesse de alguém perante a autoridade local.",
    "className": "",
    "faithPath": "",
    "groupName": "Justiça",
    "status": "approved",
    "parentKey": "direito",
    "era": "medieval",
    "metadata": {
      "family": "Justiça",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "direito",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 105,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ffabd572-cea8-41bd-a593-6d993a96de86",
    "kind": "craft",
    "itemKey": "juiz",
    "name": "Juiz ou magistrado",
    "description": "Ouve litígios e arbitra com base na jurisdição da crônica.",
    "className": "",
    "faithPath": "",
    "groupName": "Justiça",
    "status": "approved",
    "parentKey": "direito",
    "era": "medieval",
    "metadata": {
      "family": "Justiça",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "direito",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 106,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "26978951-73a9-4d3a-a098-e0b4b959416c",
    "kind": "craft",
    "itemKey": "coletor",
    "name": "Cobrador de tributos",
    "description": "Confere listas do que é devido e registra pagamentos.",
    "className": "",
    "faithPath": "",
    "groupName": "Administração",
    "status": "approved",
    "parentKey": "contabilidade",
    "era": "medieval",
    "metadata": {
      "family": "Administração",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "contabilidade",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 107,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "95204a1e-021b-47ec-a2fe-ba420037730f",
    "kind": "craft",
    "itemKey": "emissario",
    "name": "Emissário",
    "description": "Leva instruções, negocia termos e relata o resultado à sua casa.",
    "className": "",
    "faithPath": "",
    "groupName": "Diplomacia",
    "status": "approved",
    "parentKey": "diplomacia_feudal",
    "era": "medieval",
    "metadata": {
      "family": "Diplomacia",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "diplomacia_feudal",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 108,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "aea62f31-6ff7-4c08-af19-f426a5141329",
    "kind": "craft",
    "itemKey": "sacristao",
    "name": "Sacristão",
    "description": "Gerencia espaços, objetos e preparação de cerimônias.",
    "className": "",
    "faithPath": "",
    "groupName": "Religião",
    "status": "approved",
    "parentKey": "teologia",
    "era": "medieval",
    "metadata": {
      "family": "Religião",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "teologia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 109,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0defa033-b3a7-4db9-a5ac-408f921140d0",
    "kind": "craft",
    "itemKey": "capelao",
    "name": "Capelão",
    "description": "Atende uma casa ou guarnição e conduz seus ritos.",
    "className": "",
    "faithPath": "",
    "groupName": "Religião",
    "status": "approved",
    "parentKey": "teologia",
    "era": "medieval",
    "metadata": {
      "family": "Religião",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "teologia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 110,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "81f29dd5-69fe-4d04-ad2f-0653ffa9415d",
    "kind": "craft",
    "itemKey": "guarda_templo",
    "name": "Guardião de santuário",
    "description": "Organiza o acesso aos espaços protegidos de um templo.",
    "className": "",
    "faithPath": "",
    "groupName": "Religião",
    "status": "approved",
    "parentKey": "seguranca",
    "era": "medieval",
    "metadata": {
      "family": "Religião",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "seguranca",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 111,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8b66f36f-9260-4f61-a45a-d6b189135f4e",
    "kind": "craft",
    "itemKey": "carcereiro",
    "name": "Carcereiro",
    "description": "Mantém o registro e a guarda de uma prisão.",
    "className": "",
    "faithPath": "",
    "groupName": "Justiça",
    "status": "approved",
    "parentKey": "seguranca",
    "era": "medieval",
    "metadata": {
      "family": "Justiça",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "seguranca",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 112,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1e3abe0e-8aea-4e26-a045-7a877386aaf0",
    "kind": "craft",
    "itemKey": "sentinela",
    "name": "Sentinela",
    "description": "Fiscaliza entradas e comunica incidentes à guarnição.",
    "className": "",
    "faithPath": "",
    "groupName": "Segurança",
    "status": "approved",
    "parentKey": "vigilancia",
    "era": "medieval",
    "metadata": {
      "family": "Segurança",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "vigilancia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 113,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c9827078-702a-4a10-a3b8-a56e0fc4d40c",
    "kind": "craft",
    "itemKey": "escolta",
    "name": "Escolta",
    "description": "Protege viajantes e coordena trajetos de risco.",
    "className": "",
    "faithPath": "",
    "groupName": "Segurança",
    "status": "approved",
    "parentKey": "prontidao",
    "era": "medieval",
    "metadata": {
      "family": "Segurança",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "prontidao",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 114,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3516bcf0-24e9-473f-aa76-2c5ec422b102",
    "kind": "craft",
    "itemKey": "mercenario",
    "name": "Mercenário",
    "description": "Cumpre contratos de proteção ou combate na ficção.",
    "className": "",
    "faithPath": "",
    "groupName": "Segurança",
    "status": "approved",
    "parentKey": "armasBrancas",
    "era": "medieval",
    "metadata": {
      "family": "Segurança",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "armasBrancas",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 115,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8a03398e-6771-408f-a491-3f708a686a4d",
    "kind": "craft",
    "itemKey": "batedor",
    "name": "Batedor",
    "description": "Verifica o terreno adiante e relata movimentos observados.",
    "className": "",
    "faithPath": "",
    "groupName": "Segurança",
    "status": "approved",
    "parentKey": "rastreamento",
    "era": "medieval",
    "metadata": {
      "family": "Segurança",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "rastreamento",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 116,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f301cefe-e56d-403f-a8af-6ca4a70a8771",
    "kind": "craft",
    "itemKey": "guarda_florestal",
    "name": "Guarda de florestas",
    "description": "Vigia áreas de caça e reconhece invasões de terreno.",
    "className": "",
    "faithPath": "",
    "groupName": "Segurança",
    "status": "approved",
    "parentKey": "sobrevivencia",
    "era": "medieval",
    "metadata": {
      "family": "Segurança",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "sobrevivencia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 117,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "82f22fc5-fd90-4bb8-aa6d-91b91da7e072",
    "kind": "craft",
    "itemKey": "informante",
    "name": "Informante",
    "description": "Fornece rumores e identifica quem tem acesso a uma notícia.",
    "className": "",
    "faithPath": "",
    "groupName": "Informação",
    "status": "approved",
    "parentKey": "manha",
    "era": "medieval",
    "metadata": {
      "family": "Informação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "manha",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 118,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e22e7bee-4810-43ef-a58a-14df8a4353ec",
    "kind": "craft",
    "itemKey": "espiao",
    "name": "Espião",
    "description": "Observa facções e transmite o que descobriu ao patrono.",
    "className": "",
    "faithPath": "",
    "groupName": "Informação",
    "status": "approved",
    "parentKey": "disfarce_social",
    "era": "medieval",
    "metadata": {
      "family": "Informação",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "disfarce_social",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 119,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ad562f99-ece3-4e43-a33a-20adad9c199e",
    "kind": "craft",
    "itemKey": "atravessador",
    "name": "Atravessador",
    "description": "Intermedeia trocas entre círculos que evitam contato direto.",
    "className": "",
    "faithPath": "",
    "groupName": "Submundo",
    "status": "approved",
    "parentKey": "manha",
    "era": "medieval",
    "metadata": {
      "family": "Submundo",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "manha",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 120,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0cd990c6-fff7-462f-aa3f-14e22b9b914a",
    "kind": "craft",
    "itemKey": "contrabandista",
    "name": "Contrabandista",
    "description": "Conhece rotas clandestinas e compradores da ficção.",
    "className": "",
    "faithPath": "",
    "groupName": "Submundo",
    "status": "approved",
    "parentKey": "manha",
    "era": "medieval",
    "metadata": {
      "family": "Submundo",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "manha",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 121,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a6d5234a-f108-41ad-a530-aa8303a91d15",
    "kind": "craft",
    "itemKey": "falsario",
    "name": "Falsário",
    "description": "Reproduz selos e documentos dentro da resolução narrativa.",
    "className": "",
    "faithPath": "",
    "groupName": "Submundo",
    "status": "approved",
    "parentKey": "oficios",
    "era": "medieval",
    "metadata": {
      "family": "Submundo",
      "ambientacaoRaw": "Medieval",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 122,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f2f1c1cf-f916-4358-a0a5-a78b4dad8071",
    "kind": "craft",
    "itemKey": "alquimista",
    "name": "Alquimista",
    "description": "Investiga reagentes e prepara elixires fictícios por encomenda.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "alquimia",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "alquimia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 123,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "bd075e9b-64b2-437c-ab40-c8b8ff72cf9a",
    "kind": "craft",
    "itemKey": "gravador_de_runas",
    "name": "Gravador de runas",
    "description": "Inscreve sinais encantados em objetos e locais.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "rituais",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "rituais",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 124,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "43e70f77-d838-4807-a7eb-188e8484ddc0",
    "kind": "craft",
    "itemKey": "encantador",
    "name": "Encantador de artefatos",
    "description": "Vincula efeitos narrativos a objetos especiais.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "ocultismo",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "ocultismo",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 125,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e071e717-4981-4ef8-a720-e48e7bc10a7a",
    "kind": "craft",
    "itemKey": "guardiao_de_reliquias",
    "name": "Guardião de relíquias",
    "description": "Examina procedência e guarda objetos de poder.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "ocultismo",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "ocultismo",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 126,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f7e6b347-7026-4c89-a7cd-845be8a2d6e4",
    "kind": "craft",
    "itemKey": "exorcista",
    "name": "Exorcista",
    "description": "Investiga assombrações e conduz ritos de afastamento na ficção.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "espiritos",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "espiritos",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 127,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a039bd06-164f-43d0-a866-531391b0d8f5",
    "kind": "craft",
    "itemKey": "medium",
    "name": "Médium",
    "description": "Interpreta manifestações e negocia com entidades do cenário.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "espiritos",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "espiritos",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 128,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b4d9b2e5-874b-438c-af91-5850f7661ec8",
    "kind": "craft",
    "itemKey": "onironauta",
    "name": "Intérprete de sonhos",
    "description": "Interpreta mensagens oníricas e orienta jornadas de sonho.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "ocultismo",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "ocultismo",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 129,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5172b8be-b304-4401-ae9c-2cdeaf0040b1",
    "kind": "craft",
    "itemKey": "celador_de_portais",
    "name": "Vigia de portais",
    "description": "Monitora passagens mágicas e registra alterações nos selos.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "rituais",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "rituais",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 130,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "56dd8ecb-917b-4362-a644-fd04e1b9bc44",
    "kind": "craft",
    "itemKey": "tratador_de_criaturas",
    "name": "Tratador de criaturas místicas",
    "description": "Cuida de espécies fantásticas segundo o bestiário da crônica.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "manejo_de_ferais",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "manejo_de_ferais",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 131,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2b026db9-bb6d-4532-a3bd-23ec70038616",
    "kind": "craft",
    "itemKey": "cartografo_de_veus",
    "name": "Cartógrafo de passagens ocultas",
    "description": "Mapeia atalhos, portais e travessias entre regiões sobrenaturais.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "cartografia_pratica",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "cartografia_pratica",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 132,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9d905fdd-a801-43bd-aaff-f59df3aa8a04",
    "kind": "craft",
    "itemKey": "escriba_arcano",
    "name": "Escriba arcano",
    "description": "Decifra e conserva manuscritos com propriedades fantásticas.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "paleografia",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "paleografia",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 133,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4f0b0e3d-ee2e-4fbb-abab-fe3c979e8509",
    "kind": "craft",
    "itemKey": "restaurador_sagrado",
    "name": "Restaurador de objetos sagrados",
    "description": "Repara relicários e preserva suas inscrições rituais.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "oficios",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "oficios",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 134,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7fd85f10-ec70-496d-aad4-961ca022f181",
    "kind": "craft",
    "itemKey": "mediador_feerico",
    "name": "Mediador de pactos feéricos",
    "description": "Formaliza contrapartidas em acordos com cortes sobrenaturais.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "mediacao",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "mediacao",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 135,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "95e006c3-1a6f-45ba-a9de-c1e10e24569b",
    "kind": "craft",
    "itemKey": "vigia_do_sangue",
    "name": "Intendente de reservas de sangue",
    "description": "Coordena estoques e acordos de acesso em um refúgio vampírico.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "approved",
    "parentKey": "financas",
    "era": "fantasia",
    "metadata": {
      "family": "Sobrenatural",
      "ambientacaoRaw": "Fantástico",
      "competenceKey": "financas",
      "screens": [
        "T02",
        "T05",
        "T06",
        "T07",
        "T10",
        "T11",
        "T17",
        "T18",
        "T22",
        "T27"
      ]
    },
    "sortOrder": 136,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "cfe32a4c-b81c-4bff-a2e2-4bff754e3b7d",
    "kind": "resource",
    "itemKey": "hp",
    "name": "Vitalidade (HP)",
    "description": "Recebe dano e recuperação. O wizard registra o HP rolado.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Existe",
      "format": "Atual / máximo",
      "targetScope": "Todas as fichas",
      "codeBinding": "hp.current / hp.max",
      "screens": [
        "T04",
        "T06",
        "T07",
        "T11"
      ]
    },
    "sortOrder": 0,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "65dfbf24-0ba1-47ee-a189-e279caed0ccd",
    "kind": "resource",
    "itemKey": "mana",
    "name": "Mana",
    "description": "Reserva exibida conforme espécie. Pode ser gasta por habilidades criadas na mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Existe",
      "format": "Atual / máximo",
      "targetScope": "Perfis com Mana",
      "codeBinding": "mana.current / mana.max",
      "screens": [
        "T04",
        "T06",
        "T07",
        "T11"
      ]
    },
    "sortOrder": 1,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "695962d5-c801-4495-ac86-21176ad2f26b",
    "kind": "resource",
    "itemKey": "glamour",
    "name": "Glamour",
    "description": "Rótulo alternativo de Mana. A grafia Feérico do próprio wizard fica fora do teste que ativa esse rótulo.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "partial",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Parcial",
      "format": "Atual / máximo",
      "targetScope": "Perfis feéricos",
      "codeBinding": "mana.current / mana.max",
      "screens": [
        "T04",
        "T07",
        "T11"
      ]
    },
    "sortOrder": 2,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "99df18d3-5d4b-4df8-a2d8-c26079ac641e",
    "kind": "resource",
    "itemKey": "sangue",
    "name": "Pontos de sangue",
    "description": "O wizard inicia em 10 de 10 quando a espécie usa Sangue.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Existe",
      "format": "Atual / máximo",
      "targetScope": "Vampiros e perfis reconhecidos",
      "codeBinding": "blood.current / blood.max",
      "screens": [
        "T07",
        "T11"
      ]
    },
    "sortOrder": 3,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "48bb29ff-022f-4153-a732-e4811e31db86",
    "kind": "resource",
    "itemKey": "vontade",
    "name": "Força de vontade",
    "description": "O wizard usa Coragem para o valor inicial dos perfis que mostram Vontade.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Existe",
      "format": "Atual / máximo",
      "targetScope": "Vampiros e outros perfis elegíveis",
      "codeBinding": "will.current / will.max",
      "screens": [
        "T07",
        "T11"
      ]
    },
    "sortOrder": 4,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "28cf4515-d4ee-4552-aade-b2cfd8e2ea71",
    "kind": "resource",
    "itemKey": "essencia_dos_sonhos",
    "name": "Essência dos Sonhos",
    "description": "A barra aparece na Central da Ficha com 8 de 10 fixos. Falta saldo próprio na ficha e na mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "partial",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Parcial",
      "format": "Atual / máximo",
      "targetScope": "Perfis feéricos",
      "codeBinding": "Barra visual em CharacterResourceBars",
      "screens": [
        "T07",
        "T11"
      ]
    },
    "sortOrder": 5,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e3c1898b-b3c8-4e88-a651-e640a44beb45",
    "kind": "resource",
    "itemKey": "ca",
    "name": "Classe de Armadura (CA)",
    "description": "Defesa com valor base rolado pelo dado da classe e bônus de itens equipados.",
    "className": "",
    "faithPath": "",
    "groupName": "Defesa",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Defesa",
      "rawStatus": "Existe",
      "format": "Estatística derivada",
      "targetScope": "Todas as fichas",
      "codeBinding": "vitals.caValue / computeArmorClass",
      "screens": [
        "T04",
        "T06",
        "T07",
        "T11"
      ]
    },
    "sortOrder": 6,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d996a0bc-32e4-47fe-a1ba-3b79556f0ee8",
    "kind": "resource",
    "itemKey": "xp",
    "name": "Experiência (XP)",
    "description": "Marca o avanço de nível. O narrador concede XP pela mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Progressão",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Progressão",
      "rawStatus": "Existe",
      "format": "Pontos de progresso",
      "targetScope": "Todas as fichas",
      "codeBinding": "xp.current / xp.toNext",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 7,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d30efd75-0f85-41db-a9cd-7c7276d274c3",
    "kind": "resource",
    "itemKey": "humanidade",
    "name": "Trilha / Humanidade",
    "description": "Registra a trilha do personagem no bloco de virtudes.",
    "className": "",
    "faithPath": "",
    "groupName": "Trilhas",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Trilhas",
      "rawStatus": "Existe",
      "format": "Graduação 0–10",
      "targetScope": "Ficha, com título conforme espécie",
      "codeBinding": "balanceStats.humanidade",
      "screens": [
        "T07"
      ]
    },
    "sortOrder": 8,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "426197f3-ca76-4d2c-aa8a-2ecd38f2f4e8",
    "kind": "resource",
    "itemKey": "folego",
    "name": "Fôlego",
    "description": "Controle opcional de nado, esforço ou exposição sem ar.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Proposto",
      "format": "Atual / máximo",
      "targetScope": "Quem precisa respirar",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 9,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c50df66a-d83d-4a82-a62b-990aa3eb5681",
    "kind": "resource",
    "itemKey": "vigor_de_viagem",
    "name": "Energia de viagem",
    "description": "Reserva opcional para marcha e esforço entre descansos.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Proposto",
      "format": "Atual / máximo",
      "targetScope": "Expedições",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 10,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "549abd1e-2151-4e39-a181-5742e8f5c7e9",
    "kind": "resource",
    "itemKey": "lucidez",
    "name": "Lucidez",
    "description": "Acompanha desgaste mental com recuperação acordada na mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Proposto",
      "format": "Atual / máximo",
      "targetScope": "Campanhas de horror",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 11,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "de55430f-11a5-452a-af4f-76ad0ee43ea6",
    "kind": "resource",
    "itemKey": "impeto",
    "name": "Ímpeto",
    "description": "Serve como reserva de técnicas físicas em mesas que a adotem.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Proposto",
      "format": "Pontos por cena",
      "targetScope": "Classes elegíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 12,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "59d97f27-7b6e-4b65-aca0-6e5b54dcdf2c",
    "kind": "resource",
    "itemKey": "fome_vampirica",
    "name": "Fome vampírica",
    "description": "Pode funcionar como estado derivado de Sangue. Definir critérios de gatilho e alívio.",
    "className": "",
    "faithPath": "",
    "groupName": "Necessidades",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Necessidades",
      "rawStatus": "Proposto",
      "format": "Marcador de tensão",
      "targetScope": "Vampiros, se a crônica usar",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 13,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9635a372-94f9-48ef-aec6-9a6ef630e0cd",
    "kind": "resource",
    "itemKey": "fe_de_rito",
    "name": "Fé ritual",
    "description": "Reserva opcional para ritos. A identidade de Fé no site é um campo narrativo.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Proposto",
      "format": "Pontos ou usos",
      "targetScope": "Personagens autorizados pela crônica",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 14,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a2acc174-3cab-4d6e-a288-ffb955cbccb8",
    "kind": "resource",
    "itemKey": "cargas_misticas",
    "name": "Cargas místicas",
    "description": "A fonte informa quantos usos estão disponíveis e como se renovam.",
    "className": "",
    "faithPath": "",
    "groupName": "Reservas",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Reservas",
      "rawStatus": "Proposto",
      "format": "Usos por origem",
      "targetScope": "Classe, item ou ritual",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T11"
      ]
    },
    "sortOrder": 15,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2c827584-4d7e-44aa-a44a-eb4c64db7e09",
    "kind": "resource",
    "itemKey": "ouro",
    "name": "Moeda de ouro",
    "description": "Saldo de ouro usado pelo mercado e pela concessão da mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Moedas",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Moedas",
      "rawStatus": "Existe",
      "format": "Saldo em carteira",
      "targetScope": "Conta do jogador no ZIP",
      "codeBinding": "wallet.gold",
      "screens": [
        "T10",
        "T11",
        "T12",
        "T20"
      ]
    },
    "sortOrder": 16,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "cd620a83-1af7-4f2d-a0fc-4a8be9b80f36",
    "kind": "resource",
    "itemKey": "prata",
    "name": "Moeda de prata",
    "description": "Saldo de prata usado pelo mercado e pela concessão da mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Moedas",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Moedas",
      "rawStatus": "Existe",
      "format": "Saldo em carteira",
      "targetScope": "Conta do jogador no ZIP",
      "codeBinding": "wallet.silver",
      "screens": [
        "T10",
        "T11",
        "T12",
        "T20"
      ]
    },
    "sortOrder": 17,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f8fae3d5-604b-40d5-a0e5-42dd0815b9ea",
    "kind": "resource",
    "itemKey": "cobre",
    "name": "Moeda de cobre",
    "description": "Terceira moeda. O código guarda copper e a interface alterna Cobre e Bronze.",
    "className": "",
    "faithPath": "",
    "groupName": "Moedas",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Moedas",
      "rawStatus": "Existe",
      "format": "Saldo em carteira",
      "targetScope": "Conta do jogador no ZIP",
      "codeBinding": "wallet.copper",
      "screens": [
        "T10",
        "T11",
        "T12",
        "T20"
      ]
    },
    "sortOrder": 18,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2ff267d2-2a02-4867-a3d2-dbefab1d19b7",
    "kind": "resource",
    "itemKey": "recursos",
    "name": "Recursos",
    "description": "Representa riqueza e posses do personagem como antecedente em bolinhas.",
    "className": "",
    "faithPath": "",
    "groupName": "Patrimônio",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Patrimônio",
      "rawStatus": "Existe",
      "format": "Graduação 0–5",
      "targetScope": "Todas as fichas",
      "codeBinding": "balanceStats.recursos",
      "screens": [
        "T07"
      ]
    },
    "sortOrder": 19,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f7626622-ab74-4090-a4eb-e406154795ad",
    "kind": "resource",
    "itemKey": "renda",
    "name": "Renda de ofício ou propriedade",
    "description": "Acompanha recebimentos de uma oficina, cargo, aluguel ou terra.",
    "className": "",
    "faithPath": "",
    "groupName": "Finanças",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Finanças",
      "rawStatus": "Proposto",
      "format": "Fluxo por período",
      "targetScope": "Personagem ou domínio",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 20,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "227f98b4-28c8-4f08-abac-a91d981e00df",
    "kind": "resource",
    "itemKey": "credito",
    "name": "Crédito comercial",
    "description": "Define até quanto um credor aceita adiantar e quando cobra.",
    "className": "",
    "faithPath": "",
    "groupName": "Finanças",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Finanças",
      "rawStatus": "Proposto",
      "format": "Limite ou acordo",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 21,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "23f39e49-a43c-4b56-a66f-cccb887a8f94",
    "kind": "resource",
    "itemKey": "tesouro",
    "name": "Tesouro do grupo",
    "description": "Guarda o patrimônio coletivo com responsáveis pelas movimentações.",
    "className": "",
    "faithPath": "",
    "groupName": "Finanças",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Finanças",
      "rawStatus": "Proposto",
      "format": "Saldo compartilhado",
      "targetScope": "Grupo ou facção",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 22,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d280fdd8-8adf-40cd-a95e-da3abca3c886",
    "kind": "resource",
    "itemKey": "pagamento_em_bens",
    "name": "Bens de troca",
    "description": "Registra mercadorias aceitas em escambo ou como pagamento.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Comércio",
      "rawStatus": "Proposto",
      "format": "Item ou lote",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T09",
        "T10",
        "T12"
      ]
    },
    "sortOrder": 23,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ea8f8555-6555-490a-a664-088c94f34f4b",
    "kind": "resource",
    "itemKey": "contrato",
    "name": "Contrato de serviço",
    "description": "Define o serviço contratado, condições de entrega e contrapartida.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Comércio",
      "rawStatus": "Proposto",
      "format": "Direito registrado",
      "targetScope": "Personagem ou facção",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 24,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2b3a5abf-bed3-449b-a9a6-71d01fd1e243",
    "kind": "resource",
    "itemKey": "inventario",
    "name": "Equipamentos e itens",
    "description": "Armazena o que o personagem possui e o que está equipado.",
    "className": "",
    "faithPath": "",
    "groupName": "Equipamentos",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Equipamentos",
      "rawStatus": "Existe",
      "format": "Itens por personagem",
      "targetScope": "Personagem",
      "codeBinding": "inventory[]",
      "screens": [
        "T09",
        "T10",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 25,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6f918099-7f56-44fd-ad73-b300a249aba1",
    "kind": "resource",
    "itemKey": "cargas_item",
    "name": "Cargas de item",
    "description": "Registra unidades de uso disponíveis no inventário.",
    "className": "",
    "faithPath": "",
    "groupName": "Equipamentos",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Equipamentos",
      "rawStatus": "Existe",
      "format": "Usos por item",
      "targetScope": "Itens que têm cargas",
      "codeBinding": "inventory[].charges",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 26,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5c88bf43-896e-4ca0-a1f6-3ab6b75a617c",
    "kind": "resource",
    "itemKey": "durabilidade",
    "name": "Durabilidade de item",
    "description": "Acompanha desgaste no inventário e no serviço do Ferreiro.",
    "className": "",
    "faithPath": "",
    "groupName": "Equipamentos",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Equipamentos",
      "rawStatus": "Existe",
      "format": "Atual / máximo",
      "targetScope": "Itens que têm durabilidade",
      "codeBinding": "inventory[].durability",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 27,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d6a70426-c4bc-4e79-ae2f-057482a68d2b",
    "kind": "resource",
    "itemKey": "estoque_mercado",
    "name": "Estoque do mercado",
    "description": "Mostra quanto resta para compra e o uso de limite por comprador.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Comércio",
      "rawStatus": "Existe",
      "format": "Estoque de oferta",
      "targetScope": "Loja ou item",
      "codeBinding": "remainingStock / ownedByYou",
      "screens": [
        "T10",
        "T11",
        "T22"
      ]
    },
    "sortOrder": 28,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "085748bd-323c-49a3-af51-4cdb2a266000",
    "kind": "resource",
    "itemKey": "racoes",
    "name": "Rações e provisões",
    "description": "Controla mantimentos no inventário ou no estoque do grupo.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Quantidade ou item",
      "targetScope": "Viajantes que precisam comer",
      "codeBinding": "",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 29,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "dc2281a3-b56a-4741-a327-c4f5e11cda13",
    "kind": "resource",
    "itemKey": "agua",
    "name": "Água potável",
    "description": "Mede suprimento para a jornada, com reposição em fontes e povoados.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Quantidade",
      "targetScope": "Viajantes que precisam beber",
      "codeBinding": "",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 30,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "db6840dd-a238-431c-a116-2128b1e0e1a4",
    "kind": "resource",
    "itemKey": "combustivel",
    "name": "Iluminação e combustível",
    "description": "Acompanha luz e aquecimento em cenas que exigem consumo.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Unidades ou tempo",
      "targetScope": "Expedições",
      "codeBinding": "",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 31,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ae05969a-a8e2-4cc9-ab35-b9d2aefddaf5",
    "kind": "resource",
    "itemKey": "municao",
    "name": "Munição",
    "description": "Agrupa flechas, virotes ou munição admitida para a época.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Quantidade por tipo",
      "targetScope": "Equipamento compatível",
      "codeBinding": "",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 32,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "47c9e0e0-039d-4864-a1d5-de8df8657832",
    "kind": "resource",
    "itemKey": "materiais",
    "name": "Materiais de ofício",
    "description": "Usa tecidos, madeira, metal e outros insumos em reparo e produção.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Lote ou item",
      "targetScope": "Personagem, oficina ou grupo",
      "codeBinding": "",
      "screens": [
        "T09",
        "T10",
        "T11"
      ]
    },
    "sortOrder": 33,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4450580b-bba9-4b25-a534-6e23bcc146d8",
    "kind": "resource",
    "itemKey": "ferramentas",
    "name": "Ferramentas de ofício",
    "description": "Registra equipamentos exigidos para prestar um serviço de ofício.",
    "className": "",
    "faithPath": "",
    "groupName": "Equipamentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Equipamentos",
      "rawStatus": "Proposto",
      "format": "Kit ou item",
      "targetScope": "Personagem ou oficina",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T11"
      ]
    },
    "sortOrder": 34,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e25ce74f-b02f-4863-ae90-4946f2b9f092",
    "kind": "resource",
    "itemKey": "suprimentos_de_cura",
    "name": "Suprimentos de cura",
    "description": "Controla material de cuidado conforme as regras ficcionais da mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Usos ou item",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 35,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b410cb4d-33da-411d-ade8-7c140b5d4b79",
    "kind": "resource",
    "itemKey": "componentes_rituais",
    "name": "Componentes rituais",
    "description": "Marca disponibilidade e consumo de materiais previstos em um rito.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Lote ou item",
      "targetScope": "Ritos que exigem insumos",
      "codeBinding": "",
      "screens": [
        "T09",
        "T11",
        "T13"
      ]
    },
    "sortOrder": 36,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "62e8bd60-6fac-4c78-af03-a4ae0da4b55d",
    "kind": "resource",
    "itemKey": "reserva_de_viagem",
    "name": "Reserva de viagem",
    "description": "Reúne suprimentos transportados para mais de um personagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Lote compartilhado",
      "targetScope": "Expedição",
      "codeBinding": "",
      "screens": [
        "T09",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 37,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e53f1889-befd-42ea-a3b0-87f0c898d03d",
    "kind": "resource",
    "itemKey": "chaves_e_selos",
    "name": "Chaves, selos e credenciais físicas",
    "description": "Identifica quem porta meios de acesso a locais, quartos e arquivos.",
    "className": "",
    "faithPath": "",
    "groupName": "Acessos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Acessos",
      "rawStatus": "Proposto",
      "format": "Item ou permissão",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T12"
      ]
    },
    "sortOrder": 38,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "aa38a03a-c17b-417b-a4af-75e5e85bea61",
    "kind": "resource",
    "itemKey": "mapa",
    "name": "Mapas e cartas",
    "description": "Registra posse de um mapa e acesso à informação que contém.",
    "className": "",
    "faithPath": "",
    "groupName": "Documentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Documentos",
      "rawStatus": "Proposto",
      "format": "Item ou documento",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T09",
        "T14",
        "T19"
      ]
    },
    "sortOrder": 39,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c1c43c1f-f1fe-4ea9-a816-610c96799c30",
    "kind": "resource",
    "itemKey": "reliquia",
    "name": "Relíquia vinculada",
    "description": "Vincula a posse ou custódia de uma relíquia ao personagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Posses",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posses",
      "rawStatus": "Proposto",
      "format": "Item ou vínculo",
      "targetScope": "Portador ou guardião",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T13"
      ]
    },
    "sortOrder": 40,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "07733994-ed45-4ed4-aeb7-d8d6e3e64840",
    "kind": "resource",
    "itemKey": "aliados",
    "name": "Aliados",
    "description": "Registra a capacidade de obter ajuda de pessoas ligadas ao personagem.",
    "className": "",
    "faithPath": "",
    "groupName": "Vínculos",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vínculos",
      "rawStatus": "Existe",
      "format": "Graduação 0–5",
      "targetScope": "Todas as fichas",
      "codeBinding": "balanceStats.aliados",
      "screens": [
        "T07"
      ]
    },
    "sortOrder": 41,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ae830a07-1156-474b-a593-0575c687fbd0",
    "kind": "resource",
    "itemKey": "contatos",
    "name": "Contatos",
    "description": "Registra rede usada para localizar informação ou intermediários.",
    "className": "",
    "faithPath": "",
    "groupName": "Vínculos",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vínculos",
      "rawStatus": "Existe",
      "format": "Graduação 0–5",
      "targetScope": "Todas as fichas",
      "codeBinding": "balanceStats.contatos",
      "screens": [
        "T07"
      ]
    },
    "sortOrder": 42,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4ad9543c-3c86-406f-a733-5ff51bec2eac",
    "kind": "resource",
    "itemKey": "patrono",
    "name": "Patrono",
    "description": "A ficha mostra patronos definidos em sessão, com limite de dois informado na interface.",
    "className": "",
    "faithPath": "",
    "groupName": "Vínculos",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vínculos",
      "rawStatus": "Existe",
      "format": "Vínculo de identidade",
      "targetScope": "Personagens em sessão",
      "codeBinding": "identity.patrons",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 43,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "621fd0fa-a296-4935-a2df-b714aa3db1e3",
    "kind": "resource",
    "itemKey": "mentor",
    "name": "Mentor de ofício",
    "description": "Define quem ensina uma técnica e em que condições oferece instrução.",
    "className": "",
    "faithPath": "",
    "groupName": "Vínculos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vínculos",
      "rawStatus": "Proposto",
      "format": "Vínculo nomeado",
      "targetScope": "Personagem",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 44,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "aae4e520-1ae5-4747-a6b3-4df4e5ad9cc8",
    "kind": "resource",
    "itemKey": "criados",
    "name": "Servidores e séquito",
    "description": "Identifica pessoas com função continuada, remuneração ou dever combinado.",
    "className": "",
    "faithPath": "",
    "groupName": "Vínculos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vínculos",
      "rawStatus": "Proposto",
      "format": "Vínculo ou equipe",
      "targetScope": "Personagem ou casa",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 45,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b98a538e-417c-4700-aa04-0cc020316a8f",
    "kind": "resource",
    "itemKey": "influencia",
    "name": "Influência institucional",
    "description": "Mede capacidade de mobilizar uma guilda, corte, templo ou conselho.",
    "className": "",
    "faithPath": "",
    "groupName": "Influência",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Influência",
      "rawStatus": "Proposto",
      "format": "Graduação por instituição",
      "targetScope": "Personagem ou facção",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 46,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "671d74d1-15c9-4991-af1e-f17d925e3ba6",
    "kind": "resource",
    "itemKey": "reputacao",
    "name": "Reputação",
    "description": "Acompanha reconhecimento dentro de círculos específicos.",
    "className": "",
    "faithPath": "",
    "groupName": "Influência",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Influência",
      "rawStatus": "Proposto",
      "format": "Marcador por região ou facção",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 47,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "00ec43bf-eefb-475f-ae37-f164bb4bf653",
    "kind": "resource",
    "itemKey": "favores",
    "name": "Favores a receber",
    "description": "Registra devedor, promessa, limite e momento de cobrança.",
    "className": "",
    "faithPath": "",
    "groupName": "Vínculos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vínculos",
      "rawStatus": "Proposto",
      "format": "Direito nomeado",
      "targetScope": "Personagem ou facção",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 48,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2acd1904-65c8-4b81-aa1d-5fc25f706643",
    "kind": "resource",
    "itemKey": "clientela",
    "name": "Clientela",
    "description": "Facilita conseguir encomendas e recorrência de serviço.",
    "className": "",
    "faithPath": "",
    "groupName": "Comércio",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Comércio",
      "rawStatus": "Proposto",
      "format": "Rede comercial",
      "targetScope": "Profissional ou oficina",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 49,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4ac39f1b-1d99-4f19-ac5e-3f064f7519fc",
    "kind": "resource",
    "itemKey": "licenca_de_guilda",
    "name": "Licença de guilda",
    "description": "Autoriza atividade, banca ou acesso a estruturas da guilda.",
    "className": "",
    "faithPath": "",
    "groupName": "Acessos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Acessos",
      "rawStatus": "Proposto",
      "format": "Permissão",
      "targetScope": "Ofício e jurisdição aplicáveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 50,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d210cd68-bf2d-416a-ab86-6c749fa7a46b",
    "kind": "resource",
    "itemKey": "jurisdicao",
    "name": "Autoridade delegada",
    "description": "Registra quem concedeu autoridade, limites e validade.",
    "className": "",
    "faithPath": "",
    "groupName": "Influência",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Influência",
      "rawStatus": "Proposto",
      "format": "Permissão territorial",
      "targetScope": "Personagem ou instituição",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 51,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b652fa30-1c91-4abb-ac31-e64856be3666",
    "kind": "resource",
    "itemKey": "refugio",
    "name": "Refúgio",
    "description": "Oferece abrigo e privacidade, com localização e acesso definidos.",
    "className": "",
    "faithPath": "",
    "groupName": "Posses",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posses",
      "rawStatus": "Proposto",
      "format": "Local ou vínculo",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 52,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0c853814-4d3f-483c-a0e9-d110a928b1dc",
    "kind": "resource",
    "itemKey": "dominio",
    "name": "Domínio e território",
    "description": "Acompanha fronteiras, permissões e obrigações sobre a área.",
    "className": "",
    "faithPath": "",
    "groupName": "Posses",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posses",
      "rawStatus": "Proposto",
      "format": "Área e direitos",
      "targetScope": "Casa, grupo ou personagem",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 53,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ca530e4b-24d6-4640-a5f3-578ca95ae34e",
    "kind": "resource",
    "itemKey": "oficina",
    "name": "Oficina",
    "description": "Registra espaço, capacidade de trabalho e ferramentas acessíveis.",
    "className": "",
    "faithPath": "",
    "groupName": "Posses",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posses",
      "rawStatus": "Proposto",
      "format": "Instalação",
      "targetScope": "Ofício compatível",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T11"
      ]
    },
    "sortOrder": 54,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "862c6ccf-8322-4cfc-af43-43ccbfab7a78",
    "kind": "resource",
    "itemKey": "biblioteca",
    "name": "Biblioteca ou arquivo",
    "description": "Concede consulta a obras, registros e cópias sob condições definidas.",
    "className": "",
    "faithPath": "",
    "groupName": "Posses",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posses",
      "rawStatus": "Proposto",
      "format": "Instalação ou acesso",
      "targetScope": "Personagem, templo ou facção",
      "codeBinding": "",
      "screens": [
        "T07",
        "T14",
        "T19"
      ]
    },
    "sortOrder": 55,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7dce17b6-e1b7-4f51-a83e-dc837c1eaf9d",
    "kind": "resource",
    "itemKey": "moradia",
    "name": "Hospedagem ou moradia",
    "description": "Registra onde o personagem pode se abrigar e por quanto tempo.",
    "className": "",
    "faithPath": "",
    "groupName": "Posses",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posses",
      "rawStatus": "Proposto",
      "format": "Local ou direito",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 56,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2afa390a-ba9a-4635-aaed-50f723d1517f",
    "kind": "resource",
    "itemKey": "reserva_de_sangue",
    "name": "Reserva de sangue externa",
    "description": "Mantém suprimento externo de alimentação fictícia separado da barra de Sangue.",
    "className": "",
    "faithPath": "",
    "groupName": "Suprimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Suprimentos",
      "rawStatus": "Proposto",
      "format": "Estoque ou acesso",
      "targetScope": "Personagens elegíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T12"
      ]
    },
    "sortOrder": 57,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5ba8ff2c-842c-4b06-a0f7-af65192a0c31",
    "kind": "resource",
    "itemKey": "montaria",
    "name": "Montaria própria ou cedida",
    "description": "Registra disponibilidade, onde está e quem pode montá-la.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Transporte",
      "rawStatus": "Proposto",
      "format": "Posse ou acesso",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T11"
      ]
    },
    "sortOrder": 58,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2533c1c4-b8a6-41c6-a9ab-274450928b37",
    "kind": "resource",
    "itemKey": "carroca",
    "name": "Carroça ou carruagem",
    "description": "Acompanha capacidade de carga, posse, disponibilidade e manutenção.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Transporte",
      "rawStatus": "Proposto",
      "format": "Transporte",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T11"
      ]
    },
    "sortOrder": 59,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f401631d-1897-47ef-a31a-e6466c2aee82",
    "kind": "resource",
    "itemKey": "embarcacao",
    "name": "Embarcação",
    "description": "Disponibiliza transporte, tripulação e carga por uma rota.",
    "className": "",
    "faithPath": "",
    "groupName": "Transporte",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Transporte",
      "rawStatus": "Proposto",
      "format": "Transporte",
      "targetScope": "Personagem, grupo ou patrono",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T12"
      ]
    },
    "sortOrder": 60,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "851a665c-5477-4871-a197-a1e1a7151b28",
    "kind": "resource",
    "itemKey": "concessao",
    "name": "Direitos de passagem ou extração",
    "description": "Autoriza rotas, pesca, retirada de insumos ou travessia por acordo.",
    "className": "",
    "faithPath": "",
    "groupName": "Acessos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Acessos",
      "rawStatus": "Proposto",
      "format": "Permissão",
      "targetScope": "Personagem ou grupo",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 61,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3546e26a-919a-45d2-ac6a-4bc5039a9fbf",
    "kind": "resource",
    "itemKey": "unidades_de_tempo",
    "name": "Tempo entre cenas",
    "description": "Limita projetos, viagens, reparos e descanso no intervalo dos atos.",
    "className": "",
    "faithPath": "",
    "groupName": "Tempo",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Tempo",
      "rawStatus": "Proposto",
      "format": "Horas ou ações",
      "targetScope": "Mesa ou grupo",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 62,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c50d15fb-15bd-4fa8-a355-be97c71533da",
    "kind": "resource",
    "itemKey": "acao",
    "name": "Ação por turno",
    "description": "Controla o que já foi executado pelo personagem naquele turno.",
    "className": "",
    "faithPath": "",
    "groupName": "Ações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ações",
      "rawStatus": "Proposto",
      "format": "Uso por turno",
      "targetScope": "Cenas com iniciativa",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 63,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a9bd1850-8ee7-4f9f-a00e-b848b2e66f89",
    "kind": "resource",
    "itemKey": "reacao",
    "name": "Reação",
    "description": "Indica se o personagem ainda pode responder a um gatilho previamente definido.",
    "className": "",
    "faithPath": "",
    "groupName": "Ações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ações",
      "rawStatus": "Proposto",
      "format": "Uso por evento",
      "targetScope": "Cenas com iniciativa",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 64,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "942c0166-6565-44fb-ac79-619196f08df5",
    "kind": "resource",
    "itemKey": "movimento",
    "name": "Deslocamento da rodada",
    "description": "Acompanha quanto deslocamento o personagem pode usar no turno.",
    "className": "",
    "faithPath": "",
    "groupName": "Ações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ações",
      "rawStatus": "Proposto",
      "format": "Distância ou faixa",
      "targetScope": "Cenas com espaço controlado",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 65,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "41d4f92e-40b9-4ae6-ad3d-8b4b4f97737b",
    "kind": "resource",
    "itemKey": "progresso_projeto",
    "name": "Progresso de projeto",
    "description": "Mostra etapas cumpridas de uma tarefa e o que falta para encerrá-la.",
    "className": "",
    "faithPath": "",
    "groupName": "Projetos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Projetos",
      "rawStatus": "Proposto",
      "format": "Etapas ou pontos",
      "targetScope": "Oficina, estudo ou missão longa",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12"
      ]
    },
    "sortOrder": 66,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "574d9159-0a8c-4b3f-a2af-f82f87684086",
    "kind": "resource",
    "itemKey": "pontos_de_destino",
    "name": "Pontos de destino",
    "description": "Permite intervenções limitadas na cena conforme regra própria da crônica.",
    "className": "",
    "faithPath": "",
    "groupName": "Destino",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Destino",
      "rawStatus": "Proposto",
      "format": "Pontos por sessão",
      "targetScope": "Campanhas que adotarem",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 67,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "84a29158-6d25-4244-ac68-916486a94567",
    "kind": "resource",
    "itemKey": "folga",
    "name": "Disponibilidade de descanso",
    "description": "Registra onde e por quanto tempo a ficção permite repouso e cuidados.",
    "className": "",
    "faithPath": "",
    "groupName": "Tempo",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Tempo",
      "rawStatus": "Proposto",
      "format": "Janela de cena",
      "targetScope": "Mesa ou expedição",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 68,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "abdb87d8-9f44-4ceb-ae68-f31390240cc1",
    "kind": "condition",
    "itemKey": "civil",
    "name": "Civil",
    "description": "Categoria social selecionável no wizard.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Existe",
      "removalRule": "Persistente. Mudança depende da história.",
      "targetScope": "Mortal",
      "codeBinding": "socialRank no wizard. Salvo em identity.house.",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 0,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3912ba85-50c6-4d05-a140-c3580f93a79d",
    "kind": "condition",
    "itemKey": "campones",
    "name": "Camponês",
    "description": "Categoria de identidade ligada à vida rural. O mesmo rótulo existe na lista de classes.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Existe",
      "removalRule": "Persistente. Mudança depende da história.",
      "targetScope": "Mortal",
      "codeBinding": "socialRank no wizard. Salvo em identity.house.",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 1,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8b87448c-cf2b-4c91-abab-587c1e6f82db",
    "kind": "condition",
    "itemKey": "nobre",
    "name": "Nobre",
    "description": "A seleção exige Senhor Feudal / Sire para concluir a criação.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Existe",
      "removalRule": "Persistente. Mudança depende da história.",
      "targetScope": "Vampiro e Outros",
      "codeBinding": "socialRank no wizard. Salvo em identity.house.",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 2,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "923589ce-0e15-40be-ab7a-1723b307759c",
    "kind": "condition",
    "itemKey": "servo",
    "name": "Servo",
    "description": "Classifica personagem em vínculo de serviço na hierarquia da crônica.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Existe",
      "removalRule": "Persistente. Mudança depende da história.",
      "targetScope": "Vampiro e Outros",
      "codeBinding": "socialRank no wizard. Salvo em identity.house.",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 3,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "219879f9-bb9d-40f3-ae04-f348564a32da",
    "kind": "condition",
    "itemKey": "fera_baixo_escalao",
    "name": "Fera de baixo escalão",
    "description": "Categoria de identidade disponível para a opção Outros.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Existe",
      "removalRule": "Persistente. Mudança depende da história.",
      "targetScope": "Outros",
      "codeBinding": "socialRank no wizard. Salvo em identity.house.",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 4,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9bf4daee-c3d4-41c6-a6d5-5795ee5f39cc",
    "kind": "condition",
    "itemKey": "livre",
    "name": "Pessoa livre",
    "description": "Marca autonomia reconhecida diante da autoridade local.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Proposto",
      "removalRule": "Mudança por reconhecimento ou perda de direitos.",
      "targetScope": "Espécies aprovadas",
      "codeBinding": "",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 5,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "db0a95ef-c17a-4d43-aa9b-2f440466a481",
    "kind": "condition",
    "itemKey": "cidadao_de_burgo",
    "name": "Cidadão de burgo",
    "description": "Anota direitos locais ligados à carta ou aos costumes da cidade.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Proposto",
      "removalRule": "Mudança por concessão, renúncia ou sanção.",
      "targetScope": "Espécies aprovadas",
      "codeBinding": "",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 6,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "976fe8fb-5e26-4c16-ae37-1a92a28d2783",
    "kind": "condition",
    "itemKey": "membro_clero",
    "name": "Membro do clero",
    "description": "Registra posição institucional em um templo ou ordem religiosa.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Proposto",
      "removalRule": "Mudança por ingresso, transferência ou desligamento.",
      "targetScope": "Espécies aprovadas",
      "codeBinding": "",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 7,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7499266e-f599-476a-a58f-9c2152cc164c",
    "kind": "condition",
    "itemKey": "vassalo",
    "name": "Vassalo",
    "description": "Marca vínculo formal de fidelidade a uma autoridade superior.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Proposto",
      "removalRule": "Até término, liberação ou quebra reconhecida.",
      "targetScope": "Espécies aprovadas",
      "codeBinding": "",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 8,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b08eb0df-9b7e-4ea8-a388-4d98ff42dff2",
    "kind": "condition",
    "itemKey": "emancipado",
    "name": "Emancipado",
    "description": "Indica que um antigo vínculo de dependência foi formalmente encerrado.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Proposto",
      "removalRule": "Persistente na história do personagem.",
      "targetScope": "Espécies aprovadas",
      "codeBinding": "",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 9,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6d23e850-c9fa-45c6-a284-1d4f9bda3b37",
    "kind": "condition",
    "itemKey": "protegido_de_casa",
    "name": "Protegido de uma casa",
    "description": "Indica que uma casa garante proteção e exige contrapartidas.",
    "className": "",
    "faithPath": "",
    "groupName": "Social",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sociais",
      "rawStatus": "Proposto",
      "removalRule": "Até revogação, cumprimento ou ruptura.",
      "targetScope": "Espécies aprovadas",
      "codeBinding": "",
      "screens": [
        "T02",
        "T06",
        "T07"
      ]
    },
    "sortOrder": 10,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "552ed41f-6993-4961-a54c-231755d31b6a",
    "kind": "condition",
    "itemKey": "traido",
    "name": "Traído",
    "description": "Opção especial de clã oferecida pelo wizard.",
    "className": "",
    "faithPath": "",
    "groupName": "Clã",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Clã",
      "rawStatus": "Existe",
      "removalRule": "Duração definida pelo desenrolar da crônica.",
      "targetScope": "Seleção de clã / linhagem",
      "codeBinding": "CLAN_STATUS_OPTIONS, exibido como escolha de clã.",
      "screens": [
        "T01",
        "T07"
      ]
    },
    "sortOrder": 11,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "aca0185a-7cbf-4dc0-aa80-237ded3fc897",
    "kind": "condition",
    "itemKey": "expulso",
    "name": "Expulso",
    "description": "Opção especial de clã oferecida pelo wizard.",
    "className": "",
    "faithPath": "",
    "groupName": "Clã",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Clã",
      "rawStatus": "Existe",
      "removalRule": "Até reconhecimento de mudança na crônica.",
      "targetScope": "Seleção de clã / linhagem",
      "codeBinding": "CLAN_STATUS_OPTIONS, exibido como escolha de clã.",
      "screens": [
        "T01",
        "T07"
      ]
    },
    "sortOrder": 12,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "dd1fcda2-e573-43d5-a1b3-81ab429dc9c2",
    "kind": "condition",
    "itemKey": "npc_vivo",
    "name": "Vivo",
    "description": "Situação persistida no cadastro da criatura.",
    "className": "",
    "faithPath": "",
    "groupName": "Vitalidade",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vitalidade",
      "rawStatus": "Existe",
      "removalRule": "Muda quando o narrador ou a regra de derrota altera o registro.",
      "targetScope": "Monstro / NPC",
      "codeBinding": "lifeStatus = alive",
      "screens": [
        "T12",
        "T17",
        "T18"
      ]
    },
    "sortOrder": 13,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "fcca1249-e432-4bd1-aa3b-65d3fa1c4422",
    "kind": "condition",
    "itemKey": "npc_morto",
    "name": "Morto",
    "description": "Situação de morte usada na ficha flutuante e após derrota de ameaça.",
    "className": "",
    "faithPath": "",
    "groupName": "Vitalidade",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vitalidade",
      "rawStatus": "Existe",
      "removalRule": "Até edição autorizada ou regra da crônica.",
      "targetScope": "Monstro / NPC",
      "codeBinding": "lifeStatus = dead",
      "screens": [
        "T12",
        "T17",
        "T18"
      ]
    },
    "sortOrder": 14,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d5e86a07-2a5c-42c6-a15f-05f7de68429e",
    "kind": "condition",
    "itemKey": "derrotado_na_mesa",
    "name": "Morto nesta sessão",
    "description": "Aviso exibido com vitalidade zerada ou derrota registrada na mesa. Bloqueia ações no fluxo.",
    "className": "",
    "faithPath": "",
    "groupName": "Vitalidade",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vitalidade",
      "rawStatus": "Existe",
      "removalRule": "O aviso indica inutilização até a próxima sessão.",
      "targetScope": "Personagem jogador",
      "codeBinding": "Cálculo dead na mesa e marca de derrota no estado de jogo.",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 15,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f7e6324f-fad3-4869-a9c2-e1164170ac39",
    "kind": "condition",
    "itemKey": "descanso_mesa",
    "name": "Mesa em descanso",
    "description": "Modo de pausa operado pelo narrador. Algumas ações de combate ficam indisponíveis.",
    "className": "",
    "faithPath": "",
    "groupName": "Sessão",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sessão",
      "rawStatus": "Existe",
      "removalRule": "Até o narrador desativar o modo.",
      "targetScope": "Sessão",
      "codeBinding": "handout.restMode",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 16,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b668c6ab-8669-4d19-acef-191b08857084",
    "kind": "condition",
    "itemKey": "item_quebrado",
    "name": "Item quebrado",
    "description": "Estado registrado para item quebrado ou degradado.",
    "className": "",
    "faithPath": "",
    "groupName": "Inventário",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Inventário",
      "rawStatus": "Existe",
      "removalRule": "Até o reparo previsto para o item.",
      "targetScope": "Item de inventário",
      "codeBinding": "inventory[].status = broken",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 17,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "cea740cf-61e1-4af2-ad5b-e9e595a2d349",
    "kind": "condition",
    "itemKey": "item_recarga",
    "name": "Item em recarga",
    "description": "Valor de estado para item em recarga que a ficha aceita.",
    "className": "",
    "faithPath": "",
    "groupName": "Inventário",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Inventário",
      "rawStatus": "Existe",
      "removalRule": "Conforme a regra de uso do item.",
      "targetScope": "Item de inventário",
      "codeBinding": "inventory[].status = cooldown",
      "screens": [
        "T09",
        "T11"
      ]
    },
    "sortOrder": 18,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9f1dfa37-e45d-448d-a1da-a887ecf0b1f3",
    "kind": "condition",
    "itemKey": "item_regular",
    "name": "Item operacional",
    "description": "Valor de estado regular no inventário.",
    "className": "",
    "faithPath": "",
    "groupName": "Inventário",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Inventário",
      "rawStatus": "Existe",
      "removalRule": "Muda com eventos de uso ou dano.",
      "targetScope": "Item de inventário",
      "codeBinding": "inventory[].status = ok",
      "screens": [
        "T09"
      ]
    },
    "sortOrder": 19,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f2558576-5b41-494c-ab0e-b804ed9f9455",
    "kind": "condition",
    "itemKey": "item_drop",
    "name": "Item marcado como drop",
    "description": "O esquema aceita o valor drop como estado de item.",
    "className": "",
    "faithPath": "",
    "groupName": "Inventário",
    "status": "approved",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Inventário",
      "rawStatus": "Existe",
      "removalRule": "Conforme o fluxo do inventário.",
      "targetScope": "Item de inventário",
      "codeBinding": "inventory[].status = drop",
      "screens": [
        "T09"
      ]
    },
    "sortOrder": 20,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4ab5c370-d769-4e9a-a6ea-43b7639f07bc",
    "kind": "condition",
    "itemKey": "caido",
    "name": "Caído",
    "description": "Está no chão e precisa mudar de posição para se mover normalmente.",
    "className": "",
    "faithPath": "",
    "groupName": "Posição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posição",
      "rawStatus": "Proposto",
      "removalRule": "Ao se levantar ou ser erguido.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 21,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2d6d2757-a4b8-43a5-a31d-2a7728948c25",
    "kind": "condition",
    "itemKey": "agarrado",
    "name": "Agarrado",
    "description": "Outra criatura prende seu deslocamento imediato.",
    "className": "",
    "faithPath": "",
    "groupName": "Movimento",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Movimento",
      "rawStatus": "Proposto",
      "removalRule": "Ao escapar, ser solto ou perder contato com quem o segura.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 22,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3d783e08-2d8c-4232-a80b-6e86061b67ff",
    "kind": "condition",
    "itemKey": "imobilizado",
    "name": "Imobilizado",
    "description": "O alvo conserva as ações que a restrição ainda permite.",
    "className": "",
    "faithPath": "",
    "groupName": "Movimento",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Movimento",
      "rawStatus": "Proposto",
      "removalRule": "Ao remover a causa da imobilização.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 23,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4e850d90-498e-483e-af55-6497184d343f",
    "kind": "condition",
    "itemKey": "amarrado",
    "name": "Amarrado",
    "description": "Cordas ou grilhões reduzem os movimentos que dependem dos membros presos.",
    "className": "",
    "faithPath": "",
    "groupName": "Movimento",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Movimento",
      "rawStatus": "Proposto",
      "removalRule": "Ao romper, destravar ou remover a contenção.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 24,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "996bd522-ab0b-463a-a79b-3b9f35c34e08",
    "kind": "condition",
    "itemKey": "lentificado",
    "name": "Lentificado",
    "description": "O alvo percorre distância menor enquanto a fonte estiver ativa.",
    "className": "",
    "faithPath": "",
    "groupName": "Movimento",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Movimento",
      "rawStatus": "Proposto",
      "removalRule": "Ao expirar a fonte ou chegar ao fim do turno definido.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 25,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "42f74c5e-9978-4004-a5bb-fb14e4906f35",
    "kind": "condition",
    "itemKey": "acelerado",
    "name": "Acelerado",
    "description": "O alvo ganha deslocamento adicional conforme a fonte do efeito.",
    "className": "",
    "faithPath": "",
    "groupName": "Movimento",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Movimento",
      "rawStatus": "Proposto",
      "removalRule": "Ao final do tempo descrito pela fonte.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 26,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ded5c136-4229-4cd7-a4f2-9989dfc4be12",
    "kind": "condition",
    "itemKey": "sobrecarregado",
    "name": "Sobrecarregado",
    "description": "Carga acima do limite acordado reduz opções de deslocamento.",
    "className": "",
    "faithPath": "",
    "groupName": "Movimento",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Movimento",
      "rawStatus": "Proposto",
      "removalRule": "Ao reduzir ou redistribuir a carga.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T09",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 27,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c3ea7f25-0746-4c73-ac2c-173a1692ef30",
    "kind": "condition",
    "itemKey": "desarmado",
    "name": "Desarmado",
    "description": "Perde o acesso imediato à arma que empunhava.",
    "className": "",
    "faithPath": "",
    "groupName": "Combate",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Combate",
      "rawStatus": "Proposto",
      "removalRule": "Ao recuperar o item ou empunhar outro equipamento.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 28,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "bc3e6030-797c-4f09-a7a7-25fef241c444",
    "kind": "condition",
    "itemKey": "flanqueado",
    "name": "Flanqueado",
    "description": "A posição de oponentes compromete a cobertura ao redor do alvo.",
    "className": "",
    "faithPath": "",
    "groupName": "Posição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posição",
      "rawStatus": "Proposto",
      "removalRule": "Ao alterar a posição dos envolvidos.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 29,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4656f5f8-d3d2-464f-abd8-4d1838cee2f6",
    "kind": "condition",
    "itemKey": "protegido_por_cobertura",
    "name": "Em cobertura",
    "description": "Uma barreira protege o alvo das direções que ela bloqueia.",
    "className": "",
    "faithPath": "",
    "groupName": "Posição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posição",
      "rawStatus": "Proposto",
      "removalRule": "Ao mover o alvo ou remover a barreira.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 30,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "33ee97fc-8182-4d09-a87a-d49ab300dce7",
    "kind": "condition",
    "itemKey": "suspenso",
    "name": "Suspenso",
    "description": "Está pendurado ou sustentado e precisa resolver o risco de queda.",
    "className": "",
    "faithPath": "",
    "groupName": "Posição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Posição",
      "rawStatus": "Proposto",
      "removalRule": "Ao alcançar apoio firme ou mudar de posição.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 31,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7fa42c27-bae2-4dad-afa4-5922ecf7675b",
    "kind": "condition",
    "itemKey": "surpreso",
    "name": "Surpreso",
    "description": "Demora a responder a uma ameaça recém-revelada.",
    "className": "",
    "faithPath": "",
    "groupName": "Ações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ações",
      "rawStatus": "Proposto",
      "removalRule": "Quando consegue perceber a ameaça e agir, conforme a cena.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 32,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2cedd847-e7a3-41e3-a72a-0f27ee5f6185",
    "kind": "condition",
    "itemKey": "atordoado",
    "name": "Atordoado",
    "description": "Perde coordenação para ações que exigem resposta imediata.",
    "className": "",
    "faithPath": "",
    "groupName": "Consciência",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Consciência",
      "rawStatus": "Proposto",
      "removalRule": "Ao expirar a fonte ou recuperar a orientação.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 33,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "cf497ae0-3b94-4696-a668-07c0e4d79ac6",
    "kind": "condition",
    "itemKey": "incapacitado",
    "name": "Incapacitado",
    "description": "Fica impedido de executar ações relevantes até a recuperação.",
    "className": "",
    "faithPath": "",
    "groupName": "Ações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ações",
      "rawStatus": "Proposto",
      "removalRule": "Ao cessar o efeito que causou a incapacidade.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 34,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c8b0d7d9-6927-4262-ad2b-421c3ba22952",
    "kind": "condition",
    "itemKey": "inconsciente",
    "name": "Inconsciente",
    "description": "Perde consciência e deixa de interagir voluntariamente com a cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Consciência",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Consciência",
      "rawStatus": "Proposto",
      "removalRule": "Ao despertar ou por intervenção prevista na crônica.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 35,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "e2d8e83d-3788-42e1-a89d-2b5fe5bac6ae",
    "kind": "condition",
    "itemKey": "dormindo",
    "name": "Dormindo",
    "description": "Está adormecido e responde aos estímulos conforme a fonte do sono.",
    "className": "",
    "faithPath": "",
    "groupName": "Consciência",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Consciência",
      "rawStatus": "Proposto",
      "removalRule": "Ao despertar naturalmente ou ser acordado.",
      "targetScope": "Alvos que dormem",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 36,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "96af396a-44db-4046-a4a4-e47e10d65da1",
    "kind": "condition",
    "itemKey": "paralisado",
    "name": "Paralisado",
    "description": "Fica incapaz de se mover voluntariamente enquanto durar a causa.",
    "className": "",
    "faithPath": "",
    "groupName": "Ações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ações",
      "rawStatus": "Proposto",
      "removalRule": "Ao terminar o efeito ou receber a intervenção prevista.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 37,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8aa67aea-fc2e-49c2-ab53-8aebd6de6a54",
    "kind": "condition",
    "itemKey": "morrendo",
    "name": "Morrendo",
    "description": "Indica estado crítico com resolução pendente definida pela crônica.",
    "className": "",
    "faithPath": "",
    "groupName": "Vitalidade",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vitalidade",
      "rawStatus": "Proposto",
      "removalRule": "Ao estabilizar, recuperar-se ou morrer pela regra aprovada.",
      "targetScope": "Alvos que podem morrer",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 38,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a4ed3a1f-4ba3-4b1f-a6d1-c37a2e6bbb8b",
    "kind": "condition",
    "itemKey": "estabilizado",
    "name": "Estabilizado",
    "description": "O agravamento cessa. Recuperação plena depende de evento posterior.",
    "className": "",
    "faithPath": "",
    "groupName": "Vitalidade",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vitalidade",
      "rawStatus": "Proposto",
      "removalRule": "Ao recuperar vitalidade ou sofrer agravamento.",
      "targetScope": "Alvo em estado crítico",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 39,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ae2cf05a-1099-498d-a90a-51b5b55e8257",
    "kind": "condition",
    "itemKey": "concentrado",
    "name": "Em concentração",
    "description": "Mantém um efeito que exige atenção contínua.",
    "className": "",
    "faithPath": "",
    "groupName": "Ações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ações",
      "rawStatus": "Proposto",
      "removalRule": "Ao concluir, interromper ou perder a concentração.",
      "targetScope": "Usuário de poder ou rito",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 40,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "50f58c14-b24d-4fc7-a90e-a7951d9f50ed",
    "kind": "condition",
    "itemKey": "cego",
    "name": "Cego",
    "description": "A visão deixa de estar disponível para perceber ou mirar.",
    "className": "",
    "faithPath": "",
    "groupName": "Sentidos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sentidos",
      "rawStatus": "Proposto",
      "removalRule": "Ao retornar a visão ou cessar a obstrução.",
      "targetScope": "Alvos com visão",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 41,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "95990e68-0694-4ed8-aeeb-5c63422ff493",
    "kind": "condition",
    "itemKey": "ofuscado",
    "name": "Ofuscado",
    "description": "Luz ou brilho compromete a visão fina em parte da cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Sentidos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sentidos",
      "rawStatus": "Proposto",
      "removalRule": "Ao sair da fonte luminosa ou adaptar-se.",
      "targetScope": "Alvos com visão",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 42,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "f861ed60-716c-4830-aaf2-27ae2a65802f",
    "kind": "condition",
    "itemKey": "surdo",
    "name": "Surdo",
    "description": "Sons deixam de ser uma fonte disponível de informação.",
    "className": "",
    "faithPath": "",
    "groupName": "Sentidos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sentidos",
      "rawStatus": "Proposto",
      "removalRule": "Ao recuperar a audição ou cessar a causa.",
      "targetScope": "Alvos com audição",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 43,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "80dc329b-c9ce-486d-a767-ac163e43aa5a",
    "kind": "condition",
    "itemKey": "silenciado",
    "name": "Silenciado",
    "description": "Bloqueia voz ou componentes verbais quando a fonte assim definir.",
    "className": "",
    "faithPath": "",
    "groupName": "Ações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ações",
      "rawStatus": "Proposto",
      "removalRule": "Ao sair da área ou terminar o efeito.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 44,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a17e8d63-fb35-417e-a0a4-8aa79f3b24f3",
    "kind": "condition",
    "itemKey": "oculto",
    "name": "Oculto",
    "description": "Observadores ainda não localizaram o alvo na cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Visibilidade",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Visibilidade",
      "rawStatus": "Proposto",
      "removalRule": "Quando o observador o encontra ou o alvo se revela.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 45,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "7fcaac05-489f-4b48-a036-d9920ddfda1e",
    "kind": "condition",
    "itemKey": "encoberto",
    "name": "Encoberto",
    "description": "Névoa, fumaça ou outro obstáculo dificulta identificar o alvo.",
    "className": "",
    "faithPath": "",
    "groupName": "Visibilidade",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Visibilidade",
      "rawStatus": "Proposto",
      "removalRule": "Quando a obstrução termina ou o alvo muda de posição.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 46,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d133d9a1-1bb7-4d6b-afe5-27465d4ee5cb",
    "kind": "condition",
    "itemKey": "invisivel",
    "name": "Invisível",
    "description": "Fica imperceptível à visão comum enquanto a fonte permite.",
    "className": "",
    "faithPath": "",
    "groupName": "Visibilidade",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Visibilidade",
      "rawStatus": "Proposto",
      "removalRule": "Ao expirar a fonte ou ocorrer seu gatilho de quebra.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 47,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "18d51eb6-8e38-4d70-a761-99c666ba7916",
    "kind": "condition",
    "itemKey": "revelado",
    "name": "Revelado",
    "description": "Uma fonte torna conhecido o alvo antes oculto ou invisível.",
    "className": "",
    "faithPath": "",
    "groupName": "Visibilidade",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Visibilidade",
      "rawStatus": "Proposto",
      "removalRule": "Ao encerrar a revelação, conforme a fonte.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 48,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a54f7961-168c-4ae2-a32f-0da1ad93ea86",
    "kind": "condition",
    "itemKey": "desorientado",
    "name": "Desorientado",
    "description": "Perde referência de direção, posição ou sequência imediata.",
    "className": "",
    "faithPath": "",
    "groupName": "Consciência",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Consciência",
      "rawStatus": "Proposto",
      "removalRule": "Ao se reorientar ou receber auxílio suficiente na cena.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 49,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9af410cd-0e47-4847-a9a0-a9f11f5e24af",
    "kind": "condition",
    "itemKey": "ferido",
    "name": "Ferido",
    "description": "Uma lesão relevante passa a interferir em tarefas associadas.",
    "className": "",
    "faithPath": "",
    "groupName": "Ferimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ferimentos",
      "rawStatus": "Proposto",
      "removalRule": "Ao recuperar o ferimento pelas regras de jogo.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 50,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2fd6b3b1-064f-4b69-a827-8da60d157d1c",
    "kind": "condition",
    "itemKey": "ferimento_grave",
    "name": "Gravemente ferido",
    "description": "Lesão forte com repercussão durante ou após a cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Ferimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ferimentos",
      "rawStatus": "Proposto",
      "removalRule": "Ao estabilizar e passar pela recuperação indicada pela mesa.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 51,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0f10c6e5-c12e-4a30-a1d0-4415d8f9044a",
    "kind": "condition",
    "itemKey": "sangrando",
    "name": "Sangrando",
    "description": "A perda em curso pede resolução pelo efeito que a causou.",
    "className": "",
    "faithPath": "",
    "groupName": "Ferimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ferimentos",
      "rawStatus": "Proposto",
      "removalRule": "Ao conter a perda ou expirar a fonte.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 52,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6da67b8c-70db-4490-a180-eb15e24b8714",
    "kind": "condition",
    "itemKey": "queimado",
    "name": "Queimado",
    "description": "Lesão persistente causada por calor ou energia semelhante na ficção.",
    "className": "",
    "faithPath": "",
    "groupName": "Ferimentos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Ferimentos",
      "rawStatus": "Proposto",
      "removalRule": "Ao completar a recuperação definida pela crônica.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 53,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c33bfba5-8016-4a4e-a363-78a1b4f61e4a",
    "kind": "condition",
    "itemKey": "em_chamas",
    "name": "Em chamas",
    "description": "O fogo permanece como fonte de risco na cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Exposição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Exposição",
      "rawStatus": "Proposto",
      "removalRule": "Ao apagar as chamas ou cessar o efeito.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 54,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5eb1bff6-d151-423d-a723-ffd8f288fdc2",
    "kind": "condition",
    "itemKey": "envenenado",
    "name": "Envenenado",
    "description": "Uma substância fictícia produz os efeitos definidos pela fonte.",
    "className": "",
    "faithPath": "",
    "groupName": "Aflições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Aflições",
      "rawStatus": "Proposto",
      "removalRule": "Ao expirar o efeito ou receber o remédio previsto em jogo.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 55,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "9a488e77-b866-4a87-a25c-280842da3598",
    "kind": "condition",
    "itemKey": "adoecido",
    "name": "Adoecido",
    "description": "Uma doença ficcional impõe sintomas e afeta a recuperação.",
    "className": "",
    "faithPath": "",
    "groupName": "Aflições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Aflições",
      "rawStatus": "Proposto",
      "removalRule": "Ao cumprir as etapas de recuperação definidas.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 56,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c943954b-dac6-404a-a3c3-dd96d931b4ee",
    "kind": "condition",
    "itemKey": "congelando",
    "name": "Sob frio extremo",
    "description": "Frio persistente torna o esforço e a exposição mais perigosos.",
    "className": "",
    "faithPath": "",
    "groupName": "Exposição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Exposição",
      "rawStatus": "Proposto",
      "removalRule": "Ao alcançar abrigo e recuperar-se conforme a cena.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 57,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "513b5462-1afe-46b2-a45c-72142f22c3ae",
    "kind": "condition",
    "itemKey": "superaquecido",
    "name": "Sob calor extremo",
    "description": "A exposição ao calor dificulta esforço e permanência no local.",
    "className": "",
    "faithPath": "",
    "groupName": "Exposição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Exposição",
      "rawStatus": "Proposto",
      "removalRule": "Ao se proteger e cumprir o descanso previsto.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 58,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5a91a870-0566-4d7a-a901-32d811b58084",
    "kind": "condition",
    "itemKey": "sufocando",
    "name": "Sufocando",
    "description": "A falta de ar ativa o risco próprio da cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Exposição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Exposição",
      "rawStatus": "Proposto",
      "removalRule": "Ao restabelecer acesso ao ar ou resolver o perigo.",
      "targetScope": "Quem precisa respirar",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 59,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4d604db2-b773-4a6f-a275-4dc1f79bef50",
    "kind": "condition",
    "itemKey": "submerso",
    "name": "Submerso",
    "description": "O ambiente limita movimento e ações conforme a capacidade aquática do alvo.",
    "className": "",
    "faithPath": "",
    "groupName": "Exposição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Exposição",
      "rawStatus": "Proposto",
      "removalRule": "Ao alcançar a superfície ou um espaço seco.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T11",
        "T12"
      ]
    },
    "sortOrder": 60,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ce3afa40-7c6b-47c7-a061-b0fdc65b8bc3",
    "kind": "condition",
    "itemKey": "enfraquecido",
    "name": "Enfraquecido",
    "description": "A fonte reduz o desempenho em tarefas de esforço físico.",
    "className": "",
    "faithPath": "",
    "groupName": "Aflições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Aflições",
      "rawStatus": "Proposto",
      "removalRule": "Ao recuperar a força ou terminar a fonte.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 61,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0b55d4eb-14c9-4f44-a15d-822776370b14",
    "kind": "condition",
    "itemKey": "vulneravel",
    "name": "Vulnerável",
    "description": "O alvo está mais exposto a um tipo de ameaça identificado.",
    "className": "",
    "faithPath": "",
    "groupName": "Aflições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Aflições",
      "rawStatus": "Proposto",
      "removalRule": "Ao cessar a causa. Registrar o tipo ao aplicar.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 62,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5ec4ffb6-53fa-4a67-a4a2-e825d9216f90",
    "kind": "condition",
    "itemKey": "exposto_ao_sol",
    "name": "Exposto ao sol",
    "description": "O local ativa o risco sobrenatural de exposição à luz solar.",
    "className": "",
    "faithPath": "",
    "groupName": "Exposição",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Exposição",
      "rawStatus": "Proposto",
      "removalRule": "Ao sair da luz direta ou encerrar a exposição definida.",
      "targetScope": "Espécies com fraqueza solar",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 63,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6107bcca-bd85-46db-ac86-685e8f1592b3",
    "kind": "condition",
    "itemKey": "faminto",
    "name": "Faminto",
    "description": "A falta de alimento influencia esforço e escolhas durante a jornada.",
    "className": "",
    "faithPath": "",
    "groupName": "Necessidades",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Necessidades",
      "rawStatus": "Proposto",
      "removalRule": "Ao consumir mantimentos e cumprir a recuperação acordada.",
      "targetScope": "Quem precisa comer",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 64,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "48eb3cd0-e177-48be-a36a-bc935d4dd0f9",
    "kind": "condition",
    "itemKey": "desidratado",
    "name": "Desidratado",
    "description": "A falta de água reduz a resistência do alvo.",
    "className": "",
    "faithPath": "",
    "groupName": "Necessidades",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Necessidades",
      "rawStatus": "Proposto",
      "removalRule": "Ao recuperar acesso à água e seguir a regra da cena.",
      "targetScope": "Quem precisa beber",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 65,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "30105cdb-e52b-4593-aa92-5e265ed33347",
    "kind": "condition",
    "itemKey": "fatigado",
    "name": "Fatigado",
    "description": "O desgaste se manifesta após esforço continuado.",
    "className": "",
    "faithPath": "",
    "groupName": "Cansaço",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Cansaço",
      "rawStatus": "Proposto",
      "removalRule": "Ao cumprir pausa ou descanso suficiente.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 66,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "49c08a1e-f3ad-4dc2-a80a-3ea5ee9d1674",
    "kind": "condition",
    "itemKey": "exausto",
    "name": "Exausto",
    "description": "O esforço acumulado limita atividades físicas ou mentais.",
    "className": "",
    "faithPath": "",
    "groupName": "Cansaço",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Cansaço",
      "rawStatus": "Proposto",
      "removalRule": "Ao cumprir a recuperação definida para o grau do efeito.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 67,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ca39d00a-d57f-49ee-ab9e-fda2d5e9309e",
    "kind": "condition",
    "itemKey": "privado_de_sono",
    "name": "Privado de sono",
    "description": "A falta de repouso prejudica a atenção e a resistência.",
    "className": "",
    "faithPath": "",
    "groupName": "Cansaço",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Cansaço",
      "rawStatus": "Proposto",
      "removalRule": "Ao dormir o suficiente segundo a crônica.",
      "targetScope": "Alvos que dormem",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 68,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d7af7a0e-ea2a-4fc5-a6a5-d1c4251d0eba",
    "kind": "condition",
    "itemKey": "convalescente",
    "name": "Convalescente",
    "description": "Está em recuperação e ainda tem restrições definidas pela origem.",
    "className": "",
    "faithPath": "",
    "groupName": "Recuperação",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Recuperação",
      "rawStatus": "Proposto",
      "removalRule": "Ao concluir a recuperação do ferimento ou da doença.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 69,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "2fe50534-dbfb-4823-a23d-ef2c23ac3fae",
    "kind": "condition",
    "itemKey": "assustado",
    "name": "Assustado",
    "description": "A presença de uma ameaça influencia aproximação e decisão imediata.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "rawStatus": "Proposto",
      "removalRule": "Quando a ameaça sai de cena ou a reação é superada.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 70,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "72553f74-7a36-441f-a9bb-6ceb92e2c6e3",
    "kind": "condition",
    "itemKey": "em_panico",
    "name": "Em pânico",
    "description": "A reação intensa faz o alvo priorizar abrigo, fuga ou outra resposta acordada.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "rawStatus": "Proposto",
      "removalRule": "Ao sair do gatilho ou recuperar a capacidade de decidir.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 71,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b2ec5e86-9d53-4c70-a99a-09d36bcb4241",
    "kind": "condition",
    "itemKey": "abalado",
    "name": "Abalado",
    "description": "Um choque recente interfere em ações que exigem firmeza emocional.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "rawStatus": "Proposto",
      "removalRule": "Ao obter apoio, descanso ou alívio do gatilho.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 72,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5bc415e1-e624-46f1-a209-efcc8785e7bf",
    "kind": "condition",
    "itemKey": "confuso",
    "name": "Confuso",
    "description": "O alvo tem dificuldade para interpretar informações ou seguir um plano.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "rawStatus": "Proposto",
      "removalRule": "Ao restaurar a orientação ou expirar a fonte.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 73,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ef52423f-c943-4e7e-a198-1bf42158d164",
    "kind": "condition",
    "itemKey": "distraido",
    "name": "Distraído",
    "description": "A atenção está ocupada e detalhes relevantes podem passar despercebidos.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "rawStatus": "Proposto",
      "removalRule": "Ao retomar o foco ou remover a distração.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 74,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "cb320238-4780-4491-a64b-18477e6fd1b1",
    "kind": "condition",
    "itemKey": "enfeiticado",
    "name": "Enfeitiçado",
    "description": "Um efeito altera disposição ou comportamento nos limites da fonte.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao quebrar o encanto ou expirar sua duração.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 75,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "29eb8b3d-e959-477b-aae4-a271afe53ce6",
    "kind": "condition",
    "itemKey": "provocado",
    "name": "Provocado",
    "description": "A situação pressiona o alvo a reagir ao provocador conforme a regra acordada.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "rawStatus": "Proposto",
      "removalRule": "Ao ignorar, resolver ou encerrar a provocação.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 76,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0747836d-f5a1-4cd1-a13f-739fe9c39e97",
    "kind": "condition",
    "itemKey": "desmoralizado",
    "name": "Desmoralizado",
    "description": "Uma perda recente reduz a disposição de manter o plano.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "rawStatus": "Proposto",
      "removalRule": "Ao recuperar confiança ou resolver a derrota narrativa.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 77,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a315bbda-5f49-4f0c-a757-25717d00eeb6",
    "kind": "condition",
    "itemKey": "desconfiado",
    "name": "Desconfiado",
    "description": "Uma pessoa ou instituição exige provas antes de colaborar.",
    "className": "",
    "faithPath": "",
    "groupName": "Relações",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Relações",
      "rawStatus": "Proposto",
      "removalRule": "Ao esclarecer a suspeita ou mudar a relação.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 78,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "67412493-d341-485c-aa1c-a2d1b653ca1b",
    "kind": "condition",
    "itemKey": "fascinado",
    "name": "Fascinado",
    "description": "Uma fonte atrai a atenção do alvo e compete com outras tarefas.",
    "className": "",
    "faithPath": "",
    "groupName": "Mental",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Mentais",
      "rawStatus": "Proposto",
      "removalRule": "Ao remover a fonte ou romper o fascínio.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 79,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "29b5f690-783b-4db9-a3cc-74ab0d7ce036",
    "kind": "condition",
    "itemKey": "atormentado",
    "name": "Assombrado",
    "description": "Uma presença recorrente cria sinais ou interferências definidas pelo narrador.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao resolver o vínculo com a presença.",
      "targetScope": "Personagem, criatura ou local",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 80,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "26229d85-9ba7-4eab-a0a5-691725f9d9dd",
    "kind": "condition",
    "itemKey": "amaldicoado",
    "name": "Amaldiçoado",
    "description": "Uma maldição registra origem, gatilho e efeito persistente.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao cumprir a quebra da maldição prevista pela crônica.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 81,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "900963b6-9683-46de-acbe-943584cad851",
    "kind": "condition",
    "itemKey": "marcado",
    "name": "Marcado",
    "description": "Um sinal místico permite reconhecimento ou localização por agentes elegíveis.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao apagar a marca ou ao terminar o pacto que a sustenta.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 82,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "498fd2f5-37b7-48a9-a494-d62ab36d08bf",
    "kind": "condition",
    "itemKey": "possuido",
    "name": "Possuído",
    "description": "Uma entidade disputa ou assume controle nas condições acertadas para a cena.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao romper a ligação ou concluir o rito correspondente.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 83,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ec6fe98b-2a33-4c91-a616-dc9e85e2569b",
    "kind": "condition",
    "itemKey": "dominado",
    "name": "Dominado",
    "description": "Instruções externas limitam decisões na extensão descrita pela origem.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao resistir, cumprir as condições ou expirar a fonte.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 84,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "399dd295-995a-4ef9-add8-b25dc3d24531",
    "kind": "condition",
    "itemKey": "petrificado",
    "name": "Petrificado",
    "description": "O alvo assume forma rígida e fica impedido de agir.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao reverter a transformação ou terminar o efeito.",
      "targetScope": "Alvos suscetíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 85,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "8b6c4716-d965-4f8a-a6a6-43c654f9ac75",
    "kind": "condition",
    "itemKey": "transformado",
    "name": "Transformado",
    "description": "A forma em uso altera quais capacidades e recursos estão disponíveis.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao voltar de forma ou expirar a fonte.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 86,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "15440a5a-7566-49b1-a6c9-0dc0f9265dd4",
    "kind": "condition",
    "itemKey": "incorporeo",
    "name": "Incorpóreo",
    "description": "As interações físicas seguem as permissões da forma incorpórea.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao assumir forma material ou terminar o poder.",
      "targetScope": "Criaturas ou poderes elegíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 87,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "ec27489e-9b6a-47a3-ac02-8a21509ef028",
    "kind": "condition",
    "itemKey": "magia_suprimida",
    "name": "Magia suprimida",
    "description": "Certos poderes ficam suspensos por área ou barreira descrita pela fonte.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao sair do alcance ou romper a supressão.",
      "targetScope": "Usuários de poderes elegíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 88,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "55de4932-15ba-405e-a51a-1cbab811ee65",
    "kind": "condition",
    "itemKey": "preso_a_juramento",
    "name": "Preso a juramento místico",
    "description": "O pacto registra obrigações e consequências que entram em jogo ao ser violado.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao cumprir, dissolver ou renegociar o pacto.",
      "targetScope": "Alvos ligados a um pacto",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 89,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "199bae48-5ca8-481a-a89a-a4dd89c0f16b",
    "kind": "condition",
    "itemKey": "torpor",
    "name": "Em torpor",
    "description": "Repouso sobrenatural profundo que suspende a participação ativa.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao ocorrer um gatilho de despertar da crônica.",
      "targetScope": "Vampiros ou espécie elegível",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 90,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5b4460b7-fb19-4289-ae82-7201fe16e520",
    "kind": "condition",
    "itemKey": "frenesi",
    "name": "Em frenesi",
    "description": "Um impulso sobrenatural limita as escolhas conforme a regra de mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao cessar o gatilho e cumprir a resolução aprovada.",
      "targetScope": "Espécies elegíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 91,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "c98a822b-0675-4dcb-afe4-325ce847d126",
    "kind": "condition",
    "itemKey": "sedento_de_sangue",
    "name": "Com sede de sangue",
    "description": "A falta de Sangue pode ativar urgência ou risco narrativo definido pela mesa.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao obter reposição suficiente ou resolver a cena.",
      "targetScope": "Espécies elegíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 92,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "69eab1df-6f77-4ddf-a7e3-b30111a2cb19",
    "kind": "condition",
    "itemKey": "estacado",
    "name": "Estacado",
    "description": "Uma fraqueza sobrenatural fixa o alvo no estado definido pela crônica.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao remover a causa e aplicar as regras da mesa.",
      "targetScope": "Vampiros elegíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 93,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "b5fc6e21-ea15-41af-a946-95a3f74972e4",
    "kind": "condition",
    "itemKey": "banido",
    "name": "Banido do plano",
    "description": "O alvo deixa a cena pelo efeito de banimento.",
    "className": "",
    "faithPath": "",
    "groupName": "Sobrenatural",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Sobrenatural",
      "rawStatus": "Proposto",
      "removalRule": "Ao cumprir a condição de retorno acordada.",
      "targetScope": "Entidades ou alvos elegíveis",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 94,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "53d52ede-9b4f-4643-a9c9-3cad5abf48f0",
    "kind": "condition",
    "itemKey": "abencoado",
    "name": "Abençoado",
    "description": "Recebe benefício de uma bênção em tarefas ou ameaças especificadas.",
    "className": "",
    "faithPath": "",
    "groupName": "Benefícios",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Benefícios",
      "rawStatus": "Proposto",
      "removalRule": "Ao expirar a duração, cumprir o rito ou perder a bênção.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 95,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "dbb18717-16ed-4232-a833-9b5ab750c3d6",
    "kind": "condition",
    "itemKey": "protegido",
    "name": "Protegido",
    "description": "Uma barreira ou auxílio reduz um risco identificado.",
    "className": "",
    "faithPath": "",
    "groupName": "Benefícios",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Benefícios",
      "rawStatus": "Proposto",
      "removalRule": "Ao consumir a proteção ou encerrar sua origem.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 96,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a7036c91-e1f4-4d4c-ae71-e357d022df45",
    "kind": "condition",
    "itemKey": "inspirado",
    "name": "Inspirado",
    "description": "Apoio recente favorece uma ação relacionada ao estímulo recebido.",
    "className": "",
    "faithPath": "",
    "groupName": "Benefícios",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Benefícios",
      "rawStatus": "Proposto",
      "removalRule": "Ao empregar a inspiração ou encerrar a cena.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 97,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "5f267838-0dc3-4e99-a1b7-ab485fe17305",
    "kind": "condition",
    "itemKey": "revigorado",
    "name": "Revigorado",
    "description": "Recuperação recente dá benefício temporário de esforço.",
    "className": "",
    "faithPath": "",
    "groupName": "Benefícios",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Benefícios",
      "rawStatus": "Proposto",
      "removalRule": "Ao usar o benefício ou alcançar o limite de duração.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 98,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "0de39604-0fe5-405f-a2af-72bd2d1bc6ea",
    "kind": "condition",
    "itemKey": "regenerando",
    "name": "Regenerando",
    "description": "Restaura parte da vitalidade nos intervalos indicados pela fonte.",
    "className": "",
    "faithPath": "",
    "groupName": "Benefícios",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Benefícios",
      "rawStatus": "Proposto",
      "removalRule": "Ao atingir o limite, expirar ou ocorrer bloqueio previsto.",
      "targetScope": "Alvos capazes de regenerar",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 99,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d524519f-3889-4a0a-a7ad-c1e36efce638",
    "kind": "condition",
    "itemKey": "resistente",
    "name": "Resistente",
    "description": "Reduz o impacto de um tipo de ameaça durante a vigência do efeito.",
    "className": "",
    "faithPath": "",
    "groupName": "Benefícios",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Benefícios",
      "rawStatus": "Proposto",
      "removalRule": "Ao expirar a resistência. Registrar o tipo ao aplicar.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 100,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1a307cc7-772f-48bf-a204-e26deb04f6ad",
    "kind": "condition",
    "itemKey": "imune",
    "name": "Imune",
    "description": "Ameaça especificada deixa de produzir o efeito indicado pela origem da imunidade.",
    "className": "",
    "faithPath": "",
    "groupName": "Benefícios",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Benefícios",
      "rawStatus": "Proposto",
      "removalRule": "Até expiração ou mudança de espécie, forma ou origem.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 101,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "38022b27-1c2c-4202-a072-dcf801f20b38",
    "kind": "condition",
    "itemKey": "descansado",
    "name": "Descansado",
    "description": "Repouso suficiente encerra efeitos de cansaço conforme a regra definida.",
    "className": "",
    "faithPath": "",
    "groupName": "Benefícios",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Benefícios",
      "rawStatus": "Proposto",
      "removalRule": "Ao acumular novo desgaste relevante.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12"
      ]
    },
    "sortOrder": 102,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "d8cfce51-1ab5-4236-a95e-a21823126019",
    "kind": "condition",
    "itemKey": "procurado",
    "name": "Procurado",
    "description": "Uma autoridade ou facção busca o alvo em área definida.",
    "className": "",
    "faithPath": "",
    "groupName": "Restrições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Restrições",
      "rawStatus": "Proposto",
      "removalRule": "Ao cancelar a ordem ou concluir a busca.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 103,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "efc9b9ef-5a01-47e5-a108-5a4e3b5ff256",
    "kind": "condition",
    "itemKey": "foragido",
    "name": "Foragido",
    "description": "O alvo está em fuga de custódia, cobrança ou perseguição registrada.",
    "className": "",
    "faithPath": "",
    "groupName": "Restrições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Restrições",
      "rawStatus": "Proposto",
      "removalRule": "Ao se entregar, ser alcançado ou resolver a perseguição.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 104,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "6169c129-0b52-4887-a957-989c81b28efc",
    "kind": "condition",
    "itemKey": "exilado",
    "name": "Exilado",
    "description": "Restringe entrada ou permanência em um território nomeado.",
    "className": "",
    "faithPath": "",
    "groupName": "Restrições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Restrições",
      "rawStatus": "Proposto",
      "removalRule": "Ao revogar o exílio ou obter permissão válida.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 105,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "224057c0-95c3-45bb-ab6a-890bc3e2c6f8",
    "kind": "condition",
    "itemKey": "preso",
    "name": "Preso",
    "description": "Uma autoridade mantém o alvo sob custódia.",
    "className": "",
    "faithPath": "",
    "groupName": "Restrições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Restrições",
      "rawStatus": "Proposto",
      "removalRule": "Ao sair da custódia conforme o desenrolar da crônica.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 106,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4ea0a5f6-f2e2-4c17-a96b-ae0779f444e6",
    "kind": "condition",
    "itemKey": "refem",
    "name": "Refém",
    "description": "A liberdade do alvo depende de condições impostas por um captor.",
    "className": "",
    "faithPath": "",
    "groupName": "Restrições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Restrições",
      "rawStatus": "Proposto",
      "removalRule": "Ao encerrar o cativeiro ou resolver as exigências.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 107,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "3c5565fc-5335-41a2-aa57-aa7a02faa077",
    "kind": "condition",
    "itemKey": "em_divida",
    "name": "Em dívida",
    "description": "Dever pendente a uma pessoa, casa ou instituição identificada.",
    "className": "",
    "faithPath": "",
    "groupName": "Vínculos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vínculos",
      "rawStatus": "Proposto",
      "removalRule": "Ao pagar, negociar ou ter a dívida perdoada.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 108,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "4c15abc5-41d0-459a-aac3-8f5a17f150e0",
    "kind": "condition",
    "itemKey": "sob_salvo_conduto",
    "name": "Sob salvo-conduto",
    "description": "Tem autorização temporária de passagem ou proteção em local definido.",
    "className": "",
    "faithPath": "",
    "groupName": "Acessos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Acessos",
      "rawStatus": "Proposto",
      "removalRule": "Ao vencer o documento, sair da área ou revogar a autorização.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 109,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "1e02f380-c362-457e-acb1-8b71bab3d180",
    "kind": "condition",
    "itemKey": "em_disfarce",
    "name": "Sob identidade de cobertura",
    "description": "Assume uma identidade com informações públicas e privadas próprias.",
    "className": "",
    "faithPath": "",
    "groupName": "Identidade",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Identidade",
      "rawStatus": "Proposto",
      "removalRule": "Ao abandonar a identidade ou ter o disfarce revelado.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 110,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "a85db862-123c-40ec-ac46-d873487ed3da",
    "kind": "condition",
    "itemKey": "juramento_quebrado",
    "name": "Com juramento quebrado",
    "description": "Uma promessa violada afeta as relações com quem conhece a quebra.",
    "className": "",
    "faithPath": "",
    "groupName": "Vínculos",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Vínculos",
      "rawStatus": "Proposto",
      "removalRule": "Ao reparar o vínculo ou resolver a consequência narrativa.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 111,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  },
  {
    "id": "cccb934b-c9c1-49ec-ad39-04ab23bea58d",
    "kind": "condition",
    "itemKey": "em_quarentena",
    "name": "Isolado por ordem",
    "description": "Acesso ou circulação fica limitado por uma ordem na ficção.",
    "className": "",
    "faithPath": "",
    "groupName": "Restrições",
    "status": "proposed",
    "parentKey": "",
    "era": "medieval",
    "metadata": {
      "rawGroup": "Restrições",
      "rawStatus": "Proposto",
      "removalRule": "Ao expirar ou revogar a ordem.",
      "targetScope": "Personagem ou criatura",
      "codeBinding": "",
      "screens": [
        "T07",
        "T11",
        "T12",
        "T17"
      ]
    },
    "sortOrder": 112,
    "updatedAt": "2026-12-04T12:00:00.000Z"
  }
]
