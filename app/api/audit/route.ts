import OpenAI from "openai";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function calculatePriorityScore(opportunity: {
  evidence_score: number;
  impact_score: number;
  ease_score: number;
}) {
  return Math.round(
    opportunity.evidence_score * 0.35 +
      opportunity.impact_score * 0.4 +
      opportunity.ease_score * 0.25
  );
}

export async function POST(request: Request) {
  console.log(">>> /api/audit POST HIT <<<");
  
  try {
    // --------------------------------------------------
    // 1. READ REQUEST
    // --------------------------------------------------

    const body = await request.json();

    const {
      businessName,
      website,
      city,
      industry,
    } = body;

    if (!businessName || !website || !city || !industry) {
      return NextResponse.json(
        {
          success: false,
          error: "Missing required business information.",
        },
        {
          status: 400,
        }
      );
    }

    console.log("STARTING AUDIT:", businessName);

    // --------------------------------------------------
    // 2. OPENAI RESEARCH PROMPT
    // --------------------------------------------------

    const prompt = `
You are the research and business-analysis engine for NOCO AI Growth.

Research this specific local business using web search.

BUSINESS
Name: ${businessName}
Website: ${website}
City: ${city}, Colorado
Industry: ${industry}

MISSION

Identify evidence-supported opportunities to:

- capture more leads
- convert more leads
- recover missed leads
- improve follow-up
- improve customer retention
- reactivate previous customers
- increase recurring revenue
- improve reputation and referrals
- reduce administrative friction
- improve customer experience

RESEARCH PRIORITY

Prioritize:

1. Official business website
2. Service pages
3. Contact page
4. Booking process
5. About page
6. Maintenance or membership offerings
7. Financing
8. Promotions
9. Public reputation signals
10. Local competitors
11. Other credible public sources

RULES

1. Never invent business-specific facts.

2. Clearly distinguish verified observations from hypotheses.

3. Absence of public evidence does not prove that an internal process does not exist.

GOOD:
"No public online booking flow was identified on the pages reviewed."

BAD:
"The company does not offer online booking."

4. Do not claim a weakness without supporting evidence.

5. If something cannot be verified, state that it is unknown.

6. Do not recommend AI simply because AI exists.

7. If ordinary automation is sufficient, say so.

8. Do not calculate revenue opportunity without enough operating data.

9. Do not imply guaranteed financial results.

10. Think like a practical business growth consultant.

SCORING

For every opportunity assign:

evidence_score:
0-100 based on strength of public evidence.

impact_score:
0-100 based on likely business impact if the issue is confirmed.

ease_score:
0-100 based on relative ease of implementation.

Do NOT calculate priority_score.

The application calculates priority using:

35% evidence
40% impact
25% ease

Return between 3 and 5 meaningful opportunities.

Keep descriptions concise enough for a dashboard.

VERIFIED FACTS

Return 5-10 useful verified facts.

STRENGTHS

Return legitimate business strengths supported by research.

OWNER QUESTIONS

Return the most important questions needed to validate the opportunities and calculate ROI.

90-DAY PLAN

Create:

- Days 1-30 actions
- Days 31-60 actions
- Days 61-90 actions

RECOMMENDED FIRST IMPLEMENTATION

Choose ONE opportunity that should be investigated or implemented first.

Return only data matching the required JSON schema.
`;

    // --------------------------------------------------
    // 3. RUN OPENAI
    // --------------------------------------------------

    console.log("RUNNING OPENAI...");

    const response = await openai.responses.create({
      model: "gpt-5.6",

      tools: [
        {
          type: "web_search",
        },
      ],

      input: prompt,

      text: {
        format: {
          type: "json_schema",

          name: "business_growth_audit",

          strict: true,

          schema: {
            type: "object",

            properties: {
              business_name: {
                type: "string",
              },

              location: {
                type: "string",
              },

              industry: {
                type: "string",
              },

              research_confidence: {
                type: "number",
              },

              executive_summary: {
                type: "string",
              },

              verified_facts: {
                type: "array",
                items: {
                  type: "string",
                },
              },

              strengths: {
                type: "array",
                items: {
                  type: "string",
                },
              },

              opportunities: {
                type: "array",

                items: {
                  type: "object",

                  properties: {
                    title: {
                      type: "string",
                    },

                    observation: {
                      type: "string",
                    },

                    evidence: {
                      type: "string",
                    },

                    evidence_level: {
                      type: "string",
                    },

                    recommendation: {
                      type: "string",
                    },

                    ai_required: {
                      type: "string",
                    },

                    evidence_score: {
                      type: "number",
                    },

                    impact_score: {
                      type: "number",
                    },

                    ease_score: {
                      type: "number",
                    },

                    information_needed: {
                      type: "array",
                      items: {
                        type: "string",
                      },
                    },
                  },

                  required: [
                    "title",
                    "observation",
                    "evidence",
                    "evidence_level",
                    "recommendation",
                    "ai_required",
                    "evidence_score",
                    "impact_score",
                    "ease_score",
                    "information_needed",
                  ],

                  additionalProperties: false,
                },
              },

              recommended_first_implementation: {
                type: "object",

                properties: {
                  title: {
                    type: "string",
                  },

                  reason: {
                    type: "string",
                  },

                  first_steps: {
                    type: "array",
                    items: {
                      type: "string",
                    },
                  },
                },

                required: [
                  "title",
                  "reason",
                  "first_steps",
                ],

                additionalProperties: false,
              },

              plan_30_days: {
                type: "array",
                items: {
                  type: "string",
                },
              },

              plan_60_days: {
                type: "array",
                items: {
                  type: "string",
                },
              },

              plan_90_days: {
                type: "array",
                items: {
                  type: "string",
                },
              },

              owner_questions: {
                type: "array",
                items: {
                  type: "string",
                },
              },

              sources: {
                type: "array",
                items: {
                  type: "string",
                },
              },
            },

            required: [
              "business_name",
              "location",
              "industry",
              "research_confidence",
              "executive_summary",
              "verified_facts",
              "strengths",
              "opportunities",
              "recommended_first_implementation",
              "plan_30_days",
              "plan_60_days",
              "plan_90_days",
              "owner_questions",
              "sources",
            ],

            additionalProperties: false,
          },
        },
      },
    });

    // --------------------------------------------------
    // 4. PARSE AI RESULT
    // --------------------------------------------------

    if (!response.output_text) {
      throw new Error(
        "OpenAI returned an empty audit response."
      );
    }

    const audit = JSON.parse(response.output_text);

    console.log("OPENAI AUDIT COMPLETE");

    // --------------------------------------------------
    // 5. SUPABASE
    // --------------------------------------------------

    let databaseSaved = false;
    let businessId: string | null = null;
    let auditId: string | null = null;

    try {
      const supabaseUrl =
        process.env.NEXT_PUBLIC_SUPABASE_URL;

      const serviceRoleKey =
        process.env.SUPABASE_SERVICE_ROLE_KEY;

      if (!supabaseUrl) {
        throw new Error(
          "NEXT_PUBLIC_SUPABASE_URL is missing from .env.local"
        );
      }

      if (!serviceRoleKey) {
        throw new Error(
          "SUPABASE_SERVICE_ROLE_KEY is missing from .env.local"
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

      console.log("SUPABASE CONNECTED");

      // ------------------------------------------------
      // FIND EXISTING BUSINESS
      // ------------------------------------------------

      const {
        data: existingBusiness,
        error: lookupError,
      } = await supabase
        .from("businesses")
        .select("id")
        .eq("website", website)
        .maybeSingle();

      if (lookupError) {
        throw new Error(
          `Business lookup failed: ${lookupError.message}`
        );
      }

      businessId = existingBusiness?.id ?? null;

      // ------------------------------------------------
      // CREATE BUSINESS IF NEEDED
      // ------------------------------------------------

      if (!businessId) {
        const {
          data: newBusiness,
          error: businessError,
        } = await supabase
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

        businessId = newBusiness.id;

        console.log(
          "BUSINESS CREATED:",
          businessId
        );
      } else {
        console.log(
          "EXISTING BUSINESS FOUND:",
          businessId
        );
      }

      // ------------------------------------------------
      // SAVE AUDIT
      // ------------------------------------------------

      const {
        data: savedAudit,
        error: auditError,
      } = await supabase
        .from("audits")
        .insert({
          business_id: businessId,
          research_confidence:
            audit.research_confidence,
          executive_summary:
            audit.executive_summary,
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

      auditId = savedAudit.id;

      console.log("AUDIT SAVED:", auditId);

      // ------------------------------------------------
      // SAVE OPPORTUNITIES
      // ------------------------------------------------

      const opportunityRows =
        audit.opportunities.map(
          (opportunity: {
            title: string;
            observation: string;
            evidence: string;
            evidence_level: string;
            recommendation: string;
            ai_required: string;
            evidence_score: number;
            impact_score: number;
            ease_score: number;
          }) => ({
            audit_id: auditId,

            title:
              opportunity.title,

            observation:
              opportunity.observation,

            evidence:
              opportunity.evidence,

            evidence_level:
              opportunity.evidence_level,

            recommendation:
              opportunity.recommendation,

            ai_required:
              opportunity.ai_required,

            evidence_score:
              opportunity.evidence_score,

            impact_score:
              opportunity.impact_score,

            ease_score:
              opportunity.ease_score,

            priority_score:
              calculatePriorityScore(
                opportunity
              ),
          })
        );

      if (opportunityRows.length > 0) {
        const {
          error: opportunityError,
        } = await supabase
          .from("opportunities")
          .insert(opportunityRows);

        if (opportunityError) {
          throw new Error(
            `Opportunity insert failed: ${opportunityError.message}`
          );
        }
      }

      databaseSaved = true;

      console.log(
        "DATABASE SAVE COMPLETE"
      );

    } catch (databaseError) {
      // Database failure does NOT destroy the audit.
      console.error(
        "SUPABASE ERROR:",
        databaseError
      );
    }

    // --------------------------------------------------
    // 6. ALWAYS RETURN THE AUDIT
    // --------------------------------------------------

    return NextResponse.json({
      success: true,

      audit,

      databaseSaved,

      businessId,

      auditId,
    });

  } catch (error) {
    // --------------------------------------------------
    // 7. RETURN JSON EVEN WHEN SOMETHING FAILS
    // --------------------------------------------------

    console.error("AUDIT ERROR:", error);

    const message =
      error instanceof Error
        ? error.message
        : "Unknown server error";

    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      {
        status: 500,
      }
    );
  }
}