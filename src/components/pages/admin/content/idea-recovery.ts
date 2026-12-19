export function needsFreshEvidence(error?: string): boolean {
  return (
    typeof error === "string" &&
    error.startsWith("This topic needs fresh verified evidence")
  );
}

export function canInlineRetryDraft(job?: {
  state: string;
  error?: string;
}): boolean {
  if (!job) return false;
  if (job.state === "generated") return true;
  return job.state === "failed" && !needsFreshEvidence(job.error);
}

export function dailyBatchNotice(result: {
  queued?: boolean;
  state?: string;
}): string {
  if (result.queued) return "Today’s suggestion batch is queued.";
  if (result.state === "failed") {
    return "Today’s suggestion batch stopped earlier. Retry it in Generation history below.";
  }
  if (
    ["queued", "running", "generated", "applying"].includes(result.state ?? "")
  ) {
    return "Today’s suggestion batch is already in progress.";
  }
  return "Today’s suggestion batch already ran. Check Discover for current topics, or review Generation history below.";
}
