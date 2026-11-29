import { describe, expect, test } from "vite-plus/test";
import { prepareShadowCss } from "../src/lib/shadow-css.ts";

const BASE = "chrome-extension://abc/";

describe("prepareShadowCss", () => {
  test("theme variables on :root also apply to the shadow host", () => {
    const { shadow } = prepareShadowCss(":root{--primary:green}", BASE);
    expect(shadow).toBe(":root,:host{--primary:green}");
  });

  test("rem becomes px so the page's root font size cannot shrink or grow the UI", () => {
    const { shadow } = prepareShadowCss(
      ".a{padding:.25rem 1rem;width:calc(2.5rem*2);margin:-0.5rem}",
      BASE,
    );
    expect(shadow).toBe(".a{padding:4px 16px;width:calc(40px*2);margin:-8px}");
  });

  test("words that merely contain 'rem' are left alone", () => {
    const { shadow } = prepareShadowCss(".remove{--x:1remx;content:'2 rem'}", BASE);
    expect(shadow).toBe(".remove{--x:1remx;content:'2 rem'}");
  });

  test("font faces move out to the page (shadow roots ignore them) with extension URLs", () => {
    const css =
      "@font-face{font-family:Geist Variable;src:url(/assets/geist.woff2) format('woff2')}.b{color:red}";
    const { shadow, fonts } = prepareShadowCss(css, BASE);
    expect(shadow).toBe(".b{color:red}");
    expect(fonts).toBe(
      "@font-face{font-family:Geist Variable;src:url(chrome-extension://abc/assets/geist.woff2) format('woff2')}",
    );
  });

  test("quoted asset URLs are rewritten too", () => {
    const { fonts } = prepareShadowCss(
      '@font-face{font-family:X;src:url("/assets/x.woff2")}',
      BASE,
    );
    expect(fonts).toBe(
      '@font-face{font-family:X;src:url("chrome-extension://abc/assets/x.woff2")}',
    );
  });

  test("Tailwind's @property fallbacks always apply (shadow roots ignore @property, so rings and shadows need them)", () => {
    const css =
      "@layer properties{@supports (((-webkit-hyphens:none)) and (not (margin-trim:block))) or ((-moz-orient:inline) and (not (color:rgb(from red r g b)))){*,:before{--tw-ring-shadow:0 0 #0000}}}";
    const { shadow } = prepareShadowCss(css, BASE);
    expect(shadow).toBe(
      "@layer properties{@supports (display:block) {*,:before{--tw-ring-shadow:0 0 #0000}}}",
    );
  });

  test("the same in Tailwind's unminified output", () => {
    const css =
      "@layer properties {\n  @supports (((-webkit-hyphens: none)) and (not (margin-trim: inline))) or ((-moz-orient: inline) and (not (color:rgb(from red r g b)))) {\n    *, ::before { --tw-shadow: 0 0 #0000; }\n  }\n}";
    const { shadow } = prepareShadowCss(css, BASE);
    expect(shadow).toContain("@supports (display:block) {");
    expect(shadow).not.toContain("hyphens");
  });
});
