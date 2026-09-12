import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function normalizeDomain(value?: string | null) {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(
      value.startsWith("http")
        ? value
        : `https://${value}`
    );

    return url.hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return value
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0]
      .trim();
  }
}

function normalizeBusinessName(value?: string | null) {
  if (!value) {
    return "";
  }

  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(
      /\b(llc|inc|incorporated|corp|corporation|co|company|ltd)\b/g,
      ""
    )
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      business_name,
      website,
      city,
    } = body;

    if (!business_name || !website || !city) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Missing required prospect information.",
        },
        { status: 400 }
      );
    }

    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Supabase environment variables are missing.",
        },
        { status: 500 }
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
    // NORMALIZE INCOMING PROSPECT
    // ==================================================

    const incomingDomain =
      normalizeDomain(website);

    const incomingName =
      normalizeBusinessName(
        business_name
      );

    // ==================================================
    // LOAD EXISTING BUSINESSES
    // ==================================================

    const {
      data: existingBusinesses,
      error: lookupError,
    } = await supabase
      .from("businesses")
      .select(`
        id,
        name,
        website,
        city,
        status,
        contact_email,
        outreach_status,
        outreach_sent_at,
        next_follow_up_at,
        follow_up_count,
        replied_at,
        do_not_contact
      `);

    if (lookupError) {
      throw new Error(
        `Prospect lookup failed: ${lookupError.message}`
      );
    }

    // ==================================================
    // FIND DOMAIN MATCH
    // ==================================================

    const domainMatch =
      (
        existingBusinesses || []
      ).find((business) => {
        const existingDomain =
          normalizeDomain(
            business.website
          );

        return (
          incomingDomain &&
          existingDomain &&
          incomingDomain ===
            existingDomain
        );
      });

    if (domainMatch) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        duplicateReason:
          "website_domain",

        businessId:
          domainMatch.id,

        existingBusiness: {
          id:
            domainMatch.id,

          name:
            domainMatch.name,

          website:
            domainMatch.website,

          city:
            domainMatch.city,

          status:
            domainMatch.status,

          contact_email:
            domainMatch.contact_email,

          outreach_status:
            domainMatch.outreach_status,

          outreach_sent_at:
            domainMatch.outreach_sent_at,

          next_follow_up_at:
            domainMatch.next_follow_up_at,

          follow_up_count:
            domainMatch.follow_up_count ||
            0,

          replied_at:
            domainMatch.replied_at,

          do_not_contact:
            domainMatch.do_not_contact,
        },

        message:
          domainMatch.outreach_status ===
          "sent"
            ? `${domainMatch.name} is already in the CRM and has already been contacted.`
            : `${domainMatch.name} is already in the CRM.`,
      });
    }

    // ==================================================
    // FIND BUSINESS NAME MATCH
    // ==================================================

    const nameMatch =
      (
        existingBusinesses || []
      ).find((business) => {
        const existingName =
          normalizeBusinessName(
            business.name
          );

        return (
          incomingName &&
          existingName &&
          incomingName ===
            existingName
        );
      });

    if (nameMatch) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        duplicateReason:
          "business_name",

        businessId:
          nameMatch.id,

        existingBusiness: {
          id:
            nameMatch.id,

          name:
            nameMatch.name,

          website:
            nameMatch.website,

          city:
            nameMatch.city,

          status:
            nameMatch.status,

          contact_email:
            nameMatch.contact_email,

          outreach_status:
            nameMatch.outreach_status,

          outreach_sent_at:
            nameMatch.outreach_sent_at,

          next_follow_up_at:
            nameMatch.next_follow_up_at,

          follow_up_count:
            nameMatch.follow_up_count ||
            0,

          replied_at:
            nameMatch.replied_at,

          do_not_contact:
            nameMatch.do_not_contact,
        },

        message:
          nameMatch.outreach_status ===
          "sent"
            ? `${nameMatch.name} appears to already exist in the CRM and has already been contacted.`
            : `${nameMatch.name} appears to already exist in the CRM.`,
      });
    }

    // ==================================================
    // CREATE NEW PROSPECT
    // ==================================================

    const {
      data: business,
      error: insertError,
    } = await supabase
      .from("businesses")
      .insert({
        name: business_name,
        website,
        city,
        state: "Colorado",
        industry: "HVAC",
        status: "new_lead",
      })
      .select("id")
      .single();

    if (insertError) {
      throw new Error(
        `Prospect insert failed: ${insertError.message}`
      );
    }

    return NextResponse.json({
      success: true,
      duplicate: false,
      duplicateReason: null,
      businessId:
        business.id,
      message:
        "Prospect saved.",
    });
  } catch (error) {
    console.error(
      "SAVE PROSPECT ERROR:",
      error
    );

    const message =
      error instanceof Error
        ? error.message
        : "Unknown save-prospect error.";

    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      { status: 500 }
    );
  }
}