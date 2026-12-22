import { NextResponse } from "next/server";
import { getVariableServer } from "@/lib/variables-action";
import { hasVariableValue } from "@/lib/required-variables";

const MAX_NAMES_PER_REQUEST = 50;

type MissingVariablesRequest = {
  names?: unknown;
};

/**
 * Reports which of the requested variables have no value on the server.
 * Only names are returned, so secret values never leave the server.
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const body = rawBody.trim().length > 0 ? (JSON.parse(rawBody) as MissingVariablesRequest) : {};
    const names = Array.isArray(body.names)
      ? Array.from(
          new Set(
            body.names
              .filter((name): name is string => typeof name === "string")
              .map((name) => name.trim())
              .filter((name) => name.length > 0)
          )
        ).slice(0, MAX_NAMES_PER_REQUEST)
      : [];

    const results = await Promise.all(
      names.map(async (name) => {
        try {
          return hasVariableValue(await getVariableServer<unknown>(name)) ? null : name;
        } catch {
          return name;
        }
      })
    );

    return NextResponse.json({ missing: results.filter((name): name is string => name !== null) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to check variables";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
