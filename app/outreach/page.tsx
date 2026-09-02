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

  industry?: string | null;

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

  contact_source?: string | null;

  contact_verified?: boolean | null;

  email_discovery_status?: string | null;

  email_discovery_checked_at?: string | null;

  outreach_status?: string | null;

  outreach_subject?: string | null;

  outreach_email?: string | null;

  outreach_generated_at?: string | null;

  outreach_sent_at?: string | null;

  next_follow_up_at?: string | null;

  last_contacted_at?: string | null;

  notes?: string | null;

  do_not_contact?: boolean | null;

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

function normalizeEmail(
  value?: string | null
) {
  return (
    value || ""
  )
    .trim()
    .toLowerCase();
}

function formatDate(
  value?: string | null
) {
  if (!value) {
    return "—";
  }

  try {
    return new Date(
      value
    ).toLocaleString();
  } catch {
    return value;
  }
}

function contactQualityLabel(
  quality?: string | null
) {
  switch (
    quality?.toUpperCase()
  ) {
    case "A":
      return "Owner / Executive";

    case "B":
      return "Decision-Maker";

    case "C":
      return "Named Contact";

    case "D":
      return "General Inbox";

    case "F":
      return "Manual Review";

    default:
      return "Unscored";
  }
}

function contactQualityClasses(
  quality?: string | null
) {
  switch (
    quality?.toUpperCase()
  ) {
    case "A":
      return "border-emerald-500/40 bg-emerald-500/10 text-emerald-300";

    case "B":
      return "border-blue-500/40 bg-blue-500/10 text-blue-300";

    case "C":
      return "border-cyan-500/40 bg-cyan-500/10 text-cyan-300";

    case "D":
      return "border-amber-500/40 bg-amber-500/10 text-amber-300";

    case "F":
      return "border-red-500/40 bg-red-500/10 text-red-300";

    default:
      return "border-slate-700 bg-slate-800 text-slate-300";
  }
}

function sourceLabel(
  source?: string | null
) {
  switch (source) {
    case "website":
      return "Business Website";

    case "prospeo":
      return "Prospeo";

    case "saved":
      return "Saved Contact";

    case "manual":
      return "Manual Research";

    case "none":
      return "No Source";

    default:
      return source || "Unknown";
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
    return "Ready to Send";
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

function statusClasses(
  prospect: Prospect
) {
  switch (
    statusLabel(prospect)
  ) {
    case "Sent":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";

    case "Ready to Send":
      return "border-blue-500/30 bg-blue-500/10 text-blue-300";

    case "Contact Found":
      return "border-cyan-500/30 bg-cyan-500/10 text-cyan-300";

    case "Manual Review":
      return "border-red-500/30 bg-red-500/10 text-red-300";

    case "Audited":
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";

    default:
      return "border-slate-700 bg-slate-800 text-slate-300";
  }
}

export default function OutreachPage() {
  const [
    prospects,
    setProspects,
  ] = useState<Prospect[]>(
    []
  );

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    error,
    setError,
  ] = useState("");

  const [
    successMessage,
    setSuccessMessage,
  ] = useState("");

  const [
    workingMessage,
    setWorkingMessage,
  ] = useState("");

  const [
    emails,
    setEmails,
  ] = useState<
    Record<string, string>
  >({});

  const [
    sendingId,
    setSendingId,
  ] = useState<
    string | null
  >(null);

  const [
    pipelineId,
    setPipelineId,
  ] = useState<
    string | null
  >(null);

  const [
    preparingId,
    setPreparingId,
  ] = useState<
    string | null
  >(null);

  const [
    discoveringId,
    setDiscoveringId,
  ] = useState<
    string | null
  >(null);

  const [
    savingManualId,
    setSavingManualId,
  ] = useState<
    string | null
  >(null);

  // ==================================================
  // LOAD
  // ==================================================

  const loadProspects =
    useCallback(
      async () => {
        setLoading(true);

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
              `Prospect list returned an empty response. HTTP ${response.status}`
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
              "RAW OUTREACH PROSPECT RESPONSE:",
              responseText
            );

            throw new Error(
              `Prospect list returned invalid JSON. HTTP ${response.status}`
            );
          }

          if (
            !response.ok ||
            data?.success ===
              false
          ) {
            throw new Error(
              data?.error ||
                `Unable to load outreach queue. HTTP ${response.status}`
            );
          }

          const loaded =
            normalizeProspects(
              data
            );

          setProspects(
            loaded
          );

          const emailValues:
            Record<
              string,
              string
            > = {};

          for (
            const prospect of
              loaded
          ) {
            emailValues[
              prospect.id
            ] =
              prospect.contact_email ||
              "";
          }

          setEmails(
            emailValues
          );
        } catch (err) {
          console.error(
            "LOAD OUTREACH ERROR:",
            err
          );

          setError(
            err instanceof
              Error
              ? err.message
              : "Unable to load outreach queue."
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
  // FILTER TO AUDITED PROSPECTS
  // ==================================================

  const outreachProspects =
    useMemo(() => {
      return prospects.filter(
        (prospect) =>
          prospect.audit_status ===
            "completed" &&
          !prospect.do_not_contact
      );
    }, [prospects]);

  // ==================================================
  // METRICS
  // ==================================================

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
          "manual_review" ||
        prospect.contact_quality ===
          "F"
    ).length;

  const readyCount =
    outreachProspects.filter(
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
    outreachProspects.filter(
      (prospect) =>
        prospect.outreach_status ===
        "sent"
    ).length;

  // ==================================================
  // PIPELINE
  // ==================================================

  async function runPipeline(
    prospect: Prospect
  ) {
    setPipelineId(
      prospect.id
    );

    setError("");

    setSuccessMessage("");

    setWorkingMessage(
      `Preparing ${prospect.business_name}...`
    );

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
                }
              ),
          }
        );

      const text =
        await response.text();

      if (!text) {
        throw new Error(
          `Pipeline returned an empty response. HTTP ${response.status}`
        );
      }

      const data:
        PipelineResult =
        JSON.parse(text);

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            "Unable to prepare prospect."
        );
      }

      const name =
        data.businessName ||
        prospect.business_name;

      setSuccessMessage(
        data.message ||
          (data.pipelineStatus ===
          "ready_to_send"
            ? `${name} is ready to send.`
            : data.pipelineStatus ===
              "manual_review"
            ? `${name}: manual contact review required.`
            : data.pipelineStatus ===
              "already_sent"
            ? `${name} has already been contacted.`
            : `${name} pipeline completed.`)
      );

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
      setPipelineId(
        null
      );

      setWorkingMessage(
        ""
      );
    }
  }

  // ==================================================
  // FIND CONTACT
  // ==================================================

  async function discoverEmail(
    prospect: Prospect
  ) {
    setDiscoveringId(
      prospect.id
    );

    setError("");

    setSuccessMessage("");

    try {
      const response =
        await fetch(
          "/api/prospects/discover-email",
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
                }
              ),
          }
        );

      const text =
        await response.text();

      if (!text) {
        throw new Error(
          `Contact discovery returned an empty response. HTTP ${response.status}`
        );
      }

      const data =
        JSON.parse(
          text
        );

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.error ||
            "Unable to discover contact."
        );
      }

      if (
        data.found
      ) {
        setSuccessMessage(
          `Contact found for ${prospect.business_name}: ${
            data.contact
              ?.email || ""
          }`
        );
      } else {
        setSuccessMessage(
          data.message ||
            `No usable contact was found for ${prospect.business_name}.`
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
      setDiscoveringId(
        null
      );
    }
  }

  // ==================================================
  // SAVE MANUAL CONTACT + PREPARE OUTREACH
  // ==================================================

  async function saveManualContact(
    prospect: Prospect
  ) {
    const recipient =
      emails[prospect.id]?.trim();

    if (!recipient) {
      setError("Enter a recipient email address first.");
      return;
    }

    const emailPattern =
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(recipient)) {
      setError("Enter a valid email address.");
      return;
    }

    setSavingManualId(prospect.id);
    setError("");
    setSuccessMessage("");
    setWorkingMessage(
      `Saving contact and preparing outreach for ${prospect.business_name}...`
    );

    try {
      const saveResponse = await fetch(
        "/api/prospects/manual-contact",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            businessId: prospect.id,
            email: normalizeEmail(recipient),
          }),
        }
      );

      const saveText = await saveResponse.text();

      if (!saveText) {
        throw new Error(
          `Save Manual Contact returned an empty response. HTTP ${saveResponse.status}`
        );
      }

      const saveData = JSON.parse(saveText);

      if (!saveResponse.ok || !saveData.success) {
        throw new Error(
          saveData.error || "Unable to save manual contact."
        );
      }

      const prepareResponse = await fetch(
        "/api/prospects/prepare-outreach",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            businessId: prospect.id,
          }),
        }
      );

      const prepareText = await prepareResponse.text();

      if (!prepareText) {
        throw new Error(
          `Prepare Outreach returned an empty response. HTTP ${prepareResponse.status}`
        );
      }

      const prepareData = JSON.parse(prepareText);

      if (!prepareResponse.ok || !prepareData.success) {
        throw new Error(
          prepareData.error ||
            "Contact was saved, but outreach could not be prepared."
        );
      }

      setSuccessMessage(
        `Manual contact saved and outreach prepared for ${prospect.business_name}.`
      );

      await loadProspects();
    } catch (err) {
      console.error("SAVE MANUAL CONTACT ERROR:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to save manual contact."
      );
    } finally {
      setSavingManualId(null);
      setWorkingMessage("");
    }
  }

  // ==================================================
  // REGENERATE DRAFT
  // ==================================================

  async function prepareOutreach(
    prospect: Prospect
  ) {
    setPreparingId(
      prospect.id
    );

    setError("");

    setSuccessMessage("");

    setWorkingMessage(
      `Generating outreach for ${prospect.business_name}...`
    );

    try {
      const response =
        await fetch(
          "/api/prospects/prepare-outreach",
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
                }
              ),
          }
        );

      const text =
        await response.text();

      if (!text) {
        throw new Error(
          `Prepare Outreach returned an empty response. HTTP ${response.status}`
        );
      }

      const data =
        JSON.parse(
          text
        );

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
        `Outreach prepared for ${prospect.business_name}.`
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
      setPreparingId(
        null
      );

      setWorkingMessage(
        ""
      );
    }
  }

  // ==================================================
  // SEND EMAIL
  // ==================================================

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

    const savedEmail =
      normalizeEmail(
        prospect.contact_email
      );

    const enteredEmail =
      normalizeEmail(
        recipient
      );

    const recipientWasEdited =
      Boolean(
        enteredEmail &&
          enteredEmail !==
            savedEmail
      );

    const quality =
      prospect.contact_quality?.toUpperCase() ||
      null;

    const savedContactVerified =
      Boolean(
        prospect.contact_verified
      );

    const recipientVerified =
      !recipientWasEdited &&
      savedContactVerified;

    // ----------------------------------------------
    // Manual / changed recipient
    // ----------------------------------------------

    if (
      recipientWasEdited
    ) {
      const confirmed =
        window.confirm(
          `You changed the recipient email for ${prospect.business_name}.\n\n` +
            `New recipient: ${recipient}\n\n` +
            `This email has NOT been independently verified by NOCO AI Growth.\n\n` +
            `Send anyway?`
        );

      if (!confirmed) {
        return;
      }
    }

    // ----------------------------------------------
    // Grade F
    // ----------------------------------------------

    else if (
      quality === "F"
    ) {
      setError(
        "This prospect requires manual contact review. Enter a different recipient email before sending."
      );

      return;
    }

    // ----------------------------------------------
    // Grade D
    // ----------------------------------------------

    else if (
      quality === "D"
    ) {
      const confirmed =
        window.confirm(
          `CAUTION: Grade D contact.\n\n` +
            `${recipient} appears to be a general business inbox rather than a named decision-maker.\n\n` +
            `${
              recipientVerified
                ? "Mailbox: Verified"
                : "Mailbox: Unverified"
            }\n\n` +
            `Send anyway?`
        );

      if (!confirmed) {
        return;
      }
    }

    // ----------------------------------------------
    // Grade C
    // ----------------------------------------------

    else if (
      quality === "C"
    ) {
      const confirmed =
        window.confirm(
          `Grade C contact.\n\n` +
            `${recipient} is usable, but decision-making authority has not been confirmed.\n\n` +
            `${
              recipientVerified
                ? "Mailbox: Verified"
                : "Mailbox: Unverified"
            }\n\n` +
            `Send anyway?`
        );

      if (!confirmed) {
        return;
      }
    }

    // ----------------------------------------------
    // A/B unverified
    // ----------------------------------------------

    else if (
      (quality === "A" ||
        quality === "B") &&
      !recipientVerified
    ) {
      const confirmed =
        window.confirm(
          `${
            quality === "A"
              ? "Owner / executive contact"
              : "Decision-maker contact"
          }\n\n` +
            `Recipient: ${recipient}\n\n` +
            `The mailbox has not been independently verified.\n\n` +
            `Send anyway?`
        );

      if (!confirmed) {
        return;
      }
    }

    // ----------------------------------------------
    // Unscored
    // ----------------------------------------------

    else if (
      !quality
    ) {
      const confirmed =
        window.confirm(
          `This contact has not been scored.\n\n` +
            `Recipient: ${recipient}\n\n` +
            `Send anyway?`
        );

      if (!confirmed) {
        return;
      }
    }

    // ----------------------------------------------
    // Verified A/B
    // ----------------------------------------------

    else {
      const confirmed =
        window.confirm(
          `Approve outreach to ${recipient}?\n\n` +
            `Business: ${prospect.business_name}\n` +
            `Contact: ${quality} · ${contactQualityLabel(
              quality
            )}\n` +
            `${
              recipientVerified
                ? "Mailbox: Verified"
                : "Mailbox: Unverified"
            }\n\n` +
            `Send email now?`
        );

      if (!confirmed) {
        return;
      }
    }

    setSendingId(
      prospect.id
    );

    setError("");

    setSuccessMessage("");

    try {
      const response =
        await fetch(
          "/api/prospects/send-email",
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

                  to:
                    recipient,

                  subject:
                    prospect.outreach_subject,

                  message:
                    prospect.outreach_email,
                }
              ),
          }
        );

      const text =
        await response.text();

      if (!text) {
        throw new Error(
          `Send Email returned an empty response. HTTP ${response.status}`
        );
      }

      const data =
        JSON.parse(
          text
        );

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
      setSendingId(
        null
      );
    }
  }

  // ==================================================
  // RENDER
  // ==================================================

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-slate-800">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 md:flex-row md:items-center md:justify-between">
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
              Home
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
            Review audited prospects, confirm contact quality,
            inspect personalized outreach and approve each send.
          </p>
        </section>

        {/* METRICS */}

        <section className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Audited"
            value={
              outreachProspects.length
            }
          />

          <MetricCard
            label="Missing Email"
            value={
              missingEmailCount
            }
          />

          <MetricCard
            label="Manual Review"
            value={
              manualReviewCount
            }
          />

          <MetricCard
            label="Ready to Send"
            value={
              readyCount
            }
          />

          <MetricCard
            label="Sent"
            value={
              sentCount
            }
          />
        </section>

        {workingMessage && (
          <div className="mt-6 rounded-xl border border-blue-500/30 bg-blue-500/10 p-5 text-blue-200">
            {
              workingMessage
            }
          </div>
        )}

        {successMessage && (
          <div className="mt-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-emerald-300">
            ✓{" "}
            {
              successMessage
            }
          </div>
        )}

        {error && (
          <div className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-red-300">
            {
              error
            }
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-slate-400">
            Loading outreach queue...
          </div>
        ) : outreachProspects.length ===
          0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-12 text-center">
            <h3 className="text-xl font-semibold">
              No audited prospects in the queue
            </h3>

            <p className="mt-2 text-slate-400">
              Prepare prospects first, then return here to
              review outreach.
            </p>
          </div>
        ) : (
          <section className="mt-8 space-y-6">
            {outreachProspects.map(
              (
                prospect
              ) => {
                const sent =
                  prospect.outreach_status ===
                  "sent";

                const savedContact =
                  Boolean(
                    prospect.contact_email
                  );

                const manualReviewNeeded =
                  prospect.email_discovery_status ===
                    "manual_review" &&
                  !savedContact;

                const hasDraft =
                  Boolean(
                    savedContact &&
                      prospect.outreach_email &&
                      prospect.outreach_subject
                  );

                const actualRecipient =
                  emails[
                    prospect.id
                  ]?.trim() || "";

                const hasRecipient =
                  Boolean(
                    actualRecipient
                  );

                const recipientWasEdited =
                  Boolean(
                    actualRecipient &&
                      normalizeEmail(
                        actualRecipient
                      ) !==
                        normalizeEmail(
                          prospect.contact_email
                        )
                  );

                const isPipelineRunning =
                  pipelineId ===
                  prospect.id;

                const isDiscovering =
                  discoveringId ===
                  prospect.id;

                const isPreparing =
                  preparingId ===
                  prospect.id;

                const isSending =
                  sendingId ===
                  prospect.id;

                const isSavingManual =
                  savingManualId ===
                  prospect.id;

                return (
                  <article
                    key={
                      prospect.id
                    }
                    className="rounded-2xl border border-slate-800 bg-slate-900 p-7"
                  >
                    {/* BUSINESS */}

                    <div className="flex flex-col justify-between gap-6 lg:flex-row">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                          {prospect.city ||
                            "Northern Colorado"}
                        </p>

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
                            className="mt-2 inline-block text-sm text-slate-400 hover:text-blue-400"
                          >
                            {
                              prospect.website
                            }
                          </a>
                        )}

                        {prospect.top_opportunity && (
                          <p className="mt-3 text-sm text-slate-400">
                            Top opportunity:{" "}
                            <span className="text-slate-300">
                              {
                                prospect.top_opportunity
                              }
                            </span>
                          </p>
                        )}
                      </div>

                      <span
                        className={`h-fit rounded-full border px-4 py-2 text-sm font-semibold ${statusClasses(
                          prospect
                        )}`}
                      >
                        {
                          statusLabel(
                            prospect
                          )
                        }
                      </span>
                    </div>

                    {/* AUDIT */}

                    <div className="mt-7 rounded-xl border border-slate-800 bg-slate-950 p-6">
                      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                        Audit
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <span className="font-semibold text-emerald-300">
                          Completed
                        </span>

                        {prospect.research_confidence !=
                          null && (
                          <span className="text-sm text-slate-500">
                            Research confidence:{" "}
                            {Math.round(
                              prospect.research_confidence
                            )}
                            %
                          </span>
                        )}
                      </div>
                    </div>

                    {/* CONTACT */}

                    <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950 p-6">
                      <div className="flex flex-col justify-between gap-5 lg:flex-row">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-violet-400">
                            Contact
                          </p>

                          {savedContact ? (
                            <>
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full border px-3 py-1 text-sm font-bold ${contactQualityClasses(
                                    prospect.contact_quality
                                  )}`}
                                >
                                  {prospect.contact_quality ||
                                    "?"}
                                </span>

                                <span className="text-sm font-semibold text-slate-300">
                                  {contactQualityLabel(
                                    prospect.contact_quality
                                  )}
                                </span>

                                {prospect.contact_verified ? (
                                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
                                    Verified
                                  </span>
                                ) : (
                                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-300">
                                    Unverified
                                  </span>
                                )}
                              </div>

                              <h4 className="mt-4 text-xl font-bold">
                                {prospect.contact_name ||
                                  "Business Contact"}
                              </h4>

                              {prospect.contact_title && (
                                <p className="mt-1 text-sm text-slate-400">
                                  {
                                    prospect.contact_title
                                  }
                                </p>
                              )}

                              <p className="mt-3 text-emerald-400">
                                {
                                  prospect.contact_email
                                }
                              </p>

                              <div className="mt-3 text-xs text-slate-500">
                                Source:{" "}
                                {sourceLabel(
                                  prospect.contact_source
                                )}
                              </div>

                              {prospect.contact_quality_reason && (
                                <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
                                  {
                                    prospect.contact_quality_reason
                                  }
                                </p>
                              )}

                              {prospect.contact_linkedin && (
                                <a
                                  href={
                                    prospect.contact_linkedin
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mt-3 inline-block text-sm text-blue-400 hover:text-blue-300"
                                >
                                  View LinkedIn →
                                </a>
                              )}
                            </>
                          ) : manualReviewNeeded ? (
                            <>
                              <div className="mt-3 flex items-center gap-2">
                                <span className="rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1 text-sm font-bold text-red-300">
                                  F
                                </span>

                                <span className="text-sm font-semibold text-red-300">
                                  Manual Review
                                </span>
                              </div>

                              <h4 className="mt-4 text-lg font-semibold">
                                No usable automated contact
                              </h4>

                              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
                                Automated contact discovery did not
                                produce a usable recipient. You may
                                enter a manually researched address
                                below.
                              </p>
                            </>
                          ) : (
                            <>
                              <h4 className="mt-3 text-lg font-semibold">
                                No contact yet
                              </h4>

                              <p className="mt-2 text-sm text-slate-400">
                                Run contact discovery before preparing
                                outreach.
                              </p>
                            </>
                          )}
                        </div>

                        {!savedContact &&
                          !sent && (
                            <button
                              onClick={() =>
                                discoverEmail(
                                  prospect
                                )
                              }
                              disabled={
                                isDiscovering
                              }
                              className="h-fit rounded-lg border border-violet-500/50 px-4 py-2 font-semibold text-violet-300 hover:bg-violet-500/10 disabled:opacity-50"
                            >
                              {isDiscovering
                                ? "Searching..."
                                : "Find Contact"}
                            </button>
                          )}
                      </div>
                    </div>

                    {/* RECIPIENT */}

                    <div className="mt-6">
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
                        onChange={(
                          event
                        ) =>
                          setEmails(
                            (
                              current
                            ) => ({
                              ...current,

                              [prospect.id]:
                                event
                                  .target
                                  .value,
                            })
                          )
                        }
                        placeholder="owner@business.com"
                        className="mt-2 w-full max-w-xl rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-blue-500 disabled:opacity-60"
                      />

                      {recipientWasEdited && (
                        <p className="mt-2 text-sm text-amber-400">
                          ⚠ Manually changed recipient. This address
                          will be treated as unverified.
                        </p>
                      )}

                      {!sent &&
                        manualReviewNeeded &&
                        hasRecipient && (
                          <button
                            onClick={() =>
                              saveManualContact(
                                prospect
                              )
                            }
                            disabled={
                              isSavingManual
                            }
                            className="mt-4 rounded-lg bg-violet-600 px-5 py-3 font-semibold hover:bg-violet-500 disabled:opacity-50"
                          >
                            {isSavingManual
                              ? "Saving & Preparing..."
                              : "Save Contact & Prepare Outreach"}
                          </button>
                        )}
                    </div>

                    {/* DRAFT */}

                    {hasDraft && (
                      <>
                        <div className="mt-7">
                          <p className="text-sm font-semibold text-slate-400">
                            Subject
                          </p>

                          <div className="mt-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
                            {
                              prospect.outreach_subject
                            }
                          </div>
                        </div>

                        <div className="mt-6">
                          <p className="text-sm font-semibold text-slate-400">
                            Email Draft
                          </p>

                          <div className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-5 leading-7">
                            {
                              prospect.outreach_email
                            }
                          </div>
                        </div>
                      </>
                    )}

                    {/* ACTIONS */}

                    {!sent ? (
                      <div className="mt-7 flex flex-wrap gap-3">
                        {!savedContact &&
                          !manualReviewNeeded && (
                            <button
                              onClick={() =>
                                runPipeline(
                                  prospect
                                )
                              }
                              disabled={
                                isPipelineRunning
                              }
                              className="rounded-lg bg-blue-600 px-5 py-3 font-semibold hover:bg-blue-500 disabled:opacity-50"
                            >
                              {isPipelineRunning
                                ? "Preparing..."
                                : "Prepare Prospect"}
                            </button>
                          )}

                        {hasDraft &&
                          hasRecipient && (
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
                            className="rounded-lg border border-slate-700 px-5 py-3 font-semibold hover:bg-slate-800 disabled:opacity-50"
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

function MetricCard({
  label,
  value,
}: {
  label: string;

  value: number;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <p className="text-sm text-slate-400">
        {
          label
        }
      </p>

      <p className="mt-2 text-4xl font-bold">
        {
          value
        }
      </p>
    </div>
  );
}