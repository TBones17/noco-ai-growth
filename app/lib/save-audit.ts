import { supabaseAdmin } from "./supabase-admin";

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
};

type Audit = {
  research_confidence: number;
  executive_summary: string;
  opportunities: Opportunity[];
  recommended_first_implementation: {
    title: string;
  };
};

function priorityScore(opportunity: Opportunity) {
  return Math.round(
    opportunity.evidence_score * 0.35 +
      opportunity.impact_score * 0.4 +
      opportunity.ease_score * 0.25
  );
}

export async function saveAudit({
  businessName,
  website,
  city,
  industry,
  audit,
}: {
  businessName: string;
  website: string;
  city: string;
  industry: string;
  audit: Audit;
}) {
  // Find existing business by website.
  const { data: existingBusiness, error: lookupError } =
    await supabaseAdmin
      .from("businesses")
      .select("id")
      .eq("website", website)
      .maybeSingle();

  if (lookupError) {
    throw new Error(
      `Business lookup failed: ${lookupError.message}`
    );
  }

  let businessId = existingBusiness?.id;

  // Create business if it doesn't exist.
  if (!businessId) {
    const { data: business, error: businessError } =
      await supabaseAdmin
        .from("businesses")
        .insert({
          name: businessName,
          website,
          city,
          state: "Colorado",
          industry,
          status: "prospect",
        })
        .select("id")
        .single();

    if (businessError) {
      throw new Error(
        `Business insert failed: ${businessError.message}`
      );
    }

    businessId = business.id;
  }

  // Save the audit.
  const { data: savedAudit, error: auditError } =
    await supabaseAdmin
      .from("audits")
      .insert({
        business_id: businessId,
        research_confidence: audit.research_confidence,
        executive_summary: audit.executive_summary,
        recommended_solution:
          audit.recommended_first_implementation.title,
        raw_audit: audit,
      })
      .select("id")
      .single();

  if (auditError) {
    throw new Error(
      `Audit insert failed: ${auditError.message}`
    );
  }

  // Save each opportunity.
  const opportunities = audit.opportunities.map(
    (opportunity) => ({
      audit_id: savedAudit.id,
      title: opportunity.title,
      observation: opportunity.observation,
      evidence: opportunity.evidence,
      evidence_level: opportunity.evidence_level,
      recommendation: opportunity.recommendation,
      ai_required: opportunity.ai_required,
      evidence_score: opportunity.evidence_score,
      impact_score: opportunity.impact_score,
      ease_score: opportunity.ease_score,
      priority_score: priorityScore(opportunity),
    })
  );

  if (opportunities.length > 0) {
    const { error: opportunityError } =
      await supabaseAdmin
        .from("opportunities")
        .insert(opportunities);

    if (opportunityError) {
      throw new Error(
        `Opportunity insert failed: ${opportunityError.message}`
      );
    }
  }

  return {
    businessId,
    auditId: savedAudit.id,
  };
}