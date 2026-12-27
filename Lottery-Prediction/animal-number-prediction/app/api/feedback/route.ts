export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { appendFeedbackLog } from "@/lib/eval-logger";

export async function POST(req: NextRequest) {
  try {
    const { variant, userMessage, reply, feedback } = await req.json();
    if (![1, -1].includes(feedback)) {
      return NextResponse.json({ error: "feedback must be 1 or -1" }, { status: 400 });
    }
    appendFeedbackLog({
      timestamp: new Date().toISOString(),
      variant: variant ?? "unknown",
      userMessage: userMessage ?? "",
      reply: reply ?? "",
      feedback,
    }).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
