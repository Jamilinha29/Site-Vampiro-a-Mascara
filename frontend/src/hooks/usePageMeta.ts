import { useEffect } from 'react'

type PageMetaOptions = {
  title: string
  description?: string
}

const DEFAULT_TITLE = 'As Crônicas de Beladona — RPG de Fantasia Sombria'

export function usePageMeta({ title, description }: PageMetaOptions) {
  useEffect(() => {
    if (typeof document === 'undefined') return
    const previousTitle = document.title
    document.title = title

    let metaTag: HTMLMetaElement | null = null
    let previousDescription: string | null = null
    if (description) {
      metaTag = document.querySelector<HTMLMetaElement>('meta[name="description"]')
      if (metaTag) {
        previousDescription = metaTag.getAttribute('content')
        metaTag.setAttribute('content', description)
      }
    }

    return () => {
      document.title = previousTitle || DEFAULT_TITLE
      if (metaTag && previousDescription !== null) {
        metaTag.setAttribute('content', previousDescription)
      }
    }
  }, [title, description])
}
