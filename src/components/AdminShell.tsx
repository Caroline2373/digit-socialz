"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { LogoLockup } from "./LogoMark";
import { AdminLogoutButton } from "./AdminClient";
import { BagIcon, BoltIcon, ChatIcon, GridIcon, HeadsetIcon, HomeIcon, MoreIcon, PackageIcon, ReceiptIcon, SearchIcon, ShieldIcon, SlidersIcon, SparklesIcon, UserIcon, WalletIcon, XIcon } from "./icons";

export type AdminView = "overview"|"products"|"stock"|"orders"|"wallet"|"vtu"|"boost"|"sms"|"support"|"telegram"|"settings"|"audit";
const VIEWS: {id:AdminView;label:string;desc:string;group:string;Icon:any}[] = [
  {id:"overview",label:"Overview",desc:"Sales, stock and store health at a glance.",group:"Store",Icon:HomeIcon},
  {id:"products",label:"Products",desc:"Catalogue, plans and prices customers see.",group:"Store",Icon:BagIcon},
  {id:"stock",label:"Stock",desc:"Accounts ready for automatic delivery.",group:"Store",Icon:PackageIcon},
  {id:"orders",label:"Orders",desc:"Every purchase, payment and delivery status.",group:"Store",Icon:ReceiptIcon},
  {id:"wallet",label:"Wallet",desc:"Customer balances you are holding — owed to them, not revenue.",group:"Money & services",Icon:WalletIcon},
  {id:"vtu",label:"Data & airtime",desc:"Provider float, plans, prices and transactions.",group:"Money & services",Icon:PhoneIconSafe},
  {id:"boost",label:"Boost / SMM",desc:"Social boosting services, pricing and provider balance.",group:"Money & services",Icon:SparklesIcon},
  {id:"sms",label:"SMS verification",desc:"Verification numbers, catalog, pricing and provider wallet.",group:"Money & services",Icon:ChatIcon},
  {id:"support",label:"Support",desc:"Agents, tickets, routing and workload.",group:"People",Icon:HeadsetIcon},
  {id:"telegram",label:"Telegram bot",desc:"Run the dashboard from your admin bot.",group:"System",Icon:ChatIcon},
  {id:"settings",label:"Settings & security",desc:"Login protection and dashboard controls.",group:"System",Icon:SlidersIcon},
  {id:"audit",label:"Audit log",desc:"Record of admin logins and changes.",group:"System",Icon:ShieldIcon},
];
function PhoneIconSafe(props:any){ return <BoltIcon {...props}/>; }
const LEGACY: Record<string,AdminView> = {"admin-wallet":"wallet","admin-overview":"overview","admin-products":"products","admin-stock":"stock","admin-orders":"orders","admin-vtu":"vtu","admin-smm":"boost","admin-sms":"sms","admin-sellers":"overview","admin-support":"support","admin-telegram":"telegram","admin-settings":"settings","admin-security":"audit"};
const PRIMARY: AdminView[] = ["overview","products","orders","boost"];

export default function AdminShell({ sections }: { sections: Record<AdminView, ReactNode> }) {
  const [view, setView] = useState<AdminView>("overview");
  const [more, setMore] = useState(false);
  const [jump, setJump] = useState("");
  const current = VIEWS.find(v=>v.id===view)!;
  const go = useCallback((id:AdminView, push=true) => {
    setView(id); setMore(false); setJump("");
    if (push) history.pushState(null,"",`?view=${id}`);
    window.scrollTo({top:0,behavior:"auto"});
  },[]);
  useEffect(()=>{
    const read=()=>{
      const q=new URLSearchParams(location.search).get("view") as AdminView|null;
      const h=LEGACY[location.hash.slice(1)];
      if(q && VIEWS.some(v=>v.id===q)) setView(q); else if(h) setView(h);
    };
    read(); addEventListener("popstate",read); return ()=>removeEventListener("popstate",read);
  },[]);
  const jumpResults = useMemo(()=> jump.trim()? VIEWS.filter(v=>v.label.toLowerCase().includes(jump.toLowerCase())):[],[jump]);
  const groups = [...new Set(VIEWS.map(v=>v.group))];
  return (
    <div className="admin-shell admin-app"
      onClick={(e)=>{ const t=(e.target as HTMLElement).closest<HTMLElement>("[data-admin-go]"); if(t) go(t.dataset.adminGo as AdminView); }}>
      <aside className="admin-sidebar" aria-label="Admin navigation">
        <div className="admin-brand"><LogoLockup className="h-12 w-auto"/><span>ADMIN · SMS v13</span></div>
        <p className="admin-side-note">Control centre<br/><small>Standalone · owner only</small></p>
        <nav>
          {groups.map(g=>(
            <div key={g} className="admin-nav-group"><p>{g}</p>
              {VIEWS.filter(v=>v.group===g).map(({id,label,Icon})=>(
                <button key={id} onClick={()=>go(id)} aria-current={view===id?"page":undefined} className={view===id?"is-active":""}>
                  <Icon className="h-[18px] w-[18px]"/><span>{label}</span>{view===id&&<i/>}
                </button>))}
            </div>))}
        </nav>
        <div className="admin-side-foot"><span className="admin-live-dot"/> Dashboard live<AdminLogoutButton/></div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-mobile-brand"><LogoLockup className="h-11 w-auto"/><span>ADMIN · SMS v13</span></div>
          <div className="admin-crumb"><span>Digit Socialz</span><b>/</b><strong>{current.label}</strong></div>
          <div className="admin-jump">
            <SearchIcon className="h-4 w-4"/>
            <input value={jump} onChange={e=>setJump(e.target.value)} placeholder="Jump to section…" aria-label="Jump to admin section"/>
            {jumpResults.length>0 && <div className="admin-jump-results">{jumpResults.map(v=><button key={v.id} onClick={()=>go(v.id)}>{v.label}<small>{v.desc}</small></button>)}</div>}
          </div>
          <div className="admin-top-logout"><AdminLogoutButton/></div>
        </header>

        <div className="admin-view-head">
          <div><p className="eyebrow">{current.group}</p><h1>{current.label}</h1><p>{current.desc}</p></div>
          <span className="admin-view-badge"><span className="admin-live-dot"/> Live</span>
        </div>

        <main key={view} className="admin-view">{sections[view]}</main>
        <footer className="admin-foot">Digit Socialz admin · Changes apply immediately unless a section says otherwise.</footer>
      </div>

      <nav className="admin-bottom-nav" aria-label="Admin quick navigation">
        {PRIMARY.map(id=>{const v=VIEWS.find(x=>x.id===id)!;const Icon=v.Icon;return(
          <button key={id} onClick={()=>go(id)} aria-current={view===id?"page":undefined} className={view===id?"is-active":""}><Icon className="h-5 w-5"/><span>{id==="boost"?"Boost":v.label}</span></button>)})}
        <button onClick={()=>setMore(true)} className={!PRIMARY.includes(view)?"is-active":""}><MoreIcon className="h-5 w-5"/><span>More</span></button>
      </nav>

      {more && <div className="admin-sheet-wrap" role="dialog" aria-modal="true" aria-label="All admin sections">
        <button className="admin-sheet-backdrop" aria-label="Close menu" onClick={()=>setMore(false)}/>
        <div className="admin-sheet">
          <div className="admin-sheet-head"><div><h2>All sections</h2><p>Tap one — only that section opens.</p></div>
          <button onClick={()=>setMore(false)} aria-label="Close"><XIcon className="h-5 w-5"/></button></div>
          <div className="admin-sheet-grid">
            {VIEWS.map(({id,label,desc,Icon})=><button key={id} onClick={()=>go(id)} className={view===id?"is-active":""}><Icon className="h-5 w-5"/><span>{label}</span><small>{desc}</small></button>)}
          </div>
        </div>
      </div>}
    </div>
  );
}
