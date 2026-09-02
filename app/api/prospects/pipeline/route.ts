import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

type InternalApiResult = {
  response: Response;
  data: any;
};

type PipelineStatus =
  | "suppressed"
  | "already_sent"
  | "manual_review"
  | "ready_to_send"
  | "draft_ready";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { businessId, forceRefresh = false } = body;

    if (!businessId) {
      return NextResponse.json(
        {
          success: false,
          error: "businessId is required.",
        },
        { status: 400 }
      );
    }

    // ==================================================
    // ENVIRONMENT
    // ==================================================

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error(
        "Supabase environment variables are missing."
      );
    }

    const supabase = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const origin =
      new URL(request.url).origin;

    const cookie =
      request.headers.get("cookie") || "";

    console.log(
      "===================================="
    );
    console.log(
      "PIPELINE START:",
      businessId
    );

    // ==================================================
    // STEP 1 — LOAD BUSINESS
    // ==================================================

    const {
      data: business,
      error: businessError,
    } = await supabase
      .from("businesses")
      .select(`
        id,
        name,
        website,
        city,
        state,
        industry,
        status,

        contact_email,
        contact_name,
        contact_title,
        contact_linkedin,

        contact_quality,
        contact_quality_reason,
        contact_source,
        contact_verified,

        email_discovery_status,
        email_discovery_checked_at,

        outreach_status,
        outreach_subject,
        outreach_email,
        outreach_generated_at,
        outreach_sent_at,

        do_not_contact
      `)
      .eq("id", businessId)
      .maybeSingle();

    if (businessError) {
      throw new Error(
        `Unable to load business: ${businessError.message}`
      );
    }

    if (!business) {
      return NextResponse.json(
        {
          success: false,
          error: "Business not found.",
        },
        { status: 404 }
      );
    }

    const businessName =
      business.name || "Prospect";

    console.log(
      "PIPELINE BUSINESS:",
      businessName
    );

    // ==================================================
    // STEP 2 — SUPPRESSION / ALREADY SENT
    // ==================================================

    if (business.do_not_contact) {
      return NextResponse.json({
        success: true,

        businessId,
        businessName,

        pipelineStatus:
          "suppressed" as PipelineStatus,

        readyToSend: false,

        message:
          `${businessName} is marked Do Not Contact.`,
      });
    }

    if (
      business.outreach_status === "sent"
    ) {
      return NextResponse.json({
        success: true,

        businessId,
        businessName,

        pipelineStatus:
          "already_sent" as PipelineStatus,

        readyToSend: false,

        message:
          `${businessName} has already been contacted.`,

        contact: {
          found: Boolean(
            business.contact_email
          ),

          email:
            business.contact_email,

          name:
            business.contact_name,

          title:
            business.contact_title,

          linkedin:
            business.contact_linkedin,

          quality:
            business.contact_quality,

          qualityReason:
            business.contact_quality_reason,

          source:
            business.contact_source,

          verified:
            Boolean(
              business.contact_verified
            ),
        },

        outreach: {
          subject:
            business.outreach_subject,

          email:
            business.outreach_email,

          generatedAt:
            business.outreach_generated_at,

          sentAt:
            business.outreach_sent_at,
        },
      });
    }

    // ==================================================
    // STEP 3 — CHECK FOR EXISTING AUDIT
    // ==================================================

    console.log(
      "PIPELINE STEP 1: CHECK AUDIT"
    );

    const {
      data: existingAudit,
      error: auditLookupError,
    } = await supabase
      .from("audits")
      .select(`
        id,
        business_id,
        research_confidence,
        executive_summary,
        recommended_solution,
        created_at
      `)
      .eq(
        "business_id",
        businessId
      )
      .order(
        "created_at",
        {
          ascending: false,
        }
      )
      .limit(1)
      .maybeSingle();

    if (auditLookupError) {
      throw new Error(
        `Unable to check existing audit: ${auditLookupError.message}`
      );
    }

    let auditId =
      existingAudit?.id || null;

    let auditCreated =
      false;

    // ==================================================
    // STEP 4 — RUN AUDIT IF MISSING
    // ==================================================

    if (!existingAudit) {
      console.log(
        "NO EXISTING AUDIT — RUNNING AUDIT"
      );

      if (
        !business.name ||
        !business.website ||
        !business.city ||
        !business.industry
      ) {
        return NextResponse.json(
          {
            success: false,

            businessId,
            businessName,

            error:
              "This prospect is missing business name, website, city, or industry and cannot be audited automatically.",
          },
          {
            status: 400,
          }
        );
      }

      const auditCall =
        await callInternalApi(
          `${origin}/api/audit`,
          cookie,
          {
            businessName:
              business.name,

            website:
              business.website,

            city:
              business.city,

            industry:
              business.industry,
          }
        );

      const auditData =
        auditCall.data;

      if (
        !auditCall.response.ok ||
        !auditData?.success
      ) {
        throw new Error(
          auditData?.error ||
            `Automatic audit failed. HTTP ${auditCall.response.status}`
        );
      }

      if (!auditData.databaseSaved) {
        throw new Error(
          "The audit completed, but it could not be saved to Supabase. The pipeline stopped before contact discovery."
        );
      }

      if (!auditData.auditId) {
        throw new Error(
          "The audit completed but no saved audit ID was returned."
        );
      }

      if (
        auditData.businessId &&
        auditData.businessId !==
          businessId
      ) {
        throw new Error(
          `Audit saved against a different business ID (${auditData.businessId}). Pipeline stopped to prevent mismatched prospect data.`
        );
      }

      auditId =
        auditData.auditId;

      auditCreated =
        true;

      console.log(
        "AUTOMATIC AUDIT COMPLETE:",
        auditId
      );
    } else {
      console.log(
        "EXISTING AUDIT FOUND:",
        existingAudit.id
      );
    }

    // ==================================================
    // STEP 5 — CONTACT DISCOVERY
    // ==================================================

    console.log(
      "PIPELINE STEP 2: CONTACT DISCOVERY"
    );

    const hadContactInitially =
      Boolean(
        business.contact_email
      );

    let discoveryData: any;

    // ----------------------------------------------
    // Reuse existing contact
    // ----------------------------------------------

    if (forceRefresh) {
      console.log(
        "FORCE REFRESH — RUNNING CONTACT DISCOVERY"
      );

      const discoveryCall =
        await callInternalApi(
          `${origin}/api/prospects/discover-email`,
          cookie,
          {
            businessId,
            forceRefresh: true,
          }
        );

      discoveryData =
        discoveryCall.data;

      if (
        !discoveryCall.response.ok ||
        !discoveryData?.success
      ) {
        throw new Error(
          discoveryData?.error ||
            `Contact discovery failed. HTTP ${discoveryCall.response.status}`
        );
      }

      // Some discovery implementations intentionally reuse a
      // saved contact. Preserve that valid contact instead of
      // downgrading the prospect to manual review.
      if (
        !discoveryData?.found &&
        business.contact_email
      ) {
        discoveryData = {
          success: true,
          found: true,
          cached: true,
          source:
            business.contact_source ||
            "saved",
          contact: {
            email:
              business.contact_email,
            name:
              business.contact_name,
            title:
              business.contact_title,
            linkedin:
              business.contact_linkedin,
            quality:
              business.contact_quality,
            qualityReason:
              business.contact_quality_reason,
            verified:
              Boolean(
                business.contact_verified
              ),
          },
          message:
            "Saved contact preserved after refresh attempt.",
        };
      }
    }

    else if (business.contact_email) {
      console.log(
        "CONTACT ALREADY SAVED — SKIPPING DISCOVERY"
      );

      discoveryData = {
        success: true,
        found: true,
        cached: true,

        source:
          business.contact_source ||
          "saved",

        contact: {
          email:
            business.contact_email,

          name:
            business.contact_name,

          title:
            business.contact_title,

          linkedin:
            business.contact_linkedin,

          quality:
            business.contact_quality,

          qualityReason:
            business.contact_quality_reason,

          verified:
            Boolean(
              business.contact_verified
            ),
        },

        message:
          "Saved contact reused.",
      };
    }

    // ----------------------------------------------
    // Do not repeatedly burn discovery credits
    // ----------------------------------------------

    else if (
      business.email_discovery_status ===
        "manual_review" ||
      business.email_discovery_status ===
        "not_found"
    ) {
      console.log(
        "CONTACT SEARCH PREVIOUSLY EXHAUSTED — MANUAL REVIEW"
      );

      discoveryData = {
        success: true,
        found: false,
        cached: true,

        source:
          business.email_discovery_status,

        contact: null,

        message:
          "Previous automated contact discovery did not find a usable contact.",
      };
    }

    // ----------------------------------------------
    // Fresh contact discovery
    // ----------------------------------------------

    else {
      const discoveryCall =
        await callInternalApi(
          `${origin}/api/prospects/discover-email`,
          cookie,
          {
            businessId,
          }
        );

      discoveryData =
        discoveryCall.data;

      if (
        !discoveryCall.response.ok ||
        !discoveryData?.success
      ) {
        throw new Error(
          discoveryData?.error ||
            `Contact discovery failed. HTTP ${discoveryCall.response.status}`
        );
      }

      console.log(
        "CONTACT DISCOVERY RESULT:",
        discoveryData?.found
          ? "CONTACT FOUND"
          : "NO CONTACT FOUND"
      );
    }

    const contactFound =
      Boolean(
        discoveryData?.found &&
        discoveryData?.contact?.email
      );

    // ==================================================
    // STEP 6 — STOP PIPELINE IF NO CONTACT
    // ==================================================

    if (!contactFound) {
      const now =
        new Date().toISOString();

      const {
        error: manualReviewError,
      } = await supabase
        .from("businesses")
        .update({
          email_discovery_status:
            "manual_review",

          email_discovery_checked_at:
            now,

          updated_at:
            now,
        })
        .eq(
          "id",
          businessId
        );

      if (manualReviewError) {
        console.error(
          "MANUAL REVIEW STATUS UPDATE FAILED:",
          manualReviewError
        );
      }

      console.log(
        "PIPELINE STOPPED — NO CONTACT FOUND"
      );

      console.log(
        "===================================="
      );

      return NextResponse.json({
        success: true,

        businessId,
        businessName,

        pipelineStatus:
          "manual_review" as PipelineStatus,

        readyToSend: false,

        message:
          `${businessName}: audit complete, but no usable contact was found. Manual review required.`,

        audit: {
          id:
            auditId,

          completed:
            Boolean(auditId),

          created:
            auditCreated,

          reused:
            !auditCreated,
        },

        contact: {
          found: false,

          email: null,
          name: null,
          title: null,
          linkedin: null,

          quality: "F",

          qualityReason:
            "No usable contact email was found automatically.",

          source:
            discoveryData?.source ||
            "none",

          verified: false,

          message:
            discoveryData?.message ||
            "No usable contact found.",
        },

        outreach: {
          generated: false,

          subject: null,
          email: null,
          generatedAt: null,

          reused: false,
        },
      });
    }

    // ==================================================
    // STEP 7 — REFRESH BUSINESS AFTER CONTACT DISCOVERY
    // ==================================================

    const {
      data: refreshedBusiness,
      error: refreshedError,
    } = await supabase
      .from("businesses")
      .select(`
        id,
        name,

        contact_email,
        contact_name,
        contact_title,
        contact_linkedin,

        contact_quality,
        contact_quality_reason,
        contact_source,
        contact_verified,

        outreach_status,
        outreach_subject,
        outreach_email,
        outreach_generated_at,
        outreach_sent_at
      `)
      .eq(
        "id",
        businessId
      )
      .maybeSingle();

    if (refreshedError) {
      throw new Error(
        `Unable to refresh prospect state: ${refreshedError.message}`
      );
    }

    if (!refreshedBusiness) {
      throw new Error(
        "Prospect disappeared while pipeline was running."
      );
    }

    // ==================================================
    // STEP 8 — CHECK WHETHER DRAFT EXISTS
    // ==================================================

    const hasExistingDraft =
      Boolean(
        refreshedBusiness.outreach_subject &&
        refreshedBusiness.outreach_email
      );

    const contactWasNewlyFound =
      !hadContactInitially &&
      Boolean(
        refreshedBusiness.contact_email
      );

    const shouldGenerateOutreach =
      Boolean(forceRefresh) ||
      !hasExistingDraft ||
      contactWasNewlyFound;

    let outreachData: any;

    // ==================================================
    // STEP 9 — GENERATE OUTREACH
    // ==================================================

    if (shouldGenerateOutreach) {
      console.log(
        forceRefresh
          ? "FORCE REFRESH — REGENERATING OUTREACH"
          : contactWasNewlyFound &&
            hasExistingDraft
          ? "NEW CONTACT FOUND — REGENERATING PERSONALIZED OUTREACH"
          : "GENERATING OUTREACH"
      );

      const outreachCall =
        await callInternalApi(
          `${origin}/api/prospects/prepare-outreach`,
          cookie,
          {
            businessId,
          }
        );

      outreachData =
        outreachCall.data;

      if (
        !outreachCall.response.ok ||
        !outreachData?.success
      ) {
        throw new Error(
          outreachData?.error ||
            `Prepare Outreach failed. HTTP ${outreachCall.response.status}`
        );
      }

      console.log(
        "OUTREACH GENERATION COMPLETE"
      );
    } else {
      console.log(
        "EXISTING OUTREACH DRAFT FOUND — SKIPPING GENERATION"
      );

      outreachData = {
        success: true,

        prospect: {
          ...refreshedBusiness,
        },

        cached: true,
      };
    }

    // ==================================================
    // STEP 10 — FINAL REFRESH
    // ==================================================

    const {
      data: finalBusiness,
      error: finalBusinessError,
    } = await supabase
      .from("businesses")
      .select(`
        id,
        name,

        contact_email,
        contact_name,
        contact_title,
        contact_linkedin,

        contact_quality,
        contact_quality_reason,
        contact_source,
        contact_verified,

        email_discovery_status,

        outreach_status,
        outreach_subject,
        outreach_email,
        outreach_generated_at,
        outreach_sent_at
      `)
      .eq(
        "id",
        businessId
      )
      .maybeSingle();

    if (finalBusinessError) {
      throw new Error(
        `Unable to load final prospect state: ${finalBusinessError.message}`
      );
    }

    if (!finalBusiness) {
      throw new Error(
        "Unable to load final prospect state."
      );
    }

    const finalContactEmail =
      finalBusiness.contact_email ||
      discoveryData?.contact?.email ||
      null;

    const finalContactName =
      finalBusiness.contact_name ||
      discoveryData?.contact?.name ||
      null;

    const finalContactTitle =
      finalBusiness.contact_title ||
      discoveryData?.contact?.title ||
      null;

    const finalContactLinkedin =
      finalBusiness.contact_linkedin ||
      discoveryData?.contact?.linkedin ||
      null;

    const finalSubject =
      finalBusiness.outreach_subject ||
      null;

    const finalEmail =
      finalBusiness.outreach_email ||
      null;

    const finalGeneratedAt =
      finalBusiness.outreach_generated_at ||
      null;

    const readyToSend =
      Boolean(
        finalContactEmail &&
        finalSubject &&
        finalEmail
      );

    const pipelineStatus:
      PipelineStatus =
      readyToSend
        ? "ready_to_send"
        : "draft_ready";

    console.log(
      "PIPELINE COMPLETE:",
      pipelineStatus
    );

    console.log(
      "===================================="
    );

    // ==================================================
    // RESPONSE
    // ==================================================

    return NextResponse.json({
      success: true,

      businessId,

      forceRefresh:
        Boolean(forceRefresh),

      businessName:
        finalBusiness.name ||
        businessName,

      pipelineStatus,

      readyToSend,

      message:
        readyToSend
          ? `${businessName}: audit, contact, and outreach draft are ready for review.`
          : `${businessName}: outreach draft prepared, but it is not ready to send yet.`,

      audit: {
        id:
          auditId,

        completed:
          Boolean(auditId),

        created:
          auditCreated,

        reused:
          !auditCreated,
      },

      contact: {
        found:
          Boolean(
            finalContactEmail
          ),

        email:
          finalContactEmail,

        name:
          finalContactName,

        title:
          finalContactTitle,

        linkedin:
          finalContactLinkedin,

        quality:
          finalBusiness.contact_quality ||
          discoveryData?.contact?.quality ||
          null,

        qualityReason:
          finalBusiness.contact_quality_reason ||
          discoveryData?.contact
            ?.qualityReason ||
          null,

        source:
          finalBusiness.contact_source ||
          discoveryData?.source ||
          null,

        verified:
          Boolean(
            finalBusiness.contact_verified ||
            discoveryData?.contact?.verified
          ),

        message:
          discoveryData?.message ||
          null,
      },

      outreach: {
        generated:
          Boolean(
            finalSubject &&
            finalEmail
          ),

        subject:
          finalSubject,

        email:
          finalEmail,

        generatedAt:
          finalGeneratedAt,

        reused:
          !shouldGenerateOutreach,
      },

      prospect:
        finalBusiness,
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

// ==================================================
// INTERNAL API HELPER
// ==================================================

async function callInternalApi(
  url: string,
  cookie: string,
  body: Record<string, unknown>
): Promise<InternalApiResult> {
  const headers:
    Record<string, string> = {
    "Content-Type":
      "application/json",
  };

  if (cookie) {
    headers.Cookie =
      cookie;
  }

  const response =
    await fetch(
      url,
      {
        method: "POST",

        headers,

        body:
          JSON.stringify(body),

        cache:
          "no-store",
      }
    );

  const text =
    await response.text();

  if (!text) {
    throw new Error(
      `Internal API returned an empty response. HTTP ${response.status}`
    );
  }

  let data: any;

  try {
    data =
      JSON.parse(text);
  } catch {
    console.error(
      "INVALID INTERNAL API RESPONSE:",
      text
    );

    throw new Error(
      `Internal API returned invalid JSON. HTTP ${response.status}`
    );
  }

  return {
    response,
    data,
  };
}