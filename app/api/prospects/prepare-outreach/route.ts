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
    // 1. LOAD BUSINESS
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
        contact_quality,
        contact_quality_reason,
        contact_source,
        contact_verified,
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
          error: "Business not found.",
        },
        { status: 404 }
      );
    }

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

    console.log(
      "BUSINESS LOADED:",
      business.name
    );

    // --------------------------------------------------
    // 2. LOAD LATEST AUDIT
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
    // 3. CONTACT CONTEXT
    // --------------------------------------------------

    const contactFirstName =
      firstNameFromFullName(
        business.contact_name
      );

    const hasNamedContact =
      Boolean(
        business.contact_name &&
          contactFirstName
      );

    const contactContext =
      hasNamedContact
        ? `
KNOWN CONTACT

Name: ${business.contact_name}
First Name: ${contactFirstName}
Title: ${business.contact_title || "Unknown"}
Email: ${business.contact_email || "Unknown"}
Contact Quality: ${business.contact_quality || "Unknown"}
Verified Email: ${business.contact_verified ? "Yes" : "No"}

Address the recipient by first name.

Do not invent anything about this person.
Do not mention how their contact information was found.
`
        : `
KNOWN CONTACT

No named decision-maker has been confidently identified.

Recipient Email:
${business.contact_email || "Unknown"}

Use a natural company-level greeting such as:

Hi ${business.name} team,

Do NOT invent a person's name.
`;

    // --------------------------------------------------
    // 4. BUILD OUTREACH PROMPT
    // --------------------------------------------------

    const prompt = `
You write highly personalized cold emails on behalf of Tyler, founder of NOCO Growth.

NOCO Growth helps Northern Colorado service businesses turn more inquiries, estimates, and existing opportunities into booked work.

The customer-facing brand is NOCO Growth.

IMPORTANT BRANDING RULE:

Never call the company "NOCO AI Growth" in the email.
Never describe Tyler as running an AI company or AI agency.
Never pitch AI, artificial intelligence, AI automation, or AI-powered services.
Do not mention that AI was used to research, analyze, or write anything.

Technology and automation may support the work behind the scenes, but the prospect should experience Tyler as a knowledgeable local business owner focused on practical growth opportunities.

Your job is NOT to write a sales pitch.

Your job is to start a genuine conversation with this business.

The recipient should feel that Tyler personally researched their company and noticed one specific opportunity that may help them generate, convert, or recover more revenue.

--------------------------------------------------
BUSINESS
--------------------------------------------------

Name: ${business.name}
Website: ${business.website || "Unknown"}
City: ${business.city || "Unknown"}
State: ${business.state || "Unknown"}
Industry: ${business.industry || "Unknown"}

${contactContext}

--------------------------------------------------
AUDIT SUMMARY
--------------------------------------------------

${audit.executive_summary || "No executive summary available."}

--------------------------------------------------
RECOMMENDED SOLUTION
--------------------------------------------------

${audit.recommended_solution || "No recommended solution available."}

--------------------------------------------------
FULL AUDIT
--------------------------------------------------

${JSON.stringify(audit.raw_audit || {})}

--------------------------------------------------
PRIMARY OBJECTIVE
--------------------------------------------------

Write a short cold email designed to earn a reply.

Do NOT try to sell NOCO Growth in the first email.

Do NOT explain everything Tyler could do for the business.

Choose ONE compelling opportunity from the audit.

Prefer opportunities connected to:

- missed leads
- slow lead response
- abandoned inquiries
- unsold estimates
- online booking friction
- quote follow-up
- customer reactivation
- maintenance-plan conversion
- after-hours leads
- lost revenue
- conversion improvement

Only use an opportunity when the audit provides reasonable evidence for it.

If the audit does not prove that something is broken, frame it as an opportunity or question rather than a factual problem.

--------------------------------------------------
WRITING STYLE
--------------------------------------------------

The email should sound like it was personally written by Tyler, the founder of a small Northern Colorado business.

Write like a knowledgeable local business owner reaching out to another business owner.

The tone should be:

- personal
- concise
- confident
- curious
- helpful
- conversational
- human

It should NOT sound like:

- a marketing agency
- an AI-generated email
- an AI company
- an automation agency
- a corporate salesperson
- a consultant delivering a report
- a mass-email campaign

Avoid buzzwords.

Do NOT use phrases such as:

- AI
- artificial intelligence
- AI-powered
- AI automation
- leverage AI
- unlock growth
- optimize your business
- maximize ROI
- cutting-edge
- revolutionary
- transform your business
- synergy
- streamline operations

Focus on the prospect's business and the opportunity Tyler noticed.

--------------------------------------------------
EMAIL STRUCTURE
--------------------------------------------------

Target approximately 70-115 words.

Use short paragraphs.

Ideal structure:

1. Natural greeting.

2. One sentence showing that Tyler actually looked at the business.

3. Mention ONE specific observation or opportunity.

4. Briefly connect that opportunity to more booked work, recovered leads, or revenue when supported by the audit.

5. End with a very easy question.

Good CTA examples:

"Would it be useful if I sent over what I found?"

"Want me to send over the couple things I noticed?"

"Would you be open to seeing what I found?"

"Happy to send it over if it would be useful."

Do not ask for a meeting.

Do not ask them to book a call.

Do not include a calendar link.

Do not include multiple questions.

--------------------------------------------------
PERSONALIZATION RULES
--------------------------------------------------

Use specific evidence from THIS business.

Good personalization:

"I noticed you offer 24/7 service and online booking..."

"I was looking through your site and noticed..."

"I saw you have a maintenance program..."

"I noticed you're serving both Fort Collins and Loveland..."

Bad personalization:

"I came across your company."

"I hope this email finds you well."

"I wanted to reach out."

"We help businesses like yours."

Never fabricate:

- revenue
- customer counts
- lead volume
- conversion rates
- response times
- internal workflows
- CRM usage
- staffing problems
- missed calls
- lost leads

unless explicitly supported by the audit.

--------------------------------------------------
HUMAN-FIRST RULE
--------------------------------------------------

The prospect should remember Tyler more than the company name.

Do not lead with NOCO Growth.

Do not describe the company unless doing so is necessary to answer the prospect's likely question.

The email should primarily communicate:

"I looked at your business, noticed something specific, and thought it might be useful to you."

It should not communicate:

"I run an agency and want to sell you services."

--------------------------------------------------
SUBJECT LINE
--------------------------------------------------

Keep the subject approximately 3-7 words.

It should feel like a normal person wrote it.

Prefer referencing the specific opportunity.

Examples of the STYLE:

"Quick thought on your booking flow"

"Question about your estimates"

"Your after-hours leads"

"Thought on your maintenance plan"

Do NOT copy these unless they actually fit the business.

No clickbait.

No emojis.

No ALL CAPS.

No fake urgency.

Avoid words such as:

FREE
URGENT
GUARANTEED
MONEY
OFFER
SALE
AI

--------------------------------------------------
SIGNATURE
--------------------------------------------------

End the email exactly with:

Best,
Tyler
NOCO Growth

Do not omit Tyler's name.

Do not use "NOCO AI Growth."

Do not add a website.

Do not add a phone number.

Do not add a job title.

Do not add additional promotional language.

--------------------------------------------------
FINAL QUALITY CHECK
--------------------------------------------------

Before returning the email, silently check:

1. Does this sound like Tyler personally researched the company?
2. Is there only ONE main opportunity?
3. Is every factual claim supported by the audit?
4. Is the email easy to skim?
5. Is there one low-pressure CTA?
6. Does it avoid sounding like a sales template?
7. Would a local HVAC owner understand the potential business value immediately?
8. Did you avoid claiming that something is broken unless the audit proves it?
9. Is Tyler clearly the human sender?
10. Is the customer-facing brand written only as "NOCO Growth"?
11. Is there zero mention of AI, artificial intelligence, or an AI agency?
12. Does the email end exactly with the required signature?

If any answer is no, rewrite it before returning.

Return only data matching the required JSON schema.
`;

    // --------------------------------------------------
    // 5. GENERATE OUTREACH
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
    // 6. BASIC OUTPUT CLEANUP
    // --------------------------------------------------

    outreach.subject =
      outreach.subject.trim();

    outreach.email =
      outreach.email.trim();

    outreach.personalization_summary =
      outreach.personalization_summary?.trim() ||
      "Personalized from the prospect audit.";

    // --------------------------------------------------
    // 7. ENFORCE CUSTOMER-FACING BRAND
    // --------------------------------------------------

    outreach.email =
      outreach.email
        .replace(
          /NOCO AI Growth/gi,
          "NOCO Growth"
        )
        .trim();

    // Ensure every generated initial email has
    // the exact human-first signature we want.

    const signature =
      "Best,\nTyler\nNOCO Growth";

    const signaturePattern =
      /Best,\s*\n\s*Tyler\s*\n\s*NOCO Growth\s*$/i;

    if (
      !signaturePattern.test(
        outreach.email
      )
    ) {
      // Remove a trailing "Best," signature if the
      // model produced a slightly different variation.

      outreach.email =
        outreach.email
          .replace(
            /\n+Best,[\s\S]*$/i,
            ""
          )
          .trim();

      outreach.email =
        `${outreach.email}\n\n${signature}`;
    }

    // --------------------------------------------------
    // 8. SAVE DRAFT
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
        contact_quality,
        contact_verified,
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
    // 9. SUCCESS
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

        contactQuality:
          business.contact_quality,

        contactVerified:
          business.contact_verified,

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