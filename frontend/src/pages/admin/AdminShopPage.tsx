import { AdminShopEditor } from '../../components/admin/AdminShopEditor'

export default function AdminShopPage() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="font-headline-lg text-2xl text-on-surface">Loja da sessão · mestre</h1>
        <p className="mt-1 text-sm text-on-surface-variant">
          Cadastre equipamentos, relíquias, serviços e consumíveis com preço, nível mínimo e estoque.
        </p>
      </header>
      <AdminShopEditor />
    </div>
  )
}
