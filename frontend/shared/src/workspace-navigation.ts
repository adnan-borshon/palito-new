import type { CareProfile } from "./care.ts";

export type WorkspaceArea = "care" | "finance" | "operations" | "inbox";
export interface WorkspaceLink {
  area: WorkspaceArea;
  href: "/care" | "/finance" | "/operations" | "/inbox";
  label: string;
}

export type WorkspaceNavProfile = Pick<
  CareProfile,
  "userId" | "displayName" | "locale" | "memberships"
> & {
  features?: Partial<NonNullable<CareProfile["features"]>>;
};

export function workspaceLinks(profile: WorkspaceNavProfile | null): WorkspaceLink[] {
  if (!profile) return [];
  const roles = new Set(profile.memberships.map(member => member.role));
  const links: WorkspaceLink[] = [];
  if (!roles.size || roles.has("VET") || profile.features?.alerts || profile.features?.partnerships) {
    links.push({ area: "care", href: "/care", label: "খামার ও চিকিৎসা · Farm & care" });
  }
  if (profile.features?.financeSandbox) {
    links.push({ area: "finance", href: "/finance", label: "আর্থিক সেবা · Financial services" });
  }
  if (roles.has("ADMIN")) {
    links.push({ area: "operations", href: "/operations", label: "প্রশাসন · Administration" });
  }
  links.push({ area: "inbox", href: "/inbox", label: "বিজ্ঞপ্তি ও সহায়তা · Inbox & support" });
  return profile.locale === "en" ? links.map(link => ({ ...link, label: link.label.split(" · ").at(-1)! })) : links;
}
