import { describe, expect, it } from "vitest";
import { buildPartyNavigateUrl, inferServiceFromUrl, isSameVideo, isVideoPageUrl } from "./room-utils";

const PRIME = "https://www.primevideo.com/detail/0M1QP2ZSCW1HZOHASFENK2P9ZM";

describe("isVideoPageUrl", () => {
  it("accepts title pages and rejects browse pages", () => {
    expect(isVideoPageUrl(PRIME)).toBe(true);
    expect(isVideoPageUrl("https://www.netflix.com/watch/81234")).toBe(true);
    expect(isVideoPageUrl("https://www.primevideo.com/storefront")).toBe(false);
  });
});

describe("isSameVideo", () => {
  it("ignores Prime's tracking parts", () => {
    expect(isSameVideo(PRIME, `${PRIME}/ref=atv_hm?jic=1&tr=in`)).toBe(true);
    expect(isSameVideo(PRIME, PRIME.replace("/detail/", "/region/eu/detail/"))).toBe(true);
  });
  it("tells titles apart", () => {
    expect(isSameVideo(PRIME, "https://www.primevideo.com/detail/0IZD6XUFWQ1EABCQACCI1MGIS8")).toBe(false);
    expect(isSameVideo("https://www.youtube.com/watch?v=a", "https://www.youtube.com/watch?v=b&t=3")).toBe(false);
    expect(isSameVideo("https://www.youtube.com/watch?v=a", "https://m.youtube.com/watch?list=x&v=a")).toBe(true);
  });
});

describe("buildPartyNavigateUrl", () => {
  it("opens Prime's player for guests and leaves other sites alone", () => {
    expect(buildPartyNavigateUrl(`${PRIME}?jic=1#x`, "ROOM", "A B")).toBe(`${PRIME}?jic=1&autoplay=1#tp=ROOM&user=A%20B`);
    expect(buildPartyNavigateUrl("https://www.netflix.com/watch/1", "ROOM", "A")).toBe("https://www.netflix.com/watch/1#tp=ROOM&user=A");
  });
});

it("infers the service from the address", () => {
  expect(inferServiceFromUrl("https://www.youtube.com/watch?v=a")).toBe("youtube");
  expect(inferServiceFromUrl(PRIME)).toBe("prime");
});
