// Checks guests get the free app at / and signed-in users keep the original app
import { NextRequest } from "next/server";
import { middleware, FULL_APP_HEADER } from "./middleware";

describe("middleware", () => {
  it("rewrites guest at / to the free app", () => {
    const req = new NextRequest("https://binary2048.com/", { headers: {} });
    const res = middleware(req);
    expect(res.headers.get("x-middleware-rewrite")).toContain("/play/index.html");
  });

  it("passes through when session cookie is present at /", () => {
    const req = new NextRequest("https://binary2048.com/", { headers: { cookie: "next-auth.session-token=abc" } });
    const res = middleware(req);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("passes through when x-binary2048-full-app header is set", () => {
    const req = new NextRequest("https://binary2048.com/", { headers: { [FULL_APP_HEADER]: "1" } });
    const res = middleware(req);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
});
