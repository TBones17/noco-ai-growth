"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

type Prospect = {
  id: string;

  business_name: string;

  website: string | null;

  city: string | null;

  state?: string | null;

  industry: string | null;

  status?: string | null;

  audit_status?: string | null;

  audit_id?: string | null;

  top_opportunity?: string | null;

  research_confidence?: number | null;

  contact_email?: string | null;

  contact_name?: string | null;

  contact_title?: string | null;

  contact_linkedin?: string | null;

  contact_quality?: string | null;

  contact_quality_reason?: string | null;

  contact_verified?: boolean | null;

  contact_source?: string | null;

  email_discovery_status?: string | null;

  outreach_status?: string | null;

  outreach_subject?: string | null;

  outreach_email?: string | null;

  outreach_generated_at?: string | null;

  outreach_sent_at?: string | null;

  created_at?: string | null;
};

type PipelineResult = {
  success: boolean;

  error?: string;

  businessId?: string;

  businessName?: string;

  message?: string;

  pipelineStatus?:
    | "ready_to_send"
    | "manual_review"
    | "draft_ready"
    | "already_sent"
    | "suppressed";

  readyToSend?: boolean;

  contact?: {
    found?: boolean;

    email?: string | null;

    name?: string | null;

    title?: string | null;

    source?: string | null;

    verified?: boolean;

    message?: string | null;
  };

  outreach?: {
    generated?: boolean;

    subject?: string | null;

    email?: string | null;

    generatedAt?: string | null;
  };
};

function normalizeProspects(
  data: any
): Prospect[] {
  if (Array.isArray(data)) {
    return data;
  }

  if (
    Array.isArray(
      data?.prospects
    )
  ) {
    return data.prospects;
  }

  if (
    Array.isArray(
      data?.businesses
    )
  ) {
    return data.businesses;
  }

  if (
    Array.isArray(
      data?.data
    )
  ) {
    return data.data;
  }

  return [];
}

function getContactGrade(
  prospect: Prospect
) {
  const grade =
    prospect.contact_quality
      ?.toUpperCase();

  if (
    grade === "A" ||
    grade === "B" ||
    grade === "C" ||
    grade === "D" ||
    grade === "F"
  ) {
    return grade;
  }

  return null;
}

function contactGradeStyles(
  grade: string | null
) {
  switch (grade) {
    case "A":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";

    case "B":
      return "border-blue-500/30 bg-blue-500/10 text-blue-300";

    case "C":
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";

    case "D":
      return "border-orange-500/30 bg-orange-500/10 text-orange-300";

    case "F":
      return "border-red-500/30 bg-red-500/10 text-red-300";

    default:
      return "border-slate-700 bg-slate-800 text-slate-300";
  }
}

function statusLabel(
  prospect: Prospect
) {
  if (
    prospect.outreach_status ===
    "sent"
  ) {
    return "Sent";
  }

  if (
    prospect.email_discovery_status ===
      "manual_review" &&
    !prospect.contact_email
  ) {
    return "Manual Review";
  }

  if (
    prospect.contact_email &&
    prospect.outreach_email &&
    prospect.outreach_subject
  ) {
    return "Ready for Outreach";
  }

  if (
    prospect.contact_email
  ) {
    return "Contact Found";
  }

  if (
    prospect.audit_status ===
    "completed"
  ) {
    return "Audited";
  }

  return "Prospect";
}

function statusStyles(
  prospect: Prospect
) {
  const status =
    statusLabel(prospect);

  switch (status) {
    case "Sent":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";

    case "Ready for Outreach":
      return "border-blue-500/30 bg-blue-500/10 text-blue-300";

    case "Contact Found":
      return "border-cyan-500/30 bg-cyan-500/10 text-cyan-300";

    case "Audited":
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";

    case "Manual Review":
      return "border-red-500/30 bg-red-500/10 text-red-300";

    default:
      return "border-slate-700 bg-slate-800 text-slate-300";
  }
}

export default function ProspectsPage() {
  const [
    prospects,
    setProspects,
  ] = useState<Prospect[]>([]);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    error,
    setError,
  ] = useState("");

  const [
    search,
    setSearch,
  ] = useState("");

  const [
    runningPipeline,
    setRunningPipeline,
  ] = useState<
    string | null
  >(null);

  const [
    pipelineMessage,
    setPipelineMessage,
  ] = useState("");

  // ==================================================
  // LOAD PROSPECTS
  // ==================================================

  const loadProspects =
    useCallback(
      async () => {
        setLoading(true);
        setError("");

        try {
          const response =
            await fetch(
              "/api/prospects/list",
              {
                method:
                  "GET",

                cache:
                  "no-store",
              }
            );

          const responseText =
            await response.text();

          if (!responseText) {
            throw new Error(
              `The prospects API returned an empty response. HTTP ${response.status}`
            );
          }

          let data: any;

          try {
            data =
              JSON.parse(
                responseText
              );
          } catch {
            console.error(
              "RAW PROSPECT RESPONSE:",
              responseText
            );

            throw new Error(
              `The prospects API returned invalid JSON. HTTP ${response.status}`
            );
          }

          if (
            !response.ok ||
            data?.success ===
              false
          ) {
            throw new Error(
              data?.error ||
                `Unable to load prospects. HTTP ${response.status}`
            );
          }

          setProspects(
            normalizeProspects(
              data
            )
          );
        } catch (err) {
          console.error(
            "LOAD PROSPECTS ERROR:",
            err
          );

          setError(
            err instanceof Error
              ? err.message
              : "Unable to load prospects."
          );
        } finally {
          setLoading(false);
        }
      },
      []
    );

  useEffect(() => {
    loadProspects();
  }, [loadProspects]);

  // ==================================================
  // RUN PIPELINE
  // ==================================================

  async function runPipeline(
    prospect: Prospect,
    forceRefresh = false
  ) {
    if (!prospect.id) {
      return;
    }

    setRunningPipeline(
      prospect.id
    );

    setPipelineMessage("");

    setError("");

    try {
      const response =
        await fetch(
          "/api/prospects/pipeline",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify(
                {
                  businessId:
                    prospect.id,

                  forceRefresh,
                }
              ),
          }
        );

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `Pipeline returned an empty response. HTTP ${response.status}`
        );
      }

      let data:
        PipelineResult;

      try {
        data =
          JSON.parse(
            responseText
          );
      } catch {
        console.error(
          "RAW PIPELINE RESPONSE:",
          responseText
        );

        throw new Error(
          `Pipeline returned invalid JSON. HTTP ${response.status}`
        );
      }

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            `Unable to run pipeline. HTTP ${response.status}`
        );
      }

      const name =
        data.businessName ||
        prospect.business_name ||
        "Prospect";

      if (
        data.message
      ) {
        setPipelineMessage(
          data.message
        );
      } else if (
        data.pipelineStatus ===
        "ready_to_send"
      ) {
        setPipelineMessage(
          `${name} is ready for outreach.`
        );
      } else if (
        data.pipelineStatus ===
        "manual_review"
      ) {
        setPipelineMessage(
          `${name}: audit complete, but no usable contact was found. Manual review required.`
        );
      } else if (
        data.pipelineStatus ===
        "already_sent"
      ) {
        setPipelineMessage(
          `${name} has already been contacted.`
        );
      } else {
        setPipelineMessage(
          `${name}: outreach preparation completed.`
        );
      }

      await loadProspects();
    } catch (err) {
      console.error(
        "PIPELINE ERROR:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "Unable to run prospect pipeline."
      );
    } finally {
      setRunningPipeline(
        null
      );
    }
  }

  // ==================================================
  // FILTER
  // ==================================================

  const filteredProspects =
    useMemo(
      () => {
        const query =
          search
            .trim()
            .toLowerCase();

        if (!query) {
          return prospects;
        }

        return prospects.filter(
          (prospect) =>
            [
              prospect.business_name,
              prospect.city,
              prospect.industry,
              prospect.website,
              prospect.contact_name,
              prospect.contact_email,
              prospect.top_opportunity,
            ].some(
              (value) =>
                String(
                  value ||
                    ""
                )
                  .toLowerCase()
                  .includes(
                    query
                  )
            )
        );
      },
      [
        prospects,
        search,
      ]
    );

  // ==================================================
  // COUNTS
  // ==================================================

  const auditedCount =
    prospects.filter(
      (prospect) =>
        prospect.audit_status ===
        "completed"
    ).length;

  const contactCount =
    prospects.filter(
      (prospect) =>
        Boolean(
          prospect.contact_email
        )
    ).length;

  const readyCount =
    prospects.filter(
      (prospect) =>
        Boolean(
          prospect.contact_email &&
            prospect.outreach_subject &&
            prospect.outreach_email
        ) &&
        prospect.outreach_status !==
          "sent"
    ).length;

  const sentCount =
    prospects.filter(
      (prospect) =>
        prospect.outreach_status ===
        "sent"
    ).length;

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      {/* HEADER */}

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
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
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
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold"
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
        {/* TITLE */}

        <section className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
              Sales Pipeline
            </p>

            <h2 className="mt-2 text-4xl font-bold">
              Prospects
            </h2>

            <p className="mt-3 max-w-3xl text-slate-400">
              Review the businesses you&apos;ve found,
              see where each prospect stands and move
              qualified opportunities into outreach.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={
                loadProspects
              }
              disabled={
                loading
              }
              className="rounded-xl border border-slate-700 px-5 py-3 text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              {loading
                ? "Refreshing..."
                : "Refresh"}
            </button>

            <a
              href="/lead-finder"
              className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold hover:bg-blue-500"
            >
              + Find New Leads
            </a>
          </div>
        </section>

        {/* SUMMARY */}

        <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard
            label="Saved Prospects"
            value={
              prospects.length
            }
          />

          <SummaryCard
            label="Audited"
            value={
              auditedCount
            }
            valueClass="text-amber-400"
          />

          <SummaryCard
            label="Contacts Found"
            value={
              contactCount
            }
            valueClass="text-cyan-400"
          />

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Ready / Sent
            </p>

            <div className="mt-2 flex items-end gap-3">
              <p className="text-4xl font-bold text-blue-400">
                {
                  readyCount
                }
              </p>

              <p className="pb-1 text-sm text-slate-500">
                ready
              </p>

              <p className="pb-1 text-slate-700">
                /
              </p>

              <p className="text-2xl font-bold text-emerald-400">
                {
                  sentCount
                }
              </p>

              <p className="pb-1 text-sm text-slate-500">
                sent
              </p>
            </div>
          </div>
        </section>

        {/* MESSAGES */}

        {pipelineMessage && (
          <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
            ✓{" "}
            {
              pipelineMessage
            }
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {
              error
            }
          </div>
        )}

        {/* SEARCH */}

        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <input
              value={
                search
              }
              onChange={(
                event
              ) =>
                setSearch(
                  event.target
                    .value
                )
              }
              placeholder="Search business, city, contact or opportunity..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none placeholder:text-slate-600 focus:border-blue-500 lg:max-w-xl"
            />

            <div className="flex items-center gap-3 text-sm text-slate-400">
              <span>
                Showing{" "}
                <strong className="text-white">
                  {
                    filteredProspects.length
                  }
                </strong>{" "}
                prospects
              </span>

              <a
                href="/outreach"
                className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-2 font-semibold text-blue-300 hover:bg-blue-500/20"
              >
                Open Outreach Queue →
              </a>
            </div>
          </div>
        </section>

        {loading && (
          <section className="py-24 text-center">
            <p className="text-xl font-semibold">
              Loading prospects...
            </p>
          </section>
        )}

        {!loading &&
          filteredProspects.length >
            0 && (
            <section className="mt-6 space-y-5">
              {filteredProspects.map(
                (
                  prospect
                ) => {
                  const grade =
                    getContactGrade(
                      prospect
                    );

                  const running =
                    runningPipeline ===
                    prospect.id;

                  const hasContact =
                    Boolean(
                      prospect.contact_email
                    );

                  const manualReview =
                    prospect.email_discovery_status ===
                      "manual_review" &&
                    !hasContact;

                  const hasDraft =
                    Boolean(
                      hasContact &&
                        prospect.outreach_subject &&
                        prospect.outreach_email
                    );

                  const isSent =
                    prospect.outreach_status ===
                    "sent";

                  const audited =
                    prospect.audit_status ===
                    "completed";

                  return (
                    <article
                      key={
                        prospect.id
                      }
                      className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
                    >
                      <div className="p-6 lg:p-7">
                        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-3">
                              {prospect.city && (
                                <span className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                                  {
                                    prospect.city
                                  }
                                </span>
                              )}

                              {prospect.industry && (
                                <span className="text-xs text-slate-500">
                                  {
                                    prospect.industry
                                  }
                                </span>
                              )}
                            </div>

                            <h3 className="mt-2 text-2xl font-bold">
                              {
                                prospect.business_name
                              }
                            </h3>

                            {prospect.website && (
                              <a
                                href={
                                  prospect.website
                                }
                                target="_blank"
                                rel="noreferrer"
                                className="mt-2 block truncate text-sm text-slate-400 hover:text-blue-400"
                              >
                                {
                                  prospect.website
                                }
                              </a>
                            )}

                            {prospect.top_opportunity && (
                              <div className="mt-5">
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                  Top
                                  Opportunity
                                </p>

                                <p className="mt-2 text-sm leading-6 text-slate-300">
                                  {
                                    prospect.top_opportunity
                                  }
                                </p>
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-wrap gap-2">
                            <span
                              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${statusStyles(
                                prospect
                              )}`}
                            >
                              {
                                statusLabel(
                                  prospect
                                )
                              }
                            </span>

                            {grade && (
                              <span
                                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${contactGradeStyles(
                                  grade
                                )}`}
                              >
                                Contact{" "}
                                {
                                  grade
                                }
                              </span>
                            )}
                          </div>
                        </div>

                        {/* DETAILS */}

                        <div className="mt-7 grid gap-4 border-t border-slate-800 pt-6 md:grid-cols-3">
                          <div className="rounded-xl bg-slate-950/60 p-4">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                              Audit
                            </p>

                            {audited ? (
                              <>
                                <p className="mt-2 font-semibold text-emerald-300">
                                  Completed
                                </p>

                                {prospect.research_confidence !=
                                  null && (
                                  <p className="mt-1 text-xs text-slate-500">
                                    Research
                                    confidence:{" "}
                                    {Math.round(
                                      prospect.research_confidence
                                    )}
                                    %
                                  </p>
                                )}
                              </>
                            ) : (
                              <>
                                <p className="mt-2 font-semibold text-slate-300">
                                  Not
                                  completed
                                </p>

                                <p className="mt-1 text-xs text-slate-500">
                                  Run an
                                  audit before
                                  outreach.
                                </p>
                              </>
                            )}
                          </div>

                          <div className="rounded-xl bg-slate-950/60 p-4">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                              Contact
                            </p>

                            {hasContact ? (
                              <>
                                <p className="mt-2 truncate font-semibold text-cyan-300">
                                  {prospect.contact_name ||
                                    "Business Contact"}
                                </p>

                                {prospect.contact_title && (
                                  <p className="mt-1 text-xs text-slate-400">
                                    {
                                      prospect.contact_title
                                    }
                                  </p>
                                )}

                                <p className="mt-2 truncate text-sm text-slate-300">
                                  {
                                    prospect.contact_email
                                  }
                                </p>
                              </>
                            ) : manualReview ? (
                              <>
                                <p className="mt-2 font-semibold text-red-300">
                                  Manual
                                  review
                                  required
                                </p>

                                <p className="mt-1 text-xs leading-5 text-slate-500">
                                  Automated
                                  contact
                                  discovery
                                  did not
                                  find a
                                  usable
                                  recipient.
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="mt-2 font-semibold text-amber-300">
                                  No contact
                                  yet
                                </p>

                                <p className="mt-1 text-xs text-slate-500">
                                  Run the
                                  pipeline to
                                  search for
                                  one.
                                </p>
                              </>
                            )}
                          </div>

                          <div className="rounded-xl bg-slate-950/60 p-4">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                              Outreach
                            </p>

                            {isSent ? (
                              <p className="mt-2 font-semibold text-emerald-300">
                                Sent
                              </p>
                            ) : hasDraft ? (
                              <>
                                <p className="mt-2 font-semibold text-violet-300">
                                  Draft
                                  prepared
                                </p>

                                <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-400">
                                  {
                                    prospect.outreach_subject
                                  }
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="mt-2 font-semibold text-slate-300">
                                  Not
                                  prepared
                                </p>

                                <p className="mt-1 text-xs text-slate-500">
                                  {manualReview
                                    ? "A usable contact is required before outreach is generated."
                                    : "No outreach draft yet."}
                                </p>
                              </>
                            )}
                          </div>
                        </div>

                        {/* ACTIONS */}

                        <div className="mt-6 flex flex-col justify-between gap-4 border-t border-slate-800 pt-6 lg:flex-row lg:items-center">
                          <div className="flex flex-wrap gap-3">
                            {prospect.website && (
                              <a
                                href={`/?businessName=${encodeURIComponent(
                                  prospect.business_name
                                )}&website=${encodeURIComponent(
                                  prospect.website
                                )}&city=${encodeURIComponent(
                                  prospect.city ||
                                    "Fort Collins"
                                )}&industry=${encodeURIComponent(
                                  prospect.industry ||
                                    "HVAC"
                                )}`}
                                className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800"
                              >
                                Run /
                                View Audit
                              </a>
                            )}

                            {!isSent &&
                              !manualReview && (
                                <button
                                  onClick={() =>
                                    runPipeline(
                                      prospect,
                                      hasDraft
                                    )
                                  }
                                  disabled={
                                    running
                                  }
                                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {running
                                    ? "Running Pipeline..."
                                    : hasDraft
                                    ? "Regenerate Contact + Email"
                                    : "Prepare Outreach"}
                                </button>
                              )}

                            {hasDraft && (
                              <a
                                href={`/outreach?businessId=${encodeURIComponent(
                                  prospect.id
                                )}`}
                                className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-4 py-2.5 text-sm font-semibold text-violet-300 hover:bg-violet-500/20"
                              >
                                Review
                                Outreach →
                              </a>
                            )}
                          </div>

                          <div className="text-xs text-slate-600">
                            ID:{" "}
                            {
                              prospect.id
                            }
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                }
              )}
            </section>
          )}
      </div>
    </main>
  );
}

function SummaryCard({
  label,
  value,
  valueClass = "",
}: {
  label: string;

  value: number;

  valueClass?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <p className="text-sm text-slate-400">
        {
          label
        }
      </p>

      <p
        className={`mt-2 text-4xl font-bold ${valueClass}`}
      >
        {
          value
        }
      </p>
    </div>
  );
}