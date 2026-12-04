import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { jiraJson } from "@/lib/jira";
import { getDashboardSession } from "@/lib/session";
import type { JiraField } from "@/lib/types";

function isJiraField(value: unknown): value is JiraField {
  if (!value || typeof value !== "object") return false;
  const field = value as Record<string, unknown>;
  return typeof field.id === "string" && typeof field.name === "string";
}

export async function GET() {
  try {
    const session = await getDashboardSession();
    const fields = await jiraJson<unknown>(session, "/rest/api/3/field");
    if (!Array.isArray(fields)) {
      throw new Error("Jira returned an invalid field list.");
    }

    const availableFields = fields.filter(isJiraField);
    const storyPointFields = availableFields.filter(
      (field) =>
        field.id.startsWith("customfield_") &&
        (field.schema?.type === "number" || /story\s*points?/i.test(field.name)),
    );
    const blockedFields = availableFields.filter(
      (field) =>
        field.id === "labels" ||
        (field.id.startsWith("customfield_") && field.custom === true),
    );

    return NextResponse.json(
      { storyPointFields, blockedFields, settings: {
        storyPointFieldId: session.storyPointFieldId ?? null,
        blockedFieldId: session.blockedFieldId ?? null,
        blockedValue: session.blockedValue ?? "",
        staleAfterBusinessDays: session.staleAfterBusinessDays ?? 3,
      } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
