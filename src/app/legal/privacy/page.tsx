import type { Metadata } from "next";
import DeleteMyAccount from "@/components/delete-my-account";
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
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">2. Location and camera details in photos</h3>
            {/* Says what the code does (lib/photo-intake.ts toUploadBlob). It used to
                promise server-side stripping of every file, which is tracker 2.6
                and not built yet; floor plans are uploaded as given. */}
            <p>
              Before a listing photo is uploaded, your browser redraws it at listing size, which removes the location (GPS) and
              camera details a phone stores in it. Floor plans are uploaded as you provide them, so remove any location details
              from a floor plan file before you add it.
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
              . You can also{" "}
              <a href="#your-data" className="font-bold text-slate-900 underline-offset-2 hover:underline dark:text-white">
                download your data
              </a>{" "}
              or{" "}
              <a href="#delete-account" className="font-bold text-slate-900 underline-offset-2 hover:underline dark:text-white">
                delete your account
              </a>{" "}
              yourself, below.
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

        {/* Deleting your own account (POPIA section 24; tracker 2.5, decision 15). */}
        <section
          id="delete-account"
          className="mt-6 scroll-mt-24 space-y-3 rounded-2xl border border-rose-600/20 bg-rose-50/50 p-5 dark:border-rose-500/20 dark:bg-rose-950/20"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Delete your account</h2>
          <p className="text-sm text-slate-700 dark:text-slate-300">This can&apos;t be undone. When you delete your account:</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
            <li>Your listings are taken off the site.</li>
            <li>
              Your profile, saved homes, collections, saved searches and e-mail settings are deleted, and you can no longer sign
              in.
            </li>
            <li>
              Enquiries and applications you sent stay with the agent or seller who received them, without your name, e-mail
              address or phone number.
            </li>
            <li>
              If you are a registered property practitioner, your name, certificate number and verification are kept as a
              compliance record; your contact details are deleted.
            </li>
          </ul>
          <p className="text-sm text-slate-700 dark:text-slate-300">
            Download your data first if you&apos;d like a copy. For your safety you&apos;ll need to have signed in within the last
            five minutes.
          </p>
          <DeleteMyAccount />
        </section>
      </div>
    </main>
  );
}

