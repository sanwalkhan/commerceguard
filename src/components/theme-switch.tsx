"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { NAV_KEY, THEME_KEY, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

declare global {
  interface Window { __cgApply?: () => void }
}

const subscribe = (notify: () => void) => {
  window.addEventListener("cg-prefs", notify);
  return () => window.removeEventListener("cg-prefs", notify);
};

function save(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    window.__cgApply?.();
  } catch {
    // Storage is blocked. Apply the choice for this visit only.
    const root = document.documentElement;
    if (key === THEME_KEY) {
      root.dataset.themeChoice = value ?? "light";
      root.dataset.theme = value === "dark" || (value === "system" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
    } else if (value) root.dataset.nav = value;
    else delete root.dataset.nav;
    window.dispatchEvent(new Event("cg-prefs"));
  }
}

const OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function ThemeSwitch({ labels = false, className }: { labels?: boolean; className?: string }) {
  const choice = useSyncExternalStore(subscribe, () => document.documentElement.dataset.themeChoice as Theme, () => null);
  const name = labels ? "theme-full" : "theme-compact";
  return (
    <fieldset className={cn("flex w-fit min-w-0 rounded-lg border bg-raised p-0.5", className)}>
      <legend className="sr-only">Theme</legend>
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <label
          key={value}
          title={labels ? undefined : label}
          className={cn(
            "relative flex h-8 cursor-pointer items-center justify-center gap-2 rounded-md text-sm text-ink-3 transition-colors hover:text-ink has-focus-visible:outline-2 has-focus-visible:outline-link pointer-coarse:h-10",
            labels ? "flex-1 px-2 sm:px-4" : "w-9 pointer-coarse:w-10",
            choice === value && "bg-panel font-medium text-ink shadow-panel",
          )}
        >
          <input type="radio" name={name} value={value} checked={choice === value} onChange={() => save(THEME_KEY, value)} className="absolute inset-0 cursor-pointer opacity-0" />
          <Icon aria-hidden className="size-4" />
          <span className={labels ? undefined : "sr-only"}>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function useNavCollapsed(): [boolean, (collapsed: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, () => document.documentElement.dataset.nav === "collapsed", () => false);
  return [collapsed, (next) => save(NAV_KEY, next ? "collapsed" : null)];
}
