export type DocumentCategory =
  | "ID"
  | "proof_of_address"
  | "business_plan"
  | "formation_docs"
  | "tax_docs"
  | "lease"
  | "insurance"
  | "unknown";

export type MissionInput = {
  goal: string;
  location?: string;
  timeline?: string;
  context?: string;
};

export type Requirement = {
  title: string;
  agency: string;
  category: DocumentCategory | "fee" | "deadline" | "appointment" | "form";
  description: string;
  requiredDocuments: DocumentCategory[];
  requiredDocumentNames?: string[];
  fee?: string;
  deadline?: string;
  sourceUrl: string;
  evidence: string;
};

export type ResearchChecklistItem = {
  title: string;
  why: string;
  agencies: string[];
  sourceUrls: string[];
};

export type ResearchResult = {
  summary: string;
  checklist: ResearchChecklistItem[];
  requirements: Requirement[];
  fees: string[];
  deadlines: string[];
  agencies: string[];
  sourceUrls: string[];
};

export type MissionDocument = {
  id: string;
  name: string;
  category: DocumentCategory;
  confidence?: "high" | "medium" | "low";
  validationReason?: string;
  uploadedAt?: string;
  expiresAt?: string;
  source: "box" | "local-placeholder";
  textPreview?: string;
};

export type DocumentAnalysis = {
  missionFolderId?: string;
  documents: MissionDocument[];
  missingLikelyCategories: DocumentCategory[];
  expiredDocuments: MissionDocument[];
};

export type GapAnalysis = {
  completedItems: string[];
  missingItems: string[];
  uncertainItems: string[];
  risks: string[];
  questionsForUser: string[];
};

export type RoadmapTask = {
  title: string;
  agency: string;
  whyRequired: string;
  requiredDocuments: DocumentCategory[];
  estimatedTime: string;
  dependencies: string[];
  status: "not_started" | "blocked" | "ready" | "done";
  sourceUrl: string;
};

export type ExecutionPlan = {
  emails: string[];
  callScripts: string[];
  appointmentChecklist: string[];
  formPrep: string[];
};

export type MissionReport = {
  markdown: string;
  savedToBox: boolean;
  boxFileId?: string;
};

export type MissionPlan = {
  id: string;
  input: MissionInput;
  research: ResearchResult;
  documents: DocumentAnalysis;
  gaps: GapAnalysis;
  roadmap: RoadmapTask[];
  execution: ExecutionPlan;
  report?: MissionReport;
  createdAt: string;
};
