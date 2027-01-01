import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db, getSql } from "@/db";
import {
  deals,
  folders,
  messages,
  networks,
  networkSettings,
} from "@/db/schema";
import { deliverMessage } from "@/lib/email/deliver";
import { parseNetworkSettings } from "@/lib/settings/schema";
import { POST } from "@/app/api/apply/route";

const mocks = vi.hoisted(() => ({
  sendTransactionalEmail: vi.fn(),
  putPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(),
  renderTemplate: vi.fn(),
  actualRenderTemplate: null as null | ((
    template: string,
    variables: Record<string, string | number | null | undefined>
  ) => string),
  actualDeliverMessage: null as null | ((params: {
    networkId: string;
    messageId: string;
    actorId: string | null;
  }) => Promise<{ delivered: boolean }>),
}));

vi.mock("@/lib/email/send", () => ({
  sendTransactionalEmail: mocks.sendTransactionalEmail,
}));

vi.mock("@/lib/email/templates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email/templates")>();
  mocks.actualRenderTemplate = actual.renderTemplate;
  return {
    renderTemplate: mocks.renderTemplate,
  };
});

vi.mock("@/lib/storage/s3", () => ({
  putPrivateObject: mocks.putPrivateObject,
  deletePrivateObject: mocks.deletePrivateObject,
}));

vi.mock("@/lib/email/deliver", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email/deliver")>();
  mocks.actualDeliverMessage = actual.deliverMessage;
  return {
    deliverMessage: vi.fn(
      (params: {
        networkId: string;
        messageId: string;
        actorId: string | null;
      }) => mocks.actualDeliverMessage!(params)
    ),
  };
});

const DECK_BYTES = Buffer.from(
  "%PDF-1.4\n%fictional\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"
);

function buildFormData(founderEmail: string): FormData {
  const formData = new FormData();
  formData.set("companyName", "MaizeLink");
  formData.set("founderName", "Founder Person");
  formData.set("founderEmail", founderEmail);
  formData.set("country", "ZM");
  formData.set("city", "Lusaka");
  formData.set("sector", "Agritech");
  formData.set("stage", "Seed");
  formData.set("currency", "ZMW");
  formData.set("askAmount", "50000");
  formData.set("instrument", "SAFE");
  formData.set(
    "summary",
    "A short summary of the business and its traction."
  );
  formData.set("consentAccepted", "on");
  formData.set("consentVersion", "1");
  formData.set(
    "deck",
    new File([DECK_BYTES], "deck.pdf", { type: "application/pdf" })
  );
  return formData;
}

function buildRequest(host: string, formData: FormData): NextRequest {
  return new NextRequest(`http://${host}/api/apply`, {
    method: "POST",
    headers: { host },
    body: formData,
  });
}

async function createNetwork(slug: string) {
  const [network] = await db
    .insert(networks)
    .values({ name: `${slug} Network`, slug })
    .returning();
  await db.insert(networkSettings).values({
    networkId: network.id,
    settings: parseNetworkSettings({
      deals: { currencies: ["ZMW", "USD", "KES"], defaultCurrency: "ZMW" },
    }),
    consentText: "Test consent text",
    consentVersion: 1,
  });
  const [inbox] = await db
    .insert(folders)
    .values({
      networkId: network.id,
      name: "Inbox",
      position: 0,
      type: "inbox",
    })
    .returning();
  return { network, inbox };
}

async function createDeal(networkId: string, folderId: string) {
  const [deal] = await db
    .insert(deals)
    .values({
      networkId,
      folderId,
      companyName: "ExampleCo",
      founderName: "Founder Person",
      founderEmail: "exampleco@example.org",
      country: "ZM",
      sector: "Fintech",
      stage: "Seed",
      askAmount: "10000.00",
      currency: "USD",
      instrument: "SAFE",
      summary: "An example company summary.",
      source: "form",
    })
    .returning();
  return deal;
}

describe("POST /api/apply email truth", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.sendTransactionalEmail.mockResolvedValue({
      delivered: false,
      reason: "not_configured",
    });
    mocks.putPrivateObject.mockResolvedValue(undefined);
    mocks.deletePrivateObject.mockResolvedValue(undefined);
    mocks.renderTemplate.mockImplementation((template, variables) =>
      mocks.actualRenderTemplate!(template, variables)
    );
    vi.mocked(deliverMessage).mockImplementation((params) =>
      mocks.actualDeliverMessage!(params)
    );
  });

  afterAll(async () => {
    await getSql().end();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs no submitted values when the deal insert fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await createNetwork("dealfail");
    const host = "dealfail.localhost:3000";
    const form = buildFormData("dealfail@example.org");
    // 13 integer digits overflow numeric(14,2) only when the insert runs,
    // which exercises the real "Deal persistence failed" path.
    form.set("askAmount", "9999999999999");

    const response = await POST(buildRequest(host, form));
    const payload = await response.json();

    expect(response.status).toBe(500);
    expect(payload.error).toBe(
      "Unable to save your application. Please try again."
    );
    expect(mocks.deletePrivateObject).toHaveBeenCalled();

    const logged = errorSpy.mock.calls
      .flat()
      .map((arg) => JSON.stringify(arg))
      .join(" ");
    expect(logged).toContain("Deal persistence failed");
    expect(logged).not.toContain("dealfail@example.org");
    expect(logged).not.toContain("Founder Person");
    expect(logged).not.toContain("MaizeLink");
    expect(logged).not.toContain(
      "A short summary of the business and its traction."
    );
    expect(logged).not.toContain("9999999999999");
  });

  it("records a failed message and reports emailSent false when no provider is configured", async () => {
    const { network } = await createNetwork("noprovider");
    const host = "noprovider.localhost:3000";

    const response = await POST(
      buildRequest(host, buildFormData("noprovider@example.org"))
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.ok).toBe(true);
    expect(payload.emailSent).toBe(false);

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.networkId, network.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("failed");
    expect(rows[0].sentAt).toBeNull();
    expect(rows[0].providerId).toBeNull();

    const dealRows = await db
      .select()
      .from(deals)
      .where(eq(deals.networkId, network.id));
    expect(dealRows).toHaveLength(1);
  });

  it("records a sent message and reports emailSent true when the provider succeeds", async () => {
    mocks.sendTransactionalEmail.mockResolvedValue({
      delivered: true,
      provider: "smtp",
      messageId: "mailpit-message-1",
    });
    const { network } = await createNetwork("providersuccess");
    const host = "providersuccess.localhost:3000";

    const response = await POST(
      buildRequest(host, buildFormData("providersuccess@example.org"))
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.emailSent).toBe(true);

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.networkId, network.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("sent");
    expect(rows[0].sentAt).not.toBeNull();
    expect(rows[0].providerId).toBe("mailpit-message-1");
  });

  it("saves the consent version the founder read on the deal", async () => {
    const { network } = await createNetwork("consentcurrent");
    const host = "consentcurrent.localhost:3000";

    const response = await POST(
      buildRequest(host, buildFormData("consentcurrent@example.org"))
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.ok).toBe(true);

    const dealRows = await db
      .select()
      .from(deals)
      .where(eq(deals.networkId, network.id));
    expect(dealRows).toHaveLength(1);
    expect(dealRows[0].consentVersion).toBe(1);
  });

  it("rejects an old or missing consent version with 409 before storing or uploading", async () => {
    const { network } = await createNetwork("consentstale");
    const host = "consentstale.localhost:3000";

    const oldForm = buildFormData("oldversion@example.org");
    oldForm.set("consentVersion", "2");
    const oldResponse = await POST(buildRequest(host, oldForm));
    const oldPayload = await oldResponse.json();

    expect(oldResponse.status).toBe(409);
    expect(oldPayload.error).toBe(
      "The consent wording changed while you were filling in the form. Read the new wording above, tick the box again, and resubmit. Your answers are still here."
    );

    const missingForm = buildFormData("missingversion@example.org");
    missingForm.delete("consentVersion");
    const missingResponse = await POST(buildRequest(host, missingForm));

    expect(missingResponse.status).toBe(409);

    const dealRows = await db
      .select()
      .from(deals)
      .where(eq(deals.networkId, network.id));
    expect(dealRows).toHaveLength(0);
    expect(mocks.putPrivateObject).not.toHaveBeenCalled();
  });

  it("returns the new consent wording and version when the wording changed", async () => {
    const { network } = await createNetwork("consentrefresh");
    await db
      .update(networkSettings)
      .set({
        consentText: "New **{{network_name}}** wording",
        consentVersion: 2,
      })
      .where(eq(networkSettings.networkId, network.id));

    const staleForm = buildFormData("consentrefresh@example.org");
    staleForm.set("consentVersion", "1");
    const response = await POST(
      buildRequest("consentrefresh.localhost:3000", staleForm)
    );
    const payload = await response.json();

    expect(response.status).toBe(409);
    expect(payload.consent.version).toBe(2);
    expect(payload.consent.paragraphs).toEqual([
      "New consentrefresh Network wording",
    ]);
    expect(mocks.putPrivateObject).not.toHaveBeenCalled();

    const dealRows = await db
      .select()
      .from(deals)
      .where(eq(deals.networkId, network.id));
    expect(dealRows).toHaveLength(0);
  });

  it("saves the application even when the email template fails to load", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.renderTemplate.mockImplementation(() => {
      throw new Error("template lookup failed");
    });
    const { network } = await createNetwork("templatefails");
    const host = "templatefails.localhost:3000";

    const response = await POST(
      buildRequest(host, buildFormData("templatefails@example.org"))
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.ok).toBe(true);

    const dealRows = await db
      .select()
      .from(deals)
      .where(eq(deals.networkId, network.id));
    expect(dealRows).toHaveLength(1);

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.networkId, network.id));
    expect(rows).toHaveLength(1);

    const logged = errorSpy.mock.calls
      .flat()
      .map((arg) => JSON.stringify(arg))
      .join(" ");
    expect(logged).toContain("Email template lookup failed");
    expect(logged).not.toContain("templatefails@example.org");
  });

  it("still returns 201 with exactly one deal when deliverMessage throws", async () => {
    vi.mocked(deliverMessage).mockRejectedValueOnce(
      new Error("database exploded")
    );
    const { network } = await createNetwork("deliverthrows");
    const host = "deliverthrows.localhost:3000";

    const response = await POST(
      buildRequest(host, buildFormData("deliverthrows@example.org"))
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.ok).toBe(true);
    expect(payload.emailSent).toBe(false);

    const dealRows = await db
      .select()
      .from(deals)
      .where(eq(deals.networkId, network.id));
    expect(dealRows).toHaveLength(1);

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.networkId, network.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("queued");
    expect(rows[0].sentAt).toBeNull();
  });

  it("does not count failed validation attempts against the email limit", async () => {
    await createNetwork("emaillimit");
    const host = "emaillimit.localhost:3000";
    const email = "emaillimit@example.org";

    for (let i = 0; i < 5; i += 1) {
      const badForm = buildFormData(email);
      badForm.set("summary", "short");
      const badResponse = await POST(buildRequest(host, badForm));
      expect(badResponse.status).toBe(400);
    }

    const response = await POST(buildRequest(host, buildFormData(email)));
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.ok).toBe(true);
  });

  it("sends nothing and changes nothing when given another network's message ID", async () => {
    mocks.sendTransactionalEmail.mockResolvedValue({
      delivered: true,
      provider: "smtp",
      messageId: "should-not-send",
    });
    const { network: networkA, inbox: inboxA } = await createNetwork("neta");
    const { network: networkB } = await createNetwork("netb");

    const deal = await createDeal(networkA.id, inboxA.id);
    const [message] = await db
      .insert(messages)
      .values({
        networkId: networkA.id,
        dealId: deal.id,
        templateKey: "application_received",
        toEmail: "neta@example.org",
        subject: "Subject",
        body: "Body",
        sentBy: null,
        status: "queued",
        sentAt: null,
      })
      .returning();

    const result = await deliverMessage({
      networkId: networkB.id,
      messageId: message.id,
      actorId: null,
    });

    expect(result.delivered).toBe(false);
    expect(mocks.sendTransactionalEmail).not.toHaveBeenCalled();

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.id, message.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("queued");
    expect(rows[0].sentAt).toBeNull();
    expect(rows[0].providerId).toBeNull();
  });
});
