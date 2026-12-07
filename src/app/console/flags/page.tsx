import { redirect } from "next/navigation";

/** Moved into Maintenance (console design, part 3). */
export default function Moved() {
  redirect("/console/maintenance?tab=switches");
}
