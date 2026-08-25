"use client";

import { useEffect, useMemo, useState } from "react";

type Prospect = {
  id: string;
  name: string;
  website: string | null;
  city: string | null;
  state: string | null;
  industry: string | null;
  status: string | null;
  created_at: string;

  next_follow_up_at?: string | null;
  last_contacted_at?: string | null;
  notes?: string | null;

  latestAudit?: {
    id: string;
    research_confidence: number | null;
    recommended_solution: string | null;
    created_at: string;
  } | null;

  topOpportunity?: {
    id: string;
    title: string;
    priority_score: number | null;
  } | null;
};

type ProgressItem = {
  id: string;
  name: string;
  status:
    | "waiting"
    | "running"
    | "complete"
    | "failed";
  message?: string;
};

type Outreach = {
  subject: string;
  email: string;
  sms: string;
  call_opener: string;
  follow_up_email: string;
  outreach_angle: string;
};

type OutreachResponse = {
  success: boolean;
  outreach?: Outreach;
  error?: string;
};

const statusOptions = [
  "new_lead",
  "audited",
  "qualified",
  "contacted",
  "follow_up",
  "meeting",
  "won",
  "lost",
];

function formatStatus(status?: string | null) {
  const value = status || "new_lead";

  return value
    .split("_")
    .map(
      (part) =>
        part.charAt(0).toUpperCase() +
        part.slice(1)
    )
    .join(" ");
}

function statusClass(status?: string | null) {
  switch (status) {
    case "won":
      return "bg-emerald-500/10 text-emerald-400";

    case "meeting":
      return "bg-violet-500/10 text-violet-300";

    case "contacted":
    case "follow_up":
      return "bg-blue-500/10 text-blue-300";

    case "qualified":
    case "audited":
      return "bg-amber-500/10 text-amber-300";

    case "lost":
      return "bg-red-500/10 text-red-300";

    default:
      return "bg-slate-800 text-slate-300";
  }
}

function addDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);

  return date.toISOString();
}

function formatDate(value?: string | null) {
  if (!value) return "—";

  return new Date(value).toLocaleDateString(
    "en-US",
    {
      month: "short",
      day: "numeric",
      year: "numeric",
    }
  );
}

function followUpTiming(value: string) {
  const date = new Date(value);
  const now = new Date();

  const diff =
    date.getTime() - now.getTime();

  const days = Math.ceil(
    diff / (1000 * 60 * 60 * 24)
  );

  if (days < 0) {
    return `${Math.abs(days)} day${
      Math.abs(days) === 1 ? "" : "s"
    } overdue`;
  }

  if (days === 0) {
    return "Due today";
  }

  if (days === 1) {
    return "Due tomorrow";
  }

  return `Due in ${days} days`;
}

export default function ProspectsPage() {
  const [prospects, setProspects] =
    useState<Prospect[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [selected, setSelected] =
    useState<string[]>([]);

  const [auditingBatch, setAuditingBatch] =
    useState(false);

  const [progress, setProgress] =
    useState<ProgressItem[]>([]);

  const [
    generatingOutreachFor,
    setGeneratingOutreachFor,
  ] = useState<string | null>(null);

  const [outreachProspect, setOutreachProspect] =
    useState<Prospect | null>(null);

  const [outreach, setOutreach] =
    useState<Outreach | null>(null);

  const [outreachTab, setOutreachTab] =
    useState<
      "email" | "sms" | "call" | "follow_up"
    >("email");

  const [
    followUpProspect,
    setFollowUpProspect,
  ] = useState<Prospect | null>(null);

  const [
    customFollowUpDate,
    setCustomFollowUpDate,
  ] = useState("");

  async function loadProspects() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        "/api/prospects/list"
      );

      const text = await response.text();

      if (!text) {
        throw new Error(
          "Prospects API returned an empty response."
        );
      }

      const data = JSON.parse(text);

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            "Unable to load prospects."
        );
      }

      setProspects(data.prospects || []);
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load prospects."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProspects();
  }, []);

  const selectableProspects =
    prospects.filter(
      (prospect) =>
        !prospect.latestAudit &&
        prospect.website
    );

  const pipelineCounts = useMemo(() => {
    const counts: Record<string, number> = {};

    for (const status of statusOptions) {
      counts[status] = 0;
    }

    for (const prospect of prospects) {
      const status =
        prospect.status ||
        (prospect.latestAudit
          ? "audited"
          : "new_lead");

      if (counts[status] === undefined) {
        counts[status] = 0;
      }

      counts[status] += 1;
    }

    return counts;
  }, [prospects]);

  const followUpsDue = useMemo(() => {
    return prospects
      .filter(
        (prospect) =>
          prospect.next_follow_up_at
      )
      .sort(
        (a, b) =>
          new Date(
            a.next_follow_up_at!
          ).getTime() -
          new Date(
            b.next_follow_up_at!
          ).getTime()
      );
  }, [prospects]);

  const overdueCount =
    followUpsDue.filter(
      (prospect) =>
        new Date(
          prospect.next_follow_up_at!
        ).getTime() < new Date().getTime()
    ).length;

  function toggleProspect(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter(
            (item) => item !== id
          )
        : [...current, id]
    );
  }

  function selectAll() {
    const allIds =
      selectableProspects.map(
        (prospect) => prospect.id
      );

    if (
      selected.length === allIds.length &&
      allIds.length > 0
    ) {
      setSelected([]);
    } else {
      setSelected(allIds);
    }
  }

  async function auditSelected() {
    if (selected.length === 0) {
      return;
    }

    const selectedProspects =
      prospects.filter((prospect) =>
        selected.includes(prospect.id)
      );

    setAuditingBatch(true);

    setProgress(
      selectedProspects.map(
        (prospect) => ({
          id: prospect.id,
          name: prospect.name,
          status: "waiting",
        })
      )
    );

    for (const prospect of selectedProspects) {
      if (
        !prospect.website ||
        !prospect.city
      ) {
        setProgress((current) =>
          current.map((item) =>
            item.id === prospect.id
              ? {
                  ...item,
                  status: "failed",
                  message:
                    "Missing website or city.",
                }
              : item
          )
        );

        continue;
      }

      setProgress((current) =>
        current.map((item) =>
          item.id === prospect.id
            ? {
                ...item,
                status: "running",
              }
            : item
        )
      );

      try {
        const response = await fetch(
          "/api/audit",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              businessName:
                prospect.name,

              website:
                prospect.website,

              city:
                prospect.city,

              industry:
                prospect.industry ||
                "HVAC",
            }),
          }
        );

        const responseText =
          await response.text();

        if (!responseText) {
          throw new Error(
            `Audit returned an empty response. HTTP ${response.status}`
          );
        }

        const data =
          JSON.parse(responseText);

        if (
          !response.ok ||
          !data.success
        ) {
          throw new Error(
            data.error ||
              "Audit failed."
          );
        }

        await updateStatus(
          prospect.id,
          "audited",
          false
        );

        setProgress((current) =>
          current.map((item) =>
            item.id === prospect.id
              ? {
                  ...item,
                  status: "complete",
                  message:
                    "Audit completed and saved.",
                }
              : item
          )
        );
      } catch (err) {
        console.error(
          `Audit failed for ${prospect.name}`,
          err
        );

        setProgress((current) =>
          current.map((item) =>
            item.id === prospect.id
              ? {
                  ...item,
                  status: "failed",
                  message:
                    err instanceof Error
                      ? err.message
                      : "Audit failed.",
                }
              : item
          )
        );
      }
    }

    setSelected([]);
    setAuditingBatch(false);

    await loadProspects();
  }

  async function updateStatus(
    businessId: string,
    status: string,
    reload = true
  ) {
    try {
      const response = await fetch(
        "/api/prospects/status",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            businessId,
            status,
          }),
        }
      );

      const text =
        await response.text();

      if (!text) {
        throw new Error(
          "Status route returned an empty response."
        );
      }

      const data =
        JSON.parse(text);

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            "Status update failed."
        );
      }

      setProspects((current) =>
        current.map((prospect) =>
          prospect.id === businessId
            ? {
                ...prospect,
                status,
                last_contacted_at:
                  data.business
                    ?.last_contacted_at ??
                  prospect.last_contacted_at,
              }
            : prospect
        )
      );

      if (reload) {
        await loadProspects();
      }
    } catch (err) {
      console.error(err);

      alert(
        err instanceof Error
          ? err.message
          : "Unable to update status."
      );
    }
  }

  async function scheduleFollowUp(
    prospect: Prospect,
    date: string
  ) {
    try {
      const response = await fetch(
        "/api/prospects/follow-up",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            businessId:
              prospect.id,

            nextFollowUpAt:
              date,
          }),
        }
      );

      const text =
        await response.text();

      if (!text) {
        throw new Error(
          "Follow-up API returned an empty response."
        );
      }

      const data =
        JSON.parse(text);

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            "Unable to schedule follow-up."
        );
      }

      setProspects((current) =>
        current.map((item) =>
          item.id === prospect.id
            ? {
                ...item,
                status:
                  "follow_up",
                next_follow_up_at:
                  data.business
                    .next_follow_up_at,
              }
            : item
        )
      );

      setFollowUpProspect(null);
      setCustomFollowUpDate("");
    } catch (err) {
      console.error(err);

      alert(
        err instanceof Error
          ? err.message
          : "Unable to schedule follow-up."
      );
    }
  }

  async function generateOutreach(
    prospect: Prospect
  ) {
    setGeneratingOutreachFor(
      prospect.id
    );

    setError("");

    try {
      const response = await fetch(
        "/api/prospects/outreach",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            businessId:
              prospect.id,
          }),
        }
      );

      const text =
        await response.text();

      if (!text) {
        throw new Error(
          "Outreach API returned an empty response."
        );
      }

      const data:
        OutreachResponse =
        JSON.parse(text);

      if (
        !response.ok ||
        !data.success ||
        !data.outreach
      ) {
        throw new Error(
          data.error ||
            "Unable to generate outreach."
        );
      }

      setOutreachProspect(
        prospect
      );

      setOutreach(
        data.outreach
      );

      setOutreachTab("email");
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to generate outreach."
      );
    } finally {
      setGeneratingOutreachFor(
        null
      );
    }
  }

  async function copyText(
    value: string
  ) {
    await navigator.clipboard.writeText(
      value
    );
  }

  const auditedCount =
    prospects.filter(
      (prospect) =>
        prospect.latestAudit
    ).length;

  const highPriorityCount =
    prospects.filter(
      (prospect) =>
        Number(
          prospect.topOpportunity
            ?.priority_score || 0
        ) >= 80
    ).length;

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <div>
            <h1 className="text-xl font-bold">
              NOCO AI Growth
            </h1>

            <p className="text-xs text-slate-400">
              Northern Colorado Growth
              Intelligence
            </p>
          </div>

          <div className="flex gap-3">
            <a
              href="/lead-finder"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Lead Finder
            </a>

            <a
              href="/"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Run Audit
            </a>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-10">
        <section className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
              Sales Intelligence
            </p>

            <h2 className="mt-2 text-4xl font-bold">
              Prospects
            </h2>

            <p className="mt-2 text-slate-400">
              Research, prioritize, contact,
              follow up and convert Northern
              Colorado HVAC companies.
            </p>
          </div>

          <a
            href="/lead-finder"
            className="rounded-lg bg-blue-600 px-5 py-3 text-center font-semibold hover:bg-blue-500"
          >
            + Find HVAC Prospects
          </a>
        </section>

        {error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-red-300">
            {error}
          </div>
        )}

        <section className="mt-8 grid gap-5 md:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Total Prospects
            </p>

            <p className="mt-2 text-4xl font-bold">
              {prospects.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Audited
            </p>

            <p className="mt-2 text-4xl font-bold">
              {auditedCount}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              High-Priority Leads
            </p>

            <p className="mt-2 text-4xl font-bold text-emerald-400">
              {highPriorityCount}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Overdue Follow-Ups
            </p>

            <p className="mt-2 text-4xl font-bold text-red-400">
              {overdueCount}
            </p>
          </div>
        </section>

        {followUpsDue.length > 0 && (
          <section className="mt-8 rounded-2xl border border-blue-500/20 bg-slate-900 p-6">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
                Follow-Up Queue
              </p>

              <h3 className="mt-2 text-2xl font-bold">
                Follow-Ups Due
              </h3>
            </div>

            <div className="mt-5 space-y-3">
              {followUpsDue.map(
                (prospect) => {
                  const overdue =
                    new Date(
                      prospect.next_follow_up_at!
                    ).getTime() <
                    new Date().getTime();

                  return (
                    <div
                      key={prospect.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950 p-5 md:flex-row md:items-center"
                    >
                      <div>
                        <p className="font-semibold">
                          {prospect.name}
                        </p>

                        <p className="mt-1 text-sm text-slate-400">
                          {formatDate(
                            prospect.next_follow_up_at
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <span
                          className={
                            overdue
                              ? "text-sm font-semibold text-red-400"
                              : "text-sm font-semibold text-blue-400"
                          }
                        >
                          {followUpTiming(
                            prospect.next_follow_up_at!
                          )}
                        </span>

                        {prospect.latestAudit && (
                          <button
                            onClick={() =>
                              generateOutreach(
                                prospect
                              )
                            }
                            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                          >
                            Generate Follow-Up
                          </button>
                        )}

                        <button
                          onClick={() =>
                            setFollowUpProspect(
                              prospect
                            )
                          }
                          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-800"
                        >
                          Reschedule
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </section>
        )}

        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h3 className="text-lg font-semibold">
            Sales Pipeline
          </h3>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {statusOptions.map(
              (status) => (
                <div
                  key={status}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-4"
                >
                  <p className="text-sm text-slate-400">
                    {formatStatus(status)}
                  </p>

                  <p className="mt-2 text-3xl font-bold">
                    {pipelineCounts[status]}
                  </p>
                </div>
              )
            )}
          </div>
        </section>

        {!loading &&
          selectableProspects.length > 0 && (
            <section className="mt-8 flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 md:flex-row md:items-center">
              <div>
                <p className="font-semibold">
                  Batch Audit
                </p>

                <p className="mt-1 text-sm text-slate-400">
                  Select unaudited prospects and
                  run full research sequentially.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  onClick={selectAll}
                  disabled={auditingBatch}
                  className="rounded-lg border border-slate-700 px-5 py-3 font-semibold hover:bg-slate-800 disabled:opacity-50"
                >
                  Select All Unaudited
                </button>

                <button
                  onClick={auditSelected}
                  disabled={
                    selected.length === 0 ||
                    auditingBatch
                  }
                  className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold hover:bg-emerald-500 disabled:opacity-50"
                >
                  {auditingBatch
                    ? "Auditing..."
                    : `Audit Selected (${selected.length})`}
                </button>
              </div>
            </section>
          )}

        {progress.length > 0 && (
          <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h3 className="text-lg font-semibold">
              Audit Progress
            </h3>

            <div className="mt-5 space-y-3">
              {progress.map(
                (item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-medium">
                        {item.name}
                      </p>

                      {item.message && (
                        <p className="mt-1 text-xs text-slate-500">
                          {item.message}
                        </p>
                      )}
                    </div>

                    <span
                      className={
                        item.status ===
                        "complete"
                          ? "text-emerald-400"
                          : item.status ===
                            "failed"
                          ? "text-red-400"
                          : item.status ===
                            "running"
                          ? "text-blue-400"
                          : "text-slate-500"
                      }
                    >
                      {item.status ===
                      "complete"
                        ? "✓ Complete"
                        : item.status ===
                          "failed"
                        ? "Failed"
                        : item.status ===
                          "running"
                        ? "Researching..."
                        : "Waiting"}
                    </span>
                  </div>
                )
              )}
            </div>
          </section>
        )}

        <section className="mt-8 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="border-b border-slate-800 px-6 py-5">
            <h3 className="text-lg font-semibold">
              Prospect Pipeline
            </h3>
          </div>

          {loading ? (
            <div className="px-6 py-16 text-center text-slate-400">
              Loading prospects...
            </div>
          ) : prospects.length === 0 ? (
            <div className="px-6 py-16 text-center">
              No prospects yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b border-slate-800 bg-slate-950/50 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-4">
                      Select
                    </th>

                    <th className="px-6 py-4">
                      Business
                    </th>

                    <th className="px-6 py-4">
                      Status
                    </th>

                    <th className="px-6 py-4">
                      Opportunity
                    </th>

                    <th className="px-6 py-4">
                      Score
                    </th>

                    <th className="px-6 py-4">
                      Follow-Up
                    </th>

                    <th className="px-6 py-4">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {prospects.map(
                    (prospect) => {
                      const score =
                        Number(
                          prospect
                            .topOpportunity
                            ?.priority_score || 0
                        );

                      const canAudit =
                        !prospect.latestAudit &&
                        Boolean(
                          prospect.website
                        );

                      const effectiveStatus =
                        prospect.status ||
                        (prospect.latestAudit
                          ? "audited"
                          : "new_lead");

                      return (
                        <tr
                          key={prospect.id}
                          className="border-b border-slate-800/70 hover:bg-slate-800/40"
                        >
                          <td className="px-6 py-5">
                            <input
                              type="checkbox"
                              checked={selected.includes(
                                prospect.id
                              )}
                              disabled={
                                !canAudit ||
                                auditingBatch
                              }
                              onChange={() =>
                                toggleProspect(
                                  prospect.id
                                )
                              }
                              className="h-5 w-5 accent-blue-600 disabled:opacity-30"
                            />
                          </td>

                          <td className="px-6 py-5">
                            <div className="font-semibold">
                              {prospect.name}
                            </div>

                            <div className="mt-1 text-xs text-slate-500">
                              {prospect.city ||
                                "Unknown"}{" "}
                              ·{" "}
                              {prospect.industry ||
                                "HVAC"}
                            </div>
                          </td>

                          <td className="px-6 py-5">
                            <div className="space-y-2">
                              <span
                                className={`inline-block rounded-full px-3 py-1 text-xs ${statusClass(
                                  effectiveStatus
                                )}`}
                              >
                                {formatStatus(
                                  effectiveStatus
                                )}
                              </span>

                              <select
                                value={
                                  effectiveStatus
                                }
                                onChange={(e) =>
                                  updateStatus(
                                    prospect.id,
                                    e.target.value
                                  )
                                }
                                className="block rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs"
                              >
                                {statusOptions.map(
                                  (status) => (
                                    <option
                                      key={status}
                                      value={status}
                                    >
                                      {formatStatus(
                                        status
                                      )}
                                    </option>
                                  )
                                )}
                              </select>
                            </div>
                          </td>

                          <td className="max-w-sm px-6 py-5">
                            {prospect
                              .topOpportunity
                              ?.title || (
                              <span className="text-slate-500">
                                Not audited
                              </span>
                            )}
                          </td>

                          <td className="px-6 py-5">
                            {prospect.topOpportunity ? (
                              <span
                                className={
                                  score >= 80
                                    ? "font-bold text-emerald-400"
                                    : score >= 65
                                    ? "font-bold text-amber-400"
                                    : "font-bold text-slate-300"
                                }
                              >
                                {Math.round(
                                  score
                                )}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>

                          <td className="px-6 py-5">
                            {prospect.next_follow_up_at ? (
                              <div>
                                <p className="text-sm">
                                  {formatDate(
                                    prospect.next_follow_up_at
                                  )}
                                </p>

                                <p className="mt-1 text-xs text-slate-500">
                                  {followUpTiming(
                                    prospect.next_follow_up_at
                                  )}
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-500">
                                None
                              </span>
                            )}
                          </td>

                          <td className="px-6 py-5">
                            <div className="flex min-w-44 flex-col gap-2">
                              {prospect.latestAudit && (
                                <button
                                  onClick={() =>
                                    generateOutreach(
                                      prospect
                                    )
                                  }
                                  disabled={
                                    generatingOutreachFor ===
                                    prospect.id
                                  }
                                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50"
                                >
                                  {generatingOutreachFor ===
                                  prospect.id
                                    ? "Generating..."
                                    : "Generate Outreach"}
                                </button>
                              )}

                              <button
                                onClick={() =>
                                  setFollowUpProspect(
                                    prospect
                                  )
                                }
                                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-800"
                              >
                                Schedule Follow-Up
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {followUpProspect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-7">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
                  Follow-Up
                </p>

                <h3 className="mt-2 text-2xl font-bold">
                  {followUpProspect.name}
                </h3>
              </div>

              <button
                onClick={() =>
                  setFollowUpProspect(null)
                }
                className="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800"
              >
                Close
              </button>
            </div>

            <p className="mt-6 text-sm text-slate-400">
              When should this prospect appear
              in your follow-up queue?
            </p>

            <div className="mt-5 grid grid-cols-3 gap-3">
              <button
                onClick={() =>
                  scheduleFollowUp(
                    followUpProspect,
                    addDays(3)
                  )
                }
                className="rounded-lg bg-blue-600 px-4 py-3 font-semibold hover:bg-blue-500"
              >
                3 Days
              </button>

              <button
                onClick={() =>
                  scheduleFollowUp(
                    followUpProspect,
                    addDays(5)
                  )
                }
                className="rounded-lg bg-blue-600 px-4 py-3 font-semibold hover:bg-blue-500"
              >
                5 Days
              </button>

              <button
                onClick={() =>
                  scheduleFollowUp(
                    followUpProspect,
                    addDays(7)
                  )
                }
                className="rounded-lg bg-blue-600 px-4 py-3 font-semibold hover:bg-blue-500"
              >
                7 Days
              </button>
            </div>

            <div className="mt-6 border-t border-slate-800 pt-6">
              <label className="text-sm font-medium text-slate-300">
                Custom Date
              </label>

              <input
                type="date"
                value={customFollowUpDate}
                onChange={(e) =>
                  setCustomFollowUpDate(
                    e.target.value
                  )
                }
                className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
              />

              <button
                disabled={!customFollowUpDate}
                onClick={() => {
                  if (
                    !customFollowUpDate
                  ) {
                    return;
                  }

                  scheduleFollowUp(
                    followUpProspect,
                    new Date(
                      `${customFollowUpDate}T09:00:00`
                    ).toISOString()
                  );
                }}
                className="mt-4 w-full rounded-lg bg-emerald-600 px-4 py-3 font-semibold hover:bg-emerald-500 disabled:opacity-50"
              >
                Schedule Custom Follow-Up
              </button>
            </div>
          </div>
        </div>
      )}

      {outreach &&
        outreachProspect && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
              <div className="flex items-start justify-between border-b border-slate-800 p-6">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
                    Outreach Agent
                  </p>

                  <h3 className="mt-2 text-2xl font-bold">
                    {outreachProspect.name}
                  </h3>

                  <p className="mt-2 text-sm text-slate-400">
                    {outreach.outreach_angle}
                  </p>
                </div>

                <button
                  onClick={() => {
                    setOutreach(null);
                    setOutreachProspect(
                      null
                    );
                  }}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800"
                >
                  Close
                </button>
              </div>

              <div className="border-b border-slate-800 px-6 py-4">
                <div className="flex flex-wrap gap-2">
                  {[
                    ["email", "Email"],
                    ["sms", "SMS"],
                    ["call", "Call Opener"],
                    [
                      "follow_up",
                      "Follow-Up",
                    ],
                  ].map(
                    ([value, label]) => (
                      <button
                        key={value}
                        onClick={() =>
                          setOutreachTab(
                            value as
                              | "email"
                              | "sms"
                              | "call"
                              | "follow_up"
                          )
                        }
                        className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                          outreachTab ===
                          value
                            ? "bg-blue-600"
                            : "bg-slate-800 hover:bg-slate-700"
                        }`}
                      >
                        {label}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="p-6">
                {outreachTab ===
                  "email" && (
                  <>
                    <p className="text-sm font-semibold text-slate-400">
                      Subject
                    </p>

                    <div className="mt-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
                      {outreach.subject}
                    </div>

                    <p className="mt-6 text-sm font-semibold text-slate-400">
                      Email
                    </p>

                    <div className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-5 leading-7">
                      {outreach.email}
                    </div>

                    <button
                      onClick={() =>
                        copyText(
                          `${outreach.subject}\n\n${outreach.email}`
                        )
                      }
                      className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                    >
                      Copy Email
                    </button>
                  </>
                )}

                {outreachTab ===
                  "sms" && (
                  <>
                    <div className="whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-5 leading-7">
                      {outreach.sms}
                    </div>

                    <button
                      onClick={() =>
                        copyText(
                          outreach.sms
                        )
                      }
                      className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                    >
                      Copy SMS
                    </button>
                  </>
                )}

                {outreachTab ===
                  "call" && (
                  <>
                    <div className="whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-5 leading-7">
                      {outreach.call_opener}
                    </div>

                    <button
                      onClick={() =>
                        copyText(
                          outreach.call_opener
                        )
                      }
                      className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                    >
                      Copy Call Opener
                    </button>
                  </>
                )}

                {outreachTab ===
                  "follow_up" && (
                  <>
                    <div className="whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-5 leading-7">
                      {outreach.follow_up_email}
                    </div>

                    <button
                      onClick={() =>
                        copyText(
                          outreach.follow_up_email
                        )
                      }
                      className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                    >
                      Copy Follow-Up
                    </button>
                  </>
                )}

                <div className="mt-8 flex flex-wrap gap-3 border-t border-slate-800 pt-6">
                  <button
                    onClick={async () => {
                      await updateStatus(
                        outreachProspect.id,
                        "contacted"
                      );
                    }}
                    className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold hover:bg-emerald-500"
                  >
                    Mark Contacted
                  </button>

                  <button
                    onClick={() => {
                      setFollowUpProspect(
                        outreachProspect
                      );

                      setOutreach(null);
                    }}
                    className="rounded-lg border border-blue-500/40 px-5 py-3 font-semibold text-blue-300 hover:bg-blue-500/10"
                  >
                    Schedule Follow-Up
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
    </main>
  );
}