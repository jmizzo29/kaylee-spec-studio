import { fetchAuthSession } from "aws-amplify/auth/server";
import { NextResponse, type NextRequest } from "next/server";
import { checkKle } from "@/lib/kle/check";
import { assertPublicHttpUrl, verifyAgainstUrl } from "@/lib/kle/verify-http";
import { runWithAmplifyServerContext } from "@/utils/amplify-server-utils";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const signedIn = await runWithAmplifyServerContext({
    nextServerContext: { request, response },
    operation: async (context) => (await fetchAuthSession(context)).tokens !== undefined,
  });
  if (!signedIn) {
    return NextResponse.json({ error: "Sign in to run live contract checks." }, { status: 401 });
  }

  let payload: { source?: string; targetUrl?: string };
  try {
    payload = (await request.json()) as { source?: string; targetUrl?: string };
  } catch {
    return NextResponse.json({ error: "Send JSON with the contract and target URL." }, { status: 400 });
  }

  const source = payload.source ?? "";
  const targetUrl = (payload.targetUrl ?? "").trim();
  const checked = checkKle(source);
  if (!checked.ok || !checked.script) {
    return NextResponse.json(
      { error: "The contract must pass the checker before live verification.", report: checked.report },
      { status: 400 },
    );
  }

  const urlProblem = assertPublicHttpUrl(targetUrl, request.url);
  if (urlProblem) {
    return NextResponse.json({ error: urlProblem }, { status: 400 });
  }

  try {
    const result = await verifyAgainstUrl(checked.script, targetUrl, request.url);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Verification could not finish.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
