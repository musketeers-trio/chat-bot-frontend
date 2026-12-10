import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { BackendError, backendAuthEnabled, backendCall } from "@/lib/backend";
import Google from "next-auth/providers/google";

/**
 * Server-side auth (Auth.js / NextAuth v5).
 *
 * The session lives in an encrypted, signed, httpOnly cookie that the browser's
 * JavaScript cannot read or edit (secret: AUTH_SECRET). Nothing about the session
 * is kept in localStorage anymore.
 *
 * Two modes:
 *  - NEXT_PUBLIC_BACKEND_AUTH=1 -> the backend decides: `authorize` calls POST /api/v1/auth/login
 *                              from the server (Bearer key + user id never reach the browser).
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

const FREE_MAIL = /^(gmail|hotmail|outlook|yahoo|icloud|live|proton|protonmail)$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class InvalidCredentials extends CredentialsSignin {
  code = "invalid_credentials";
}

/** Too many failed attempts for this email: the backend asks to wait. */
class RateLimited extends CredentialsSignin {
  code = "rate_limited";
}

type Identity = { id: string; email: string; company: string; role: Role };

type BackendAccount = {
  user: { id: string; email: string; role: string };
  company: { name: string } | null;
};

async function backendLogin(email: string, password: string): Promise<Identity | null> {
  try {
    const { user, company } = await backendCall<BackendAccount>("/auth/login", { body: { email, password } });
    // The id is the person's id in the backend: it travels in the encrypted cookie and is sent
    // as X-User-Id on every later call. The password is never kept anywhere here.
    return { id: user.id, email: user.email, company: company?.name ?? "", role: user.role === "super" ? "super" : "company" };
  } catch (err) {
    if (err instanceof BackendError) {
      if (err.status === 401) return null;
      if (err.status === 429) throw new RateLimited();
    }
    throw err;
  }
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
        const id = backendAuthEnabled ? await backendLogin(email, password) : demoLogin(email, password);
        if (!id) throw new InvalidCredentials();
        // Demo only: registration passes the company name chosen in the form.
        if (!backendAuthEnabled && id.role === "company" && raw?.company) id.company = String(raw.company).trim().slice(0, 80);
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
      if (backendAuthEnabled) return false;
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
        token.sub = u.id;
      }
      return token;
    },
    session({ session, token }) {
      // The backend's id for this person (token.sub). Server code reads it to call the backend.
      session.user.id = token.sub ?? "";
      session.user.company = typeof token.company === "string" ? token.company : "";
      session.user.role = token.role === "super" ? "super" : "company";
      return session;
    },
  },
});
