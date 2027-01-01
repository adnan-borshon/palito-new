import type { CareProfile } from "./care.ts";
import { normalizeLocale, t } from "./i18n.ts";
import type { PresentationIcon } from "./workspace-presentation.ts";

export type WorkspaceArea = "care" | "finance" | "operations" | "inbox";
export interface WorkspaceLink {
  area: WorkspaceArea;
  href: "/care" | "/finance" | "/operations" | "/inbox";
  label: string;
}

export interface SidebarNavItem {
  id: string;
  area: WorkspaceArea | "admin-identity";
  href: string;
  label: string;
  icon: PresentationIcon;
  matchPathname: string;
  matchParam?: { key: "view" | "tab" | "section"; value: string; defaultWhenMissing?: boolean };
}

export interface SidebarNavGroup {
  id: string;
  label: string;
  items: SidebarNavItem[];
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

  if (!roles.size || isVet) {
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

export function isSidebarItemActive(
  item: SidebarNavItem,
  pathname: string,
  searchParams?: { get(name: string): string | null } | Record<string, string | undefined>,
): boolean {
  if (pathname !== item.matchPathname) return false;
  if (!item.matchParam) return true;
  const raw =
    searchParams && typeof (searchParams as { get?: unknown }).get === "function"
      ? (searchParams as { get(name: string): string | null }).get(item.matchParam.key)
      : (searchParams as Record<string, string | undefined> | undefined)?.[item.matchParam.key] ?? null;
  if (!raw) return !!item.matchParam.defaultWhenMissing;
  return raw === item.matchParam.value;
}

export function workspaceSidebarGroups(
  profile: WorkspaceNavProfile | null,
  platform: "web" | "mobile" = "web",
): SidebarNavGroup[] {
  if (!profile) return [];
  const locale = normalizeLocale(profile.locale);
  const roles = new Set(profile.memberships.map((member) => member.role));
  const features = profile.features ?? {};
  const isAdmin = roles.has("ADMIN");
  const isVet = roles.has("VET");
  const isBank = roles.has("BANK_STAFF");
  const isInsurer = roles.has("INSURER_STAFF");
  const isFarmer = !roles.size;

  const groups: SidebarNavGroup[] = [];

  if (isFarmer) {
    groups.push({
      id: "farm-herd",
      label: t(locale, "খামার ও পশু", "Farm & Herd"),
      items: [
        {
          id: "farmer-overview",
          area: "care",
          href: "/care",
          label: t(locale, "প্রধান পাতা", "Overview"),
          icon: "layout-dashboard",
          matchPathname: "/care",
          matchParam: { key: "view", value: "home", defaultWhenMissing: true },
        },
        {
          id: "farmer-animals",
          area: "care",
          href: "/care?view=animals",
          label: t(locale, "খামার ও পশু", "Farms & Herd"),
          icon: "paw",
          matchPathname: "/care",
          matchParam: { key: "view", value: "animals" },
        },
        {
          id: "farmer-visits",
          area: "care",
          href: "/care?view=visits",
          label: t(locale, "ভিজিট ও পরামর্শ", "Visits"),
          icon: "calendar",
          matchPathname: "/care",
          matchParam: { key: "view", value: "visits" },
        },
        {
          id: "farmer-prescriptions",
          area: "care",
          href: "/care?view=prescriptions",
          label: t(locale, "প্রেসক্রিপশন", "Prescriptions"),
          icon: "file-check",
          matchPathname: "/care",
          matchParam: { key: "view", value: "prescriptions" },
        },
      ],
    });

    const serviceItems: SidebarNavItem[] = [
      {
        id: "farmer-find-vet",
        area: "care",
        href: "/care?view=vets",
        label: t(locale, "পশুচিকিৎসক খুঁজুন", "Find a Vet"),
        icon: "stethoscope",
        matchPathname: "/care",
        matchParam: { key: "view", value: "vets" },
      },
    ];
    if (features.vaccines) {
      serviceItems.push({
        id: "farmer-vaccines",
        area: "care",
        href: "/care?view=vaccines",
        label: t(locale, "টিকার তালিকা", "Vaccine Schedule"),
        icon: "shield-check",
        matchPathname: "/care",
        matchParam: { key: "view", value: "vaccines" },
      });
    }
    if (features.alerts) {
      serviceItems.push({
        id: "farmer-alerts",
        area: "care",
        href: "/care?view=alerts",
        label: t(locale, "রোগের সতর্কতা", "Disease Alerts"),
        icon: "shield-alert",
        matchPathname: "/care",
        matchParam: { key: "view", value: "alerts" },
      });
    }
    if (features.vetAdvisory) {
      serviceItems.push({
        id: "farmer-advisory",
        area: "care",
        href: "/care?view=advisory",
        label: t(locale, "এআই পশু পরিচর্যা", "Vet Advisory"),
        icon: "scan",
        matchPathname: "/care",
        matchParam: { key: "view", value: "advisory" },
      });
    }
    if (features.extensionsSandbox) {
      serviceItems.push({
        id: "farmer-pharmacy",
        area: "care",
        href: "/care?view=pharmacy",
        label: t(locale, "ফার্মেসি ও অর্ডার", "Pharmacy & Orders"),
        icon: "shopping-bag",
        matchPathname: "/care",
        matchParam: { key: "view", value: "pharmacy" },
      });
    }
    if (features.educationalContent || features.extensionsSandbox) {
      serviceItems.push({
        id: "farmer-content",
        area: "care",
        href: "/care?view=content",
        label: t(locale, "তথ্যভাণ্ডার", "Knowledge Hub"),
        icon: "book-open",
        matchPathname: "/care",
        matchParam: { key: "view", value: "content" },
      });
    }
    groups.push({
      id: "health-services",
      label: t(locale, "স্বাস্থ্য ও সেবা", "Health & Services"),
      items: serviceItems,
    });

    if (features.financeSandbox) {
      groups.push({
        id: "farmer-finance",
        label: t(locale, "আর্থিক সেবা", "Financial Services"),
        items: [
          {
            id: "farmer-wallet",
            area: "finance",
            href: "/finance?tab=wallet",
            label: t(locale, "ওয়ালেট ও লেজার", "Wallet & Ledger"),
            icon: "wallet",
            matchPathname: "/finance",
            matchParam: { key: "tab", value: "wallet", defaultWhenMissing: true },
          },
          {
            id: "farmer-loans",
            area: "finance",
            href: "/finance?tab=loans",
            label: t(locale, "কৃষি ঋণ", "Loans"),
            icon: "landmark",
            matchPathname: "/finance",
            matchParam: { key: "tab", value: "loans" },
          },
          {
            id: "farmer-valuations",
            area: "finance",
            href: "/finance?tab=valuations",
            label: t(locale, "মূল্যায়নের অনুরোধ", "Valuations"),
            icon: "file-check",
            matchPathname: "/finance",
            matchParam: { key: "tab", value: "valuations" },
          },
          {
            id: "farmer-insurance",
            area: "finance",
            href: "/finance?tab=insurance",
            label: t(locale, "বীমা ও দাবি", "Insurance & Claims"),
            icon: "shield-check",
            matchPathname: "/finance",
            matchParam: { key: "tab", value: "insurance" },
          },
        ],
      });
    }
  }

  if (isVet) {
    const clinicalItems: SidebarNavItem[] = [
      {
        id: "vet-triage",
        area: "care",
        href: "/care",
        label: t(locale, "ট্রায়াজ ও অনুরোধ", "Triage & Requests"),
        icon: "stethoscope",
        matchPathname: "/care",
        matchParam: { key: "view", value: "home", defaultWhenMissing: true },
      },
      {
        id: "vet-visits",
        area: "care",
        href: "/care?view=visits",
        label: t(locale, "ভিজিট ও পরামর্শ", "Consultations"),
        icon: "calendar",
        matchPathname: "/care",
        matchParam: { key: "view", value: "visits" },
      },
      {
        id: "vet-schedule",
        area: "care",
        href: "/care?view=schedule",
        label: t(locale, "আমার সময়সূচি", "My Schedule"),
        icon: "clock",
        matchPathname: "/care",
        matchParam: { key: "view", value: "schedule" },
      },
    ];
    if (features.alerts) {
      clinicalItems.push({
        id: "vet-alerts",
        area: "care",
        href: "/care?view=alerts",
        label: t(locale, "রোগের সতর্কতা", "Disease Alerts"),
        icon: "shield-alert",
        matchPathname: "/care",
        matchParam: { key: "view", value: "alerts" },
      });
    }
    clinicalItems.push({
      id: "vet-prescriptions",
      area: "care",
      href: "/care?view=prescriptions",
      label: t(locale, "প্রেসক্রিপশন", "Prescriptions"),
      icon: "file-check",
      matchPathname: "/care",
      matchParam: { key: "view", value: "prescriptions" },
    });
    groups.push({
      id: "vet-clinical",
      label: t(locale, "ক্লিনিক্যাল ডেস্ক", "Clinical Desk"),
      items: clinicalItems,
    });

    const vetResourceItems: SidebarNavItem[] = [];
    if (features.financeSandbox) {
      vetResourceItems.push({
        id: "vet-claim-reviews",
        area: "finance",
        href: "/finance",
        label: t(locale, "বীমা ক্লিনিক্যাল রিভিউ", "Claim Reviews"),
        icon: "shield-check",
        matchPathname: "/finance",
      });
    }
    if (features.extensionsSandbox) {
      vetResourceItems.push({
        id: "vet-pharmacy",
        area: "care",
        href: "/care?view=pharmacy",
        label: t(locale, "ফার্মেসি ও অর্ডার", "Pharmacy & Orders"),
        icon: "shopping-bag",
        matchPathname: "/care",
        matchParam: { key: "view", value: "pharmacy" },
      });
    }
    if (features.educationalContent || features.extensionsSandbox) {
      vetResourceItems.push({
        id: "vet-content",
        area: "care",
        href: "/care?view=content",
        label: t(locale, "তথ্যভাণ্ডার", "Knowledge Hub"),
        icon: "book-open",
        matchPathname: "/care",
        matchParam: { key: "view", value: "content" },
      });
    }
    if (vetResourceItems.length > 0) {
      groups.push({
        id: "vet-resources",
        label: t(locale, "সেবা ও তথ্য", "Resources & Reviews"),
        items: vetResourceItems,
      });
    }
  }

  if (isBank && features.financeSandbox) {
    groups.push({
      id: "bank-credit",
      label: t(locale, "ঋণ ও মূল্যায়ন ডেস্ক", "Credit & Underwriting"),
      items: [
        {
          id: "bank-all-loans",
          area: "finance",
          href: "/finance?tab=all",
          label: t(locale, "সব ঋণ", "All Loans"),
          icon: "landmark",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "all", defaultWhenMissing: true },
        },
        {
          id: "bank-submitted",
          area: "finance",
          href: "/finance?tab=SUBMITTED",
          label: t(locale, "ঋণ আবেদন", "Loan Applications"),
          icon: "clock",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "SUBMITTED" },
        },
        {
          id: "bank-active",
          area: "finance",
          href: "/finance?tab=ACTIVE",
          label: t(locale, "সক্রিয় ঋণ", "Active Loans"),
          icon: "check",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "ACTIVE" },
        },
        {
          id: "bank-settled",
          area: "finance",
          href: "/finance?tab=SETTLED",
          label: t(locale, "নিষ্পত্তি ঋণ", "Settled Loans"),
          icon: "shield-check",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "SETTLED" },
        },
        {
          id: "bank-requests",
          area: "finance",
          href: "/finance?tab=requests",
          label: t(locale, "মূল্যায়নের অনুরোধ", "Valuation Requests"),
          icon: "file-check",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "requests" },
        },
        {
          id: "bank-valuations",
          area: "finance",
          href: "/finance?tab=valuations",
          label: t(locale, "মূল্যায়ন ও ঝুঁকি", "Valuations & Risk"),
          icon: "bar-chart-3",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "valuations" },
        },
      ],
    });
  }

  if (isInsurer && features.financeSandbox) {
    groups.push({
      id: "insurer-desk",
      label: t(locale, "বীমা ও দাবি ডেস্ক", "Policies & Claims"),
      items: [
        {
          id: "insurer-overview",
          area: "finance",
          href: "/finance?tab=all",
          label: t(locale, "বীমা সারসংক্ষেপ", "Overview"),
          icon: "shield-check",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "all", defaultWhenMissing: true },
        },
        {
          id: "insurer-submitted",
          area: "finance",
          href: "/finance?tab=SUBMITTED",
          label: t(locale, "পলিসি আবেদন", "Policy Applications"),
          icon: "clock",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "SUBMITTED" },
        },
        {
          id: "insurer-active",
          area: "finance",
          href: "/finance?tab=ACTIVE",
          label: t(locale, "সক্রিয় পলিসি", "Active Policies"),
          icon: "check",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "ACTIVE" },
        },
        {
          id: "insurer-claims",
          area: "finance",
          href: "/finance?tab=claims",
          label: t(locale, "দাবি পর্যালোচনা", "Claims Review"),
          icon: "file-check",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "claims" },
        },
      ],
    });
  }

  if (isAdmin) {
    const opsItems: SidebarNavItem[] = [
      {
        id: "admin-overview",
        area: "operations",
        href: "/operations?section=overview",
        label: t(locale, "সিস্টেম অবস্থা", "System Overview"),
        icon: "activity",
        matchPathname: "/operations",
        matchParam: { key: "section", value: "overview", defaultWhenMissing: true },
      },
      {
        id: "admin-users",
        area: "operations",
        href: "/operations?section=users",
        label: t(locale, "ব্যবহারকারী ও অ্যাক্সেস", "Users & Access"),
        icon: "users",
        matchPathname: "/operations",
        matchParam: { key: "section", value: "users" },
      },
      {
        id: "admin-content",
        area: "operations",
        href: "/operations?section=content",
        label: t(locale, "শিক্ষামূলক কন্টেন্ট", "Content & Guides"),
        icon: "book-open",
        matchPathname: "/operations",
        matchParam: { key: "section", value: "content" },
      },
    ];
    if (features.extensionsSandbox) {
      opsItems.push({
        id: "admin-pharmacy",
        area: "operations",
        href: "/operations?section=pharmacy",
        label: t(locale, "ফার্মেসি ও অর্ডার", "Pharmacy & Orders"),
        icon: "shopping-bag",
        matchPathname: "/operations",
        matchParam: { key: "section", value: "pharmacy" },
      });
    }
    opsItems.push(
      {
        id: "admin-support",
        area: "operations",
        href: "/operations?section=support",
        label: t(locale, "সহায়তা ইনবক্স", "Support Inbox"),
        icon: "help-circle",
        matchPathname: "/operations",
        matchParam: { key: "section", value: "support" },
      },
      {
        id: "admin-audit",
        area: "operations",
        href: "/operations?section=audit",
        label: t(locale, "অডিট লগ", "Audit Log"),
        icon: "file-check",
        matchPathname: "/operations",
        matchParam: { key: "section", value: "audit" },
      },
      {
        id: "admin-reports",
        area: "operations",
        href: "/operations?section=reports",
        label: t(locale, "প্রতিবেদন", "Reports"),
        icon: "bar-chart-3",
        matchPathname: "/operations",
        matchParam: { key: "section", value: "reports" },
      },
    );
    groups.push({
      id: "admin-ops",
      label: t(locale, "অপারেশনস কনসোল", "Operations Console"),
      items: opsItems,
    });

    const govItems: SidebarNavItem[] = [];
    if (features.financeSandbox) {
      govItems.push(
        {
          id: "admin-finance-lending",
          area: "finance",
          href: "/finance?tab=lending",
          label: t(locale, "আর্থিক লেজার ও ঋণ", "Lending & Ledger"),
          icon: "landmark",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "lending", defaultWhenMissing: true },
        },
        {
          id: "admin-finance-insurance",
          area: "finance",
          href: "/finance?tab=insurance",
          label: t(locale, "বীমা পোর্টফোলিও", "Insurance Portfolio"),
          icon: "shield-check",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "insurance" },
        },
        {
          id: "admin-finance-reconcile",
          area: "finance",
          href: "/finance?tab=reconcile",
          label: t(locale, "লেজার সমন্বয়", "Ledger Reconciliation"),
          icon: "bar-chart-3",
          matchPathname: "/finance",
          matchParam: { key: "tab", value: "reconcile" },
        },
      );
    }
    if (platform === "web") {
      govItems.push({
        id: "admin-staff-access",
        area: "admin-identity",
        href: "/identity/admin",
        label: t(locale, "স্টাফ ও অ্যাক্সেস প্রশাসন", "Staff & Access Admin"),
        icon: "shield-check",
        matchPathname: "/identity/admin",
      });
    }
    if (govItems.length > 0) {
      groups.push({
        id: "admin-governance",
        label: t(locale, "প্রশাসন ও অর্থ", "Governance & Finance"),
        items: govItems,
      });
    }
  }

  groups.push({
    id: "communication",
    label: t(locale, "যোগাযোগ ও সহায়তা", "Inbox & Support"),
    items: [
      {
        id: "shared-inbox",
        area: "inbox",
        href: "/inbox",
        label: t(locale, "বিজ্ঞপ্তি ও সহায়তা", "Inbox & Support"),
        icon: "bell",
        matchPathname: "/inbox",
      },
    ],
  });

  return groups;
}
