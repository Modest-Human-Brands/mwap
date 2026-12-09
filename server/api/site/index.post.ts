export default defineEventHandler(async (event) => {
  const { orgId, userId } = await requireAccess(event)

  await limitBody(event)
  const { slug, templateId, brand, data, domains, googleAnalyticsId, pwa } = parseSiteInput(await readBody(event), { slug: slugSchema }, { event })
  brand.fontFamily = await resolveFontFamily(brand.fontFamily)

  const site = await withSiteLock(async () => {
    if (await getSite(slug)) throw createError({ statusCode: 409, statusMessage: `Site "${slug}" already exists` })
    await assertDomainsFree(domains, slug, orgId)
    // Publish gate: only released MDrive media may be referenced; refused with the list of what is not
    const resolved = await resolveForPublish(data, undefined)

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
      createdBy: userId,
      updatedBy: userId,
      updatedAt: new Date().toISOString(),
    }
    await saveSite(site)
    return site
  })

  setResponseStatus(event, 201)
  setHeader(event, 'Location', `/api/site/${slug}`)
  return site
})
