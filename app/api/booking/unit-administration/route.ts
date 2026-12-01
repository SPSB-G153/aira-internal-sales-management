import { NextResponse } from "next/server";
import { findSavedUnitAdministration } from "@/lib/actions/sales";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const unit = new URL(request.url).searchParams.get("unit")?.trim() ?? "";
  const headers = { "Cache-Control": "private, no-store" };
  if (!unit || unit.length > 40) {
    return NextResponse.json({ administration: null }, { headers });
  }
  try {
    const administration = await findSavedUnitAdministration(unit);
    return NextResponse.json({ administration }, { headers });
  } catch {
    return NextResponse.json({ administration: null }, { status: 503, headers });
  }
}
