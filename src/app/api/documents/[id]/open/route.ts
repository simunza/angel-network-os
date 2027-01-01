import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { openDealDocument } from "@/lib/deals/document-open";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function extractClientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  const candidate = forwarded
    ? forwarded.split(",")[0]?.trim()
    : request.headers.get("x-real-ip")?.trim();
  if (candidate && isIP(candidate) !== 0) {
    return candidate;
  }
  return null;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const { id } = await context.params;

  let download = false;
  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body: unknown = await request.json();
      if (
        typeof body === "object" &&
        body !== null &&
        "download" in body &&
        (body as { download?: unknown }).download === true
      ) {
        download = true;
      }
    }
  } catch {
    // Ignore malformed or empty request bodies and default to inline for PDFs.
  }

  try {
    const opened = await openDealDocument(session.actor, id, {
      download,
      ipAddress: extractClientIp(request),
    });

    if (!opened) {
      return NextResponse.json(
        { error: "Not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(opened, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (err) {
    console.error(
      "[documents/open] failed:",
      err instanceof Error ? err.name : "UnknownError"
    );
    return NextResponse.json(
      { error: "Could not open document" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
