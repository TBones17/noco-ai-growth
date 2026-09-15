import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function GET() {
  try {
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

    // ==================================================
    // 1. LOAD BUSINESSES
    // ==================================================

    const {
      data: businesses,
      error: businessesError,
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
        created_at,
        updated_at,
        next_follow_up_at,
        last_contacted_at,
        notes,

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

        follow_up_count,
        follow_up_email,
        follow_up_generated_at,
        replied_at,

        do_not_contact
      `)
      .order("created_at", {
        ascending: false,
      });

    if (businessesError) {
      throw new Error(
        `Unable to load businesses: ${businessesError.message}`
      );
    }

    // ==================================================
    // 2. LOAD AUDITS
    // ==================================================

    const {
      data: audits,
      error: auditsError,
    } = await supabase
      .from("audits")
      .select(`
        id,
        business_id,
        research_confidence,
        executive_summary,
        recommended_solution,
        raw_audit,
        created_at
      `)
      .order("created_at", {
        ascending: false,
      });

    if (auditsError) {
      throw new Error(
        `Unable to load audits: ${auditsError.message}`
      );
    }

    // ==================================================
    // 3. LOAD OPPORTUNITIES
    // ==================================================

    const {
      data: opportunities,
      error: opportunitiesError,
    } = await supabase
      .from("opportunities")
      .select(`
        id,
        audit_id,
        title,
        priority_score,
        evidence_score,
        impact_score,
        ease_score,
        created_at
      `)
      .order("priority_score", {
        ascending: false,
      });

    if (opportunitiesError) {
      throw new Error(
        `Unable to load opportunities: ${opportunitiesError.message}`
      );
    }

    // ==================================================
    // 4. BUILD PROSPECTS
    // ==================================================

    const prospects =
      (businesses || []).map(
        (business) => {
          const latestAudit =
            (audits || []).find(
              (audit) =>
                audit.business_id ===
                business.id
            ) || null;

          const topOpportunity =
            latestAudit
              ? (opportunities || []).find(
                  (opportunity) =>
                    opportunity.audit_id ===
                    latestAudit.id
                ) || null
              : null;

          const hasUsableContact =
            Boolean(
              business.contact_email
            );

          const hasDraft =
            Boolean(
              business.outreach_subject &&
                business.outreach_email
            );

          // ------------------------------------------------
          // SENT STATUS SAFETY
          // ------------------------------------------------
          //
          // outreach_sent_at is definitive evidence that
          // the send completed.
          //
          // This protects the UI if outreach_status is ever
          // stale, missing, or overwritten unexpectedly.
          // ------------------------------------------------

          const wasSent =
            business.outreach_status ===
              "sent" ||
            Boolean(
              business.outreach_sent_at
            );

          const effectiveOutreachStatus =
            wasSent
              ? "sent"
              : hasUsableContact &&
                hasDraft
              ? business.outreach_status ||
                "draft_ready"
              : null;

          return {
            id:
              business.id,

            business_name:
              business.name,

            website:
              business.website,

            city:
              business.city,

            state:
              business.state,

            industry:
              business.industry,

            status:
              business.status,

            audit_status:
              latestAudit
                ? "completed"
                : "not_completed",

            audit_id:
              latestAudit?.id || null,

            top_opportunity:
              topOpportunity?.title ||
              null,

            research_confidence:
              latestAudit?.research_confidence ??
              null,

            contact_email:
              business.contact_email,

            contact_name:
              business.contact_name,

            contact_title:
              business.contact_title,

            contact_linkedin:
              business.contact_linkedin,

            contact_quality:
              business.contact_quality,

            contact_quality_reason:
              business.contact_quality_reason,

            contact_verified:
              business.contact_verified,

            contact_source:
              business.contact_source,

            email_discovery_status:
              business.email_discovery_status,

            email_discovery_checked_at:
              business.email_discovery_checked_at,

            outreach_status:
              effectiveOutreachStatus,

            outreach_subject:
              hasUsableContact
                ? business.outreach_subject
                : null,

            outreach_email:
              hasUsableContact
                ? business.outreach_email
                : null,

            outreach_generated_at:
              hasUsableContact
                ? business.outreach_generated_at
                : null,

            outreach_sent_at:
              business.outreach_sent_at,

            next_follow_up_at:
              business.next_follow_up_at,

            last_contacted_at:
              business.last_contacted_at,

            follow_up_count:
              business.follow_up_count || 0,

            follow_up_email:
              business.follow_up_email,

            follow_up_generated_at:
              business.follow_up_generated_at,

            replied_at:
              business.replied_at,

            notes:
              business.notes,

            do_not_contact:
              business.do_not_contact,

            created_at:
              business.created_at,

            updated_at:
              business.updated_at,
          };
        }
      );

    // ==================================================
    // 5. SUMMARY COUNTS
    // ==================================================

    const totalProspects =
      prospects.length;

    const auditedCount =
      prospects.filter(
        (prospect) =>
          prospect.audit_status ===
          "completed"
      ).length;

    const contactedCount =
      prospects.filter(
        (prospect) =>
          prospect.status ===
            "contacted" ||
          prospect.outreach_status ===
            "sent"
      ).length;

    const missingEmailCount =
      prospects.filter(
        (prospect) =>
          prospect.audit_status ===
            "completed" &&
          !prospect.contact_email &&
          !prospect.do_not_contact
      ).length;

    const emailFoundCount =
      prospects.filter(
        (prospect) =>
          Boolean(
            prospect.contact_email
          )
      ).length;

    const outreachReadyCount =
      prospects.filter(
        (prospect) =>
          Boolean(
            prospect.contact_email &&
              prospect.outreach_email &&
              prospect.outreach_subject
          ) &&
          prospect.outreach_status !==
            "sent" &&
          !prospect.do_not_contact
      ).length;

    const outreachSentCount =
      prospects.filter(
        (prospect) =>
          prospect.outreach_status ===
          "sent"
      ).length;

    const discoveryNotFoundCount =
      prospects.filter(
        (prospect) =>
          prospect.email_discovery_status ===
          "not_found"
      ).length;

    const manualReviewCount =
      prospects.filter(
        (prospect) =>
          prospect.email_discovery_status ===
          "manual_review"
      ).length;

    const now =
      Date.now();

    const followUpsDueCount =
      prospects.filter(
        (prospect) => {
          if (
            prospect.outreach_status !==
              "sent" ||
            prospect.replied_at ||
            !prospect.next_follow_up_at ||
            prospect.do_not_contact
          ) {
            return false;
          }

          return (
            new Date(
              prospect.next_follow_up_at
            ).getTime() <= now
          );
        }
      ).length;

    const repliedCount =
      prospects.filter(
        (prospect) =>
          Boolean(
            prospect.replied_at
          )
      ).length;

    // ==================================================
    // 6. RETURN
    // ==================================================

    return NextResponse.json({
      success: true,

      count:
        totalProspects,

      summary: {
        totalProspects,
        auditedCount,
        contactedCount,
        missingEmailCount,
        emailFoundCount,
        outreachReadyCount,
        outreachSentCount,
        discoveryNotFoundCount,
        manualReviewCount,
        followUpsDueCount,
        repliedCount,
      },

      prospects,
    });
  } catch (error) {
    console.error(
      "PROSPECT LIST ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        error:
          error instanceof Error
            ? error.message
            : "Unable to load prospects.",
      },
      {
        status: 500,
      }
    );
  }
}