import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";

export async function POST(request: Request) {
  try {
    const { businessId } = await request.json();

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

    const openaiApiKey =
      process.env.OPENAI_API_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error(
        "Supabase environment variables are missing."
      );
    }

    if (!openaiApiKey) {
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

    // ==================================================
    // LOAD BUSINESS
    // ==================================================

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
        industry,
        contact_email,
        contact_name,
        contact_title,
        outreach_subject,
        outreach_email,
        outreach_sent_at,
        follow_up_count,
        replied_at,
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

    // ==================================================
    // SAFETY CHECKS
    // ==================================================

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

    if (business.replied_at) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This prospect is already marked as replied.",
        },
        { status: 400 }
      );
    }

    if (
      !business.contact_email ||
      !business.outreach_email ||
      !business.outreach_subject
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Original outreach and recipient are required before preparing a follow-up.",
        },
        { status: 400 }
      );
    }

    // ==================================================
    // LOAD AUDIT
    // ==================================================

    const { data: latestAudit } =
      await supabase
        .from("audits")
        .select(`
          id,
          executive_summary,
          recommended_solution,
          research_confidence,
          created_at
        `)
        .eq("business_id", businessId)
        .order("created_at", {
          ascending: false,
        })
        .limit(1)
        .maybeSingle();

    // ==================================================
    // LOAD TOP OPPORTUNITY
    // ==================================================

    let topOpportunity: string | null =
      null;

    if (latestAudit?.id) {
      const { data: opportunity } =
        await supabase
          .from("opportunities")
          .select("title")
          .eq(
            "audit_id",
            latestAudit.id
          )
          .order("priority_score", {
            ascending: false,
          })
          .limit(1)
          .maybeSingle();

      topOpportunity =
        opportunity?.title || null;
    }

    // ==================================================
    // FOLLOW-UP NUMBER
    // ==================================================

    const followUpNumber =
      (business.follow_up_count || 0) + 1;

    // ==================================================
    // STRATEGY
    // ==================================================

    let followUpStrategy = "";

    if (followUpNumber === 1) {
      followUpStrategy = `
THIS IS FOLLOW-UP #1.

Goal:
Remind them of the original email without repeating the entire pitch.

Requirements:
- 40-65 words total, including signature.
- 2 short body paragraphs maximum.
- Reference the original observation in ONE sentence.
- Do NOT explain the problem again in detail.
- Do NOT introduce multiple new ideas.
- Do NOT re-sell NOCO Growth.
- End with one low-pressure CTA.

Good CTA style:
"Happy to send the short audit over if it would be useful."
`;
    } else if (
      followUpNumber === 2
    ) {
      followUpStrategy = `
THIS IS FOLLOW-UP #2.

Goal:
Add one small piece of value.

Requirements:
- 50-80 words total, including signature.
- Mention ONE additional useful observation supported by the audit.
- Do not repeat the entire first email.
- Briefly connect it to a business consequence.
- Use one low-pressure CTA.
`;
    } else if (
      followUpNumber === 3
    ) {
      followUpStrategy = `
THIS IS FOLLOW-UP #3.

Goal:
Approach the opportunity from a different angle.

Requirements:
- 40-70 words total, including signature.
- Keep it direct.
- Do not repeat previous explanations.
- Focus on one supported business outcome.
- Use one simple CTA.
`;
    } else if (
      followUpNumber === 4
    ) {
      followUpStrategy = `
THIS IS FOLLOW-UP #4.

Goal:
Send a very short human follow-up.

Requirements:
- 30-55 words total, including signature.
- Do not pitch again.
- One reminder.
- One simple CTA.
`;
    } else {
      followUpStrategy = `
THIS IS FOLLOW-UP #${followUpNumber}.

Goal:
Politely close the loop.

Requirements:
- 25-50 words total, including signature.
- Do not pitch again.
- Acknowledge that timing may not be right.
- Leave the door open.
- Do not manufacture urgency.
`;
    }

    // ==================================================
    // OPENAI
    // ==================================================

    const openai = new OpenAI({
      apiKey: openaiApiKey,
    });

    const systemPrompt = `
You write founder-led B2B follow-up emails on behalf of Tyler, founder of NOCO Growth.

Tyler personally sends these emails to local businesses.

NOCO Growth helps Northern Colorado service businesses turn more inquiries, estimates, and existing opportunities into booked work.

The customer-facing brand is NOCO Growth.

The email should sound like one local business owner writing to another — not an automated sales sequence.

IMPORTANT BRANDING RULES:

- Never call the company "NOCO AI Growth."
- Never describe Tyler as running an AI company or AI agency.
- Never pitch AI, artificial intelligence, AI automation, or AI-powered services.
- Never mention that AI was used to research, analyze, write, or prepare anything.
- Technology may support Tyler behind the scenes, but it is not the product being pitched.
- The prospect should remember Tyler more than the company name.

GLOBAL RULES:

- Write ONLY the email body.
- Do not include a subject line.
- Plain text only.
- Be concise and natural.
- Never invent facts, results, clients, revenue, metrics, guarantees, case studies or capabilities.
- Only use observations supported by the supplied context.
- Do not over-explain the original problem.
- Do not sound like a marketing template.
- Do not sound like an AI company.
- Do not sound like an automation agency.
- No fake urgency.
- Exactly ONE CTA.
- Do not ask for a phone call unless the prospect has already expressed interest.
- Prefer offering useful information over asking for a meeting.

NEVER USE:

- just checking in
- bumping this
- circling back
- touching base
- AI
- artificial intelligence
- AI-powered
- AI automation
- leverage AI
- revolutionize
- transform
- unlock
- 10x
- guaranteed
- free consultation

GREETING:

If a reliable contact first name is available:
Hi [First Name],

Otherwise:
Hi [Business Name] team,

HUMAN-FIRST RULE:

The follow-up should feel like Tyler remembered something specific about the business and thought it was worth mentioning again.

Do not lead with the company name.

Do not explain NOCO Growth unless necessary.

Do not re-pitch services.

The email should communicate:

"I noticed something specific about your business and thought it might be useful."

It should NOT communicate:

"I'm following an automated sales sequence."

MANDATORY SIGNATURE:

Every completed response MUST end exactly with:

Best,
Tyler
NOCO Growth

Do not omit Tyler's name.

Do not use "NOCO AI Growth."

Do not add a website, phone number, job title, or promotional tagline.

Do not stop writing before the signature is complete.

${followUpStrategy}
`;

    const userPrompt = `
Business:
${business.name}

Website:
${business.website || "Unknown"}

City:
${business.city || "Northern Colorado"}

Industry:
${business.industry || "Local service business"}

Contact name:
${business.contact_name || "Not available"}

Contact title:
${business.contact_title || "Not available"}

Follow-up number:
${followUpNumber}

ORIGINAL SUBJECT:
${business.outreach_subject}

ORIGINAL EMAIL:
${business.outreach_email}

IMPORTANT:
The original email may contain the former customer-facing name "NOCO AI Growth."

Do not repeat that name.

The current customer-facing name is:

NOCO Growth

Do not mention or explain the branding change.

TOP AUDIT OPPORTUNITY:
${topOpportunity || "Not available"}

AUDIT SUMMARY:
${latestAudit?.executive_summary || "Not available"}

RECOMMENDED SOLUTION:
${latestAudit?.recommended_solution || "Not available"}

Write the complete follow-up #${followUpNumber}.
`;

    // ==================================================
    // GENERATION FUNCTION
    // ==================================================

    async function generateFollowUp(
      retry = false
    ) {
      const response =
        await openai.responses.create({
          model: "gpt-5.6",

          input: [
            {
              role: "system",
              content: [
                {
                  type: "input_text",
                  text: systemPrompt,
                },
              ],
            },
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: retry
                    ? `${userPrompt}

IMPORTANT:
The previous generation was incomplete.

Return a COMPLETE email this time.

Keep it short.

Do not mention AI or "NOCO AI Growth."

You MUST finish with:

Best,
Tyler
NOCO Growth`
                    : userPrompt,
                },
              ],
            },
          ],

          // Plenty of room even if the model
          // uses internal reasoning/output overhead.
          max_output_tokens: 700,
        });

      return (
        response.output_text || ""
      ).trim();
    }

    // ==================================================
    // FIRST ATTEMPT
    // ==================================================

    let followUpEmail =
      await generateFollowUp(false);

    // ==================================================
    // NORMALIZE OLD BRAND IF IT SLIPS THROUGH
    // ==================================================

    followUpEmail =
      followUpEmail
        .replace(
          /NOCO AI Growth/gi,
          "NOCO Growth"
        )
        .trim();

    // ==================================================
    // VALIDATE COMPLETENESS
    // ==================================================

    function isCompleteEmail(
      email: string
    ) {
      if (!email) {
        return false;
      }

      const normalized =
        email
          .replace(/\r\n/g, "\n")
          .trim();

      return normalized.endsWith(
        "Best,\nTyler\nNOCO Growth"
      );
    }

    // ==================================================
    // AUTO-RETRY IF TRUNCATED
    // ==================================================

    if (
      !isCompleteEmail(
        followUpEmail
      )
    ) {
      console.warn(
        `Incomplete follow-up generated for ${business.name}. Retrying automatically.`
      );

      followUpEmail =
        await generateFollowUp(
          true
        );

      followUpEmail =
        followUpEmail
          .replace(
            /NOCO AI Growth/gi,
            "NOCO Growth"
          )
          .trim();
    }

    // ==================================================
    // FINAL VALIDATION
    // ==================================================

    if (
      !isCompleteEmail(
        followUpEmail
      )
    ) {
      console.error(
        "INCOMPLETE FOLLOW-UP AFTER RETRY:",
        followUpEmail
      );

      throw new Error(
        "The follow-up draft was incomplete after two generation attempts. Nothing was saved. Please try again."
      );
    }

    // ==================================================
    // SAVE ONLY COMPLETE DRAFT
    // ==================================================

    const now =
      new Date().toISOString();

    const {
      error: updateError,
    } = await supabase
      .from("businesses")
      .update({
        follow_up_email:
          followUpEmail,

        follow_up_generated_at:
          now,

        updated_at:
          now,
      })
      .eq("id", businessId);

    if (updateError) {
      throw new Error(
        `Follow-up generated but could not be saved: ${updateError.message}`
      );
    }

    // ==================================================
    // RETURN
    // ==================================================

    return NextResponse.json({
      success: true,

      businessId,

      businessName:
        business.name,

      followUpNumber,

      followUpEmail,

      subject: `Re: ${business.outreach_subject.replace(
        /^Re:\s*/i,
        ""
      )}`,
    });
  } catch (error) {
    console.error(
      "PREPARE FOLLOW-UP ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        error:
          error instanceof Error
            ? error.message
            : "Unable to prepare follow-up.",
      },
      {
        status: 500,
      }
    );
  }
}