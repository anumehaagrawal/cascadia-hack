import type { ExecutionPlan, RoadmapTask } from "@/lib/types/lifeops";

export function runExecutionAgent(tasks: RoadmapTask[]): ExecutionPlan {
  const readyTasks = tasks.filter((task) => task.status === "ready");
  const firstTask = readyTasks[0] || tasks[0];

  return {
    emails: [
      `Subject: Question about ${firstTask?.title || "my application"}\n\nHello,\n\nI am preparing materials for this process and would like to confirm the current requirements, accepted document formats, fees, and appointment availability. Could you please point me to the official checklist or next step?\n\nThank you.`
    ],
    callScripts: [
      `Hi, I am calling about ${firstTask?.title || "an application process"}. Can you confirm the documents required, current fee, deadline, appointment process, and the official page where these details are published?`
    ],
    appointmentChecklist: [
      "Government ID",
      "Proof of address",
      "All agency forms",
      "Payment method for fees",
      "Printed appointment confirmation",
      "Copies of supporting documents"
    ],
    formPrep: [
      "Verify legal name, address, dates, and entity details match across documents.",
      "Save blank forms and instructions from official source URLs.",
      "Prepare a question list for ambiguous or jurisdiction-specific requirements."
    ]
  };
}
