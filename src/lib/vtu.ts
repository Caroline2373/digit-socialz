import { randomHex } from "./crypto-util";
import { allowDemoMode } from "./demo-guard";
import { cleanEnv, isSupabaseConfigured, sbInsert, sbSelect, sbUpdate, sbUpsert } from "./supabase";
import { creditWallet, debitWallet, getWallet, InsufficientBalanceError, walletOwnerId } from "./wallet";
import { notifyAdminTelegramAlert } from "./admin-telegram-core";
import { alertProviderFloatLow } from "./provider-float-alert";
import {
  classifyProviderFailure, cleanCustomerMessage, customerFailureMessage,
  networkMismatchMessage, CUSTOMER_PENDING_MESSAGE, CUSTOMER_SUCCESS_MESSAGE,
  type ProviderFailureKind,
} from "./customer-messages";
export { InsufficientBalanceError };

/**
 * VTU services (data / airtime / electricity / cable / exam pins).
 * Provider: ClubKonnect (Nellobyte) REST API v1 — Postman docs
 * documenter.getpostman.com/view/11035265/2sBYHaNGXy (supplied
 * 2026-12-16). Base https://api.nellobytesystems.com/v1, sandbox
 * https://sandbox-api.nellobytesystems.com/v1 (₦100,000 sandbox
 * funds). JSON POST, auth headers ONLY: Authorization: Bearer
 * <apiKey> + X-User-ID: <memberId>. Exact routes/fields verified
 * from the Postman collection JSON 2026-12-16 after a live
 * "route not found" on guessed paths: GET wallet,
 * POST orders/airtime|databundle|cabletv|electricity|waec|jamb,
 * POST verify/cabletv|electricity, GET orders?RequestID=...
 * Unknown JSON fields are REJECTED (400), so payloads send only
 * documented fields, as strings. Paths stay env-overridable
 * (CLUBKONNECT_*_PATH). Data DataPlan = catalogue PRODUCT_CODE,
 * cable Package = PACKAGE_ID (admin sets from provider lists).
 * No NECO/NABTEB route exists in REST v1; exam stays off.
 *
 * IP whitelist: Cloudflare Workers egress IPs are dynamic/shared,
 * so the ClubKonnect server-IP whitelist must be left OFF/empty
 * or purchases will be rejected unpredictably.
 *
 * Safety: production without credentials = purchases closed (503,
 * no debit). Mock provider only in demo mode or CLUBKONNECT_MOCK.
 * Money flow: pending ledger row -> idempotent wallet debit ->
 * provider call -> success, or definite failure -> requery ->
 * auto-refund. Unknown/timeout -> pending_review, NO refund and
 * NO retry send (avoids double-delivery). Pending rows are then
 * resolved by REQUERY only (admin button, admin load, customer
 * refresh): ORDER_COMPLETED -> successful; definite provider
 * failure, or ORDER_NOT_FOUND after a 10-minute grace -> wallet
 * refund (idempotent reference, so never twice); anything else
 * stays pending_review with the provider status recorded. This
 * closes the 2026-12-16 case where ClubKonnect deducted float
 * but data never landed and the row sat in pending_review with
 * no resolution path.
 */
export type VtuService = "data" | "airtime" | "electricity" | "cable" | "exam";
export interface VtuPlan { id:string; service:VtuService; provider:string; providerLabel:string; name:string; providerCode:string; costKobo:number; priceKobo:number; active:boolean; sortOrder:number }
export interface VtuSettings { data:boolean; airtime:boolean; electricity:boolean; cable:boolean; exam:boolean; airtimeMarkupPercent:number; electricityFeeKobo:number; billsReviewed?:boolean }
export interface VtuTxn { id:string; reference:string; userId:string; email:string; service:string; provider:string; planId:string|null; planName:string; recipient:string; amountKobo:number; costKobo:number; status:string; providerReference:string|null; delivery:string|null; message:string|null; createdAt:string; updatedAt?:string }
/* Electricity/cable/exam OFF by owner decision 2026-12-17 (untested).
   Stored settings from before that decision still say electricity/
   cable true, so until admin explicitly saves settings again
   (billsReviewed), those services are forced off here — tabs hide,
   purchases block pre-debit. Admin toggle re-enables electricity/
   cable later; exam stays off until its endpoints are verified. */
export const DEFAULT_SETTINGS: VtuSettings = { data:true, airtime:true, electricity:false, cable:false, exam:false, airtimeMarkupPercent:0, electricityFeeKobo:10000 };
export const normalizeSettings=(raw:any):VtuSettings=>{ const s:VtuSettings={...DEFAULT_SETTINGS,...(raw??{})};
  if(!s.billsReviewed){ s.electricity=false; s.cable=false; }
  s.exam=false; return s; };
/* ClubKonnect API airtime discounts confirmed 2026-12-16; customer pays face value (markup default 0), profit is the discount. */
export const AIRTIME_DISCOUNT:Record<string,number> = {mtn:0.03,airtel:0.032,glo:0.08,"9mobile":0.07};
export const NETWORKS = [{id:"mtn",label:"MTN"},{id:"airtel",label:"Airtel"},{id:"glo",label:"Glo"},{id:"9mobile",label:"9mobile"}];
export const DISCOS = ["ikedc|Ikeja Electric","ekedc|Eko Electric","aedc|Abuja Electric","ibedc|Ibadan Electric","eedc|Enugu Electric","phed|Port Harcourt Electric","bedc|Benin Electric","kaedco|Kaduna Electric","kedco|Kano Electric","jed|Jos Electric","yedc|Yola Electric","aple|Aba Electric"].map(s=>{const[id,label]=s.split("|");return{id,label};});
const seed = (id:string,service:VtuService,provider:string,providerLabel:string,name:string,providerCode:string,costKobo:number,priceKobo:number,sortOrder:number):VtuPlan=>({id,service,provider,providerLabel,name,providerCode,costKobo,priceKobo,active:true,sortOrder});
export const DEFAULT_PLANS: VtuPlan[] = [
 seed("mtn-data-1gb","data","mtn","MTN","1GB · 30 days","mtn-sme-1gb",41000,55000,1),
 seed("mtn-data-2gb","data","mtn","MTN","2GB · 30 days","mtn-sme-2gb",82000,110000,2),
 seed("mtn-data-5gb","data","mtn","MTN","5GB · 30 days","mtn-sme-5gb",205000,275000,3),
 seed("airtel-data-1gb","data","airtel","Airtel","1GB · 30 days","airtel-cg-1gb",47750,60000,1),
 seed("airtel-data-2gb","data","airtel","Airtel","2GB · 30 days","airtel-cg-2gb",95500,120000,2),
 seed("glo-data-1gb","data","glo","Glo","1GB · 30 days","glo-cg-1gb",32200,45000,1),
 seed("glo-data-3gb","data","glo","Glo","3GB · 30 days","glo-cg-3gb",96600,135000,2),
 seed("9mobile-data-1gb","data","9mobile","9mobile","1GB · 30 days","9mobile-cg-1gb",49200,62000,1),
 seed("dstv-padi","cable","dstv","DStv","Padi","dstv-padi",439600,450000,1),
 seed("gotv-smallie","cable","gotv","GOtv","Smallie","gotv-smallie",189800,195000,1),
 seed("startimes-nova","cable","startimes","StarTimes","Nova","startimes-nova",208950,215000,1),
 seed("waec-pin","exam","waec","WAEC","Result checker PIN","waec-result",360000,400000,1),
 seed("neco-pin","exam","neco","NECO","Result checker PIN","neco-result",360000,400000,1),
 seed("nabteb-pin","exam","nabteb","NABTEB","Result checker PIN","nabteb-result",360000,400000,1),
];
export const PLACEHOLDER_CODES = new Set(DEFAULT_PLANS.filter(p=>p.service==="data"||p.service==="cable").map(p=>p.providerCode));
export const clubkonnectConfigured = () => Boolean(cleanEnv(process.env.CLUBKONNECT_USER_ID) && cleanEnv(process.env.CLUBKONNECT_API_KEY));
/* Vtyield (vtyield.com/api-docs, verified 2026-12-17): base
   https://vtyield.com/api/v1, X-API-Key header, GET data/plans,
   POST data/purchase {product_id,phone,reference}, GET
   transactions/status?reference=, GET account/balance; 409 =
   duplicate reference. MTN data only: ClubKonnect MTN SME failed
   twice live and its catalogue has no CG, while Vtyield lists
   MTN 1GB CG 30 days. MTN plans routed here carry provider_code
   "vtyield:<product_id>" — reusing the existing column, so no
   DB migration. Other networks/services stay ClubKonnect. */
export const VTYIELD_PREFIX = "vtyield:";
export const vtyieldConfigured = () => Boolean(cleanEnv(process.env.VTYIELD_API_KEY));
export const isVtyieldPlan = (plan:VtuPlan|null) => !!plan && plan.service==="data" && plan.provider==="mtn" && plan.providerCode.startsWith(VTYIELD_PREFIX);
export const vtuMockMode = () => allowDemoMode() && (cleanEnv(process.env.CLUBKONNECT_MOCK)==="true" || (!isSupabaseConfigured() && !clubkonnectConfigured()));
export const vtuPurchasesOpen = () => clubkonnectConfigured() || vtuMockMode();
export class VtuError extends Error { status:number; constructor(m:string,s=400){super(m);this.status=s;} }

/* demo store */
const g = globalThis as any;
const demo = (g.__vtuDb ??= { plans: DEFAULT_PLANS.map(p=>({...p})), settings:{...DEFAULT_SETTINGS}, txns:[] as VtuTxn[] });
const isSetupErr = (e:any)=> /vtu_|relation .* does not exist|could not find/i.test(String(e?.message??e));
const planRow=(r:any):VtuPlan=>({id:r.id,service:r.service,provider:r.provider,providerLabel:r.provider_label,name:r.name,providerCode:r.provider_code??"",costKobo:Number(r.cost_kobo),priceKobo:Number(r.price_kobo),active:r.active!==false,sortOrder:Number(r.sort_order??0)});
const txnRow=(r:any):VtuTxn=>({id:String(r.id),reference:r.reference,userId:String(r.user_id),email:r.email,service:r.service,provider:r.provider,planId:r.plan_id??null,planName:r.plan_name,recipient:r.recipient,amountKobo:Number(r.amount_kobo),costKobo:Number(r.cost_kobo??0),status:r.status,providerReference:r.provider_reference??null,delivery:r.delivery??null,message:r.message??null,createdAt:r.created_at,updatedAt:r.updated_at??r.created_at});

export async function getVtuCatalog():Promise<{plans:VtuPlan[];settings:VtuSettings;setupPending:boolean}>{
 if(!isSupabaseConfigured()) return {plans:demo.plans,settings:demo.settings,setupPending:false};
 try{
  const [plans,settings]=await Promise.all([sbSelect("vtu_plans",{select:"*",order:"service.asc,sort_order.asc"}),sbSelect("vtu_settings",{select:"*",key:"eq.services",limit:"1"})]);
  return {plans:plans.length?plans.map(planRow):DEFAULT_PLANS,settings:normalizeSettings(settings[0]?.value),setupPending:false};
 }catch(e){ if(isSetupErr(e)) return {plans:DEFAULT_PLANS,settings:normalizeSettings(null),setupPending:true}; throw e; }
}
export async function listVtuTxns(userId?:string,limit=50):Promise<{txns:VtuTxn[];setupPending:boolean}>{
 if(!isSupabaseConfigured()) return {txns:demo.txns.filter((t:VtuTxn)=>!userId||t.userId===userId).slice(0,limit),setupPending:false};
 try{ const q:any={select:"*",order:"created_at.desc",limit:String(limit)}; if(userId)q.user_id=`eq.${userId}`;
  return {txns:(await sbSelect("vtu_transactions",q)).map(txnRow),setupPending:false};
 }catch(e){ if(isSetupErr(e)) return {txns:[],setupPending:true}; throw e; }
}
async function findTxn(reference:string):Promise<VtuTxn|null>{
 if(!isSupabaseConfigured()) return demo.txns.find((t:VtuTxn)=>t.reference===reference)??null;
 const rows=await sbSelect("vtu_transactions",{select:"*",reference:`eq.${reference}`,limit:"1"});
 return rows[0]?txnRow(rows[0]):null;
}
async function saveTxn(t:VtuTxn):Promise<VtuTxn>{
 t.updatedAt=new Date().toISOString();
 if(!isSupabaseConfigured()){ const i=demo.txns.findIndex((x:VtuTxn)=>x.reference===t.reference); if(i>=0)demo.txns[i]=t; else demo.txns.unshift(t); return t; }
 const row={reference:t.reference,user_id:t.userId,email:t.email,service:t.service,provider:t.provider,plan_id:t.planId,plan_name:t.planName,recipient:t.recipient,amount_kobo:t.amountKobo,cost_kobo:t.costKobo,status:t.status,provider_reference:t.providerReference,delivery:t.delivery,message:t.message,updated_at:new Date().toISOString()};
 const rows=await sbUpsert("vtu_transactions",[row],"reference"); return txnRow(rows[0]);
}

/* provider */
interface ProviderResult{ok:boolean;unknown?:boolean;notFound?:boolean;definiteFailure?:boolean;providerStatus?:string;reference?:string;delivery?:string;message:string;chargedKobo?:number}
/* Normalise so a stray env override cannot recreate the 2026-12-16
   "route not found" (404): base must end in exactly one /v1 and
   paths must not repeat it or start with a slash. */
const base=()=>{ let b=(cleanEnv(process.env.CLUBKONNECT_BASE_URL)||"https://api.nellobytesystems.com/v1").replace(/\/+$/,"");
 b=b.replace(/(\/v1)+$/,"/v1"); if(!/\/v1$/.test(b)) b+="/v1"; return b; };
const path=(env:string,def:string)=> (cleanEnv(process.env[env])||def).replace(/^\/+/,"").replace(/^v1\//,"");
const NETWORK_CODE:Record<string,string>={mtn:"01",glo:"02","9mobile":"03",airtel:"04"};
const DISCO_CODE:Record<string,string>={ekedc:"01",ikedc:"02",aedc:"03",kedco:"04",phed:"05",jed:"06",ibedc:"07",kaedco:"08",eedc:"09",bedc:"10",yedc:"11",aple:"12"};
const CABLE_CODE:Record<string,string>={dstv:"DStv",gotv:"GOtv",startimes:"Startimes"};
async function clubkonnect(pathname:string,body:Record<string,unknown>|null={}):Promise<{status:number;json:any}>{
 const res=await fetch(`${base()}/${pathname.replace(/^\/+/,"")}`,{
  method:body===null?"GET":"POST",
  headers:{Authorization:`Bearer ${cleanEnv(process.env.CLUBKONNECT_API_KEY)}`,"X-User-ID":cleanEnv(process.env.CLUBKONNECT_USER_ID)??"",Accept:"application/json",...(body===null?{}:{"Content-Type":"application/json"})},
  ...(body===null?{}:{body:JSON.stringify(body)}),
  cache:"no-store",signal:AbortSignal.timeout(30_000)});
 const text=await res.text(); let json:any=null; try{json=JSON.parse(text);}catch{}
 return {status:res.status,json:json??{message:text.slice(0,200)}};
}
const field=(j:any,...names:string[]):any=>{ if(j&&typeof j==="object"&&j.data&&typeof j.data==="object"&&!Array.isArray(j.data)){const v:any=field(j.data,...names); if(v!==undefined)return v;} if(!j||typeof j!=="object")return undefined;
 for(const n of names){ if(j[n]!=null&&j[n]!=="")return j[n];
  const k=Object.keys(j).find(x=>x.toLowerCase()===n.toLowerCase()); if(k&&j[k]!=null&&j[k]!=="")return j[k]; } return undefined; };
const PENDING_STATUSES=["ORDER_RECEIVED","ORDER_PENDING","ORDER_PROCESSING","ORDER_STATUS_UNAVAILABLE","REQUEST_OUTCOME_PENDING_REVIEW","REQUEST_ID_CONFLICT","PENDING","PROCESSING"];
const FAILED_STATUSES=["ORDER_FAILED","ORDER_FAILURE","ORDER_CANCELLED","ORDER_CANCELED","ORDER_REJECTED","ORDER_DECLINED","ORDER_REFUNDED","FAILED","FAILURE","CANCELLED","CANCELED","REJECTED","DECLINED"];
function interpret(json:any,httpStatus:number,mode:"purchase"|"requery"="purchase"):ProviderResult{
 const j=json??{}; const status=String(field(j,"status")??"").toUpperCase();
 const remark=String(field(j,"remark","message")??"");
 const orderId=field(j,"orderid","transactionid");
 const token=field(j,"metertoken","carddetails");
 const delivery=token?String(token):undefined;
 const before=Number(field(j,"wallet_before")), after=Number(field(j,"wallet_after"));
 const chargedKobo=Number.isFinite(before)&&Number.isFinite(after)&&before>after?Math.round((before-after)*100):undefined;
 const base={providerStatus:status||String(httpStatus),reference:orderId?String(orderId):undefined,delivery,chargedKobo};
 if(status==="ORDER_COMPLETED"||status==="COMPLETED"||status==="SUCCESSFUL")
   return {...base,ok:true,reference:orderId?String(orderId):"",message:remark||"Successful"};
 if(status==="ORDER_NOT_FOUND"||status==="NOT_FOUND"||httpStatus===404)
   return {...base,ok:false,unknown:true,notFound:true,message:remark||"Order not found at provider"};
 if(PENDING_STATUSES.includes(status))
   return {...base,ok:false,unknown:true,message:remark||"Processing at provider"};
 if(FAILED_STATUSES.includes(status))
   return {...base,ok:false,definiteFailure:true,message:`${remark||"Provider reported this order failed"} (${status})`};
 if(mode==="purchase"&&[400,401,403,422].includes(httpStatus))
   /* Definite pre-purchase rejections only (docs: 400/401/403/422).
      404 lookup, 429, 5xx and anything else = outcome unknown: hold,
      never refund on ORDER_NOT_FOUND (not proof no purchase happened). */
   return {...base,ok:false,definiteFailure:true,message:`${remark||"Provider declined"} (${status||httpStatus})`};
 /* Requery auth/rate/server errors say nothing about the order
    itself, so they must never trigger a refund. */
 return {...base,ok:false,unknown:true,message:`${remark||"Unrecognised provider response"} (${status||httpStatus})`};
}
async function vtyield(pathname:string,body:Record<string,unknown>|null=null):Promise<{status:number;json:any}>{
 const res=await fetch(`https://vtyield.com/api/v1/${pathname.replace(/^\/+/,"")}`,{
  method:body===null?"GET":"POST",
  headers:{"X-API-Key":cleanEnv(process.env.VTYIELD_API_KEY)??"",Accept:"application/json",...(body===null?{}:{"Content-Type":"application/json"})},
  ...(body===null?{}:{body:JSON.stringify(body)}),
  cache:"no-store",signal:AbortSignal.timeout(45_000)});
 const text=await res.text(); let json:any=null; try{json=JSON.parse(text);}catch{}
 return {status:res.status,json:json??{message:text.slice(0,200)}};
}
function interpretVtyield(json:any,httpStatus:number,mode:"purchase"|"requery"="purchase"):ProviderResult{
 const j=json??{};
 const txn=j.transaction??j.data??j;
 const status=String(field(txn,"status")??field(j,"status")??"").toUpperCase();
 const remark=String(field(j,"message")??field(txn,"message")??"");
 const id=field(txn,"id","transaction_id","providerReference");
 const amt=Number(field(txn,"amount","amount_charged"));
 const base={providerStatus:status||String(httpStatus),reference:id?`vtyield:${id}`:"vtyield:pending",
   chargedKobo:Number.isFinite(amt)&&amt>0?Math.round(amt*100):undefined};
 if(["COMPLETED","SUCCESS","SUCCESSFUL"].includes(status)||(mode==="purchase"&&httpStatus<300&&(j.success===true||status==="SUCCESS")))
   return {...base,ok:true,message:remark||"Successful"};
 if(httpStatus===404||["NOT_FOUND","TRANSACTION_NOT_FOUND"].includes(status))
   return {...base,ok:false,unknown:true,notFound:true,message:remark||"Order not found at provider"};
 if(["PENDING","PROCESSING","IN_PROGRESS","QUEUED"].includes(status))
   return {...base,ok:false,unknown:true,message:remark||"Processing at provider"};
 if(["FAILED","FAILURE","REFUNDED","CANCELLED","CANCELED","REJECTED","DECLINED"].includes(status))
   return {...base,ok:false,definiteFailure:true,message:`${remark||"Provider reported this order failed"} (${status})`};
 if(mode==="purchase"&&httpStatus===409)
   return {...base,ok:false,unknown:true,providerStatus:"DUPLICATE_REFERENCE",message:"Duplicate reference at provider — confirming original order"};
 if(mode==="purchase"&&[400,401,403,422].includes(httpStatus))
   /* Docs: 400 = invalid payload / insufficient balance, 401 =
      invalid key. Both are pre-fulfilment rejections, safe to refund. */
   return {...base,ok:false,definiteFailure:true,message:`${remark||"Provider declined"} (${status||httpStatus})`};
 return {...base,ok:false,unknown:true,message:`${remark||"Unrecognised provider response"} (${status||httpStatus})`};
}
export async function vtyieldFloatKobo():Promise<number|null>{
 if(vtuMockMode()) return 100_000;
 if(!vtyieldConfigured()) return null;
 try{ const {json}=await vtyield("account/balance");
  const v=Number(String(field(json,"balance")??"").replace(/,/g,"")); return Number.isFinite(v)?Math.round(v*100):null;
 }catch{ return null; }
}
export async function providerFloatKobo():Promise<number|null>{
 if(vtuMockMode()) return 5_000_000;
 if(!clubkonnectConfigured()) return null;
 try{ const {json}=await clubkonnect(path("CLUBKONNECT_BALANCE_PATH","wallet"),null);
  const v=Number(String(field(json,"balance")??"").replace(/,/g,"")); return Number.isFinite(v)?Math.round(v*100):null;
 }catch{ return null; }
}
/* ---- customer-safe failure handling ----
   Raw provider text never reaches customers or the stored
   message; it goes to admin/support alerts + logs only. When a
   failure looks generic, check provider float (best effort,
   short race so a slow balance endpoint cannot hang checkout):
   float below cost = "Network busy" for the customer plus an
   instant fund-now alert to admin + support. */
const vtuProviderName=(t:VtuTxn)=>
  (t.providerReference??"").startsWith("vtyield:")?"Vtyield":"ClubKonnect";
async function floatBelowCost(t:VtuTxn):Promise<boolean>{
  if(vtuMockMode()) return false;
  const needed=t.costKobo>0?t.costKobo:t.amountKobo;
  const check=vtuProviderName(t)==="Vtyield"?vtyieldFloatKobo():providerFloatKobo();
  const float=await Promise.race([check.catch(()=>null),
    new Promise<null>(r=>setTimeout(()=>r(null),4000))]);
  return float!=null&&float<needed;
}
async function vtuFailureOutcome(t:VtuTxn,raw:string):Promise<{kind:ProviderFailureKind;customerMessage:string}>{
  let kind=classifyProviderFailure(raw);
  if((kind==="generic"||kind==="unavailable")&&await floatBelowCost(t).catch(()=>false)) kind="float";
  if(kind==="float"){
    void alertProviderFloatLow({
      service:t.planName, provider:vtuProviderName(t),
      amountNeededKobo:t.costKobo>0?t.costKobo:t.amountKobo,
      customerEmail:t.email, recipientMasked:`••••${t.recipient.slice(-4)}`,
      reference:t.reference, rawReason:raw,
    });
  }
  console.error("[vtu] provider failure:",t.reference,kind,raw.slice(0,200));
  return {kind,customerMessage:customerFailureMessage(kind)};
}
export async function verifyRecipient(service:string,provider:string,recipient:string):Promise<{name:string|null;message:string}>{
 const {settings}=await getVtuCatalog();
 if(service!=="electricity"&&service!=="cable") throw new VtuError("Verification is only for electricity and cable.",400);
 if(!settings[service as VtuService]) throw new VtuError("This service is not available yet — data and airtime are open.",503);
 if(vtuMockMode()) return {name:"Demo Customer",message:"Verified (demo)"};
 if(!clubkonnectConfigured()) throw new VtuError("Services are not connected yet.",503);
 const isCable=service==="cable";
 const {status,json}=isCable
  ? await clubkonnect(path("CLUBKONNECT_VERIFY_CABLE_PATH","verify/cabletv"),{CableTV:provider,SmartCardNo:recipient})
  : await clubkonnect(path("CLUBKONNECT_VERIFY_ELECTRICITY_PATH","verify/electricity"),{ElectricCompany:DISCO_CODE[provider]??provider,MeterNo:recipient,MeterType:cleanEnv(process.env.CLUBKONNECT_METER_TYPE)||"01"});
 const name=field(json,"customer_name");
 if(status>=400||field(json,"valid")!==true) throw new VtuError(String(field(json,"message")||"Could not verify that number. Check it and try again."));
 return {name:name?String(name):null,message:"Verified"};
}
async function providerPurchase(t:VtuTxn,plan:VtuPlan|null,amountNgn:number,phone:string):Promise<ProviderResult>{
 if(vtuMockMode()){
   if(t.recipient.endsWith("0000")||plan?.providerCode==="mock-fail")
     return {ok:false,definiteFailure:true,providerStatus:"ORDER_FAILED",message:"Provider declined (demo failure)"};
   /* Demo pending paths: ...1111 completes on requery, ...2222
      fails on requery, ...3333 is not found on requery. */
   if(/(1111|2222|3333)$/.test(t.recipient))
     return {ok:false,unknown:true,providerStatus:"ORDER_PROCESSING",message:"Processing at provider (demo)"};
   const delivery=t.service==="exam"?`PIN: ${randomHex(6).toUpperCase()}  Serial: ${randomHex(5).toUpperCase()}`
     :t.service==="electricity"?`Token: ${Array.from({length:5},()=>Math.floor(1000+Math.random()*9000)).join("-")}`:undefined;
   return {ok:true,reference:`mock-${t.reference}`,delivery,message:"Successful (demo)",chargedKobo:t.costKobo||t.amountKobo};
 }
 if(isVtyieldPlan(plan)){
   if(!vtyieldConfigured()) return {ok:false,definiteFailure:true,providerStatus:"NOT_CONFIGURED",message:"Vtyield is not connected"};
   try{ const r=await vtyield("data/purchase",{product_id:plan!.providerCode.slice(VTYIELD_PREFIX.length),phone:t.recipient,reference:t.reference});
     return interpretVtyield(r.json,r.status);
   }catch{ return {ok:false,unknown:true,providerStatus:"NO_RESPONSE",reference:"vtyield:pending",message:"Provider did not respond"}; }
 }
 let pathname:string,params:Record<string,unknown>;
 const amt=String(amountNgn);
 switch(t.service){
  case "airtime": pathname=path("CLUBKONNECT_AIRTIME_PATH","orders/airtime");
   params={MobileNetwork:NETWORK_CODE[t.provider]??t.provider,Amount:amt,MobileNumber:t.recipient,RequestID:t.reference}; break;
  case "data": pathname=path("CLUBKONNECT_DATA_PATH","orders/databundle");
   params={MobileNetwork:NETWORK_CODE[t.provider]??t.provider,DataPlan:plan?.providerCode??"",MobileNumber:t.recipient,RequestID:t.reference}; break;
  case "cable": pathname=path("CLUBKONNECT_CABLE_PATH","orders/cabletv");
   params={CableTV:t.provider,Package:plan?.providerCode??"",SmartCardNo:t.recipient,MobileNumber:phone,RequestID:t.reference}; break;
  case "electricity": pathname=path("CLUBKONNECT_ELECTRICITY_PATH","orders/electricity");
   params={ElectricCompany:DISCO_CODE[t.provider]??t.provider,MeterNo:t.recipient,MeterType:cleanEnv(process.env.CLUBKONNECT_METER_TYPE)||"01",PhoneNo:phone,Amount:amt,RequestID:t.reference}; break;
  default: pathname=path("CLUBKONNECT_EXAM_PATH",t.provider==="jamb"?"orders/jamb":"orders/waec");
   params=t.provider==="jamb"
     ? {ExamType:plan?.providerCode??"",ProfileID:t.recipient,PhoneNo:phone,RequestID:t.reference}
     : {ExamType:plan?.providerCode??"",PhoneNo:t.recipient,RequestID:t.reference};
 }
 let r; try{ r=await clubkonnect(pathname,params); }
 catch{ return {ok:false,unknown:true,message:"Provider did not respond"}; }
 return interpret(r.json,r.status);
}
async function providerRequery(t:VtuTxn):Promise<ProviderResult>{
 if(vtuMockMode()){
   const seen:Set<string>=(g.__vtuDemoRequerySeen??=new Set());
   if(!seen.has(t.reference)){ seen.add(t.reference);
     return {ok:false,unknown:true,providerStatus:"ORDER_PROCESSING",message:"Processing at provider (demo)"}; }
   if(t.recipient.endsWith("1111")) return {ok:true,providerStatus:"ORDER_COMPLETED",reference:`mock-${t.reference}`,message:"Successful (demo requery)",chargedKobo:t.costKobo||t.amountKobo};
   if(t.recipient.endsWith("2222")) return {ok:false,definiteFailure:true,providerStatus:"ORDER_FAILED",message:"Provider reported this order failed (ORDER_FAILED, demo)"};
   return {ok:false,unknown:true,notFound:true,providerStatus:"ORDER_NOT_FOUND",message:"Order not found at provider (demo)"};
 }
 if((t.providerReference??"").startsWith("vtyield:")||(t.service==="data"&&t.provider==="mtn"&&vtyieldConfigured()&&t.message?.includes("Vtyield"))){
   if(!vtyieldConfigured()) return {ok:false,unknown:true,providerStatus:"NOT_CONFIGURED",message:"Vtyield is not connected"};
   try{ const r=await vtyield(`transactions/status?reference=${encodeURIComponent(t.reference)}`);
     return interpretVtyield(r.json,r.status,"requery");
   }catch{ return {ok:false,unknown:true,providerStatus:"NO_RESPONSE",message:"Provider did not respond to requery"}; }
 }
 if(!clubkonnectConfigured()) return {ok:false,unknown:true,providerStatus:"NOT_CONFIGURED",message:"ClubKonnect is not connected"};
 try{ const {status,json}=await clubkonnect(path("CLUBKONNECT_REQUERY_PATH","orders?RequestID={reference}").replace("{reference}",encodeURIComponent(t.reference)),null);
  return interpret(json,status,"requery");
 }catch{ return {ok:false,unknown:true,providerStatus:"NO_RESPONSE",message:"Provider did not respond to requery"}; }
}

/* ---- pending_review resolution (requery only, never re-send) ---- */
export const VTU_REQUERY_AFTER_MS = 2 * 60_000;
export const VTU_NOT_FOUND_GRACE_MS = 10 * 60_000;
export interface VtuResolution { transaction:VtuTxn; action:"successful"|"refunded"|"still_pending"|"already_resolved";
  providerStatus:string; providerMessage:string }
const requeryAttempts:Map<string,number>=(g.__vtuRequeryAttempts??=new Map());
export const VTU_CLAIM_WINDOW_MS = 90_000;
async function claimTxn(t:VtuTxn):Promise<VtuTxn|null>{
 /* Atomic compare-and-swap claim: the update only lands if
    updated_at still equals the value we read, so of two racing
    requeries (admin + customer refresh + background poll)
    exactly one wins and the other sees zero rows. The old
    pending->pending update matched for BOTH racers. A fresh
    updated_at on a pending row also marks a claim in progress
    (see resolvePendingVtu), and the wallet refund reference
    stays idempotent as a second guard. No schema change. */
 const now=new Date().toISOString();
 if(!isSupabaseConfigured()){
   const cur=demo.txns.find((x:VtuTxn)=>x.reference===t.reference);
   if(!cur||(cur.status!=="pending_review"&&cur.status!=="pending")) return null;
   if(cur.status==="pending"&&cur.updatedAt&&Date.now()-new Date(cur.updatedAt).getTime()<VTU_CLAIM_WINDOW_MS
      &&Date.now()-new Date(cur.createdAt).getTime()>=VTU_REQUERY_AFTER_MS) return null;
   cur.status="pending"; cur.updatedAt=now; return cur;
 }
 const query:any={reference:`eq.${t.reference}`,status:`in.(pending_review,pending)`};
 if(t.updatedAt) query.updated_at=`eq.${t.updatedAt}`;
 const rows=await sbUpdate("vtu_transactions",query,
   {status:"pending",updated_at:now});
 return rows[0]?txnRow(rows[0]):null;
}
export async function resolvePendingVtu(reference:string,opts:{ownerId?:string}={}):Promise<VtuResolution>{
 const found=await findTxn(reference);
 if(!found||(opts.ownerId&&found.userId!==opts.ownerId)) throw new VtuError("Transaction not found.",404);
 if(found.status!=="pending_review"&&found.status!=="pending")
   return {transaction:found,action:"already_resolved",providerStatus:"",providerMessage:found.message??""};
 if(found.status==="pending"&&Date.now()-new Date(found.createdAt).getTime()<VTU_REQUERY_AFTER_MS)
   return {transaction:found,action:"still_pending",providerStatus:"",providerMessage:"Purchase still in progress"};
 /* Fresh updated_at on an old pending row = another requery
    claimed it moments ago; let that one finish. */
 if(found.status==="pending"&&found.updatedAt&&Date.now()-new Date(found.updatedAt).getTime()<VTU_CLAIM_WINDOW_MS)
   return {transaction:found,action:"still_pending",providerStatus:"",providerMessage:"Status check already in progress"};
 const claimed=await claimTxn(found);
 if(!claimed){ const cur=await findTxn(reference)??found;
   return {transaction:cur,action:"already_resolved",providerStatus:"",providerMessage:cur.message??""}; }
 const txn=claimed;
 const result=await providerRequery(txn);
 const providerStatus=result.providerStatus??"UNKNOWN";
 const ageMs=Date.now()-new Date(txn.createdAt).getTime();
 if(result.ok){
   txn.status="successful"; txn.providerReference=result.reference||txn.providerReference;
   txn.delivery=result.delivery??txn.delivery; if(result.chargedKobo)txn.costKobo=result.chargedKobo;
   txn.message=CUSTOMER_SUCCESS_MESSAGE;
   return {transaction:await saveTxn(txn),action:"successful",providerStatus,providerMessage:result.message};
 }
 const notFoundPastGrace=!!result.notFound&&ageMs>=VTU_NOT_FOUND_GRACE_MS;
 if(result.definiteFailure||notFoundPastGrace){
   const why=result.definiteFailure?result.message
     :`Provider has no record of this order after ${Math.round(VTU_NOT_FOUND_GRACE_MS/60000)} minutes (${providerStatus})`;
   const outcome=await vtuFailureOutcome(txn,why);
   await creditWallet({ownerId:txn.userId,email:txn.email,amountKobo:txn.amountKobo,
     reference:`vtu-refund:${txn.reference}`,type:"refund",description:`Refund: ${txn.planName}`});
   txn.status="refunded"; txn.message=outcome.customerMessage;
   const saved=await saveTxn(txn);
   void notifyAdminTelegramAlert({ title: "⚠️ Data/airtime failed and refunded",
     lines: [`${txn.planName} → ••••${txn.recipient.slice(-4)}`, `Amount refunded: ₦${(txn.amountKobo/100).toLocaleString("en-GB")}`, `Reason: ${why}`],
     buttons: [[{ text: "Data & airtime", callback_data: "view:vtu" }]] });
   return {transaction:saved,action:"refunded",providerStatus,providerMessage:why};
 }
 txn.status="pending_review";
 txn.message=CUSTOMER_PENDING_MESSAGE;
 return {transaction:await saveTxn(txn),action:"still_pending",providerStatus,providerMessage:result.message};
}
/* Auto-requery stale pending rows (admin load / customer refresh).
   Rate-limited per reference so page loads cannot hammer the
   provider; failures leave rows pending for the next attempt.
   Defaults are the admin behaviour (rows older than 2 minutes,
   at most one requery a minute per reference). The customer
   services page passes minAgeMs 0 / rateMs 15s while it
   auto-polls, so a just-delivered order flips to Successful
   within seconds instead of waiting for a manual refresh —
   2026-12-16 a CG 1GB landed by SMS while the site still showed
   Pending Review because refresh ignored rows under 2 minutes. */
export async function resolveStalePendingVtu(opts:{ownerId?:string;limit?:number;minAgeMs?:number;rateMs?:number}={}):Promise<VtuResolution[]>{
 const limit=opts.limit??5;
 const minAgeMs=opts.minAgeMs??VTU_REQUERY_AFTER_MS;
 const rateMs=opts.rateMs??60_000;
 let rows:VtuTxn[];
 if(!isSupabaseConfigured()){
   rows=demo.txns.filter((t:VtuTxn)=>(t.status==="pending_review"||t.status==="pending")&&(!opts.ownerId||t.userId===opts.ownerId));
 }else{
   try{ const q:any={select:"*",status:"in.(pending_review,pending)",order:"created_at.asc",limit:"20"};
     if(opts.ownerId)q.user_id=`eq.${opts.ownerId}`;
     rows=(await sbSelect("vtu_transactions",q)).map(txnRow);
   }catch(e){ if(isSetupErr(e)) return []; throw e; }
 }
 const now=Date.now();
 const due=rows.filter(t=>now-new Date(t.createdAt).getTime()>=minAgeMs
   &&now-(requeryAttempts.get(t.reference)??0)>=rateMs).slice(0,limit);
 const out:VtuResolution[]=[];
 for(const t of due){
   requeryAttempts.set(t.reference,Date.now());
   try{ out.push(await resolvePendingVtu(t.reference,{ownerId:opts.ownerId})); }
   catch(e){ console.error("[vtu] auto-requery failed:",t.reference,e instanceof Error?e.message:e); }
 }
 return out;
}

/* Background status polling after ORDER_PROCESSING: requery with
   backoff (15s, 30s, 60s, 120s) so the row flips to Successful /
   Refunded on its own, without the customer refreshing. The API
   route registers this with Next after() (Cloudflare waitUntil);
   the services page also auto-polls as a second path. Resolution
   is the same idempotent resolvePendingVtu, so background,
   customer and admin requeries can race safely — the atomic
   claim plus idempotent refund reference prevent doubles. */
export const VTU_POLL_DELAYS_MS = [15_000, 30_000, 60_000, 120_000];
const pollingRefs:Set<string>=(g.__vtuPollingRefs??=new Set());
export async function pollPendingVtu(reference:string,delaysMs:number[]=VTU_POLL_DELAYS_MS):Promise<VtuResolution|null>{
 if(pollingRefs.has(reference)) return null;
 pollingRefs.add(reference);
 try{
   let last:VtuResolution|null=null;
   for(const delay of delaysMs){
     await new Promise(r=>setTimeout(r,delay));
     requeryAttempts.set(reference,Date.now());
     last=await resolvePendingVtu(reference).catch(e=>{
       console.error("[vtu] background poll failed:",reference,e instanceof Error?e.message:e); return null; });
     if(!last||last.action!=="still_pending") return last;
   }
   return last;
 } finally { pollingRefs.delete(reference); }
}

const phoneOk=(v:string)=>/^0[789][01]\d{8}$/.test(v);
/** Final charge only — markup/fee/cost never leave the server. */
export async function quoteVtu(input:any):Promise<{priceKobo:number}>{
 const service=String(input?.service??"") as VtuService;
 const {plans,settings,setupPending}=await getVtuCatalog();
 if(setupPending||!settings[service]) throw new VtuError("This service is paused right now.",503);
 if(service==="data"||service==="cable"||service==="exam"){
   const plan=plans.find(p=>p.id===input?.planId&&p.service===service&&p.active);
   if(!plan) throw new VtuError("Choose a valid plan.");
   return {priceKobo:plan.priceKobo};
 }
 const faceNgn=Math.round(Number(input?.amountNgn));
 if(service==="airtime"){
   if(!(faceNgn>=50&&faceNgn<=50000)) throw new VtuError("Airtime amount must be ₦50–₦50,000.");
   return {priceKobo:Math.round(faceNgn*100*(1+settings.airtimeMarkupPercent/100))};
 }
 if(service==="electricity"){
   if(!(faceNgn>=500&&faceNgn<=200000)) throw new VtuError("Electricity amount must be ₦500–₦200,000.");
   return {priceKobo:faceNgn*100+settings.electricityFeeKobo};
 }
 throw new VtuError("Choose a service.");
}
export async function purchaseVtu(customer:{id?:string|null;email:string},input:any):Promise<VtuTxn>{
 if(!vtuPurchasesOpen()) throw new VtuError("Data and bill services are opening soon — please check back shortly.",503);
 const ownerId=walletOwnerId(customer); if(!ownerId) throw new VtuError("Please sign in again.",401);
 const service=String(input?.service??"") as VtuService;
 if(!["data","airtime","electricity","cable","exam"].includes(service)) throw new VtuError("Choose a service.");
 const {plans,settings,setupPending}=await getVtuCatalog();
 if(setupPending) throw new VtuError("Services are being set up right now. Please try again shortly.",503);
 if(!settings[service]) throw new VtuError(service==="data"||service==="airtime"?"This service is paused right now.":"This service is not available yet — data and airtime are open. Your wallet has not been charged.",503);
 const recipient=String(input?.recipient??"").replace(/[\s-]/g,"");
 let plan:VtuPlan|null=null, provider=String(input?.provider??""), planName="", amountKobo=0, costKobo=0, faceNgn=0;
 if(service==="data"||service==="cable"||service==="exam"){
   plan=plans.find(p=>p.id===input?.planId&&p.service===service&&p.active)??null;
   if(!plan) throw new VtuError("Choose a valid plan.");
   provider=plan.provider; planName=`${plan.providerLabel} ${plan.name}`; amountKobo=plan.priceKobo; costKobo=plan.costKobo; faceNgn=amountKobo/100;
 } else {
   faceNgn=Math.round(Number(input?.amountNgn));
   if(service==="airtime"){ if(!NETWORKS.some(n=>n.id===provider)) throw new VtuError("Choose a network.");
     if(!(faceNgn>=50&&faceNgn<=50000)) throw new VtuError("Airtime amount must be ₦50–₦50,000.");
     amountKobo=Math.round(faceNgn*100*(1+settings.airtimeMarkupPercent/100)); costKobo=Math.round(faceNgn*100*(1-(AIRTIME_DISCOUNT[provider]??0))); planName=`${provider.toUpperCase()} airtime ₦${faceNgn.toLocaleString()}`; }
   else { if(!DISCOS.some(d=>d.id===provider)) throw new VtuError("Choose your electricity provider.");
     if(!(faceNgn>=500&&faceNgn<=200000)) throw new VtuError("Electricity amount must be ₦500–₦200,000.");
     amountKobo=faceNgn*100+settings.electricityFeeKobo; costKobo=Math.round(faceNgn*99.9);
     planName=`${DISCOS.find(d=>d.id===provider)?.label} ₦${faceNgn.toLocaleString()}`; }
 }
 /* Quote = charge + profit guard, before any debit: if price
    moved since the customer saw it, stop and make them review;
    never sell a plan at/below known provider cost. */
 if(input?.expectedPriceKobo!=null&&Math.round(Number(input.expectedPriceKobo))!==amountKobo)
   throw new VtuError(`The price changed to ₦${(amountKobo/100).toLocaleString("en-GB")}. Review it and tap Pay again — your wallet has not been charged.`,409);
 if((service==="data"||service==="cable"||service==="exam")&&costKobo>0&&amountKobo<=costKobo)
   throw new VtuError("This plan is being updated right now. Please try again shortly — your wallet has not been charged.",503);
 const phone=String(input?.phone??"").replace(/[\s-]/g,"");
 /* Seeded data codes are placeholders, not ClubKonnect catalogue
    codes. Block before any debit until admin syncs the real codes
    (catalogue preview below), instead of a certain provider failure. */
 if(isVtyieldPlan(plan)&&!vtuMockMode()&&!vtyieldConfigured())
   throw new VtuError("MTN data is being updated right now. Please try again shortly — your wallet has not been charged.",503);
 /* MTN data is Vtyield-only once Vtyield is connected (owner
    decision 2026-12-17 after ClubKonnect MTN SME failed twice).
    A plan still carrying a ClubKonnect code — Apply not tapped
    yet, or overwritten by a ClubKonnect catalogue sync — is
    blocked before any debit instead of falling through to
    ClubKonnect. MTN airtime is unaffected. */
 if(plan&&service==="data"&&plan.provider==="mtn"&&!isVtyieldPlan(plan)&&!vtuMockMode()&&vtyieldConfigured())
   throw new VtuError("MTN data is being updated right now. Please try again shortly — your wallet has not been charged.",503);
 if(plan&&(service==="data"||service==="cable")&&!vtuMockMode()&&PLACEHOLDER_CODES.has(plan.providerCode))
   throw new VtuError("This plan is being updated right now. Please try again shortly — your wallet has not been charged.",503);
 if(service==="exam"&&provider!=="waec"&&provider!=="jamb") throw new VtuError("This exam PIN is not available yet.",503);
 if((service==="cable"||service==="electricity"||(service==="exam"&&provider==="jamb"))&&!phoneOk(phone)) throw new VtuError("Enter a valid 11-digit phone number for delivery updates.");
 if(service==="data"||service==="airtime"||(service==="exam"&&provider==="waec")){ if(!phoneOk(recipient)) throw new VtuError("Enter a valid 11-digit phone number."); }
 /* Wrong-network guard before any debit: a number whose prefix
    clearly belongs to another network is blocked with a clear
    message instead of failing at the provider and refunding.
    Unknown/ported prefixes pass; the provider decides. */
 if(service==="data"||service==="airtime"){
   const mismatch=networkMismatchMessage(provider,recipient);
   if(mismatch) throw new VtuError(mismatch,400);
 }
 else if(service==="electricity"){ if(!/^\d{6,15}$/.test(recipient)) throw new VtuError("Enter a valid meter number."); }
 else if(service==="cable"){ if(!/^\d{8,12}$/.test(recipient)) throw new VtuError("Enter a valid smartcard/IUC number."); }
 const clientRef=String(input?.idempotencyKey??"").replace(/[^A-Za-z0-9_-]/g,"").slice(0,48);
 const reference=clientRef?`vtu_${clientRef}`:`vtu_${Date.now()}_${randomHex(6)}`;
 const existing=await findTxn(reference).catch(()=>null);
 if(existing){ if(existing.userId!==ownerId) throw new VtuError("Reference conflict. Please try again.",409);
   // Payload-bound idempotency (Batch 1): same key, different
   // plan/recipient/amount = conflict, never a silent wrong order.
   if(existing.service!==service||existing.provider!==provider||existing.recipient!==recipient||existing.amountKobo!==amountKobo||(existing.planId??null)!==(plan?.id??null))
     throw new VtuError("That reference was already used for a different purchase. Refresh and try again — nothing was charged.",409);
   return existing; }
 let txn:VtuTxn={id:randomHex(8),reference,userId:ownerId,email:customer.email,service,provider,planId:plan?.id??null,planName,recipient,amountKobo,costKobo,status:"pending",providerReference:isVtyieldPlan(plan)?"vtyield:pending":null,delivery:null,message:null,createdAt:new Date().toISOString()};
 txn=await saveTxn(txn);
 try{
   await debitWallet({ownerId,email:customer.email,amountKobo,reference:`vtu-debit:${reference}`,description:`${planName} → ${recipient}`});
 }catch(e){ txn.status="failed"; txn.message=e instanceof Error?e.message:"Wallet debit failed"; await saveTxn(txn).catch(()=>{}); throw e; }
 let result=await providerPurchase(txn,plan,faceNgn,phone);
 if(!result.ok&&result.unknown) result=await providerRequery(txn);
 if(result.ok){ txn.status="successful"; txn.providerReference=result.reference||null; txn.delivery=result.delivery??null; txn.message=CUSTOMER_SUCCESS_MESSAGE; if(result.chargedKobo)txn.costKobo=result.chargedKobo; return saveTxn(txn); }
 if(result.unknown){ txn.status="pending_review"; if(result.reference)txn.providerReference=result.reference; requeryAttempts.set(reference,Date.now());
   txn.message=CUSTOMER_PENDING_MESSAGE;
   const saved=await saveTxn(txn);
   void notifyAdminTelegramAlert({ title: "🟡 Data/airtime pending review",
     lines: [`${txn.planName} → ••••${txn.recipient.slice(-4)}`, `Amount: ₦${(txn.amountKobo/100).toLocaleString("en-GB")}`, "Provider outcome unknown. Auto-requery is running; wallet refunds automatically if it failed."],
     buttons: [[{ text: "Data & airtime", callback_data: "view:vtu" }]] });
   return saved; }
 await creditWallet({ownerId,email:customer.email,amountKobo,reference:`vtu-refund:${reference}`,type:"refund",description:`Refund: ${planName}`});
 const outcome=await vtuFailureOutcome(txn,result.message);
 txn.status="refunded"; txn.message=outcome.customerMessage;
 const saved=await saveTxn(txn);
 void notifyAdminTelegramAlert({ title: "⚠️ Data/airtime failed and refunded",
   lines: [`${txn.planName} → ••••${txn.recipient.slice(-4)}`, `Amount refunded: ₦${(txn.amountKobo/100).toLocaleString("en-GB")}`, `Reason: ${result.message}`],
   buttons: [[{ text: "Data & airtime", callback_data: "view:vtu" }]] });
 return saved;
}
/* admin */
export async function adminSavePlan(p:any):Promise<VtuPlan>{
 const plan:VtuPlan={id:String(p.id||`plan-${randomHex(4)}`).toLowerCase().replace(/[^a-z0-9-]/g,"-"),service:p.service,provider:String(p.provider||"").toLowerCase(),providerLabel:String(p.providerLabel||p.provider||""),name:String(p.name||""),providerCode:String(p.providerCode||""),costKobo:Math.max(0,Math.round(Number(p.costKobo)||0)),priceKobo:Math.round(Number(p.priceKobo)||0),active:p.active!==false,sortOrder:Math.round(Number(p.sortOrder)||0)};
 if(!plan.name||!plan.provider||plan.priceKobo<=0) throw new VtuError("Plan needs provider, name and a selling price.");
 if(plan.active&&plan.costKobo>0&&plan.priceKobo<=plan.costKobo) throw new VtuError("Selling price must be above provider cost — that price would lose money. Raise the selling price or switch the plan off.");
 if(!isSupabaseConfigured()){ const i=demo.plans.findIndex((x:VtuPlan)=>x.id===plan.id); if(i>=0)demo.plans[i]=plan; else demo.plans.push(plan); return plan; }
 const rows=await sbUpsert("vtu_plans",[{id:plan.id,service:plan.service,provider:plan.provider,provider_label:plan.providerLabel,name:plan.name,provider_code:plan.providerCode,cost_kobo:plan.costKobo,price_kobo:plan.priceKobo,active:plan.active,sort_order:plan.sortOrder,updated_at:new Date().toISOString()}],"id");
 return planRow(rows[0]);
}
export async function adminSaveSettings(s:any):Promise<VtuSettings>{
 const settings:VtuSettings={data:!!s.data,airtime:!!s.airtime,electricity:!!s.electricity,cable:!!s.cable,exam:false,billsReviewed:true,airtimeMarkupPercent:Math.min(50,Math.max(0,Number(s.airtimeMarkupPercent)||0)),electricityFeeKobo:Math.max(0,Math.round(Number(s.electricityFeeKobo)||0))};
 if(!isSupabaseConfigured()){ demo.settings=settings; return settings; }
 await sbUpsert("vtu_settings",[{key:"services",value:settings,updated_at:new Date().toISOString()}],"key"); return settings;
}

/* ClubKonnect catalogue sync (admin only).
   Real data codes are catalogue PRODUCT_CODE values (GET
   databundle/plans) and cable codes are PACKAGE_ID values (GET
   cabletv/packages) — Nellobyte REST v1 docs, verified 2026-12-16.
   Catalogue amounts are the true cost (e.g. MTN 1GB SME code 10
   costs ₦565, not the ₦410 on the rates page — selling at the old
   ₦550 would lose money). Preview is read-only; apply re-fetches
   the catalogue, only accepts a code still candidate for that
   exact plan, then saves code + catalogue cost and sets selling
   price = cost + ₦100, rounded up to the nearest ₦10, so every
   synced plan earns at least ₦100 and stays affordable. MTN SME
   (code 10) failed twice live 2026-12-16, so MTN matching
   prefers the cheapest CG/Gifting/Direct monthly plan and only
   falls back to SME flagged unreliable. */
export const VTU_PROFIT_KOBO = 10000;
export const sellingPriceKobo = (costKobo:number) =>
  Math.ceil((costKobo + VTU_PROFIT_KOBO) / 1000) * 1000;
export interface CatalogueCandidate { code:string; name:string; amountKobo:number; type:string;
  planName:string; sellPriceKobo:number; profitKobo:number }
export interface CatalogueMatch { planId:string; service:string; planName:string; currentCode:string;
  currentCostKobo:number; currentPriceKobo:number; recommendedCode:string|null;
  status:"already"|"exact"|"choose"|"switch"|"none"; unreliable:boolean; note:string|null;
  candidates:CatalogueCandidate[] }
const normKey=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,"").replace(/^m(?=9mobile)/,"");
const amountKobo=(v:any)=>{ const n=Number(String(v??"").replace(/,/g,"")); return Number.isFinite(n)?Math.round(n*100):0; };
/* Plan type label shown to admin and customers (e.g. "CG").
   MTN SME failed twice live 2026-12-16 (ORDER_PROCESSING, then
   refund on both sides), so MTN matching below deprioritises SME
   in favour of CG / Gifting / Direct monthly plans. */
export function planTypeLabel(type:string,name:string):string{
 const hay=`${type} ${name}`;
 if(/\bsme\b/i.test(hay)) return "SME";
 if(/corporate\s*gifting|\bcg\b/i.test(hay)) return "CG";
 if(/gifting/i.test(hay)) return "Gifting";
 if(/\bdirect\b/i.test(hay)) return "Direct";
 if(/awoof/i.test(hay)) return "Awoof";
 const clean=type.replace(/data/gi,"").trim();
 return clean?clean.replace(/\b\w/g,c=>c.toUpperCase()):"";
}
const customerPlanName=(plan:VtuPlan,type:string):string=>{
 if(plan.service!=="data"||!type) return `${plan.providerLabel} ${plan.name}`;
 const size=plan.name.match(/(\d+(?:\.\d+)?)\s*GB/i)?.[1];
 const days=plan.name.match(/(\d+)\s*days?/i)?.[1]||"30";
 return size?`${plan.providerLabel} ${size}GB ${type} · ${days} days`:`${plan.providerLabel} ${plan.name} ${type}`;
};
const cand=(code:string,name:string,amt:number,type:string,planName:string):CatalogueCandidate=>{
  const sell=sellingPriceKobo(amt);
  return {code,name,amountKobo:amt,type,planName,sellPriceKobo:sell,profitKobo:sell-amt};
};
function catalogueGroups(root:any):{key:string;products:any[]}[] {
 const out:{key:string;products:any[]}[]=[];
 if(!root||typeof root!=="object") return out;
 for(const [key,value] of Object.entries(root)){
   const rows=Array.isArray(value)?value:[value];
   for(const row of rows){ const products=(row as any)?.PRODUCT;
     if(Array.isArray(products)) out.push({key:normKey(key),products}); }
 }
 return out;
}
/* Catalogue group keys vary by network branding (9mobile data is
   listed under Etisalat / T2 in some Nellobyte catalogues), so
   match every known alias or that network would never sync to a
   real code and stay blocked as a placeholder. */
const PROVIDER_ALIASES:Record<string,string[]>={mtn:["mtn"],airtel:["airtel"],glo:["glo","globacom"],
 "9mobile":["9mobile","etisalat","t2"],dstv:["dstv"],gotv:["gotv"],startimes:["startimes"]};
const groupMatches=(key:string,provider:string)=>(PROVIDER_ALIASES[provider]??[normKey(provider)]).includes(key);
export function matchCatalogue(plans:VtuPlan[],dataJson:any,cableJson:any):CatalogueMatch[] {
 const dataGroups=catalogueGroups(dataJson?.MOBILE_NETWORK);
 const cableGroups=catalogueGroups(cableJson?.TV_ID);
 /* MTN data belongs to Vtyield once it is connected — keep it
    out of the ClubKonnect sync entirely so a catalogue apply can
    never overwrite a Vtyield MTN code back to ClubKonnect. */
 return plans.filter(p=>(p.service==="data"||p.service==="cable")
   &&!(p.service==="data"&&p.provider==="mtn"&&vtyieldConfigured())).map(plan=>{
   let candidates:CatalogueCandidate[]=[]; let strong:CatalogueCandidate[]=[];
   let preferred:CatalogueCandidate|null=null;
   if(plan.service==="data"){
     const size=plan.name.match(/(\d+(?:\.\d+)?)\s*GB/i)?.[1];
     const days=Number(plan.name.match(/(\d+)\s*days?/i)?.[1]||30);
     const products=dataGroups.filter(g=>groupMatches(g.key,plan.provider)).flatMap(g=>g.products);
     const scored=products.map((p:any)=>{
       const name=String(p.PRODUCT_NAME??"");
       /* Word-boundary size match so 11GB never matches a 1GB plan. */
       const sizeOk=size?new RegExp(`(^|[^0-9])${size.replace(".","\\.")}\\s*GB\\b`,"i").test(name)
         ||new RegExp(`(^|[^0-9])${Math.round(Number(size)*1000)}\\s*MB\\b`,"i").test(name):false;
       const amt=amountKobo(p.PRODUCT_AMOUNT);
       const type=planTypeLabel(String(p.DATA_TYPE??""),name);
       const validityOk=days>=28?/30\s*days?|monthly|month/i.test(name)
         :new RegExp(`${days}\\s*days?`,"i").test(name);
       const sme=type==="SME";
       const reliableType=["CG","Gifting","Direct"].includes(type);
       /* Rank: right validity first, then plan type, then cheapest.
          MTN: CG/Gifting/Direct first (cheapest of those wins),
          other non-SME next, SME last — SME failed twice live.
          Other networks keep the SME preference. Daily Awoof
          never beats a monthly plan for a 30-day slot. */
       const typeRank=plan.provider==="mtn"
         ?(reliableType?0:sme?2:1)
         :(sme?0:reliableType?1:2);
       const rank=(validityOk?0:10)+typeRank;
       return {sizeOk,rank,amt,validityOk,sme,reliableType,
         c:cand(String(p.PRODUCT_CODE??""),name,amt,type,customerPlanName(plan,type))};
     }).filter(x=>x.sizeOk&&x.c.code&&x.amt>0)
       .sort((a,b)=>a.rank-b.rank||a.amt-b.amt);
     candidates=scored.slice(0,8).map(x=>x.c);
     const cur=scored.find(x=>x.c.code===plan.providerCode);
     if(cur&&!candidates.some(c=>c.code===cur.c.code)) candidates.push(cur.c);
     const best=scored.filter(x=>x.validityOk&&(plan.provider==="mtn"?x.reliableType:x.sme));
     strong=best.length===1?[best[0].c]:[];
     preferred=best[0]?.c??scored[0]?.c??null;
   } else {
     const products=cableGroups.filter(g=>groupMatches(g.key,plan.provider)).flatMap(g=>g.products);
     candidates=products.map((p:any)=>cand(String(p.PACKAGE_ID??""),String(p.PACKAGE_NAME??""),
       amountKobo(p.PACKAGE_AMOUNT),"",`${plan.providerLabel} ${plan.name}`))
       .filter(c=>c.code&&c.amountKobo>0&&c.name.toLowerCase().includes(plan.name.toLowerCase()))
       .sort((a,b)=>a.amountKobo-b.amountKobo).slice(0,8);
     strong=candidates.length===1?candidates:[];
   }
   const current=candidates.find(c=>c.code===plan.providerCode);
   /* MTN plan still on SME with a non-SME monthly option available
      must switch, not stay "already real" — SME is the type that
      failed. Any other current real code is kept as recommended. */
   const switchFromSme=plan.service==="data"&&plan.provider==="mtn"&&current?.type==="SME"
     &&!!preferred&&["CG","Gifting","Direct"].includes(preferred.type);
   const recommended=switchFromSme?preferred
     :current??preferred??candidates[0]??null;
   const status=switchFromSme?"switch"
     :current?"already":strong.length===1?"exact":candidates.length?"choose":"none";
   const unreliable=plan.service==="data"&&plan.provider==="mtn"&&!!recommended&&recommended.type==="SME";
   const note=switchFromSme
     ?"MTN SME failed twice — switching this plan to the cheapest CG/Gifting/Direct monthly type."
     :unreliable
     ?"⚠️ Only SME is available for this MTN plan in the catalogue, and MTN SME has failed twice. It is flagged unreliable — test carefully or leave this plan off."
     :null;
   if(recommended) candidates=[recommended,...candidates.filter(c=>c.code!==recommended.code)];
   return {planId:plan.id,service:plan.service,planName:`${plan.providerLabel} ${plan.name}`,
     currentCode:plan.providerCode,currentCostKobo:plan.costKobo,currentPriceKobo:plan.priceKobo,
     recommendedCode:recommended?.code??null,status,unreliable,note,candidates};
 });
}
function demoCatalogue(){
 const data:any={MOBILE_NETWORK:{}}; const cable:any={TV_ID:{}};
 for(const p of DEFAULT_PLANS){
   if(p.service==="data") (data.MOBILE_NETWORK[p.providerLabel]??=[{ID:NETWORK_CODE[p.provider],PRODUCT:[]}])[0]
     .PRODUCT.push({PRODUCT_CODE:`demo-${p.id}`,PRODUCT_NAME:`${p.name.replace("·","-")} Monthly (SME Data)`,
       PRODUCT_AMOUNT:String(p.costKobo/100),DATA_TYPE:"SME"});
   if(p.service==="cable") (cable.TV_ID[p.providerLabel]??=[{ID:p.provider,PRODUCT:[]}])[0]
     .PRODUCT.push({PACKAGE_ID:`demo-${p.id}`,PACKAGE_NAME:p.name,PACKAGE_AMOUNT:String(p.costKobo/100)});
 }
 /* Demo MTN 1GB mirrors the real catalogue (₦565 SME code 10,
    plus a cheaper daily plan that must NOT be recommended) and
    adds non-SME monthly options, since MTN SME failed twice live
    and matching must now prefer CG/Gifting/Direct. */
 data.MOBILE_NETWORK.MTN[0].PRODUCT[0]={PRODUCT_CODE:"10",PRODUCT_NAME:"1GB - Monthly (SME Data)",PRODUCT_AMOUNT:"565",DATA_TYPE:"SME"};
 data.MOBILE_NETWORK.MTN[0].PRODUCT.push(
   {PRODUCT_CODE:"14",PRODUCT_NAME:"1GB Daily Plan - 1 day (Awoof Data)",PRODUCT_AMOUNT:"500",DATA_TYPE:"DIRECT"},
   {PRODUCT_CODE:"demo-mtn-cg-1gb",PRODUCT_NAME:"1GB - Monthly (CG Data)",PRODUCT_AMOUNT:"600",DATA_TYPE:"CG"},
   {PRODUCT_CODE:"demo-mtn-gifting-1gb",PRODUCT_NAME:"1GB - Monthly (Gifting Data)",PRODUCT_AMOUNT:"650",DATA_TYPE:"GIFTING"},
   {PRODUCT_CODE:"demo-mtn-cg-2gb",PRODUCT_NAME:"2GB - Monthly (CG Data)",PRODUCT_AMOUNT:"1200",DATA_TYPE:"CG"},
   {PRODUCT_CODE:"demo-mtn-cg-5gb",PRODUCT_NAME:"5GB - Monthly (CG Data)",PRODUCT_AMOUNT:"3000",DATA_TYPE:"CG"});
 return {data,cable};
}
async function fetchCatalogues(){
 if(vtuMockMode()) return demoCatalogue();
 if(!clubkonnectConfigured()) throw new VtuError("ClubKonnect is not connected yet.",503);
 const [d,c]=await Promise.all([
   clubkonnect(path("CLUBKONNECT_DATA_PLANS_PATH","databundle/plans"),null),
   clubkonnect(path("CLUBKONNECT_CABLE_PACKAGES_PATH","cabletv/packages"),null)]);
 for(const r of [d,c]) if(r.status>=400)
   throw new VtuError(`ClubKonnect catalogue could not be loaded (${String(field(r.json,"message")||r.status)}). Nothing was changed.`,502);
 return {data:d.json,cable:c.json};
}
export async function cataloguePreview():Promise<CatalogueMatch[]>{
 const [{plans},{data,cable}]=await Promise.all([getVtuCatalog(),fetchCatalogues()]);
 return matchCatalogue(plans,data,cable);
}
export interface CatalogueApplied { planId:string; planName:string; code:string; type:string;
  costKobo:number; priceKobo:number; profitKobo:number }
export async function catalogueApply(selections:any):Promise<CatalogueApplied[]>{
 if(!Array.isArray(selections)||!selections.length||selections.length>50)
   throw new VtuError("Choose at least one plan code to apply.");
 const [{plans},{data,cable}]=await Promise.all([getVtuCatalog(),fetchCatalogues()]);
 const matches=new Map(matchCatalogue(plans,data,cable).map(m=>[m.planId,m]));
 /* Validate every selection before saving any, so a stale code
    cannot leave half the plans repriced. */
 const jobs=selections.map(s=>{
   const plan=plans.find(p=>p.id===String(s?.planId??""));
   const code=String(s?.code??"");
   const chosen=matches.get(plan?.id??"")?.candidates.find(c=>c.code===code);
   if(!plan||!chosen)
     throw new VtuError(`That code is no longer a catalogue match for ${plan?plan.name:"that plan"}. Fetch the codes again — nothing was applied.`);
   return {plan,chosen};
 });
 const applied:CatalogueApplied[]=[];
 for(const {plan,chosen} of jobs){
   const priceKobo=sellingPriceKobo(chosen.amountKobo);
   /* Customer-facing name carries the plan type, e.g.
      "MTN 1GB CG · 30 days" (stored name drops the provider
      label, which the UI already prefixes). */
   const storedName=chosen.planName.startsWith(`${plan.providerLabel} `)
     ?chosen.planName.slice(plan.providerLabel.length+1):chosen.planName;
   await adminSavePlan({...plan,name:storedName,providerCode:chosen.code,costKobo:chosen.amountKobo,priceKobo});
   applied.push({planId:plan.id,planName:chosen.planName,code:chosen.code,type:chosen.type,
     costKobo:chosen.amountKobo,priceKobo,profitKobo:priceKobo-chosen.amountKobo});
 }
 return applied;
}

/* ---- Vtyield MTN catalogue sync (admin only) ----
   GET data/plans?network=MTN returns product_id/name/size/
   validity/category/price. Match each MTN plan by size + 30-day
   validity, preferring CORPORATE (CG), then GIFTING, SME last.
   Apply re-fetches and only accepts a still-candidate product_id,
   then saves provider_code "vtyield:<product_id>", real cost and
   selling price = cost + ₦100 rounded up to nearest ₦10. */
function demoVtyieldPlans(){
 return {success:true,data:[
  {product_id:"demo-vtyield-mtn-1gb-cg",network:"MTN",name:"1GB (CG)",size:"1GB",validity:"30 Days",category:"CORPORATE",price:415},
  {product_id:"demo-vtyield-mtn-1gb-sme",network:"MTN",name:"1GB (SME)",size:"1GB",validity:"30 Days",category:"SME",price:400},
  {product_id:"demo-vtyield-mtn-2gb-cg",network:"MTN",name:"2GB (CG)",size:"2GB",validity:"30 Days",category:"CORPORATE",price:800},
  {product_id:"demo-vtyield-mtn-5gb-cg",network:"MTN",name:"5GB (CG)",size:"5GB",validity:"30 Days",category:"CORPORATE",price:1900},
 ]};
}
async function fetchVtyieldMtnPlans():Promise<any[]>{
 if(vtuMockMode()) return demoVtyieldPlans().data;
 if(!vtyieldConfigured()) throw new VtuError("Vtyield is not connected yet — add the VTYIELD_API_KEY secret.",503);
 const {status,json}=await vtyield("data/plans?network=MTN");
 if(status>=400) throw new VtuError(`Vtyield plans could not be loaded (${String(field(json,"message")||status)}). Nothing was changed.`,502);
 const rows=Array.isArray(json?.data)?json.data:Array.isArray(json)?json:[];
 if(!rows.length) throw new VtuError("Vtyield returned no MTN plans. Nothing was changed.",502);
 return rows;
}
export function matchVtyieldMtn(plans:VtuPlan[],rows:any[]):CatalogueMatch[]{
 return plans.filter(p=>p.service==="data"&&p.provider==="mtn").map(plan=>{
  const size=plan.name.match(/(\d+(?:\.\d+)?)\s*GB/i)?.[1];
  const days=Number(plan.name.match(/(\d+)\s*days?/i)?.[1]||30);
  const scored=rows.map((r:any)=>{
    const name=String(r.name??""); const validity=String(r.validity??"");
    const category=String(r.category??"").toUpperCase();
    const type=category==="CORPORATE"?"CG":planTypeLabel(category,name);
    const sizeOk=size?(String(r.size??"").toUpperCase()===`${size}GB`
      ||new RegExp(`(^|[^0-9])${size.replace(".","\\.")}\\s*GB\\b`,"i").test(name)):false;
    const validityOk=days>=28?/30\s*days?|monthly|month/i.test(validity)
      :new RegExp(`${days}\\s*days?`,"i").test(validity);
    const amt=amountKobo(r.price);
    const typeRank=type==="CG"?0:type==="Gifting"?1:type==="SME"?3:2;
    return {sizeOk,validityOk,rank:(validityOk?0:10)+typeRank,amt,
      c:cand(`${VTYIELD_PREFIX}${r.product_id}`,`${name} · ${validity}`,amt,type,customerPlanName(plan,type))};
  }).filter(x=>x.sizeOk&&x.amt>0&&x.c.code.length>VTYIELD_PREFIX.length)
    .sort((a,b)=>a.rank-b.rank||a.amt-b.amt);
  let candidates=scored.slice(0,8).map(x=>x.c);
  const current=candidates.find(c=>c.code===plan.providerCode);
  const preferred=scored.find(x=>x.validityOk)?.c??scored[0]?.c??null;
  const recommended=current??preferred;
  if(recommended) candidates=[recommended,...candidates.filter(c=>c.code!==recommended.code)];
  return {planId:plan.id,service:plan.service,planName:`${plan.providerLabel} ${plan.name}`,
    currentCode:plan.providerCode,currentCostKobo:plan.costKobo,currentPriceKobo:plan.priceKobo,
    recommendedCode:recommended?.code??null,
    status:current?"already":candidates.length?"choose":"none",
    unreliable:!!recommended&&recommended.type==="SME",
    note:recommended?.type==="SME"?"⚠️ Only SME matches this size/validity on Vtyield — test carefully.":null,
    candidates};
 });
}
export async function vtyieldPreview():Promise<CatalogueMatch[]>{
 const [{plans},rows]=await Promise.all([getVtuCatalog(),fetchVtyieldMtnPlans()]);
 return matchVtyieldMtn(plans,rows);
}
export async function vtyieldApply(selections:any):Promise<CatalogueApplied[]>{
 if(!Array.isArray(selections)||!selections.length||selections.length>20)
   throw new VtuError("Choose at least one MTN plan to apply.");
 const [{plans},rows]=await Promise.all([getVtuCatalog(),fetchVtyieldMtnPlans()]);
 const matches=new Map(matchVtyieldMtn(plans,rows).map(m=>[m.planId,m]));
 const jobs=selections.map(s=>{
   const plan=plans.find(p=>p.id===String(s?.planId??"")&&p.provider==="mtn"&&p.service==="data");
   const code=String(s?.code??"");
   const chosen=matches.get(plan?.id??"")?.candidates.find(c=>c.code===code);
   if(!plan||!chosen)
     throw new VtuError(`That Vtyield plan is no longer a match for ${plan?plan.name:"that plan"}. Fetch again — nothing was applied.`);
   return {plan,chosen};
 });
 const applied:CatalogueApplied[]=[];
 for(const {plan,chosen} of jobs){
   const priceKobo=sellingPriceKobo(chosen.amountKobo);
   const storedName=chosen.planName.startsWith(`${plan.providerLabel} `)
     ?chosen.planName.slice(plan.providerLabel.length+1):chosen.planName;
   await adminSavePlan({...plan,name:storedName,providerCode:chosen.code,costKobo:chosen.amountKobo,priceKobo});
   applied.push({planId:plan.id,planName:chosen.planName,code:chosen.code,type:chosen.type,
     costKobo:chosen.amountKobo,priceKobo,profitKobo:priceKobo-chosen.amountKobo});
 }
 return applied;
}

/**
 * Services page payload (plans/settings/balance/history), shared by
 * GET /api/vtu and the /services server page so the page renders
 * with data already in hand instead of mounting, then fetching.
 * Refreshing also re-checks own pending orders with the provider
 * (rate-limited per reference); definite failures refund
 * automatically. Plans are stripped of provider cost/code here —
 * neither ever reaches the browser.
 */
export async function getServicesPayload(customer:{id:string;email:string}){
 // Smoothness round 2: stale-pending provider requeries used to
 // block first paint (provider timeouts up to 45s). Callers now
 // schedule resolveStalePendingVtu via after(); the client polls
 // and picks up the flip. Resolution logic itself is unchanged.
 const [{ plans, settings, setupPending }, wallet, history] = await Promise.all([
  getVtuCatalog(), getWallet(walletOwnerId(customer), customer.email, { limit: 1 }),
  listVtuTxns(walletOwnerId(customer) ?? undefined, 20),
 ]);
 const { airtimeMarkupPercent: _m, electricityFeeKobo: _f, ...publicSettings } = settings;
 return {
  plans: plans.filter(p => p.active).map(({ costKobo, providerCode, ...p }) => p),
  settings: publicSettings, networks: NETWORKS, discos: DISCOS,
  balanceKobo: wallet.balanceKobo, walletSetupPending: wallet.setupPending,
  setupPending, purchasesOpen: vtuPurchasesOpen(), demo: vtuMockMode(),
  transactions: history.txns.map(({ costKobo, ...t }) => ({ ...t, message: cleanCustomerMessage(t.status, t.message) })),
 };
}
