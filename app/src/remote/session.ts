import { apiUrl, authHeaders, type Bootstrap } from "../connection";

export type { Bootstrap, RemoteRoute } from "../connection";

export async function establishSession(): Promise<Bootstrap> {
  const response = await fetch(apiUrl("/api/bootstrap"), {
    headers: { accept: "application/json", ...authHeaders() },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401) {
    throw new Error(
      "Not authorized. Pair this device with Arc again.",
    );
  }
  if (!response.ok) throw new Error(`Arc returned ${response.status}.`);
  return (await response.json()) as Bootstrap;
}
