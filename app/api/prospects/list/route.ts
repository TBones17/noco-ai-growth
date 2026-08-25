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
      .select(
  "id, name, website, city, state, industry, status, created_at, next_follow_up_at, last_contacted_at, notes"
)
      .order("created_at", {
        ascending: false,
      });

    if (businessesError) {
      throw new Error(
        businessesError.message
      );
    }

    const {
      data: audits,
      error: auditsError,
    } = await supabase
      .from("audits")
      .select(
        "id, business_id, research_confidence, recommended_solution, created_at"
      )
      .order("created_at", {
        ascending: false,
      });

    if (auditsError) {
      throw new Error(
        auditsError.message
      );
    }

    const {
      data: opportunities,
      error: opportunitiesError,
    } = await supabase
      .from("opportunities")
      .select(
        "id, audit_id, title, priority_score"
      )
      .order("priority_score", {
        ascending: false,
      });

    if (opportunitiesError) {
      throw new Error(
        opportunitiesError.message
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

    return NextResponse.json({
      success: true,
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
      { status: 500 }
    );
  }
}