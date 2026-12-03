import type { Contact, Subscriber } from "./types";

export function filterContacts(rows: Contact[], q: string, status: string) {
  const needle = q.trim().toLowerCase();
  return rows.filter(row => (!status || row.status === status) && (!needle || [row.name, row.email, row.company, row.project, row.message].some(value => String(value ?? "").toLowerCase().includes(needle))));
}
export function filterSubscribers(rows: Subscriber[], q: string, status: string) {
  const needle = q.trim().toLowerCase();
  return rows.filter(row => (!status || row.status === status) && (!needle || [row.email, row.source].some(value => String(value ?? "").toLowerCase().includes(needle))));
}
