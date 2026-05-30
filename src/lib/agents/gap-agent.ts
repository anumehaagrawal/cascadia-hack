import { DOCUMENT_CATEGORY_LABELS } from "@/lib/data/document-categories";
import type { DocumentAnalysis, GapAnalysis, ResearchResult } from "@/lib/types/lifeops";

export function runGapAnalysisAgent(research: ResearchResult, documents: DocumentAnalysis): GapAnalysis {
  const presentCategories = new Set(documents.documents.map((document) => document.category));
  const completedItems: string[] = [];
  const missingItems: string[] = [];
  const uncertainItems: string[] = [];

  for (const requirement of research.requirements) {
    const missingDocs = requirement.requiredDocuments.filter((category) => !presentCategories.has(category));
    const missingDocNames = requirement.requiredDocumentNames?.length
      ? requirement.requiredDocumentNames
      : missingDocs.map((category) => DOCUMENT_CATEGORY_LABELS[category]);

    if (missingDocs.length === 0) {
      completedItems.push(requirement.title);
    } else {
      missingItems.push(`${requirement.title}: ${missingDocNames.join(", ")}`);
    }
  }

  if (documents.documents.some((document) => document.category === "unknown")) {
    uncertainItems.push("Some uploaded files could not be classified. Review unknown files manually.");
  }

  return {
    completedItems,
    missingItems,
    uncertainItems,
    risks: [
      ...documents.expiredDocuments.map((document) => `${document.name} appears expired.`),
      "Fees and deadlines can change; verify each official source before submitting anything.",
      "MVP mode does not submit applications, book appointments, or provide legal advice."
    ],
    questionsForUser: [
      "What jurisdiction, address, or agency office applies to this mission?",
      "Are there hard deadlines, travel dates, closing dates, or filing windows?",
      "Do any documents use a name, address, or entity name that differs from the current application?"
    ]
  };
}
