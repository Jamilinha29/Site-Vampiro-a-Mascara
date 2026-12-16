import { useProfileMediaEditor } from './useProfileMediaEditor'

type Props = {
  avatarUrl: string | null
  bannerUrl: string | null
  compact?: boolean
}

export function ProfileMediaSettings({ avatarUrl, bannerUrl, compact = false }: Props) {
  const media = useProfileMediaEditor()
  const bannerH = compact ? 'h-28 sm:h-32' : 'h-32 sm:h-40'

  return (
    <div className="space-y-2.5">
      <input
        ref={media.bannerInputRef}
        aria-label="Enviar imagem de banner do perfil"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          media.onBannerFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <input
        ref={media.avatarInputRef}
        aria-label="Enviar imagem de avatar do perfil"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          media.onAvatarFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      <div>
        <div
          className={`relative overflow-hidden rounded-lg border border-border-subtle bg-bg-inset ${bannerH}`}
        >
          {bannerUrl ? (
            <img src={bannerUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-bg-inset via-surface to-bg-base text-text-muted">
              <span className="material-symbols-outlined text-2xl opacity-45" aria-hidden="true">
                panorama
              </span>
              <span className="text-xs font-medium text-text-secondary/80">Sem banner</span>
            </div>
          )}
        </div>

        <div className="relative z-10 -mt-9 flex flex-wrap items-end justify-between gap-3 px-4">
          <div
            className="flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-elevated shadow-lg"
            style={{ border: '4px solid var(--color-surface)' }}
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="material-symbols-outlined text-2xl text-text-muted" aria-hidden="true">
                person
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pb-0.5">
            <button
              type="button"
              className="btn-secondary px-3 py-1.5 text-xs"
              disabled={media.saving}
              onClick={media.openAvatarPicker}
            >
              <span className="material-symbols-outlined text-sm text-accent-gold" aria-hidden="true">
                photo_camera
              </span>
              {media.saving ? 'Salvando…' : 'Alterar retrato'}
            </button>
            <button
              type="button"
              className="btn-secondary px-3 py-1.5 text-xs"
              disabled={media.saving}
              onClick={media.openBannerPicker}
            >
              <span className="material-symbols-outlined text-sm text-accent-gold" aria-hidden="true">
                wallpaper
              </span>
              Alterar banner
            </button>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-text-muted">
        PNG, JPEG ou WebP — imagens grandes são redimensionadas automaticamente.
      </p>
      {media.error ? <p className="text-xs text-primary">{media.error}</p> : null}
    </div>
  )
}
