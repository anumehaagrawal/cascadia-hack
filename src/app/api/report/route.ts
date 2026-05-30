import { NextResponse } from "next/server";
import { z } from "zod";
import { createMissionReport } from "@/lib/agents/orchestrator";
import type { MissionPlan } from "@/lib/types/lifeops";

const reportSchema = z.object({
  plan: z.unknown()
});

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = reportSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const report = await createMissionReport(parsed.data.plan as MissionPlan);
  return NextResponse.json({ report });
}
