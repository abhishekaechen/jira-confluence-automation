import { NextResponse } from "next/server";
import { errorResponse, requireSameOrigin } from "@/lib/errors";
import { getDashboardSession } from "@/lib/session";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = await getDashboardSession();
    await session.destroy();
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
