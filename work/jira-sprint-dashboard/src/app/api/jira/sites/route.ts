import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, requireSameOrigin } from "@/lib/errors";
import { getAccessibleSites, getValidAccessToken, saveSelectedSite } from "@/lib/oauth";
import { getDashboardSession } from "@/lib/session";

const selectionSchema = z.object({ cloudId: z.string().min(1) });

export async function GET() {
  try {
    const session = await getDashboardSession();
    await getValidAccessToken(session);
    const sites = await getAccessibleSites(session);
    return NextResponse.json({ sites }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = await getDashboardSession();
    await getValidAccessToken(session);
    const input = selectionSchema.safeParse(await request.json());
    if (!input.success) {
      throw new AppError("Choose a valid Jira site.", 400, "invalid_site");
    }

    const sites = await getAccessibleSites(session);
    const selected = sites.find((site) => site.id === input.data.cloudId);
    if (!selected) {
      throw new AppError("This Jira site is not available to the signed-in account.", 403, "site_forbidden");
    }

    await saveSelectedSite(session, selected);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
