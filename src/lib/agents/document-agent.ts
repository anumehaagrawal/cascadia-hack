import { ALL_DOCUMENT_CATEGORIES, DOCUMENT_KEYWORDS } from "@/lib/data/document-categories";
import { askBoxAiAboutFile, ensureMissionFolder, listMissionFiles } from "@/lib/integrations/box";
import type { DocumentAnalysis, DocumentCategory, MissionDocument, Requirement } from "@/lib/types/lifeops";

type BoxAiDocumentValidation = {
  category?: DocumentCategory;
  confidence?: "high" | "medium" | "low";
  reason?: string;
  expirationDate?: string;
};

export async function runBoxDocumentAgent(missionId: string, requirements: Requirement[], folderId?: string): Promise<DocumentAnalysis> {
  const missionFolderId = folderId || (await ensureMissionFolder(missionId));
  const files = await listMissionFiles(missionFolderId);

  const documents: MissionDocument[] = await Promise.all(
    files.filter((file) => !file.name.startsWith("lifeops-internal-")).map(async (file) => {
      const boxAiValidation = await validateDocumentWithBoxAi(file.id, file.name, requirements);
      const category = boxAiValidation.category || classifyDocument(file.name);

      return {
        id: file.id,
        name: file.name,
        category,
        confidence: boxAiValidation.confidence || (category === "unknown" ? "low" : "medium"),
        validationReason: boxAiValidation.reason || "Classified from Box file metadata.",
        uploadedAt: file.created_at,
        expiresAt: boxAiValidation.expirationDate || inferExpiry(file.name),
        source: "box"
      };
    })
  );

  const requiredCategories = new Set(requirements.flatMap((requirement) => requirement.requiredDocuments));
  const presentCategories = new Set(documents.map((document) => document.category));
  const missingLikelyCategories = [...requiredCategories].filter((category) => !presentCategories.has(category));

  return {
    missionFolderId,
    documents,
    missingLikelyCategories,
    expiredDocuments: documents.filter((document) => document.expiresAt && new Date(document.expiresAt) < new Date())
  };
}

export function classifyDocument(text: string): DocumentCategory {
  const normalized = text.toLowerCase();

  for (const category of ALL_DOCUMENT_CATEGORIES) {
    if (category === "unknown") continue;
    if (DOCUMENT_KEYWORDS[category].some((keyword) => normalized.includes(keyword))) {
      return category;
    }
  }

  return "unknown";
}

async function validateDocumentWithBoxAi(fileId: string, fileName: string, requirements: Requirement[]): Promise<BoxAiDocumentValidation> {
  const prompt = JSON.stringify({
    role: "LifeOps Box Document Agent",
    task: "Inspect this Box file and classify whether it satisfies one of the allowed document categories for the user's mission requirements.",
    fileName,
    allowedCategories: ALL_DOCUMENT_CATEGORIES,
    categoryRules: {
      ID: "Government-issued identity documents, including passport, driver's license, state ID, national ID, visa, green card, or other official ID.",
      proof_of_address: "Utility bill, bank statement, lease, mortgage statement, government mail, or other accepted address proof.",
      business_plan: "Business plan, pitch, market analysis, or financial forecast.",
      formation_docs: "Articles of organization/incorporation, certificate of formation, operating agreement, bylaws, or entity registration documents.",
      tax_docs: "IRS or state tax documents, EIN confirmation, tax returns, W-2, 1099, or tax clearance.",
      lease: "Lease, rental agreement, landlord agreement, or occupancy document.",
      insurance: "Insurance policy, binder, certificate of insurance, or coverage proof.",
      unknown: "Use only when the file cannot be read or does not match any allowed category."
    },
    missionRequirements: requirements.map((requirement) => ({
      title: requirement.title,
      requiredDocuments: requirement.requiredDocuments,
      requiredDocumentNames: requirement.requiredDocumentNames || []
    })),
    responseRules: [
      "Return only JSON.",
      "If the uploaded file is a government ID, category must be ID.",
      "Do not mark a file unknown just because the filename is generic; inspect the Box file content when possible.",
      "Use confidence high only when the content clearly matches; medium when likely; low when uncertain.",
      "If an expiration date appears on the document, return it as YYYY-MM-DD; otherwise null."
    ],
    requiredJsonShape: {
      category: "ID | proof_of_address | business_plan | formation_docs | tax_docs | lease | insurance | unknown",
      confidence: "high | medium | low",
      reason: "short explanation",
      expirationDate: "YYYY-MM-DD or null"
    }
  });

  try {
    const answer = await askBoxAiAboutFile(fileId, prompt);
    return normalizeBoxAiValidation(JSON.parse(extractJson(answer)));
  } catch (error) {
    console.error(`Box AI could not validate ${fileName}`, error);
    return {
      category: classifyDocument(fileName),
      confidence: "low",
      reason: "Box AI validation failed; temporarily classified from filename."
    };
  }
}

function normalizeBoxAiValidation(value: Record<string, unknown>): BoxAiDocumentValidation {
  const category = normalizeCategory(value.category);
  const confidence = value.confidence === "high" || value.confidence === "medium" || value.confidence === "low" ? value.confidence : "low";
  const reason = typeof value.reason === "string" ? value.reason : undefined;
  const expirationDate = typeof value.expirationDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.expirationDate) ? value.expirationDate : undefined;

  return { category, confidence, reason, expirationDate };
}

function normalizeCategory(value: unknown): DocumentCategory {
  const normalized = String(value || "unknown").toLowerCase().replace(/[\s-]+/g, "_");
  const aliases: Record<string, DocumentCategory> = {
    government_id: "ID",
    govt_id: "ID",
    photo_id: "ID",
    state_id: "ID",
    driver_license: "ID",
    drivers_license: "ID",
    passport: "ID",
    identity: "ID",
    id: "ID"
  };

  if (aliases[normalized]) return aliases[normalized];
  return ALL_DOCUMENT_CATEGORIES.find((category) => category.toLowerCase() === normalized) || "unknown";
}

function extractJson(text: string) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const object = text.match(/\{[\s\S]*\}/);
  return object?.[0] || text;
}

function inferExpiry(name: string) {
  const match = name.match(/\b(20\d{2})[-_ /.]?(0[1-9]|1[0-2])[-_ /.]?([0-2]\d|3[01])\b/);
  if (!match) return undefined;
  return `${match[1]}-${match[2]}-${match[3]}`;
}
