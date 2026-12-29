import { ErrorPage } from './ErrorPageLayout'

export function Error500Page() {
  return <ErrorPage code="500" title="Falha no conclave" message="Erro interno. Tente novamente em instantes." />
}
