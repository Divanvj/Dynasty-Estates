"use client";

import ListingWizard from "@/components/listing-wizard";
import RoleGuard from "@/components/role-guard";
import { useUserRole } from "@/lib/use-user-role";

/**
 * Anyone signed in can build a listing (lister console A3). Payment is checked
 * when a listing goes live, not when it is started (decision 14): a private
 * seller chooses a package as they send the listing for review, and an
 * agent's plan covers theirs.
 */
export default function NewListingWizardPage() {
  const { role } = useUserRole();
  // Agents (and admins) go back to their own listings, everyone else to the seller portal.
  const doneHref = role === "Agent" || role === "Admin" ? "/agent/listings" : "/seller/portal";
  return (
    <RoleGuard allowedRoles={["Seller", "Agent", "Admin"]} allowAnySignedIn featureName="Publish Listing">
      <ListingWizard doneHref={doneHref} />
    </RoleGuard>
  );
}
