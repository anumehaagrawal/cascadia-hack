import { NextResponse } from "next/server";
import { z } from "zod";
import { createMissionPlan } from "@/lib/agents/orchestrator";
import { getMissingBoxConfig } from "@/lib/integrations/box";

const missionSchema = z.object({
  goal: z.string().min(8, "Tell LifeOps what you want to accomplish."),
  location: z.string().optional(),
  timeline: z.string().optional(),
  context: z.string().optional()
});

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Mission request body must be valid JSON." }, { status: 400 });
  }

  const parsed = missionSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const missingBoxConfig = getMissingBoxConfig();

  if (!process.env.APIFY_TOKEN || !process.env.GEMINI_API_KEY || missingBoxConfig.length > 0) {
    return NextResponse.json(
      {
        error: "LifeOps requires live Box, Apify, and LLM integrations before starting a mission.",
        integrationStatus: {
          apifyConfigured: Boolean(process.env.APIFY_TOKEN),
          llmConfigured: Boolean(process.env.GEMINI_API_KEY),
          boxConfigured: missingBoxConfig.length === 0,
          missingBoxConfig
        }
      },
      { status: 503 }
    );
  }

  try {
    const plan = await createMissionPlan(parsed.data);

    return NextResponse.json({
      plan,
      integrationStatus: {
        apifyConfigured: true,
        llmConfigured: true,
        boxConfigured: true,
        missingBoxConfig: []
      }
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Live Box/Apify mission orchestration failed.",
        integrationStatus: {
          apifyConfigured: Boolean(process.env.APIFY_TOKEN),
          llmConfigured: Boolean(process.env.GEMINI_API_KEY),
          boxConfigured: getMissingBoxConfig().length === 0,
          missingBoxConfig: getMissingBoxConfig()
        }
      },
      { status: 502 }
    );
  }
}
