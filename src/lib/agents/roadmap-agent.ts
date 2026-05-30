import type { GapAnalysis, ResearchResult, RoadmapTask } from "@/lib/types/lifeops";

export function runRoadmapAgent(research: ResearchResult, gaps: GapAnalysis): RoadmapTask[] {
  const missingText = gaps.missingItems.join(" ").toLowerCase();

  return research.requirements.map((requirement, index) => {
    const isBlocked = requirement.requiredDocuments.some((document) => missingText.includes(document.replaceAll("_", " ")));

    return {
      title: requirement.title,
      agency: requirement.agency,
      whyRequired: requirement.description,
      requiredDocuments: requirement.requiredDocuments,
      estimatedTime: index === 0 ? "30-60 minutes" : "1-3 business days",
      dependencies: index === 0 ? [] : [research.requirements[index - 1].title],
      status: isBlocked ? "blocked" : "ready",
      sourceUrl: requirement.sourceUrl
    };
  });
}
