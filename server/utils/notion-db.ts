/** Notion databases MWap reads; the names are the keys of NOTION_DB_ID, the map shared by every service */
export type NotionDbKey = 'organization' | 'site'

/**
 * Id of a database from `NOTION_DB_ID`, a JSON object such as `{"organization":"…","site":"…"}`.
 * Read on each call so the value can change without a rebuild; empty when unset, not an object or the key is missing.
 */
export function notionDbId(key: NotionDbKey): string {
  const raw = process.env.NOTION_DB_ID
  if (!raw) return ''
  try {
    const value = (JSON.parse(raw) as Record<string, unknown> | null)?.[key]
    return typeof value === 'string' ? value.trim() : ''
  } catch {
    return ''
  }
}
