"use client";

import { useEffect, useState } from "react";

/** On a phone the form is a long scroll away, so a button stays within reach between the first one and the form. */
export default function ApplyBar({ role }: { role: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const top = document.getElementById("apply-top"), form = document.getElementById("apply");
    if (!top || !form) return;
    const seen = new Map<Element, boolean>([[top, true], [form, false]]);
    const watch = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target, e.isIntersecting || (e.target === form && e.boundingClientRect.top < 0));
      setShown(![...seen.values()].some(Boolean));
    });
    watch.observe(top);
    watch.observe(form);
    return () => watch.disconnect();
  }, []);
  return (
    <div inert={!shown} className={`fixed inset-x-0 bottom-0 z-30 border-t border-[#2a1a1b]/10 bg-white px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 transition-transform duration-200 motion-reduce:transition-none sm:hidden ${shown ? "" : "translate-y-full"}`}>
      <a href="#apply" className="flex min-h-13 items-center justify-center rounded-full bg-[#741a14] text-lg font-semibold text-white"><span className="sr-only">{role}: </span>Apply for this role</a>
    </div>
  );
}
