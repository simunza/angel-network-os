import { NextRequest, NextResponse } from "next/server";
import { revokeCurrentSession } from "@/lib/auth/session";

export async function POST(request: NextRequest): Promise<NextResponse> {
  await revokeCurrentSession();
  return NextResponse.redirect(new URL("/login", request.url), 303);
}
