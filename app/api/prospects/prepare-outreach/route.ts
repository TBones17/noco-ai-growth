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

    if (!process.env.OPENAI_API_KEY) {
      throw new Error(
        "OPENAI_API_KEY is missing."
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

    console.log(
      "PREPARE OUTREACH START:",
      businessId
    );

    // --------------------------------------------------
    // LOAD BUSINESS
    // --------------------------------------------------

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
        contact_email,
        contact_name,
        contact_title,
        contact_linkedin,
        outreach_status,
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
          error:
            "Business not found.",
        },
        { status: 404 }
      );
    }

    console.log(
      "BUSINESS LOADED:",
      business.name
    );

    if (business.do_not_contact) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This prospect is marked Do Not Contact.",
        },
        { status: 400 }
      );
    }

    // --------------------------------------------------
    // LOAD LATEST AUDIT
    // --------------------------------------------------

    const {
      data: audit,
      error: auditError,
    } = await supabase
      .from("audits")
      .select(`
        id,
        business_id,
        executive_summary,
        recommended_solution,
        raw_audit,
        research_confidence,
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

    if (auditError) {
      throw new Error(
        `Unable to load latest audit: ${auditError.message}`
      );
    }

    if (!audit) {
      return NextResponse.json(
        {
          success: false,
          error:
            "No completed audit found for this prospect.",
        },
        { status: 400 }
      );
    }

    console.log(
      "AUDIT LOADED:",
      audit.id
    );

    // --------------------------------------------------
    // CONTACT CONTEXT
    // --------------------------------------------------

    const contactFirstName =
      firstNameFromFullName(
        business.contact_name
      );

    const contactContext =
      business.contact_name
        ? `
KNOWN CONTACT

Name: ${business.contact_name}
First Name: ${contactFirstName || "Unknown"}
Title: ${business.contact_title || "Unknown"}
Email: ${business.contact_email || "Unknown"}
LinkedIn: ${business.contact_linkedin || "Unknown"}

Personalize the outreach for this person when appropriate.
Use the first name naturally if it is confidently available.
Do not invent facts about the person.
`
        : `
KNOWN CONTACT

No verified decision-maker has been identified yet.

Do not invent a person's name or role.
Use a professional greeting that works without a named recipient.
`;

    // --------------------------------------------------
    // BUILD PROMPT
    // --------------------------------------------------

    const prompt = `
You are the Outreach Agent for NOCO AI Growth.

Create a concise personalized cold email for this audited local business prospect.

BUSINESS

Name: ${business.name}
Website: ${business.website || "Unknown"}
City: ${business.city || "Unknown"}
State: ${business.state || "Unknown"}
Industry: ${business.industry || "Unknown"}

${contactContext}

AUDIT SUMMARY

${audit.executive_summary || "No executive summary available."}

RECOMMENDED SOLUTION

${audit.recommended_solution || "No recommended solution available."}

FULL AUDIT

${JSON.stringify(audit.raw_audit || {})}

GOAL

Start a conversation with the business owner or decision-maker about one specific, evidence-supported growth opportunity.

EMAIL REQUIREMENTS

- 80 to 140 words
- professional and conversational
- sound like a thoughtful local business-growth consultant
- mention one legitimate observation from the audit
- mention one specific opportunity worth investigating
- do not claim an internal process is broken unless the audit proves it
- do not exaggerate revenue impact
- do not use fake urgency
- do not use generic "AI agency" language
- do not use unsupported negative claims
- do not overwhelm them with the entire audit
- offer to share the short audit or findings
- use a low-pressure CTA
- if a verified contact name exists, address that person naturally
- if their role is known, subtly tailor the message to their likely perspective
- do not mention where contact information came from

SUBJECT REQUIREMENTS

- concise
- specific
- professional
- no clickbait
- no ALL CAPS
- avoid spammy wording

Return only data matching the required JSON schema.
`;

    // --------------------------------------------------
    // GENERATE OUTREACH
    // --------------------------------------------------

    console.log(
      "GENERATING OUTREACH:",
      business.name
    );

    const response =
      await openai.responses.create({
        model: "gpt-5.6",

        input: prompt,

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

                personalization_summary: {
                  type: "string",
                },
              },

              required: [
                "subject",
                "email",
                "personalization_summary",
              ],

              additionalProperties: false,
            },
          },
        },
      });

    console.log(
      "OPENAI OUTREACH COMPLETE"
    );

    if (!response.output_text) {
      throw new Error(
        "OpenAI returned no outreach content."
      );
    }

    let outreach: {
      subject: string;
      email: string;
      personalization_summary: string;
    };

    try {
      outreach =
        JSON.parse(
          response.output_text
        );
    } catch {
      console.error(
        "INVALID OPENAI OUTREACH JSON:",
        response.output_text
      );

      throw new Error(
        "OpenAI returned invalid outreach JSON."
      );
    }

    if (
      !outreach.subject ||
      !outreach.email
    ) {
      throw new Error(
        "Generated outreach is missing subject or email."
      );
    }

    // --------------------------------------------------
    // SAVE DRAFT
    // --------------------------------------------------

    const now =
      new Date().toISOString();

    const outreachStatus =
      business.contact_email
        ? "queued"
        : "ready";

    const {
      data: updatedRows,
      error: updateError,
    } = await supabase
      .from("businesses")
      .update({
        outreach_status:
          outreachStatus,

        outreach_subject:
          outreach.subject,

        outreach_email:
          outreach.email,

        outreach_generated_at:
          now,

        updated_at:
          now,
      })
      .eq(
        "id",
        businessId
      )
      .select(`
        id,
        name,
        contact_email,
        contact_name,
        contact_title,
        contact_linkedin,
        outreach_status,
        outreach_subject,
        outreach_email,
        outreach_generated_at
      `);

    if (updateError) {
      throw new Error(
        `Outreach generated but could not be saved: ${updateError.message}`
      );
    }

    if (
      !updatedRows ||
      updatedRows.length === 0
    ) {
      throw new Error(
        "Outreach was generated, but no business row was updated."
      );
    }

    const updated =
      updatedRows[0];

    console.log(
      "OUTREACH SAVED:",
      updated.outreach_status
    );

    // --------------------------------------------------
    // SUCCESS
    // --------------------------------------------------

    return NextResponse.json({
      success: true,

      prospect:
        updated,

      personalization: {
        contactName:
          business.contact_name,

        contactTitle:
          business.contact_title,

        summary:
          outreach.personalization_summary,
      },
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
      {
        status: 500,
      }
    );
  }
}

function firstNameFromFullName(
  fullName?: string | null
) {
  if (!fullName) {
    return null;
  }

  const cleaned =
    fullName.trim();

  if (!cleaned) {
    return null;
  }

  return (
    cleaned.split(/\s+/)[0] ||
    null
  );
}