import { NextResponse } from "next/server";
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
    // MARK REPLIED
    // ==================================================

    const now =
      new Date().toISOString();

    const {
      data: updated,
      error: updateError,
    } = await supabase
      .from("businesses")
      .update({
        replied_at:
          now,

        next_follow_up_at:
          null,

        follow_up_email:
          null,

        follow_up_generated_at:
          null,

        status:
          "replied",

        updated_at:
          now,
      })
      .eq(
        "id",
        businessId
      )
      .select(`
        id,
        name,
        status,
        replied_at,
        next_follow_up_at
      `)
      .maybeSingle();

    if (updateError) {
      throw new Error(
        `Unable to mark prospect as replied: ${updateError.message}`
      );
    }

    // ==================================================
    // RETURN
    // ==================================================

    return NextResponse.json({
      success: true,

      prospect:
        updated,
    });
  } catch (error) {
    console.error(
      "MARK REPLIED ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        error:
          error instanceof Error
            ? error.message
            : "Unable to mark prospect as replied.",
      },
      {
        status: 500,
      }
    );
  }
}