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
          error: "businessId is required.",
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

    // Get the business
    const {
      data: business,
      error: businessError,
    } = await supabase
      .from("businesses")
      .select(
        `
        id,
        name,
        website,
        city,
        industry,
        contact_email,
        do_not_contact
        `
      )
      .eq("id", businessId)
      .single();

    if (businessError || !business) {
      throw new Error(
        businessError?.message ||
          "Business not found."
      );
    }

    if (business.do_not_contact) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This prospect is marked do not contact.",
        },
        { status: 400 }
      );
    }

    // Get the latest audit
    const {
      data: audit,
      error: auditError,
    } = await supabase
      .from("audits")
      .select(
        `
        id,
        executive_summary,
        recommended_solution,
        raw_audit,
        created_at
        `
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

    const response =
      await openai.responses.create({
        model: "gpt-5.6",

        input: `
You are the Outreach Agent for NOCO AI Growth.

Create a concise personalized cold email for this audited HVAC prospect.

BUSINESS
Name: ${business.name}
Website: ${business.website}
City: ${business.city}
Industry: ${business.industry}

AUDIT SUMMARY
${audit.executive_summary}

RECOMMENDED SOLUTION
${audit.recommended_solution}

FULL AUDIT
${JSON.stringify(audit.raw_audit)}

GOAL

Start a conversation with the business owner or decision-maker.

RULES

- 80 to 140 words
- researched and specific
- mention one legitimate observation
- mention one opportunity worth investigating
- do not claim certainty where evidence is incomplete
- do not exaggerate revenue impact
- do not use generic AI-agency language
- do not imply that you know internal facts you cannot verify
- offer to share the short audit
- use a low-pressure call to action
- professional but conversational

Return only data matching the required schema.
`,

        text: {
          format: {
            type: "json_schema",
            name: "outreach_email",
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
              },

              required: [
                "subject",
                "email",
              ],

              additionalProperties: false,
            },
          },
        },
      });

    if (!response.output_text) {
      throw new Error(
        "OpenAI returned no outreach."
      );
    }

    const outreach =
      JSON.parse(response.output_text);

    // Store the generated outreach on the business
    const {
      data: updated,
      error: updateError,
    } = await supabase
      .from("businesses")
      .update({
        outreach_status:
          business.contact_email
            ? "queued"
            : "ready",

        outreach_subject:
          outreach.subject,

        outreach_email:
          outreach.email,

        outreach_generated_at:
          new Date().toISOString(),
      })
      .eq("id", businessId)
      .select(
        `
        id,
        name,
        contact_email,
        outreach_status,
        outreach_subject,
        outreach_email,
        outreach_generated_at
        `
      )
      .single();

    if (updateError) {
      throw new Error(
        updateError.message
      );
    }

    return NextResponse.json({
      success: true,
      prospect: updated,
    });
  } catch (error) {
    console.error(
      "PREPARE OUTREACH ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to prepare outreach.",
      },
      { status: 500 }
    );
  }
}