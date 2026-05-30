import { NextResponse } from "next/server";
import { analyzeMissionDocuments } from "@/lib/agents/orchestrator";
import type { MissionPlan } from "@/lib/types/lifeops";

export async function POST(request: Request) {
  let body: { plan?: MissionPlan };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Analysis request body must be valid JSON." }, { status: 400 });
  }

  if (!body.plan?.id || !body.plan.documents.missionFolderId) {
    return NextResponse.json({ error: "A mission plan with a Box folder is required." }, { status: 400 });
  }

  try {
    const plan = await analyzeMissionDocuments(body.plan);
    return NextResponse.json({ plan });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Box document analysis failed." },
      { status: 502 }
    );
  }
}
