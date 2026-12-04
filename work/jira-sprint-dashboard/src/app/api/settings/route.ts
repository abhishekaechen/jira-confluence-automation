import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, requireSameOrigin } from "@/lib/errors";
import { jiraJson, requireConfiguredBoard } from "@/lib/jira";
import { getDashboardSession } from "@/lib/session";
import type { JiraField } from "@/lib/types";

const settingsSchema = z.object({
  storyPointFieldId: z.string().min(1),
  blockedFieldId: z.string().min(1),
  blockedValue: z.string().trim().min(1).max(100),
  staleAfterBusinessDays: z.number().int().min(1).max(30),
});

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = await getDashboardSession();
    requireConfiguredBoard(session);
    const input = settingsSchema.safeParse(await request.json());
    if (!input.success) {
      throw new AppError("Complete each Jira field setting with a valid value.", 400, "invalid_settings");
    }

    const fields = await jiraJson<unknown>(session, "/rest/api/3/field");
    if (!Array.isArray(fields)) {
      throw new AppError("Jira returned an invalid field list.", 502, "invalid_jira_response");
    }
    const selectableFields = fields.filter(isJiraField);
    const pointField = selectableFields.find((field) => field.id === input.data.storyPointFieldId);
    const blockedField = selectableFields.find((field) => field.id === input.data.blockedFieldId);
    if (!pointField || !blockedField || blockedField.id !== "labels" && blockedField.custom !== true) {
      throw new AppError("Choose fields available to this Jira account.", 400, "invalid_settings");
    }

    session.storyPointFieldId = pointField.id;
    session.blockedFieldId = blockedField.id;
    session.blockedValue = input.data.blockedValue;
    session.staleAfterBusinessDays = input.data.staleAfterBusinessDays;
    await session.save();

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

function isJiraField(value: unknown): value is JiraField {
  if (!value || typeof value !== "object") return false;
  const field = value as Record<string, unknown>;
  return typeof field.id === "string" && typeof field.name === "string";
}
