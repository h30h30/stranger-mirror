/**
 * Safely fetches JSON from an API route.
 * Reads raw text first so non-JSON server errors (e.g. plain-text 500 pages)
 * become clean human-readable messages instead of JSON SyntaxError exceptions.
 */
export async function fetchJsonSafe<T>(
  url: string,
  fallbackError: string
): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  const rawText = await res.text();
  let parsed: unknown = null;

  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const serverMessage =
      parsed &&
      typeof parsed === "object" &&
      "error" in parsed &&
      typeof (parsed as { error: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : null;

    if (serverMessage) {
      throw new Error(serverMessage);
    }
    throw new Error(`${fallbackError} (HTTP ${res.status}). Please try again.`);
  }

  if (parsed === null) {
    throw new Error("Unexpected response from the server. Please try again.");
  }

  return parsed as T;
}
