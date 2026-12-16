"use client";
import RecoverAccount from "./RecoverAccount";
import { canVisitAdmin } from "@/lib/admin/permissions";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Briefcase,
  ListTodo,
  Link2,
  CalendarCheck,
  CalendarClock,
  FileText,
  Film,
  Gauge,
  Handshake,
  History,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Mail,
  MessageCircle,
  Newspaper,
  Search,
  Send,
  Settings as SettingsIcon,
  Sparkles,
  Star,
  Tags,
  Type,
  UserPlus,
  UserSearch,
  Users,
  Wrench,
} from "lucide-react";

import { sessionFetch } from "@/lib/admin/session-client";
import { type StudioRole } from "@/lib/admin/access-policy";
import LogoMark from "@/components/common/LogoMark";
import Bell from "./notifications/Bell";
import { isContentHost } from "@/lib/content-host";

/** Individual sessions are held in HttpOnly cookies; each API checks current access. */
type AdminCtx = {
  /** the validated key, "" until sign-in */
  key: string;
  account: {id:string;email:string;name:string;role:StudioRole;permissions?:Record<string,string[]>} | null;
  /** fetch against an /api/admin/* route with the key attached */
  adminFetch: (input: string, init?: RequestInit) => Promise<Response>;
  signOut: () => void;
};

const Ctx = createContext<AdminCtx | null>(null);

export function useAdmin() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAdmin must be used inside <AdminShell>");
  return ctx;
}

type NavItem = { href: string; label: string; icon: typeof Gauge; exact?: boolean };

/** Grouped rail. Enquiries has one entry point; the legacy inbox route remains available. */
const NAV: { group: string; items: NavItem[] }[] = [
  {group:"Business",items:[{href:"/admin/clients",label:"Clients",icon:Handshake},{href:"/admin/projects",label:"Projects",icon:Briefcase},{href:"/admin/content",label:"Content",icon:CalendarClock},{href:"/admin/invites",label:"Invite requests",icon:Mail},{href:"/admin/drafts",label:"Client drafts",icon:FileText},{href:"/admin/company",label:"Company & templates",icon:SettingsIcon}]},
  {group:"Team",items:[{href:"/admin/my-workspace",label:"My workspace",icon:LayoutDashboard},{href:"/admin/connections",label:"My connections",icon:Link2},{href:"/admin/tasks",label:"Tasks",icon:ListTodo},{href:"/admin/team",label:"Team & attendance",icon:Users},{href:"/admin/careers",label:"Careers",icon:UserPlus},{href:"/admin/offers",label:"Offers & onboarding",icon:FileText},{href:"/admin/payroll",label:"Payroll",icon:FileText}]},
  {
    group: "Studio",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/admin/bookings", label: "Calls", icon: CalendarCheck },
      { href: "/admin/slots", label: "Availability", icon: CalendarClock },
    ],
  },
  {
    group: "Website",
    items: [
      { href: "/admin/dashboard", label: "Dashboard", icon: Gauge },
      { href: "/admin/portfolio", label: "Portfolio", icon: Briefcase },
      { href: "/admin/video", label: "Video", icon: Film },
      { href: "/admin/blog", label: "Blog", icon: FileText },
      { href: "/admin/services", label: "Services", icon: Wrench },
      { href: "/admin/categories", label: "Categories", icon: Tags },
      { href: "/admin/testimonials", label: "Testimonials", icon: MessageCircle },
      { href: "/admin/press", label: "Press", icon: Newspaper },
      { href: "/admin/recommendations", label: "Recommendations", icon: Star },
    ],
  },
  {
    group: "Audience",
    items: [
      { href: "/admin/contacts", label: "Enquiries", icon: Inbox },
      { href: "/admin/newsletter", label: "Newsletter", icon: Mail },
    ],
  },
  {
    group: "Growth",
    items: [
      { href: "/admin/whatsapp", label: "WhatsApp", icon: MessageCircle },
      { href: "/admin/leads", label: "Sales workspace", icon: UserSearch },
      { href: "/admin/campaigns", label: "Campaigns", icon: Send },
      { href: "/admin/templates", label: "Templates", icon: LayoutTemplate },
      { href: "/admin/outreach", label: "Outreach", icon: Handshake },
    ],
  },
  {
    group: "Site",
    items: [
      { href: "/admin/homepage", label: "Homepage", icon: Sparkles },
      { href: "/admin/site-copy", label: "Site Copy", icon: Type },
      { href: "/admin/seo", label: "SEO", icon: Search },
      { href: "/admin/media", label: "Media", icon: ImageIcon },
      { href: "/admin/audit", label: "Audit", icon: History },
      { href: "/admin/settings", label: "Settings", icon: SettingsIcon },
    ],
  },
];



// What the console holds at Maple Content's own address. The website refuses the rest there.
const PRODUCT_PAGES = ["/admin/content", "/admin/connections", "/admin/invites"];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const key = "";
  const [account,setAccount]=useState<AdminCtx["account"]>(null);
  const [email,setEmail]=useState("");
  const [recovering, setRecovering] = useState(false);
  const [signingIn,setSigningIn]=useState(false);
  const [draft, setDraft] = useState("");
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [product, setProduct] = useState(false);
  const nav = product ? NAV.map(section => ({ ...section, items: section.items.filter(item => PRODUCT_PAGES.includes(item.href)) })) : NAV;

  useEffect(() => {
    let alive=true;
    if(isContentHost(window.location.host)) setProduct(true);
    if(new URLSearchParams(window.location.search).get("forgot")==="1") setRecovering(true);
    sessionStorage.removeItem("maple-admin-key");
    void sessionFetch("/api/admin/session").then(async response=>{
      if(!alive) return;
      if(response.ok) { const data=await response.json(); setAccount(data.admin); setAuthed(true); }
    }).catch(()=>{if(alive)setError("Unable to check your session. Please retry.");}).finally(()=>{if(alive)setChecking(false);});
    return ()=>{alive=false;};
  }, [pathname]);
  useEffect(()=>setNavOpen(false),[pathname]);
  useEffect(()=>{if(account && !canVisitAdmin(account,"/admin") && pathname === "/admin")router.replace("/admin/my-workspace");},[account,pathname,router]);
  const signIn=async(e:React.FormEvent)=>{
    e.preventDefault(); if(signingIn) return;
    setSigningIn(true);setError(null);
    try {
      const response=await fetch("/api/admin/session",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password:draft})});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error || "Sign-in failed.");
      setAccount(data.admin);setAuthed(true);setDraft("");
    } catch(error) { setError(error instanceof Error?error.message:"Sign-in failed. Please retry."); }
    finally {setSigningIn(false);}
  };
  const signOut=useCallback(async()=>{
    const response=await sessionFetch("/api/admin/session",{method:"DELETE"});
    if(!response.ok) {setError("Could not sign out. Please retry.");return;}
    setAccount(null);setAuthed(false);
  },[]);
  const adminFetch=useCallback(async(input:string,init:RequestInit={})=>{
    const response=await sessionFetch(input,{...init,headers:{"content-type":"application/json",...init.headers}});
    if(response.status===401){setAccount(null);setAuthed(false);}
    return response;
  },[]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3e8d5]">
        <span className="font-sans-luxury text-[13px] uppercase tracking-[0.28em] text-[#741a14]/60">
          Checking session…
        </span>
      </div>
    );
  }

  if (!authed) {
    // At the product's address the form follows the landing page it is reached from.
    const eyebrow = product ? "font-sans text-[13px] text-[#5c5c57]" : "font-sans-luxury text-[10px] font-bold uppercase tracking-[0.22em] text-[#741a14]";
    const field = product ? "w-full rounded-[10px] border border-[#a8a8a2] bg-white px-4 py-3 font-sans text-[15px] text-[#191a18] outline-none focus:border-[#191a18]" : "";
    return (
      <div className={`flex min-h-screen items-center justify-center px-6 ${product ? "bg-[#faf9f6]" : "bg-[#11100e]"}`}>
        {recovering ? <RecoverAccount email={email} onEmail={setEmail} onBack={()=>{
          setRecovering(false);
          if(new URLSearchParams(window.location.search).get("forgot")==="1") router.replace(pathname);
        }}/> : <motion.form
          onSubmit={signIn}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className={product ? "w-full max-w-[400px]" : "w-full max-w-[400px] rounded-[14px] border border-[#d8c3a5]/30 bg-[#fff8ed] p-8 shadow-[0_30px_80px_rgba(0,0,0,0.45)]"}
        >
          <p className={eyebrow}>
            {product ? "By invitation" : "Authoring console"}
          </p>
          <h1 className={product ? "mt-2 font-sans text-[34px] font-medium leading-[1.08] tracking-[-0.045em] text-[#191a18]" : "mt-3 font-serif-luxury text-[32px] leading-none text-[#11100e]"}>
            {product ? "Sign in to Maple Content" : "Sign in to Maple"}
          </h1>
          <p className={product ? "mt-3 font-sans text-[15px] leading-[1.5] text-[#5c5c57]" : "mt-2 font-sans-luxury text-[13px] leading-[1.5] text-[#62554b]"}>
            {product ? <>Use the account you were invited with. No account? <Link href="/#waitlist" className="font-medium text-[#191a18] underline underline-offset-4">Request an invite</Link></> : "Use your individual Maple Studios account."}
          </p>
          <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username" aria-label="Work email" placeholder={product ? "you@studio.com" : "you@maplestudios.ai"} className={product ? `mt-7 ${field}` : "mt-6 w-full rounded border border-[#d8c3a5] bg-white px-4 py-3 text-[#11100e]"} />
          <input
            required
            autoComplete="current-password"
            type="password"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Password"
            aria-label="Password"
            autoFocus
            className={product ? `mt-3 ${field}` : "mt-6 w-full rounded-[7px] border border-[#d8c3a5] bg-white/70 px-4 py-3 font-sans-luxury text-[14px] text-[#11100e] outline-none focus:border-[#741a14]"}
          />
          {error ? (
            <p role="alert" className="mt-2 font-sans-luxury text-[12.5px] text-[#a3231b]">
              {error}
            </p>
          ) : null}
          <button
            disabled={signingIn}
            type="submit"
            className={product ? "mt-5 h-12 w-full cursor-pointer rounded-full bg-[#191a18] font-sans text-[16px] font-medium text-white transition-colors hover:bg-[#404139] disabled:opacity-60" : "mt-5 w-full cursor-pointer rounded-full bg-[#741a14] px-4 py-3 font-sans-luxury text-[12px] font-bold uppercase tracking-[0.18em] text-[#fff8ed] transition-opacity hover:opacity-90"}
          >
            {signingIn ? "Signing in…" : "Sign in"}
          </button>
          <button type="button" disabled={signingIn}
            onClick={()=>{setError(null);setDraft("");setRecovering(true);}}
            className={product ? "mt-2 block min-h-11 cursor-pointer font-sans text-sm font-medium text-[#191a18] underline-offset-4 hover:underline" : "mx-auto mt-2 block min-h-11 cursor-pointer font-sans-luxury text-sm font-semibold text-[#741a14] underline-offset-4 hover:underline"}>
            Forgot password?
          </button>
        </motion.form>}
      </div>
    );
  }

  return (
    <Ctx.Provider value={{ key, account, adminFetch, signOut }}>
      <div className="maple-workspace min-h-screen bg-background text-foreground">
        {/* ——— fixed rail ——— */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-[228px] flex-col overflow-y-auto border-r border-border bg-background transition-transform lg:bg-muted/30 duration-300 lg:translate-x-0 ${
            navOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <Link href="/admin" className="flex items-center gap-2 px-5 py-5">
            <LogoMark className="h-[20px] w-auto text-foreground" />
            <span className="font-sans text-[16px] font-semibold leading-none text-foreground">
              {product ? "Maple Content" : <>maple<span className="text-foreground">.</span>studios
              <span className="text-foreground">.</span></>}
            </span>
          </Link>

          <nav className="flex-1 px-2.5 pb-4">
            {nav.filter(section=>section.items.some(item=>canVisitAdmin(account,item.href))).map((section) => (
              <div key={section.group} className={product ? "" : "mb-4"}>
                {!product && <p className="px-3 pb-1.5 font-sans text-[11px] font-medium text-muted-foreground">
                  {section.group}
                </p>}
                <ul>
                  {section.items.filter(item =>
                    canVisitAdmin(account,item.href)
                  ).map((item) => {
                    const active = item.exact
                      ? pathname === item.href
                      : pathname === item.href || pathname.startsWith(`${item.href}/`);
                    const Icon = item.icon;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className={`relative flex items-center gap-2.5 rounded-[7px] px-3 py-[7px] font-sans text-[12.5px] transition-colors ${
                            active
                              ? "bg-accent text-accent-foreground font-medium"
                              : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                          }`}
                        >
                          {active ? (
                            <motion.span
                              layoutId="admin-rail-active"
                              className="absolute inset-y-2 left-0 w-px bg-foreground"
                            />
                          ) : null}
                          <Icon size={15} className="shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <p className="px-5 py-4 font-sans text-[11px] font-medium text-muted-foreground">
            {product ? "By invitation" : "Admin · v1.0"}
          </p>
        </aside>

        {/* scrim behind the rail on phones */}
        {navOpen ? (
          <button
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
            className="fixed inset-0 z-30 cursor-pointer bg-[#11100e]/50 lg:hidden"
          />
        ) : null}

        {/* ——— canvas ——— */}
        <div className="lg:pl-[228px]">
          <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-background/95 px-5 py-3 backdrop-blur-sm sm:px-8">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setNavOpen((v) => !v)}
                aria-label="Toggle navigation"
                aria-expanded={navOpen}
                className="inline-flex min-h-10 cursor-pointer items-center rounded-[6px] border border-border px-3 py-1 font-sans text-[11px] font-bold uppercase tracking-[0.12em] text-foreground lg:hidden"
              >
                Menu
              </button>
              <span className="font-sans text-[12px] font-medium text-muted-foreground max-sm:hidden">
                {account?.name} · {account?.role}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Bell />
              <Link
                href="/"
                className="whitespace-nowrap rounded-md border border-border px-3 py-1.5 font-sans text-[12px] font-medium text-foreground transition-colors hover:bg-accent max-lg:inline-flex max-lg:min-h-10 max-lg:items-center"
              >
                View site
              </Link>
              <button
                onClick={signOut}
                className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3 py-1.5 font-sans text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 max-lg:min-h-10"
              >
                <LogOut size={12} />
                Sign out
              </button>
            </div>
          </header>

          {/* A board is read from left to right, so task and project pages may use a wide screen. */}
          <main className={`mx-auto px-5 pb-24 pt-7 sm:px-8 ${/^\/admin\/(tasks$|projects\/|careers$|applications$)/.test(pathname ?? "") ? "max-w-[1680px]" : "max-w-[1240px]"}`}>
            {error ? <p role="alert" className="mb-4 text-red-800">{error}</p> : null}
            {canVisitAdmin(account,pathname) ? children : <p role="alert">Your account does not have read permission for this area. Ask an Owner to update your assigned roles.</p>}
          </main>
        </div>
      </div>
    </Ctx.Provider>
  );
}

/* ————— small shared pieces every admin screen uses ————— */

export function StatCard({
  label,
  value,
  hint,
  tone = "cream",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "cream" | "maroon";
}) {
  const maroon = tone === "maroon";
  return (
    <div
      className={`rounded-[12px] border p-5 ${
        maroon
          ? "border-[#741a14] bg-[#741a14] text-[#fff8ed]"
          : "border-[#d8c3a5]/45 bg-[#fff8ed] text-[#11100e]"
      }`}
    >
      <p
        className={`font-sans-luxury text-[10px] font-bold uppercase tracking-[0.16em] ${
          maroon ? "text-[#fff8ed]/70" : "text-[#8b8178]"
        }`}
      >
        {label}
      </p>
      <p
        className={`mt-2 font-serif-luxury text-[34px] leading-none ${
          maroon ? "text-[#fff8ed]" : "text-[#741a14]"
        }`}
      >
        {value}
      </p>
      {hint ? (
        <p
          className={`mt-2 font-sans-luxury text-[12px] leading-[1.45] ${
            maroon ? "text-[#fff8ed]/75" : "text-[#8b8178]"
          }`}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function PageHeading({
  title,
  sub,
  action,
}: {
  title: string;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-serif-luxury text-[clamp(26px,3.2vw,34px)] leading-none text-[#11100e]">
          {title}
        </h1>
        {sub ? (
          <p className="mt-2 max-w-[640px] font-sans-luxury text-[12.5px] leading-[1.55] text-[#8b8178]">
            {sub}
          </p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[12px] border border-dashed border-[#741a14]/25 bg-[#fff8ed]/60 px-6 py-14 text-center">
      <p className="font-sans-luxury text-[13.5px] text-[#8b8178]">{children}</p>
    </div>
  );
}

/** "3 minutes ago" / "2 days ago" — the dashboard shows relative time
    everywhere, with the absolute stamp on hover via `title`. */
export function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? "" : "s"} ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString();
}
