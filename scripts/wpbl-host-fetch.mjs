import { lookup } from 'node:dns'
import { get } from 'node:https'

// After a timeout, give each IPv4 address a full connection window instead
// of repeating fetch's address-family race. Keep TLS and Host on the URL.
export function readHostIPv4(url, { signal, headers }, index) {
  return new Promise((resolve, reject) => {
    const request = get(url, {
      agent: false, family: 4, signal,
      headers: { ...headers, 'cache-control': 'no-cache' },
      lookup(host, _options, done) {
        lookup(host, { family: 4, all: true }, (error, records) => {
          if (error) return done(error)
          const addresses = records.map(record => record.address).sort()
          if (!addresses.length) return done(new Error('No IPv4 address'))
          done(null, addresses[index % addresses.length], 4)
        })
      },
    }, response => {
      const status = response.statusCode
      if (status !== 200) {
        response.resume()
        resolve({ status, ok: false })
        return
      }
      const chunks = []
      let bytes = 0
      response.on('error', reject)
      response.on('data', chunk => {
        bytes += chunk.length
        if (bytes > 2_000_000) response.destroy(new Error('Host response too large'))
        else chunks.push(chunk)
      })
      response.on('end', () => resolve(new Response(Buffer.concat(chunks))))
    })
    request.on('error', reject)
  })
}

export class HostReadTimeout extends Error {}

// Retry reads only; never substitute an old checkout for the live baseline.
export async function fetchHostJson(url, label, {
  allowMissing = false,
  fetchImpl = fetch,
  ipv4Impl = readHostIPv4,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  let ipv4Index = -1
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let retryable = false
    let timedOut = false
    try {
      let response
      try {
        const options = {
          headers: { accept: 'application/json' }, cache: 'no-store',
          signal: AbortSignal.timeout(20000), redirect: 'error',
        }
        response = ipv4Index < 0 ? await fetchImpl(url, options) : await ipv4Impl(url, options, ipv4Index++)
      } catch (error) {
        retryable = true
        const code = error.code || error.cause?.code
        timedOut = error.name === 'TimeoutError' || error.cause?.name === 'TimeoutError'
          || ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)
        if (ipv4Index < 0 && timedOut) {
          ipv4Index = 0
        }
        throw new Error(`${error.message}${code ? ` (${code})` : ''}`)
      }
      if (allowMissing && response.status === 404) return null
      if (!response.ok) {
        // Hostinger has intermittently denied these public reads. A persistent
        // denial still fails closed after three attempts.
        retryable = [403, 408, 429, 500, 502, 503, 504].includes(response.status)
        await response.body?.cancel()
        throw new Error(`HTTP ${response.status}`)
      }
      return await response.json()
    } catch (error) {
      if (!retryable || attempt === 3) {
        const Failure = timedOut ? HostReadTimeout : Error
        throw new Failure(`${label} (${url}) failed after ${attempt} attempt(s): ${error.message}`, { cause: error })
      }
      const delay = ipv4Index < 0 ? attempt * 1000 : attempt * 5000
      console.warn(`${label} attempt ${attempt}: ${error.message}. Retrying via ${ipv4Index < 0 ? 'fetch' : 'fresh IPv4 HTTPS'} in ${delay}ms`)
      await sleep(delay)
    }
  }
}
