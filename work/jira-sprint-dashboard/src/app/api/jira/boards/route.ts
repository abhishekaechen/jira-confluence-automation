import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, errorResponse, requireSameOrigin } from "@/lib/errors";
import { jiraJson } from "@/lib/jira";
import { getDashboardSession } from "@/lib/session";
import type { JiraBoard } from "@/lib/types";

interface BoardPage {
  values?: JiraBoard[];
  isLast?: boolean;
}

const selectionSchema = z.object({ boardId: z.number().int().positive() });

export async function GET() {
  try {
    const session = await getDashboardSession();
    const boards: JiraBoard[] = [];
    let startAt = 0;
    let isLast = false;

    while (!isLast && startAt < 1000) {
      const page = await jiraJson<BoardPage>(
        session,
        `/rest/agile/1.0/board?startAt=${startAt}&maxResults=50`,
      );
      const values = Array.isArray(page.values) ? page.values : [];
      boards.push(...values);
      isLast = page.isLast ?? values.length < 50;
      startAt += values.length;
      if (values.length === 0) break;
    }

    return NextResponse.json(
      { boards, selectedBoardId: session.boardId ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = await getDashboardSession();
    const input = selectionSchema.safeParse(await request.json());
    if (!input.success) {
      throw new AppError("Choose a valid Jira board.", 400, "invalid_board");
    }

    const board = await jiraJson<JiraBoard>(
      session,
      `/rest/agile/1.0/board/${input.data.boardId}`,
    );
    session.boardId = board.id;
    session.storyPointFieldId = undefined;
    session.blockedFieldId = undefined;
    session.blockedValue = undefined;
    await session.save();

    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
