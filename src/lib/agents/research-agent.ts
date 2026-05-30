import { ApifyClient } from "apify-client";
import type { DocumentCategory, MissionInput, Requirement, ResearchResult } from "@/lib/types/lifeops";

const DEFAULT_ACTOR_ID = "apify/website-content-crawler";
const DEFAULT_APIFY_TIMEOUT_SECS = 300;
const DEFAULT_APIFY_MAX_CRAWL_PAGES = 25;
const DEFAULT_APIFY_DATASET_LIMIT = 25;
const DEFAULT_APIFY_MAX_CRAWL_DEPTH = 1;
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_GEMINI_PLANNER_MODEL = "gemini-2.5-flash";

type EvidencePage = {
  title: string;
  url: string;
  text: string;
};

type ApifyDatasetItem = {
  title?: unknown;
  metadata?: {
    title?: unknown;
  };
  url?: unknown;
  loadedUrl?: unknown;
  markdown?: unknown;
  text?: unknown;
  description?: unknown;
};

type LlmResearchResult = {
  summary: string;
  requirements: Array<{
    title: string;
    agency: string;
    category: Requirement["category"];
    description: string;
    requiredDocuments: DocumentCategory[];
    fee?: string;
    deadline?: string;
    sourceUrl: string;
    evidence: string;
  }>;
  fees: string[];
  deadlines: string[];
  agencies: string[];
  sourceUrls: string[];
};

type ResearchPlan = {
  summary: string;
  checklist: Array<{
    title: string;
    why: string;
    likelyAgencies: string[];
    officialSourceUrls?: string[];
  }>;
  sourceUrls: string[];
};

export async function runResearchAgent(input: MissionInput): Promise<ResearchResult> {
  if (!process.env.APIFY_TOKEN) {
    throw new Error("APIFY_TOKEN is required. LifeOps cannot create a mission without live Apify research.");
  }

  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is required. LifeOps needs Gemini to plan research and turn Apify evidence into an AI-generated checklist.");
  }

  const researchPlan = await planResearchWithOpenAi(input);
  const plannedUrls = normalizeUrls(researchPlan.sourceUrls);

  if (plannedUrls.length === 0) {
    throw new Error("Gemini did not return any official/public websites to scrape.");
  }

  const evidencePages = await scrapePlannedResearchSources(plannedUrls);

  if (evidencePages.length === 0) {
    throw new Error("Apify completed but returned no research evidence.");
  }

  return extractRequirementsWithOpenAi(input, researchPlan, evidencePages);
}

async function planResearchWithOpenAi(input: MissionInput): Promise<ResearchPlan> {
  const data = await callGeminiJson([
    {
      role: "system",
      content:
        "You are the LifeOps Planning Agent. Given a user's life-event task, determine the full checklist of workstreams and the official/public websites that should be scraped for evidence. Do not rely on hardcoded categories. Return only valid JSON."
    },
    {
      role: "user",
      content: JSON.stringify({
        mission: input,
        requiredJsonShape: {
          summary: "string",
          checklist: [
            {
              title: "string",
              why: "string",
              likelyAgencies: ["string"],
              officialSourceUrls: ["https://optional-additional-page.example/path"]
            }
          ],
          sourceUrls: ["https://..."]
        },
        instructions: [
          "Create a comprehensive checklist of what needs to be done for this life event.",
          "Include government, financial, legal, logistics, housing, insurance, employment, tax, healthcare, school, vehicle, utility, appointment, account-update, and document-prep workstreams when relevant.",
          "For each checklist item, identify the most relevant official/public websites to scrape.",
          "Prefer official government, agency, institution, utility, court, regulator, or authoritative public websites.",
          "Do not invent exact deep links when unsure; use the best authoritative page or domain URL that is likely to contain the information.",
          "Return 6 to 15 total source URLs when the task is complex.",
          "Do not include Google search URLs."
        ]
      })
    }
  ], process.env.GEMINI_PLANNER_MODEL || DEFAULT_GEMINI_PLANNER_MODEL);

  const parsed = JSON.parse(data) as ResearchPlan;
  return {
    summary: parsed.summary || "Gemini generated a research plan.",
    checklist: parsed.checklist || [],
    sourceUrls: normalizeUrls([...(parsed.sourceUrls || []), ...(parsed.checklist || []).flatMap((item) => item.officialSourceUrls || [])])
  };
}

async function scrapePlannedResearchSources(urls: string[]): Promise<EvidencePage[]> {
  const client = new ApifyClient({ token: process.env.APIFY_TOKEN });
  const actorId = process.env.APIFY_RESEARCH_ACTOR_ID || DEFAULT_ACTOR_ID;
  const timeout = Number(process.env.APIFY_TIMEOUT_SECS || DEFAULT_APIFY_TIMEOUT_SECS);
  const maxCrawlPages = Number(process.env.APIFY_MAX_CRAWL_PAGES || DEFAULT_APIFY_MAX_CRAWL_PAGES);
  const datasetLimit = Number(process.env.APIFY_DATASET_LIMIT || DEFAULT_APIFY_DATASET_LIMIT);
  const maxCrawlDepth = Number(process.env.APIFY_MAX_CRAWL_DEPTH || DEFAULT_APIFY_MAX_CRAWL_DEPTH);

  let run;

  try {
    run = await client.actor(actorId).call(
      {
        startUrls: urls.map((url) => ({ url })),
        maxCrawlPages,
        maxCrawlDepth,
        saveMarkdown: true
      },
      {
        timeout,
        waitSecs: timeout
      }
    );
  } catch (error) {
    throw new Error(`Apify planned-source research failed: ${formatApifyError(error)}`);
  }

  if (run.status !== "SUCCEEDED") {
    throw new Error(`Apify research did not complete successfully. Run ${run.id} finished with status ${run.status}.`);
  }

  const datasetItems = await client.dataset(run.defaultDatasetId).listItems({ limit: datasetLimit });

  return (datasetItems.items as ApifyDatasetItem[])
    .map((item) => ({
      title: String(item.title || item.metadata?.title || "Untitled source"),
      url: String(item.url || item.loadedUrl || ""),
      text: String(item.markdown || item.text || item.description || "").replace(/\s+/g, " ").slice(0, 3000)
    }))
    .filter((page) => page.url && page.text);
}

async function extractRequirementsWithOpenAi(input: MissionInput, researchPlan: ResearchPlan, evidencePages: EvidencePage[]): Promise<ResearchResult> {
  const data = await callGeminiJson([
    {
      role: "system",
      content:
        "You are the LifeOps Research Agent. Build a holistic, evidence-grounded checklist for a complex life event. Use the Gemini planning checklist and Apify evidence. Return only valid JSON."
    },
    {
      role: "user",
      content: buildOpenAiPrompt(input, researchPlan, evidencePages)
    }
  ], process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);

  const parsed = JSON.parse(data) as LlmResearchResult;
  return normalizeLlmResearch(parsed, evidencePages);
}

async function callGeminiJson(input: Array<{ role: "system" | "user"; content: string }>, model: string) {
  const prompt = input.map((message) => `${message.role.toUpperCase()}:\n${message.content}`).join("\n\n");
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: {
      "x-goog-api-key": process.env.GEMINI_API_KEY!,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        responseMimeType: "application/json"
      }
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(`Gemini request failed: ${data.error?.message || response.statusText}`);
  }

  return extractGeminiText(data);
}

function buildOpenAiPrompt(input: MissionInput, researchPlan: ResearchPlan, evidencePages: EvidencePage[]) {
  return JSON.stringify({
    mission: input,
    openAiResearchPlan: researchPlan,
    allowedDocumentCategories: ["ID", "proof_of_address", "business_plan", "formation_docs", "tax_docs", "lease", "insurance", "unknown"],
    requiredJsonShape: {
      summary: "string",
      requirements: [
        {
          title: "string",
          agency: "string",
          category: "ID | proof_of_address | business_plan | formation_docs | tax_docs | lease | insurance | unknown | fee | deadline | appointment | form",
          description: "string",
          requiredDocuments: ["ID | proof_of_address | business_plan | formation_docs | tax_docs | lease | insurance | unknown"],
          fee: "optional string",
          deadline: "optional string",
          sourceUrl: "string from evidence",
          evidence: "brief source-backed rationale"
        }
      ],
      fees: ["string"],
      deadlines: ["string"],
      agencies: ["string"],
      sourceUrls: ["string"]
    },
    instructions: [
      "Create a comprehensive checklist, not a minimal one.",
      "Start from the Gemini research plan checklist. Preserve the planned workstreams unless Apify evidence proves they are irrelevant.",
      "Include government, financial, legal, logistics, housing, insurance, employment, tax, healthcare, school, vehicle, utility, appointment, account-update, and document-prep workstreams when relevant.",
      "Every requirement must cite a sourceUrl from the evidence.",
      "Do not cite a broad or unrelated evidence page for a requirement.",
      "Use requiredDocuments only from allowedDocumentCategories.",
      "If a document type does not fit the allowed categories, use unknown and explain it in the description.",
      "Do not submit anything automatically."
    ],
    evidencePages
  });
}

function extractGeminiText(data: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }) {
  const text = data.candidates?.flatMap((candidate) => candidate.content?.parts || []).map((part) => part.text || "").join("\n").trim();

  if (!text) {
    throw new Error("Gemini research extraction returned no text.");
  }

  return text;
}

function normalizeLlmResearch(result: LlmResearchResult, evidencePages: EvidencePage[]): ResearchResult {
  const evidenceUrls = new Set(evidencePages.map((page) => page.url));
  const sourceUrls = result.sourceUrls?.length ? result.sourceUrls : [...evidenceUrls];
  const requirements = (result.requirements || []).map((requirement) => ({
    ...requirement,
    requiredDocuments: normalizeDocumentCategories(requirement.requiredDocuments),
    sourceUrl: evidenceUrls.has(requirement.sourceUrl) ? requirement.sourceUrl : sourceUrls[0] || evidencePages[0].url,
    evidence: requirement.evidence || "Requirement inferred from Apify evidence."
  }));

  if (requirements.length === 0) {
    throw new Error("LLM research extraction returned no requirements.");
  }

  return {
    summary: result.summary || `AI-generated checklist from ${evidencePages.length} Apify evidence pages.`,
    requirements,
    fees: result.fees || [],
    deadlines: result.deadlines || [],
    agencies: result.agencies?.length ? result.agencies : [...new Set(requirements.map((requirement) => requirement.agency))],
    sourceUrls
  };
}

function normalizeDocumentCategories(categories: DocumentCategory[]): DocumentCategory[] {
  const allowed = new Set<DocumentCategory>(["ID", "proof_of_address", "business_plan", "formation_docs", "tax_docs", "lease", "insurance", "unknown"]);
  return categories?.length ? categories.map((category) => (allowed.has(category) ? category : "unknown")) : ["unknown"];
}

function normalizeUrls(urls: string[]) {
  return [
    ...new Set(
      urls
        .map((url) => String(url || "").trim())
        .filter((url) => {
          try {
            const parsed = new URL(url);
            return /^https?:$/.test(parsed.protocol) && !/google\./i.test(parsed.hostname);
          } catch {
            return false;
          }
        })
    )
  ];
}

function formatApifyError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  if (/memory limit|exceed the memory limit/i.test(message)) {
    return `${message} Try again after the current Apify run finishes.`;
  }

  return message;
}
