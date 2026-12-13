import { useCallback, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { THEMES, currentMode, currentTheme, toggleMode, toggles as hasTwoLooks } from "../lib/theme.js";

export function ThemeToggle() {
  // Read once and keep a copy: the theme is an attribute on <html>, not React state.
  const [theme] = useState(currentTheme);
  const [dark] = useState(() => currentMode() === "dark");
  // A theme with one look has nothing to flip, so the button steps out of the way
  // rather than sitting there doing nothing. The switcher lives in Settings.
  const entry = THEMES.find((candidate) => candidate.id === theme);
  const toggles = entry ? hasTwoLooks(entry) : true;

  // This press does not flip the icon in place: it unloads the page, which comes
  // back with the other side of the palette already painted.
  const toggle = useCallback(() => toggleMode(), []);

  if (!toggles) return null;

  return (
    <div className="theme-toggle-host">
      <button
        type="button"
        className="theme-toggle"
        id="webui-theme-toggle"
        aria-pressed={dark}
        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
        onClick={toggle}
      >
        <Sun className="theme-toggle__icon theme-toggle__sun" size={20} aria-hidden="true" />
        <Moon className="theme-toggle__icon theme-toggle__moon" size={18} aria-hidden="true" />

      </button>
    </div>
  );
}
