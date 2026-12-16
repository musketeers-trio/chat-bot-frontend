import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

/**
 * Server-side auth (Auth.js / NextAuth v5).
 *
 * The session lives in an encrypted, signed, httpOnly cookie that the browser's
 * JavaScript cannot read or edit (secret: AUTH_SECRET). Nothing about the session
 * is kept in localStorage anymore.
 *
 * Two modes:
 *  - NEXT_PUBLIC_API_URL set -> the backend decides: `authorize` calls POST /api/v1/auth/login.
 *  - not set (demo)         -> local stand-in: valid email + 8+ chars password; any @musk.ai is
 *                              the Musk team. The check that a company exists is done by the
 *                              browser (the demo data lives there). NOT security, demo only.
 *
 * Google (optional): enabled when AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are set. Only verified
 * Google emails get in. While the backend has no endpoint to accept a Google identity, Google
 * sign-in is refused in backend mode (otherwise it would skip the backend's checks).
 *
 * The UI gate and this cookie only identify the person. The backend must still check
 * session, role and tenant status on every call.
 */

export type Role = "super" | "company";

const API_URL = process.env.NEXT_PUBLIC_API_URL;
// TODO(backend): confirm path, payload and the role field with the backend team.
const LOGIN_PATH = "/api/v1/auth/login";
const FREE_MAIL = /^(gmail|hotmail|outlook|yahoo|icloud|live|proton|protonmail)$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class InvalidCredentials extends CredentialsSignin {
  code = "invalid_credentials";
}

type Identity = { id: string; email: string; company: string; role: Role };

async function backendLogin(email: string, password: string): Promise<Identity | null> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${LOGIN_PATH}`, {
      method: "POST",
      // The backend's console routes, sign-in included, need the shared key. `authorize` runs on the server only.
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(process.env.BACKEND_API_KEY ? { Authorization: `Bearer ${process.env.BACKEND_API_KEY}` } : {}),
      },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
  } catch {
    throw new Error("backend_unreachable");
  }
  if (res.status === 400 || res.status === 401) return null;
  const body = (await res.json().catch(() => null)) as { data?: { user?: { id?: string; email?: string; role?: string }; tenant?: { name?: string } } } | null;
  if (!res.ok || !body?.data?.user?.email) throw new Error(`backend_${res.status}`);
  const u = body.data.user;
  // TODO(backend): if the API returns an access token, keep it in the encrypted JWT (jwt callback) to call the API server-side.
  return { id: u.id ?? u.email!, email: u.email!, company: body.data.tenant?.name ?? "", role: u.role === "super" ? "super" : "company" };
}

function demoLogin(email: string, password: string): Identity | null {
  if (!EMAIL.test(email) || password.length < 8) return null;
  const team = /@musk\.ai$/i.test(email);
  const domain = email.split("@")[1].split(".")[0];
  const company = FREE_MAIL.test(domain) ? "" : domain.charAt(0).toUpperCase() + domain.slice(1);
  return { id: email, email, company: team ? "Musk" : company, role: team ? "super" : "company" };
}

export const googleEnabled = !!(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    ...(googleEnabled ? [Google] : []),
    Credentials({
      credentials: { email: {}, password: {}, company: {} },
      async authorize(raw) {
        const email = String(raw?.email ?? "").trim();
        const password = String(raw?.password ?? "");
        const id = API_URL ? await backendLogin(email, password) : demoLogin(email, password);
        if (!id) throw new InvalidCredentials();
        // Demo only: registration passes the company name chosen in the form.
        if (!API_URL && id.role === "company" && raw?.company) id.company = String(raw.company).trim().slice(0, 80);
        return id;
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  pages: { signIn: "/login" },
  callbacks: {
    signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      // TODO(backend): exchange the Google identity with the backend instead of refusing it.
      if (API_URL) return false;
      return profile?.email_verified === true && !!profile.email;
    },
    jwt({ token, user, account }) {
      if (user && account?.provider === "google") {
        const id = demoLogin(String(user.email), "google-verified");
        if (id) {
          // free mail (gmail…) has no company name: the panel asks for it on first visit
          token.company = id.company;
          token.role = id.role;
        }
        return token;
      }
      if (user) {
        const u = user as Identity;
        token.company = u.company;
        token.role = u.role;
      }
      return token;
    },
    session({ session, token }) {
      // Auth.js keeps the user id in `sub` but does not copy it to the session; the backend proxy needs it.
      if (typeof token.sub === "string") session.user.id = token.sub;
      session.user.company = typeof token.company === "string" ? token.company : "";
      session.user.role = token.role === "super" ? "super" : "company";
      return session;
    },
  },
});
