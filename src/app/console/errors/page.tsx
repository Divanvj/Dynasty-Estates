import { redirect } from "next/navigation";

/** The Errors page now lives in the Resolution Center (console design, part 3). */
export default function ErrorsMoved() {
  redirect("/console/issues?tab=errors");
}
