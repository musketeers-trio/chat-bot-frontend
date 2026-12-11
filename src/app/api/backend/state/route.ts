import { auth } from "@/auth";
import { BackendError, backendCall } from "@/lib/backend";
import { toCompany, toKey, toLog, type BackendCompany, type BackendKey, type BackendLog } from "@/lib/console-map";
import type { Platform } from "@/lib/platform";

/**
 * Everything the console screens need, read from the backend for the signed-in person.
 * Platform staff get every company, every key and the activity log; a company gets only itself
 * and its own keys. The backend decides what each role may see: this route only asks.
 */
export async function GET() {
  const userId = (await auth())?.user?.id;
  if (!userId) return Response.json({ error: { code: "unauthenticated", message: "Inicia sesión para continuar." } }, { status: 401 });

  try {
    const me = await backendCall<{ user: { role: string } }>("/me", { userId });
    let platform: Platform;
    if (me.user.role === "super") {
      const [companies, keys, log] = await Promise.all([
        backendCall<BackendCompany[]>("/companies", { userId }),
        backendCall<BackendKey[]>("/keys", { userId }),
        backendCall<BackendLog[]>("/log", { userId }),
      ]);
      platform = { companies: companies.map(toCompany), keys: keys.map(toKey), log: log.map(toLog) };
    } else {
      const [company, keys, log] = await Promise.all([
        backendCall<BackendCompany>("/company", { userId }),
        backendCall<BackendKey[]>("/keys", { userId }),
        // The company's own activity (docs/logs-contract.md). Until the backend has it, the log tab simply shows no events.
        backendCall<BackendLog[]>("/company/log", { userId }).catch(() => [] as BackendLog[]),
      ]);
      platform = { companies: [toCompany(company)], keys: keys.map(toKey), log: log.map(toLog) };
    }
    return Response.json({ data: platform }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof BackendError && err.status > 0) {
      return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
    }
    return Response.json({ error: { code: "backend_unreachable", message: "No pude conectar con el servidor." } }, { status: 502 });
  }
}
