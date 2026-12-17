export type Stage = "new" | "reviewing" | "shortlisted" | "interview" | "hired" | "rejected";
export type Applicant = {
  id: string; jobId: string; jobTitle: string; name: string; email: string; phone: string; portfolioUrl: string; message: string; answers?: { question: string; answer: string }[];
  resumeBytes: number; status: Stage; revision: number; appliedAt: string; history: { at: string; by: string; status: Stage; note: string }[];
};
/** The order someone moves through. "Not selected" is last, apart from the others. */
export const stages: { id: Stage; label: string; ink: string }[] = [
  { id: "new", label: "New", ink: "#9f334d" }, { id: "reviewing", label: "Reviewing", ink: "#2c6cb0" }, { id: "shortlisted", label: "Shortlisted", ink: "#7a4fa3" },
  { id: "interview", label: "Interview", ink: "#b87514" }, { id: "hired", label: "Hired", ink: "#2d8058" }, { id: "rejected", label: "Not selected", ink: "#8a8086" },
];
export const stageLabel = (id: string) => stages.find((s) => s.id === id)?.label ?? id;
/** Same person, same colour, wherever they appear. Applications have no account, so the email decides. */
export const asPerson = (a: Pick<Applicant, "email" | "name">) => ({ id: a.email, name: a.name });

export function columns(list: Applicant[], filter: { job: string; q: string }) {
  const q = filter.q.trim().toLowerCase();
  const shown = list.filter((a) => (!filter.job || a.jobId === filter.job) && (!q || [a.name, a.email, a.phone].some((v) => v.toLowerCase().includes(q))));
  return stages.map((s) => ({ ...s, items: shown.filter((a) => a.status === s.id).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)) }));
}
export const countsFor = (list: Applicant[], jobId: string) => { const own = list.filter((a) => a.jobId === jobId); return { total: own.length, fresh: own.filter((a) => a.status === "new").length }; };
