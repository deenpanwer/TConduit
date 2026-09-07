import { NextRequest, NextResponse } from "next/server";
import { generateSDRPitch } from "@/app/(app)/sdr/actions";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { lead, weather } = body;

    if (!lead || !lead.companyName) {
      return NextResponse.json(
        { error: "Lead information with companyName is required" },
        { status: 400 }
      );
    }

    const battlecard = await generateSDRPitch(lead, weather);
    if (!battlecard) {
      return NextResponse.json(
        { error: "Could not reach AI services to generate real briefing. Please click Retry." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      battlecard,
    });
  } catch (err: any) {
    console.warn("[SDR Generate Pitch API] Warning:", err?.message || err);
    return NextResponse.json(
      { error: err?.message || "Failed to generate pitch" },
      { status: 500 }
    );
  }
}
