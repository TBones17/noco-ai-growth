import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      businessId,
      nextFollowUpAt,
    } = body;

    if (!businessId || !nextFollowUpAt) {
      return NextResponse.json(
        {
          success: false,
          error:
            "businessId and nextFollowUpAt are required.",
        },
        { status: 400 }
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
      data,
      error,
    } = await supabase
      .from("businesses")
      .update({
        next_follow_up_at:
          nextFollowUpAt,
        status: "follow_up",
        updated_at:
          new Date().toISOString(),
      })
      .eq("id", businessId)
      .select(
        `
        id,
        status,
        next_follow_up_at
        `
      )
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return NextResponse.json({
      success: true,
      business: data,
    });
  } catch (error) {
    console.error(
      "FOLLOW-UP ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to schedule follow-up.",
      },
      { status: 500 }
    );
  }
}