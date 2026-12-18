import { NextResponse } from "next/server";
import { confirmSellerPayment } from "@/lib/seller-stores";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const paid = await confirmSellerPayment(String(body.reference ?? "")).catch(() => false);
  return NextResponse.json({ paid });
}
