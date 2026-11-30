// Serves the free static app at / to guests; signed-in users keep the original app
import { NextResponse, type NextRequest } from "next/server";

export const FREE_APP_PATH = "/play/index.html";
export const FULL_APP_HEADER = "x-binary2048-full-app";

export function hasSessionCookie(req: NextRequest): boolean {
  return req.cookies.getAll().some(
    (c) => c.name.startsWith("next-auth.session-token") || c.name.startsWith("__Secure-next-auth.session-token"),
  );
}

export async function serveFreeApp(req: NextRequest): Promise<NextResponse> {
  try {
    const res = await fetch(new URL(FREE_APP_PATH, req.url), { cache: "no-store" });
    if (res.ok) {
      return new NextResponse(await res.text(), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
      });
    }
  } catch {
    // fall through to redirect
  }
  return NextResponse.redirect(new URL(FREE_APP_PATH, req.url));
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const pathname = new URL(req.url).pathname;

  if (pathname === "/play" || pathname === "/play/") {
    return NextResponse.redirect(new URL(FREE_APP_PATH, req.url));
  }

  const res = hasSessionCookie(req) || req.headers.get(FULL_APP_HEADER) === "1" ? NextResponse.next() : await serveFreeApp(req);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export const config = { matcher: ["/", "/play", "/play/"] };
