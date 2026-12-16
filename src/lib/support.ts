"use client";

/**
 * Support tickets between a company and the Maker team. Two implementations with the same API,
 * picked at build time by NEXT_PUBLIC_API_URL (the same switch as the rest of the console):
 *  - support-remote.ts: with a backend, everything goes through /api/backend/support/*.
 *    Contract: docs/support-contract.md.
 *  - support-demo.ts: without one, tickets live in this browser so the flow can be designed.
 */
import * as demo from "./support-demo";
import * as remote from "./support-remote";

export type { Outcome, Ticket, TicketCategory, TicketMsg, TicketStatus } from "./support-remote";
export { CATEGORIES, TICKET_STATUS } from "./support-remote";

const impl = process.env.NEXT_PUBLIC_API_URL ? remote : demo;

export const useSupport = impl.useSupport;
export const needsAttention = impl.needsAttention;
export const refreshSupport = impl.refreshSupport;
export const createTicket = impl.createTicket;
export const replyTicket = impl.replyTicket;
export const resolveTicket = impl.resolveTicket;
export const markTicketRead = impl.markTicketRead;
