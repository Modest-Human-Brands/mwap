import { createUnifont, providers } from 'unifont'

/** Font families the brand picker offers first, when nothing has been typed. */
export const FEATURED_FONTS = ['Geist', 'Inter', 'Exo 2', 'Oxanium', 'Roboto', 'Poppins', 'Lato', 'Montserrat', 'Open Sans', 'Playfair Display', 'Merriweather', 'Cormorant Garamond', 'Caveat']

let catalogue: Promise<string[]> | undefined

/** Every Google Fonts family, fetched once per server process. A failed fetch is retried on the next call. */
export function listFontFamilies(): Promise<string[]> {
  catalogue ??= createUnifont([providers.google()])
    .then((unifont) => unifont.listFonts(['google']))
    .then((families) => families ?? [])
    .catch((error) => {
      catalogue = undefined
      throw error
    })
  return catalogue
}

/** `{ family, name }` as the doc service returns it, `name` being the family without spaces. */
export const fontItem = (family: string) => ({ family, name: family.replaceAll(/\s+/g, '') })

/**
 * A family written without its spaces (the "name" of a font item, such as "Exo2") becomes the family ("Exo 2"). Anything else
 * is kept as sent, also when the font library does not answer in time: saving a site never depends on it.
 */
export async function resolveFontFamily(value: string): Promise<string> {
  if (value.includes(' ') || FEATURED_FONTS.includes(value)) return value

  const unavailable = new Promise<string[]>((resolve) => setTimeout(resolve, 3000, []).unref())
  const families = await Promise.race([listFontFamilies().catch(() => []), unavailable])
  if (families.includes(value)) return value
  return families.find((family) => fontItem(family).name === value) ?? value
}
