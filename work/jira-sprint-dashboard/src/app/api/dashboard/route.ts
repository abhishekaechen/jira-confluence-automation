import { NextResponse } from "next/server";
import { getDashboardData } from "@/lib/dashboard";
import { errorResponse } from "@/lib/errors";
import { getDashboardSession } from "@/lib/session";

export async function GET() {
  try {
    const session = await getDashboardSession();
    const dashboard = await getDashboardData(session);
    return NextResponse.json(dashboard, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
