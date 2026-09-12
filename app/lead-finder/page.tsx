"use client";

import { useState } from "react";
import Link from "next/link";

type Prospect = {
  business_name: string;
  website: string;
  city: string;
  service_area: string;
  business_fit_score: number;
  why_good_prospect: string;
  opportunity_to_investigate: string;
  verified_services: string[];
  evidence: string[];
  source_urls: string[];
};

type LeadFinderResult = {
  success: boolean;
  search_location: string;
  industry: string;
  search_summary: string;
  prospects: Prospect[];
  error?: string;
};

type CrmProspect = {
  id: string;
  business_name: string;
  website?: string | null;
  city?: string | null;
  status?: string | null;
  audit_status?: string | null;
  outreach_status?: string | null;
  outreach_sent_at?: string | null;
  next_follow_up_at?: string | null;
  follow_up_count?: number | null;
  replied_at?: string | null;
  contact_email?: string | null;
  do_not_contact?: boolean | null;
};

type CrmMatch = {
  id: string;
  business_name: string;
  website?: string | null;
  city?: string | null;
  status?: string | null;
  audit_status?: string | null;
  outreach_status?: string | null;
  outreach_sent_at?: string | null;
  next_follow_up_at?: string | null;
  follow_up_count?: number | null;
  replied_at?: string | null;
  contact_email?: string | null;
  do_not_contact?: boolean | null;
  matchReason: "domain" | "name";
};

function scoreStyle(score: number) {
  if (score >= 85) {
    return "text-emerald-400";
  }

  if (score >= 70) {
    return "text-amber-400";
  }

  return "text-slate-300";
}

function normalizeDomain(value?: string | null) {
  if (!value) {
    return "";
  }

  try {
    const url = new URL(
      value.startsWith("http")
        ? value
        : `https://${value}`
    );

    return url.hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return value
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0]
      .trim();
  }
}

function normalizeBusinessName(value?: string | null) {
  if (!value) {
    return "";
  }

  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(
      /\b(llc|inc|incorporated|corp|corporation|co|company|ltd)\b/g,
      ""
    )
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function formatDate(value?: string | null) {
  if (!value) {
    return null;
  }

  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return value;
  }
}

function crmStatusLabel(match: CrmMatch) {
  if (match.do_not_contact) {
    return "Do Not Contact";
  }

  if (match.replied_at) {
    return "Already Replied";
  }

  if (match.outreach_status === "sent") {
    return "Already Contacted";
  }

  if (match.audit_status === "completed") {
    return "Already Audited";
  }

  return "Already in CRM";
}

function crmStatusClasses(match: CrmMatch) {
  if (match.do_not_contact) {
    return "border-red-500/40 bg-red-500/10 text-red-300";
  }

  if (match.replied_at) {
    return "border-violet-500/40 bg-violet-500/10 text-violet-300";
  }

  if (match.outreach_status === "sent") {
    return "border-amber-500/40 bg-amber-500/10 text-amber-300";
  }

  if (match.audit_status === "completed") {
    return "border-blue-500/40 bg-blue-500/10 text-blue-300";
  }

  return "border-emerald-500/40 bg-emerald-500/10 text-emerald-300";
}

export default function LeadFinderPage() {
  const [city, setCity] =
    useState("Fort Collins");

  const [count, setCount] =
    useState("10");

  const [searching, setSearching] =
    useState(false);

  const [results, setResults] =
    useState<LeadFinderResult | null>(
      null
    );

  const [error, setError] =
    useState("");

  const [selected, setSelected] =
    useState<string[]>([]);

  const [saving, setSaving] =
    useState(false);

  const [
    batchProgress,
    setBatchProgress,
  ] = useState("");

  const [
    auditStatus,
    setAuditStatus,
  ] = useState<
    Record<
      string,
      | "saving"
      | "auditing"
      | "complete"
      | "failed"
      | "duplicate"
    >
  >({});

  const [
    savedWebsites,
    setSavedWebsites,
  ] = useState<string[]>([]);

  const [
    crmMatches,
    setCrmMatches,
  ] = useState<
    Record<string, CrmMatch>
  >({});

  // ==================================================
  // LOAD EXISTING CRM
  // ==================================================

  async function loadCrmProspects() {
    const response = await fetch(
      "/api/prospects/list",
      {
        method: "GET",
        cache: "no-store",
      }
    );

    const responseText =
      await response.text();

    if (!responseText) {
      throw new Error(
        `CRM returned an empty response. HTTP ${response.status}`
      );
    }

    const data =
      JSON.parse(responseText);

    if (
      !response.ok ||
      data?.success === false
    ) {
      throw new Error(
        data?.error ||
          "Unable to load existing CRM prospects."
      );
    }

    return Array.isArray(
      data?.prospects
    )
      ? (data.prospects as CrmProspect[])
      : [];
  }

  // ==================================================
  // MATCH SEARCH RESULTS AGAINST CRM
  // ==================================================

  function matchAgainstCrm(
    leadResults: Prospect[],
    crmProspects: CrmProspect[]
  ) {
    const matches: Record<
      string,
      CrmMatch
    > = {};

    for (const lead of leadResults) {
      const leadDomain =
        normalizeDomain(
          lead.website
        );

      const leadName =
        normalizeBusinessName(
          lead.business_name
        );

      // ----------------------------------------------
      // Strongest match: website domain
      // ----------------------------------------------

      const domainMatch =
        crmProspects.find(
          (crm) => {
            const crmDomain =
              normalizeDomain(
                crm.website
              );

            return (
              Boolean(
                leadDomain
              ) &&
              Boolean(
                crmDomain
              ) &&
              leadDomain ===
                crmDomain
            );
          }
        );

      if (domainMatch) {
        matches[
          lead.website
        ] = {
          ...domainMatch,
          matchReason:
            "domain",
        };

        continue;
      }

      // ----------------------------------------------
      // Secondary match: normalized business name
      // ----------------------------------------------

      const nameMatch =
        crmProspects.find(
          (crm) => {
            const crmName =
              normalizeBusinessName(
                crm.business_name
              );

            return (
              Boolean(
                leadName
              ) &&
              Boolean(
                crmName
              ) &&
              leadName ===
                crmName
            );
          }
        );

      if (nameMatch) {
        matches[
          lead.website
        ] = {
          ...nameMatch,
          matchReason:
            "name",
        };
      }
    }

    return matches;
  }

  // ==================================================
  // FIND LEADS
  // ==================================================

  async function findLeads() {
    setSearching(true);

    setResults(null);

    setError("");

    setSelected([]);

    setBatchProgress("");

    setAuditStatus({});

    setCrmMatches({});

    try {
      // Load the current CRM at the same time
      // we search for new leads.

      const [
        response,
        crmProspects,
      ] = await Promise.all([
        fetch(
          "/api/lead-finder",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                city,
                count:
                  Number(
                    count
                  ),
              }),
          }
        ),

        loadCrmProspects(),
      ]);

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `Lead Finder returned an empty response. HTTP ${response.status}`
        );
      }

      let data:
        LeadFinderResult;

      try {
        data =
          JSON.parse(
            responseText
          );
      } catch {
        console.error(
          "RAW LEAD FINDER RESPONSE:",
          responseText
        );

        throw new Error(
          "Lead Finder returned an invalid response."
        );
      }

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            "Unable to find prospects."
        );
      }

      // Compare every result against the existing CRM.

      const matches =
        matchAgainstCrm(
          data.prospects,
          crmProspects
        );

      setCrmMatches(
        matches
      );

      setResults(
        data
      );
    } catch (err) {
      console.error(
        err
      );

      setError(
        err instanceof
          Error
          ? err.message
          : "Something went wrong."
      );
    } finally {
      setSearching(
        false
      );
    }
  }

  // ==================================================
  // SELECTION
  // ==================================================

  function toggleProspect(
    website: string
  ) {
    // Do not allow CRM duplicates to be selected.

    if (
      crmMatches[
        website
      ]
    ) {
      return;
    }

    setSelected(
      (current) =>
        current.includes(
          website
        )
          ? current.filter(
              (item) =>
                item !==
                website
            )
          : [
              ...current,
              website,
            ]
    );
  }

  function selectAll() {
    if (!results) {
      return;
    }

    const availableProspects =
      results.prospects
        .filter(
          (prospect) =>
            !savedWebsites.includes(
              prospect.website
            ) &&
            !crmMatches[
              prospect
                .website
            ]
        )
        .map(
          (prospect) =>
            prospect.website
        );

    if (
      selected.length ===
        availableProspects.length &&
      availableProspects.length >
        0
    ) {
      setSelected([]);

      return;
    }

    setSelected(
      availableProspects
    );
  }

  // ==================================================
  // SAVE PROSPECT
  // ==================================================

  async function saveProspect(
    prospect: Prospect
  ) {
    const response =
      await fetch(
        "/api/prospects/save",
        {
          method:
            "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body:
            JSON.stringify(
              prospect
            ),
        }
      );

    const responseText =
      await response.text();

    if (!responseText) {
      throw new Error(
        "Save Prospect returned an empty response."
      );
    }

    const data =
      JSON.parse(
        responseText
      );

    if (
      !response.ok ||
      !data.success
    ) {
      throw new Error(
        data.error ||
          "Unable to save prospect."
      );
    }

    return data;
  }

  // ==================================================
  // RUN AUDIT
  // ==================================================

  async function runAuditForProspect(
    prospect: Prospect
  ) {
    const response =
      await fetch(
        "/api/audit",
        {
          method:
            "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body:
            JSON.stringify({
              businessName:
                prospect.business_name,

              website:
                prospect.website,

              city:
                prospect.city,

              industry:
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
      JSON.parse(
        responseText
      );

    if (
      !response.ok ||
      data?.success ===
        false
    ) {
      throw new Error(
        data?.error ||
          "Unable to run audit."
      );
    }

    return data;
  }

  // ==================================================
  // SAVE + AUDIT SELECTED
  // ==================================================

  async function saveAndAuditSelected() {
    if (
      !results ||
      selected.length === 0 ||
      saving
    ) {
      return;
    }

    const prospectsToProcess =
      results.prospects.filter(
        (prospect) =>
          selected.includes(
            prospect.website
          ) &&
          !crmMatches[
            prospect.website
          ]
      );

    setSaving(true);

    setError("");

    setBatchProgress("");

    const newlySaved:
      string[] = [];

    let completed =
      0;

    let failed =
      0;

    let duplicates =
      0;

    try {
      for (
        let i = 0;
        i <
        prospectsToProcess.length;
        i++
      ) {
        const prospect =
          prospectsToProcess[
            i
          ];

        setBatchProgress(
          `Processing ${
            i + 1
          } of ${
            prospectsToProcess.length
          }: ${
            prospect.business_name
          }`
        );

        try {
          // ------------------------------------------
          // SAVE
          // ------------------------------------------

          setAuditStatus(
            (current) => ({
              ...current,

              [prospect.website]:
                "saving",
            })
          );

          const saveResult =
            await saveProspect(
              prospect
            );

          // ------------------------------------------
          // SERVER FOUND A DUPLICATE
          // ------------------------------------------

          if (
            saveResult?.duplicate
          ) {
            duplicates++;

            setAuditStatus(
              (current) => ({
                ...current,

                [prospect.website]:
                  "duplicate",
              })
            );

            if (
              saveResult
                ?.existingBusiness
            ) {
              setCrmMatches(
                (current) => ({
                  ...current,

                  [prospect.website]:
                    {
                      ...saveResult.existingBusiness,

                      business_name:
                        saveResult
                          .existingBusiness
                          .name ||
                        prospect.business_name,

                      matchReason:
                        saveResult.duplicateReason ===
                        "business_name"
                          ? "name"
                          : "domain",
                    },
                })
              );
            }

            // Important:
            // Do NOT run another audit on a duplicate.
            // Existing CRM record owns the workflow.

            continue;
          }

          newlySaved.push(
            prospect.website
          );

          // ------------------------------------------
          // AUDIT NEW PROSPECT
          // ------------------------------------------

          setAuditStatus(
            (current) => ({
              ...current,

              [prospect.website]:
                "auditing",
            })
          );

          await runAuditForProspect(
            prospect
          );

          setAuditStatus(
            (current) => ({
              ...current,

              [prospect.website]:
                "complete",
            })
          );

          completed++;
        } catch (err) {
          console.error(
            `Unable to process ${prospect.business_name}:`,
            err
          );

          setAuditStatus(
            (current) => ({
              ...current,

              [prospect.website]:
                "failed",
            })
          );

          failed++;
        }
      }

      setSavedWebsites(
        (current) => [
          ...new Set([
            ...current,
            ...newlySaved,
          ]),
        ]
      );

      setSelected([]);

      setBatchProgress(
        `Finished: ${completed} new audit${
          completed === 1
            ? ""
            : "s"
        } completed${
          duplicates
            ? `, ${duplicates} existing CRM prospect${
                duplicates ===
                1
                  ? ""
                  : "s"
              } skipped`
            : ""
        }${
          failed
            ? `, ${failed} failed`
            : ""
        }.`
      );
    } catch (err) {
      setError(
        err instanceof
          Error
          ? err.message
          : "Unable to process selected prospects."
      );
    } finally {
      setSaving(
        false
      );
    }
  }

  // ==================================================
  // COUNTS
  // ==================================================

  const duplicateCount =
    results
      ? results.prospects.filter(
          (prospect) =>
            Boolean(
              crmMatches[
                prospect
                  .website
              ]
            )
        ).length
      : 0;

  const newLeadCount =
    results
      ? results.prospects.length -
        duplicateCount
      : 0;

  // ==================================================
  // RENDER
  // ==================================================

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <div>
            <h1 className="text-xl font-bold">
              NOCO AI Growth
            </h1>

            <p className="text-xs text-slate-400">
              Northern Colorado Growth Intelligence
            </p>
          </div>

          <nav className="flex gap-3">
            <Link
              href="/prospects"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Prospects
            </Link>

            <Link
              href="/outreach"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Outreach
            </Link>

            <Link
              href="/"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Home
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-10">
        <section>
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
            AI Prospecting
          </p>

          <h2 className="mt-2 text-4xl font-bold">
            HVAC Lead Finder
          </h2>

          <p className="mt-3 max-w-3xl leading-7 text-slate-400">
            Find established Northern Colorado HVAC
            businesses, rank them for fit and automatically
            protect the CRM from duplicate outreach.
          </p>
        </section>

        {/* ============================================
            SEARCH
        ============================================ */}

        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-7">
          <div className="grid gap-5 md:grid-cols-3">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Market
              </label>

              <select
                value={city}
                onChange={(
                  event
                ) =>
                  setCity(
                    event.target
                      .value
                  )
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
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
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Number of Prospects
              </label>

              <select
                value={count}
                onChange={(
                  event
                ) =>
                  setCount(
                    event.target
                      .value
                  )
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
              >
                <option value="5">
                  5
                </option>

                <option value="10">
                  10
                </option>

                <option value="15">
                  15
                </option>

                <option value="20">
                  20
                </option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                onClick={
                  findLeads
                }
                disabled={
                  searching
                }
                className="w-full rounded-lg bg-blue-600 px-5 py-3 font-semibold transition hover:bg-blue-500 disabled:opacity-50"
              >
                {searching
                  ? "Researching..."
                  : "Find HVAC Prospects"}
              </button>
            </div>
          </div>
        </section>

        {/* ============================================
            ERROR
        ============================================ */}

        {error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-red-300">
            {error}
          </div>
        )}

        {/* ============================================
            SEARCHING
        ============================================ */}

        {searching && (
          <section className="py-20 text-center">
            <div className="text-2xl font-semibold">
              Searching{" "}
              {city}
            </div>

            <p className="mt-3 text-slate-400">
              Researching HVAC companies and checking them
              against your existing CRM...
            </p>
          </section>
        )}

        {/* ============================================
            RESULTS
        ============================================ */}

        {results &&
          !searching && (
            <>
              {/* ======================================
                  METRICS
              ====================================== */}

              <section className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                  <p className="text-sm text-slate-400">
                    Prospects Found
                  </p>

                  <p className="mt-2 text-4xl font-bold">
                    {
                      results
                        .prospects
                        .length
                    }
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                  <p className="text-sm text-slate-400">
                    New Leads
                  </p>

                  <p className="mt-2 text-4xl font-bold text-emerald-400">
                    {
                      newLeadCount
                    }
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                  <p className="text-sm text-slate-400">
                    Already in CRM
                  </p>

                  <p className="mt-2 text-4xl font-bold text-amber-400">
                    {
                      duplicateCount
                    }
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                  <p className="text-sm text-slate-400">
                    Selected
                  </p>

                  <p className="mt-2 text-4xl font-bold text-blue-400">
                    {
                      selected.length
                    }
                  </p>
                </div>
              </section>

              {/* ======================================
                  HEADER
              ====================================== */}

              <section className="mt-8">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                  <div>
                    <h3 className="text-2xl font-bold">
                      Ranked Prospects
                    </h3>

                    <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-400">
                      {
                        results.search_summary
                      }
                    </p>

                    {duplicateCount >
                      0 && (
                      <p className="mt-3 text-sm font-semibold text-amber-300">
                        ✓{" "}
                        {
                          duplicateCount
                        }{" "}
                        result
                        {duplicateCount ===
                        1
                          ? ""
                          : "s"}{" "}
                        matched your
                        existing CRM
                        and cannot be
                        accidentally
                        selected again.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      onClick={
                        selectAll
                      }
                      disabled={
                        newLeadCount ===
                        0
                      }
                      className="rounded-lg border border-slate-700 px-5 py-3 font-semibold hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Select All New
                    </button>

                    <button
                      onClick={
                        saveAndAuditSelected
                      }
                      disabled={
                        selected.length ===
                          0 ||
                        saving
                      }
                      className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {saving
                        ? "Saving & Auditing..."
                        : `Save & Run Audits (${selected.length})`}
                    </button>
                  </div>
                </div>

                {/* ====================================
                    BATCH PROGRESS
                ==================================== */}

                {batchProgress && (
                  <div className="mt-5 flex flex-col gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-sm text-blue-200 md:flex-row md:items-center md:justify-between">
                    <span>
                      {
                        batchProgress
                      }
                    </span>

                    {!saving && (
                      <Link
                        href="/prospects"
                        className="font-semibold text-blue-300 hover:text-blue-200"
                      >
                        Review
                        Prospects →
                      </Link>
                    )}
                  </div>
                )}

                {/* ====================================
                    PROSPECT CARDS
                ==================================== */}

                <div className="mt-6 space-y-5">
                  {results.prospects.map(
                    (
                      prospect,
                      index
                    ) => {
                      const crmMatch =
                        crmMatches[
                          prospect
                            .website
                        ];

                      const isDuplicate =
                        Boolean(
                          crmMatch
                        );

                      const isSelected =
                        selected.includes(
                          prospect
                            .website
                        );

                      const isSaved =
                        savedWebsites.includes(
                          prospect
                            .website
                        );

                      const currentAuditStatus =
                        auditStatus[
                          prospect
                            .website
                        ];

                      return (
                        <article
                          key={`${prospect.business_name}-${index}`}
                          className={`rounded-2xl border p-7 ${
                            isDuplicate
                              ? "border-amber-500/30 bg-amber-500/5"
                              : isSelected
                              ? "border-blue-500 bg-slate-900"
                              : "border-slate-800 bg-slate-900"
                          }`}
                        >
                          <div className="flex flex-col justify-between gap-6 lg:flex-row">
                            <div className="flex gap-5">
                              <div className="pt-1">
                                <input
                                  type="checkbox"
                                  checked={
                                    isSelected
                                  }
                                  disabled={
                                    isSaved ||
                                    isDuplicate
                                  }
                                  onChange={() =>
                                    toggleProspect(
                                      prospect.website
                                    )
                                  }
                                  className="h-5 w-5 cursor-pointer accent-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                                />
                              </div>

                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                                  Prospect #
                                  {index +
                                    1}
                                </p>

                                <h4 className="mt-2 text-2xl font-bold">
                                  {
                                    prospect.business_name
                                  }
                                </h4>

                                <p className="mt-2 text-sm text-slate-400">
                                  {
                                    prospect.city
                                  }
                                </p>

                                <a
                                  href={
                                    prospect.website
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-2 inline-block text-sm text-blue-400 hover:text-blue-300"
                                >
                                  {
                                    prospect.website
                                  }
                                </a>

                                {/* ====================
                                    CRM DUPLICATE
                                ==================== */}

                                {crmMatch && (
                                  <div className="mt-4">
                                    <div
                                      className={`inline-block rounded-full border px-3 py-1 text-xs font-semibold ${crmStatusClasses(
                                        crmMatch
                                      )}`}
                                    >
                                      {crmStatusLabel(
                                        crmMatch
                                      )}
                                    </div>

                                    <div className="mt-3 rounded-lg border border-amber-500/20 bg-slate-950 p-4 text-sm">
                                      <p className="font-semibold text-amber-300">
                                        Existing
                                        CRM
                                        record
                                        found
                                      </p>

                                      <p className="mt-2 text-slate-400">
                                        {
                                          crmMatch.business_name
                                        }

                                        {crmMatch.city
                                          ? ` · ${crmMatch.city}`
                                          : ""}
                                      </p>

                                      <p className="mt-1 text-xs text-slate-500">
                                        Matched
                                        by{" "}
                                        {crmMatch.matchReason ===
                                        "domain"
                                          ? "website domain"
                                          : "business name"}
                                        .
                                      </p>

                                      {crmMatch.outreach_sent_at && (
                                        <p className="mt-2 text-sm text-slate-400">
                                          Contacted:{" "}
                                          {
                                            formatDate(
                                              crmMatch.outreach_sent_at
                                            )
                                          }
                                        </p>
                                      )}

                                      {crmMatch.contact_email && (
                                        <p className="mt-1 text-sm text-slate-400">
                                          Recipient:{" "}
                                          {
                                            crmMatch.contact_email
                                          }
                                        </p>
                                      )}

                                      {crmMatch.follow_up_count ? (
                                        <p className="mt-1 text-sm text-slate-400">
                                          Follow-ups
                                          sent:{" "}
                                          {
                                            crmMatch.follow_up_count
                                          }
                                        </p>
                                      ) : null}

                                      {crmMatch.next_follow_up_at &&
                                        !crmMatch.replied_at && (
                                          <p className="mt-1 text-sm text-slate-400">
                                            Next
                                            follow-up:{" "}
                                            {
                                              formatDate(
                                                crmMatch.next_follow_up_at
                                              )
                                            }
                                          </p>
                                        )}

                                      <Link
                                        href="/prospects"
                                        className="mt-3 inline-block text-sm font-semibold text-blue-400 hover:text-blue-300"
                                      >
                                        View
                                        existing
                                        prospect
                                        →
                                      </Link>
                                    </div>
                                  </div>
                                )}

                                {/* ====================
                                    NEW RECORD STATUS
                                ==================== */}

                                {isSaved &&
                                  !crmMatch && (
                                    <div className="mt-3 inline-block rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-400">
                                      Saved to
                                      Prospects
                                    </div>
                                  )}

                                {currentAuditStatus &&
                                  currentAuditStatus !==
                                    "duplicate" && (
                                    <div
                                      className={`ml-2 mt-3 inline-block rounded-full px-3 py-1 text-xs font-semibold ${
                                        currentAuditStatus ===
                                        "complete"
                                          ? "bg-emerald-500/10 text-emerald-400"
                                          : currentAuditStatus ===
                                            "failed"
                                          ? "bg-red-500/10 text-red-400"
                                          : "bg-blue-500/10 text-blue-400"
                                      }`}
                                    >
                                      {currentAuditStatus ===
                                      "saving"
                                        ? "Saving..."
                                        : currentAuditStatus ===
                                          "auditing"
                                        ? "Running Audit..."
                                        : currentAuditStatus ===
                                          "complete"
                                        ? "Audit Complete"
                                        : "Audit Failed"}
                                    </div>
                                  )}
                              </div>
                            </div>

                            <div className="min-w-32 rounded-xl bg-slate-950 p-5 text-center">
                              <p className="text-xs uppercase tracking-wider text-slate-500">
                                Fit Score
                              </p>

                              <p
                                className={`mt-1 text-4xl font-bold ${scoreStyle(
                                  prospect.business_fit_score
                                )}`}
                              >
                                {Math.round(
                                  prospect.business_fit_score
                                )}
                              </p>

                              <p className="text-xs text-slate-500">
                                /100
                              </p>
                            </div>
                          </div>

                          {/* ==========================
                              INSIGHTS
                          ========================== */}

                          <div className="mt-7 grid gap-6 lg:grid-cols-2">
                            <div>
                              <p className="text-sm font-semibold text-slate-400">
                                Why This Is
                                a Good
                                Prospect
                              </p>

                              <p className="mt-3 leading-7 text-slate-200">
                                {
                                  prospect.why_good_prospect
                                }
                              </p>
                            </div>

                            <div>
                              <p className="text-sm font-semibold text-slate-400">
                                Opportunity
                                to
                                Investigate
                              </p>

                              <p className="mt-3 leading-7 text-slate-200">
                                {
                                  prospect.opportunity_to_investigate
                                }
                              </p>
                            </div>
                          </div>

                          {/* ==========================
                              SERVICES
                          ========================== */}

                          <div className="mt-7">
                            <p className="text-sm font-semibold text-slate-400">
                              Verified
                              Services
                            </p>

                            <div className="mt-3 flex flex-wrap gap-2">
                              {prospect.verified_services.map(
                                (
                                  service,
                                  serviceIndex
                                ) => (
                                  <span
                                    key={
                                      serviceIndex
                                    }
                                    className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300"
                                  >
                                    {
                                      service
                                    }
                                  </span>
                                )
                              )}
                            </div>
                          </div>

                          {/* ==========================
                              EVIDENCE
                          ========================== */}

                          <details className="mt-7 rounded-xl border border-slate-800 bg-slate-950 p-5">
                            <summary className="cursor-pointer font-semibold">
                              Research
                              Evidence
                            </summary>

                            <div className="mt-4 space-y-3">
                              {prospect.evidence.map(
                                (
                                  item,
                                  evidenceIndex
                                ) => (
                                  <p
                                    key={
                                      evidenceIndex
                                    }
                                    className="text-sm leading-6 text-slate-300"
                                  >
                                    ✓{" "}
                                    {
                                      item
                                    }
                                  </p>
                                )
                              )}
                            </div>
                          </details>

                          {/* ==========================
                              ACTIONS
                          ========================== */}

                          <div className="mt-7 flex flex-wrap gap-3">
                            {isDuplicate ? (
                              <Link
                                href="/prospects"
                                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-5 py-3 font-semibold text-amber-300 hover:bg-amber-500/20"
                              >
                                View in CRM
                              </Link>
                            ) : (
                              <button
                                onClick={() =>
                                  toggleProspect(
                                    prospect.website
                                  )
                                }
                                disabled={
                                  saving ||
                                  isSaved
                                }
                                className="rounded-lg bg-blue-600 px-5 py-3 font-semibold hover:bg-blue-500 disabled:opacity-50"
                              >
                                {currentAuditStatus ===
                                "complete"
                                  ? "Audit Complete"
                                  : isSaved
                                  ? "Saved to Prospects"
                                  : isSelected
                                  ? "Selected"
                                  : "Select for Audit"}
                              </button>
                            )}

                            <a
                              href={
                                prospect.website
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg border border-slate-700 px-5 py-3 font-semibold hover:bg-slate-800"
                            >
                              Visit Website
                            </a>
                          </div>
                        </article>
                      );
                    }
                  )}
                </div>
              </section>
            </>
          )}
      </div>
    </main>
  );
}