"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLinks({ tabs }: { tabs: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav>
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className={path === t.href || path.startsWith(`${t.href}/`) ? "on" : ""}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
