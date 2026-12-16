import { sessionFetch } from "@/lib/admin/session-client";

export class TeamRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "TeamRequestError";
  }
}

export async function requireTeamSuccess(response: Response) {
  if (response.ok) return;
  const data = await response.json().catch(() => null);
  const details = Array.isArray(data?.details)
    ? data.details.map(
        (d: { field: string; message: string }) => `${d.field}: ${d.message}`,
      ).join(" · ")
    : "";
  throw new TeamRequestError(
    details || data?.error || "Request failed. Please try again.",
    response.status,
  );
}

export async function teamRequest<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await sessionFetch(`/api/v2${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await requireTeamSuccess(response);
  return response.json();
}
export type Employee = {
  attendanceAccess?:{create:boolean;update:boolean};
  revision:number;
  capabilities?:Record<string,boolean>;
  id: string;
  name: string;
  email: string;
  title: string;
  managerId?: string;
  /** No longer working here. Known to everyone who can see the directory, unlike the full status. */
  left?: boolean;
  contractStart?: string;
  contractStatus?: string;
  contractReference?: string;
  status?: string;
};
export type Leave = {
  revision:number;
  capabilities?:Record<string,boolean>;
  id: string;
  employeeId: string;
  start: string;
  end: string;
  days: number;
  reason: string;
  status: string;
  requestedBy: string;
};
export type Attendance = {
  revision:number;
  capabilities?:Record<string,boolean>;
  id: string;
  employeeId: string;
  date: string;
  status: string;
  note: string;
};
