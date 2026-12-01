import { sessionFetch } from "@/lib/admin/session-client";
import { MAX_SIGNED_OFFER_BYTES } from "@/lib/admin/offer-limits";
import { requireTeamSuccess, teamRequest } from "./api";

export const offerStatuses = ["draft", "approved", "sent", "accepted", "withdrawn", "declined", "expired"] as const;
export type OfferStatus = (typeof offerStatuses)[number];

export const checklistLabels = {
  ndaIp: "NDA / IP agreement signed",
  policies: "Policies acknowledged",
  access: "Accounts and access provisioned",
  managerIntroduction: "Manager introduction",
  joining: "Joining confirmed",
} as const;

export type ChecklistKey = keyof typeof checklistLabels;
export const checklistKeys = Object.keys(checklistLabels) as ChecklistKey[];

export type OfferCompany = {
  name: string;
  website: string;
  address: string;
  phone: string;
  email: string;
  signatoryName: string;
  signatoryTitle: string;
};
export type OfferParagraph = { label: string; body: string };
export type OfferTerms = {
  engagementType: "internship" | "employment";
  title: string;
  greetingName: string;
  deliveryEmail: string;
  education: string;
  issueDate: string;
  managerName: string;
  managerTitle: string;
  startDate: string;
  endDate: string | null;
  compensationType: "paid" | "unpaid";
  monthlyPaise: number;
  location: string;
  workingSchedule: string;
  leaveAllowance: string;
  notice: string;
  acceptanceHours: number;
  company: OfferCompany;
  paragraphs: OfferParagraph[];
};
export type OfferTermsInput = Omit<OfferTerms, "company"> & { company?: OfferCompany };
export type OfferSummary = {
  id: string;
  reference: string;
  employeeId: string;
  employeeName: string;
  title: string;
  engagementType: OfferTerms["engagementType"];
  issueDate: string;
  startDate: string;
  status: OfferStatus;
  revision: number;
  hasOriginal: boolean;
  hasSigned: boolean;
  createdAt: string;
  updatedAt: string;
};
type FileInfo = { sha256: string; bytes: number; at: string; by: string };
type ChecklistItem = { done: boolean; note: string; actor?: string; at?: string };
export type Offer = OfferSummary & {
  capabilities?:Record<string,boolean>;
  workEmail: string;
  terms: OfferTerms;
  defaultParagraphs: OfferParagraph[];
  notes: string;
  issued: (FileInfo & { templateVersion: number }) | null;
  original: FileInfo | null;
  signed: FileInfo | null;
  sentAt: string | null;
  acceptanceDueAt: string | null;
  acceptedAt: string | null;
  acceptedBy: string | null;
  acceptanceSha256: string | null;
  checklist: Record<ChecklistKey | "offerAcceptance", ChecklistItem>;
  history: { action: string; actor: string; at: string; key?: ChecklistKey; note?: string }[];
};
export type OfferList = {
  items: OfferSummary[];
  total: number;
  page: number;
  limit: number;
  counts: Record<OfferStatus, number>;
};

export type OfferAction =
  | { action: "approve" | "withdraw" | "decline" | "expire" }
  | { action: "send"; sentAt: string; acceptanceDueAt: string }
  | { action: "accept"; verified: true; acceptedAt: string };
export type OfferFileSource = "generated" | "original" | "signed";

export const offersPath = "/team/offers";
export const offerPath = (id: string) => `${offersPath}/${encodeURIComponent(id)}`;

export async function uploadSignedOffer(id: string, revision: number, file: File) {
  if (file.size > MAX_SIGNED_OFFER_BYTES) throw new Error("The signed PDF exceeds 2 MiB.");
  const response = await sessionFetch(`/api/v2${offerPath(id)}/signed?revision=${revision}`, {
    method: "PUT",
    headers: { "content-type": "application/pdf" },
    body: file,
  });
  await requireTeamSuccess(response);
  return response.json() as Promise<{ item: Offer }>;
}

export async function downloadOffer(id: string, source: OfferFileSource) {
  const path = source === "signed" ? "/signed" : `/pdf?source=${source}`;
  const response = await sessionFetch(`/api/v2${offerPath(id)}${path}`);
  await requireTeamSuccess(response);
  if (response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/pdf")
    throw new Error("The download did not contain a PDF.");

  const filename = /^attachment;\s*filename="([a-z0-9][a-z0-9_-]{0,95}\.pdf)"$/i
    .exec(response.headers.get("content-disposition") || "")?.[1] || `offer-${source}.pdf`;
  const url = URL.createObjectURL(await response.blob());
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}

export async function readOffer(id: string) {
  return (await teamRequest<{ item: Offer }>(offerPath(id))).item;
}

const indiaZone = "Asia/Kolkata";
export function indiaDate(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: indiaZone });
}

export function displayOfferDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

export function displayOfferTime(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: indiaZone, timeZoneName: "short",
  });
}
