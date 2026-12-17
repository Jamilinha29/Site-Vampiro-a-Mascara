import { Link } from 'react-router-dom'
import { BrandLogo } from '../../components/brand/BrandLogo'
import { ViewportPageShell } from '../../components/layout/ViewportPageShell'
import { usePageMeta } from '../../hooks/usePageMeta'

export default function TermsPage() {
  usePageMeta({
    title: 'Termos de Uso · As Crônicas de Beladona',
    description:
      'Termos de Uso, diretrizes de conduta, propriedade intelectual e aviso Dark Pack da plataforma As Crônicas de Beladona.',
  })

  return (
    <ViewportPageShell>
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 py-4 text-on-surface">
        <header className="card-surface flex flex-wrap items-center justify-between gap-4 p-6">
          <Link to="/" className="flex items-center gap-3 transition hover:opacity-90">
            <BrandLogo size="sm" withGlow className="h-11 w-11 shrink-0" />
            <div>
              <p className="font-label-sm text-[11px] font-semibold tracking-[0.2em] text-outline uppercase">
                As Crônicas de
              </p>
              <p className="font-serif text-xl font-semibold text-on-surface">Beladona</p>
            </div>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/privacidade" className="btn-secondary text-xs">
              Política de Privacidade
            </Link>
            <Link to="/" className="btn-secondary text-xs">
              Voltar ao início
            </Link>
          </div>
        </header>

        <main id="conteudo-principal" className="card-surface space-y-6 p-6 sm:p-8">
          <div className="border-b border-outline-variant/30 pb-4">
            <p className="font-label-sm text-xs font-semibold tracking-[0.2em] text-secondary uppercase">
              Versão 2026-12-11 · Documentação Legal
            </p>
            <h1 className="mt-2 font-serif text-3xl font-semibold text-on-surface sm:text-4xl">Termos de Uso</h1>
            <p className="mt-2 text-sm text-on-surface-variant">
              Ao criar uma conta ou utilizar a plataforma <strong>As Crônicas de Beladona</strong>, você concorda com
              estes Termos de Uso e com a nossa{' '}
              <Link to="/privacidade" className="text-secondary underline hover:opacity-90">
                Política de Privacidade
              </Link>
              .
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">1. Objeto e natureza do serviço</h2>
            <p>
              <strong>As Crônicas de Beladona</strong> é uma plataforma web não comercial voltada ao gerenciamento de
              fichas de personagem, condução de mesas de RPG ao vivo, inventário, compêndio de campanha e organização de
              crônicas narrativas entre jogadores e narradores.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">2. Conta, elegibilidade e segurança</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Você é responsável pela veracidade do e-mail cadastrado e pela guarda da sua senha.</li>
              <li>
                O acesso a contas de terceiros, tentativa de escalonamento de privilégios, exploração de vulnerabilidades
                ou automação abusiva das APIs resulta em suspensão ou encerramento da conta.
              </li>
              <li>
                A plataforma destina-se a maiores de 18 anos ou menores devidamente assistidos ou autorizados por seu
                responsável legal, considerando o tema de fantasia sombria e horror narrativo.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">
              3. Conteúdo gerado por usuários — UGC — e uso aceitável
            </h2>
            <p>
              Fichas, biografias, retratos, handouts, descrições de campanhas e anotações publicados por jogadores e
              narradores permanecem de responsabilidade de seus respectivos autores. É estritamente proibido enviar ou
              compartilhar:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Conteúdo ilícito, discurso de ódio, assédio, doxxing, material violento real ou dados pessoais de
                terceiros sem autorização;
              </li>
              <li>
                Arquivos, livros digitais PDF, imagens ou textos comerciais protegidos por direitos autorais sem
                licença expressa do titular;
              </li>
              <li>Arquivos maliciosos, scripts executáveis ou conteúdo destinado a comprometer a segurança de usuários.</li>
            </ul>
            <p>
              A administração pode remover conteúdos ou suspender contas que violem estas diretrizes ou determinações
              legais.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">
              4. Propriedade intelectual e Aviso Dark Pack — Material de Fã
            </h2>
            <p>
              O código-fonte original, o design, os textos autorais da campanha e a identidade visual de{' '}
              <strong>As Crônicas de Beladona</strong> pertencem à mantenedora do projeto, Jamili Gabriela.
            </p>
            <div className="rounded-lg border border-secondary/35 bg-surface-container-high/50 p-4 text-xs leading-relaxed text-on-surface-variant">
              <p className="font-semibold text-secondary">Aviso de Material de Fã · World of Darkness Dark Pack</p>
              <p className="mt-1">
                Partes dos materiais narrativos e terminologias inspiradas no universo <em>World of Darkness</em> e{' '}
                <em>Vampiro: A Máscara</em> são direitos autorais e marcas registradas da{' '}
                <strong>Paradox Interactive AB (publ)</strong>. Todos os direitos reservados. Para mais informações,
                visite{' '}
                <a
                  href="https://www.paradoxinteractive.com/games/world-of-darkness/community/dark-pack-agreement"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-secondary underline"
                >
                  worldofdarkness.com — Dark Pack Agreement
                </a>
                . Este é um projeto não oficial, gratuito e sem fins lucrativos; não somos afiliados nem endossados pela
                Paradox Interactive.
              </p>
            </div>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">
              5. Disponibilidade, economia virtual e encerramento
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Moedas fictícias da crônica — ouro, prata e bronze —, itens do Mercado e lances do Ferreiro existem
                exclusivamente dentro da ficção das mesas e não possuem valor monetário real nem são convertíveis em
                dinheiro.
              </li>
              <li>
                Empregamos medidas razoáveis de disponibilidade e backups cifrados, mas o serviço é oferecido no estado
                em que se encontra, podendo passar por janelas de manutenção.
              </li>
              <li>
                Você pode exportar seus dados em relatório legível ou excluir definitivamente sua conta a qualquer momento em{' '}
                <Link to="/user/settings" className="text-secondary underline">
                  Configurações → Privacidade e dados — LGPD
                </Link>
                .
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">6. Alterações e foro</h2>
            <p>
              Estes Termos podem ser atualizados para refletir evoluções técnicas ou legais, sempre indicando a data da
              versão vigente no topo desta página. Aplica-se a legislação da República Federativa do Brasil.
            </p>
          </section>
        </main>
      </div>
    </ViewportPageShell>
  )
}
