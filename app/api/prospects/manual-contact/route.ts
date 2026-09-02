import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const businessId =
      typeof body?.businessId === "string"
        ? body.businessId.trim()
        : "";
    const email =
      typeof body?.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    if (!businessId || !email) {
      return NextResponse.json(
        {
          success: false,
          error: "businessId and email are required.",
        },
        { status: 400 }
      );
    }

    const emailPattern =
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email)) {
      return NextResponse.json(
        {
          success: false,
          error: "Enter a valid email address.",
        },
        { status: 400 }
      );
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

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

    const { data: business, error: businessError } =
      await supabase
        .from("businesses")
        .select("id, name, do_not_contact, outreach_status")
        .eq("id", businessId)
        .maybeSingle();

    if (businessError) {
      throw new Error(businessError.message);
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
          error: "This prospect is marked Do Not Contact.",
        },
        { status: 400 }
      );
    }

    if (business.outreach_status === "sent") {
      return NextResponse.json(
        {
          success: false,
          error: "Outreach has already been sent to this prospect.",
        },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();

    const { data: updated, error: updateError } =
      await supabase
        .from("businesses")
        .update({
          contact_email: email,
          contact_name: null,
          contact_title: null,
          contact_linkedin: null,
          contact_quality: "D",
          contact_quality_reason:
            "Manually researched business email; usable for outreach but not independently verified or tied to a confirmed decision-maker.",
          contact_source: "manual",
          contact_verified: false,
          email_discovery_status: "found",
          email_discovery_checked_at: now,
          outreach_status: null,
          outreach_subject: null,
          outreach_email: null,
          outreach_generated_at: null,
          updated_at: now,
        })
        .eq("id", businessId)
        .select(
          "id, name, contact_email, contact_quality, contact_quality_reason, contact_source, contact_verified, email_discovery_status"
        )
        .single();

    if (updateError) {
      throw new Error(updateError.message);
    }

    return NextResponse.json({
      success: true,
      contact: updated,
    });
  } catch (error: unknown) {
    console.error("SAVE MANUAL CONTACT ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to save manual contact.",
      },
      { status: 500 }
    );
  }
}