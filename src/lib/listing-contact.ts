import { formatSaPhone, parseSaPhone, telHref, whatsappHref } from "@/lib/agent-phone";
import type { PropertyRecord } from "@/lib/property-data";
import { absoluteUrl } from "@/lib/site-url";

/** Who answers a call or WhatsApp about a listing. `phone` is the number they chose to show (lib/agent-phone.ts). */
export type ContactPerson = { name: string; agencyName: string | null; phone: string; isVerified: boolean };

export type ListingContact = {
  name: string;
  agencyName: string | null;
  /** 082 123 4567. */
  phoneDisplay: string;
  /** `tel:` href — E.164, no spaces. */
  telHref: string;
  /** `wa.me` href with the listing already described in the message; null for a landline. */
  whatsappHref: string | null;
  isVerified: boolean;
};

/**
 * Call and WhatsApp links for a listing, or null when there is nobody to phone.
 *
 * The person is passed in: a verified agent who chose to show buyers a number
 * (tracker 2.2, server/listing-lister.ts). It used to be looked up among four
 * made-up sample agents, and an earlier version guessed by suburb and fell
 * back to the first agent in the list, which showed a real, unrelated
 * person's mobile number. Null hides the direct-contact channels and leaves
 * the enquiry form: a practitioner's phone is shown only once they agree.
 */
export function getListingContact(
  property: Pick<PropertyRecord, "slug" | "title" | "price" | "suburb">,
  agent: ContactPerson | null,
): ListingContact | null {
  const phone = parseSaPhone(agent?.phone);
  if (!agent || !phone) return null;

  // Naming the property and its price turns "Hi, is this still available?" into
  // an enquiry the agent can act on without asking which listing it is about.
  const message = [
    `Hi ${agent.name.split(" ")[0]}, I'm interested in ${property.title}`,
    `(${property.price}${property.suburb ? `, ${property.suburb}` : ""}).`,
    absoluteUrl(`/property/${property.slug}`),
  ].join(" ");

  return {
    name: agent.name,
    agencyName: agent.agencyName,
    phoneDisplay: formatSaPhone(phone.e164),
    telHref: telHref(phone.e164),
    whatsappHref: whatsappHref(phone.e164, message),
    isVerified: Boolean(agent.isVerified),
  };
}
