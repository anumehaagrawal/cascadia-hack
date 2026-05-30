import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { uploadFileToBox } from "@/lib/integrations/box";

export async function POST(request: Request) {
  const formData = await request.formData();
  const folderId = String(formData.get("folderId") || "");
  const file = formData.get("file");

  if (!folderId || !(file instanceof File)) {
    return NextResponse.json({ error: "folderId and file are required." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const uploaded = await uploadFileToBox(folderId, file.name, Readable.from(buffer));
  return NextResponse.json({ uploaded });
}
