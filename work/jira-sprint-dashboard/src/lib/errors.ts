import { NextResponse } from "next/server";

export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  console.error("Unexpected dashboard API error:", error);
  return NextResponse.json(
    { error: "The dashboard could not complete this request.", code: "internal_error" },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) {
    throw new AppError("This request is missing its origin information.", 403, "invalid_origin");
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new AppError("This request has an invalid origin.", 403, "invalid_origin");
  }

  if (originHost !== host) {
    throw new AppError("Cross-origin requests are not allowed.", 403, "invalid_origin");
  }
}
