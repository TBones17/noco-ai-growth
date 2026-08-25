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
    const body = await request.json();

    const {
      businessId,
      to,
      subject,
      message,
    } = body;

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
        {
          status: 400,
        }
      );
    }

    const apiKey =
      process.env.MAILERSEND_API_KEY;

    const fromEmail =
      process.env.OUTREACH_FROM_EMAIL;

    if (!apiKey) {
      throw new Error(
        "MAILERSEND_API_KEY is missing from .env.local"
      );
    }

    if (!fromEmail) {
      throw new Error(
        "OUTREACH_FROM_EMAIL is missing from .env.local"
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

    // ----------------------------------------
    // MAILERSEND CLIENT
    // ----------------------------------------

    const mailerSend =
      new MailerSend({
        apiKey,
      });

    const sentFrom =
      new Sender(
        fromEmail,
        "NOCO AI Growth"
      );

    const recipients = [
      new Recipient(to),
    ];

    const htmlMessage =
      message
        .split("\n")
        .map(
          (line: string) =>
            `<p>${escapeHtml(line)}</p>`
        )
        .join("");

    const emailParams =
      new EmailParams()
        .setFrom(sentFrom)
        .setTo(recipients)
        .setSubject(subject)
        .setText(message)
        .setHtml(htmlMessage);

    console.log(
      "SENDING EMAIL TO:",
      to
    );

    // ----------------------------------------
    // SEND EMAIL
    // ----------------------------------------

    const result =
      await mailerSend.email.send(
        emailParams
      );

    console.log(
      "MAILERSEND RESULT:",
      result
    );

    // ----------------------------------------
    // UPDATE PROSPECT STATUS
    // ----------------------------------------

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

    const now =
      new Date().toISOString();

    const {
      error: updateError,
    } = await supabase
      .from("businesses")
      .update({
        status: "contacted",
        last_contacted_at: now,
        updated_at: now,
      })
      .eq("id", businessId);

    if (updateError) {
      console.error(
        "EMAIL SENT BUT STATUS UPDATE FAILED:",
        updateError
      );
    }

    return NextResponse.json({
      success: true,
      sentTo: to,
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
        error as Record<string, any>;

      message =
        anyError?.body?.message ||
        anyError?.response?.body?.message ||
        anyError?.message ||
        JSON.stringify(error);
    }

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