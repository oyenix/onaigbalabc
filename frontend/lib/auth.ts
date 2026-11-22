"use client";
import { createClient } from "@supabase/supabase-js";

const url     = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(url, anonKey);

/** Sign in with real Supabase Auth — returns a proper JWT the backend can verify. */
export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  return { data: { session: data.session, user: data.user }, error };
}

export async function signOut() {
  await supabase.auth.signOut();
  if (typeof window !== "undefined") {
    localStorage.removeItem("admin_session");
  }
}

/**
 * Return a session, preferring Supabase in-memory state (handles auto-refresh),
 * then falling back to localStorage.
 *
 * Note: `supabase.auth.getSession()` can take a round-trip on the first call
 * (it re-validates against Supabase Auth). To avoid a visible "Loading…" flash
 * we read localStorage *synchronously* first so callers can optimistically show
 * the authenticated UI while the async refresh happens in the background.
 */
export async function getSession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) return session;
  if (typeof window === "undefined") return null;
  const stored = localStorage.getItem("admin_session");
  return stored ? JSON.parse(stored) : null;
}

export async function getToken(): Promise<string | null> {
  const session = await getSession();
  return session?.access_token ?? null;
}

/**
 * Synchronous best-guess: reads localStorage immediately, returns the stored
 * access_token if present. Used to avoid a "Loading…" flash on first paint —
 * the async `getToken()` will run shortly after and correct the state if the
 * token has expired or the Supabase session says otherwise.
 */
export function getTokenSync(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = localStorage.getItem("admin_session");
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    // Treat as valid only if expiry is in the future (or absent)
    const exp = parsed?.expires_at;
    if (exp && Date.now() / 1000 > exp) return null;
    return parsed?.access_token ?? null;
  } catch {
    return null;
  }
}
