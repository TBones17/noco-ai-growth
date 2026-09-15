import { NextResponse } from "next/server";
import {
  MailerSend,
  EmailParams,
  Sender,
  Recipient,
} from "mailersend";
import { createClient } from "@supabase/supabase-js";

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      businessId,
      to,
      subject,
      message,
    } = body;

    // ----------------------------------
    // VALIDATE REQUEST
    // ----------------------------------

    if (
      !businessId ||
      !to ||
      !subject ||
      !message
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "businessId, to, subject and message are required.",
        },
        { status: 400 }
      );
    }

    const requestedRecipient =
      normalizeEmail(to);

    // ----------------------------------
    // ENVIRONMENT VARIABLES
    // ----------------------------------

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

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error(
        "Supabase environment variables are missing."
      );
    }

    // ----------------------------------
    // SUPABASE CLIENT
    // ----------------------------------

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

    // ----------------------------------
    // LOAD PROSPECT
    // ----------------------------------

    const {
      data: business,
      error: businessError,
    } = await supabase
      .from("businesses")
      .select(
        `
        id,
        name,
        contact_email,
        do_not_contact,
        outreach_status,
        outreach_sent_at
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

    // ----------------------------------
    // DO NOT CONTACT CHECK
    // ----------------------------------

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

    // ----------------------------------
    // DUPLICATE INITIAL OUTREACH CHECK
    // ----------------------------------
    //
    // Either field is sufficient evidence
    // that initial outreach already occurred.
    // ----------------------------------

    if (
      business.outreach_status ===
        "sent" ||
      Boolean(
        business.outreach_sent_at
      )
    ) {
      console.warn(
        `BLOCKED DUPLICATE OUTREACH: ${business.name} (${business.id})`
      );

      return NextResponse.json(
        {
          success: false,
          alreadySent: true,
          error:
            "Initial outreach has already been sent to this prospect. Duplicate send blocked.",
        },
        { status: 409 }
      );
    }

    // ----------------------------------
    // SAVED CONTACT REQUIRED
    // ----------------------------------

    if (!business.contact_email) {
      console.warn(
        `BLOCKED OUTREACH WITHOUT SAVED CONTACT: ${business.name} (${business.id})`
      );

      return NextResponse.json(
        {
          success: false,
          error:
            "This prospect does not have a saved contact email. Save the contact before sending outreach.",
        },
        { status: 409 }
      );
    }

    const savedRecipient =
      normalizeEmail(
        business.contact_email
      );

    // ----------------------------------
    // RECIPIENT INTEGRITY CHECK
    // ----------------------------------
    //
    // Never allow the send request to pair
    // one business ID with another business's
    // email address.
    //
    // If the recipient needs to change, update
    // the CRM contact first, then send.
    // ----------------------------------

    if (
      requestedRecipient !==
      savedRecipient
    ) {
      console.warn(
        `BLOCKED RECIPIENT MISMATCH: ${business.name} (${business.id}) saved=${savedRecipient} requested=${requestedRecipient}`
      );

      return NextResponse.json(
        {
          success: false,
          recipientMismatch: true,
          error:
            "Recipient does not match this prospect's saved contact email. Update the prospect contact first, then send outreach.",
        },
        { status: 409 }
      );
    }

    // ----------------------------------
    // MAILERSEND CLIENT
    // ----------------------------------

    const mailerSend =
      new MailerSend({
        apiKey,
      });

    const sentFrom =
      new Sender(
        fromEmail,
        "Tyler | NOCO Growth"
      );

    // IMPORTANT:
    // Send to the CRM's saved recipient,
    // not directly to caller-provided input.
    const recipients = [
      new Recipient(
        savedRecipient
      ),
    ];

    // ----------------------------------
    // BUILD HTML EMAIL
    // ----------------------------------

    const htmlMessage =
      message
        .split("\n")
        .map((line: string) => {
          if (!line.trim()) {
            return "<br />";
          }

          return `<p>${escapeHtml(
            line
          )}</p>`;
        })
        .join("");

    const emailParams =
      new EmailParams()
        .setFrom(sentFrom)
        .setTo(recipients)
        .setSubject(subject)
        .setText(message)
        .setHtml(htmlMessage);

    console.log(
      `SENDING OUTREACH: ${business.name} -> ${savedRecipient}`
    );

    // ----------------------------------
    // SEND EMAIL
    // ----------------------------------

    const result =
      await mailerSend.email.send(
        emailParams
      );

    console.log(
      "MAILERSEND RESULT:",
      result
    );

    // ----------------------------------
    // CREATE FOLLOW-UP DATE
    // ----------------------------------

    const now =
      new Date();

    const followUpDate =
      new Date(now);

    followUpDate.setDate(
      followUpDate.getDate() + 5
    );

    // ----------------------------------
    // UPDATE CRM / PROSPECT
    // ----------------------------------
    //
    // We intentionally DO NOT update
    // contact_email here.
    //
    // Sending outreach should record the
    // send, not silently change who the
    // prospect's contact is.
    // ----------------------------------

    const {
      data: updated,
      error: updateError,
    } = await supabase
      .from("businesses")
      .update({
        status: "contacted",

        outreach_status: "sent",

        outreach_sent_at:
          now.toISOString(),

        last_contacted_at:
          now.toISOString(),

        next_follow_up_at:
          followUpDate.toISOString(),

        updated_at:
          now.toISOString(),
      })
      .eq("id", businessId)
      .select(
        `
        id,
        name,
        contact_email,
        status,
        outreach_status,
        outreach_sent_at,
        last_contacted_at,
        next_follow_up_at
        `
      )
      .single();

    if (updateError) {
      console.error(
        "EMAIL SENT BUT CRM UPDATE FAILED:",
        updateError
      );

      throw new Error(
        `Email sent, but database update failed: ${updateError.message}`
      );
    }

    // ----------------------------------
    // SUCCESS RESPONSE
    // ----------------------------------

    return NextResponse.json({
      success: true,

      sentTo:
        savedRecipient,

      prospect:
        updated,

      result:
        result ?? null,
    });
  } catch (error: unknown) {
    console.error(
      "SEND EMAIL FULL ERROR:",
      error
    );

    let message =
      "Unable to send email.";

    if (
      error &&
      typeof error === "object"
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
        JSON.stringify(error);
    }

    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      { status: 500 }
    );
  }
}

function escapeHtml(
  value: string
) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}