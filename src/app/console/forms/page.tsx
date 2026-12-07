import { redirect } from "next/navigation";

/** "Enquiries & forms" is now Enquiries (owner, 7 Dec 2026). */
export default function FormsMoved() {
  redirect("/console/enquiries");
}
