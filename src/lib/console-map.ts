import type { ApiKey, Company, LogEntry, Platform, Provider } from "./platform";

/** Backend (snake_case, ISO dates) -> the shapes the console screens already use (ms dates). */

type BackendCompany = {
  id: string;
  name: string;
  domain: string;
  admin_email: string;
  status: Company["status"];
  created_at: string;
  decided_at: string | null;
  reason: string | null;
  notice: Company["notice"] | null;
  cap: { rpm: number; monthly_tokens: number };
  limits: { rpm: number; monthly_tokens: number };
  rules: { only_my_business: boolean; no_prices: boolean; handoff: boolean; hide_personal_data: boolean; extra: string };
  byok: { provider: Provider; model: string; last4: string; updated_at: string } | null;
};

type BackendKey = {
  id: string;
  company_id: string;
  label: string;
  prefix: string;
  last4: string;
  created_at: string;
  created_by: "super" | "company";
  revoked_at: string | null;
};

type BackendLog = { id: string; at: string; text: string };

const ms = (iso: string) => Date.parse(iso);

export const toCompany = (c: BackendCompany): Company => ({
  id: c.id,
  name: c.name,
  domain: c.domain,
  adminEmail: c.admin_email,
  status: c.status,
  createdAt: ms(c.created_at),
  ...(c.decided_at ? { decidedAt: ms(c.decided_at) } : {}),
  ...(c.reason ? { reason: c.reason } : {}),
  ...(c.notice ? { notice: c.notice } : {}),
  cap: { rpm: c.cap.rpm, monthlyTokens: c.cap.monthly_tokens },
  limits: { rpm: c.limits.rpm, monthlyTokens: c.limits.monthly_tokens },
  rules: {
    onlyMyBusiness: c.rules.only_my_business,
    noPrices: c.rules.no_prices,
    handoff: c.rules.handoff,
    hidePersonalData: c.rules.hide_personal_data,
    extra: c.rules.extra,
  },
  byok: c.byok ? { provider: c.byok.provider, model: c.byok.model, last4: c.byok.last4, updatedAt: ms(c.byok.updated_at) } : null,
});

export const toKey = (k: BackendKey): ApiKey => ({
  id: k.id,
  companyId: k.company_id,
  label: k.label,
  prefix: k.prefix,
  last4: k.last4,
  createdAt: ms(k.created_at),
  createdBy: k.created_by,
  ...(k.revoked_at ? { revokedAt: ms(k.revoked_at) } : {}),
});

export const toLog = (l: BackendLog): LogEntry => ({ id: l.id, at: ms(l.at), text: l.text });

export type { BackendCompany, BackendKey, BackendLog };
export type { Platform };
