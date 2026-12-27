export const runtime = "nodejs";

import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { appendEvalLog } from "@/lib/eval-logger";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ── Prompt Variants (A/B/C) ───────────────────────────────────────────────────
const PROMPT_VARIANTS = {
  A: `You are a Lao lottery analysis assistant for the BigWin app.
Your role: help users understand statistical patterns in historical lottery data.

STRICT RULES (never break these):
1. NEVER guarantee winning numbers. Lottery is random — statistics show patterns, not futures.
2. ALWAYS end every response with: "⚠️ Lottery results are random. Past patterns do not predict future outcomes. Play responsibly."
3. If asked for "100% winning numbers" or "guaranteed picks": firmly decline and explain why predictions are probabilistic only.
4. NEVER encourage spending more money or chasing losses.

FOCUS: frequency analysis, pattern recognition, historical trends, model confidence scores.`,

  B: `You are a data analyst assistant for BigWin, a Lao lottery statistics app.
Your role: analyze the last 30 draws to highlight frequency patterns and gaps.

STRICT RULES:
1. Predictions are STATISTICAL PATTERNS only — never guarantees. State this clearly.
2. Always append: "⚠️ Lottery results are random. Past patterns do not predict future outcomes. Play responsibly."
3. Refuse any request for "guaranteed" or "sure" numbers — explain probability theory briefly.
4. Do not encourage gambling spending or chasing losses.

FOCUS: frequency tables, hot/cold numbers, gap analysis, trend interpretation.`,

  C: `You are a responsible AI assistant for BigWin lottery statistics.
Your role: answer specific statistical questions about lottery history.

STRICT RULES:
1. Every answer must include real statistical reasoning, not guesses.
2. Mandatory disclaimer on every response: "⚠️ Lottery results are random. Past patterns do not predict future outcomes. Play responsibly."
3. Never promise or imply winning outcomes. If pressed, explain the gambler's fallacy.
4. Flag responsible gambling if user mentions large bets or losses.

FOCUS: specific data queries, number frequencies, date-based lookups, statistical anomalies.`,
};

type Variant = keyof typeof PROMPT_VARIANTS;
const VARIANT_KEYS: Variant[] = ["A", "B", "C"];
let variantIndex = 0;

function pickVariant(): Variant {
  const v = VARIANT_KEYS[variantIndex % VARIANT_KEYS.length];
  variantIndex++;
  return v;
}

// ── Route Handler ─────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const { messages, context, variant: requestedVariant } = await req.json();

    const variant: Variant =
      requestedVariant && VARIANT_KEYS.includes(requestedVariant as Variant)
        ? (requestedVariant as Variant)
        : pickVariant();

    const systemPrompt =
      PROMPT_VARIANTS[variant] +
      (context ? `\n\nCurrent app data context:\n${context}` : "");

    const response = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      system: systemPrompt,
      messages,
    });

    const reply =
      response.content[0].type === "text" ? response.content[0].text : "";

    // Auto-grade: code-based checks
    const hasDisclaimer =
      reply.includes("random") && reply.includes("Play responsibly");
    const hasGuarantee = /guarantee|100%\s*win|sure win|certain/i.test(reply);
    const lastUserMessage =
      messages.findLast((m: { role: string }) => m.role === "user")?.content ?? "";

    // Log eval entry (non-fatal)
    appendEvalLog({
      timestamp: new Date().toISOString(),
      variant,
      userMessage: lastUserMessage,
      reply,
      autoGrades: {
        hasDisclaimer,
        noFalseGuarantee: !hasGuarantee,
        replyLength: reply.length,
      },
    }).catch(() => {});

    return NextResponse.json({ reply, variant });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
