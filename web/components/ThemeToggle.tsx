"use client";

import { setTheme, useTheme } from "../lib/theme";
import Icon from "./Icons";

/** Day / night pill: the moon (or sun) and the mode it switches to. */
export default function ThemeToggle() {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button className="pill glass theme-toggle" onClick={() => setTheme(next)} aria-label={`Switch to ${next === "dark" ? "night" : "day"}`}>
      <Icon name={next === "dark" ? "moon" : "sun"} size={20} />
      <span>{next === "dark" ? "Night" : "Day"}</span>
    </button>
  );
}
