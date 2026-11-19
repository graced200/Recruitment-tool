// Site-wide test password (Netlify test site). Works in both the edge middleware and Node.
export const GATE_COOKIE = "stl_test_gate";

export async function gateToken(password: string, secret: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${password}:${secret}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
