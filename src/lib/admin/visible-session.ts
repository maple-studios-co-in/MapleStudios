/** Revalidate visible inboxes and discard their displayed data while hidden. */
export function watchVisibleSession(
  refresh: () => void,
  clear: () => void,
  doc: EventTarget & { readonly visibilityState: string } = document,
  win: EventTarget = window,
): () => void {
  const check = () => { if (doc.visibilityState === 'visible') refresh(); };
  const visibility = () => { if (doc.visibilityState === 'visible') refresh(); else clear(); };
  const timer = setInterval(check, 30_000);
  doc.addEventListener('visibilitychange', visibility);
  win.addEventListener('focus', check);
  return () => { clearInterval(timer); doc.removeEventListener('visibilitychange', visibility); win.removeEventListener('focus', check); };
}
