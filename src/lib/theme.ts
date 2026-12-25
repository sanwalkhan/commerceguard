export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_KEY = "cg-theme";
export const NAV_KEY = "cg-nav";

/**
 * Runs in <head> before the page is painted, so a saved theme never flashes.
 * It also follows the system setting and other open tabs. Storage can throw
 * (blocked cookies), and the light theme is then used.
 */
export const themeScript = `(function(){var r=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");function get(k){try{return localStorage.getItem(k)}catch(e){return null}}function apply(){var t=get("${THEME_KEY}");if(t!=="dark"&&t!=="system")t="light";r.dataset.themeChoice=t;r.dataset.theme=t==="dark"||(t==="system"&&m.matches)?"dark":"light";if(get("${NAV_KEY}")==="collapsed")r.dataset.nav="collapsed";else delete r.dataset.nav;dispatchEvent(new Event("cg-prefs"))}apply();m.addEventListener("change",apply);addEventListener("storage",apply);window.__cgApply=apply})()`;
