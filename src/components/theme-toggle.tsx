import { Icon } from "../lib/icon";
import { useCopy } from "../lib/language";
import { chooseTheme, useTheme } from "../lib/theme";

const COPY = {
  en: {
    dark: "dark",
    light: "light",
    switchTo: (name: string) => `Switch to ${name} mode`,
  },
  fr: {
    dark: "sombre",
    light: "clair",
    switchTo: (name: string) => `Passer en mode ${name}`,
  },
};

/** The header's sun/moon pill: names and shows the theme it switches to. */
export const ThemeToggle = () => {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  const t = useCopy(COPY);

  return (
    <button
      type="button"
      className="btn btn--pill theme-toggle"
      aria-label={t.switchTo(t[next])}
      onClick={() => chooseTheme(next)}
    >
      <span className="icon-swap">
        <span data-off={next === "dark" ? undefined : ""}>
          <Icon name="moon" size={16} />
        </span>
        <span data-off={next === "dark" ? "" : undefined}>
          <Icon name="sun" size={16} />
        </span>
      </span>
      <span className="theme-toggle__text">{t[next]}</span>
    </button>
  );
};
