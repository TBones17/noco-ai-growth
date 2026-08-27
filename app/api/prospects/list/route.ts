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

        email_discovery_status,
        email_discovery_checked_at,

        outreach_status,
        outreach_subject,
        outreach_email,
        outreach_generated_at,
        outreach_sent_at,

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

          return {
            ...business,
            latestAudit,
            topOpportunity,
          };
        }
      );

    const totalProspects =
      prospects.length;

    const auditedCount =
      prospects.filter(
        (prospect) =>
          Boolean(
            prospect.latestAudit
          )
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
          Boolean(
            prospect.latestAudit
          ) &&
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
            prospect.outreach_email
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