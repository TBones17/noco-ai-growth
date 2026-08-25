import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const allowedStatuses = [
  "new_lead",
  "audited",
  "qualified",
  "contacted",
  "follow_up",
  "meeting",
  "won",
  "lost",
];

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      businessId,
      status,
      nextFollowUpAt,
      notes,
    } = body;

    if (!businessId || !status) {
      return NextResponse.json(
        {
          success: false,
          error: "businessId and status are required.",
        },
        { status: 400 }
      );
    }

    if (!allowedStatuses.includes(status)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid status.",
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

    const updateData: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };

    // Automatically stamp the last-contacted time.
    if (status === "contacted") {
      updateData.last_contacted_at =
        new Date().toISOString();
    }

    // Optional follow-up date.
    if (nextFollowUpAt !== undefined) {
      updateData.next_follow_up_at =
        nextFollowUpAt || null;
    }

    // Optional notes.
    if (notes !== undefined) {
      updateData.notes =
        notes || null;
    }

    const {
      data,
      error,
    } = await supabase
      .from("businesses")
      .update(updateData)
      .eq("id", businessId)
      .select(
        `
        id,
        status,
        last_contacted_at,
        next_follow_up_at,
        notes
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
      "STATUS UPDATE ERROR:",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to update status.",
      },
      { status: 500 }
    );
  }
}