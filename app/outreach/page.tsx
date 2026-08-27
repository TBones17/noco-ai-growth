"use client";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

type Prospect = {
  id: string;
  name: string;
  website: string | null;
  city: string | null;
  state?: string | null;
  industry?: string | null;

  status: string | null;

  contact_email: string | null;
  contact_name: string | null;
  contact_title: string | null;
  contact_linkedin: string | null;

  email_discovery_status?: string | null;
  email_discovery_checked_at?: string | null;

  outreach_status: string | null;
  outreach_subject: string | null;
  outreach_email: string | null;

  outreach_generated_at: string | null;
  outreach_sent_at: string | null;

  next_follow_up_at: string | null;
  last_contacted_at?: string | null;

  notes?: string | null;

  do_not_contact: boolean | null;

  latestAudit?: {
    id: string;
    research_confidence?: number | null;
  } | null;

  topOpportunity?: {
    title: string;
    priority_score: number | null;
  } | null;
};

function formatDate(value?: string | null) {
  if (!value) {
    return "—";
  }

  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function statusLabel(status?: string | null) {
  if (!status) {
    return "Not Ready";
  }

  return status
    .split("_")
    .map(
      (word) =>
        word.charAt(0).toUpperCase() +
        word.slice(1)
    )
    .join(" ");
}

export default function OutreachPage() {
  const [prospects, setProspects] =
    useState<Prospect[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [
    successMessage,
    setSuccessMessage,
  ] = useState("");

  const [emails, setEmails] =
    useState<Record<string, string>>({});

  const [sendingId, setSendingId] =
    useState<string | null>(null);

  const [
    preparingId,
    setPreparingId,
  ] = useState<string | null>(null);

  const [
    pipelineId,
    setPipelineId,
  ] = useState<string | null>(null);

  const [
    discoveringId,
    setDiscoveringId,
  ] = useState<string | null>(null);

  const [
    manualReviewId,
    setManualReviewId,
  ] = useState<string | null>(null);

  const [
    workingMessage,
    setWorkingMessage,
  ] = useState("");

  async function loadProspects() {
    setLoading(true);
    setError("");

    try {
      const response =
        await fetch(
          "/api/prospects/list",
          {
            cache: "no-store",
          }
        );

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `Prospect list returned an empty response. HTTP ${response.status}`
        );
      }

      let data;

      try {
        data =
          JSON.parse(responseText);
      } catch {
        throw new Error(
          `Prospect list returned invalid JSON. HTTP ${response.status}`
        );
      }

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            `Unable to load outreach queue. HTTP ${response.status}`
        );
      }

      const loaded:
        Prospect[] =
        data.prospects || [];

      setProspects(loaded);

      const emailValues:
        Record<string, string> = {};

      for (const prospect of loaded) {
        emailValues[prospect.id] =
          prospect.contact_email || "";
      }

      setEmails(emailValues);
    } catch (err) {
      console.error(
        "LOAD PROSPECTS ERROR:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load outreach queue."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProspects();
  }, []);

  const outreachProspects =
    useMemo(() => {
      return prospects.filter(
        (prospect) =>
          prospect.latestAudit &&
          !prospect.do_not_contact
      );
    }, [prospects]);

  const missingEmailCount =
    outreachProspects.filter(
      (prospect) =>
        !prospect.contact_email &&
        prospect.outreach_status !==
          "sent"
    ).length;

  const manualReviewCount =
    outreachProspects.filter(
      (prospect) =>
        prospect.email_discovery_status ===
        "manual_review"
    ).length;

  const readyCount =
    outreachProspects.filter(
      (prospect) =>
        Boolean(
          prospect.outreach_email &&
            prospect.contact_email
        ) &&
        prospect.outreach_status !==
          "sent"
    ).length;

  const sentCount =
    outreachProspects.filter(
      (prospect) =>
        prospect.outreach_status ===
        "sent"
    ).length;

  async function runPipeline(
    prospect: Prospect
  ) {
    setPipelineId(prospect.id);
    setError("");
    setSuccessMessage("");

    setWorkingMessage(
      `Preparing ${prospect.name}: finding contact and generating outreach...`
    );

    try {
      const response =
        await fetch(
          "/api/prospects/pipeline",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                businessId:
                  prospect.id,
              }),
          }
        );

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `Pipeline returned an empty response. HTTP ${response.status}`
        );
      }

      let data;

      try {
        data =
          JSON.parse(responseText);
      } catch {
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
            "Unable to prepare prospect."
        );
      }

      if (
        data.pipelineStatus ===
        "ready_to_send"
      ) {
        setSuccessMessage(
          `${prospect.name} is ready to send. Contact and outreach draft are prepared.`
        );
      } else if (
        data.pipelineStatus ===
        "manual_review"
      ) {
        setSuccessMessage(
          `${prospect.name} has an outreach draft, but contact discovery needs manual review.`
        );
      } else {
        setSuccessMessage(
          `${prospect.name} pipeline completed.`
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
          : "Unable to prepare prospect."
      );
    } finally {
      setPipelineId(null);
      setWorkingMessage("");
    }
  }

  async function prepareOutreach(
    prospect: Prospect
  ) {
    setPreparingId(prospect.id);
    setError("");
    setSuccessMessage("");

    setWorkingMessage(
      `Generating outreach for ${prospect.name}...`
    );

    try {
      const response =
        await fetch(
          "/api/prospects/prepare-outreach",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                businessId:
                  prospect.id,
              }),
          }
        );

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `Prepare Outreach returned an empty response. HTTP ${response.status}`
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
            "Unable to prepare outreach."
        );
      }

      setSuccessMessage(
        `Outreach prepared for ${prospect.name}.`
      );

      await loadProspects();
    } catch (err) {
      console.error(
        "PREPARE OUTREACH ERROR:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "Unable to prepare outreach."
      );
    } finally {
      setPreparingId(null);
      setWorkingMessage("");
    }
  }

  async function discoverEmail(
    prospect: Prospect
  ) {
    setDiscoveringId(prospect.id);
    setError("");
    setSuccessMessage("");

    try {
      const response =
        await fetch(
          "/api/prospects/discover-email",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                businessId:
                  prospect.id,
              }),
          }
        );

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `Email discovery returned an empty response. HTTP ${response.status}`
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
            "Unable to discover contact."
        );
      }

      if (data.found) {
        setSuccessMessage(
          `Contact found for ${prospect.name}: ${
            data.contact?.email || ""
          }`
        );
      } else {
        setSuccessMessage(
          data.message ||
            `No verified contact was found for ${prospect.name}.`
        );
      }

      await loadProspects();
    } catch (err) {
      console.error(
        "DISCOVER CONTACT ERROR:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "Unable to discover contact."
      );
    } finally {
      setDiscoveringId(null);
    }
  }

  async function markManualReview(
    prospect: Prospect
  ) {
    const confirmed =
      window.confirm(
        `Mark ${prospect.name} for manual contact review?`
      );

    if (!confirmed) {
      return;
    }

    setManualReviewId(prospect.id);
    setError("");
    setSuccessMessage("");

    try {
      const response =
        await fetch(
          "/api/prospects/status",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                businessId:
                  prospect.id,
                emailDiscoveryStatus:
                  "manual_review",
              }),
          }
        );

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `Manual review update returned an empty response. HTTP ${response.status}`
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
            "Unable to mark for manual review."
        );
      }

      setSuccessMessage(
        `${prospect.name} marked for manual review.`
      );

      await loadProspects();
    } catch (err) {
      console.error(
        "MANUAL REVIEW ERROR:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "Unable to mark for manual review."
      );
    } finally {
      setManualReviewId(null);
    }
  }

  async function sendEmail(
    prospect: Prospect
  ) {
    const recipient =
      emails[
        prospect.id
      ]?.trim();

    if (!recipient) {
      setError(
        "Enter or discover a recipient email address first."
      );
      return;
    }

    if (
      !prospect.outreach_subject ||
      !prospect.outreach_email
    ) {
      setError(
        "Prepare the outreach email before sending."
      );
      return;
    }

    const confirmed =
      window.confirm(
        `Send this outreach email to ${recipient}?\n\nBusiness: ${prospect.name}`
      );

    if (!confirmed) {
      return;
    }

    setSendingId(prospect.id);
    setError("");
    setSuccessMessage("");

    try {
      const response =
        await fetch(
          "/api/prospects/send-email",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                businessId:
                  prospect.id,
                to:
                  recipient,
                subject:
                  prospect.outreach_subject,
                message:
                  prospect.outreach_email,
              }),
          }
        );

      const responseText =
        await response.text();

      if (!responseText) {
        throw new Error(
          `Send Email returned an empty response. HTTP ${response.status}`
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
            "Unable to send email."
        );
      }

      setSuccessMessage(
        `Email sent to ${recipient}. Follow-up scheduled for 5 days.`
      );

      await loadProspects();
    } catch (err) {
      console.error(
        "SEND EMAIL ERROR:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "Unable to send email."
      );
    } finally {
      setSendingId(null);
    }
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
              Outreach Command Center
            </p>
          </div>

          <nav className="flex flex-wrap gap-3">
            <a
              href="/"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Audit
            </a>

            <a
              href="/lead-finder"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Lead Finder
            </a>

            <a
              href="/prospects"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
            >
              Prospects
            </a>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-10">
        <section>
          <p className="text-sm font-semibold uppercase tracking-wider text-blue-400">
            Sales Automation
          </p>

          <h2 className="mt-2 text-4xl font-bold">
            Outreach Queue
          </h2>

          <p className="mt-3 max-w-3xl text-slate-400">
            Prepare a prospect in one click:
            discover a contact, generate outreach,
            review the draft and approve sending.
          </p>
        </section>

        <section className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Audited
            </p>
            <p className="mt-2 text-4xl font-bold">
              {outreachProspects.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Missing Email
            </p>
            <p className="mt-2 text-4xl font-bold text-amber-400">
              {missingEmailCount}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Manual Review
            </p>
            <p className="mt-2 text-4xl font-bold text-violet-400">
              {manualReviewCount}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Ready to Send
            </p>
            <p className="mt-2 text-4xl font-bold text-blue-400">
              {readyCount}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">
              Sent
            </p>
            <p className="mt-2 text-4xl font-bold text-emerald-400">
              {sentCount}
            </p>
          </div>
        </section>

        {workingMessage && (
          <div className="mt-6 rounded-xl border border-blue-500/30 bg-blue-500/10 p-5 text-blue-200">
            {workingMessage}
          </div>
        )}

        {successMessage && (
          <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-emerald-300">
            ✓ {successMessage}
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-slate-400">
            Loading outreach queue...
          </div>
        ) : (
          <section className="mt-8 space-y-6">
            {outreachProspects.map(
              (prospect) => {
                const sent =
                  prospect.outreach_status ===
                  "sent";

                const hasDraft =
                  Boolean(
                    prospect.outreach_email &&
                      prospect.outreach_subject
                  );

                const isPreparing =
                  preparingId ===
                  prospect.id;

                const isPipelineRunning =
                  pipelineId ===
                  prospect.id;

                const isDiscovering =
                  discoveringId ===
                  prospect.id;

                const isSending =
                  sendingId ===
                  prospect.id;

                const isManualReview =
                  manualReviewId ===
                  prospect.id;

                const hasContact =
                  Boolean(
                    prospect.contact_email
                  );

                const needsManualReview =
                  prospect.email_discovery_status ===
                  "manual_review";

                return (
                  <article
                    key={prospect.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900 p-7"
                  >
                    <div className="flex flex-col justify-between gap-6 lg:flex-row">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                          {prospect.city ||
                            "Northern Colorado"}
                        </p>

                        <h3 className="mt-2 text-2xl font-bold">
                          {prospect.name}
                        </h3>

                        {prospect.website && (
                          <a
                            href={prospect.website}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-block text-sm text-slate-400 hover:text-blue-400"
                          >
                            {prospect.website}
                          </a>
                        )}

                        {prospect.topOpportunity && (
                          <p className="mt-3 text-sm text-slate-400">
                            Top opportunity:{" "}
                            {
                              prospect
                                .topOpportunity
                                .title
                            }
                          </p>
                        )}
                      </div>

                      <span className="h-fit rounded-full bg-slate-800 px-4 py-2 text-sm">
                        {statusLabel(
                          prospect.outreach_status
                        )}
                      </span>
                    </div>

                    {!sent &&
                      (!hasContact ||
                        !hasDraft) && (
                        <div className="mt-7 rounded-xl border border-blue-500/30 bg-blue-500/5 p-6">
                          <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                            One-Click Automation
                          </p>

                          <h4 className="mt-2 text-xl font-bold">
                            Prepare Prospect
                          </h4>

                          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
                            Automatically search for a
                            contact and generate a
                            personalized outreach draft.
                            Nothing is sent without your
                            approval.
                          </p>

                          <button
                            onClick={() =>
                              runPipeline(
                                prospect
                              )
                            }
                            disabled={
                              Boolean(
                                pipelineId
                              ) ||
                              Boolean(
                                sendingId
                              )
                            }
                            className="mt-5 rounded-lg bg-blue-600 px-6 py-3 font-semibold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isPipelineRunning
                              ? "Preparing Prospect..."
                              : "⚡ Prepare Prospect"}
                          </button>
                        </div>
                      )}

                    <div className="mt-7 rounded-xl border border-slate-800 bg-slate-950 p-6">
                      <p className="text-xs font-semibold uppercase tracking-wider text-violet-400">
                        Contact Discovery
                      </p>

                      {hasContact ? (
                        <>
                          <h4 className="mt-2 text-xl font-bold">
                            {prospect.contact_name ||
                              "Business Contact"}
                          </h4>

                          {prospect.contact_title && (
                            <p className="mt-1 text-sm text-slate-400">
                              {prospect.contact_title}
                            </p>
                          )}

                          <p className="mt-3 text-emerald-400">
                            {prospect.contact_email}
                          </p>

                          {prospect.contact_linkedin && (
                            <a
                              href={prospect.contact_linkedin}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-3 inline-block text-sm text-blue-400 hover:text-blue-300"
                            >
                              View LinkedIn →
                            </a>
                          )}
                        </>
                      ) : needsManualReview ? (
                        <>
                          <h4 className="mt-2 text-lg font-semibold text-violet-300">
                            Manual review needed
                          </h4>

                          <p className="mt-2 text-sm leading-6 text-slate-400">
                            Automated discovery did not
                            produce a usable verified
                            contact.
                          </p>

                          <div className="mt-4 flex flex-wrap gap-3">
                            {prospect.website && (
                              <a
                                href={prospect.website}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-800"
                              >
                                Open Website
                              </a>
                            )}

                            <button
                              onClick={() =>
                                discoverEmail(
                                  prospect
                                )
                              }
                              disabled={
                                isDiscovering
                              }
                              className="rounded-lg border border-violet-500/50 px-4 py-2 text-sm font-semibold text-violet-300 hover:bg-violet-500/10 disabled:opacity-50"
                            >
                              {isDiscovering
                                ? "Retrying..."
                                : "Retry Search"}
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <h4 className="mt-2 text-lg font-semibold">
                            No verified contact yet
                          </h4>

                          <p className="mt-2 text-sm text-slate-400">
                            Website and decision-maker
                            discovery have not produced a
                            saved contact yet.
                          </p>

                          <div className="mt-5 flex flex-wrap gap-3">
                            <button
                              onClick={() =>
                                discoverEmail(
                                  prospect
                                )
                              }
                              disabled={
                                isDiscovering
                              }
                              className="rounded-lg border border-violet-500/50 px-4 py-2 font-semibold text-violet-300 hover:bg-violet-500/10 disabled:opacity-50"
                            >
                              {isDiscovering
                                ? "Searching..."
                                : "Find Contact Only"}
                            </button>

                            {prospect.email_discovery_status ===
                              "not_found" && (
                              <button
                                onClick={() =>
                                  markManualReview(
                                    prospect
                                  )
                                }
                                disabled={
                                  isManualReview
                                }
                                className="rounded-lg border border-amber-500/40 px-4 py-2 font-semibold text-amber-300 hover:bg-amber-500/10 disabled:opacity-50"
                              >
                                {isManualReview
                                  ? "Marking..."
                                  : "Mark Manual Review"}
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="mt-7">
                      <label className="text-sm font-semibold text-slate-400">
                        Recipient Email
                      </label>

                      <input
                        type="email"
                        value={
                          emails[
                            prospect.id
                          ] || ""
                        }
                        disabled={
                          sent ||
                          isSending
                        }
                        onChange={(e) =>
                          setEmails(
                            (current) => ({
                              ...current,
                              [prospect.id]:
                                e.target.value,
                            })
                          )
                        }
                        placeholder="owner@business.com"
                        className="mt-2 w-full max-w-xl rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-blue-500 disabled:opacity-60"
                      />
                    </div>

                    {hasDraft && (
                      <>
                        <div className="mt-7">
                          <p className="text-sm font-semibold text-slate-400">
                            Subject
                          </p>

                          <div className="mt-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
                            {prospect.outreach_subject}
                          </div>
                        </div>

                        <div className="mt-6">
                          <p className="text-sm font-semibold text-slate-400">
                            Email Draft
                          </p>

                          <div className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-5 leading-7">
                            {prospect.outreach_email}
                          </div>
                        </div>
                      </>
                    )}

                    {!sent ? (
                      <div className="mt-7 flex flex-wrap gap-3">
                        {hasDraft &&
                          hasContact && (
                            <button
                              onClick={() =>
                                sendEmail(
                                  prospect
                                )
                              }
                              disabled={
                                isSending
                              }
                              className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold hover:bg-emerald-500 disabled:opacity-50"
                            >
                              {isSending
                                ? "Sending..."
                                : "Approve & Send"}
                            </button>
                          )}

                        {hasDraft && (
                          <button
                            onClick={() =>
                              prepareOutreach(
                                prospect
                              )
                            }
                            disabled={
                              isPreparing
                            }
                            className="rounded-lg border border-slate-700 px-5 py-3 font-semibold hover:bg-slate-800"
                          >
                            {isPreparing
                              ? "Regenerating..."
                              : "Regenerate Draft"}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="mt-7 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-5">
                        <p className="font-semibold text-emerald-400">
                          ✓ Outreach sent
                        </p>

                        <p className="mt-2 text-sm text-slate-400">
                          Sent:{" "}
                          {formatDate(
                            prospect.outreach_sent_at
                          )}
                        </p>

                        <p className="mt-1 text-sm text-slate-400">
                          Follow-up:{" "}
                          {formatDate(
                            prospect.next_follow_up_at
                          )}
                        </p>
                      </div>
                    )}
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