import type { SitemapUrlInput } from '#sitemap/types'

// Each page lists the MDrive images it shows (stable /media/image/<slug> paths on the site's own domain)
export default defineSitemapEventHandler(async () =>
  (await listSitePages()).map(({ path, images }) => ({ loc: path, _sitemap: 'sitemap', ...(images.length > 0 && { images }) }) satisfies SitemapUrlInput)
)
