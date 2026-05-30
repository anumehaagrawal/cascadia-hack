"use client";

import { ArrowRight, CheckCircle2, ClipboardList, FileUp, Folder, Loader2, Mail, Phone, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/data/document-categories";
import type { MissionPlan, MissionReport } from "@/lib/types/lifeops";

type IntegrationStatus = {
  apifyConfigured: boolean;
  llmConfigured?: boolean;
  boxConfigured: boolean;
  missingBoxConfig: string[];
};

const examples = ["Start an LLC in California", "Move from New York to Austin", "Prepare for a visa renewal", "Buy a first home"];

export default function Home() {
  const [goal, setGoal] = useState("");
  const [location, setLocation] = useState("");
  const [timeline, setTimeline] = useState("");
  const [context, setContext] = useState("");
  const [plan, setPlan] = useState<MissionPlan | null>(null);
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [report, setReport] = useState<MissionReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [analysisComplete, setAnalysisComplete] = useState(false);
  const [error, setError] = useState("");
  const [progressMessage, setProgressMessage] = useState("");

  const missingTokens = useMemo(() => {
    const missing = [];
    if (!status?.apifyConfigured) missing.push("APIFY_TOKEN");
    if (!status?.llmConfigured) missing.push("GEMINI_API_KEY");
    if (status?.missingBoxConfig.length) missing.push(...status.missingBoxConfig);
    return [...new Set(missing)];
  }, [status]);

  const requestedDocuments = useMemo(() => {
    if (!plan) return [];
    const specificDocumentNames = plan.research.requirements.flatMap((requirement) => requirement.requiredDocumentNames || []);
    if (specificDocumentNames.length) return [...new Set(specificDocumentNames)];

    return [...new Set(plan.research.requirements.flatMap((requirement) => requirement.requiredDocuments))]
      .filter((category) => category !== "unknown")
      .map((category) => DOCUMENT_CATEGORY_LABELS[category]);
  }, [plan]);

  const missingItemsByTask = useMemo(() => {
    if (!plan) return new Map<string, string>();

    return new Map(
      plan.gaps.missingItems.map((item) => {
        const separatorIndex = item.indexOf(":");
        if (separatorIndex === -1) return [item, ""];
        return [item.slice(0, separatorIndex), item.slice(separatorIndex + 1).trim()];
      })
    );
  }, [plan]);

  const researchChecklist = useMemo(() => {
    if (!plan) return [];
    if (plan.research.checklist?.length) return plan.research.checklist;

    return plan.research.requirements.map((requirement) => ({
      title: requirement.title,
      why: requirement.description,
      agencies: [requirement.agency],
      sourceUrls: [requirement.sourceUrl]
    }));
  }, [plan]);

  async function startMission() {
    if (!goal.trim()) {
      setError("Tell LifeOps what you want to accomplish.");
      return;
    }

    setLoading(true);
    setError("");
    setReport(null);
    setPlan(null);
    setAnalysisComplete(false);
    setProgressMessage("Starting live Apify research and creating the Box mission folder. This can take about a minute.");

    try {
      const response = await fetch("/api/missions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal, location, timeline, context })
      });
      const data = await response.json();
      if (!response.ok) {
        const message = typeof data.error === "string" ? data.error : data.error?.formErrors?.[0] || "Could not start mission.";
        setStatus(data.integrationStatus || null);
        throw new Error(message);
      }
      setPlan(data.plan);
      setStatus(data.integrationStatus);
      setProgressMessage("Research complete. Upload the requested files to the Box mission folder, then run document analysis.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setProgressMessage("");
    } finally {
      setLoading(false);
    }
  }

  async function createReport() {
    if (!plan) return;
    setReportLoading(true);
    const response = await fetch("/api/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan })
    });
    const data = await response.json();
    setReport(data.report);
    setReportLoading(false);
  }

  async function uploadFiles(files: FileList | null) {
    if (!plan?.documents.missionFolderId || !files?.length) return;
    setUploadLoading(true);
    setError("");
    setProgressMessage("Uploading files to the Box mission folder.");

    try {
      for (const file of Array.from(files)) {
        const formData = new FormData();
        formData.append("folderId", plan.documents.missionFolderId);
        formData.append("file", file);

        const response = await fetch("/api/upload", {
          method: "POST",
          body: formData
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || `Could not upload ${file.name}.`);
        }
      }

      setProgressMessage("Files uploaded to Box. Running Box document analysis now.");
      await analyzeBoxDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      setProgressMessage("");
    } finally {
      setUploadLoading(false);
    }
  }

  async function analyzeBoxDocuments() {
    if (!plan) return;
    setUploadLoading(true);
    setError("");
    setReport(null);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Could not analyze Box documents.");
      }
      setPlan(data.plan);
      setAnalysisComplete(true);
      setProgressMessage("Box documents analyzed. Gap analysis and roadmap are ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Box document analysis failed.");
      setProgressMessage("");
    } finally {
      setUploadLoading(false);
    }
  }

  return (
    <main>
      <section className="topbar">
        <div className="brand">
          <ShieldCheck size={24} />
          <span>LifeOps</span>
        </div>
        <div className="status-pill">MVP agent workspace</div>
      </section>

      <section className="mission-shell">
        <div className="intro">
          <p className="eyebrow">AI chief of staff</p>
          <h1>Turn complex life events into a sourced action plan.</h1>
          <p className="lede">
            LifeOps researches requirements, checks your Box documents, finds gaps, and produces the roadmap, scripts, and report.
          </p>
        </div>

        <div className="mission-form">
          <label>
            What do you want to do?
            <textarea value={goal} onChange={(event) => setGoal(event.target.value)} placeholder="Example: Start an LLC in California as a first-time founder" required />
          </label>
          <div className="example-row">
            {examples.map((example) => (
              <button key={example} type="button" onClick={() => setGoal(example)}>
                {example}
              </button>
            ))}
          </div>
          <div className="form-grid">
            <label>
              Location
              <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="City, state, or country" />
            </label>
            <label>
              Timeline
              <input value={timeline} onChange={(event) => setTimeline(event.target.value)} placeholder="Deadline or target date" />
            </label>
          </div>
          <label>
            Extra context
            <input value={context} onChange={(event) => setContext(event.target.value)} placeholder="Constraints, personal details, agencies, edge cases" />
          </label>
          <button className="primary-button" type="button" disabled={loading} onClick={startMission}>
            {loading ? <Loader2 className="spin" size={18} /> : <ArrowRight size={18} />}
            {loading ? "Working..." : "Start mission"}
          </button>
          {progressMessage ? <p className="progress">{progressMessage}</p> : null}
          {error ? <p className="error">{error}</p> : null}
        </div>
      </section>

      {status ? (
        <section className="integration-band">
          <div>
            <h2>Integration Setup</h2>
            <p>{missingTokens.length ? "Add these values to .env.local before live Box upload and Apify research." : "Box and Apify are configured."}</p>
          </div>
          <div className="token-grid">
            {missingTokens.length ? missingTokens.map((token) => <code key={token}>{token}</code>) : <code>Ready</code>}
          </div>
        </section>
      ) : null}

      {plan ? (
        <section className="workspace">
          <Panel icon={<ClipboardList size={20} />} title="Research Requirements">
            <p>{plan.research.summary}</p>
            <div className="requirement-list">
              {researchChecklist.map((item) => (
                <article key={item.title}>
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.agencies.join(", ") || "Source-backed research item"}</span>
                    <small>{item.why}</small>
                  </div>
                  {item.sourceUrls[0] ? (
                    <a href={item.sourceUrls[0]} target="_blank" rel="noreferrer">
                      Source
                    </a>
                  ) : null}
                </article>
              ))}
            </div>
          </Panel>

          <Panel icon={<Folder size={20} />} title="Box Documents">
            <p>Mission folder: {plan.documents.missionFolderId || "Box not configured yet"}</p>
            <div className="upload-box">
              <div>
                <strong>Upload these document types</strong>
                <ul>
                  {requestedDocuments.length ? requestedDocuments.map((document) => <li key={document}>{document}</li>) : <li>No specific document category found yet.</li>}
                </ul>
              </div>
              <label className="file-picker">
                <FileUp size={18} />
                {uploadLoading ? "Working..." : "Upload to Box"}
                <input type="file" multiple disabled={uploadLoading} onChange={(event) => uploadFiles(event.target.files)} />
              </label>
              <button className="secondary-button" type="button" disabled={uploadLoading} onClick={analyzeBoxDocuments}>
                {uploadLoading ? <Loader2 className="spin" size={18} /> : <CheckCircle2 size={18} />}
                Analyze Box files
              </button>
            </div>
            <div className="doc-grid">
              {plan.documents.documents.length ? (
                plan.documents.documents.map((document) => (
                  <div key={document.id} className="doc-chip">
                    {document.name}
                    <span>{document.category}</span>
                    {document.confidence ? <small>Box validation: {document.confidence}</small> : null}
                    {document.validationReason ? <small>{document.validationReason}</small> : null}
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <FileUp size={28} />
                  <span>Upload files to Box before running gap analysis.</span>
                </div>
              )}
            </div>
          </Panel>

          {analysisComplete ? (
            <Panel icon={<CheckCircle2 size={20} />} title="Roadmap & Gaps">
              <div className="metric-row">
                <Metric label="Completed" value={plan.gaps.completedItems.length} />
                <Metric label="Blocked" value={plan.gaps.missingItems.length} />
                <Metric label="Needs review" value={plan.gaps.uncertainItems.length} />
              </div>
              <div className="task-list">
                {plan.roadmap.map((task, index) => (
                  <article key={task.title}>
                    <span>{index + 1}</span>
                    <div>
                      <strong>{task.title}</strong>
                      <p>{task.whyRequired}</p>
                      {missingItemsByTask.get(task.title) ? <small>Missing: {missingItemsByTask.get(task.title)}</small> : null}
                    </div>
                    <em>{task.status.replace("_", " ")}</em>
                  </article>
                ))}
              </div>
              {plan.gaps.uncertainItems.length ? (
                <ul>
                  {plan.gaps.uncertainItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </Panel>
          ) : null}

          {analysisComplete ? (
            <Panel icon={<Mail size={20} />} title="Execution Drafts">
              <pre>{plan.execution.emails[0]}</pre>
              <div className="script-line">
                <Phone size={18} />
                <span>{plan.execution.callScripts[0]}</span>
              </div>
            </Panel>
          ) : null}

          {analysisComplete ? (
            <Panel icon={<FileUp size={20} />} title="Mission Report">
              <button className="secondary-button" onClick={createReport} disabled={reportLoading}>
                {reportLoading ? <Loader2 className="spin" size={18} /> : <FileUp size={18} />}
                Generate report
              </button>
              {report ? (
                <>
                  <p>{report.savedToBox ? `Saved to Box as file ${report.boxFileId}` : "Generated locally. Connect Box to save it into the mission folder."}</p>
                  <pre>{report.markdown}</pre>
                </>
              ) : null}
            </Panel>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}

function Panel({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-title">
        {icon}
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="metric">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
