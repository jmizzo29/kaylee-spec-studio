import { parseAndCheck } from "./parser";
import { specCardFromScript } from "./spec-card";
import type { CheckResult, SpecCard } from "./types";

export function checkKle(source: string): CheckResult {
  const trimmed = source.trim();
  if (!trimmed) {
    return {
      ok: false,
      report: "Paste a .kle contract or pick a starter.",
      issues: [{ line: 0, message: "Paste a .kle contract or pick a starter." }],
      script: null,
    };
  }
  const { issues, script } = parseAndCheck(source);
  if (!script) {
    return {
      ok: false,
      report: issues.map((item) => item.message).join("\n"),
      issues,
      script: null,
    };
  }
  return { ok: true, report: "complete", issues: [], script };
}

export function readSpecCard(source: string): { ok: boolean; card: SpecCard | null; report: string } {
  const result = checkKle(source);
  if (!result.ok || !result.script) {
    return {
      ok: false,
      card: null,
      report: `This script does not pass kaylee check, so it is not read back. The check says:\n${result.report}`,
    };
  }
  return { ok: true, card: specCardFromScript(result.script), report: "complete" };
}
