import { Link } from 'react-router-dom'
import { BrandLogo } from '../../components/brand/BrandLogo'
import { ViewportPageShell } from '../../components/layout/ViewportPageShell'
import { usePageMeta } from '../../hooks/usePageMeta'

export default function PrivacyPage() {
  usePageMeta({
    title: 'Política de Privacidade — LGPD · As Crônicas de Beladona',
    description:
      'Como coletamos, armazenamos, protegemos e permitimos a exportação ou exclusão dos seus dados pessoais na plataforma As Crônicas de Beladona.',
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
            <Link to="/termos" className="btn-secondary text-xs">
              Termos de Uso
            </Link>
            <Link to="/" className="btn-secondary text-xs">
              Voltar ao início
            </Link>
          </div>
        </header>

        <main id="conteudo-principal" className="card-surface space-y-6 p-6 sm:p-8">
          <div className="border-b border-outline-variant/30 pb-4">
            <p className="font-label-sm text-xs font-semibold tracking-[0.2em] text-secondary uppercase">
              Versão 2026-12-11 · Conformidade LGPD — Lei nº 13.709 de 2018
            </p>
            <h1 className="mt-2 font-serif text-3xl font-semibold text-on-surface sm:text-4xl">
              Política de Privacidade
            </h1>
            <p className="mt-2 text-sm text-on-surface-variant">
              Esta política explica de forma transparente quais dados pessoais são tratados pela plataforma{' '}
              <strong>As Crônicas de Beladona</strong>, com qual finalidade, por quanto tempo e como exercer seus
              direitos garantidos pela Lei Geral de Proteção de Dados — LGPD.
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">
              1. Controlador e canal do Encarregado — DPO
            </h2>
            <p>
              <strong>Controladora:</strong> Jamili Gabriela (mantenedora do projeto independente{' '}
              <em>As Crônicas de Beladona</em>).
            </p>
            <p>
              <strong>Canal para direitos do titular e comunicações de privacidade e segurança:</strong> utilize os
              recursos de autoatendimento em{' '}
              <Link to="/user/settings" className="text-secondary underline">
                Configurações → Privacidade e dados — LGPD
              </Link>{' '}
              ou abra uma solicitação oficial pelo repositório ou canal da mantenedora indicado na documentação{' '}
              <code>SECURITY.md</code>.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">
              2. Dados coletados, finalidades e bases legais
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-outline-variant/40 text-secondary uppercase">
                    <th className="py-2 pr-3">Categoria de dado</th>
                    <th className="py-2 pr-3">Finalidade</th>
                    <th className="py-2">Base legal — LGPD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/20">
                  <tr>
                    <td className="py-2.5 pr-3 font-medium text-on-surface">
                      E-mail, identificador de usuário e credenciais de autenticação ou OAuth Google
                    </td>
                    <td className="py-2.5 pr-3">
                      Criar conta, autenticar sessões, recuperar senha e distinguir papéis — jogador ou narrador.
                    </td>
                    <td className="py-2.5">Execução de contrato — Art. 7º, V</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-medium text-on-surface">
                      Nome de exibição, @usuário, biografia, avatar, banner e preferências
                    </td>
                    <td className="py-2.5 pr-3">
                      Personalização do perfil e identificação segura na mesa sem expor seu e-mail a terceiros.
                    </td>
                    <td className="py-2.5">Execução de contrato — Art. 7º, V</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-medium text-on-surface">
                      Fichas de personagem, histórico de revisões, carteira virtual, alianças e presença em mesas
                    </td>
                    <td className="py-2.5 pr-3">
                      Funcionamento principal do RPG, auditoria de progressão e continuidade das crônicas.
                    </td>
                    <td className="py-2.5">Execução de contrato — Art. 7º, V</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-medium text-on-surface">
                      Registro de aceite de Termos, preferência de comunicações e logs técnicos — IP mascarado e rate
                      limit, além de eventos de segurança
                    </td>
                    <td className="py-2.5 pr-3">
                      Prevenção contra abuso ou fraude, prova de consentimento e integridade operacional.
                    </td>
                    <td className="py-2.5">
                      Consentimento — Art. 7º, I —, obrigação legal — Art. 7º, II — e legítimo interesse — Art. 7º, IX
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs">
              Não coletamos dados sensíveis de saúde, biometria, documentos oficiais ou dados financeiros reais. Novas
              contas são criadas com visibilidade de perfil <strong>Privado</strong> por padrão — <em>Privacy by Default</em>.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">
              3. Armazenamento local no navegador — sem rastreadores de publicidade
            </h2>
            <p>
              Não utilizamos cookies de terceiros, pixels de anúncios nem ferramentas invasivas de rastreamento. A
              aplicação utiliza exclusivamente <code>sessionStorage</code> como padrão ou <code>localStorage</code> somente
              quando você marca <em>&ldquo;Lembrar sessão&rdquo;</em> para manter o token de autenticação estritamente
              necessário e rascunhos locais do assistente de ficha, removidos integralmente no logout.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">
              4. Compartilhamento com suboperadores e transferência internacional
            </h2>
            <p>
              Para operar a infraestrutura com segurança e criptografia em trânsito via TLS e HTTPS e em repouso, utilizamos
              os seguintes operadores de nuvem, cujos servidores podem estar localizados nos Estados Unidos ou União
              Europeia sob salvaguardas contratuais compatíveis com o Art. 33 da LGPD:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Vercel Inc.</strong> — hospedagem da aplicação web e API serverless.
              </li>
              <li>
                <strong>Supabase Inc.</strong> — banco de dados PostgreSQL, autenticação Auth e armazenamento de
                imagens via Storage.
              </li>
              <li>
                <strong>Google LLC</strong> — apenas quando você opta voluntariamente pelo botão &ldquo;Entrar com
                Google&rdquo; — OAuth 2.0 e OIDC.
              </li>
            </ul>
            <p>Jamais vendemos ou cedemos seus dados pessoais a terceiros para fins comerciais.</p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">5. Retenção, backups e segurança</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Seus dados permanecem armazenados enquanto sua conta estiver ativa. Ao solicitar a exclusão da conta,
                removemos imediatamente seu perfil, fichas, revisões, carteira, alianças, mídias no Storage e registro
                no provedor de autenticação.
              </li>
              <li>
                Cópias de segurança de desastre são cifradas com <code>AES-256-GCM</code> e retidas por ciclo limitado
                de até 30 dias, após o qual são descartadas automaticamente.
              </li>
              <li>
                Em caso de incidente de segurança que possa acarretar risco ou dano relevante, seguiremos nosso Plano de
                Resposta a Incidentes com comunicação à ANPD e aos titulares afetados em até{' '}
                <strong>3 dias úteis</strong> — Resolução CD e ANPD nº 15 de 2024.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-on-surface-variant">
            <h2 className="font-serif text-xl font-semibold text-on-surface">
              6. Seus direitos como titular — Art. 18 da LGPD
            </h2>
            <p>Você pode exercer diretamente na plataforma ou por solicitação:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Confirmação, acesso e portabilidade:</strong> baixe todos os seus dados em relatório legível em{' '}
                <Link to="/user/settings" className="text-secondary underline">
                  Configurações → Exportar meus dados
                </Link>
                .
              </li>
              <li>
                <strong>Correção de dados:</strong> edite nome de exibição, @usuário, biografia, visibilidade e avisos
                em Configurações.
              </li>
              <li>
                <strong>Revogação de consentimento e eliminação:</strong> desative avisos opcionais ou acione{' '}
                <em>Excluir minha conta</em> em Configurações para exclusão definitiva.
              </li>
            </ul>
          </section>
        </main>
      </div>
    </ViewportPageShell>
  )
}
