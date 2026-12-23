const kept = new Map<string, { until: number; answer: Promise<boolean> }>();

async function ask(address: string): Promise<boolean> {
  try {
    const answer = await fetch(address, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    await answer.body?.cancel();
    return answer.ok;
  } catch {
    return false;
  }
}

/** Does another program of AERIS answer? The answer counts for ten seconds, so looking often costs nothing. */
export function answers(address: string, now = Date.now()): Promise<boolean> {
  const last = kept.get(address);
  if (last && last.until > now) return last.answer;
  const answer = ask(address);
  kept.set(address, { until: now + 10_000, answer });
  return answer;
}
