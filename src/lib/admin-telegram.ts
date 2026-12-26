import { formatNgn } from "./data";
import { addStock, adminStats, createProduct, deleteProduct, fulfillOrder, getOrder, listOrders, listProducts, removeUnsoldStock, setOrderStatus, stockByVariant, updateProduct } from "./store";
import { creditWallet, formatKobo, getAdminWalletTotals, getWalletTransactionByReference } from "./wallet";
import { adminSavePlan, adminSaveSettings, catalogueApply, cataloguePreview, clubkonnectConfigured, getVtuCatalog, listVtuTxns, providerFloatKobo, resolvePendingVtu, vtyieldApply, vtyieldConfigured, vtyieldFloatKobo, vtyieldPreview } from "./vtu";
import { addMessage, adminUnlinkTelegram, agentWorkloads, assignTicket, createAgent, escalateTicket, forceLogoutAgent, getTicket, listAgents, listMessages, listTickets, resetAgentPassword, setAgentActive, setTicketStatus } from "./support";
import { adminReviewStore, adminSetStoreStatus, applicationMissing, getStoreById, listAllStores, listSellerOrders, listSellerProducts, maskAccountNumber, updateStore, type SellerStore } from "./seller-stores";
import { listAdminAudit, logAdminAuditEvent } from "./admin-audit";
import { smmStatus, listSmmServices, listSmmOrders, smmProviderBalance, maskSmmLink, adminSaveSmmSettings, smmBalanceDisplay } from "./smm";
import { isTotpConfigured } from "./totp";
import { getSections, saveSections, SECTION_KEYS, SECTION_LABELS, type SectionKey } from "./sections";
import type { AdminButton } from "./admin-telegram-core";
export * from "./admin-telegram-core";

export type BotView = { text: string; buttons: AdminButton[][] };
const when = (iso?: string | null) => iso ? new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",hour12:true}).format(new Date(iso)) : "—";
const maskPhone=(p:string)=>p?`••••${p.replace(/\D/g,"").slice(-4)}`:"—";
const settled=async<T,>(p:Promise<T>,f:T):Promise<T>=>p.catch(()=>f);
const btn=(text:string,callback_data:string):AdminButton=>({text:text.slice(0,60),callback_data:callback_data.slice(0,64)});
const nav=(back="view:dashboard",label="🏠 Home"):AdminButton[]=>[btn("⬅️ Back",back),btn(label,"view:dashboard")];
const pageBtns=(base:string,page:number,total:number,per=6):AdminButton[]=>{
  const pages=Math.max(1,Math.ceil(total/per)); const row:AdminButton[]=[];
  if(page>0)row.push(btn("⬅️ Prev",`${base}:${page-1}`));
  row.push(btn(`Page ${page+1}/${pages}`,`${base}:${page}`));
  if(page<pages-1)row.push(btn("Next ➡️",`${base}:${page+1}`));
  return row;
};
const head=(t:string)=>`🟠 ${t}\n────────────`;
export const parseMoney=(s:string)=>{const n=Number(String(s).replace(/[₦,\s]/g,""));return Number.isFinite(n)&&n>=0?Math.round(n):null;};

export async function adminDashboardText(_origin=""):Promise<BotView>{
  const [stats,wallet,stores,tickets,ck,vy,vtu,products,stock]=await Promise.all([
    settled(adminStats(),null),settled(getAdminWalletTotals(),null),settled(listAllStores(),[] as any[]),
    settled(listTickets({limit:100}),{tickets:[],setupPending:true} as any),settled(providerFloatKobo(),null),
    settled(vtyieldFloatKobo(),null),settled(listVtuTxns(undefined,20),{txns:[],setupPending:true} as any),
    settled(listProducts({includeInactive:true}),[]),settled(stockByVariant(),{} as Record<string,number>)]);
  const pending=stores.filter((s:any)=>s.status==="pending");
  const open=tickets.tickets.filter((t:any)=>t.status!=="resolved");
  const low=products.flatMap(p=>p.variants.filter(v=>p.active&&v.active).map(v=>stock[v.id]??0)).filter(n=>n<=3).length;
  const bad=vtu.txns.filter((t:any)=>["refunded","failed","pending_review"].includes(t.status)).length;
  return {text:[head("Digit Socialz Admin — Dashboard"),"",
    `💰 Revenue\n${stats?formatNgn(stats.revenueNgn):"Unavailable"}`,"",
    `🧾 Orders\n${stats?`${stats.totalOrders} total · ${stats.deliveredOrders} delivered`:"Unavailable"}`,"",
    `👛 Wallet owed to customers\n${wallet&&!wallet.setupPending?`${formatKobo(wallet.totalBalanceKobo)} · ${wallet.walletCount} wallets`:"Setup pending"}`,"",
    `🛍️ Products\n${stats?`${stats.activeProducts}/${stats.totalProducts} live · ${stats.availableStock} stock available`:"Unavailable"}`,
    low?`⚠️ ${low} live plan(s) low/out of stock`:"✅ No low-stock plans","",
    `🏪 Sellers\n${stores.filter((s:any)=>s.status==="active").length} open · ${pending.length} pending`,"",
    `🎧 Support\n${open.length} open · ${open.filter((t:any)=>t.escalated).length} escalated`,"",
    `📶 Data & airtime float\nClubKonnect: ${ck===null?(clubkonnectConfigured()?"check failed":"not set up"):formatKobo(ck)}\nVtyield: ${vy===null?(vtyieldConfigured()?"check failed":"not set up"):formatKobo(vy)}`,
    bad?`⚠️ ${bad} recent VTU item(s) need attention`:"✅ Recent VTU: no failures","",
    "Tap a section below. Everything here mirrors the admin dashboard."].join("\n"),
  buttons:[
    [btn("🛍️ Products","view:products"),btn("📦 Stock","view:stock")],
    [btn("🧾 Orders","view:orders"),btn("👛 Wallet","view:wallet")],
    [btn(`🏪 Sellers${pending.length?` (${pending.length})`:""}`,"view:sellers"),btn("📶 Data & airtime","view:vtu")],
    [btn("🎧 Support","view:support"),btn("🚀 Boost","view:boost")],
    [btn("⚙️ Settings","view:settings"),btn("🧩 Website sections","view:sections")],
  ]};
}

export async function adminProductsText(page=0,query=""):Promise<BotView>{
  const [all,stock]=await Promise.all([settled(listProducts({includeInactive:true}),[]),settled(stockByVariant(),{} as Record<string,number>)]);
  const q=query.toLowerCase(); const list=q?all.filter(p=>`${p.name} ${p.category} ${p.slug}`.toLowerCase().includes(q)):all;
  const per=6,p=Math.min(page,Math.max(0,Math.ceil(list.length/per)-1)),shown=list.slice(p*per,p*per+per);
  return {text:[head("Products"),"",q?`Search: “${query}” · ${list.length} found`:`${list.length} product(s). Tap one to manage it.`,"",
    ...(shown.length?shown.flatMap((prod,i)=>[`${p*per+i+1}. ${prod.active?"🟢":"⚪"} ${prod.name}${prod.featured?" ⭐":""}`,`${prod.category} · ${prod.variants.length} plan(s) · stock ${prod.variants.reduce((a,v)=>a+(stock[v.id]??0),0)}`,""]):["No products found.",""])].join("\n"),
  buttons:[...shown.map(prod=>[btn(`${prod.active?"🟢":"⚪"} ${prod.name}`,`product:${prod.slug}`)]),
    pageBtns("products",p,list.length,per),
    [btn("➕ New product","flow:product-create"),btn("🔎 Search","flow:product-search")],nav()]};
}

export async function adminProductDetailText(slug:string):Promise<BotView>{
  const [all,stock]=await Promise.all([listProducts({includeInactive:true}),stockByVariant()]);
  const p=all.find(x=>x.slug===slug);
  if(!p)return{text:"Product not found.",buttons:[nav("view:products")]};
  return {text:[head(p.name),"",`Status: ${p.active?"🟢 Live":"⚪ Hidden"}${p.featured?" · ⭐ Featured":""}`,`Category: ${p.category}`,`Slug: ${p.slug}`,"",
    p.tagline,"",`Warranty: ${p.warrantyDays} days`,`Delivery: ${p.deliveryNote}`,p.badge?`Badge: ${p.badge}`:"","",
    "Plans:","",...p.variants.flatMap((v,i)=>[`${i+1}. ${v.active?"🟢":"⚪"} ${v.label}`,`${formatNgn(v.priceNgn)}${v.compareAtNgn?` · was ${formatNgn(v.compareAtNgn)}`:""} · ${v.durationDays} days · stock ${stock[v.id]??0}`,""])].filter(Boolean).join("\n"),
  buttons:[
    ...p.variants.map(v=>[btn(`📋 ${v.label} · ${formatNgn(v.priceNgn)} · stock ${stock[v.id]??0}`,`variant:${p.slug}|${v.id}`)]),
    [btn("➕ Add plan",`flow:variant-add|${p.slug}`),btn("✏️ Edit product",`product-edit:${p.slug}`)],
    [btn(p.active?"🙈 Hide product":"👀 Show product",`act:product-toggle|${p.slug}`),btn(p.featured?"☆ Unfeature":"⭐ Feature",`act:product-feature|${p.slug}`)],
    [btn("🗑️ Delete product",`act:product-delete|${p.slug}`)],nav("view:products")]};
}

export async function adminProductEditText(slug:string):Promise<BotView>{
  const p=(await listProducts({includeInactive:true})).find(x=>x.slug===slug);
  if(!p)return{text:"Product not found.",buttons:[nav("view:products")]};
  const fields:[string,string][]=[["Name","name"],["Category","category"],["Tagline","tagline"],["Description","description"],["Warranty days","warrantyDays"],["Delivery note","deliveryNote"],["Badge","badge"],["Features (one per line)","features"]];
  return{text:[head(`Edit ${p.name}`),"","Tap a field, type the new value, then confirm.",""].join("\n"),
  buttons:[...fields.map(([l,f])=>[btn(`✏️ ${l}`,`flow:product-field|${slug}|${f}`)]),nav(`product:${slug}`)]};
}

export async function adminVariantText(slug:string,variantId:string):Promise<BotView>{
  const [all,stock]=await Promise.all([listProducts({includeInactive:true}),stockByVariant()]);
  const p=all.find(x=>x.slug===slug); const v=p?.variants.find(x=>x.id===variantId);
  if(!p||!v)return{text:"Plan not found.",buttons:[nav("view:products")]};
  return{text:[head(`${p.name} — ${v.label}`),"",`Status: ${v.active?"🟢 Live":"⚪ Hidden"}`,`Price: ${formatNgn(v.priceNgn)}`,
    v.compareAtNgn?`Compare-at: ${formatNgn(v.compareAtNgn)}`:"Compare-at: none",`Duration: ${v.durationDays} days`,`Stock available: ${stock[v.id]??0}`,"",
    "Add stock here in Telegram: authenticator check first, then paste one account per line. Your paste message is deleted and credentials are never echoed or logged."].join("\n"),
  buttons:[
    [btn("➕ Add stock",`stock-add:${slug}|${v.id}`),btn("➖ Remove unsold stock",`flow:stock-remove|${slug}|${v.id}`)],
    [btn("✏️ Price",`flow:variant-field|${slug}|${v.id}|priceNgn`),btn("✏️ Compare-at",`flow:variant-field|${slug}|${v.id}|compareAtNgn`)],
    [btn("✏️ Label",`flow:variant-field|${slug}|${v.id}|label`),btn("✏️ Duration days",`flow:variant-field|${slug}|${v.id}|durationDays`)],
    [btn(v.active?"🙈 Hide plan":"👀 Show plan",`act:variant-toggle|${slug}|${v.id}`),btn("🗑️ Delete plan",`act:variant-delete|${slug}|${v.id}`)],
    nav(`product:${slug}`)]};
}

export async function adminStockText(page=0):Promise<BotView>{
  const [products,stock]=await Promise.all([settled(listProducts({includeInactive:true}),[]),settled(stockByVariant(),{} as Record<string,number>)]);
  const rows=products.flatMap(p=>p.variants.map(v=>({p,v,count:stock[v.id]??0}))).sort((a,b)=>a.count-b.count);
  const per=8,p=Math.min(page,Math.max(0,Math.ceil(rows.length/per)-1)),shown=rows.slice(p*per,p*per+per);
  return{text:[head("Stock"),"",`${rows.filter(r=>r.count===0).length} out · ${rows.filter(r=>r.count>0&&r.count<=3).length} low · ${rows.reduce((a,r)=>a+r.count,0)} available total`,"",
    "Tap a plan to add/remove stock.","",
    ...shown.flatMap((r,i)=>[`${p*per+i+1}. ${r.count===0?"🔴":r.count<=3?"🟡":"🟢"} ${r.p.name} ${r.v.label}`,`Stock: ${r.count} · ${formatNgn(r.v.priceNgn)}${r.p.active&&r.v.active?"":" · hidden"}`,""])].join("\n"),
  buttons:[...shown.map(r=>[btn(`${r.count===0?"🔴":r.count<=3?"🟡":"🟢"} ${r.p.name} ${r.v.label} (${r.count})`,`variant:${r.p.slug}|${r.v.id}`)]),
    pageBtns("stock",p,rows.length,per),nav()]};
}

export async function adminOrdersText(page=0,query=""):Promise<BotView>{
  const all=await settled(listOrders({limit:200}),[]);
  const q=query.toLowerCase(); const list=q?all.filter(o=>`${o.id} ${o.email} ${o.customerName} ${o.status}`.toLowerCase().includes(q)):all;
  const per=6,p=Math.min(page,Math.max(0,Math.ceil(list.length/per)-1)),shown=list.slice(p*per,p*per+per);
  return{text:[head("Orders"),"",q?`Search: “${query}” · ${list.length} found`:`${list.length} recent order(s). Tap one for actions.`,"",
    ...(shown.length?shown.flatMap((o,i)=>[`${p*per+i+1}. ${o.id} · ${formatNgn(o.totalNgn)}`,`${o.items.map(x=>`${x.productName} ${x.variantLabel} ×${x.qty}`).join(", ")}`,`${o.status.replace(/_/g," ")} · ${o.paymentMethod==="wallet"?"Wallet":"Paystack"} · ${when(o.createdAt)}`,""]):["No orders found.",""])].join("\n"),
  buttons:[...shown.map(o=>[btn(`${o.id} · ${formatNgn(o.totalNgn)} · ${o.status}`,`order:${o.id}`)]),
    pageBtns("orders",p,list.length,per),[btn("🔎 Search orders","flow:order-search")],nav()]};
}

export async function adminOrderDetailText(id:string):Promise<BotView>{
  const o=await getOrder(id).catch(()=>undefined);
  if(!o)return{text:"Order not found.",buttons:[nav("view:orders")]};
  return{text:[head(`Order ${o.id}`),"",`Status: ${o.status.replace(/_/g," ")}`,`Total: ${formatNgn(o.totalNgn)}`,`Paid via: ${o.paymentMethod==="wallet"?"Wallet":"Paystack"}`,
    `Customer: ${o.customerName}`,`Email: ${o.email}`,`WhatsApp: ${maskPhone(o.whatsapp)}`,`Placed: ${when(o.createdAt)}`,o.paidAt?`Paid: ${when(o.paidAt)}`:"","",
    "Items:","",...o.items.flatMap(i=>[`• ${i.productName} ${i.variantLabel} ×${i.qty}`,`  ${formatNgn(i.unitPriceNgn)} each`,""]),
    "Delivery credentials are never shown here."].filter(Boolean).join("\n"),
  buttons:[
    ...(o.status==="paid"?[[btn("🚚 Fulfil / deliver now",`act:order-fulfil|${o.id}`)]]:[]),
    ...(["paid","delivered"].includes(o.status)?[[btn("↩️ Refund to wallet",`act:order-refund|${o.id}`)]]:[]),
    ...(o.status==="pending_payment"?[[btn("✖️ Mark failed",`act:order-fail|${o.id}`)]]:[]),
    nav("view:orders")]};
}

export async function adminWalletText():Promise<BotView>{
  const w=await settled(getAdminWalletTotals(),null);
  return{text:[head("Wallet"),"",w&&!w.setupPending?`Owed to customers: ${formatKobo(w.totalBalanceKobo)}\n\nWallets: ${w.walletCount}\n\nThis is customer store credit, not revenue. Refunds are done from an order (Orders → tap order → Refund to wallet).`:"Wallet setup pending."].join("\n"),
  buttons:[[btn("🧾 Orders / refunds","view:orders")],nav()]};
}

const sellerLine=(s:SellerStore&{productCount?:number})=>`${s.status==="pending"?"🟡":s.status==="active"?"🟢":s.status==="suspended"?"🔴":"⚪"} ${s.name}\n${s.slug}.digitsocialz.com.ng\n${s.category||"No category"} · ${s.plan} · ${s.productCount??0} products · ${when(s.applicationSubmittedAt||s.createdAt)}`;
export async function adminSellersText(page=0):Promise<BotView>{
  const stores=await settled(listAllStores(),[] as any[]);
  const sorted=[...stores.filter((s:any)=>s.status==="pending"),...stores.filter((s:any)=>s.status!=="pending")];
  const per=6,p=Math.min(page,Math.max(0,Math.ceil(sorted.length/per)-1)),shown=sorted.slice(p*per,p*per+per);
  return{text:[head("Seller stores"),"",stores.length?`${stores.filter((s:any)=>s.status==="pending").length} pending · ${stores.length} total. Tap to review/manage.`:"No seller applications yet.","",
    ...shown.flatMap((s:any,i)=>[`${p*per+i+1}. ${sellerLine(s)}`,""])].join("\n"),
  buttons:[...shown.map((s:any)=>[btn(`${s.status==="pending"?"Review":"View"}: ${s.name}`,`seller:${s.id}`)]),pageBtns("sellers",p,sorted.length,per),nav()]};
}
export async function adminSellerDetailText(id:string):Promise<BotView&{store:SellerStore|null}>{
  const store=await settled(getStoreById(id),null);
  if(!store)return{text:"Store not found.",buttons:[nav("view:sellers")],store:null};
  const [products,orders]=await Promise.all([settled(listSellerProducts(store.id),[]),settled(listSellerOrders(store.id),[])]);
  const missing=applicationMissing(store);
  const buttons:AdminButton[][]=[];
  if(store.status==="pending")buttons.push([btn("✅ Approve store",`act:seller-approve|${store.id}`),btn("✖️ Reject…",`flow:seller-reject|${store.id}`)]);
  if(store.status==="active")buttons.push([btn("⏸️ Suspend store",`act:seller-suspend|${store.id}`)]);
  if(store.status==="suspended")buttons.push([btn("▶️ Reactivate store",`act:seller-reactivate|${store.id}`)]);
  buttons.push([btn("🏦 Reveal full bank",`act:seller-bank|${store.id}`),btn("💳 Paystack subaccount",`flow:seller-subaccount|${store.id}`)]);
  buttons.push(nav("view:sellers"));
  return{store,buttons,text:[head(store.name),"",`Link: ${store.slug}.digitsocialz.com.ng`,`Status: ${store.status}${store.rejectionReason?` — ${store.rejectionReason}`:""}`,"",
    `Seller: ${store.fullName||"—"}`,`Email: ${store.ownerEmail}`,`Phone: ${maskPhone(store.phone)} · Orders WhatsApp: ${maskPhone(store.whatsapp)}`,"",
    `Category: ${store.category||"—"} · Plan: ${store.effectivePlan}`,`Payout bank: ${store.bankName||"—"} · ${store.bankAccountName||"—"} · ${maskAccountNumber(store.bankAccountNumber)||"—"}`,
    `Paystack subaccount: ${store.paystackSubaccount?"set":"not set"}`,"",`About: ${store.description.slice(0,400)||"—"}`,"",`Samples: ${store.sampleInfo.slice(0,400)||"—"}`,"",
    products.length?`Products (${products.length}):\n\n${products.slice(0,10).map(p=>`• ${p.name} — ${formatKobo(p.priceKobo)}${p.active?"":" (hidden)"}`).join("\n\n")}`:"Products: none yet","",
    `Seller orders: ${orders.length}`,missing.length?`Missing before approval: ${missing.join(", ")}`:""].filter(Boolean).join("\n")};
}

export async function adminVtuText(page=0,query=""):Promise<BotView>{
  const [cat,ck,vy,list]=await Promise.all([settled(getVtuCatalog(),{plans:[],settings:null,setupPending:true} as any),settled(providerFloatKobo(),null),settled(vtyieldFloatKobo(),null),settled(listVtuTxns(undefined,10),{txns:[],setupPending:true} as any)]);
  const q=query.toLowerCase(); const plans=q?cat.plans.filter((p:any)=>`${p.providerLabel} ${p.name} ${p.service}`.toLowerCase().includes(q)):cat.plans;
  const per=6,p=Math.min(page,Math.max(0,Math.ceil(plans.length/per)-1)),shown=plans.slice(p*per,p*per+per);
  const s=cat.settings;
  return{text:[head("Data & airtime"),"",
    `ClubKonnect float: ${ck===null?(clubkonnectConfigured()?"check failed":"not set up"):formatKobo(ck)}`,
    `Vtyield float: ${vy===null?(vtyieldConfigured()?"check failed":"not set up"):formatKobo(vy)}`,"",
    s?`Services: Data ${s.data?"ON":"OFF"} · Airtime ${s.airtime?"ON":"OFF"} · Electricity ${s.electricity?"ON":"OFF"} · Cable ${s.cable?"ON":"OFF"} · Exam OFF (locked)\nAirtime markup: ${s.airtimeMarkupPercent}% · Electricity fee: ${formatKobo(s.electricityFeeKobo)}`:"Settings unavailable","",
    q?`Plans matching “${query}”: ${plans.length}`:`Plans (${plans.length}). Tap to edit price/code/active.`,"",
    ...shown.flatMap((pl:any,i:number)=>[`${p*per+i+1}. ${pl.active?"🟢":"⚪"} ${pl.providerLabel} ${pl.name}`,`${pl.service} · sell ${formatKobo(pl.priceKobo)} · cost ${formatKobo(pl.costKobo)}`,""]),
    list.txns.length?"Recent transactions:\n":"No recent transactions.",
    ...list.txns.slice(0,5).flatMap((t:any)=>[`${t.status==="successful"?"🟢":t.status==="pending_review"?"🟡":"🔴"} ${t.planName} → ${maskPhone(t.recipient)}`,`${formatKobo(t.amountKobo)} · ${t.status.replace(/_/g," ")} · ${when(t.createdAt)}`,""])].join("\n"),
  buttons:[...shown.map((pl:any)=>[btn(`${pl.providerLabel} ${pl.name} · ${formatKobo(pl.priceKobo)}`,`vtu-plan:${pl.id}`)]),
    pageBtns("vtu",p,plans.length,per),
    [btn("⚙️ Service toggles","vtu-settings"),btn("🔎 Search plans","flow:vtu-search")],
    [btn("🔄 Sync ClubKonnect","act:vtu-sync-ck"),btn("🔄 Sync Vtyield MTN","act:vtu-sync-vy")],
    [btn("🧾 Requery pending","act:vtu-requery")],nav()]};
}
export async function adminVtuSettingsText():Promise<BotView>{
  const {settings:s}=await getVtuCatalog();
  const row=(label:string,key:string,on:boolean)=>[btn(`${on?"🟢":"⚪"} ${label}: ${on?"ON":"OFF"}`,`act:vtu-toggle|${key}`)];
  return{text:[head("Data & airtime settings"),"","Tap to toggle. Exam stays locked off until verified.",`Airtime markup: ${s.airtimeMarkupPercent}%`,`Electricity fee: ${formatKobo(s.electricityFeeKobo)}`].join("\n"),
  buttons:[row("Data","data",s.data),row("Airtime","airtime",s.airtime),row("Electricity","electricity",s.electricity),row("Cable TV","cable",s.cable),
    [btn("✏️ Airtime markup %","flow:vtu-setting|airtimeMarkupPercent"),btn("✏️ Electricity fee ₦","flow:vtu-setting|electricityFeeKobo")],nav("view:vtu")]};
}
export async function adminVtuPlanText(id:string):Promise<BotView>{
  const {plans}=await getVtuCatalog(); const p=plans.find(x=>x.id===id);
  if(!p)return{text:"Plan not found.",buttons:[nav("view:vtu")]};
  return{text:[head(`${p.providerLabel} ${p.name}`),"",`Service: ${p.service}`,`Status: ${p.active?"🟢 Live":"⚪ Hidden"}`,
    `Selling price: ${formatKobo(p.priceKobo)}`,`Cost: ${formatKobo(p.costKobo)}`,`Profit: ${formatKobo(p.priceKobo-p.costKobo)}`,`Provider code: ${p.providerCode||"—"}`].join("\n"),
  buttons:[[btn("✏️ Selling price ₦",`flow:vtu-field|${p.id}|priceKobo`),btn("✏️ Cost ₦",`flow:vtu-field|${p.id}|costKobo`)],
    [btn("✏️ Provider code",`flow:vtu-field|${p.id}|providerCode`),btn("✏️ Name",`flow:vtu-field|${p.id}|name`)],
    [btn(p.active?"🙈 Hide plan":"👀 Show plan",`act:vtu-plan-toggle|${p.id}`)],nav("view:vtu")]};
}

export async function adminSupportText(page=0):Promise<BotView>{
  const [loads,agentsRes,ticketsRes]=await Promise.all([settled(agentWorkloads(),[]),settled(listAgents(),{agents:[],setupPending:true} as any),settled(listTickets({limit:100}),{tickets:[],setupPending:true} as any)]);
  const agents=agentsRes.agents; const open=ticketsRes.tickets.filter((t:any)=>t.status!=="resolved");
  const per=6,p=Math.min(page,Math.max(0,Math.ceil(open.length/per)-1)),shown=open.slice(p*per,p*per+per);
  return{text:[head("Support"),"",`Open: ${open.length} · Escalated: ${open.filter((t:any)=>t.escalated).length} · Unassigned: ${open.filter((t:any)=>!t.assignedAgentId).length}`,"",
    "Open tickets (tap to manage):","",
    ...(shown.length?shown.flatMap((t:any,i:number)=>[`${p*per+i+1}. ${t.escalated?"🔴":"🟡"} ${t.ref} — ${t.subject}`,`${t.customerName} · ${t.status} · ${t.assignedAgentId??"unassigned"} · ${when(t.lastMessageAt)}`,""]):["No open tickets.",""]),
    "Agents:","",
    ...(agents.length?agents.flatMap((a:any)=>{const l=loads.find((x:any)=>x.agentId===a.id);return[`${a.active?(l?.online?"● Online":"○ Offline"):"⛔ Deactivated"} ${a.id} ${a.name}`,`Open ${l?.openLoad??0} · resolved 7d ${l?.resolved7d??0} · Telegram ${a.telegramLinked?"linked":"not linked"}`,""]; }):["No agents yet.",""])].join("\n"),
  buttons:[...shown.map((t:any)=>[btn(`${t.ref} · ${t.subject}`,`ticket:${t.ref}`)]),pageBtns("support",p,open.length,per),
    [btn("👥 Manage agents","view:agents"),btn("➕ New agent","flow:agent-create")],nav()]};
}
export async function adminAgentsText():Promise<BotView>{
  const {agents}=await settled(listAgents(),{agents:[],setupPending:true} as any);
  return{text:[head("Support agents"),"",...(agents.length?agents.flatMap((a:any,i:number)=>[`${i+1}. ${a.active?"🟢":"⛔"} ${a.id} ${a.name}`,`${a.email} · Telegram ${a.telegramLinked?"linked":"not linked"}`,""]):["No agents yet.",""])].join("\n"),
  buttons:[...agents.map((a:any)=>[btn(`${a.id} ${a.name}`,`agent:${a.id}`)]),[btn("➕ New agent","flow:agent-create")],nav("view:support")]};
}
export async function adminAgentText(id:string):Promise<BotView>{
  const {agents}=await listAgents(); const a=agents.find((x:any)=>x.id===id);
  if(!a)return{text:"Agent not found.",buttons:[nav("view:agents")]};
  return{text:[head(`${a.id} ${a.name}`),"",`Email: ${a.email}`,`Status: ${a.active?"Active":"Deactivated"}`,`Online: ${a.online?"Yes":"No"}`,`Telegram: ${a.telegramLinked?`linked${a.telegramUsername?` @${a.telegramUsername}`:""}`:"not linked"}`,`Last login: ${when(a.lastLoginAt)}`].join("\n"),
  buttons:[[btn(a.active?"⛔ Deactivate":"✅ Reactivate",`act:agent-active|${a.id}`),btn("🔑 Reset password",`act:agent-reset|${a.id}`)],
    [btn("📴 Unlink Telegram",`act:agent-unlink|${a.id}`),btn("🚪 Force logout",`act:agent-logout|${a.id}`)],nav("view:agents")]};
}
export async function adminTicketText(ref:string):Promise<BotView>{
  const t=await getTicket(ref).catch(()=>null);
  if(!t)return{text:"Ticket not found.",buttons:[nav("view:support")]};
  const msgs=await settled(listMessages(t.ref,{includeInternal:true}),[]);
  return{text:[head(`Ticket ${t.ref}`),"",t.subject,"",`Customer: ${t.customerName} · ${t.customerEmail}`,`Status: ${t.status}${t.escalated?" · 🔴 escalated":""}`,`Assigned: ${t.assignedAgentId??"unassigned"}`,t.orderRef?`Order: ${t.orderRef}`:"","",
    "Latest messages:","",...msgs.slice(-6).flatMap(m=>[`${m.internal?"🔒 Note":"💬"} ${m.senderName}: ${m.body.slice(0,300)}`,""])].filter(Boolean).join("\n"),
  buttons:[[btn("💬 Reply as admin",`flow:ticket-reply|${t.ref}`),btn("🔒 Internal note",`flow:ticket-note|${t.ref}`)],
    [btn("👤 Assign agent",`ticket-assign:${t.ref}`),btn("🔴 Escalate",`act:ticket-escalate|${t.ref}`)],
    [btn("✅ Resolve",`act:ticket-status|${t.ref}|resolved`),btn("↩️ Reopen",`act:ticket-status|${t.ref}|open`)],nav("view:support")]};
}
export async function adminTicketAssignText(ref:string):Promise<BotView>{
  const {agents}=await listAgents();
  return{text:[head(`Assign ${ref}`),"","Choose an agent, or unassign."].join("\n"),
  buttons:[...agents.filter((a:any)=>a.active).map((a:any)=>[btn(`${a.id} ${a.name}${a.online?" ●":" ○"}`,`act:ticket-assign|${ref}|${a.id}`)]),
    [btn("Unassign",`act:ticket-assign|${ref}|`)],nav(`ticket:${ref}`)]};
}

export async function adminSettingsText(alerts:boolean):Promise<BotView>{
  const audit=await settled(listAdminAudit(8),null);
  return{text:[head("Settings & security"),"",`Instant alerts: ${alerts?"ON":"OFF"}`,`Authenticator 2FA: ${isTotpConfigured()?"configured":"not configured"}`,"",
    "Sensitive bot actions (stock, delete, fulfil, fail, refund, bank reveal, price changes) ask for confirm + authenticator code when 2FA is on.","",
    "Recent audit:","",...(audit?.length?audit.flatMap(a=>[`• ${a.action}`,`  ${a.details??""} ${a.created_at?when(a.created_at):""}`,""]):["No audit entries / audit not set up.",""])].join("\n"),
  buttons:[[btn("🧩 Website sections","view:sections")],[btn(alerts?"🔕 Turn alerts OFF":"🔔 Turn alerts ON","alerts-toggle")],
    [btn("📴 Unlink this Telegram","unlink")],nav()]};
}


export async function adminSectionsText():Promise<BotView>{
  const sections=await getSections();
  return{text:[head("Website sections"),"","Tap a section to hide/unhide it completely for customers/guests. Same switches as web admin Settings; changes take effect immediately. Admin preview still works.","",
    ...SECTION_KEYS.flatMap(k=>[`${sections[k]?"🟢":"⚪"} ${SECTION_LABELS[k].label}: ${sections[k]?"ON":"OFF"}`,SECTION_LABELS[k].help,""])].join("\n"),
  buttons:[...SECTION_KEYS.map(k=>[btn(`${sections[k]?"🟢":"⚪"} ${SECTION_LABELS[k].label}: ${sections[k]?"ON":"OFF"}`,`act:section-toggle|${k}`)]),nav("view:settings")]};
}

/* ---------- mutations (all confirm/TOTP gated by webhook) ---------- */
export async function executeAdminAction(action:string,p:any):Promise<BotView>{
  const audit=async(a:string,d:string)=>logAdminAuditEvent(`${a}_telegram`,d).catch(()=>{});
  switch(action){
    case "product-create":{const prod=await createProduct({name:p.name,category:p.category,tagline:p.tagline,active:false,featured:false,variants:[{label:p.planLabel,priceNgn:p.price,durationDays:p.duration,active:true}]});await audit("product_created",`${prod.name} (${prod.slug}) hidden until activated`);return{text:`✅ Product created (hidden for now): ${prod.name}\n\nAdd stock, then show it when ready.`,buttons:[[btn("Open product",`product:${prod.slug}`)],nav("view:products")]};}
    case "product-field":{const prod=await updateProduct(p.slug,{[p.field]:p.field==="features"?String(p.value).split("\n"):p.field==="warrantyDays"?Number(p.value):p.value});await audit("product_updated",`${prod.name} ${p.field}`);return adminProductDetailText(p.slug);}
    case "product-toggle":{const cur=(await listProducts({includeInactive:true})).find(x=>x.slug===p.slug);if(!cur)throw new Error("Product not found.");await updateProduct(p.slug,{active:!cur.active});await audit("product_updated",`${cur.name} active=${!cur.active}`);return adminProductDetailText(p.slug);}
    case "product-feature":{const cur=(await listProducts({includeInactive:true})).find(x=>x.slug===p.slug);if(!cur)throw new Error("Product not found.");await updateProduct(p.slug,{featured:!cur.featured});await audit("product_updated",`${cur.name} featured=${!cur.featured}`);return adminProductDetailText(p.slug);}
    case "product-delete":{await deleteProduct(p.slug);await audit("product_deleted",p.slug);return{text:"✅ Product deleted. Unsold stock removed; order history kept.",buttons:[nav("view:products")]};}
    case "variant-add":{const cur=(await listProducts({includeInactive:true})).find(x=>x.slug===p.slug);if(!cur)throw new Error("Product not found.");await updateProduct(p.slug,{variants:[...cur.variants,{label:p.label,priceNgn:p.price,compareAtNgn:p.compare||undefined,durationDays:p.duration,active:true}]});await audit("product_updated",`${cur.name} plan added ${p.label}`);return adminProductDetailText(p.slug);}
    case "variant-field":{const cur=(await listProducts({includeInactive:true})).find(x=>x.slug===p.slug);if(!cur)throw new Error("Product not found.");const variants=cur.variants.map(v=>v.id===p.variantId?{...v,[p.field]:["priceNgn","compareAtNgn","durationDays"].includes(p.field)?Number(p.value):p.value}:v);await updateProduct(p.slug,{variants});await audit("product_updated",`${cur.name} plan ${p.variantId} ${p.field}`);return adminVariantText(p.slug,p.variantId);}
    case "variant-toggle":{const cur=(await listProducts({includeInactive:true})).find(x=>x.slug===p.slug);if(!cur)throw new Error("Product not found.");await updateProduct(p.slug,{variants:cur.variants.map(v=>v.id===p.variantId?{...v,active:!v.active}:v)});await audit("product_updated",`${cur.name} plan toggle ${p.variantId}`);return adminVariantText(p.slug,p.variantId);}
    case "variant-delete":{const cur=(await listProducts({includeInactive:true})).find(x=>x.slug===p.slug);if(!cur)throw new Error("Product not found.");if(cur.variants.length<=1)throw new Error("A product needs at least one plan. Hide the product instead.");await updateProduct(p.slug,{variants:cur.variants.filter(v=>v.id!==p.variantId)});await audit("product_updated",`${cur.name} plan deleted ${p.variantId}`);return adminProductDetailText(p.slug);}
    case "stock-remove":{const n=await removeUnsoldStock(p.variantId,Number(p.count));await audit("stock_removed",`${n} item(s), variant ${p.variantId}`);return{text:`✅ Removed ${n} unsold stock item(s).`,buttons:[[btn("Back to plan",`variant:${p.slug}|${p.variantId}`)],nav("view:stock")]};}
    case "order-fulfil":{const o=await getOrder(p.id);if(!o)throw new Error("Order not found.");if(o.status!=="paid")throw new Error(`Cannot fulfil a ${o.status.replace(/_/g," ")} order — only a paid, undelivered order can be fulfilled. Nothing changed.`);await fulfillOrder(o);await audit("order_fulfilled",o.id);return{text:`✅ Order ${o.id} delivered. Credentials sent by the normal delivery flow, never shown here.`,buttons:[nav("view:orders")]};}
    case "order-fail":{const o=await getOrder(p.id);if(!o)throw new Error("Order not found.");if(o.status!=="pending_payment")throw new Error(`Cannot mark a ${o.status.replace(/_/g," ")} order failed — only pending-payment orders. Refund instead if money was taken. Nothing changed.`);await setOrderStatus(o,"failed");await audit("order_failed",o.id);return adminOrderDetailText(p.id);}
    case "order-refund":{const o=await getOrder(p.id);if(!o)throw new Error("Order not found.");if(o.status==="refunded")throw new Error("Already refunded.");if(!["paid","delivered"].includes(o.status))throw new Error(`Cannot refund a ${o.status.replace(/_/g," ")} order — no confirmed payment to refund. Nothing changed.`);if(!o.userId)throw new Error("This legacy order has no customer account, so wallet refund is not possible here.");
      // One refund reference per order, shared with the automatic
      // paid-but-unfulfilled refund: bot + auto-refund can never
      // credit the same order twice (Batch 1 double-refund fix).
      const refundRef=`refund_${o.reference}`;
      const prior=await getWalletTransactionByReference(refundRef).catch(()=>null);
      if(prior?.status==="successful"){await setOrderStatus(o,"refunded");throw new Error("This order was already refunded to the wallet automatically. No second refund was sent.");}
      const legacy=await getWalletTransactionByReference(`admin-refund:${o.id}`).catch(()=>null);
      if(legacy?.status==="successful"){await setOrderStatus(o,"refunded");throw new Error("This order was already refunded from the bot earlier. No second refund was sent.");}
      const credited=await creditWallet({ownerId:o.userId,email:o.email,amountKobo:o.totalNgn*100,reference:refundRef,type:"refund",orderCode:o.id,description:`Refund for order ${o.id}`});
      await setOrderStatus(o,"refunded");await audit("order_refunded_wallet",`${o.id} ${formatNgn(o.totalNgn)}`);
      return{text:credited.alreadyApplied?`ℹ️ Order ${o.id} was already refunded to the wallet — no second refund sent.`:`✅ Refunded ${formatNgn(o.totalNgn)} to the customer's wallet for ${o.id}.`,buttons:[nav("view:orders")]};}
    case "seller-approve":case "seller-reject":case "seller-suspend":case "seller-reactivate":{
      const store=action==="seller-approve"?await adminReviewStore(p.id,"approve"):action==="seller-reject"?await adminReviewStore(p.id,"reject",p.reason||""):await adminSetStoreStatus(p.id,action==="seller-suspend"?"suspended":"active");
      await audit(action,`${store.name} (${store.slug})`);return{text:`✅ ${store.name}: ${action.replace("seller-","")} done.`,buttons:[[btn("View seller",`seller:${store.id}`)],nav("view:sellers")]};}
    case "seller-bank":{const s=await getStoreById(p.id);if(!s)throw new Error("Store not found.");await audit("seller_bank_revealed",`${s.name} (${s.slug})`);return{text:[head(`${s.name} — payout bank`),"",`Bank: ${s.bankName||"—"}`,`Account name: ${s.bankAccountName||"—"}`,`Account number: ${s.bankAccountNumber||"—"}`,"","Do not forward this. It was audit-logged."].join("\n"),buttons:[nav(`seller:${s.id}`)]};}
    case "seller-subaccount":{const s=await getStoreById(p.id);if(!s)throw new Error("Store not found.");const code=String(p.code||"").trim();if(code&&!/^ACCT_[A-Za-z0-9]+$/.test(code))throw new Error("Subaccount code should look like ACCT_xxxx, or send 'none' to clear.");await updateStore(s,{paystack_subaccount:code});await audit("seller_subaccount",`${s.name} (${s.slug})`);return adminSellerDetailText(p.id);}
    case "vtu-toggle":{const {settings}=await getVtuCatalog();const next=await adminSaveSettings({...settings,[p.key]:!(settings as any)[p.key]});await audit("vtu_settings",JSON.stringify(next));return adminVtuSettingsText();}
    case "vtu-setting":{const {settings}=await getVtuCatalog();const val=p.field==="electricityFeeKobo"?Number(p.value)*100:Number(p.value);const next=await adminSaveSettings({...settings,[p.field]:val});await audit("vtu_settings",JSON.stringify(next));return adminVtuSettingsText();}
    case "vtu-field":{const {plans}=await getVtuCatalog();const plan=plans.find(x=>x.id===p.id);if(!plan)throw new Error("Plan not found.");const val=["priceKobo","costKobo"].includes(p.field)?Number(p.value)*100:p.value;const saved=await adminSavePlan({...plan,[p.field]:val});await audit("vtu_plan_saved",`${saved.id} ${p.field}`);return adminVtuPlanText(p.id);}
    case "vtu-plan-toggle":{const {plans}=await getVtuCatalog();const plan=plans.find(x=>x.id===p.id);if(!plan)throw new Error("Plan not found.");await adminSavePlan({...plan,active:!plan.active});await audit("vtu_plan_saved",`${plan.id} active=${!plan.active}`);return adminVtuPlanText(p.id);}
    case "vtu-sync-ck":{const matches=await cataloguePreview();const sel=matches.filter(m=>m.recommendedCode&&m.status!=="already").map(m=>({planId:m.planId,code:m.recommendedCode}));if(!sel.length)return{text:"✅ ClubKonnect catalogue checked: nothing to change (recommended codes already applied, or no matches).",buttons:[nav("view:vtu")]};const applied=await catalogueApply(sel);await audit("vtu_catalogue_sync",applied.map(u=>`${u.planId}:${u.code}`).join(", "));return{text:`✅ ClubKonnect sync applied to ${applied.length} plan(s):\n\n${applied.map(u=>`• ${u.planName}\n  cost ${formatKobo(u.costKobo)} → sell ${formatKobo(u.priceKobo)}`).join("\n\n")}`,buttons:[nav("view:vtu")]};}
    case "vtu-sync-vy":{const matches=await vtyieldPreview();const sel=matches.filter(m=>m.recommendedCode&&m.status!=="already").map(m=>({planId:m.planId,code:m.recommendedCode}));if(!sel.length)return{text:"✅ Vtyield catalogue checked: nothing to change.",buttons:[nav("view:vtu")]};const applied=await vtyieldApply(sel);await audit("vtu_vtyield_sync",applied.map(u=>`${u.planId}:${u.code}`).join(", "));return{text:`✅ Vtyield sync applied to ${applied.length} MTN plan(s):\n\n${applied.map(u=>`• ${u.planName}\n  cost ${formatKobo(u.costKobo)} → sell ${formatKobo(u.priceKobo)}`).join("\n\n")}`,buttons:[nav("view:vtu")]};}
    case "vtu-requery":{const {txns}=await listVtuTxns(undefined,50);const pending=txns.filter(t=>t.status==="pending_review");if(!pending.length)return{text:"✅ No pending-review VTU transactions.",buttons:[nav("view:vtu")]};const out:string[]=[];for(const t of pending.slice(0,10)){const r=await resolvePendingVtu(t.reference).catch((e:any)=>({action:"error",transaction:t,providerStatus:e?.message} as any));out.push(`• ${t.planName} → ${maskPhone(t.recipient)}: ${r.action}`);}await audit("vtu_requery",`${pending.length} pending checked`);return{text:`Requery done:\n\n${out.join("\n\n")}`,buttons:[nav("view:vtu")]};}
    case "agent-create":{const r=await createAgent({name:p.name,email:p.email});await audit("agent_created",`${r.agent.id} ${p.email}`);return{text:`✅ Support agent created: ${r.agent.id} ${r.agent.name}\n\nTemporary password (shown once, give it to them privately):\n${r.tempPassword}\n\nThey must change it on first login and link Telegram with their Support ID.`,buttons:[nav("view:agents")]};}
    case "agent-active":{const {agents}=await listAgents();const a=agents.find((x:any)=>x.id===p.id);if(!a)throw new Error("Agent not found.");await setAgentActive(p.id,!a.active);await audit(a.active?"agent_deactivated":"agent_reactivated",p.id);return adminAgentText(p.id);}
    case "agent-reset":{const r=await resetAgentPassword(p.id);await audit("agent_password_reset",p.id);return{text:`✅ Password reset for ${r.agent.id}.\n\nNew temporary password (once):\n${r.tempPassword}`,buttons:[nav(`agent:${p.id}`)]};}
    case "agent-unlink":{await adminUnlinkTelegram(p.id);await audit("agent_telegram_unlinked",p.id);return adminAgentText(p.id);}
    case "agent-logout":{await forceLogoutAgent(p.id);await audit("agent_force_logout",p.id);return adminAgentText(p.id);}
    case "ticket-assign":{await assignTicket(p.ref,p.agentId||null);await audit("ticket_assign",`${p.ref} -> ${p.agentId||"unassigned"}`);return adminTicketText(p.ref);}
    case "ticket-status":{await setTicketStatus(p.ref,p.status);await audit("ticket_status",`${p.ref} ${p.status}`);return adminTicketText(p.ref);}
    case "ticket-escalate":{await escalateTicket(p.ref);await audit("ticket_escalated",p.ref);return adminTicketText(p.ref);}
    case "ticket-message":{const t=await getTicket(p.ref);if(!t)throw new Error("Ticket not found.");const r=await addMessage({ticket:t,senderType:"admin",senderName:"Digit Socialz Admin",body:p.body,internal:!!p.internal,nextStatus:p.internal?undefined:"waiting"});if(!p.internal)void import("./telegram").then(({notifyCustomerTelegramReply})=>notifyCustomerTelegramReply(r.ticket,r.message.body)).catch(()=>{});await audit(p.internal?"ticket_note":"ticket_reply",p.ref);return adminTicketText(p.ref);}
    case "section-toggle":{
      const key=String(p.key||"") as SectionKey;
      if(!(SECTION_KEYS as readonly string[]).includes(key))throw new Error("Unknown section.");
      const current=await getSections();
      const next=await saveSections({[key]:!current[key]} as Partial<Record<SectionKey,boolean>>);
      await audit("section_visibility",`${key}=${next[key]?"on":"off"} via admin Telegram bot`);
      const view=await adminSectionsText();
      return{text:`✅ ${SECTION_LABELS[key].label} is now ${next[key]?"ON / visible":"OFF / hidden completely"}.\n\n${view.text}`,buttons:view.buttons};
    }
    case "boost-on":case "boost-off":{
      const enabled=action==="boost-on";
      await adminSaveSmmSettings({enabled});
      await audit(enabled?"smm_enabled":"smm_disabled","Admin enable switched via admin Telegram bot");
      const view=await adminSmmText();
      return{text:`${enabled?"✅ Boost Admin enable is ON.":"✅ Boost is OFF and hidden from customers."}\n\n${view.text}`,buttons:view.buttons};
    }
    default:throw new Error("Unknown action.");
  }
}
export async function addStockFromBot(slug:string,variantId:string,raw:string):Promise<BotView>{
  const blocks=raw.includes("---")?raw.split(/^\s*---\s*$/m):raw.split("\n");
  const clean=blocks.map(s=>s.trim()).filter(Boolean);
  if(!clean.length)throw new Error("Nothing to add — paste at least one account, one per line.");
  if(clean.length>500)throw new Error("Too many at once (max 500). Split it.");
  const added=await addStock(variantId,clean);
  await logAdminAuditEvent("stock_added_telegram",`${added} item(s), variant ${variantId}`).catch(()=>{});
  const view=await adminVariantText(slug,variantId);
  return{text:`✅ Added ${added} stock item(s). Your paste message was deleted; credentials were not echoed or logged.\n\n${view.text}`,buttons:view.buttons};
}

export async function adminSmmText(page=0):Promise<BotView>{
  const [st,services,orders,balance]=await Promise.all([
    settled(smmStatus(),null),settled(listSmmServices(),[]),settled(listSmmOrders(undefined,10),[]),
    settled(smmProviderBalance(),null)]);
  const per=6,p=Math.min(page,Math.max(0,Math.ceil(services.length/per)-1)),shown=services.slice(p*per,p*per+per);
  const adminOn=Boolean(st?.settings.enabled);
  return {text:[head("Boost / SMM"),"",
    st?`Customers: ${st.enabled?"🟢 ON":"🔴 OFF / hidden"}`:"Status unavailable",
    st?`Admin enable: ${adminOn?"🟢 ON":"🔴 OFF"}`:"",
    st?`Provider key: ${st.configured?"set":"not set"} · Env switch: ${st.envEnabled?"on":"off"} · SQL: ${st.ready?"ready":"pending"}`:"",
    balance?`Provider balance: ${smmBalanceDisplay(balance)}`:"Provider balance: unavailable",
    st?(st.syncRequired?`Markup: ${st.settings.markupPercent}% · ⚠️ provider changed — sync in dashboard before turning Boost on`:`Markup: ${st.settings.markupPercent}% · FX: ${st.settings.fxNgnPerUnit||"not set"} ₦ per ${st.settings.providerCurrency||"provider unit"}${st.pricingSafe?"":" · ⚠️ pricing NOT safe — sync in dashboard"}`):"","",
    adminOn&&st&&!st.enabled?"Admin enable is ON, but Boost stays hidden until the Env switch and other setup are ready.":"",
    st?.syncRequired?"Services: sync required":`Services: ${services.filter(s=>s.active).length} on / ${services.length} synced`,
    `🛡️ Stability protection ON${Object.keys(st?.settings.stability?.autoOff??{}).length?` · ${Object.keys(st?.settings.stability?.autoOff??{}).length} service(s) auto-off (unstable)`:""}`,
    ...(st?.syncRequired?[ "Old catalogue hidden until sync removes it.",""] : shown.flatMap((s,i)=>[`${p*per+i+1}. ${s.active?"🟢":"⚪"} ${s.name}`,`${s.platform} · rate ${s.rate} ${st?.settings.providerCurrency||""}/1,000 · min ${s.minQty.toLocaleString()}${s.refill?" · refill":""}`,""])),
    "Recent orders:","",
    ...(orders.length?orders.slice(0,5).flatMap(o=>[`• ${o.serviceName} ×${o.quantity.toLocaleString()}`,`${maskSmmLink(o.link)} · ${o.status.replace(/_/g," ")} · ${formatKobo(o.amountKobo)}`,""]):["No Boost orders yet.",""]),
    "Use the button below to turn Boost on or off. This is the same Admin enable switch as the website dashboard."].filter(Boolean).join("\n"),
  buttons:[
    [adminOn?btn("🔴 Turn Boost OFF","act:boost-off"):btn("🟢 Turn Boost ON","act:boost-on")],
    pageBtns("boost",p,services.length,per),nav()]};
}
