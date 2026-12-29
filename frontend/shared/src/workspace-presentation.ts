import type { CareAction, CareCard, CareProfile } from "./care.ts";

export type LiveRoleKey = "farmer" | "vet" | "bank" | "insurer" | "admin";

export type PresentationIcon =
  | "layout-dashboard"
  | "file-check"
  | "landmark"
  | "bell"
  | "user"
  | "calendar"
  | "paw"
  | "shield-check"
  | "users"
  | "book-open"
  | "bar-chart-3"
  | "scan"
  | "wallet"
  | "stethoscope"
  | "shopping-bag"
  | "radio"
  | "help-circle"
  | "activity"
  | "alert"
  | "check"
  | "clock"
  | "phone"
  | "plus"
  | "refresh"
  | "search"
  | "shield-alert"
  | "close";

export type PresentationTone =
  | "brand"
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info";

export type PresentationButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "danger";

export interface LiveRoleMeta {
  key: LiveRoleKey;
  labelBn: string;
  labelEn: string;
  subtitleBn: string;
  subtitleEn: string;
  icon: PresentationIcon;
}

const ROLE_META: Record<LiveRoleKey, LiveRoleMeta> = {
  admin: {
    key: "admin",
    labelBn: "প্রশাসক",
    labelEn: "Administrator",
    subtitleBn: "প্ল্যাটফর্ম গভর্ন্যান্স, শিক্ষা ও অপারেশনস কনসোল",
    subtitleEn: "Platform Governance, CMS & Operations Console",
    icon: "shield-check",
  },
  vet: {
    key: "vet",
    labelBn: "পশুচিকিৎসক",
    labelEn: "Veterinarian",
    subtitleBn: "ক্লিনিক্যাল ট্রায়াজ, টেলিমেডিসিন ও প্রেসক্রিপশন ডেস্ক",
    subtitleEn: "Clinical Triage, Telemedicine & Prescription Desk",
    icon: "stethoscope",
  },
  bank: {
    key: "bank",
    labelBn: "ব্যাংক",
    labelEn: "Bank",
    subtitleBn: "কৃষি ঋণ যাচাই ও পোর্টফোলিও ডেস্ক",
    subtitleEn: "Livestock Credit Underwriting & Loan Portfolio Desk",
    icon: "landmark",
  },
  insurer: {
    key: "insurer",
    labelBn: "বীমা প্রতিষ্ঠান",
    labelEn: "Insurer",
    subtitleBn: "পলিসি অনুমোদন, দাবি যাচাই ও সেটেলমেন্ট ডেস্ক",
    subtitleEn: "Policy Underwriting, Claim Verification & Settlement Desk",
    icon: "shield-check",
  },
  farmer: {
    key: "farmer",
    labelBn: "খামারি",
    labelEn: "Farmer",
    subtitleBn: "খামার ব্যবস্থাপনা, স্বাস্থ্য পাসপোর্ট ও আর্থিক সেবা পোর্টাল",
    subtitleEn: "Herd Management, Health Passport & Financial Services Portal",
    icon: "paw",
  },
};

export function resolveLiveRoleMeta(
  profile: Pick<CareProfile, "memberships"> | null | undefined,
): LiveRoleMeta {
  const roles = new Set((profile?.memberships ?? []).map((m) => m.role));
  if (roles.has("ADMIN")) return ROLE_META.admin;
  if (roles.has("VET")) return ROLE_META.vet;
  if (roles.has("BANK_STAFF")) return ROLE_META.bank;
  if (roles.has("INSURER_STAFF")) return ROLE_META.insurer;
  return ROLE_META.farmer;
}

export function formatLiveRoleLabel(
  meta: LiveRoleMeta,
  locale?: "bn" | "en",
): string {
  return locale === "en" ? meta.labelEn : `${meta.labelBn} · ${meta.labelEn}`;
}

export function formatLiveRoleSubtitle(
  meta: LiveRoleMeta,
  locale?: "bn" | "en",
): string {
  return locale === "en" ? meta.subtitleEn : meta.subtitleBn;
}

const STATUS_TONES: Record<string, { label: string; tone: PresentationTone }> = {
  APPROVED_AWAITING_PREMIUM: { label: "Awaiting Premium", tone: "warning" },
  ACTIVE: { label: "Active", tone: "success" },
  APPROVED: { label: "Approved", tone: "success" },
  ACCEPTED: { label: "Accepted", tone: "success" },
  COMPLETED: { label: "Completed", tone: "success" },
  SETTLED: { label: "Settled", tone: "success" },
  DISBURSED: { label: "Disbursed", tone: "success" },
  PAID: { label: "Paid", tone: "success" },
  PUBLISHED: { label: "Published", tone: "success" },
  VERIFIED: { label: "Verified", tone: "success" },
  CONNECTED: { label: "Connected", tone: "success" },
  RESOLVED: { label: "Resolved", tone: "success" },
  HANDED_OFF: { label: "Handed Off", tone: "success" },
  DELIVERED: { label: "Delivered", tone: "success" },
  OPEN: { label: "Open", tone: "brand" },
  BOOKED: { label: "Booked", tone: "info" },
  REQUESTED: { label: "Requested", tone: "warning" },
  IN_PROGRESS: { label: "In Progress", tone: "info" },
  SUBMITTED: { label: "Submitted", tone: "warning" },
  PENDING: { label: "Pending", tone: "warning" },
  QUEUED: { label: "Queued", tone: "info" },
  DRAFT: { label: "Draft", tone: "neutral" },
  MANUAL_REVIEW: { label: "Manual Review", tone: "warning" },
  VET_REVIEW: { label: "Vet Review", tone: "warning" },
  ACKNOWLEDGED: { label: "Acknowledged", tone: "info" },
  WAITING: { label: "Waiting", tone: "warning" },
  WARNING: { label: "Warning", tone: "warning" },
  SUSPECTED: { label: "Suspected", tone: "warning" },
  CONFIRMED: { label: "Confirmed", tone: "danger" },
  CRITICAL: { label: "Critical", tone: "danger" },
  URGENT: { label: "Urgent", tone: "danger" },
  HIGH: { label: "High", tone: "danger" },
  REJECTED: { label: "Rejected", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
  SUSPENDED: { label: "Suspended", tone: "danger" },
  REVOKED: { label: "Revoked", tone: "danger" },
  EXPIRED: { label: "Expired", tone: "danger" },
  UNAVAILABLE: { label: "Unavailable", tone: "danger" },
  DISCONNECTED: { label: "Disconnected", tone: "danger" },
  DECEASED: { label: "Deceased", tone: "danger" },
  FAILED: { label: "Failed", tone: "danger" },
  UNPAIRED: { label: "Unpaired", tone: "neutral" },
};

const STATUS_REGEX = new RegExp(
  `\\b(${Object.keys(STATUS_TONES).join("|")})\\b`,
);

export interface CardPresentation {
  icon: PresentationIcon;
  tone: PresentationTone;
  statusBadge: { label: string; tone: PresentationTone } | null;
  thumbnail: string | null;
}

export function classifyCardPresentation(
  card: Pick<CareCard, "id" | "title" | "lines" | "urgent" | "privateLines">,
): CardPresentation {
  const safeText = card.privateLines
    ? `${card.id} ${card.title}`
    : `${card.id} ${card.title} ${card.lines.join(" ")}`;
  const lower = safeText.toLowerCase();

  let statusBadge: { label: string; tone: PresentationTone } | null = null;
  if (card.urgent) {
    statusBadge = { label: "Urgent", tone: "danger" };
  } else {
    const match = STATUS_REGEX.exec(safeText);
    if (match?.[1]) {
      statusBadge = STATUS_TONES[match[1]] ?? null;
    } else if (/\bbooked\b/i.test(safeText)) {
      statusBadge = STATUS_TONES.BOOKED;
    } else if (/\bguidance ready\b/i.test(safeText)) {
      statusBadge = { label: "Ready", tone: "success" };
    } else if (/\bqueued\b/i.test(safeText)) {
      statusBadge = STATUS_TONES.QUEUED;
    } else if (/\bunread\b/i.test(safeText)) {
      statusBadge = { label: "Unread", tone: "info" };
    }
  }

  let icon: PresentationIcon = "file-check";
  let tone: PresentationTone = statusBadge?.tone ?? "brand";

  if (card.urgent) {
    icon = "alert";
    tone = "danger";
  } else if (/system health|outbox|worker/.test(lower)) {
    icon = "activity";
  } else if (/support request|help/.test(lower)) {
    icon = "help-circle";
    tone = statusBadge?.tone ?? "info";
  } else if (/push|notification|inbox|বিজ্ঞপ্তি|বার্তা/.test(lower)) {
    icon = "bell";
  } else if (/prescription|প্রেসক্রিপশন|medicine/.test(lower)) {
    icon = "file-check";
  } else if (/advisory|triage|\bai\b|guidance|পরামর্শ/.test(lower)) {
    icon = "scan";
    tone = statusBadge?.tone ?? "info";
  } else if (/sensor|telemetry|collar|battery|temperature/.test(lower)) {
    icon = "radio";
  } else if (/disease|warning|outbreak|alert|সতর্কতা/.test(lower)) {
    icon = "shield-alert";
    tone = statusBadge?.tone ?? "warning";
  } else if (/vaccine|vaccination|টিকা|booster/.test(lower)) {
    icon = "shield-check";
  } else if (/video|visit|appointment|slot|availability|ভিজিট|সাক্ষাৎ/.test(lower)) {
    icon = "calendar";
  } else if (/wallet|ledger|balance|ওয়ালেট/.test(lower)) {
    icon = "wallet";
  } else if (/loan|valuation|collateral|quote|settlement|installment|ঋণ|জামানত/.test(lower)) {
    icon = "landmark";
  } else if (/policy|claim|insur|বীমা|দাবি/.test(lower)) {
    icon = "shield-check";
  } else if (/product|order|cart|pharmacy|ওষুধ|বাজার/.test(lower)) {
    icon = "shopping-bag";
  } else if (/content|article|education|শিক্ষা/.test(lower)) {
    icon = "book-open";
  } else if (/partnership|investor|organization|staff|activation|user|বিনিয়োগ/.test(lower)) {
    icon = "users";
  } else if (/audit|report|export|অডিট|প্রতিবেদন/.test(lower)) {
    icon = "bar-chart-3";
  } else if (/farm|খামার/.test(lower) && !/animal|calf|cattle|goat|পশু|বাছুর/.test(lower)) {
    icon = "layout-dashboard";
  } else if (/animal|calf|cattle|goat|buffalo|sheep|passport|পশু|বাছুর/.test(lower)) {
    icon = "paw";
  }

  let thumbnail: string | null = null;
  if (icon === "paw") thumbnail = "/images/cow.jpg";
  else if (icon === "layout-dashboard") thumbnail = "/images/article-farm.jpg";
  else if (icon === "calendar")
    thumbnail = "/images/vet-consultation.png";
  else if (icon === "file-check" && /prescription|প্রেসক্রিপশন|medicine/.test(lower))
    thumbnail = "/images/medication.png";
  else if (icon === "shield-alert") thumbnail = "/images/disease-awareness.png";
  else if (icon === "help-circle") thumbnail = "/images/support.png";
  else if (icon === "book-open") thumbnail = "/images/article-cattle.jpg";

  return { icon, tone, statusBadge, thumbnail };
}

export interface ActionPresentation {
  icon: PresentationIcon;
  variant: PresentationButtonVariant;
}

export function classifyActionPresentation(
  action: Pick<CareAction, "label" | "urgent">,
): ActionPresentation {
  const lower = action.label.toLowerCase();

  if (action.urgent) {
    return { icon: "alert", variant: "primary" };
  }

  let variant: PresentationButtonVariant = "secondary";
  if (
    /cancel|reject|revoke|suspend|withdraw|remove|unpair|delete|decline/.test(lower)
  ) {
    variant = "danger";
  } else if (/back to|close|hide|all messages|unread only|refresh|load /.test(lower)) {
    variant = "outline";
  } else if (
    /join video|approve|accept|publish|disburse|settle|submit|request help|request urgent|new draft|new proposal|reserve|create|book/.test(
      lower,
    )
  ) {
    variant = "primary";
  }

  let icon: PresentationIcon = "file-check";
  if (/add |register |new |create |reserve /.test(lower)) icon = "plus";
  else if (/urgent|emergency|alert|warning|জরুরি/.test(lower)) icon = "alert";
  else if (/vet|visit|book|consult|advisory|ভিজিট|চিকিৎসক/.test(lower)) icon = "stethoscope";
  else if (/video/.test(lower)) icon = "phone";
  else if (/vaccine|policy|claim|insur|approve|verify|টিকা|বীমা/.test(lower)) icon = "shield-check";
  else if (/loan|valuation|collateral|quote|wallet|bank|ঋণ|জামানত/.test(lower)) icon = "landmark";
  else if (/partnership|staff|user|organization|activation|বিনিয়োগ/.test(lower)) icon = "users";
  else if (/pharmacy|product|cart|order|বাজার/.test(lower)) icon = "shopping-bag";
  else if (/content|article|education|publish|শিক্ষা/.test(lower)) icon = "book-open";
  else if (/report|audit|export|অডিট|প্রতিবেদন/.test(lower)) icon = "bar-chart-3";
  else if (/notification|inbox|unread|message|বিজ্ঞপ্তি/.test(lower)) icon = "bell";
  else if (/support|help|reply|সহায়তা/.test(lower)) icon = "help-circle";
  else if (/sensor|device|telemetry|pair/.test(lower)) icon = "radio";
  else if (/refresh|reload|retry|রিলোড/.test(lower)) icon = "refresh";
  else if (/cancel|reject|revoke|close|hide|withdraw/.test(lower)) icon = "close";
  else if (/check|confirm|accept|complete|mark|sign/.test(lower)) icon = "check";
  else if (/availability|schedule|time|slot/.test(lower)) icon = "calendar";
  else if (/animal|calf|passport|farm|পশু|খামার|বাছুর/.test(lower)) icon = "paw";

  return { icon, variant };
}
