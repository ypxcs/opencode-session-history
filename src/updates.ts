import { readFile } from "node:fs/promises"

const PACKAGE_NAME = "opencode-session-history"
const LATEST_RELEASE_URL = `https://registry.npmjs.org/${PACKAGE_NAME}/latest`
const MANIFEST_URL = new URL("../package.json", import.meta.url)
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

function parseVersion(value: unknown) {
  if (typeof value !== "string" || value.length > 256) return undefined
  const match = VERSION_PATTERN.exec(value)
  if (!match || match[0] !== value) return undefined
  const [, major, minor, patch, prerelease] = match
  if (prerelease?.split(".").some((part) => /^0\d+$/.test(part))) return undefined
  return { version: value, major: BigInt(major!), minor: BigInt(minor!), patch: BigInt(patch!), prerelease }
}

/** Return the newer stable release, or nothing if the check is disabled or unavailable. */
export async function findUpdate(
  enabled: boolean,
  signal: AbortSignal,
  fetchRelease: (url: string, init: RequestInit) => Promise<Response> = fetch,
  manifestURL: URL = MANIFEST_URL,
): Promise<string | undefined> {
  if (!enabled || signal.aborted) return undefined

  try {
    const manifest = JSON.parse(await readFile(manifestURL, "utf8")) as { name?: unknown; version?: unknown }
    const current = parseVersion(manifest.version)
    if (manifest.name !== PACKAGE_NAME || !current || signal.aborted) return undefined

    const response = await fetchRelease(LATEST_RELEASE_URL, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
      credentials: "omit",
      redirect: "error",
    })
    if (!response.ok) return undefined

    const release = (await response.json()) as { version?: unknown }
    const latest = parseVersion(release.version)
    if (!latest || latest.prerelease || signal.aborted) return undefined

    const difference = latest.major - current.major || latest.minor - current.minor || latest.patch - current.patch
    if (difference > 0n || (difference === 0n && current.prerelease)) return latest.version
  } catch {
    // An update notice is optional; local installs and offline use still work.
  }
  return undefined
}
