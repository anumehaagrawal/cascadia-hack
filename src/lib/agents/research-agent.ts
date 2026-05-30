import { ApifyClient } from "apify-client";
import type { DocumentCategory, MissionInput, Requirement, ResearchChecklistItem, ResearchResult } from "@/lib/types/lifeops";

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
    requiredDocumentNames?: string[];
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
  const plannedUrls = await validateAndRepairUrls(normalizeUrls(researchPlan.sourceUrls));

  if (plannedUrls.length === 0) {
    throw new Error("Gemini did not return any working official/public websites to scrape.");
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

async function validateAndRepairUrls(urls: string[]) {
  const repaired = await Promise.all(urls.map((url) => repairUrl(url)));
  return normalizeUrls(repaired.filter(Boolean) as string[]);
}

async function repairUrl(url: string) {
  const candidates = getUrlRepairCandidates(url);

  for (const candidate of candidates) {
    if (await isLikelyScrapableUrl(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

function getUrlRepairCandidates(url: string) {
  const parsed = new URL(url);
  const pathParts = parsed.pathname.split("/").filter(Boolean);
  const candidates = [url];

  for (let index = pathParts.length - 1; index >= 0; index -= 1) {
    const parent = new URL(parsed.origin);
    parent.pathname = `/${pathParts.slice(0, index).join("/")}`;
    candidates.push(parent.toString());
  }

  candidates.push(parsed.origin);
  return [...new Set(candidates)];
}

async function isLikelyScrapableUrl(url: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    let response = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal
    });

    if (response.status === 405 || response.status === 501) {
      response = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal
      });
    }

    return response.ok || response.status === 401 || response.status === 403;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function extractRequirementsWithOpenAi(input: MissionInput, researchPlan: ResearchPlan, evidencePages: EvidencePage[]): Promise<ResearchResult> {
  const data = await callGeminiJson([
    {
      role: "system",
      content:
        "You are the LifeOps Document Requirements Agent. Use Apify evidence to extract the specific documents, forms, proofs, certificates, IDs, applications, and records the user may need to prepare or upload. Return only valid JSON."
    },
    {
      role: "user",
      content: buildOpenAiPrompt(input, researchPlan, evidencePages)
    }
  ], process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL);

  const parsed = JSON.parse(data) as LlmResearchResult;
  return normalizeLlmResearch(parsed, researchPlan, evidencePages);
}

async function callGeminiJson(input: Array<{ role: "system" | "user"; content: string }>, model: string) {
  const prompt = input.map((message) => `${message.role.toUpperCase()}:\n${message.content}`).join("\n\n");

  for (let attempt = 0; attempt < 3; attempt += 1) {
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

    if (response.ok) {
      return extractGeminiText(data);
    }

    const message = data.error?.message || response.statusText;
    const retryDelayMs = getGeminiRetryDelayMs(data, message, attempt);

    if ((response.status === 429 || /quota|retry/i.test(message)) && attempt < 2) {
      await wait(retryDelayMs);
      continue;
    }

    throw new Error(`Gemini request failed: ${message}`);
  }

  throw new Error("Gemini request failed after retries.");
}

function getGeminiRetryDelayMs(data: { error?: { details?: Array<{ retryDelay?: string }> } }, message: string, attempt: number) {
  const detailDelay = data.error?.details?.find((detail) => detail.retryDelay)?.retryDelay;
  const detailSeconds = detailDelay ? Number(detailDelay.replace("s", "")) : undefined;
  const messageSeconds = Number(message.match(/retry in ([\d.]+)s/i)?.[1]);
  const seconds = detailSeconds || (Number.isFinite(messageSeconds) ? messageSeconds : undefined) || 8 * (attempt + 1);
  return Math.min(Math.ceil(seconds * 1000), 30000);
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
          requiredDocumentNames: ["specific document names from source text, e.g. passport, signed lease, Articles of Organization"],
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
      "Do not generate the action checklist here. The action checklist is already in openAiResearchPlan.",
      "Only generate entries for source-backed documents, forms, proofs, IDs, certificates, applications, or records mentioned or strongly implied by Apify evidence.",
      "Every document requirement must cite a sourceUrl from the evidence.",
      "Do not cite a broad or unrelated evidence page for a requirement.",
      "Extract specific document names from Apify evidence. Do not only return broad categories like ID or tax_docs.",
      "Put specific upload/bring/prepare document names in requiredDocumentNames, including required forms such as Articles of Organization, Statement of Information, EIN confirmation, seller's permit application, proof of address, government ID, lease, insurance certificate, or similar source-backed items.",
      "Map those specific document names into requiredDocuments categories for gap analysis.",
      "Use requiredDocuments only from allowedDocumentCategories.",
      "Use unknown only when the source clearly requires a document but it does not fit the allowed categories.",
      "If no documents are found in the evidence, return an empty requirements array rather than action tasks.",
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

function normalizeLlmResearch(result: LlmResearchResult, researchPlan: ResearchPlan, evidencePages: EvidencePage[]): ResearchResult {
  const evidenceUrls = new Set(evidencePages.map((page) => page.url));
  const sourceUrls = result.sourceUrls?.length ? result.sourceUrls : [...evidenceUrls];
  const requirements = (result.requirements || []).map((requirement) => ({
    ...requirement,
    requiredDocuments: normalizeDocumentCategories(requirement.requiredDocuments),
    requiredDocumentNames: normalizeDocumentNames(requirement.requiredDocumentNames),
    sourceUrl: evidenceUrls.has(requirement.sourceUrl) ? requirement.sourceUrl : sourceUrls[0] || evidencePages[0].url,
    evidence: requirement.evidence || "Requirement inferred from Apify evidence."
  }));

  return {
    summary: researchPlan.summary || result.summary || `AI-generated checklist from ${evidencePages.length} Apify evidence pages.`,
    checklist: normalizePlanChecklist(researchPlan),
    requirements,
    fees: result.fees || [],
    deadlines: result.deadlines || [],
    agencies: result.agencies?.length ? result.agencies : [...new Set(requirements.map((requirement) => requirement.agency))],
    sourceUrls
  };
}

function normalizePlanChecklistFromPlan(plan: ResearchPlan): ResearchChecklistItem[] {
  return (plan.checklist || []).map((item) => ({
    title: item.title || "Untitled task",
    why: item.why || "Part of the mission checklist.",
    agencies: item.likelyAgencies || [],
    sourceUrls: normalizeUrls(item.officialSourceUrls || [])
  }));
}

function normalizePlanChecklist(plan?: ResearchPlan): ResearchChecklistItem[] {
  return plan ? normalizePlanChecklistFromPlan(plan) : [];
}

function normalizeDocumentCategories(categories: DocumentCategory[]): DocumentCategory[] {
  const allowed = new Set<DocumentCategory>(["ID", "proof_of_address", "business_plan", "formation_docs", "tax_docs", "lease", "insurance", "unknown"]);
  return categories?.length ? [...new Set(categories.map((category) => (allowed.has(category) ? category : "unknown")))] : [];
}

function normalizeDocumentNames(names?: string[]) {
  return [
    ...new Set(
      (names || [])
        .map((name) => String(name || "").trim())
        .filter((name) => name.length > 1)
    )
  ];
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
