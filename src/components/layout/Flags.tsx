import type { Locale } from "@/i18n/routing";

/**
 * Small country flags as inline SVG. Emoji flags are not used because Windows shows them as plain letters.
 * English → United Kingdom, Tetun → Timor-Leste, Portuguese → Portugal, Indonesian → Indonesia.
 */
export function Flag({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <svg viewBox="0 0 24 16" className={className} aria-hidden="true" focusable="false">
      {FLAGS[locale]}
    </svg>
  );
}

const FLAGS: Record<Locale, React.ReactNode> = {
  en: (
    <>
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0 24 16M24 0 0 16" stroke="#fff" strokeWidth="3.2" />
      <path d="M0 0 24 16M24 0 0 16" stroke="#C8102E" strokeWidth="1.4" />
      <path d="M12 0V16M0 8H24" stroke="#fff" strokeWidth="5.4" />
      <path d="M12 0V16M0 8H24" stroke="#C8102E" strokeWidth="3.2" />
    </>
  ),
  tet: (
    <>
      <rect width="24" height="16" fill="#DC241F" />
      <path d="M0 0 12 8 0 16Z" fill="#FFC726" />
      <path d="M0 0 7 8 0 16Z" fill="#000" />
      <polygon points="2.6,5.9 3.2,7.5 4.9,7.6 3.6,8.6 4.1,10.2 2.6,9.3 1.1,10.2 1.6,8.6 0.3,7.6 2,7.5" fill="#fff" />
    </>
  ),
  pt: (
    <>
      <rect width="24" height="16" fill="#FF0000" />
      <rect width="9.6" height="16" fill="#006600" />
      <circle cx="9.6" cy="8" r="2.8" fill="#FFCC00" />
      <circle cx="9.6" cy="8" r="1.6" fill="#fff" stroke="#003399" strokeWidth="0.6" />
    </>
  ),
  id: (
    <>
      <rect width="24" height="8" fill="#E70011" />
      <rect y="8" width="24" height="8" fill="#fff" />
    </>
  ),
};
