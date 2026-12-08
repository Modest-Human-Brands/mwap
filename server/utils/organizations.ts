import type { PageObjectResponse } from '@notionhq/client'

// Organizations live in the Notion "Organization" database (text property "Id", relation "Organization Members"); who may
// act for one is checked by server/middleware/auth.ts (see server/utils/auth.ts)

export const NOTION_ID = /^[\da-f]{8}-?[\da-f]{4}-?[\da-f]{4}-?[\da-f]{4}-?[\da-f]{12}$/i

const plainId = (id: string) => id.replaceAll('-', '').toLowerCase()

/** A Notion page ID in one spelling (lowercase, with dashes), so a stored owner matches however the id is sent */
export const dashedId = (id: string) => plainId(id).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')

type Page = Pick<PageObjectResponse, 'id' | 'properties' | 'parent'>

/** The Id slug of an organization page, or its page ID when it has none */
export const organizationIdOf = (page: Page) => {
  const property = page.properties.Id
  const text =
    property?.type === 'rich_text'
      ? property.rich_text
          .map((t) => t.plain_text)
          .join('')
          .trim()
      : ''
  return text || plainId(page.id)
}
