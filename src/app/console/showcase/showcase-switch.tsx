"use client";

import { useState } from "react";

import { ConsoleRequestError, consoleJson, dateTime, shortSha, useConsole, useConsoleData } from "../_lib/console-client";
import { ErrorNotice, Facts, PageHeader, Panel, Pill, RefreshButton, SkeletonRows } from "../_components/ui";
import { Switch } from "../maintenance/site-switches";

type ShowcaseState = {
  on: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  build: { here: string | null; live: string | null };
};

export function ShowcaseSwitchPage() {
  const { user } = useConsole();
  const { data, error, loading, loadedAt, refresh, setData } = useConsoleData<ShowcaseState>("/api/console/showcase");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<ConsoleRequestError | null>(null);

  async function turn(on: boolean) {
    setSaving(true);
    setSaveError(null);
    try {
      setData(await consoleJson<ShowcaseState>(user, "/api/console/showcase", { method: "PUT", body: JSON.stringify({ on }) }));
    } catch (err) {
      setSaveError(err instanceof ConsoleRequestError ? err : new ConsoleRequestError(String(err), 0));
    } finally {
      setSaving(false);
    }
  }

  const behind = Boolean(data?.build.here && data.build.live && data.build.here !== data.build.live);

  return (
    <>
      <PageHeader
        title="Showcase"
        description="The private copy of Dynasty used to demo the platform to estate agencies. Nothing here reaches the live site."
        actions={<RefreshButton onClick={() => void refresh()} loading={loading} loadedAt={loadedAt} />}
      />
      {error ? <ErrorNotice error={error} onRetry={() => void refresh()} /> : null}
      {!data && loading ? <SkeletonRows rows={3} /> : null}
      {data ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel
            title="Showcase Mode"
            description="On: the showcase cast can sign in. Off: only developer accounts can enter."
            actions={<Switch checked={data.on} onChange={(on) => void turn(on)} label="Showcase Mode" disabled={saving} />}
          >
            <Facts
              rows={[
                ["Now", data.on ? <Pill tone="good">On</Pill> : <Pill>Off</Pill>],
                ["Last changed", data.updatedAt ? `${dateTime(data.updatedAt)} by ${data.updatedBy ?? "unknown"}` : "Never"],
              ]}
            />
            <p className="mt-4 text-[12.5px] leading-relaxed text-[var(--ink-subtle)]">
              Turning it off stops new sign-ins at once. Anyone already inside keeps access for up to 8 hours.
            </p>
            {saveError ? <div className="mt-4"><ErrorNotice error={saveError} /></div> : null}
          </Panel>
          <Panel title="Build" description="The showcase rebuilds from main, like live. Check they match before a demo.">
            <Facts
              rows={[
                ["This showcase", <code key="here">{shortSha(data.build.here)}</code>],
                ["Live", <code key="live">{data.build.live ? shortSha(data.build.live) : "Couldn't reach live"}</code>],
              ]}
            />
            {behind ? <div className="mt-4"><Pill tone="warn">Behind live</Pill></div> : null}
          </Panel>
        </div>
      ) : null}
    </>
  );
}
