import { MobileWebCompanion } from "@/features/mobile-web-companion";

export default function Care({
  operations = false,
  inboxOnly = false,
}: {
  operations?: boolean;
  inboxOnly?: boolean;
}) {
  return (
    <MobileWebCompanion
      badge={
        inboxOnly
          ? "Inbox & Support"
          : operations
            ? "Platform Administration"
            : "Farm & Clinical Care"
      }
      title={
        inboxOnly
          ? "বিজ্ঞপ্তি ও সহায়তা · Inbox & Support"
          : operations
            ? "প্রশাসন · Administration Console"
            : "খামার ও চিকিৎসা · Farm & Care"
      }
      description={
        inboxOnly
          ? "Sign in on the Palito website or mobile app to view notifications, support threads, and delivery preferences."
          : operations
            ? "Sign in on the Palito website or mobile app to manage users, content, pharmacy fulfillment, and system health."
            : "Sign in on the Palito website or mobile app to manage your farms, animal passports, veterinary consultations, pharmacy orders, and voice guidance."
      }
    />
  );
}
