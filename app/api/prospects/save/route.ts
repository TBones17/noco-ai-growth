import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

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
          error: "Missing required prospect information.",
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
          error: "Supabase environment variables are missing.",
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

    const {
      data: existing,
      error: lookupError,
    } = await supabase
      .from("businesses")
      .select("id, name, website, status")
      .eq("website", website)
      .maybeSingle();

    if (lookupError) {
      throw new Error(
        `Prospect lookup failed: ${lookupError.message}`
      );
    }

    if (existing) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        businessId: existing.id,
        message: "Prospect already exists.",
      });
    }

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
      businessId: business.id,
      message: "Prospect saved.",
    });
  } catch (error) {
    console.error("SAVE PROSPECT ERROR:", error);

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