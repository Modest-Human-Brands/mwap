let queue: Promise<unknown> = Promise.resolve()

/**
 * Runs the writes of sites one after the other, so "is the slug and are the domains free" and the save that follows cannot
 * interleave with another write. In memory, like the storage: the service runs on one node
 */
export function withSiteLock<T>(write: () => Promise<T>): Promise<T> {
  const result = queue.then(write)
  queue = result.catch(() => undefined)
  return result
}
