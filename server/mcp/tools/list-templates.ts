export default defineMcpTool({
  description: 'Lists the templates a site can be created from: id, name and category',
  handler: async () => JSON.stringify(Object.values(templates).map(({ id, label, category }) => ({ id, name: label, category }))),
})
