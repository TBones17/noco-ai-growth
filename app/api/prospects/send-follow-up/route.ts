import { NextResponse } from "next/server";
import { Resend } from "resend";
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
      process.env.RESEND_API_KEY;

    const fromEmail =
      process.env.OUTREACH_FROM_EMAIL;

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!apiKey) {
      throw new Error(
        "RESEND_API_KEY is missing."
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
        outreach_sent_at,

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

    // Either field is sufficient evidence
    // that initial outreach occurred.
    if (
      business.outreach_status !==
        "sent" &&
      !business.outreach_sent_at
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
    // RESEND
    // ==================================================

    const resend =
      new Resend(apiKey);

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

    console.log(
      `SENDING FOLLOW-UP VIA RESEND: ${business.name} -> ${business.contact_email}`
    );

    // ==================================================
    // SEND
    // ==================================================

    const {
      data: sendData,
      error: sendError,
    } = await resend.emails.send({
      from:
        `Tyler | NOCO Growth <${fromEmail}>`,
      to: [
        business.contact_email,
      ],
      subject,
      text:
        business.follow_up_email,
      html:
        htmlMessage,
    });

    if (sendError) {
      console.error(
        "RESEND FOLLOW-UP ERROR:",
        sendError
      );

      return NextResponse.json(
        {
          success: false,
          error:
            sendError.message ||
            "Resend rejected the follow-up.",
        },
        {
          status: 502,
        }
      );
    }

    if (!sendData?.id) {
      console.error(
        "RESEND RETURNED NO FOLLOW-UP EMAIL ID:",
        sendData
      );

      return NextResponse.json(
        {
          success: false,
          error:
            "Resend did not confirm the follow-up was accepted.",
        },
        {
          status: 502,
        }
      );
    }

    console.log(
      "RESEND ACCEPTED FOLLOW-UP:",
      sendData.id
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
    //
    // Only update the CRM after Resend confirms
    // that it accepted the follow-up.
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
        "FOLLOW-UP ACCEPTED BY RESEND BUT CRM UPDATE FAILED:",
        {
          resendEmailId:
            sendData.id,
          error:
            updateError,
        }
      );

      throw new Error(
        `Follow-up was accepted by Resend (ID: ${sendData.id}), but the database update failed: ${updateError.message}`
      );
    }

    // ==================================================
    // RETURN
    // ==================================================

    return NextResponse.json({
      success: true,

      provider:
        "resend",

      emailId:
        sendData.id,

      sentTo:
        business.contact_email,

      followUpNumber:
        newFollowUpCount,

      subject,

      prospect:
        updated,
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