# LifeOps MVP

LifeOps is an AI chief of staff for complex life events. This MVP starts a mission from a plain-language goal, researches official/public requirements with Apify, asks for documents, uploads them to Box, compares requirements against available files, and creates a mission report.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Tokens and access codes needed

For Box:

- `BOX_CLIENT_ID`
- `BOX_CLIENT_SECRET`
- `BOX_ENTERPRISE_ID`
- `BOX_JWT_PRIVATE_KEY`
- `BOX_JWT_PRIVATE_KEY_PASSPHRASE`
- `BOX_PUBLIC_KEY_ID`
- `BOX_ROOT_FOLDER_ID`

For quick local testing only, you can use:

- `BOX_DEVELOPER_TOKEN`
- `BOX_ROOT_FOLDER_ID`

For Apify:

- `APIFY_TOKEN`
- `APIFY_RESEARCH_ACTOR_ID` if you want to use a custom actor instead of `apify/website-content-crawler`
- `APIFY_TIMEOUT_SECS`, default `300` for a 5-minute scrape window
- `APIFY_MAX_CRAWL_PAGES`, default `25`
- `APIFY_DATASET_LIMIT`, default `25`
- `APIFY_MAX_CRAWL_DEPTH`, default `1`

For Gemini planning and extraction:

- `GEMINI_API_KEY`
- `GEMINI_PLANNER_MODEL`, default `gemini-2.5-flash`
- `GEMINI_MODEL`, default `gemini-2.5-flash`

## MVP scope

- Research Agent asks Gemini to determine a holistic checklist and official/public source websites, sends those URLs to Apify with crawl depth 1, then uses Gemini to infer final requirements from scraped evidence.
- Box Document Agent lists mission files, classifies document names/text, and flags missing or likely expired documents.
- Gap Analysis Agent compares research requirements with available Box documents.
- Roadmap Agent creates ordered tasks with dependencies and source URLs.
- Execution Agent drafts emails, call scripts, appointment checklists, and form prep.
- Report Agent generates Markdown and can save it to Box when credentials are configured.

The MVP does not submit forms or perform actions automatically.
