"use client";

import AuditWorkspace from "./components/AuditWorkspace";

function FlowCard({
  step,
  title,
  description,
  href,
  action,
}: {
  step: string;
  title: string;
  description: string;
  href: string;
  action: string;
}) {
  return (
    <a
      href={href}
      className="group rounded-2xl border border-slate-800 bg-slate-900 p-6 transition hover:border-blue-500/40 hover:bg-slate-900/80"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-blue-500/30 bg-blue-500/10 font-bold text-blue-300">
          {step}
        </div>

        <span className="text-sm text-slate-500 transition group-hover:text-blue-300">
          →
        </span>
      </div>

      <h3 className="mt-5 text-xl font-bold">
        {title}
      </h3>

      <p className="mt-2 min-h-12 text-sm leading-6 text-slate-400">
        {description}
      </p>

      <div className="mt-5 text-sm font-semibold text-blue-400">
        {action}
      </div>
    </a>
  );
}

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 text-white">
      {/* ==================================================
          HEADER
      ================================================== */}

      <header className="border-b border-slate-800 bg-slate-950/95">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 md:flex-row md:items-center md:justify-between">
          <a href="/">
            <h1 className="text-xl font-bold">
              NOCO AI Growth
            </h1>

            <p className="text-xs text-slate-400">
              Local Business Growth Command Center
            </p>
          </a>

          <nav className="flex flex-wrap gap-2">
            <a
              href="/"
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold"
            >
              Home
            </a>

            <a
              href="/lead-finder"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Lead Finder
            </a>

            <a
              href="/prospects"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Prospects
            </a>

            <a
              href="/outreach"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Outreach
            </a>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-10">
        {/* ==================================================
            HERO
        ================================================== */}

        <section className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-900">
          <div className="grid gap-8 p-8 lg:grid-cols-[1.35fr_.65fr] lg:p-12">
            <div>
              <div className="inline-flex rounded-full border border-blue-500/30 bg-blue-500/10 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-blue-300">
                Sales Automation
              </div>

              <h2 className="mt-5 max-w-4xl text-4xl font-bold tracking-tight md:text-5xl">
                Turn local businesses into qualified outreach opportunities.
              </h2>

              <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-400">
                Find prospects, research growth opportunities,
                discover business contacts and prepare personalized
                outreach from one workflow.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href="/lead-finder"
                  className="rounded-xl bg-blue-600 px-6 py-3 font-semibold hover:bg-blue-500"
                >
                  Find New Leads
                </a>

                <a
                  href="/outreach"
                  className="rounded-xl border border-slate-700 px-6 py-3 font-semibold hover:bg-slate-800"
                >
                  Review Outreach
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950 p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Core Workflow
              </p>

              <div className="mt-5 space-y-5">
                {[
                  ["1", "Find", "Discover local businesses"],
                  ["2", "Audit", "Identify growth opportunities"],
                  ["3", "Prepare", "Find contact + draft outreach"],
                  ["4", "Send", "Review and approve"],
                ].map(
                  ([number, title, description]) => (
                    <div
                      key={number}
                      className="flex gap-4"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-bold text-blue-300">
                        {number}
                      </div>

                      <div>
                        <p className="font-semibold">
                          {title}
                        </p>

                        <p className="mt-1 text-sm text-slate-500">
                          {description}
                        </p>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ==================================================
            WORKFLOW
        ================================================== */}

        <section className="mt-10">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
              Workflow
            </p>

            <h2 className="mt-2 text-3xl font-bold">
              What do you want to do?
            </h2>

            <p className="mt-2 text-slate-400">
              Move prospects through the sales pipeline from left to right.
            </p>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            <FlowCard
              step="1"
              title="Find Leads"
              description="Search Northern Colorado for local businesses that fit your target market."
              href="/lead-finder"
              action="Open Lead Finder"
            />

            <FlowCard
              step="2"
              title="Review Prospects"
              description="See saved businesses, audit status and the opportunities identified for each."
              href="/prospects"
              action="View Prospects"
            />

            <FlowCard
              step="3"
              title="Prepare Outreach"
              description="Run the one-click pipeline to find a contact and generate personalized outreach."
              href="/outreach"
              action="Open Outreach Queue"
            />

            <FlowCard
              step="4"
              title="Review & Send"
              description="Check contact quality, review the draft and approve messages before they are sent."
              href="/outreach"
              action="Review Ready Drafts"
            />
          </div>
        </section>

        {/* ==================================================
            QUICK ACTIONS
        ================================================== */}

        <section className="mt-10 grid gap-5 lg:grid-cols-3">
          <a
            href="/lead-finder"
            className="rounded-2xl border border-blue-500/30 bg-blue-500/5 p-6 hover:bg-blue-500/10"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
              Start Here
            </p>

            <h3 className="mt-2 text-xl font-bold">
              Build a new prospect list
            </h3>

            <p className="mt-2 text-sm leading-6 text-slate-400">
              Find businesses by location and industry, then add the strongest candidates to your pipeline.
            </p>

            <p className="mt-5 text-sm font-semibold text-blue-400">
              Find Leads →
            </p>
          </a>

          <a
            href="/prospects"
            className="rounded-2xl border border-slate-800 bg-slate-900 p-6 hover:bg-slate-800/80"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-violet-400">
              Pipeline
            </p>

            <h3 className="mt-2 text-xl font-bold">
              Manage saved prospects
            </h3>

            <p className="mt-2 text-sm leading-6 text-slate-400">
              Review audited businesses and decide which ones should move into outreach.
            </p>

            <p className="mt-5 text-sm font-semibold text-violet-400">
              View Prospects →
            </p>
          </a>

          <a
            href="/outreach"
            className="rounded-2xl border border-slate-800 bg-slate-900 p-6 hover:bg-slate-800/80"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Action Queue
            </p>

            <h3 className="mt-2 text-xl font-bold">
              Review prepared outreach
            </h3>

            <p className="mt-2 text-sm leading-6 text-slate-400">
              Check contact grades, review drafts and approve messages that are ready to send.
            </p>

            <p className="mt-5 text-sm font-semibold text-emerald-400">
              Open Outreach →
            </p>
          </a>
        </section>

        {/* ==================================================
            DIVIDER
        ================================================== */}

        <section className="mt-14 border-t border-slate-800 pt-10">
          <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
                Business Research
              </p>

              <h2 className="mt-2 text-3xl font-bold">
                Run a Growth Audit
              </h2>

              <p className="mt-2 max-w-3xl text-slate-400">
                Already know which business you want to analyze?
                Run the full research workflow directly here.
              </p>
            </div>

            <a
              href="/lead-finder"
              className="text-sm font-semibold text-blue-400 hover:text-blue-300"
            >
              Or find businesses first →
            </a>
          </div>

          <AuditWorkspace />
        </section>
      </div>
    </main>
  );
}