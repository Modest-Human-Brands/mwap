import { lookup, type LookupAddress } from 'node:dns'
import { request } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'

// Everything that is not a public unicast address. IPv4 rules also match their IPv4-mapped IPv6 form
const blocked = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [
  ['::', 127],
  ['64:ff9b::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  blocked.addSubnet(network, prefix, 'ipv6')

const isPublic = (address: string) => !blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')

// The check sits in the lookup of the connection itself, so a name cannot answer differently between the check and the connect
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, '')
    if (!addresses.length || !addresses.every(({ address }) => isPublic(address))) return callback(new Error(`${hostname} does not resolve to a public address`), '')
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0]!.address, addresses[0]!.family)
  })
}

/** POSTs JSON to an https URL of a public address. Rejects on a private address, anything but 2xx (redirects are not followed) and after the timeout */
export function postToPublicHost(endpoint: string, body: unknown, timeout = 8000): Promise<void> {
  const url = new URL(endpoint)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  // An address literal is connected to without a lookup
  if (url.protocol !== 'https:' || (isIP(host) && !isPublic(host))) return Promise.reject(new Error(`${url.host} is not a public https host`))

  const payload = JSON.stringify(body)
  return new Promise((resolve, reject) => {
    const outgoing = request(
      url,
      { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }, lookup: publicLookup, signal: AbortSignal.timeout(timeout) },
      (response) => {
        response.resume()
        const status = response.statusCode ?? 0
        if (status >= 200 && status < 300) resolve()
        else reject(new Error(`the receiver answered ${status}`))
      }
    )
    outgoing.on('error', reject)
    outgoing.end(payload)
  })
}
