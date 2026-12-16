import type { Metadata } from "next";
import Link from "next/link";

import { AgentEnquiry } from "@/components/agent-enquiry";
import { PageHeading } from "@/components/dashboard-ui";
import { CheckIcon, LocationPinIcon } from "@/components/icons";
import type { DirectoryAgent } from "@/lib/agent-directory";
import { countOf } from "@/lib/formatters";
import { listDirectoryAgents } from "@/lib/server/agent-directory";

// Read on each visit: an agent appears once verified and leaves when their
// certificate lapses, without a deploy.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Estate agents",
  description: "Find an estate agent by area and see the homes they have listed on Dynasty Estates.",
};

/**
 * The agent directory (tracker 2.2). It used to show four made-up agents with
 * invented certificate numbers, phone numbers and e-mail addresses. It now
 * lists only practitioners Dynasty has verified whose certificate is current.
 */
export default async function AgentsPage() {
  let agents: DirectoryAgent[] | null;
  try {
    agents = await listDirectoryAgents();
  } catch (error) {
    console.error("[agents] directory not loaded:", error);
    agents = null;
  }

  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-8 text-slate-900 md:px-8 dark:text-white">
      <div className="mx-auto max-w-6xl">
        <PageHeading title="Estate agents" description="Find an agent by area and see the homes they have listed." />
        <p className="-mt-2 mb-6 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
          Every agent here has a Fidelity Fund Certificate that Dynasty has checked and that is valid today.
        </p>

        {agents === null ? (
          <p role="alert" className="rounded-panel border border-amber-300/70 bg-amber-50/80 p-6 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-950/30 dark:text-amber-200">
            The list of agents couldn&rsquo;t be loaded. Try again in a moment.
          </p>
        ) : agents.length === 0 ? (
          <div className="rounded-panel border border-white/80 bg-white/60 p-8 text-center backdrop-blur-xl dark:border-white/10 dark:bg-surface-panel/80">
            <p className="font-semibold text-slate-900 dark:text-white">No agents are listed yet.</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Agents appear here once Dynasty has checked their Fidelity Fund Certificate.
            </p>
            <Link href="/join/agent" className="pill mt-4 inline-flex bg-[var(--brand-teal-deep)] font-semibold text-white hover:bg-[var(--brand-teal-hover)] dark:bg-emerald-700">
              Are you an agent? Join Dynasty
            </Link>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-3">
            {agents.map((agent) => (
              <AgentCard key={agent.uid} agent={agent} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function AgentCard({ agent }: { agent: DirectoryAgent }) {
  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-panel border border-white/80 bg-white/60 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-surface-panel/80 dark:shadow-[0_20px_45px_rgba(0,0,0,0.4)]">
      <div>
        <div className="flex items-center gap-3">
          <div aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-teal-deep)] text-lg font-semibold text-white dark:border dark:border-emerald-500/40 dark:bg-emerald-600/30 dark:text-emerald-300">
            {initials(agent.name)}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              <Link href={`/agents/${agent.slug}`} className="transition-colors hover:text-emerald-700 dark:hover:text-emerald-400">
                {agent.name}
              </Link>
            </h2>
            {agent.agency ? <p className="text-xs font-medium text-slate-600 dark:text-slate-400">{agent.agency}</p> : null}
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:border dark:border-emerald-500/30 dark:bg-emerald-950/70 dark:text-emerald-300">
              <CheckIcon className="h-3 w-3" />
              Certificate checked
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-2 border-t border-slate-200/80 pt-3 text-sm text-slate-700 dark:border-white/10 dark:text-slate-300">
          <p className="flex items-center gap-1.5">
            <LocationPinIcon className="h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-emerald-400" />
            <span>{agent.areas.length ? `Homes in ${agent.areas.join(", ")}` : "No homes listed yet"}</span>
          </p>
          {agent.liveListings ? <p>{countOf(agent.liveListings, "home")} for sale or to rent</p> : null}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-2 border-t border-slate-200/60 pt-3 dark:border-white/10">
        <Link
          href={`/agents/${agent.slug}`}
          className="w-full rounded-full bg-[var(--brand-teal-deep)] py-2.5 text-center text-sm font-semibold text-white shadow-md transition-all hover:bg-[var(--brand-teal-hover)] dark:bg-emerald-700 dark:hover:bg-emerald-800"
        >
          View agent profile
        </Link>
        <div className={`grid gap-2 ${agent.areas.length ? "grid-cols-2" : ""}`}>
          <AgentEnquiry
            slug={agent.slug}
            name={agent.name}
            agency={agent.agency}
            area={agent.areas[0]}
            className="pill w-full cursor-pointer border border-slate-300/80 bg-white/60 font-semibold text-slate-700 hover:bg-white dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-white/10"
          />
          {agent.areas.length ? (
            <Link
              href={`/search?q=${encodeURIComponent(agent.areas[0])}`}
              className="pill w-full border border-slate-300/80 bg-white/60 font-semibold text-slate-700 hover:bg-white dark:border-white/10 dark:bg-surface-ink/60 dark:text-slate-300 dark:hover:bg-white/10"
            >
              Homes in {agent.areas[0]}
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
