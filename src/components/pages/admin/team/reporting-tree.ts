import type { Employee } from "./api";

export type ReportingNode = { person: Employee; reports: ReportingNode[] };

/**
 * The chart's shape. People at the top have reports and no manager; someone who has left stays only while people still
 * report to them; anyone with neither a manager nor reports is listed apart. A circle cannot be saved, but if one were
 * ever read, its people are still shown, once each.
 */
export function reportingTree(employees: Employee[]): { trees: ReportingNode[]; alone: Employee[] } {
  const byId = new Map(employees.map((e) => [e.id, e]));
  const under = new Map<string, Employee[]>();
  const managerOf = (e: Employee) => (e.managerId && byId.has(e.managerId) && e.managerId !== e.id ? e.managerId : "");
  // Someone who has left takes no place below a manager, unless people still hang from them.
  const keeps = (e: Employee, seen: string[] = []): boolean =>
    !e.left || employees.some((r) => managerOf(r) === e.id && !seen.includes(r.id) && keeps(r, [...seen, e.id]));
  const shown = employees.filter((e) => keeps(e)).sort((a, b) => a.name.localeCompare(b.name));
  for (const e of shown) if (managerOf(e)) under.set(managerOf(e), [...(under.get(managerOf(e)) ?? []), e]);

  const placed = new Set<string>();
  const build = (person: Employee): ReportingNode => {
    placed.add(person.id);
    return { person, reports: (under.get(person.id) ?? []).filter((r) => !placed.has(r.id)).map(build) };
  };
  const tops = shown.filter((e) => !managerOf(e));
  const trees = tops.filter((e) => under.has(e.id)).map(build);
  for (const e of shown) if (!placed.has(e.id) && managerOf(e)) trees.push(build(e));
  return { trees, alone: tops.filter((e) => !under.has(e.id)) };
}

/** Everyone below a person, who therefore cannot become that person's manager. */
export function belowOf(id: string, employees: Employee[]): Set<string> {
  const found = new Set<string>();
  const visit = (manager: string) => {
    for (const e of employees) if (e.managerId === manager && !found.has(e.id) && e.id !== id) { found.add(e.id); visit(e.id); }
  };
  visit(id);
  return found;
}
