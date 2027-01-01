import {
  compareFindings,
  FINDING_CODES,
  type Finding,
  meetsThreshold,
  type Severity,
  SeveritySchema,
} from '@repokernel/core';
import { UsageError } from './cli.js';

export type RuleOverride = Severity | 'ignore';
export type RuleOverrides = Readonly<Record<string, RuleOverride>>;

// A project that failed to parse was never fully validated, so relaxing these would pass it unseen.
const LOCKED_CODES: ReadonlySet<string> = new Set([
  FINDING_CODES.CONFIG_INVALID,
  FINDING_CODES.PARSER_FAILURE,
]);

/**
 * Parse repeated `--rule CODE=SEVERITY` entries. The last entry for a code wins.
 * Unknown codes are an error, not a warning: a typo here would quietly change the gate.
 */
export function parseRuleOverridesOrThrow(
  name: string,
  entries: readonly string[] | undefined,
): RuleOverrides | undefined {
  if (entries === undefined || entries.length === 0) return undefined;
  const overrides = new Map<string, RuleOverride>();
  for (const entry of entries) {
    const separator = entry.indexOf('=');
    const code = entry.slice(0, Math.max(separator, 0)).trim();
    const override = parseOverride(entry.slice(separator + 1).trim());
    if (code.length === 0 || override === null) {
      throw new UsageError(`invalid ${name} value "${entry}" (use CODE=P0|P1|P2|P3|ignore)`);
    }
    if (!Object.hasOwn(FINDING_CODES, code)) {
      throw new UsageError(
        `invalid ${name} value "${entry}": unknown code (run \`rk explain\` to list valid codes)`,
      );
    }
    if (LOCKED_CODES.has(code)) {
      throw new UsageError(`invalid ${name} value "${entry}": ${code} cannot be overridden`);
    }
    overrides.set(code, override);
  }
  return Object.fromEntries(overrides);
}

export function applyRuleOverrides(
  findings: readonly Finding[],
  overrides: RuleOverrides,
  options: { readonly raiseOnly: boolean },
): Finding[] {
  return findings
    .flatMap((finding) => {
      const override = overrides[finding.code];
      if (override === undefined) return [finding];
      if (options.raiseOnly && !raises(override, finding.severity)) return [finding];
      return override === 'ignore' ? [] : [{ ...finding, severity: override }];
    })
    .sort(compareFindings);
}

function raises(override: RuleOverride, severity: Severity): boolean {
  return override !== 'ignore' && meetsThreshold(override, severity);
}

export function formatRuleOverrides(overrides: RuleOverrides): string {
  return Object.entries(overrides)
    .map(([code, override]) => `${code}=${override}`)
    .join(', ');
}

function parseOverride(value: string): RuleOverride | null {
  if (value === 'ignore') return value;
  const parsed = SeveritySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
