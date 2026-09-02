"use client";

import {
  useEffect,
  useState,
} from "react";

type Opportunity = {
  title: string;
  observation: string;
  evidence: string;
  evidence_level: string;
  recommendation: string;
  ai_required: string;
  evidence_score: number;
  impact_score: number;
  ease_score: number;
  information_needed: string[];
};

type Audit = {
  business_name: string;
  location: string;
  industry: string;
  research_confidence: number;
  executive_summary: string;
  verified_facts: string[];
  strengths: string[];
  opportunities: Opportunity[];

  recommended_first_implementation: {
    title: string;
    reason: string;
    first_steps: string[];
  };

  plan_30_days: string[];
  plan_60_days: string[];
  plan_90_days: string[];

  owner_questions: string[];
  sources: string[];
};

function priorityScore(
  opportunity: Opportunity
) {
  return Math.round(
    opportunity.evidence_score *
      0.35 +
      opportunity.impact_score *
        0.4 +
      opportunity.ease_score *
        0.25
  );
}

function ScoreBar({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div>
      <div className="mb-2 flex justify-between text-sm">
        <span className="text-slate-400">
          {label}
        </span>

        <span className="font-semibold">
          {Math.round(value)}
        </span>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-blue-500"
          style={{
            width: `${Math.min(
              100,
              Math.max(
                0,
                value
              )
            )}%`,
          }}
        />
      </div>
    </div>
  );
}

export default function AuditWorkspace() {
  const [
    businessName,
    setBusinessName,
  ] = useState("");

  const [
    website,
    setWebsite,
  ] = useState("");

  const [
    city,
    setCity,
  ] = useState(
    "Fort Collins"
  );

  const [
    industry,
    setIndustry,
  ] = useState("HVAC");

  const [
    auditing,
    setAuditing,
  ] = useState(false);

  const [
    audit,
    setAudit,
  ] = useState<Audit | null>(
    null
  );

  const [
    error,
    setError,
  ] = useState("");

  // --------------------------------------------------
  // LOAD QUERY PARAMETERS
  // --------------------------------------------------

  useEffect(() => {
    const params =
      new URLSearchParams(
        window.location.search
      );

    const businessNameParam =
      params.get(
        "businessName"
      );

    const websiteParam =
      params.get("website");

    const cityParam =
      params.get("city");

    const industryParam =
      params.get(
        "industry"
      );

    if (
      businessNameParam
    ) {
      setBusinessName(
        businessNameParam
      );
    }

    if (websiteParam) {
      setWebsite(
        websiteParam
      );
    }

    if (cityParam) {
      setCity(
        cityParam
      );
    }

    if (
      industryParam
    ) {
      setIndustry(
        industryParam
      );
    }
  }, []);

  // --------------------------------------------------
  // RUN AUDIT
  // --------------------------------------------------

  async function runAudit() {
    if (
      !businessName ||
      !website
    ) {
      return;
    }

    setAuditing(true);
    setAudit(null);
    setError("");

    try {
      const response =
        await fetch(
          "/api/audit",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                businessName,
                website,
                city,
                industry,
              }),
          }
        );

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `The audit server returned an empty response. HTTP ${response.status}`
        );
      }

      let data;

      try {
        data =
          JSON.parse(
            responseText
          );
      } catch {
        console.error(
          "RAW AUDIT RESPONSE:",
          responseText
        );

        throw new Error(
          `The audit server returned an invalid response. HTTP ${response.status}`
        );
      }

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            "Audit failed."
        );
      }

      setAudit(
        data.audit
      );
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while running the audit."
      );
    } finally {
      setAuditing(false);
    }
  }

  // --------------------------------------------------
  // PRIORITIZE OPPORTUNITIES
  // --------------------------------------------------

  const sortedOpportunities =
    audit?.opportunities
      .map(
        (
          opportunity
        ) => ({
          ...opportunity,

          priority_score:
            priorityScore(
              opportunity
            ),
        })
      )
      .sort(
        (a, b) =>
          b.priority_score -
          a.priority_score
      ) || [];

  return (
    <div className="text-white">

      {/* ==================================================
          AUDIT FORM
      ================================================== */}

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-7">
        <div className="mb-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
            AI Growth Audit
          </p>

          <h2 className="mt-2 text-3xl font-bold">
            Analyze a Local Business
          </h2>

          <p className="mt-2 max-w-3xl text-slate-400">
            Research the
            business, identify
            evidence-supported
            growth opportunities
            and build an
            actionable plan.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-5">
          <input
            value={
              businessName
            }
            onChange={(
              e
            ) =>
              setBusinessName(
                e.target.value
              )
            }
            placeholder="Business name"
            className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-blue-500 lg:col-span-2"
          />

          <input
            value={
              website
            }
            onChange={(
              e
            ) =>
              setWebsite(
                e.target.value
              )
            }
            placeholder="Website"
            className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-blue-500 lg:col-span-2"
          />

          <button
            onClick={
              runAudit
            }
            disabled={
              auditing ||
              !businessName ||
              !website
            }
            className="rounded-lg bg-blue-600 px-5 py-3 font-semibold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {auditing
              ? "Researching..."
              : "Run Audit"}
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <select
            value={city}
            onChange={(
              e
            ) =>
              setCity(
                e.target.value
              )
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
          >
            <option>
              Fort Collins
            </option>

            <option>
              Loveland
            </option>

            <option>
              Windsor
            </option>

            <option>
              Greeley
            </option>

            <option>
              Timnath
            </option>

            <option>
              Severance
            </option>

            <option>
              Wellington
            </option>

            <option>
              Berthoud
            </option>

            <option>
              Johnstown
            </option>
          </select>

          <select
            value={
              industry
            }
            onChange={(
              e
            ) =>
              setIndustry(
                e.target.value
              )
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
          >
            <option>
              HVAC
            </option>
          </select>
        </div>

        {error && (
          <div className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-red-300">
            {error}
          </div>
        )}
      </section>

      {/* ==================================================
          AUDIT LOADING
      ================================================== */}

      {auditing && (
        <section className="py-24 text-center">
          <div className="text-2xl font-semibold">
            Researching{" "}
            {businessName}
          </div>

          <p className="mt-3 text-slate-400">
            Reviewing the
            business, website,
            market and growth
            opportunities...
          </p>

          <p className="mt-2 text-sm text-slate-500">
            This may take one or
            two minutes.
          </p>
        </section>
      )}

      {/* ==================================================
          AUDIT RESULT
      ================================================== */}

      {audit &&
        !auditing && (
          <>
            <section className="py-10">
              <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
                Growth
                Intelligence
                Report
              </p>

              <h2 className="mt-2 text-4xl font-bold">
                {
                  audit.business_name
                }
              </h2>

              <p className="mt-2 text-slate-400">
                {audit.location}{" "}
                ·{" "}
                {
                  audit.industry
                }
              </p>
            </section>

            {/* ------------------------------------------
                SUMMARY
            ------------------------------------------ */}

            <section className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-7">
                <p className="text-sm text-slate-400">
                  Research
                  Confidence
                </p>

                <div className="mt-3 text-5xl font-bold text-blue-400">
                  {Math.round(
                    audit.research_confidence
                  )}
                  %
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-7 lg:col-span-2">
                <p className="text-sm text-slate-400">
                  Executive
                  Summary
                </p>

                <p className="mt-3 leading-7 text-slate-200">
                  {
                    audit.executive_summary
                  }
                </p>
              </div>
            </section>

            {/* ------------------------------------------
                TOP OPPORTUNITY
            ------------------------------------------ */}

            {sortedOpportunities.length >
              0 && (
              <section className="mt-8 rounded-2xl border border-blue-500/30 bg-slate-900 p-8">
                <div className="flex flex-col justify-between gap-6 md:flex-row">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
                      #1 Growth
                      Opportunity
                    </p>

                    <h3 className="mt-2 text-3xl font-bold">
                      {
                        sortedOpportunities[
                          0
                        ].title
                      }
                    </h3>
                  </div>

                  <div className="text-left md:text-right">
                    <p className="text-sm text-slate-400">
                      Priority
                      Score
                    </p>

                    <div className="text-5xl font-bold">
                      {
                        sortedOpportunities[
                          0
                        ]
                          .priority_score
                      }

                      <span className="text-xl text-slate-500">
                        /100
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-8 grid gap-8 lg:grid-cols-2">
                  <div className="space-y-5">
                    <ScoreBar
                      label="Evidence"
                      value={
                        sortedOpportunities[
                          0
                        ]
                          .evidence_score
                      }
                    />

                    <ScoreBar
                      label="Potential Impact"
                      value={
                        sortedOpportunities[
                          0
                        ]
                          .impact_score
                      }
                    />

                    <ScoreBar
                      label="Ease"
                      value={
                        sortedOpportunities[
                          0
                        ]
                          .ease_score
                      }
                    />
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-slate-400">
                      WHY WE FOUND
                      THIS
                    </p>

                    <p className="mt-3 leading-7">
                      {
                        sortedOpportunities[
                          0
                        ].evidence
                      }
                    </p>

                    <p className="mt-5 text-sm text-slate-400">
                      Evidence
                      level
                    </p>

                    <p className="font-semibold">
                      {
                        sortedOpportunities[
                          0
                        ]
                          .evidence_level
                      }
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* ------------------------------------------
                ALL OPPORTUNITIES
            ------------------------------------------ */}

            <section className="mt-8">
              <h3 className="text-2xl font-bold">
                Growth
                Opportunities
              </h3>

              <div className="mt-5 grid gap-5 lg:grid-cols-2">
                {sortedOpportunities.map(
                  (
                    opportunity,
                    index
                  ) => (
                    <div
                      key={
                        index
                      }
                      className="rounded-2xl border border-slate-800 bg-slate-900 p-6"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                            Opportunity{" "}
                            {index +
                              1}
                          </p>

                          <h4 className="mt-2 text-xl font-semibold">
                            {
                              opportunity.title
                            }
                          </h4>
                        </div>

                        <div className="rounded-lg bg-slate-950 px-3 py-2 font-bold">
                          {
                            opportunity.priority_score
                          }
                        </div>
                      </div>

                      <p className="mt-5 leading-7 text-slate-300">
                        {
                          opportunity.observation
                        }
                      </p>

                      <div className="mt-5 border-t border-slate-800 pt-5">
                        <p className="text-sm font-semibold text-slate-400">
                          Recommended
                          Action
                        </p>

                        <p className="mt-2 leading-7">
                          {
                            opportunity.recommendation
                          }
                        </p>
                      </div>

                      <div className="mt-5 flex flex-wrap gap-3 text-xs">
                        <span className="rounded-full bg-slate-800 px-3 py-1">
                          Evidence:{" "}
                          {
                            opportunity.evidence_score
                          }
                        </span>

                        <span className="rounded-full bg-slate-800 px-3 py-1">
                          Impact:{" "}
                          {
                            opportunity.impact_score
                          }
                        </span>

                        <span className="rounded-full bg-slate-800 px-3 py-1">
                          Ease:{" "}
                          {
                            opportunity.ease_score
                          }
                        </span>
                      </div>
                    </div>
                  )
                )}
              </div>
            </section>

            {/* ------------------------------------------
                RECOMMENDED IMPLEMENTATION
            ------------------------------------------ */}

            <section className="mt-8 rounded-2xl border border-emerald-500/20 bg-slate-900 p-8">
              <p className="text-sm font-semibold uppercase tracking-wider text-emerald-400">
                Recommended First
                Implementation
              </p>

              <h3 className="mt-2 text-3xl font-bold">
                {
                  audit
                    .recommended_first_implementation
                    .title
                }
              </h3>

              <p className="mt-4 max-w-4xl leading-7 text-slate-300">
                {
                  audit
                    .recommended_first_implementation
                    .reason
                }
              </p>

              <div className="mt-6 space-y-3">
                {audit.recommended_first_implementation.first_steps.map(
                  (
                    step,
                    index
                  ) => (
                    <div
                      key={
                        index
                      }
                      className="flex gap-3"
                    >
                      <span className="font-bold text-emerald-400">
                        {index +
                          1}
                        .
                      </span>

                      <span>
                        {step}
                      </span>
                    </div>
                  )
                )}
              </div>
            </section>

            {/* ------------------------------------------
                90 DAY PLAN
            ------------------------------------------ */}

            <section className="mt-8">
              <h3 className="text-2xl font-bold">
                90-Day Growth
                Plan
              </h3>

              <div className="mt-5 grid gap-5 lg:grid-cols-3">
                {[
                  [
                    "Days 1–30",
                    audit.plan_30_days,
                  ],
                  [
                    "Days 31–60",
                    audit.plan_60_days,
                  ],
                  [
                    "Days 61–90",
                    audit.plan_90_days,
                  ],
                ].map(
                  ([
                    title,
                    items,
                  ]) => (
                    <div
                      key={
                        title as string
                      }
                      className="rounded-2xl border border-slate-800 bg-slate-900 p-6"
                    >
                      <h4 className="font-semibold text-blue-400">
                        {
                          title as string
                        }
                      </h4>

                      <div className="mt-4 space-y-3">
                        {(
                          items as string[]
                        ).map(
                          (
                            item,
                            index
                          ) => (
                            <p
                              key={
                                index
                              }
                              className="text-sm leading-6 text-slate-300"
                            >
                              •{" "}
                              {
                                item
                              }
                            </p>
                          )
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>
            </section>

            {/* ------------------------------------------
                VERIFIED FACTS + OWNER QUESTIONS
            ------------------------------------------ */}

            <section className="mt-8 grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-7">
                <h3 className="text-xl font-bold">
                  Verified Facts
                </h3>

                <div className="mt-5 space-y-3">
                  {audit.verified_facts.map(
                    (
                      fact,
                      index
                    ) => (
                      <p
                        key={
                          index
                        }
                        className="text-sm leading-6 text-slate-300"
                      >
                        ✓{" "}
                        {
                          fact
                        }
                      </p>
                    )
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-7">
                <h3 className="text-xl font-bold">
                  Questions for
                  Owner
                </h3>

                <div className="mt-5 space-y-3">
                  {audit.owner_questions.map(
                    (
                      question,
                      index
                    ) => (
                      <p
                        key={
                          index
                        }
                        className="text-sm leading-6 text-slate-300"
                      >
                        {index +
                          1}
                        .{" "}
                        {
                          question
                        }
                      </p>
                    )
                  )}
                </div>
              </div>
            </section>
          </>
        )}
    </div>
  );
}