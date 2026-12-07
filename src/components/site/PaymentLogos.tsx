import Image from "next/image";

/**
 * Payment methods for the footer, each as a white chip with its own mark.
 * Mosan, TuQR and P24 use the supplied logos (public/brand). The card marks are simplified vector drawings — swap in the
 * official brand assets before launch if the schemes' guidelines require it.
 */

// Every chip has the same box (grid cell, fixed height); each mark is centred and sized to the same optical height.
const chip = "flex h-12 items-center justify-center rounded-xl bg-white";

function Visa() {
  return (
    <svg viewBox="0 0 64 22" className="h-5 w-auto" aria-hidden focusable="false">
      <text x="32" y="18" textAnchor="middle" fontFamily="Arial Black, Arial, Helvetica, sans-serif" fontWeight="900" fontStyle="italic" fontSize="21" letterSpacing="-0.5" fill="#1A1F71">
        VISA
      </text>
    </svg>
  );
}

function Mastercard() {
  return (
    <svg viewBox="0 0 40 26" className="h-7 w-auto" aria-hidden focusable="false">
      <defs>
        <clipPath id="mc-left">
          <circle cx="14" cy="13" r="12" />
        </clipPath>
      </defs>
      <circle cx="14" cy="13" r="12" fill="#EB001B" />
      <circle cx="26" cy="13" r="12" fill="#F79E1B" />
      <circle cx="26" cy="13" r="12" fill="#FF5F00" clipPath="url(#mc-left)" />
    </svg>
  );
}

function UnionPay() {
  return (
    <svg viewBox="0 0 34 24" className="h-7 w-auto" aria-hidden focusable="false">
      <path d="M8 1h9.5L12.5 23H3z" fill="#E21836" />
      <path d="M16 1h9.5L20.5 23H11z" fill="#00447C" />
      <path d="M24 1h8.5L27.5 23H19z" fill="#007B84" />
    </svg>
  );
}

const MARKS = [
  { name: "VISA", node: <Visa /> },
  { name: "Mastercard", node: <Mastercard /> },
  { name: "UnionPay", node: <UnionPay /> },
] as const;

const APPS = [
  { name: "Mosan", src: "/brand/pay-mosan.webp", rounded: "rounded-lg" },
  { name: "TuQR", src: "/brand/pay-tuqr.webp", rounded: "rounded-full" },
  { name: "P24", src: "/brand/pay-p24.webp", rounded: "" },
] as const;

export function PaymentLogos() {
  return (
    <ul className="mt-5 grid max-w-xs grid-cols-3 gap-2.5">
      {MARKS.map(({ name, node }) => (
        <li key={name} className={chip}>
          <span className="sr-only">{name}</span>
          {node}
        </li>
      ))}
      {APPS.map(({ name, src, rounded }) => (
        <li key={name} className={chip}>
          <span className="sr-only">{name}</span>
          <Image src={src} alt="" width={32} height={32} className={`size-8 ${rounded}`} />
        </li>
      ))}
    </ul>
  );
}
