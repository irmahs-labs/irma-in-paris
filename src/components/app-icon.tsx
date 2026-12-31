/**
 * The app's own icon, a map with a pin: the same picture as its icon on
 * irmahs.dev's desktop (IrmaOS), and the favicon.
 */
export const AppIcon = ({ size = 40 }: { size?: number }) => (
  <img src="/favicon.png" alt="" width={size} height={size} />
);
