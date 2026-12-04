import { developerTemplates } from '~~/templates/portfolio/developer'
import { photographerTemplates } from '~~/templates/portfolio/photographer'

/** The templates whose forms the service relays. The others (model, psychiatrist) post to their endpoint from the browser */
export const RELAY_TEMPLATE_IDS: readonly string[] = [...developerTemplates, ...photographerTemplates].map(({ id }) => id)

/** A site as the public sees it: without who owns it and, where the service relays the forms, without where they go */
export function toPublicSite(site: SitePayload): SitePayload {
  const rest = withoutOwner(site)
  if (!RELAY_TEMPLATE_IDS.includes(rest.templateId)) return rest

  const { bookingEndpoint: _booking, newsletterEndpoint: _newsletter, ...contact } = rest.data.contact as Record<string, unknown>
  return { ...rest, data: { ...rest.data, contact } as SitePayload['data'] }
}
