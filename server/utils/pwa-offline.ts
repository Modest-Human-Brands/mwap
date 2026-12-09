import { normalizeHex, readableOn } from '../../shared/utils/pwa'
import type { SitePayload } from '../../shared/types/site'

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** What a visitor sees when the site cannot be reached and the page is not cached: the site's colors and name, and a retry */
export function offlinePage({ brand }: Pick<SitePayload, 'brand'>): string {
  const bg = normalizeHex(brand.colors.background)
  const text = normalizeHex(brand.colors.text)
  const primary = normalizeHex(brand.colors.primary)
  const name = escapeHtml(brand.name)

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="${bg}">
<title>Offline | ${name}</title>
<style>
html,body{height:100%;margin:0}
body{display:grid;place-items:center;padding:2rem;background:${bg};color:${text};font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center}
main{max-width:26rem}
h1{margin:0 0 .5rem;font-size:1.75rem;line-height:1.2}
p{margin:0 0 1.5rem;opacity:.8}
button{padding:.75rem 1.5rem;border:0;border-radius:999px;background:${primary};color:${readableOn(primary)};font:inherit;font-weight:600;cursor:pointer}
</style>
</head>
<body>
<main>
<h1>${name} is offline</h1>
<p>You are not connected to the internet. The pages you opened before are still available; this one is not.</p>
<button type="button" onclick="location.reload()">Try again</button>
</main>
</body>
</html>
`
}
