import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const { businessId } = body;

    if (!businessId) {
      return NextResponse.json(
        {
          success: false,
          error: "businessId is required.",
        },
        {
          status: 400,
        }
      );
    }

    const origin =
      new URL(request.url).origin;

    // --------------------------------------------------
    // STEP 1 — DISCOVER CONTACT
    // --------------------------------------------------

    console.log(
      "PIPELINE START:",
      businessId
    );

    console.log(
      "PIPELINE STEP 1: CONTACT DISCOVERY"
    );

    const discoveryResponse =
      await fetch(
        `${origin}/api/prospects/discover-email`,
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",

            // Forward browser cookies so internal routes
            // continue to work with authenticated sessions.
            cookie:
              request.headers.get(
                "cookie"
              ) || "",
          },

          body:
            JSON.stringify({
              businessId,
            }),

          cache: "no-store",
        }
      );

    const discoveryText =
      await discoveryResponse.text();

    let discoveryData:
      any = null;

    try {
      discoveryData =
        JSON.parse(
          discoveryText
        );
    } catch {
      console.error(
        "PIPELINE DISCOVERY INVALID RESPONSE:",
        discoveryText
      );

      throw new Error(
        `Contact discovery returned invalid JSON. HTTP ${discoveryResponse.status}`
      );
    }

    if (
      !discoveryResponse.ok ||
      !discoveryData.success
    ) {
      throw new Error(
        discoveryData.error ||
          `Contact discovery failed. HTTP ${discoveryResponse.status}`
      );
    }

    console.log(
      "PIPELINE CONTACT DISCOVERY RESULT:",
      discoveryData.found
        ? "CONTACT FOUND"
        : "NO CONTACT FOUND"
    );

    // --------------------------------------------------
    // STEP 2 — PREPARE OUTREACH
    // --------------------------------------------------
    //
    // We still generate outreach even if no verified
    // contact was found. That lets you manually enter
    // an email later without waiting on AI generation.
    // --------------------------------------------------

    console.log(
      "PIPELINE STEP 2: PREPARE OUTREACH"
    );

    const outreachResponse =
      await fetch(
        `${origin}/api/prospects/prepare-outreach`,
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",

            cookie:
              request.headers.get(
                "cookie"
              ) || "",
          },

          body:
            JSON.stringify({
              businessId,
            }),

          cache: "no-store",
        }
      );

    const outreachText =
      await outreachResponse.text();

    let outreachData:
      any = null;

    try {
      outreachData =
        JSON.parse(
          outreachText
        );
    } catch {
      console.error(
        "PIPELINE OUTREACH INVALID RESPONSE:",
        outreachText
      );

      throw new Error(
        `Prepare Outreach returned invalid JSON. HTTP ${outreachResponse.status}`
      );
    }

    if (
      !outreachResponse.ok ||
      !outreachData.success
    ) {
      throw new Error(
        outreachData.error ||
          `Prepare Outreach failed. HTTP ${outreachResponse.status}`
      );
    }

    console.log(
      "PIPELINE OUTREACH COMPLETE"
    );

    // --------------------------------------------------
    // STEP 3 — RETURN PIPELINE RESULT
    // --------------------------------------------------

    const contactFound =
      Boolean(
        discoveryData.found
      );

    const contactEmail =
      discoveryData.contact
        ?.email || null;

    const contactName =
      discoveryData.contact
        ?.name || null;

    const contactTitle =
      discoveryData.contact
        ?.title || null;

    const readyToSend =
      Boolean(
        contactFound &&
          contactEmail &&
          outreachData.prospect
            ?.outreach_email &&
          outreachData.prospect
            ?.outreach_subject
      );

    let pipelineStatus:
      | "ready_to_send"
      | "manual_review"
      | "draft_ready";

    if (readyToSend) {
      pipelineStatus =
        "ready_to_send";
    } else if (!contactFound) {
      pipelineStatus =
        "manual_review";
    } else {
      pipelineStatus =
        "draft_ready";
    }

    console.log(
      "PIPELINE COMPLETE:",
      pipelineStatus
    );

    return NextResponse.json({
      success: true,

      pipelineStatus,

      readyToSend,

      contact: {
        found:
          contactFound,

        email:
          contactEmail,

        name:
          contactName,

        title:
          contactTitle,

        source:
          discoveryData.source ||
          null,

        message:
          discoveryData.message ||
          null,
      },

      outreach: {
        subject:
          outreachData.prospect
            ?.outreach_subject ||
          null,

        email:
          outreachData.prospect
            ?.outreach_email ||
          null,

        generatedAt:
          outreachData.prospect
            ?.outreach_generated_at ||
          null,
      },

      prospect:
        outreachData.prospect ||
        null,
    });
  } catch (error) {
    console.error(
      "PIPELINE ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        error:
          error instanceof Error
            ? error.message
            : "Unable to run prospect pipeline.",
      },
      {
        status: 500,
      }
    );
  }
}