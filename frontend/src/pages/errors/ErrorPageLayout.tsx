import { Link } from 'react-router-dom'

export function ErrorPage({ code, title, message }: { code: string; title: string; message: string }) {
  return (
    <main
      id="conteudo-principal"
      className="safe-px flex min-h-[50dvh] w-full min-w-0 flex-col items-center justify-center px-4 py-6 text-center"
    >
      <p className="font-numeric-stat text-5xl text-primary">{code}</p>
      <h1 className="mt-2 font-headline-md text-xl text-on-surface">{title}</h1>
      <p className="mt-2 max-w-md text-sm text-on-surface-variant">{message}</p>
      <Link to="/" className="btn-primary mt-6">
        Voltar ao início
      </Link>
    </main>
  )
}
