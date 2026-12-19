import dns from "node:dns/promises";

export interface DomainVerificationResult {
  verified: boolean;
  sslActive: boolean;
  method: "cname" | "a_record" | "https_proxy" | "none";
  expectedTarget: string;
  foundRecords: string[];
}

const VALID_PUBLIC_FQDN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/**
 * Verifies that a trainer's custom domain points to TrainEngine across all
 * valid DNS configurations:
 *  1. Direct CNAME -> proxy.<platformDomain> (DNS-only subdomain)
 *  2. Direct A record matching proxy.<platformDomain>'s IPv4 (DNS-only apex / CNAME flattening)
 *  3. Live HTTPS /api/public/brand probe confirming a CDN/proxy (e.g. Cloudflare Orange Cloud)
 *     is actively routing HTTPS requests for this hostname to the expected trainer.
 */
export async function verifyCustomDomain(
  hostname: string,
  expectedTarget: string,
  expectedTrainerId: string
): Promise<DomainVerificationResult> {
  const normalizedHost = hostname.trim().toLowerCase().replace(/\.$/, "");
  const normalizedTarget = expectedTarget.trim().toLowerCase().replace(/\.$/, "");
  const foundRecords: string[] = [];

  // 1. Direct CNAME check (standard DNS-only subdomain)
  try {
    const cnames = await dns.resolveCname(normalizedHost);
    for (const r of cnames) foundRecords.push(`CNAME ${r}`);
    if (cnames.some((r) => r.toLowerCase().replace(/\.$/, "") === normalizedTarget)) {
      const sslActive = await probeLiveHttps(normalizedHost, expectedTrainerId);
      return { verified: true, sslActive, method: "cname", expectedTarget: normalizedTarget, foundRecords };
    }
  } catch {
    // Apex domains and proxied records do not expose raw CNAMEs
  }

  // 2. Direct IPv4 match against proxy.<platformDomain> (DNS-only apex or flattened CNAME)
  try {
    const [hostIps, targetIps] = await Promise.all([
      dns.resolve4(normalizedHost).catch(() => [] as string[]),
      dns.resolve4(normalizedTarget).catch(() => [] as string[]),
    ]);
    for (const ip of hostIps) foundRecords.push(`A ${ip}`);
    if (hostIps.length > 0 && targetIps.length > 0 && hostIps.some((ip) => targetIps.includes(ip))) {
      const sslActive = await probeLiveHttps(normalizedHost, expectedTrainerId);
      return { verified: true, sslActive, method: "a_record", expectedTarget: normalizedTarget, foundRecords };
    }
  } catch {
    // Continue to HTTPS proxy probe
  }

  // 3. Live HTTPS proxy probe (e.g. Cloudflare Orange Cloud returning proxy IPs)
  const sslActive = await probeLiveHttps(normalizedHost, expectedTrainerId);
  if (sslActive) {
    foundRecords.push("HTTPS proxied -> TrainEngine");
    return { verified: true, sslActive: true, method: "https_proxy", expectedTarget: normalizedTarget, foundRecords };
  }

  return { verified: false, sslActive: false, method: "none", expectedTarget: normalizedTarget, foundRecords };
}

async function probeLiveHttps(hostname: string, expectedTrainerId: string): Promise<boolean> {
  if (!VALID_PUBLIC_FQDN.test(hostname)) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://${hostname}/api/public/brand`, {
      method: "GET",
      headers: { Accept: "application/json" },
      redirect: "manual",
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { tenant?: { mode?: string; trainerId?: string; hostname?: string } };
    return (
      data?.tenant?.mode === "trainer" &&
      data?.tenant?.trainerId === expectedTrainerId &&
      data?.tenant?.hostname?.toLowerCase() === hostname
    );
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
