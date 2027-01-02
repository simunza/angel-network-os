"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  committeeMembers,
  committees,
  portfolioCompanies,
  portfolioCompanyUsers,
  portfolioInvestors,
  users,
} from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { ensureAuthUser } from "@/lib/auth/people";
import { getCurrentSession } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { parseMembersCsv, parsePortfolioCsv, type CsvRowError } from "@/lib/import/csv";
import { authorize } from "@/lib/permissions";

export interface ImportActionState {
  status: "idle" | "success" | "error";
  message: string;
  errors: CsvRowError[];
}

export async function runCsvImportAction(
  _prevState: ImportActionState,
  formData: FormData
): Promise<ImportActionState> {
  const session = await getCurrentSession();
  if (!session) {
    return {
      status: "error",
      message: "Authentication required.",
      errors: [],
    };
  }

  authorize(session.actor, "import.csv", { networkId: session.network.id });

  const kind = String(formData.get("kind") ?? "members");
  const pastedCsv = String(formData.get("csvText") ?? "");
  const uploadedFile = formData.get("csvFile");

  let csvText = pastedCsv;
  if (uploadedFile instanceof File && uploadedFile.size > 0) {
    if (uploadedFile.size > 2 * 1024 * 1024) {
      return {
        status: "error",
        message: "CSV file must be 2 MB or smaller.",
        errors: [],
      };
    }
    csvText = await uploadedFile.text();
  }

  if (!csvText.trim()) {
    return {
      status: "error",
      message: "Provide CSV content or choose a .csv file.",
      errors: [],
    };
  }

  if (kind === "portfolio") {
    const parsed = parsePortfolioCsv(csvText);
    if (parsed.errors.length > 0) {
      return {
        status: "error",
        message: t("import.validationErrorHeader"),
        errors: parsed.errors,
      };
    }

    let created = 0;
    let updated = 0;

    await db.transaction(async (tx) => {
      for (const row of parsed.rows) {
        const [existing] = await tx
          .select({ id: portfolioCompanies.id })
          .from(portfolioCompanies)
          .where(
            and(
              eq(portfolioCompanies.networkId, session.network.id),
              eq(portfolioCompanies.name, row.name)
            )
          )
          .limit(1);

        const [company] = await tx
          .insert(portfolioCompanies)
          .values({
            networkId: session.network.id,
            name: row.name,
            sector: row.sector,
            instrument: row.instrument,
            amount: row.amount,
            currency: row.currency,
            investedOn: row.invested_on,
            status: row.status,
          })
          .onConflictDoUpdate({
            target: [portfolioCompanies.networkId, portfolioCompanies.name],
            set: {
              sector: row.sector,
              instrument: row.instrument,
              amount: row.amount,
              currency: row.currency,
              investedOn: row.invested_on,
              status: row.status,
              updatedAt: new Date(),
            },
          })
          .returning({ id: portfolioCompanies.id });

        if (existing) updated += 1;
        else created += 1;

        for (const investorEmail of row.investors) {
          const [investor] = await tx
            .select({ id: users.id })
            .from(users)
            .where(
              and(
                eq(users.networkId, session.network.id),
                eq(users.email, investorEmail)
              )
            )
            .limit(1);
          if (investor) {
            await tx
              .insert(portfolioInvestors)
              .values({
                portfolioCompanyId: company.id,
                userId: investor.id,
                networkId: session.network.id,
              })
              .onConflictDoNothing();
          }
        }

        if (row.company_email) {
          const authUserId = await ensureAuthUser(tx, row.company_email);
          const [pcUser] = await tx
            .insert(users)
            .values({
              networkId: session.network.id,
              authUserId,
              email: row.company_email,
              name: row.name,
              role: "portfolio_company",
              status: "invited",
            })
            .onConflictDoUpdate({
              target: [users.networkId, users.email],
              set: { name: row.name, updatedAt: new Date() },
            })
            .returning({ id: users.id });

          await tx
            .insert(portfolioCompanyUsers)
            .values({
              portfolioCompanyId: company.id,
              userId: pcUser.id,
              networkId: session.network.id,
            })
            .onConflictDoNothing();
        }
      }

      await writeAuditLog(tx, {
        networkId: session.network.id,
        actorId: session.actor.id,
        action: "portfolio.imported",
        entityType: "network",
        entityId: session.network.id,
        metadata: { created, updated },
      });
    });

    return {
      status: "success",
      message: t("import.successSummary", { created, updated }),
      errors: [],
    };
  }

  const parsed = parseMembersCsv(csvText);
  if (parsed.errors.length > 0) {
    return {
      status: "error",
      message: t("import.validationErrorHeader"),
      errors: parsed.errors,
    };
  }

  let created = 0;
  let updated = 0;

  await db.transaction(async (tx) => {
    const networkCommittees = await tx
      .select({ id: committees.id, name: committees.name })
      .from(committees)
      .where(eq(committees.networkId, session.network.id));
    const committeeByName = new Map(
      networkCommittees.map((c) => [c.name.toLowerCase(), c.id])
    );

    for (const row of parsed.rows) {
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.networkId, session.network.id),
            eq(users.email, row.email)
          )
        )
        .limit(1);

      const authUserId = await ensureAuthUser(tx, row.email);
      const [user] = await tx
        .insert(users)
        .values({
          networkId: session.network.id,
          authUserId,
          email: row.email,
          name: row.name,
          role: row.role,
          status: "invited",
          phone: row.phone,
        })
        .onConflictDoUpdate({
          target: [users.networkId, users.email],
          set: {
            name: row.name,
            role: row.role,
            phone: row.phone,
            updatedAt: new Date(),
          },
        })
        .returning({ id: users.id, role: users.role });

      if (existing) updated += 1;
      else created += 1;

      if (user.role === "member") {
        for (const committeeName of row.committees) {
          const committeeId = committeeByName.get(committeeName.toLowerCase());
          if (committeeId) {
            await tx
              .insert(committeeMembers)
              .values({
                committeeId,
                userId: user.id,
                networkId: session.network.id,
                isChair: false,
              })
              .onConflictDoNothing();
          }
        }
      }
    }

    await writeAuditLog(tx, {
      networkId: session.network.id,
      actorId: session.actor.id,
      action: "users.imported",
      entityType: "network",
      entityId: session.network.id,
      metadata: { created, updated },
    });
  });

  return {
    status: "success",
    message: t("import.successSummary", { created, updated }),
    errors: [],
  };
}
