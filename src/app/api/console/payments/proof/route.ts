import { getStorage } from "firebase-admin/storage";
import { NextResponse } from "next/server";

import { PROOF_PATH, PROOF_TYPES } from "@/lib/payments";
import { consoleRoute, recordConsoleEvent } from "@/lib/server/console-auth";
import { adminApp } from "@/lib/server/firebase-admin";
import { bucketName } from "@/lib/server/storage-cleanup";

export const dynamic = "force-dynamic";

/**
 * A proof of payment for the console (lister console A3): GET `?path=`.
 * Only files under payments/ in the shape uploads take; each opening is
 * recorded. Sent as a download, so a file never runs on this site.
 */
export const GET = consoleRoute(async (request, caller) => {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!PROOF_PATH.test(path)) return NextResponse.json({ error: "That isn't a proof of payment." }, { status: 400 });
  const file = getStorage(adminApp()!).bucket(bucketName()).file(path);
  let bytes: Buffer;
  let contentType: string;
  try {
    const [meta] = await file.getMetadata();
    contentType = String(meta.contentType ?? "");
    [bytes] = await file.download();
  } catch (error) {
    if ((error as { code?: number }).code === 404) return NextResponse.json({ error: "That file is no longer stored." }, { status: 404 });
    throw error;
  }
  if (!PROOF_TYPES[contentType]) return NextResponse.json({ error: "That file isn't a PDF or a picture." }, { status: 415 });
  await recordConsoleEvent(caller, "payments.openProof", "Opened a proof of payment", { path });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="proof-of-payment.${PROOF_TYPES[contentType]}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "no-store",
    },
  });
});
