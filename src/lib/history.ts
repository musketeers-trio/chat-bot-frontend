/**
 * Maps the backend's stored messages (`GET /conversations/:id/messages`) to what the chat shows.
 *
 * Today the backend returns only `user` and `assistant` messages with text parts, but the contract
 * says to render unknown part types gracefully, and a conversation handed to a person can hold
 * assistant messages written by that person and tool call items. So this is defensive:
 * - text parts are joined;
 * - a tool call / result part (or a `tool` message) becomes a small status line, never its arguments;
 * - an assistant message marked as written by a person is tagged `author: "human"`;
 * - anything unknown is skipped, and an empty message is dropped.
 * Plain relative code, no React, so it runs under `node --test`.
 */

export type HistoryMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  author?: "human";
  tool?: { skill: string; state: "done" | "error" };
};

const HUMAN = new Set(["human", "agent", "operator", "staff", "person", "user_agent"]);
const CALL = new Set(["tool_call", "tool_use", "function_call"]);
const RESULT = new Set(["tool_result", "function_call_output"]);

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function writtenByPerson(row: Record<string, unknown>): boolean {
  const marks = [row.author, row.author_type, row.sender, row.sender_type, row.source, row.origin, row.written_by];
  return marks.some((m) => HUMAN.has(str(rec(m).type || rec(m).role || m).toLowerCase())) || HUMAN.has(str(row.role).toLowerCase());
}

export function toHistory(rows: unknown[]): HistoryMessage[] {
  const out: HistoryMessage[] = [];
  rows.forEach((raw, index) => {
    const row = rec(raw);
    const id = str(row.id) || `h${index}`;
    const createdAt = Date.parse(str(row.created_at)) || 0;
    const roleText = str(row.role).toLowerCase();
    const role: "user" | "assistant" = roleText === "user" ? "user" : "assistant";
    const parts = Array.isArray(row.parts) ? row.parts : [];

    let text = "";
    const tools: NonNullable<HistoryMessage["tool"]>[] = [];
    for (const p of parts) {
      const part = rec(p);
      const type = str(part.type);
      if (typeof part.text === "string" && (!type || type === "text")) text += part.text;
      else if (CALL.has(type)) tools.push({ skill: str(part.skill) || str(part.name), state: "done" });
      else if (RESULT.has(type)) {
        const failed = Boolean(part.error) || str(rec(part.outcome).kind) === "error" || str(part.status) === "error";
        tools.push({ skill: str(part.skill) || str(part.name), state: failed ? "error" : "done" });
      }
    }
    // A whole-item tool call (row.type) with no parts.
    const rowType = str(row.type) || (roleText === "tool" ? "tool_call" : "");
    if (!parts.length && (CALL.has(rowType) || RESULT.has(rowType))) {
      tools.push({ skill: str(row.skill) || str(row.name), state: str(row.status) === "error" ? "error" : "done" });
    }

    // Results complete their call: show one line per call, with the final state.
    const seen = new Set<string>();
    tools.forEach((t, i) => {
      const key = t.skill || `#${i}`;
      if (seen.has(key)) return;
      seen.add(key);
      const final = [...tools].reverse().find((x) => (x.skill || `#${tools.indexOf(x)}`) === key) ?? t;
      out.push({ id: `${id}:tool${i}`, role: "assistant", content: "", createdAt, tool: { skill: final.skill, state: final.state } });
    });

    if (text.trim()) {
      out.push({
        id,
        role,
        content: text,
        createdAt,
        ...(role === "assistant" && roleText !== "tool" && writtenByPerson(row) ? { author: "human" as const } : {}),
      });
    }
  });
  return out;
}
