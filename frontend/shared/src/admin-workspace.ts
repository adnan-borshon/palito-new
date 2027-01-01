import {
  CareFailure,
  CareWorkspace,
  careTime,
  type CareCard,
  type CareField,
  type CarePage,
  type SupportRequest,
} from "./care.ts";
import { farmerPhone, invalidFarmerPhone } from "./farmer-auth.ts";

type AdminSection = "support" | "overview" | "users" | "content" | "pharmacy" | "audit" | "reports";
const baseSections: { id: AdminSection; label: string; sandboxOnly?: boolean }[] = [
  { id: "overview", label: "সিস্টেম · Overview" },
  { id: "support", label: "সহায়তা · Support inbox" },
  { id: "users", label: "ব্যবহারকারী · Users & access" },
  { id: "content", label: "শিক্ষামূলক কন্টেন্ট · Content" },
  { id: "pharmacy", label: "ফার্মেসি ও অর্ডার · Pharmacy & orders", sandboxOnly: true },
  { id: "audit", label: "অডিট · Audit log" },
  { id: "reports", label: "প্রতিবেদন · Reports" },
];
type UserSummary = { id: string; displayName: string; status: string; memberships: { role: string; status: string }[] };
type Content = {
  id: string; slug: string; titleBn: string; titleEn: string;
  bodyBn: string; bodyEn: string; category: string; status: string; version: number;
};
const staffRoles = { PLATFORM: "ADMIN", BANK: "BANK_STAFF", INSURER: "INSURER_STAFF", CLINIC: "VET" } as const;
type Organization = { id: string; name: string; kind: keyof typeof staffRoles };
type PendingFarmer = { id: string; displayName: string; phoneEnding: string };
type Activation = PendingFarmer & {
  userId: string; caseReference: string; status: string; requestedByYou: boolean; expiresAt: string;
};
const activationPath = "/staff/farmer-activations";
const unlinkedPath = "/staff/unlinked-farmers";
const checked = (label: string): CareField => ({ key: "confirm", label, value: "false", type: "check" });
const subject = (account: PendingFarmer) => `${account.displayName} · Phone ending ${account.phoneEnding}`;
type StaffMember = { id: string; role: string; status: string; user: UserSummary & { vetCredential: { status: string } | null } };
type Recovery = { id: string; kind: string; user: { displayName: string } };
type Audit = { id: string; action: string; actorKind: string; targetKind: string; createdAt: string };
type DeadLetter = { id: string; topic: string; attempts: number; lastErrorCode: string | null };
const contentFields = ["slug", "titleBn", "titleEn", "bodyBn", "bodyEn", "category"] as const;
const fieldLabels = ["Slug", "বাংলা শিরোনাম · Bangla title", "English title", "বাংলা লেখা · Bangla text", "English text", "Category"];
const categories = ["HEALTH", "NUTRITION", "FINANCE", "INSURANCE", "IOT"];

export class AdminWorkspace extends CareWorkspace {
  protected override get syncWorkspace(): 'operations' { return 'operations'; }
  private page: AdminSection = "overview";
  private cursor?: string;

  override home() {
    return this.openPage(this.page, this.cursor);
  }

  override clear() {
    this.page = "overview";
    this.cursor = undefined;
    super.clear();
  }

  private async openPage(section: AdminSection, cursor?: string) {
    this.page = section;
    this.cursor = cursor;
    const query = `?limit=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const result = await this.authenticated(async (read, profile) => {
      if (!profile.memberships.some((m) => m.role === "ADMIN")) throw new CareFailure(403);
      let cards: CareCard[];
      let nextCursor: string | null = null;

      switch (section) {
        case "support": {
          const pending = await read<CarePage<SupportRequest>>(`/admin/support-requests${query}`);
          nextCursor = pending.nextCursor;
          cards = pending.items.map(row => {
            const reference = row.id.slice(0, 8);
            return {
              id: row.id, privateLines: true,
              title: "Support request · " + reference,
              lines: [careTime(row.createdAt), row.message],
              actions: [this.action("Reply to " + reference, async () => this.form(
                "Reply to support request · " + reference,
                [
                  { key: "message", value: "", type: "multiline", maxLength: 2000,
                    label: "Reply to the requester. Never ask for passwords, codes or payment credentials." },
                  checked("Send this final reply and close request " + reference),
                ],
                async values => {
                  await this.write(`/admin/support-requests/${row.id}/reply`, { message: values.message!.trim() });
                  this.emit({ form: null, cards: [] });
                  await this.openPage("support");
                },
              ))],
            };
          });
          break;
        }
        case "overview": {
          const [health, dead] = await Promise.all([
            read<{ deploymentTier: string; workerEnabled: boolean; outbox: Record<string, number>;
              pushReceipts?: { status: string; error: string | null; count: number }[] | null }>("/admin/system-health"),
            read<CarePage<DeadLetter>>(`/admin/outbox/dead-letter${query}`),
          ]);
          nextCursor = dead.nextCursor;
          cards = [{
            id: "health",
            group: "সিস্টেম অবস্থা · System status",
            title: "সিস্টেম হেলথ · System health",
            lines: [
              `Environment: ${health.deploymentTier} · Worker: ${health.workerEnabled ? "On" : "Off"}`,
              ...Object.entries(health.outbox).map(([label, count]) => `${label}: ${count}`),
            ],
            actions: [],
          }, ...(health.pushReceipts?.length ? [{
            id: "push-receipts",
            group: "সিস্টেম অবস্থা · System status",
            title: "মোবাইল বিজ্ঞপ্তি · Push receipts in the last 48 hours",
            lines: health.pushReceipts.map(row => `${row.status === "HANDED_OFF" ? "Accepted by the phone provider" : row.status}${row.error ? ` · ${row.error}` : ""} · ${row.count}`),
            actions: [],
          }] : []), ...dead.items.map((job) => ({
            id: job.id,
            group: "ব্যর্থ কাজ · Dead-letter jobs",
            title: job.topic,
            lines: [`Attempts: ${job.attempts}`, job.lastErrorCode ?? "Failed"],
            actions: [this.confirmAction("Retry failed job", `/admin/outbox/${job.id}/retry`, {},
              () => this.home(), `${job.topic} · #${job.id.slice(-8)}`)],
          }))];
          break;
        }
        case "users": {
          const users = await read<CarePage<UserSummary>>(`/admin/users${query}`);
          nextCursor = users.nextCursor;
          cards = users.items.map((user) => ({
            id: user.id,
            title: user.displayName,
            lines: [
              `${user.status} · #${user.id.slice(-8)}`,
              ...(user.memberships.length
                ? user.memberships.map((m) => `${m.role} · ${m.status}`)
                : ["FARMER · ACTIVE"]),
            ],
            actions: user.id !== profile.userId && !user.memberships.some((m) => m.role === "ADMIN") &&
              (user.status === "ACTIVE" || user.status === "SUSPENDED")
              ? [this.confirmAction(
                user.status === "ACTIVE" ? "Suspend account" : "Restore suspended account",
                `/staff/users/${user.id}/status`,
                { status: user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
                () => this.home(),
                `${user.displayName} · #${user.id.slice(-8)}`,
              )] : [],
          }));
          break;
        }
        case "content": {
          const content = await read<CarePage<Content>>(`/admin/content${query}`);
          nextCursor = content.nextCursor;
          cards = content.items.map((item) => this.contentCard(item));
          break;
        }
        case "pharmacy": {
          if (!profile.features?.extensionsSandbox) {
            cards = [];
            break;
          }
          const [products, orders] = await Promise.all([
            read<
              CarePage<{
                id: string;
                sku: string;
                nameBn: string;
                nameEn: string;
                category: string;
                requiresPrescription: boolean;
                unitPriceMinor: string;
                stockQuantity: number;
              }>
            >("/products?limit=25"),
            read<
              CarePage<{
                id: string;
                status: string;
                totalMinor: string;
                shippingAddress: string;
                version: number;
                createdAt: string;
              }>
            >(`/orders${query}`),
          ]);
          nextCursor = orders.nextCursor;
          const nextStage: Record<string, "PACKED" | "SHIPPED" | "DELIVERED"> = {
            PAID: "PACKED",
            PACKED: "SHIPPED",
            SHIPPED: "DELIVERED",
          };
          const formatMinor = (minor: string) => {
            try {
              const n = BigInt(minor);
              const whole = (n / 100n)
                .toString()
                .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
              return `৳${whole}.${(n % 100n).toString().padStart(2, "0")}`;
            } catch {
              return `৳${minor}`;
            }
          };
          cards = [
            ...orders.items.map((order) => {
              const target = nextStage[order.status];
              return {
                id: order.id,
                group: "গ্রাহক অর্ডার · Customer orders",
                title: `অর্ডার · Order #${order.id.slice(-8)} · ${order.status} · ${formatMinor(order.totalMinor)}`,
                lines: [
                  careTime(order.createdAt),
                  order.shippingAddress,
                ],
                actions: target
                  ? [
                      this.action(`পরবর্তী ধাপ · Mark ${target}`, async () =>
                        this.form(
                          `Advance order #${order.id.slice(-8)} → ${target}`,
                          [
                            {
                              key: "note",
                              label: "Fulfillment note",
                              value: `Marked ${target.toLowerCase()} by operations`,
                              type: "multiline",
                              maxLength: 500,
                            },
                            checked(`Confirm moving order #${order.id.slice(-8)} to ${target}`),
                          ],
                          async (values) => {
                            await this.write(
                              `/orders/${order.id}/fulfillment-events`,
                              { status: target, note: values.note!.trim() },
                              order.version,
                            );
                            await this.openPage("pharmacy");
                          },
                        ),
                      ),
                    ]
                  : [],
              };
            }),
            ...products.items.map((product) => ({
              id: product.id,
              group: "ফার্মেসি পণ্য · Pharmacy catalog",
              title: `${product.nameBn} · ${product.nameEn} (${product.sku})`,
              lines: [
                `${product.category} · ${formatMinor(product.unitPriceMinor)} · Stock: ${product.stockQuantity}`,
                product.requiresPrescription
                  ? "Prescription required"
                  : "Over-the-counter",
              ],
              actions: [],
            })),
          ];
          break;
        }
        case "audit": {
          const audit = await read<CarePage<Audit>>(`/admin/audit-events${query}`);
          nextCursor = audit.nextCursor;
          cards = audit.items.map((event) => ({
            id: event.id,
            title: event.action,
            lines: [careTime(event.createdAt), `${event.actorKind} · ${event.targetKind}`],
            actions: [],
          }));
          break;
        }
        case "reports": {
          const report = await read<{ generatedAt: string; aggregates: Record<string, number> }>("/admin/reports");
          cards = [{
            id: "aggregates",
            title: "সিস্টেম প্রতিবেদন · System report",
            lines: [
              careTime(report.generatedAt),
              ...Object.entries(report.aggregates).map(([label, total]) => `${label}: ${total}`),
            ],
            actions: [this.action("Open audited summary export", () => this.exportSummary())],
          }];
          break;
        }
      }
      return { profile, cards, nextCursor };
    });

    const visibleSections = baseSections.filter(
      (entry) => !entry.sandboxOnly || result.profile.features?.extensionsSandbox,
    );
    const activeSection =
      visibleSections.find((entry) => entry.id === section) ?? visibleSections[0]!;

    this.emit({
      section: "home",
      profile: result.profile,
      title: `প্রশাসন · Administration · ${activeSection.label}`,
      cards: result.cards,
      notice: result.cards.length ? "" : "কোনো রেকর্ড নেই · No records to show.",
      form: null,
      actions: [
        ...visibleSections.map((entry) => this.action(entry.label, () => this.openPage(entry.id))),
        ...(section === "users" ? [
          this.action("সংগঠন · Staff organizations", () => this.organizations()),
          this.action("Farmer account activation", () => this.activations()),
          this.action("অ্যাকাউন্ট পুনরুদ্ধার · Recovery review", () => this.recovery()),
        ] : []),
        ...(section === "content" ? [this.action("নতুন খসড়া · New draft", async () => this.editContent())] : []),
        ...(section === "pharmacy" && result.profile.features?.extensionsSandbox ? [
          this.action("নতুন পণ্য যোগ · Add pharmacy product", async () => this.createProductForm()),
          this.action("স্যান্ডবক্স ডিভাইস · Provision IoT collar", async () => this.provisionCollarForm()),
        ] : []),
        ...(result.nextCursor ? [this.action("পরের পাতা · Next page", () => this.openPage(section, result.nextCursor!))] : []),
        ...(cursor ? [this.action("প্রথম পাতা · First page", () => this.openPage(section))] : []),
      ],
    });
  }

  private confirmAction(label: string, path: string, body: object, reload: () => Promise<void>, target: string, version?: number) {
    return this.action(label, async () => {
      this.form(`${label} · ${target}`, [{ key: "confirm", label: "Confirm this change", value: "false", type: "check" }], async () => {
        await this.write(path, body, version);
        await reload();
      });
    });
  }

  private showCode(label: string, value: string, expiresAt: string, back: () => Promise<void>) {
    // Keep one-time credentials out of the cards and voice readback.
    this.emit({
      section: null, title: "Share privately with the verified recipient", cards: [],
      privateCode: { label, value, expiresAt: careTime(expiresAt) },
      actions: [this.action("Back to review", async () => {
        this.hidePrivateCode();
        await back();
      })],
    });
  }

  private async activations() {
    const { farmers, requests } = await this.authenticated(async (read, profile) => {
      if (!profile.memberships.some(member => member.role === "ADMIN")) throw new CareFailure(403);
      const farmers = await read<PendingFarmer[]>(unlinkedPath);
      const requests = await read<Activation[]>(activationPath);
      return { farmers, requests };
    });
    const open = new Set(requests.filter(row => ["PENDING", "APPROVED"].includes(row.status)).map(row => row.userId));
    this.emit({
      section: null, title: "Farmer account activation",
      actions: [
        this.action("Back to users", () => this.openPage("users")),
        this.action("Reserve farmer account", async () => {
          this.form("Reserve a verified farmer account", [
            { key: "displayName", label: "Farmer name", value: "", maxLength: 120 },
            { key: "phone", label: "Registered phone (+880)", value: "", maxLength: 24 },
            checked("I verified ownership and checked the registered phone through support."),
          ], async values => {
            const phone = farmerPhone(values.phone);
            if (!phone) throw new Error(invalidFarmerPhone);
            await this.write(unlinkedPath, { displayName: values.displayName.trim(), phone, locale: "bn" });
            await this.activations();
          });
        }),
      ],
      cards: [
        ...requests.map(row => ({
          id: row.id, title: subject(row),
          lines: [`${row.caseReference} · ${row.status}`, `Expiry · ${careTime(row.expiresAt)}`,
            ...(row.status === "PENDING" && row.requestedByYou ? ["A second administrator must review your request."] : [])],
          actions: [
            ...(row.status === "PENDING" && !row.requestedByYou ? [this.action("Approve farmer activation", async () => {
              this.form(`Approve · ${subject(row)} · ${row.caseReference}`, [
                checked("I checked the support case and verified this farmer's identity and phone."),
              ], async () => {
                const result = await this.write<{ activationCode: string; expiresAt: string }>(`${activationPath}/${row.id}/approve`);
                this.showCode(`Farmer activation · ${subject(row)} · ${row.caseReference}`, result.activationCode,
                  result.expiresAt, () => this.activations());
              });
            })] : []),
            ...(["PENDING", "APPROVED"].includes(row.status) ? [this.confirmAction("Cancel farmer activation",
              `${activationPath}/${row.id}/cancel`, {}, () => this.activations(), `${subject(row)} · ${row.caseReference}`)] : []),
          ],
        })),
        ...farmers.filter(farmer => !open.has(farmer.id)).map(farmer => ({
          id: farmer.id, title: subject(farmer), lines: [`Pending account · #${farmer.id.slice(-8)}`],
          actions: [this.action("Request farmer activation", async () => {
            this.form(`Request activation · ${subject(farmer)} · #${farmer.id.slice(-8)}`, [
              { key: "reference", label: "Support case reference", value: "", maxLength: 64 },
              checked("I checked the account and registered phone. Another administrator must approve."),
            ], async values => {
              const caseReference = values.reference.trim();
              if (!/^[A-Za-z0-9._-]{3,64}$/.test(caseReference)) throw new Error("Use 3–64 letters, digits, dots, underscores or hyphens.");
              await this.write(activationPath, { userId: farmer.id, caseReference });
              await this.activations();
            });
          })],
        })),
      ],
    });
    this.watchList(() => this.activations());
  }

  private async organizations() {
    const organizations = await this.request<Organization[]>("/staff/organizations");
    this.emit({
      section: null,
      title: "সংগঠন · Staff organizations",
      actions: [
        this.action("Back to users", () => this.openPage("users")),
        this.action("Approve organization", async () => {
          this.form("Approve organization", [
            { key: "name", label: "Organization name", value: "", maxLength: 160 },
            { key: "kind", label: "Organization type", value: "CLINIC", type: "select",
              options: ["CLINIC", "BANK", "INSURER"].map((value) => ({ value, label: value })) },
          ], async (values) => {
            await this.write("/staff/organizations", values);
            await this.organizations();
          });
        }),
      ],
      cards: organizations.map((organization) => ({
        id: organization.id,
        title: organization.name,
        lines: [organization.kind],
        actions: [this.action("View staff", () => this.members(organization))],
      })),
    });
    this.watchList(() => this.organizations());
  }

  private async members(organization: Organization) {
    const members = await this.request<StaffMember[]>(`/staff/organizations/${organization.id}/memberships`);
    this.emit({
      section: null,
      title: organization.name,
      actions: [
        this.action("Back to organizations", () => this.organizations()),
        this.action("Invite staff", async () => {
          const role = staffRoles[organization.kind];
          if (!role) throw new CareFailure(400);
          this.form(`Invite · ${organization.name} · ${role}`, [
            { key: "email", label: "Invitee email", value: "", maxLength: 254 },
            checked("I checked the organization, role and recipient email."),
          ], async values => {
            const email = values.email.trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
            const result = await this.write<{ invitationToken: string; expiresAt: string }>("/staff/invitations", {
              email, role, organizationId: organization.id,
            });
            this.showCode(`Invitation · ${email} · ${organization.name} · ${role}`, result.invitationToken,
              result.expiresAt, () => this.members(organization));
          });
        }),
      ],
      cards: members.map((member) => ({
        id: member.id,
        title: member.user.displayName,
        lines: [`${member.role} · ${member.status} · ${member.user.status}`,
          ...(member.user.vetCredential ? [`Credential: ${member.user.vetCredential.status}`] : [])],
        actions: [
          ...(member.role !== "ADMIN" && member.status !== "REVOKED" ? [this.confirmAction(
            "Revoke membership", `/staff/memberships/${member.id}/status`, { status: "REVOKED" },
            () => this.members(organization),
            `${member.user.displayName} · ${member.role} · ${organization.name}`,
          )] : []),
          ...(member.role !== "ADMIN" &&
            (member.user.status === "ACTIVE" || member.user.status === "SUSPENDED")
            ? [this.confirmAction(
              member.user.status === "ACTIVE" ? "Suspend account" : "Restore suspended account",
              `/staff/users/${member.user.id}/status`,
              { status: member.user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
              () => this.members(organization),
              `${member.user.displayName} · ${organization.name}`,
            )] : []),
          ...(member.user.vetCredential?.status === "PENDING" ? [this.confirmAction(
            "Verify reviewed vet credential", `/staff/vets/${member.user.id}/credential`, { status: "VERIFIED" },
            () => this.members(organization),
            `${member.user.displayName} · ${organization.name}`,
          )] : []),
        ],
      })),
    });
    this.watchList(() => this.members(organization));
  }

  private async recovery() {
    const requests = await this.request<Recovery[]>("/staff/recovery-requests");
    this.emit({
      section: null,
      title: "অ্যাকাউন্ট পুনরুদ্ধার · Recovery review",
      notice: "Verify the requester through the support process before approving.",
      actions: [this.action("Back to users", () => this.openPage("users"))],
      cards: requests.map((row) => ({
        id: row.id,
        title: row.user.displayName,
        lines: [row.kind],
        actions: (["APPROVED", "REJECTED"] as const).map((decision) => this.confirmAction(
          decision === "APPROVED" ? "Approve recovery" : "Reject recovery",
          `/staff/recovery-requests/${row.id}/decision`, { decision }, () => this.recovery(),
          `${row.user.displayName} · ${row.kind} · #${row.id.slice(-8)}`,
        )),
      })),
    });
    this.watchList(() => this.recovery());
  }

  private contentCard(content: Content): CareCard {
    return {
      id: content.id,
      title: `${content.titleBn} · ${content.titleEn}`,
      lines: [`${content.category} · ${content.status} · ${content.slug}`],
      actions: [
        this.action("সম্পাদনা · Edit article", async () => this.editContent(content)),
        ...(content.status === "DRAFT" ? [this.confirmAction(
          "প্রকাশ করুন · Publish", `/content/${content.id}/publication`, {}, () => this.home(),
          `${content.titleBn} · ${content.titleEn} · ${content.slug}`, content.version,
        )] : []),
      ],
    };
  }

  private editContent(content?: Content) {
    const fields: CareField[] = contentFields.map((key, index) => {
      const category = key === "category";
      const multiline = key === "bodyBn" || key === "bodyEn";
      return {
        key, label: fieldLabels[index]!, value: content?.[key] ?? (category ? "HEALTH" : ""),
        type: category ? "select" : multiline ? "multiline" : "text",
        maxLength: multiline ? 8000 : key === "slug" ? 120 : 200,
        options: category ? categories.map((value) => ({ value, label: value })) : undefined,
      };
    });
    this.form(content ? "Edit educational article" : "Create educational draft", fields, async (values) => {
      await this.write(content ? `/content/${content.id}` : "/content", values, content?.version, content ? "PATCH" : "POST");
      await this.home();
    });
  }

  private createProductForm() {
    this.form(
      "নতুন ফার্মেসি পণ্য · Add veterinary pharmacy product",
      [
        { key: "sku", label: "SKU (letters, numbers, hyphens)", value: "", maxLength: 60 },
        { key: "nameBn", label: "বাংলা নাম · Bangla name", value: "", maxLength: 160 },
        { key: "nameEn", label: "English name", value: "", maxLength: 160 },
        {
          key: "category",
          label: "Category",
          value: "SUPPLEMENT",
          type: "select",
          options: ["MEDICINE", "SUPPLEMENT", "FEED", "EQUIPMENT"].map((value) => ({
            value,
            label: value,
          })),
        },
        {
          key: "requiresPrescription",
          label: "Requires signed vet prescription",
          value: "false",
          type: "check",
          optional: true,
        },
        {
          key: "matchedMedicineName",
          label: "Matched medicine name (if Rx required)",
          value: "",
          maxLength: 200,
          optional: true,
        },
        { key: "unitPriceMinor", label: "Unit price (poisha; 100 = BDT 1)", value: "25000", type: "number" },
        { key: "stockQuantity", label: "Initial stock quantity", value: "25", type: "number" },
      ],
      async (values) => {
        const requiresPrescription = values.requiresPrescription === "true";
        await this.write("/admin/products", {
          sku: values.sku!.trim(),
          nameBn: values.nameBn!.trim(),
          nameEn: values.nameEn!.trim(),
          category: values.category,
          requiresPrescription,
          ...(requiresPrescription && values.matchedMedicineName?.trim()
            ? { matchedMedicineName: values.matchedMedicineName.trim() }
            : {}),
          unitPriceMinor: values.unitPriceMinor!.trim(),
          stockQuantity: Number(values.stockQuantity),
        });
        await this.openPage("pharmacy");
      },
    );
  }

  private provisionCollarForm() {
    this.form(
      "স্যান্ডবক্স আইওটি কলার · Provision sandbox IoT collar",
      [
        { key: "serialNumber", label: "Device serial number", value: "PALITO-COLLAR-02", maxLength: 80 },
        checked("Provision this sandbox collar and display its one-time pairing secret"),
      ],
      async (values) => {
        const device = await this.write<{
          id: string;
          serialNumber: string;
          provisioningSecret?: string;
        }>("/devices/provision", {
          serialNumber: values.serialNumber!.trim(),
        });
        if (device.provisioningSecret) {
          this.showCode(
            `Device ${device.serialNumber} (ID: ${device.id})`,
            device.provisioningSecret,
            new Date(Date.now() + 3600_000).toISOString(),
            () => this.openPage("pharmacy"),
          );
        } else {
          await this.openPage("pharmacy");
        }
      },
    );
  }

  private async exportSummary() {
    const job = await this.write<{ id: string }>("/admin/exports", { reportKind: "SUMMARY" });
    const report = await this.request<{ payload: Record<string, string | number | null>; expiresAt: string }>(`/admin/exports/${job.id}/download`);
    this.emit({
      section: null,
      title: "অডিটকৃত প্রতিবেদন · Audited summary export",
      actions: [this.action("Back to reports", () => this.openPage("reports"))],
      cards: [{
        id: job.id,
        title: "Summary",
        lines: Object.entries(report.payload).filter(([, value]) => value !== null).map(([key, value]) => `${key}: ${value}`),
        actions: [],
      }],
    });
  }
}
