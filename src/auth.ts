import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { BackendError, backendCall } from "@/lib/backend";

/**
 * Server-side auth (Auth.js / NextAuth v5).
 *
 * The session lives in an encrypted, signed, httpOnly cookie that the browser's
 * JavaScript cannot read or edit (secret: AUTH_SECRET). Nothing about the session
 * is kept in the browser's storage.
 *
 * Sign-in is decided by the backend: `authorize` calls POST /api/v1/auth/login from the server
 * (the Bearer key and the user id never reach the browser). Google sign-in is off until the
 * backend has an endpoint that accepts a Google identity (it would skip the backend's checks).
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

/** Off: see the note above. The login and sign-up pages hide the Google button with this. */
export const googleEnabled = false;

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
  ],
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  pages: { signIn: "/login" },
  callbacks: {
    jwt({ token, user }) {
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
