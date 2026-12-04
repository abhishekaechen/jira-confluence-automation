import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, requireSameOrigin } from "@/lib/errors";
import { jiraJson } from "@/lib/jira";
import { saveSprintGoalStatus } from "@/lib/snapshots";
import { getDashboardSession } from "@/lib/session";

const goalStatusSchema = z.object({
  sprintId: z.number().int().positive(),
  status: z.enum(["on-track", "at-risk", "achieved"]),
});

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = await getDashboardSession();
    const input = goalStatusSchema.safeParse(await request.json());
    if (!input.success) {
      throw new AppError("Choose a valid sprint goal status.", 400, "invalid_goal_status");
    }
    if (!session.boardId || !session.cloudId) {
      throw new AppError("Select a Jira board before updating its goal status.", 409, "board_not_selected");
    }

    const activeSprints = await jiraJson<{ values?: Array<{ id: number; state: string }> }>(
      session,
      `/rest/agile/1.0/board/${session.boardId}/sprint?state=active&maxResults=50`,
    );
    if (!activeSprints.values?.some((sprint) => sprint.id === input.data.sprintId && sprint.state === "active")) {
      throw new AppError("The selected sprint is no longer active on this board.", 409, "sprint_not_active");
    }

    await saveSprintGoalStatus(
      { cloudId: session.cloudId, boardId: session.boardId, sprintId: input.data.sprintId },
      input.data.status,
    );
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
