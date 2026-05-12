import { NextResponse } from "next/server";
import { readMeta } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const meta = await readMeta(id);
    return NextResponse.json(meta);
  } catch {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
}
