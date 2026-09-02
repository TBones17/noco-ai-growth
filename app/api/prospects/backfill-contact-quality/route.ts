import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

type ContactGrade = {
  quality: "A" | "B" | "C" | "D" | "F";
  reason: string;
  source: string;
  verified: boolean;
};

function gradeContact(
  email: string | null,
  name: string | null,
  title: string | null,
  existingSource: string | null
): ContactGrade {
  if (!email) {
    return {
      quality: "F",
      reason: "No usable email address is available.",
      source: existingSource || "none",
      verified: false,
    };
  }

  const lowerEmail = email.toLowerCase();

  const localPart =
    lowerEmail.split("@")[0] || "";

  const lowerTitle =
    (title || "").toLowerCase();

  // --------------------------------------------------
  // A — OWNER / EXECUTIVE
  // --------------------------------------------------

  const executiveTitles = [
    "owner",
    "founder",
    "co-founder",
    "ceo",
    "president",
    "principal",
    "managing partner",
    "partner",
  ];

  const isExecutive =
    executiveTitles.some((value) =>
      lowerTitle.includes(value)
    );

  if (name && title && isExecutive) {
    return {
      quality: "A",
      reason: `${name} is identified as ${title}, making this a high-priority decision-maker contact.`,
      source: existingSource || "saved",
      verified: true,
    };
  }

  // --------------------------------------------------
  // B — OTHER DECISION-MAKER
  // --------------------------------------------------

  const decisionMakerTitles = [
    "general manager",
    "manager",
    "director",
    "operations",
    "marketing",
    "sales",
    "business development",
  ];

  const isDecisionMaker =
    decisionMakerTitles.some((value) =>
      lowerTitle.includes(value)
    );

  if (
    name &&
    title &&
    isDecisionMaker
  ) {
    return {
      quality: "B",
      reason: `${name} is identified as ${title}, which appears to be a relevant business decision-maker.`,
      source: existingSource || "saved",
      verified: true,
    };
  }

  // --------------------------------------------------
  // D — GENERIC BUSINESS INBOX
  // --------------------------------------------------

  const genericPrefixes = [
    "info",
    "office",
    "contact",
    "hello",
    "support",
    "service",
    "sales",
    "admin",
    "customerservice",
    "customer.service",
    "help",
    "team",
    "dispatch",
    "booking",
    "appointments",
    "estimate",
    "estimates",
  ];

  const isGeneric =
    genericPrefixes.some(
      (prefix) =>
        localPart === prefix ||
        localPart.startsWith(
          `${prefix}.`
        ) ||
        localPart.startsWith(
          `${prefix}_`
        ) ||
        localPart.startsWith(
          `${prefix}-`
        )
    );

  if (isGeneric) {
    return {
      quality: "D",
      reason:
        "This is a generic business inbox rather than a named decision-maker address.",
      source: existingSource || "saved",
      verified: false,
    };
  }

  // --------------------------------------------------
  // C — NAMED / NON-GENERIC CONTACT
  // --------------------------------------------------

  if (name) {
    return {
      quality: "C",
      reason:
        title
          ? `${name} is a named contact with the title ${title}, but the role was not classified as a primary decision-maker.`
          : `${name} is a named contact, but no decision-maker title is available.`,
      source: existingSource || "saved",
      verified: false,
    };
  }

  // Email appears personal/non-generic but we do not
  // know who owns it.
  return {
    quality: "C",
    reason:
      "The email appears to be a non-generic business address, but the contact identity or role has not been confirmed.",
    source: existingSource || "saved",
    verified: false,
  };
}

export async function POST() {
  try {
    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (
      !supabaseUrl ||
      !serviceRoleKey
    ) {
      throw new Error(
        "Supabase environment variables are missing."
      );
    }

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

    // --------------------------------------------------
    // LOAD ALL BUSINESSES WITH EMAILS
    // --------------------------------------------------

    const {
      data: businesses,
      error: loadError,
    } = await supabase
      .from("businesses")
      .select(`
        id,
        name,
        contact_email,
        contact_name,
        contact_title,
        contact_source,
        contact_quality
      `)
      .not(
        "contact_email",
        "is",
        null
      );

    if (loadError) {
      throw new Error(
        `Unable to load businesses: ${loadError.message}`
      );
    }

    let updated = 0;
    let failed = 0;

    const results: any[] = [];

    // --------------------------------------------------
    // GRADE EACH CONTACT
    // --------------------------------------------------

    for (
      const business of
        businesses || []
    ) {
      try {
        const grade =
          gradeContact(
            business.contact_email,
            business.contact_name,
            business.contact_title,
            business.contact_source
          );

        const {
          error: updateError,
        } = await supabase
          .from("businesses")
          .update({
            contact_quality:
              grade.quality,

            contact_quality_reason:
              grade.reason,

            contact_source:
              grade.source,

            contact_verified:
              grade.verified,
          })
          .eq(
            "id",
            business.id
          );

        if (updateError) {
          throw updateError;
        }

        updated++;

        results.push({
          id: business.id,
          business:
            business.name,

          email:
            business.contact_email,

          quality:
            grade.quality,

          reason:
            grade.reason,

          source:
            grade.source,

          verified:
            grade.verified,
        });
      } catch (error) {
        failed++;

        results.push({
          id: business.id,

          business:
            business.name,

          success: false,

          error:
            error instanceof Error
              ? error.message
              : "Unable to grade contact.",
        });
      }
    }

    // --------------------------------------------------
    // RETURN RESULTS
    // --------------------------------------------------

    return NextResponse.json({
      success: true,

      processed:
        businesses?.length || 0,

      updated,

      failed,

      results,
    });
  } catch (error) {
    console.error(
      "CONTACT QUALITY BACKFILL ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        error:
          error instanceof Error
            ? error.message
            : "Unable to backfill contact quality.",
      },
      {
        status: 500,
      }
    );
  }
}