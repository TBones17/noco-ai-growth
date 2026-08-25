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

function scoreStyle(score: number) {
  if (score >= 85) return "text-emerald-400";
  if (score >= 70) return "text-amber-400";
  return "text-slate-300";
}

export default function LeadFinderPage() {
  const [city, setCity] = useState("Fort Collins");
  const [count, setCount] = useState("10");

  const [searching, setSearching] = useState(false);
  const [results, setResults] =
    useState<LeadFinderResult | null>(null);

  const [error, setError] = useState("");

  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [savedWebsites, setSavedWebsites] =
    useState<string[]>([]);

  async function findLeads() {
    setSearching(true);
    setResults(null);
    setError("");
    setSelected([]);

    try {
      const response = await fetch("/api/lead-finder", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          city,
          count: Number(count),
        }),
      });

      const responseText = await response.text();

      if (!responseText) {
        throw new Error(
          `Lead Finder returned an empty response. HTTP ${response.status}`
        );
      }

      let data: LeadFinderResult;

      try {
        data = JSON.parse(responseText);
      } catch {
        console.error(
          "RAW LEAD FINDER RESPONSE:",
          responseText
        );

        throw new Error(
          "Lead Finder returned an invalid response."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Unable to find prospects."
        );
      }

      setResults(data);
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong."
      );
    } finally {
      setSearching(false);
    }
  }

  function toggleProspect(website: string) {
    setSelected((current) =>
      current.includes(website)
        ? current.filter((item) => item !== website)
        : [...current, website]
    );
  }

  function selectAll() {
    if (!results) return;

    const unsavedProspects = results.prospects
      .filter(
        (prospect) =>
          !savedWebsites.includes(prospect.website)
      )
      .map((prospect) => prospect.website);

    if (
      selected.length === unsavedProspects.length &&
      unsavedProspects.length > 0
    ) {
      setSelected([]);
    } else {
      setSelected(unsavedProspects);
    }
  }

  async function saveProspect(prospect: Prospect) {
    const response = await fetch(
      "/api/prospects/save",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(prospect),
      }
    );

    const responseText = await response.text();

    if (!responseText) {
      throw new Error(
        "Save Prospect returned an empty response."
      );
    }

    const data = JSON.parse(responseText);

    if (!response.ok || !data.success) {
      throw new Error(
        data.error || "Unable to save prospect."
      );
    }

    return data;
  }

  async function saveSelected() {
    if (!results || selected.length === 0) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const prospectsToSave =
        results.prospects.filter((prospect) =>
          selected.includes(prospect.website)
        );

      const newlySaved: string[] = [];

      for (const prospect of prospectsToSave) {
        try {
          await saveProspect(prospect);
          newlySaved.push(prospect.website);
        } catch (err) {
          console.error(
            `Unable to save ${prospect.business_name}:`,
            err
          );
        }
      }

      setSavedWebsites((current) => [
        ...new Set([...current, ...newlySaved]),
      ]);

      setSelected([]);

      alert(
        `${newlySaved.length} prospect${
          newlySaved.length === 1 ? "" : "s"
        } added to your pipeline.`
      );
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to save selected prospects."
      );
    } finally {
      setSaving(false);
    }
  }

  function openAudit(prospect: Prospect) {
    const params = new URLSearchParams({
      businessName: prospect.business_name,
      website: prospect.website,
      city: prospect.city,
      industry: "HVAC",
    });

    window.location.href =
      `/?${params.toString()}`;
  }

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
              href="/"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Audit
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
            businesses, rank them for fit and move the
            best prospects directly into your sales
            pipeline.
          </p>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-7">
          <div className="grid gap-5 md:grid-cols-3">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Market
              </label>

              <select
                value={city}
                onChange={(e) =>
                  setCity(e.target.value)
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
              >
                <option>Fort Collins</option>
                <option>Loveland</option>
                <option>Windsor</option>
                <option>Greeley</option>
                <option>Timnath</option>
                <option>Severance</option>
                <option>Wellington</option>
                <option>Berthoud</option>
                <option>Johnstown</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Number of Prospects
              </label>

              <select
                value={count}
                onChange={(e) =>
                  setCount(e.target.value)
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
              >
                <option value="5">5</option>
                <option value="10">10</option>
                <option value="15">15</option>
                <option value="20">20</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                onClick={findLeads}
                disabled={searching}
                className="w-full rounded-lg bg-blue-600 px-5 py-3 font-semibold transition hover:bg-blue-500 disabled:opacity-50"
              >
                {searching
                  ? "Researching..."
                  : "Find HVAC Prospects"}
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-red-300">
            {error}
          </div>
        )}

        {searching && (
          <section className="py-20 text-center">
            <div className="text-2xl font-semibold">
              Searching {city}
            </div>

            <p className="mt-3 text-slate-400">
              Researching HVAC companies and
              potential growth opportunities...
            </p>
          </section>
        )}

        {results && !searching && (
          <>
            <section className="mt-8 grid gap-5 md:grid-cols-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <p className="text-sm text-slate-400">
                  Prospects Found
                </p>

                <p className="mt-2 text-4xl font-bold">
                  {results.prospects.length}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <p className="text-sm text-slate-400">
                  High-Fit Leads
                </p>

                <p className="mt-2 text-4xl font-bold text-emerald-400">
                  {
                    results.prospects.filter(
                      (prospect) =>
                        prospect.business_fit_score >=
                        85
                    ).length
                  }
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <p className="text-sm text-slate-400">
                  Selected
                </p>

                <p className="mt-2 text-4xl font-bold text-blue-400">
                  {selected.length}
                </p>
              </div>
            </section>

            <section className="mt-8">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                  <h3 className="text-2xl font-bold">
                    Ranked Prospects
                  </h3>

                  <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-400">
                    {results.search_summary}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={selectAll}
                    className="rounded-lg border border-slate-700 px-5 py-3 font-semibold hover:bg-slate-800"
                  >
                    Select All
                  </button>

                  <button
                    onClick={saveSelected}
                    disabled={
                      selected.length === 0 || saving
                    }
                    className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saving
                      ? "Saving..."
                      : `Add Selected to Prospects (${selected.length})`}
                  </button>
                </div>
              </div>

              <div className="mt-6 space-y-5">
                {results.prospects.map(
                  (prospect, index) => {
                    const isSelected =
                      selected.includes(
                        prospect.website
                      );

                    const isSaved =
                      savedWebsites.includes(
                        prospect.website
                      );

                    return (
                      <article
                        key={`${prospect.business_name}-${index}`}
                        className={`rounded-2xl border p-7 ${
                          isSelected
                            ? "border-blue-500 bg-slate-900"
                            : "border-slate-800 bg-slate-900"
                        }`}
                      >
                        <div className="flex flex-col justify-between gap-6 lg:flex-row">
                          <div className="flex gap-5">
                            <div className="pt-1">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={isSaved}
                                onChange={() =>
                                  toggleProspect(
                                    prospect.website
                                  )
                                }
                                className="h-5 w-5 cursor-pointer accent-blue-600 disabled:cursor-not-allowed"
                              />
                            </div>

                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                                Prospect #{index + 1}
                              </p>

                              <h4 className="mt-2 text-2xl font-bold">
                                {
                                  prospect.business_name
                                }
                              </h4>

                              <p className="mt-2 text-sm text-slate-400">
                                {prospect.city}
                              </p>

                              <a
                                href={
                                  prospect.website
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 inline-block text-sm text-blue-400 hover:text-blue-300"
                              >
                                {prospect.website}
                              </a>

                              {isSaved && (
                                <div className="mt-3 inline-block rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-400">
                                  Saved to Prospects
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

                        <div className="mt-7 grid gap-6 lg:grid-cols-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-400">
                              Why This Is a Good Prospect
                            </p>

                            <p className="mt-3 leading-7 text-slate-200">
                              {
                                prospect.why_good_prospect
                              }
                            </p>
                          </div>

                          <div>
                            <p className="text-sm font-semibold text-slate-400">
                              Opportunity to Investigate
                            </p>

                            <p className="mt-3 leading-7 text-slate-200">
                              {
                                prospect.opportunity_to_investigate
                              }
                            </p>
                          </div>
                        </div>

                        <div className="mt-7">
                          <p className="text-sm font-semibold text-slate-400">
                            Verified Services
                          </p>

                          <div className="mt-3 flex flex-wrap gap-2">
                            {prospect.verified_services.map(
                              (
                                service,
                                serviceIndex
                              ) => (
                                <span
                                  key={serviceIndex}
                                  className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300"
                                >
                                  {service}
                                </span>
                              )
                            )}
                          </div>
                        </div>

                        <details className="mt-7 rounded-xl border border-slate-800 bg-slate-950 p-5">
                          <summary className="cursor-pointer font-semibold">
                            Research Evidence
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
                                  ✓ {item}
                                </p>
                              )
                            )}
                          </div>
                        </details>

                        <div className="mt-7 flex flex-wrap gap-3">
                          <button
                            onClick={() =>
                              openAudit(
                                prospect
                              )
                            }
                            className="rounded-lg bg-blue-600 px-5 py-3 font-semibold hover:bg-blue-500"
                          >
                            Run Full Growth Audit
                          </button>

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