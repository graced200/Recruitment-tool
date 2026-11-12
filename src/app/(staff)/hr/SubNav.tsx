"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function SubNav({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  const active = (href: string) => (href === "/hr" ? path === "/hr" || path.startsWith("/hr/jobs") || path.startsWith("/hr/candidates") : path.startsWith(href));
  return (
    <nav className="tabs">
      {links.map((l) => <Link key={l.href} href={l.href} className={active(l.href) ? "on" : ""}>{l.label}</Link>)}
    </nav>
  );
}
