import { NextResponse } from "next/server";

// The control dashboard lives at a private path. The old /admin route
// is retired and must answer a real 404 (the stub page alone streams
// the not-found UI with a 200 status).
export function middleware() {
  return new NextResponse("Not Found", { status: 404 });
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
