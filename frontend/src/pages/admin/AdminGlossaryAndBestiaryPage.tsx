import { AdminEntityImportPanel } from '../../components/admin/AdminCatalogSpreadsheetImport'
import { AdminGlossaryEditor } from '../../components/admin/AdminGlossaryEditor'

export default function AdminCatalogPage() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="font-headline-lg text-2xl text-on-surface">Glossário</h1>
        <p className="mt-1 text-sm text-on-surface-variant">
          Gerencie grimórios, amuletos, relíquias e criaturas publicados no Glossário dos jogadores.
        </p>
      </header>
      <AdminGlossaryEditor importSlot={<AdminEntityImportPanel />} />
    </div>
  )
}
