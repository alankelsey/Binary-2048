// Checks guests get the free app at / and signed-in users keep the original app
import { NextRequest } from "next/server";
import { middleware, FULL_APP_HEADER } from "./middleware";

describe("middleware", () => {
  it("serves the free app to a guest at /", async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue(new Response("<title>Free</title>", { status: 200 })) as typeof fetch;

    try {
      const req = new NextRequest("https://binary2048.com/", { headers: {} });
      const res = await middleware(req);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("Free");
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("passes through when session cookie is present at /", async () => {
    const req = new NextRequest("https://binary2048.com/", { headers: { cookie: "next-auth.session-token=abc" } });
    const res = await middleware(req);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("passes through when x-binary2048-full-app header is set", async () => {
    const req = new NextRequest("https://binary2048.com/", { headers: { [FULL_APP_HEADER]: "1" } });
    const res = await middleware(req);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
});
