// Serves the free static app at / to guests; signed-in users keep the original app
import { NextResponse, type NextRequest } from "next/server";

export const FREE_APP_PATH = "/play/index.html";
export const FULL_APP_HEADER = "x-binary2048-full-app";

export function hasSessionCookie(req: NextRequest): boolean {
  return req.cookies.getAll().some(
    (c) => c.name.startsWith("next-auth.session-token") || c.name.startsWith("__Secure-next-auth.session-token"),
  );
}

export function middleware(req: NextRequest): NextResponse {
  const pathname = new URL(req.url).pathname;

  if (pathname === "/play" || pathname === "/play/") {
    return NextResponse.rewrite(new URL(FREE_APP_PATH, req.url));
  }

  let res: NextResponse;
  if (hasSessionCookie(req) || req.headers.get(FULL_APP_HEADER) === "1") {
    res = NextResponse.next();
  } else {
    res = NextResponse.rewrite(new URL(FREE_APP_PATH, req.url));
  }

  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export const config = { matcher: ["/", "/play", "/play/"] };
