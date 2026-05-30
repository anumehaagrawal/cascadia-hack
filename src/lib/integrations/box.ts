import BoxSDK from "box-node-sdk";
import type { Readable } from "node:stream";

type BoxFile = {
  id: string;
  name: string;
  created_at?: string;
  modified_at?: string;
};

export function isBoxConfigured() {
  return Boolean(
    process.env.BOX_ROOT_FOLDER_ID &&
      (process.env.BOX_DEVELOPER_TOKEN ||
        (process.env.BOX_CLIENT_ID &&
          process.env.BOX_CLIENT_SECRET &&
          process.env.BOX_ENTERPRISE_ID &&
          process.env.BOX_JWT_PRIVATE_KEY &&
          process.env.BOX_PUBLIC_KEY_ID))
  );
}

export function getMissingBoxConfig() {
  const required = ["BOX_ROOT_FOLDER_ID"];
  const jwtRequired = [
    "BOX_CLIENT_ID",
    "BOX_CLIENT_SECRET",
    "BOX_ENTERPRISE_ID",
    "BOX_JWT_PRIVATE_KEY",
    "BOX_PUBLIC_KEY_ID"
  ];

  if (process.env.BOX_DEVELOPER_TOKEN) {
    return required.filter((key) => !process.env[key]);
  }

  return [...required, ...jwtRequired].filter((key) => !process.env[key]);
}

function getBoxClient() {
  if (process.env.BOX_DEVELOPER_TOKEN) {
    const sdk = new BoxSDK({
      clientID: process.env.BOX_CLIENT_ID || "developer-token-client",
      clientSecret: process.env.BOX_CLIENT_SECRET || "developer-token-secret"
    });
    return sdk.getBasicClient(process.env.BOX_DEVELOPER_TOKEN);
  }

  const sdk = BoxSDK.getPreconfiguredInstance({
    boxAppSettings: {
      clientID: process.env.BOX_CLIENT_ID!,
      clientSecret: process.env.BOX_CLIENT_SECRET!,
      appAuth: {
        publicKeyID: process.env.BOX_PUBLIC_KEY_ID!,
        privateKey: process.env.BOX_JWT_PRIVATE_KEY!.replace(/\\n/g, "\n"),
        passphrase: process.env.BOX_JWT_PRIVATE_KEY_PASSPHRASE || ""
      }
    },
    enterpriseID: process.env.BOX_ENTERPRISE_ID!
  });

  return sdk.getAppAuthClient("enterprise", process.env.BOX_ENTERPRISE_ID!);
}

export async function ensureMissionFolder(missionId: string) {
  if (!isBoxConfigured()) {
    throw new Error(`Box is required. Missing configuration: ${getMissingBoxConfig().join(", ")}`);
  }

  const client = getBoxClient();
  const rootFolderId = process.env.BOX_ROOT_FOLDER_ID!;
  const folderName = `LifeOps Mission ${missionId}`;
  const items = await client.folders.getItems(rootFolderId, { fields: "id,name,type", limit: 1000 });
  const existing = items.entries.find((item: { type: string; name: string }) => item.type === "folder" && item.name === folderName);

  if (existing) {
    return existing.id as string;
  }

  const folder = await client.folders.create(rootFolderId, folderName);
  return folder.id as string;
}

export async function listMissionFiles(folderId: string): Promise<BoxFile[]> {
  if (!isBoxConfigured()) {
    throw new Error(`Box is required. Missing configuration: ${getMissingBoxConfig().join(", ")}`);
  }

  if (!folderId) {
    throw new Error("Box mission folder id is required.");
  }

  const client = getBoxClient();
  const result = await client.folders.getItems(folderId, {
    fields: "id,name,created_at,modified_at",
    limit: 1000
  });

  return result.entries.map((entry: BoxFile) => ({
    id: entry.id,
    name: entry.name,
    created_at: entry.created_at,
    modified_at: entry.modified_at
  }));
}

export async function uploadFileToBox(folderId: string, fileName: string, content: Buffer | Readable) {
  const client = getBoxClient();
  const result = await client.files.uploadFile(folderId, fileName, content);
  return result.entries[0] as { id: string; name: string };
}

export async function askBoxAiAboutFile(fileId: string, prompt: string) {
  if (!isBoxConfigured()) {
    throw new Error(`Box is required. Missing configuration: ${getMissingBoxConfig().join(", ")}`);
  }

  const client = getBoxClient();
  const result = await client.ai.ask(
    {
      mode: "single_item_qa",
      prompt,
      items: [{ id: fileId, type: "file" }],
      include_citations: true
    },
    {}
  );

  return result.answer as string;
}

export async function saveTextToBox(folderId: string, fileName: string, content: string) {
  return uploadFileToBox(folderId, fileName, Buffer.from(content, "utf8"));
}
