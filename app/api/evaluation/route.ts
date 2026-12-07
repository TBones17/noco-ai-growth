import { NextResponse } from "next/server";
import { Resend } from "resend";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      name,
      business,
      email,
      website,
      problem,
      details,
    } = body;

    if (!name || !business || !email || !website || !problem) {
      return NextResponse.json(
        { success: false, error: "Name, business, email, website, and problem are required." },
        { status: 400 }
      );
    }

    const apiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.OUTREACH_FROM_EMAIL;

    if (!apiKey) {
      throw new Error("RESEND_API_KEY is missing.");
    }

    if (!fromEmail) {
      throw new Error("OUTREACH_FROM_EMAIL is missing.");
    }

    const resend = new Resend(apiKey);

    let websiteUrl = String(website).trim();
    if (websiteUrl && !websiteUrl.startsWith("http")) {
      websiteUrl = "https://" + websiteUrl;
    }

    const subject = `Lead capture audit request — ${business}`;

    const text = [
      `Name: ${name}`,
      `Business: ${business}`,
      `Email: ${email}`,
      `Website: ${websiteUrl}`,
      `Biggest lead problem: ${problem}`,
      "",
      "Additional context:",
      details || "None provided",
    ].join("\n");

    const html = `
      <h2>New evaluation request</h2>
      <p><strong>Name:</strong> ${escapeHtml(name)}</p>
      <p><strong>Business:</strong> ${escapeHtml(business)}</p>
      <p><strong>Email:</strong> ${escapeHtml(email)}</p>
      <p><strong>Website:</strong> <a href="${escapeHtml(websiteUrl)}">${escapeHtml(websiteUrl)}</a></p>
      <p><strong>Biggest lead problem:</strong> ${escapeHtml(problem)}</p>
      <p><strong>Additional context:</strong></p>
      <p>${escapeHtml(details || "None provided").replace(/\n/g, "<br />")}</p>
    `;

    const { data, error } = await resend.emails.send({
      from: `NOCO AI Growth <${fromEmail}>`,
      to: ["tyler@nocoaigrowth.com"],
      replyTo: email,
      subject,
      text,
      html,
    });

    if (error) {
      console.error("Resend error:", error);
      return NextResponse.json(
        { success: false, error: error.message || "Failed to send email." },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true, emailId: data?.id });
  } catch (error: unknown) {
    console.error("Evaluation request error:", error);
    const message = error instanceof Error ? error.message : "Unable to submit request.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

function escapeHtml(value: string) {
  return String(value)
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, """)
    .replace(/'/g, "&#039;");
}
