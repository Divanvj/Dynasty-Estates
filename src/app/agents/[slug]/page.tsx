import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AgentEnquiry } from "@/components/agent-enquiry";
import { PhoneIcon, ShieldCheckIcon, WhatsAppIcon } from "@/components/icons";
import PropertyGridCard from "@/components/property-grid-card";
import type { DirectoryAgent } from "@/lib/agent-directory";
import { formatSaPhone, telHref, whatsappHref } from "@/lib/agent-phone";
import { jsonLd } from "@/lib/json-ld";
import { getPropertyList } from "@/lib/property-data";
import { findDirectoryAgent } from "@/lib/server/agent-directory";
import { shownPhoneFor } from "@/lib/server/agent-phone";
import { absoluteUrl } from "@/lib/site-url";

// Read on each visit: a profile goes when the agent's certificate lapses,
// and their homes change without a deploy.
export const dynamic = "force-dynamic";

const contactButtonClass =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-white/80 px-5 py-2.5 text-sm font-semibold text-slate-800 transition-all hover:bg-white dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-200 dark:hover:bg-white/10";

function describe(agent: DirectoryAgent): string {
  return `${agent.name}${agent.agency ? ` of ${agent.agency}` : ""}, an estate agent on Dynasty Estates${
    agent.areas.length ? ` with homes in ${agent.areas.join(", ")}` : ""
  }.`;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const agent = await findDirectoryAgent(slug).catch(() => null);
  if (!agent) return { title: "Agent not found", description: "We couldn’t find that agent’s profile." };
  const title = `${agent.name}, estate agent`;
  const description = describe(agent);
  const url = absoluteUrl(`/agents/${agent.slug}`);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "profile" },
    twitter: { card: "summary", title, description },
  };
}

/**
 * An agent's page (tracker 2.2): who they are, the homes they have listed and a
 * way to message them. Only practitioners Dynasty has verified, with a current
 * certificate, have one; the made-up sample agents' pages are gone (404).
 * Their phone shows only when they chose to show it in their profile.
 */
export default async function AgentProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const agent = await findDirectoryAgent(slug);
  if (!agent) notFound();

  const [allHomes, phone] = await Promise.all([
    getPropertyList(),
    // A failed read hides the number; the page and the message button still work.
    shownPhoneFor(agent.uid).catch((error) => {
      console.error("[agents] could not read the agent's phone setting:", error instanceof Error ? error.message : error);
      return null;
    }),
  ]);
  const homes = allHomes.filter((p) => p.ownerId === agent.uid);
  const firstName = agent.name.split(" ")[0];
  const profileUrl = absoluteUrl(`/agents/${agent.slug}`);
  const whatsapp = phone ? whatsappHref(phone, `Hi ${firstName}, I found you on Dynasty Estates. ${profileUrl}`) : null;

  const personSchema = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: agent.name,
    jobTitle: "Estate agent",
    ...(agent.agency ? { worksFor: { "@type": "RealEstateAgent", name: agent.agency } } : {}),
    url: profileUrl,
    ...(phone ? { telephone: phone } : {}),
    ...(agent.areas.length ? { areaServed: agent.areas } : {}),
  };
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name: "Estate agents", item: absoluteUrl("/agents") },
      { "@type": "ListItem", position: 3, name: agent.name, item: absoluteUrl(`/agents/${agent.slug}`) },
    ],
  };

  return (
    <main className="min-h-screen bg-[var(--background)] px-3 py-4 text-slate-900 md:px-8 dark:text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(personSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema) }} />

      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center justify-between rounded-card border border-white/75 bg-white/45 px-4 py-3 shadow-[0_12px_28px_rgba(36,48,50,0.08)] backdrop-blur-xl sm:px-5 dark:border-white/10 dark:bg-surface-panel/80 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)]">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <Link href="/" className="hover:text-slate-900 dark:hover:text-white">Home</Link>
            <span aria-hidden="true">/</span>
            <Link href="/agents" className="hover:text-slate-900 dark:hover:text-white">Agents</Link>
            <span aria-hidden="true">/</span>
            <span className="line-clamp-1 font-semibold text-slate-900 dark:text-white">{agent.name}</span>
          </nav>
          <Link href="/agents" className="pill border border-slate-300/80 bg-white/60 font-semibold text-slate-700 transition-all hover:bg-white dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300">
            All agents
          </Link>
        </div>

        <section className="mb-10 rounded-3xl border border-white/80 bg-white/60 p-6 shadow-[0_20px_45px_rgba(36,48,50,0.06)] backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-surface-panel/80 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)]">
          <div className="flex flex-col items-start gap-6 sm:gap-8 md:flex-row">
            <div aria-hidden="true" className="flex h-32 w-32 shrink-0 items-center justify-center rounded-3xl bg-[var(--brand-teal-deep)] text-4xl font-semibold text-white sm:h-40 sm:w-40 dark:border dark:border-emerald-500/40 dark:bg-emerald-600/30 dark:text-emerald-300">
              {agent.name
                .split(/\s+/)
                .filter(Boolean)
                .map((part) => part[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </div>
            <div className="flex-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border dark:border-emerald-500/30 dark:bg-emerald-950/70 dark:text-emerald-300">
                <ShieldCheckIcon className="h-3.5 w-3.5" />
                Certificate checked
              </span>
              <h1 className="mt-3 text-2xl font-extrabold text-slate-950 sm:text-4xl dark:text-white">{agent.name}</h1>
              {agent.agency ? <p className="mt-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400">{agent.agency}</p> : null}
              <p className="mt-3 max-w-2xl text-sm text-slate-700 dark:text-slate-300">
                Dynasty has checked {firstName}&rsquo;s Fidelity Fund Certificate, and it is valid today.
                {agent.areas.length ? ` Homes listed in ${agent.areas.join(", ")}.` : ""}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <AgentEnquiry
                  slug={agent.slug}
                  name={agent.name}
                  agency={agent.agency}
                  area={agent.areas[0]}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[var(--brand-teal-deep)] px-5 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:bg-[var(--brand-teal-hover)] dark:bg-emerald-700 dark:hover:bg-emerald-800"
                />
                {/* Only when the agent chose to show a number (tracker 2.2). */}
                {whatsapp ? (
                  <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={contactButtonClass}>
                    <WhatsAppIcon className="h-4 w-4 text-[#128C7E] dark:text-[#25D366]" />
                    WhatsApp<span className="sr-only"> {firstName} (opens in a new tab)</span>
                  </a>
                ) : null}
                {phone ? (
                  <a href={telHref(phone)} className={`${contactButtonClass} tabular-nums`}>
                    <PhoneIcon className="h-4 w-4" />
                    <span className="sr-only">Call {firstName} on </span>
                    {formatSaPhone(phone)}
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <section>
          <div className="mb-6 flex items-baseline justify-between">
            <h2 className="text-xl font-extrabold text-slate-950 dark:text-white">Homes listed by {firstName}</h2>
            <Link href="/search" className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
              Browse homes
            </Link>
          </div>
          {homes.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {homes.map((home) => (
                <PropertyGridCard key={home.id} property={home} headingLevel="h3" />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-white/80 bg-white/50 p-8 text-center backdrop-blur-xl dark:border-white/10 dark:bg-surface-panel/70">
              <p className="text-sm text-slate-600 dark:text-slate-400">{firstName} has no homes listed on Dynasty Estates yet.</p>
              <Link href="/search" className="pill mt-3 bg-[var(--brand-teal-deep)] font-semibold text-white dark:bg-emerald-700">
                Browse homes
              </Link>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
