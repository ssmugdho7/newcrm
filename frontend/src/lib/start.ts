import "server-only";

/**
 * Laravel puts what every first page needs into the page itself (who is signed in, the company's colors), so those are not
 * asked for one by one. Each answer is used once, and only right after loading.
 */
const answers = (() => {
  try {
    const text = document.getElementById("crm-start")?.textContent;
    return new Map(Object.entries(JSON.parse(text || "{}") as Record<string, unknown>));
  } catch { return new Map<string, unknown>(); }
})();

export function startingAnswer(path: string): unknown {
  if (!answers.size) return undefined;
  if (performance.now() > 15_000) { answers.clear(); return undefined; }
  const answer = answers.get(path);
  answers.delete(path);
  return answer;
}
