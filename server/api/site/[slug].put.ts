export default defineEventHandler(async (event) => {
  const { orgId, userId, ownerIds } = await requireAccess(event)

  const slug = getRouterParam(event, 'slug') ?? ''
  await limitBody(event)
  const body = await readBody(event)

  return withSiteLock(async () => {
    const existing = await getSite(slug)
    // Another organization's site answers like a missing one, so its slug is not revealed
    if (!existing || existing.orgId !== orgId) throw createError({ statusCode: 404, statusMessage: `No site found for slug: "${slug}"` })

    // The site is the caller's organization's, so it is not hidden: another user of it is told no
    assertOwner(existing, ownerIds)

    const { templateId, brand, data, domains, googleAnalyticsId, pwa } = parseSiteInput(body, {}, { event, slug })
    brand.fontFamily = await resolveFontFamily(brand.fontFamily)
    await assertDomainsFree(domains, slug, orgId)
    // Publish gate: only released MDrive media may be referenced; refused with the list of what is not
    const resolved = await resolveForPublish(data, existing.media)

    const site: SitePayload = {
      slug,
      orgId,
      templateId,
      brand,
      data: resolved.data,
      ...(Object.keys(resolved.media).length > 0 && { media: resolved.media }),
      domains,
      ...(googleAnalyticsId && { googleAnalyticsId }),
      ...(pwa && { pwa }),
      ...(existing.createdBy && { createdBy: existing.createdBy }),
      updatedBy: userId,
      updatedAt: new Date().toISOString(),
    }
    await saveSite(site)

    return site
  })
})
