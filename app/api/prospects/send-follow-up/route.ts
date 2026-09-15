import { NextResponse } from "next/server";
import {
  MailerSend,
  EmailParams,
  Sender,
  Recipient,
} from "mailersend";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    const {
      businessId,
    } = await request.json();

    if (!businessId) {
      return NextResponse.json(
        {
          success: false,
          error:
            "businessId is required.",
        },
        {
          status: 400,
        }
      );
    }

    // ==================================================
    // ENVIRONMENT
    // ==================================================

    const apiKey =
      process.env.MAILERSEND_API_KEY;

    const fromEmail =
      process.env.OUTREACH_FROM_EMAIL;

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!apiKey) {
      throw new Error(
        "MAILERSEND_API_KEY is missing."
      );
    }

    if (!fromEmail) {
      throw new Error(
        "OUTREACH_FROM_EMAIL is missing."
      );
    }

    if (
      !supabaseUrl ||
      !serviceRoleKey
    ) {
      throw new Error(
        "Supabase environment variables are missing."
      );
    }

    // ==================================================
    // SUPABASE
    // ==================================================

    const supabase =
      createClient(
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
    // LOAD PROSPECT
    // ==================================================

    const {
      data: business,
      error: businessError,
    } = await supabase
      .from("businesses")
      .select(`
        id,
        name,
        contact_email,

        outreach_subject,
        outreach_status,

        follow_up_count,
        follow_up_email,

        replied_at,
        do_not_contact
      `)
      .eq(
        "id",
        businessId
      )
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
        {
          status: 404,
        }
      );
    }

    // ==================================================
    // SAFETY CHECKS
    // ==================================================

    if (
      business.do_not_contact
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This prospect is marked Do Not Contact.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      business.replied_at
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This prospect is marked as replied.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      business.outreach_status !==
      "sent"
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Initial outreach has not been sent yet.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      !business.contact_email ||
      !business.outreach_subject ||
      !business.follow_up_email
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Recipient, original subject and prepared follow-up are required.",
        },
        {
          status: 400,
        }
      );
    }

    // ==================================================
    // BUILD FOLLOW-UP SUBJECT
    // ==================================================

    const subject =
      `Re: ${business.outreach_subject.replace(
        /^Re:\s*/i,
        ""
      )}`;

    // ==================================================
    // MAILERSEND
    // ==================================================

    const mailerSend =
      new MailerSend({
        apiKey,
      });

    // Prospect-facing sender identity.
    // Keep the existing verified sending address,
    // but show Tyler as the human sender.
    const sentFrom =
      new Sender(
        fromEmail,
        "Tyler | NOCO Growth"
      );

    const recipients = [
      new Recipient(
        business.contact_email
      ),
    ];

    // ==================================================
    // BUILD HTML
    // ==================================================

    const htmlMessage =
      business.follow_up_email
        .split("\n")
        .map(
          (
            line: string
          ) => {
            if (
              !line.trim()
            ) {
              return "<br />";
            }

            return `<p>${escapeHtml(
              line
            )}</p>`;
          }
        )
        .join("");

    const emailParams =
      new EmailParams()
        .setFrom(
          sentFrom
        )
        .setTo(
          recipients
        )
        .setSubject(
          subject
        )
        .setText(
          business.follow_up_email
        )
        .setHtml(
          htmlMessage
        );

    console.log(
      `SENDING FOLLOW-UP: ${business.name} -> ${business.contact_email}`
    );

    // ==================================================
    // SEND
    // ==================================================

    const result =
      await mailerSend.email.send(
        emailParams
      );

    // ==================================================
    // UPDATE FOLLOW-UP COUNTER
    // ==================================================

    const now =
      new Date();

    const newFollowUpCount =
      (
        business.follow_up_count ||
        0
      ) + 1;

    // ==================================================
    // DETERMINE NEXT FOLLOW-UP DATE
    // ==================================================

    let daysUntilNext =
      7;

    if (
      newFollowUpCount === 3
    ) {
      daysUntilNext =
        10;
    }

    if (
      newFollowUpCount >= 4
    ) {
      daysUntilNext =
        14;
    }

    const nextFollowUp =
      new Date(
        now
      );

    nextFollowUp.setDate(
      nextFollowUp.getDate() +
        daysUntilNext
    );

    // ==================================================
    // UPDATE CRM
    // ==================================================

    const {
      data: updated,
      error: updateError,
    } = await supabase
      .from("businesses")
      .update({
        follow_up_count:
          newFollowUpCount,

        follow_up_email:
          null,

        follow_up_generated_at:
          null,

        last_contacted_at:
          now.toISOString(),

        next_follow_up_at:
          nextFollowUp.toISOString(),

        status:
          "contacted",

        updated_at:
          now.toISOString(),
      })
      .eq(
        "id",
        businessId
      )
      .select(`
        id,
        name,
        contact_email,
        follow_up_count,
        last_contacted_at,
        next_follow_up_at
      `)
      .maybeSingle();

    if (updateError) {
      console.error(
        "FOLLOW-UP SENT BUT CRM UPDATE FAILED:",
        updateError
      );

      throw new Error(
        `Follow-up sent, but database update failed: ${updateError.message}`
      );
    }

    // ==================================================
    // RETURN
    // ==================================================

    return NextResponse.json({
      success: true,

      sentTo:
        business.contact_email,

      followUpNumber:
        newFollowUpCount,

      subject,

      prospect:
        updated,

      result:
        result ?? null,
    });
  } catch (
    error: unknown
  ) {
    console.error(
      "SEND FOLLOW-UP ERROR:",
      error
    );

    let message =
      "Unable to send follow-up.";

    if (
      error &&
      typeof error ===
        "object"
    ) {
      const anyError =
        error as Record<
          string,
          any
        >;

      message =
        anyError?.body?.message ||
        anyError?.response?.body
          ?.message ||
        anyError?.message ||
        JSON.stringify(
          error
        );
    }

    return NextResponse.json(
      {
        success: false,
        error:
          message,
      },
      {
        status: 500,
      }
    );
  }
}

function escapeHtml(
  value: string
) {
  return value
    .replace(
      /&/g,
      "&amp;"
    )
    .replace(
      /</g,
      "&lt;"
    )
    .replace(
      />/g,
      "&gt;"
    )
    .replace(
      /"/g,
      "&quot;"
    )
    .replace(
      /'/g,
      "&#039;"
    );
}