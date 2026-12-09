import { DRIVE_PATH, type DriveMedia } from '../../templates/_shared/drive'

export interface SitemapImage {
  loc: string
  title?: string
  caption?: string
}

const MAX_PER_PAGE = 1000

function paths(value: unknown, into: Set<string>) {
  if (typeof value === 'string') {
    if (DRIVE_PATH.test(value)) into.add(value)
  } else if (Array.isArray(value)) {
    for (const item of value) paths(item, into)
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) paths(item, into)
  }
}

/**
 * The images of one page for the sitemap. A detail page (`photo/<slug>`, `work/<slug>` ...) lists the images of its own item,
 * the home page every image of the site, any other page the images of its own slots. Videos are not listed: they are not images.
 */
export function sitePageImages(site: { data: unknown; media?: Record<string, DriveMedia> }, pageKey: string): SitemapImage[] {
  const byPath = new Map(Object.values(site.media ?? {}).map((item) => [item.path, item]))
  if (byPath.size === 0) return []

  const data = site.data as Record<string, unknown> & { pages?: Record<string, unknown> }
  const [list, slug] = pageKey.split('/')
  const lists: Record<string, string> = { work: 'projects', photo: 'photos', video: 'videos', episode: 'episodes', blog: 'blogs' }
  const scope = slug ? (data[lists[list!] ?? ''] as { slug?: string }[] | undefined)?.find((item) => item.slug === slug) : pageKey === 'home' ? data : data.pages?.[pageKey]

  const found = new Set<string>()
  paths(scope, found)
  return [...found]
    .map((path) => byPath.get(path))
    .filter((item): item is DriveMedia => !!item && item.kind === 'image')
    .slice(0, MAX_PER_PAGE)
    .map((item) => ({ loc: item.path, ...(item.title && { title: item.title }), ...(item.alt && { caption: item.alt }) }))
}
