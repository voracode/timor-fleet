import { Errors } from "./http";
import { safely, type KeyValueStore } from "./kv";

/**
 * Fixed-window rate limit. Fails OPEN if Redis is unavailable (availability over strictness);
 * the expensive/abusable endpoints (login, register, booking, presign) all call this.
 */
export async function enforceRateLimit(
  kv: KeyValueStore,
  bucket: string,
  limit: number,
  windowSec: number,
): Promise<void> {
  const count = await safely("rate-limit", () => kv.incrWindow(`rl:${bucket}`, windowSec), 0);
  if (count > limit) throw Errors.tooMany(windowSec);
}
