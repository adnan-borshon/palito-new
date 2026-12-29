import type { CareProfile } from "./care.ts";
import { normalizeLocale, t } from "./i18n.ts";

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

export function resolveDefaultWorkspaceHref(
  profile: WorkspaceNavProfile | null,
): "/care" | "/finance" | "/operations" | "/inbox" | "/identity" {
  if (!profile) return "/identity";
  const roles = new Set(profile.memberships.map((member) => member.role));
  if (roles.has("ADMIN")) return "/operations";
  if (roles.has("BANK_STAFF") || roles.has("INSURER_STAFF")) {
    return profile.features?.financeSandbox ? "/finance" : "/inbox";
  }
  if (roles.has("VET") || !roles.size) return "/care";
  const links = workspaceLinks(profile);
  return links[0]?.href ?? "/inbox";
}

export function workspaceLinks(profile: WorkspaceNavProfile | null): WorkspaceLink[] {
  if (!profile) return [];
  const locale = normalizeLocale(profile.locale);
  const roles = new Set(profile.memberships.map((member) => member.role));
  const isVet = roles.has("VET");
  const isBank = roles.has("BANK_STAFF");
  const isInsurer = roles.has("INSURER_STAFF");
  const isAdmin = roles.has("ADMIN");
  const links: WorkspaceLink[] = [];

  if (!roles.size || isVet || profile.features?.alerts || profile.features?.partnerships) {
    links.push({
      area: "care",
      href: "/care",
      label: isVet
        ? t(locale, "ক্লিনিক্যাল ডেস্ক", "Clinical Desk")
        : t(locale, "খামার ও পশু সেবা", "Farm & Herd Care"),
    });
  }

  if (profile.features?.financeSandbox) {
    const financeLabel = isBank
      ? t(locale, "ঋণ ও মূল্যায়ন ডেস্ক", "Credit & Underwriting")
      : isInsurer
        ? t(locale, "বীমা ও দাবি ডেস্ক", "Policies & Claims")
        : isVet
          ? t(locale, "বীমা ক্লিনিক্যাল রিভিউ", "Claim Reviews")
          : isAdmin
            ? t(locale, "আর্থিক লেজার", "Financial Ledger")
            : t(locale, "আর্থিক সেবা", "Financial Services");
    links.push({ area: "finance", href: "/finance", label: financeLabel });
  }

  if (isAdmin) {
    links.push({
      area: "operations",
      href: "/operations",
      label: t(locale, "অপারেশনস কনসোল", "Operations Console"),
    });
  }

  links.push({
    area: "inbox",
    href: "/inbox",
    label: t(locale, "বিজ্ঞপ্তি ও সহায়তা", "Inbox & Support"),
  });

  return links;
}
