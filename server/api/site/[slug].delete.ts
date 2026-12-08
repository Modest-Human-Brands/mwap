export default defineEventHandler(async (event) => {
  const { orgId, ownerIds } = await requireAccess(event)

  const slug = getRouterParam(event, 'slug') ?? ''

  // Under the lock, so a replace that is under way cannot bring the site back
  return withSiteLock(async () => {
    const existing = await getSite(slug)
    // Another organization's site answers like a missing one, so its slug is not revealed
    if (!existing || existing.orgId !== orgId) throw createError({ statusCode: 404, statusMessage: `No site found for slug: "${slug}"` })

    assertOwner(existing, ownerIds)

    // Only a site saved through the API can be deleted; the built-in example and Notion rows are changed at their source
    if (!(await isStoredSite(slug))) throw createError({ statusCode: 409, statusMessage: `Site "${slug}" is not stored through the API and cannot be deleted here` })

    await deleteSite(slug)
    setResponseStatus(event, 204)
    return null
  })
})
