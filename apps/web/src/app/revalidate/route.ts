import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedRevalidate } from "@/lib/revalidate-auth";

export const dynamic = "force-dynamic";

function noStoreHeaders(extra?: Record<string, string>): HeadersInit {
  return {
    "Cache-Control": "no-store",
    ...extra,
  };
}

function rejectNonPost() {
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: noStoreHeaders() },
    );
  }
  return NextResponse.json(
    { error: "Method not allowed" },
    { status: 405, headers: noStoreHeaders({ Allow: "POST" }) },
  );
}

export async function POST(request: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: noStoreHeaders() },
    );
  }

  const headerValue = request.headers.get("x-revalidate-secret");
  if (!isAuthorizedRevalidate(headerValue, secret)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: noStoreHeaders() },
    );
  }

  revalidateTag("portfolio-content");
  revalidateTag("github-data");
  revalidatePath("/");

  return NextResponse.json(
    { revalidated: true },
    { status: 200, headers: noStoreHeaders() },
  );
}

export function GET() {
  return rejectNonPost();
}

export function HEAD() {
  return rejectNonPost();
}

export function PUT() {
  return rejectNonPost();
}

export function PATCH() {
  return rejectNonPost();
}

export function DELETE() {
  return rejectNonPost();
}

export function OPTIONS() {
  return rejectNonPost();
}
