/** Pixels per rem in the stylesheet as written (the browser default). */
const REM_PX = 16;

export interface ShadowCss {
  /** The stylesheet for the shadow root. */
  shadow: string;
  /** The @font-face rules, for the page's document (fonts are document-wide; shadow roots ignore them). */
  fonts: string;
}

/**
 * Adapts the extension's stylesheet to live inside a Shadow DOM on someone else's page:
 * - theme variables declared on `:root` are also declared on `:host`;
 * - `rem` (relative to the *page's* root font size) becomes `px`, so a site with `html{font-size:10px}`
 *   cannot shrink the UI;
 * - `@font-face` rules are split out, with their `/assets/...` URLs pointed at the extension.
 */
export function prepareShadowCss(css: string, extensionBase: string): ShadowCss {
  const base = extensionBase.replace(/\/$/, "");
  const fontFaces: string[] = [];
  const withoutFonts = css.replace(/@font-face\s*\{[^}]*\}/g, (rule) => {
    fontFaces.push(rule.replace(/url\((["']?)\/assets\//g, `url($1${base}/assets/`));
    return "";
  });
  const shadow = withoutFonts
    .replaceAll(":root", ":root,:host")
    .replace(/(^|[^\w.-])(-?\d*\.?\d+)rem\b/g, (_, before: string, n: string) => {
      const px = Number(n) * REM_PX;
      return `${before}${Number.isInteger(px) ? px : Number(px.toFixed(3))}px`;
    });
  return { shadow, fonts: fontFaces.join("") };
}
