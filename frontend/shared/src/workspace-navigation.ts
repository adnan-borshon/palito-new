import type { CareProfile } from "./care.ts";

export type WorkspaceArea = "care" | "finance" | "operations";
export interface WorkspaceLink {
  area: WorkspaceArea;
  href: "/care" | "/finance" | "/operations";
  label: string;
}

export function workspaceLinks(profile: CareProfile | null): WorkspaceLink[] {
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
  return links;
}
