import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { BackendError, backendCall } from "@/lib/backend";

/**
 * Server-side auth (Auth.js / NextAuth v5).
 *
 * The session lives in an encrypted, signed, httpOnly cookie that the browser's
 * JavaScript cannot read or edit (secret: AUTH_SECRET). Nothing about the session
 * is kept in the browser's storage.
 *
 * Sign-in is decided by the backend: `authorize` calls POST /api/v1/auth/login from the server
 * (the Bearer key and the user id never reach the browser). Google sign-in only proves the email
 * (verified by Google); the backend still decides who that person is: `POST /auth/google`
 * (docs/google-login-contract.md). It is off until AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are set.
 *
 * The UI gate and this cookie only identify the person. The backend must still check
 * session, role and tenant status on every call.
 */

export type Role = "super" | "company";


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

/** Design-only sign-in without a backend. Only when DEMO_LOGIN=1 and never in a production build. */
const demoLogin = process.env.NEXT_PUBLIC_DEMO_LOGIN === "1" && process.env.NODE_ENV !== "production";

async function backendLogin(email: string, password: string): Promise<Identity | null> {
  if (demoLogin) {
    if (!email.includes("@") || password.length < 8) return null;
    // Design-only: the team's addresses open the super admin panel, everybody else is a company.
    const team = /@musk\.ai$/i.test(email);
    return { id: `demo-${email.toLowerCase()}`, email, company: team ? "" : "Demo", role: team ? "super" : "company" };
  }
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

/** On only when the Google credentials exist in the environment. The login/sign-up pages show the button with this. */
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

/** Google gave us a verified email; the backend maps it to its own user (or opens a pending company). */
async function backendGoogle(email: string, name: string): Promise<Identity> {
  try {
    const { user, company } = await backendCall<BackendAccount>("/auth/google", { body: { email, name } });
    return { id: user.id, email: user.email, company: company?.name ?? "", role: user.role === "super" ? "super" : "company" };
  } catch (err) {
    if (err instanceof BackendError && (err.status === 404 || err.status === 501)) throw new GoogleFailed("google_unavailable");
    if (err instanceof BackendError && (err.status === 401 || err.status === 403)) throw new GoogleFailed("google_denied");
    throw new GoogleFailed("google_error");
  }
}

class GoogleFailed extends Error {
  constructor(readonly reason: "google_unavailable" | "google_denied" | "google_error") {
    super(reason);
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const email = String(raw?.email ?? "").trim();
        const password = String(raw?.password ?? "");
        const id = await backendLogin(email, password);
        if (!id) throw new InvalidCredentials();
        return id;
      },
    }),
    ...(googleEnabled ? [Google] : []),
  ],
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    async signIn({ account, profile, user }) {
      if (account?.provider !== "google") return true;
      // Only a verified Google email can become a session, and only if the backend accepts it.
      // Checking here lets us send the person back to /login with a clear message.
      if (profile?.email_verified !== true || !user?.email) return "/login?error=google_unverified";
      try {
        await backendGoogle(user.email, user.name ?? "");
        return true;
      } catch (err) {
        return `/login?error=${err instanceof GoogleFailed ? err.reason : "google_error"}`;
      }
    },
    async jwt({ token, user, account }) {
      if (account?.provider === "google" && user?.email) {
        let id: Identity;
        try {
          id = await backendGoogle(user.email, user.name ?? "");
        } catch (err) {
          // a failed backend answer must not leave a half-made session
          throw err instanceof GoogleFailed ? err : new GoogleFailed("google_error");
        }
        token.company = id.company;
        token.role = id.role;
        token.sub = id.id;
        token.email = id.email;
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
