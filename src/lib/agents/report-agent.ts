import { saveTextToBox } from "@/lib/integrations/box";
import type { MissionPlan, MissionReport } from "@/lib/types/lifeops";

export async function runReportAgent(plan: MissionPlan): Promise<MissionReport> {
  const markdown = renderMissionReport(plan);

  if (plan.documents.missionFolderId) {
    try {
      const file = await saveTextToBox(plan.documents.missionFolderId, "lifeops-mission-report.md", markdown);
      return { markdown, savedToBox: true, boxFileId: file.id };
    } catch (error) {
      console.error("Could not save report to Box", error);
    }
  }

  return { markdown, savedToBox: false };
}

export function renderMissionReport(plan: MissionPlan) {
  const lines = [
    `# LifeOps Mission Report`,
    ``,
    `**Goal:** ${plan.input.goal}`,
    plan.input.location ? `**Location:** ${plan.input.location}` : "",
    plan.input.timeline ? `**Timeline:** ${plan.input.timeline}` : "",
    ``,
    `## Research Summary`,
    plan.research.summary,
    ``,
    `## Documents`,
    plan.documents.documents.length
      ? plan.documents.documents.map((document) => `- ${document.name}: ${document.category}`).join("\n")
      : "- No Box documents found yet.",
    ``,
    `## Gap Analysis`,
    `### Completed`,
    plan.gaps.completedItems.length ? plan.gaps.completedItems.map((item) => `- ${item}`).join("\n") : "- None yet.",
    `### Missing`,
    plan.gaps.missingItems.length ? plan.gaps.missingItems.map((item) => `- ${item}`).join("\n") : "- None detected.",
    `### Risks`,
    plan.gaps.risks.map((risk) => `- ${risk}`).join("\n"),
    ``,
    `## Roadmap`,
    plan.roadmap
      .map(
        (task, index) =>
          `${index + 1}. **${task.title}** (${task.status})\n   - Agency: ${task.agency}\n   - Documents: ${task.requiredDocuments.join(", ")}\n   - Source: ${task.sourceUrl}`
      )
      .join("\n"),
    ``,
    `## Next Actions`,
    `### Email Draft`,
    plan.execution.emails[0],
    ``,
    `### Call Script`,
    plan.execution.callScripts[0]
  ];

  return lines.filter(Boolean).join("\n");
}
