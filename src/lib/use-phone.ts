import { useSyncExternalStore } from "react";

// The width the phone rules in src/styles.css start at
const PHONE = "(max-width: 600px)";

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(PHONE);

  query.addEventListener("change", onChange);

  return () => query.removeEventListener("change", onChange);
};

const isPhone = () => window.matchMedia(PHONE).matches;

/** Whether the window is as narrow as a phone, kept up as it is resized or turned. */
export const usePhone = () => useSyncExternalStore(subscribe, isPhone);
