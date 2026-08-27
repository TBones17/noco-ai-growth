import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      businessId,
      status,
      emailDiscoveryStatus,
    } = body;

    if (!businessId) {
      return NextResponse.json(
        {
          success: false,
          error:
            "businessId is required.",
        },
        { status: 400 }
      );
    }

    if (
      !status &&
      !emailDiscoveryStatus
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "status or emailDiscoveryStatus is required.",
        },
        { status: 400 }
      );
    }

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

    // ---------------------------------------------
    // VALIDATE BUSINESS EXISTS
    // ---------------------------------------------

    const {
      data: business,
      error: businessError,
    } = await supabase
      .from("businesses")
      .select(`
        id,
        name,
        status,
        email_discovery_status
      `)
      .eq(
        "id",
        businessId
      )
      .single();

    if (
      businessError ||
      !business
    ) {
      throw new Error(
        businessError?.message ||
          "Business not found."
      );
    }

    // ---------------------------------------------
    // BUILD UPDATE OBJECT
    // ---------------------------------------------

    const now =
      new Date().toISOString();

    const updates: Record<
      string,
      unknown
    > = {
      updated_at: now,
    };

    if (status) {
      updates.status =
        status;
    }

    if (
      emailDiscoveryStatus
    ) {
      updates.email_discovery_status =
        emailDiscoveryStatus;

      updates.email_discovery_checked_at =
        now;
    }

    // ---------------------------------------------
    // UPDATE BUSINESS
    // ---------------------------------------------

    const {
      data: updated,
      error: updateError,
    } = await supabase
      .from("businesses")
      .update(
        updates
      )
      .eq(
        "id",
        businessId
      )
      .select(`
        id,
        name,
        status,
        email_discovery_status,
        email_discovery_checked_at,
        updated_at
      `)
      .single();

    if (updateError) {
      throw new Error(
        updateError.message
      );
    }

    return NextResponse.json({
      success: true,
      prospect: updated,
    });
  } catch (error) {
    console.error(
      "STATUS UPDATE ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,

        error:
          error instanceof Error
            ? error.message
            : "Unable to update prospect status.",
      },
      {
        status: 500,
      }
    );
  }
}