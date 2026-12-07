import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/** Locale-aware drop-ins for next/link & next/navigation. Always import these in UI code. */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
