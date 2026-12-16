import type { PropertyRecord } from "@/lib/property-data";
import { absoluteUrl } from "@/lib/site-url";

/** Who answers a call or WhatsApp about a listing. */
export type ContactPerson = { name: string; agencyName: string | null; phone: string; isVerified: boolean };

export type ListingContact = {
  name: string;
  agencyName: string | null;
  /** As written, for display. */
  phoneDisplay: string;
  /** `tel:` href — E.164, no spaces. */
  telHref: string;
  /** `wa.me` href with the listing already described in the message. */
  whatsappHref: string;
  isVerified: boolean;
};

/**
 * Digits only, which is what wa.me requires — it rejects `+`, spaces and dashes.
 * A South African number entered as 082… is normalised to 2782…
 */
function toWhatsAppDigits(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("27")) return digits;
  if (digits.startsWith("0")) return `27${digits.slice(1)}`;
  return digits;
}

function toTelHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  return `tel:${digits.startsWith("+") ? digits : `+${toWhatsAppDigits(phone) ?? digits}`}`;
}

/**
 * Call and WhatsApp links for a listing, or null when there is nobody to phone.
 *
 * The person is passed in. It used to be looked up among four made-up sample
 * agents by the listing's `agentId` (removed with them, tracker 2.2). An earlier
 * version still guessed by suburb and fell back to the first agent in the list,
 * which showed a real, unrelated person's mobile number. Null hides the
 * direct-contact channels and leaves the enquiry form, the honest outcome: a
 * practitioner's phone is shown only once they have agreed to it.
 */
export function getListingContact(property: PropertyRecord, agent: ContactPerson | null): ListingContact | null {
  if (!agent?.phone) return null;

  const waDigits = toWhatsAppDigits(agent.phone);
  const listingUrl = absoluteUrl(`/property/${property.slug}`);

  // Naming the property and its price turns "Hi, is this still available?" into
  // an enquiry the agent can act on without asking which listing it is about.
  const message = [
    `Hi ${agent.name.split(" ")[0]}, I'm interested in ${property.title}`,
    `(${property.price}${property.suburb ? `, ${property.suburb}` : ""}).`,
    listingUrl,
  ].join(" ");

  return {
    name: agent.name,
    agencyName: agent.agencyName,
    phoneDisplay: agent.phone,
    telHref: toTelHref(agent.phone),
    whatsappHref: waDigits
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`,
    isVerified: Boolean(agent.isVerified),
  };
}
