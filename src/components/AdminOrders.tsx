"use client";
import { useMemo, useState } from "react";
import type { Order } from "@/lib/types";
import { formatNgn } from "@/lib/data";
import ProductLogo from "./ProductLogo";

const PAGE=10;
export default function AdminOrders({orders,hasMore,ordersLimit}:{orders:Order[];hasMore:boolean;ordersLimit:number}){
  const [q,setQ]=useState(""); const [status,setStatus]=useState("all"); const [page,setPage]=useState(0);
  const statuses=["all",...new Set(orders.map(o=>o.status))];
  const filtered=useMemo(()=>orders.filter(o=>(status==="all"||o.status===status)&&(!q||`${o.id} ${o.customerName} ${o.email} ${o.items.map(i=>i.productName).join(" ")}`.toLowerCase().includes(q.toLowerCase()))),[orders,q,status]);
  const pages=Math.max(1,Math.ceil(filtered.length/PAGE)); const safe=Math.min(page,pages-1);
  const rows=filtered.slice(safe*PAGE,safe*PAGE+PAGE);
  const pill=(s:string)=>s==="delivered"?"border-success/30 bg-success/10 text-success":s==="failed"||s==="refunded"?"border-error/30 bg-error/10 text-error":"border-pending/30 bg-pending/10 text-pending";
  return <section className="card admin-section-card">
    <div className="admin-card-head"><div><h2>Recent orders</h2><p className="admin-help">Search the {orders.length} loaded orders, filter by status, {PAGE} per page.</p></div>
    <span className="badge badge-accent">{filtered.length} shown</span></div>
    <div className="admin-filterbar">
      <input className="input" value={q} onChange={e=>{setQ(e.target.value);setPage(0)}} placeholder="Search order ID, customer, email, product…" aria-label="Search orders"/>
      <select className="input" value={status} onChange={e=>{setStatus(e.target.value);setPage(0)}} aria-label="Filter by status">
        {statuses.map(s=><option key={s} value={s}>{s==="all"?"All statuses":s.replace(/_/g," ")}</option>)}
      </select>
    </div>
    {rows.length===0?<p className="admin-empty">No orders match. Clear the search or choose All statuses.</p>:<>
    <ul className="admin-order-list">
      {rows.map(o=><li key={o.id}>
        {o.items[0]&&<ProductLogo name={o.items[0].productName} logoUrl={o.items[0].logoUrl} size="sm" className="h-10 w-10 shrink-0 text-xs"/>}
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap justify-between gap-2"><b className="font-mono text-cream">{o.id}</b><b className="money text-cream">{formatNgn(o.totalNgn)}</b></p>
          <p className="mt-0.5 font-semibold text-cream">{o.items.map(i=>`${i.productName} ${i.variantLabel} ×${i.qty}`).join(", ")}</p>
          <p className="break-words text-[13px] text-muted">{o.customerName} · {o.email}</p>
          <p className="mt-1.5 flex flex-wrap gap-1.5"><span className={`badge ${pill(o.status)}`}>{o.status.replace(/_/g," ")}</span><span className="badge">{o.paymentMethod==="wallet"?"Wallet":"Paystack"}</span><span className="badge">{new Date(o.createdAt).toLocaleString("en-GB")}</span></p>
        </div></li>)}
    </ul>
    <div className="admin-pager"><button className="btn-ghost" disabled={safe===0} onClick={()=>setPage(safe-1)}>← Previous</button>
      <span>Page {safe+1} of {pages}</span>
      <button className="btn-ghost" disabled={safe>=pages-1} onClick={()=>setPage(safe+1)}>Next →</button></div></>}
    {hasMore&&<p className="mt-3"><a href={`/ds-control?view=orders&orders=${ordersLimit+25}`} className="btn-ghost">Load 25 older orders</a></p>}
  </section>;
}

export function AdminAudit({audit}:{audit:{id?:string|number;action:string;details?:string|null;created_at?:string|null}[]|null}){
  const [q,setQ]=useState("");
  if(audit===null) return <section className="card admin-section-card"><h2>Audit log</h2><p className="admin-help mt-2">Not set up yet — run <code className="font-mono font-bold text-cream">supabase/admin-audit.sql</code> once in Supabase. IP addresses are stored hashed, never raw.</p></section>;
  const rows=audit.filter(a=>!q||`${a.action} ${a.details??""}`.toLowerCase().includes(q.toLowerCase()));
  return <section className="card admin-section-card">
    <div className="admin-card-head"><div><h2>Recent admin activity</h2><p className="admin-help">Logins and dashboard changes, newest first.</p></div><span className="badge">{rows.length}</span></div>
    <input className="input mt-3" value={q} onChange={e=>setQ(e.target.value)} placeholder="Search action or detail…" aria-label="Search audit log"/>
    {rows.length===0?<p className="admin-empty">No matching activity yet.</p>:
    <ul className="admin-audit-list">{rows.map(a=><li key={String(a.id ?? a.action)}><span className="admin-audit-dot"/><div className="min-w-0 flex-1"><b className="font-mono text-cream">{a.action}</b>{a.details&&<p className="break-words text-muted">{a.details}</p>}</div><time>{a.created_at?new Date(a.created_at).toLocaleString("en-GB"):""}</time></li>)}</ul>}
  </section>;
}
