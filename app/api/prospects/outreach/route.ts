import OpenAI from "openai";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const { businessId } = body;

    if (!businessId) {
      return NextResponse.json(
        {
          success: false,
          error: "Missing businessId.",
        },
        { status: 400 }
      );
    }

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
      data: business,
      error: businessError,
    } = await supabase
      .from("businesses")
      .select(
        "id, name, website, city, industry, status"
      )
      .eq("id", businessId)
      .single();

    if (businessError || !business) {
      throw new Error(
        businessError?.message ||
          "Business not found."
      );
    }

    const {
      data: audit,
      error: auditError,
    } = await supabase
      .from("audits")
      .select(
        "id, executive_summary, recommended_solution, raw_audit, created_at"
      )
      .eq("business_id", businessId)
      .order("created_at", {
        ascending: false,
      })
      .limit(1)
      .single();

    if (auditError || !audit) {
      throw new Error(
        auditError?.message ||
          "No completed audit found."
      );
    }

    const rawAudit = audit.raw_audit;

    const prompt = `
You are the Outreach Agent for NOCO AI Growth.

Create personalized outreach for this audited HVAC prospect.

BUSINESS

Name: ${business.name}
Website: ${business.website}
City: ${business.city}
Industry: ${business.industry}

AUDIT SUMMARY

${audit.executive_summary}

RECOMMENDED SOLUTION

${audit.recommended_solution}

FULL AUDIT DATA

${JSON.stringify(rawAudit)}

GOAL

Create outreach that starts a conversation with the business owner or decision-maker.

The outreach should:

- feel researched and specific
- mention one legitimate business observation
- mention one opportunity worth investigating
- avoid claiming the business is definitely doing something wrong
- avoid exaggerated revenue promises
- avoid generic "AI agency" language
- sound like a local business-growth consultant
- be concise
- focus on curiosity and value
- make the next step low-friction

EMAIL

Write a personalized cold email.

Requirements:

- subject line
- 80-140 words
- brief and conversational
- do not dump the entire audit
- mention one specific observation
- explain why it may be worth investigating
- offer to share the short audit
- use a soft CTA such as:
  "Would it be useful if I sent over what I found?"

SMS

Write a short SMS version.

Requirements:

- under 320 characters
- professional
- no hype
- no fake familiarity

CALL OPENER

Write a 20-30 second call opener.

Requirements:

- identify why you are calling
- mention the specific business research
- lead with curiosity
- ask permission to continue

FOLLOW-UP EMAIL

Write one follow-up email for 3-5 days later.

Requirements:

- under 100 words
- reference the original message
- add one additional useful insight
- avoid guilt or pressure

Return only data matching the JSON schema.
`;

    const response =
      await openai.responses.create({
        model: "gpt-5.6",

        input: prompt,

        text: {
          format: {
            type: "json_schema",
            name: "prospect_outreach",
            strict: true,

            schema: {
              type: "object",

              properties: {
                subject: {
                  type: "string",
                },

                email: {
                  type: "string",
                },

                sms: {
                  type: "string",
                },

                call_opener: {
                  type: "string",
                },

                follow_up_email: {
                  type: "string",
                },

                outreach_angle: {
                  type: "string",
                },
              },

              required: [
                "subject",
                "email",
                "sms",
                "call_opener",
                "follow_up_email",
                "outreach_angle",
              ],

              additionalProperties: false,
            },
          },
        },
      });

    if (!response.output_text) {
      throw new Error(
        "Outreach Agent returned no response."
      );
    }

    const outreach =
      JSON.parse(response.output_text);

    return NextResponse.json({
      success: true,
      business,
      outreach,
    });
  } catch (error) {
    console.error(
      "OUTREACH ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to generate outreach.",
      },
      { status: 500 }
    );
  }
}