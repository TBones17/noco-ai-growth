import OpenAI from "openai";
import { NextResponse } from "next/server";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      city = "Fort Collins",
      count = 10,
    } = body;

    const requestedCount = Math.min(
      Math.max(Number(count) || 10, 5),
      25
    );

    console.log(
      `LEAD FINDER: Searching for ${requestedCount} HVAC prospects in ${city}`
    );

    const prompt = `
You are the Lead Finder Agent for NOCO AI Growth.

Your job is to find legitimate HVAC businesses in Northern Colorado
that may be strong prospects for business-growth consulting,
lead-recovery automation, follow-up systems, customer reactivation,
and practical AI/automation services.

SEARCH AREA

Primary city:
${city}, Colorado

Northern Colorado includes:

- Fort Collins
- Loveland
- Windsor
- Greeley
- Timnath
- Severance
- Wellington
- Berthoud
- Johnstown
- Milliken
- Evans
- Eaton

INDUSTRY

HVAC only.

Do not include:

- plumbers that do not clearly offer HVAC
- electricians that do not clearly offer HVAC
- national lead-generation websites
- directories
- manufacturers
- supply houses
- training companies
- property-management companies
- businesses that appear permanently closed

TARGET CUSTOMER PROFILE

Prefer locally owned or regional HVAC businesses that appear to have:

- an active website
- residential HVAC services
- meaningful local market presence
- enough business activity to plausibly afford growth services
- signs of ongoing lead generation
- opportunities for improved digital lead capture
- opportunities for missed-call recovery
- estimate follow-up opportunities
- customer reactivation opportunities
- maintenance-plan opportunities
- reputation/review opportunities
- operational automation opportunities

Avoid heavily favoring only the largest HVAC companies.

We want established small and midsize local companies.

RESEARCH REQUIREMENTS

Use web search.

For every business:

1. Verify that the business appears to be active.
2. Verify that it serves Northern Colorado.
3. Verify that it provides HVAC services.
4. Find the official website whenever possible.
5. Identify at least one specific reason the business may be worth auditing.
6. Do not invent deficiencies.
7. Use language such as:
   "A potential opportunity to investigate is..."
   when an internal business process cannot be verified publicly.

FIT SCORING

Assign each business:

business_fit_score:
0-100

Score based on:

25% Market fit
- HVAC contractor
- Northern Colorado coverage
- residential/service orientation

25% Ability to pay
- established presence
- service breadth
- professional website
- evidence of business activity

30% Growth opportunity
- observable lead-capture opportunities
- customer follow-up opportunities
- maintenance/retention potential
- conversion friction
- digital-process opportunities

20% Accessibility
- local/regional ownership
- accessible contact path
- not obviously dominated by a large national corporation

IMPORTANT

A high score means:
"This company appears worth investigating."

It does NOT mean:
"This business definitely has problems."

Return approximately ${requestedCount} qualified businesses.

If fewer than ${requestedCount} legitimate businesses can be verified,
return fewer rather than inventing companies.

Return only data matching the JSON schema.
`;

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
          name: "hvac_lead_finder",
          strict: true,

          schema: {
            type: "object",

            properties: {
              search_location: {
                type: "string",
              },

              industry: {
                type: "string",
              },

              search_summary: {
                type: "string",
              },

              prospects: {
                type: "array",

                items: {
                  type: "object",

                  properties: {
                    business_name: {
                      type: "string",
                    },

                    website: {
                      type: "string",
                    },

                    city: {
                      type: "string",
                    },

                    service_area: {
                      type: "string",
                    },

                    business_fit_score: {
                      type: "number",
                    },

                    why_good_prospect: {
                      type: "string",
                    },

                    opportunity_to_investigate: {
                      type: "string",
                    },

                    verified_services: {
                      type: "array",

                      items: {
                        type: "string",
                      },
                    },

                    evidence: {
                      type: "array",

                      items: {
                        type: "string",
                      },
                    },

                    source_urls: {
                      type: "array",

                      items: {
                        type: "string",
                      },
                    },
                  },

                  required: [
                    "business_name",
                    "website",
                    "city",
                    "service_area",
                    "business_fit_score",
                    "why_good_prospect",
                    "opportunity_to_investigate",
                    "verified_services",
                    "evidence",
                    "source_urls",
                  ],

                  additionalProperties: false,
                },
              },
            },

            required: [
              "search_location",
              "industry",
              "search_summary",
              "prospects",
            ],

            additionalProperties: false,
          },
        },
      },
    });

    if (!response.output_text) {
      throw new Error(
        "Lead Finder completed but returned no results."
      );
    }

    const results = JSON.parse(
      response.output_text
    );

    // Sort highest-fit prospects first.
    results.prospects.sort(
      (
        a: { business_fit_score: number },
        b: { business_fit_score: number }
      ) =>
        b.business_fit_score -
        a.business_fit_score
    );

    console.log(
      `LEAD FINDER COMPLETE: ${results.prospects.length} prospects found`
    );

    return NextResponse.json({
      success: true,
      ...results,
    });
  } catch (error) {
    console.error(
      "LEAD FINDER ERROR:",
      error
    );

    const message =
      error instanceof Error
        ? error.message
        : "Unknown Lead Finder error";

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