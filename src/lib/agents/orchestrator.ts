import { runBoxDocumentAgent } from "@/lib/agents/document-agent";
import { runExecutionAgent } from "@/lib/agents/execution-agent";
import { runGapAnalysisAgent } from "@/lib/agents/gap-agent";
import { runReportAgent } from "@/lib/agents/report-agent";
import { runResearchAgent } from "@/lib/agents/research-agent";
import { runRoadmapAgent } from "@/lib/agents/roadmap-agent";
import { ensureMissionFolder } from "@/lib/integrations/box";
import type { MissionInput, MissionPlan } from "@/lib/types/lifeops";

export async function createMissionPlan(input: MissionInput): Promise<MissionPlan> {
  const id = crypto.randomUUID();
  const research = await runResearchAgent(input);
  const missionFolderId = await ensureMissionFolder(id);

  return {
    id,
    input,
    research,
    documents: {
      missionFolderId,
      documents: [],
      missingLikelyCategories: [...new Set(research.requirements.flatMap((requirement) => requirement.requiredDocuments))],
      expiredDocuments: []
    },
    gaps: {
      completedItems: [],
      missingItems: [],
      uncertainItems: [],
      risks: [],
      questionsForUser: []
    },
    roadmap: [],
    execution: {
      emails: [],
      callScripts: [],
      appointmentChecklist: [],
      formPrep: []
    },
    createdAt: new Date().toISOString()
  };
}

export async function analyzeMissionDocuments(plan: MissionPlan): Promise<MissionPlan> {
  const documents = await runBoxDocumentAgent(plan.id, plan.research.requirements, plan.documents.missionFolderId);
  const gaps = runGapAnalysisAgent(plan.research, documents);
  const roadmap = runRoadmapAgent(plan.research, gaps);
  const execution = runExecutionAgent(roadmap);

  return {
    ...plan,
    documents,
    gaps,
    roadmap,
    execution
  };
}

export async function createMissionReport(plan: MissionPlan) {
  return runReportAgent(plan);
}
