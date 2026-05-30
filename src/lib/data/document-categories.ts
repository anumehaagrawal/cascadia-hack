import type { DocumentCategory } from "@/lib/types/lifeops";

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  ID: "Government ID",
  proof_of_address: "Proof of address",
  business_plan: "Business plan",
  formation_docs: "Formation documents",
  tax_docs: "Tax documents",
  lease: "Lease",
  insurance: "Insurance",
  unknown: "Unknown"
};

export const DOCUMENT_KEYWORDS: Record<DocumentCategory, string[]> = {
  ID: ["passport", "license", "identity", "id card", "green card", "visa"],
  proof_of_address: ["utility", "address", "bank statement", "mortgage", "residency"],
  business_plan: ["business plan", "pitch", "market analysis", "forecast"],
  formation_docs: ["articles", "incorporation", "organization", "operating agreement", "certificate"],
  tax_docs: ["tax", "ein", "irs", "w-2", "1099", "return"],
  lease: ["lease", "rental", "landlord", "tenant"],
  insurance: ["insurance", "policy", "coverage", "liability"],
  unknown: []
};

export const ALL_DOCUMENT_CATEGORIES = Object.keys(DOCUMENT_CATEGORY_LABELS) as DocumentCategory[];
