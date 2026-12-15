import { ref, uploadBytesResumable } from "firebase/storage";

import { isFirebaseConfigured, storage } from "./firebase";
import { PROOF_MAX_BYTES, PROOF_TYPES } from "./payments";

/*
  Proof of payment (lister console A3): the lister's bank slip or EFT
  confirmation goes into their own private folder, payments/<uid>/. Then
  POST /api/account/payments/proof attaches it to the plan or package, and the
  admins are e-mailed to check it. storage.rules keeps the folder private.
*/

const STALL_MS = 20_000;

export async function uploadPaymentProof(file: File, uid: string): Promise<{ path: string; name: string }> {
  const ext = PROOF_TYPES[file.type];
  if (!ext) throw new Error("Proof of payment must be a PDF, or a JPG, PNG or WebP picture.");
  if (file.size >= PROOF_MAX_BYTES) throw new Error("Proof of payment must be smaller than 10 MB.");
  if (!isFirebaseConfigured || !storage) throw new Error("File storage is not configured.");
  const path = `payments/${uid}/${crypto.randomUUID()}.${ext}`;
  // As for floor plans: the SDK retries a refused upload silently for minutes,
  // so cancel once no bytes have moved for a while and say so.
  const task = uploadBytesResumable(ref(storage, path), file, { contentType: file.type });
  let stall = setTimeout(() => task.cancel(), STALL_MS);
  const unsubscribe = task.on("state_changed", () => {
    clearTimeout(stall);
    stall = setTimeout(() => task.cancel(), STALL_MS);
  });
  try {
    await task;
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "storage/canceled") throw new Error("File storage isn't reachable right now, so the file can't be sent. Try again later.", { cause: error });
    if (code === "storage/unauthorized" || code === "storage/unauthenticated") throw new Error("You need to be signed in to send proof of payment.", { cause: error });
    throw new Error("The upload failed. Check your connection and try again.", { cause: error });
  } finally {
    clearTimeout(stall);
    unsubscribe();
  }
  return { path, name: file.name.slice(0, 120) || `proof.${ext}` };
}
