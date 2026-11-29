import type { Metadata } from "next";
import DownloadMyData from "@/components/download-my-data";
import { PageHeading } from "@/components/dashboard-ui";
import { absoluteUrl } from "@/lib/site-url";

export const metadata: Metadata = {
  title: "POPIA Notice & Privacy Policy | Statutory Compliance",
  description:
    "Dynasty Estates statutory compliance notice under the Protection of Personal Information Act (POPIA) No. 4 of 2013 and Property Practitioners Act (PPA) No. 22 of 2019.",
  alternates: {
    canonical: absoluteUrl("/legal/privacy"),
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-8 text-slate-900 md:px-8 dark:text-white">
      <div className="mx-auto max-w-4xl">
        <PageHeading title="Privacy policy" description="Effective 1 September 2026 · Tricore Enterprises / Dynasty Estates" />

        {/* Legal Document Container */}
        <article className="rounded-panel border border-white/80 bg-white/65 p-6 shadow-sm backdrop-blur-xl md:p-10 space-y-6 text-xs leading-relaxed text-slate-700 dark:bg-surface-panel/80 dark:border-white/10 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)] dark:text-slate-300">
          <div>
            <h2 className="text-2xl font-bold text-slate-950 dark:text-white">
              Protection of Personal Information Act (POPIA) Notice
            </h2>
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">1. Purpose and Operator Role</h3>
            <p>
              Dynasty Estates processes personal data in accordance with the Protection of Personal Information Act No. 4 of 2013 (POPIA) and the Property Practitioners Act No. 22 of 2019 (PPA). We act as a responsible party when collecting buyer, seller, and practitioner credentials.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">2. EXIF & Metadata Scrubbing on Property Media</h3>
            <p>
              In compliance with Section 14 (Security Measures on Integrity of Personal Information), all property photographs uploaded by private sellers or practitioners undergo automated server-side EXIF metadata stripping. Embedded GPS coordinates and camera hardware identifiers are completely removed prior to public CDN delivery.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">3. Enquiries</h3>
            <p>
              When submitting viewing appointments or messages to verified practitioners, your contact details (Full name, telephone number, email address, and pre-qualification status) are transmitted exclusively to the designated mandate practitioner. Your information is never sold to third-party marketing brokers.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">4. Data Subject Rights & Deletion</h3>
            <p>
              You maintain the statutory right to request access to, rectification of, or erasure of your personal records and saved property searches. Contact our Information Officer at{" "}
              <a href="mailto:info@dynastyestates.co.za" className="font-bold text-slate-900 underline-offset-2 hover:underline dark:text-white">
                info@dynastyestates.co.za
              </a>
              .
            </p>
          </section>
        </article>

        {/* A copy of your data, in one file (POPIA section 23; audit item 2.5). */}
        <section id="your-data" className="mt-6 space-y-3 rounded-2xl border border-emerald-600/20 bg-emerald-50/60 p-5 dark:border-emerald-500/20 dark:bg-emerald-950/20">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Download your data</h2>
          <p className="text-sm text-slate-700 dark:text-slate-300">
            One file with everything your account holds: your profile, saved homes, collections, saved searches, the enquiries and
            applications you sent, your listings and your e-mail settings.
          </p>
          <DownloadMyData />
        </section>
      </div>
    </main>
  );
}

