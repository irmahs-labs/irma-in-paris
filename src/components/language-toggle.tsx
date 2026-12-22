import {
  LANGUAGE_NAMES,
  LANGUAGES,
  chooseLanguage,
  useCopy,
  useLanguage,
} from "../lib/language";

const COPY = {
  en: {
    label: "Language",
    switchTo: (name: string) => `Switch to ${name}`,
  },
  fr: {
    label: "Langue",
    switchTo: (name: string) => `Passer en ${name}`,
  },
};

/**
 * The header's EN/FR pill, beside the theme toggle: the page's language
 * pressed, the other one a press away. The choice is shared with every
 * irmahs.dev app.
 */
export const LanguageToggle = () => {
  const language = useLanguage();
  const t = useCopy(COPY);

  return (
    <fieldset aria-label={t.label} className="lang-toggle">
      {LANGUAGES.map((option) => (
        <button
          // The visible code first, so voice control can say "click EN"
          aria-label={`${option.toUpperCase()}, ${LANGUAGE_NAMES[option]}`}
          aria-pressed={option === language}
          className="lang-toggle__option"
          key={option}
          lang={option}
          onClick={() => chooseLanguage(option)}
          title={LANGUAGE_NAMES[option]}
          type="button"
        >
          {option.toUpperCase()}
        </button>
      ))}
    </fieldset>
  );
};

/**
 * The same choice as one small button, for a phone's header: it shows the
 * page's language, and pressing it switches to the other.
 */
export const LanguageSwitch = () => {
  const language = useLanguage();
  const next = language === "en" ? "fr" : "en";
  const t = useCopy(COPY);

  return (
    <button
      type="button"
      className="btn btn--pill"
      // The visible code first, so voice control can say "click EN"
      aria-label={`${language.toUpperCase()}, ${t.switchTo(LANGUAGE_NAMES[next])}`}
      onClick={() => chooseLanguage(next)}
    >
      {language.toUpperCase()}
    </button>
  );
};
