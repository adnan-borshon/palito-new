'use client';

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CareAction, CareCard, CareMetric, CareProfile } from "@palito/shared/care";
import { workspaceLinks, type WorkspaceArea } from "@palito/shared/workspace-navigation";
import { Button, KpiCard, WebIcon, type IconName } from "@/components/ui";

const workspaceIcons: Record<WorkspaceArea, IconName> = {
  care: "stethoscope",
  finance: "landmark",
  operations: "shield-check",
  inbox: "bell",
};

export function WorkspaceLayout({
  area, profile, title, refresh, busy, children,
}: {
  area: WorkspaceArea;
  profile: CareProfile | null;
  title: string;
  refresh: CareAction;
  busy: boolean;
  children: ReactNode;
}) {
  const links = workspaceLinks(profile);
  const admin = profile?.memberships.some(member => member.role === "ADMIN");
  return (
    <div className="palito-workspace min-h-dvh bg-[#F8FAFC] text-[#1F2937]">
      <header className="border-b border-[#D8E9DE] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link href="/identity" prefetch={false} aria-label="পালিতো · Palito" className="flex shrink-0 items-center gap-2 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-[#15803D]">
            <Image src="/images/palito-mark.png" alt="" width={36} height={36} className="object-contain" />
            <span className="text-xl font-bold text-[#0F602D]">পালিতো · Palito</span>
          </Link>
          {profile && <span className="min-w-0 max-w-full break-words rounded-lg bg-[#EBF4EE] px-3 py-1.5 text-sm font-semibold text-[#0F602D]">{profile.displayName}</span>}
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-4 sm:px-8 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8 lg:py-8">
        <nav aria-label="Palito workspaces" className="flex flex-wrap content-start gap-1 self-start lg:sticky lg:top-6 lg:flex-col">
          {links.map(link => (
            <Link key={link.area} href={link.href} prefetch={false} aria-current={area === link.area ? "page" : undefined}
              className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#EBF4EE] aria-[current=page]:bg-[#EBF4EE] aria-[current=page]:text-[#0F602D] focus-visible:outline-2 focus-visible:outline-[#15803D]">
              <WebIcon name={workspaceIcons[link.area]} className="h-4 w-4 shrink-0" /> {link.label}
            </Link>
          ))}
          <Link href="/identity" prefetch={false} className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#EBF4EE]">
            <WebIcon name="user" className="h-4 w-4 shrink-0" /> Sign-in &amp; account
          </Link>
          {!profile && <Link href="/identity/staff" prefetch={false} className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#EBF4EE]">
            <WebIcon name="shield-check" className="h-4 w-4 shrink-0" /> Staff MFA sign-in
          </Link>}
          {area === "operations" && admin && <Link href="/identity/admin" prefetch={false} className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-[#EBF4EE]">
            <WebIcon name="users" className="h-4 w-4 shrink-0" /> Identity administration
          </Link>}
        </nav>
        <main className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#D8E9DE] bg-[#EBF4EE] p-4 sm:p-6">
            <h1 className="min-w-0 max-w-full break-words text-2xl font-bold text-[#0F602D] sm:text-3xl">{title}</h1>
            <Button variant="outline" className="min-h-11" icon="refresh" disabled={busy} onClick={refresh.run}>{refresh.label}</Button>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}

const metricIcons: Record<CareMetric["kind"], IconName> = {
  farm: "layout-dashboard", animal: "paw", visit: "calendar", request: "file-check",
};
export function WorkspaceOverview({ metrics }: { metrics: readonly CareMetric[] }) {
  return <section aria-label="Care overview" className="grid grid-cols-2 gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3">
    {metrics.map(metric => <KpiCard key={metric.kind} label={metric.label} value={metric.value} icon={metricIcons[metric.kind]} />)}
  </section>;
}

export function WorkspaceActions({ actions, busy }: { actions: readonly CareAction[]; busy: boolean }) {
  return actions.length ? (
    <div className={actions.length > 4
      ? "grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3"
      : "flex flex-wrap gap-3"}>
      {actions.map(action => (
        <Button key={action.label} variant={action.urgent ? "primary" : "secondary"} className="min-h-11 min-w-0 whitespace-normal wrap-anywhere text-center" disabled={busy} onClick={action.run}>
          {action.label}
        </Button>
      ))}
    </div>
  ) : null;
}

export function WorkspaceRecords({ cards, busy }: { cards: readonly CareCard[]; busy: boolean }) {
  return <div className="grid gap-4 xl:grid-cols-2">
    {cards.map(card => (
      <article className="min-w-0 space-y-3 rounded-[16px] border border-[#E2E8F0] bg-white p-4 sm:p-5" key={card.id}>
        <h2 className="break-words text-lg font-semibold">{card.title}</h2>
        {card.lines.map((line, i) => <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#475569]" key={i}>{line}</p>)}
        <WorkspaceActions actions={card.actions} busy={busy} />
      </article>
    ))}
  </div>;
}
