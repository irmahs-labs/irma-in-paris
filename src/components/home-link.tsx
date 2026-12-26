import { useCopy } from "../lib/language";

const COPY = {
  en: { back: "Back to irmahs.dev" },
  fr: { back: "Retour à irmahs.dev" },
};

/**
 * The way back to irmahs.dev, first in the header of the app's front page:
 * the gecko from its top bar, behind a back arrow. It opens in the same tab,
 * as the landing page opened this app.
 */
export const HomeLink = () => {
  const t = useCopy(COPY);

  return (
    <a
      href="https://irmahs.dev"
      className="home-link"
      aria-label={t.back}
      title={t.back}
    >
      <svg
        width="10"
        height="18"
        viewBox="0 0 10 18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M8 3L2 9l6 6" />
      </svg>
      <img src="/gecko.webp" alt="" width="32" height="32" />
    </a>
  );
};
