import { afterAll, describe, expect, it } from 'vitest';
import { runValidateCommand } from '../src/commands/validate.js';
import { runWarningsBaselineCommand } from '../src/commands/warnings.js';
import { parseRuleOverridesOrThrow } from '../src/util/ruleOverrides.js';
import { cleanupAllFixtures, defaultConfigYaml, fm, makeFixture } from './helpers/fixture.js';

afterAll(cleanupAllFixtures);

const orphanSprint = [
  { path: 'repokernel.config.yaml', content: defaultConfigYaml() },
  {
    path: 'sprints/S-001.md',
    content: fm({
      id: 'S-001',
      title: 's',
      epic_id: 'E-999',
      status: 'planned',
      lane: 'main',
    }),
  },
];

interface Payload {
  readonly findings: ReadonlyArray<{ readonly code: string; readonly severity: string }>;
  readonly rule_overrides?: Record<string, string>;
}

describe('parseRuleOverridesOrThrow', () => {
  it('returns undefined when no rule is given', () => {
    expect(parseRuleOverridesOrThrow('--rule', undefined)).toBeUndefined();
    expect(parseRuleOverridesOrThrow('--rule', [])).toBeUndefined();
  });

  it('keeps the last entry for a repeated code', () => {
    expect(
      parseRuleOverridesOrThrow('--rule', ['SPRINT_WITHOUT_EPIC=P2', 'SPRINT_WITHOUT_EPIC=ignore']),
    ).toEqual({ SPRINT_WITHOUT_EPIC: 'ignore' });
  });

  it.each(['SPRINT_WITHOUT_EPIC', 'SPRINT_WITHOUT_EPIC=', 'SPRINT_WITHOUT_EPIC=P9', '=P1'])(
    'rejects malformed entry %s',
    (entry) => {
      expect(() => parseRuleOverridesOrThrow('--rule', [entry])).toThrow(/CODE=P0\|P1\|P2\|P3/);
    },
  );

  it.each(['NOT_A_CODE=P1', 'toString=P1'])('rejects unknown code in %s', (entry) => {
    expect(() => parseRuleOverridesOrThrow('--rule', [entry])).toThrow(/unknown code/);
  });

  it.each(['CONFIG_INVALID=ignore', 'PARSER_FAILURE=P3'])('refuses to relax %s', (entry) => {
    expect(() => parseRuleOverridesOrThrow('--rule', [entry])).toThrow(/cannot be overridden/);
  });
});

describe('validate with rule overrides', () => {
  it('lets a demoted finding pass the threshold but still reports it', async () => {
    const cwd = await makeFixture(orphanSprint);
    const before = await runValidateCommand({ cwd, json: true, failOn: 'P1' });
    expect(before.exitCode).toBe(1);

    const result = await runValidateCommand({
      cwd,
      json: true,
      failOn: 'P1',
      ruleOverrides: { SPRINT_WITHOUT_EPIC: 'P3' },
    });
    const payload = JSON.parse(result.stdout) as Payload;
    const finding = payload.findings.find((f) => f.code === 'SPRINT_WITHOUT_EPIC');
    expect(finding?.severity).toBe('P3');
    expect(payload.rule_overrides).toEqual({ SPRINT_WITHOUT_EPIC: 'P3' });
    expect(payload.findings.filter((f) => f.severity === 'P0' || f.severity === 'P1')).toEqual([]);
    expect(result.exitCode).toBe(0);
  });

  it('drops an ignored finding and names the override in text output', async () => {
    const cwd = await makeFixture(orphanSprint);
    const result = await runValidateCommand({
      cwd,
      json: false,
      failOn: 'P1',
      ruleOverrides: { SPRINT_WITHOUT_EPIC: 'ignore' },
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Rule overrides: SPRINT_WITHOUT_EPIC=ignore');
    expect(result.stdout.match(/SPRINT_WITHOUT_EPIC/g)).toHaveLength(1);
  });

  it('can raise, but not lower or drop, what stopped the project from loading', async () => {
    const cwd = await makeFixture([
      { path: 'repokernel.config.yaml', content: `${defaultConfigYaml()}  next: NEXT.md\n` },
      { path: 'NEXT.md', content: fm({ lane: 'main', slots: 2 }) },
    ]);
    const run = (override: 'P0' | 'P3' | 'ignore') =>
      runValidateCommand({
        cwd,
        json: true,
        failOn: override === 'P0' ? 'P0' : 'P1',
        ruleOverrides: { NEXT_MD_WRONG_SLOT_COUNT: override },
      });
    const [raised, lowered, ignored] = await Promise.all([run('P0'), run('P3'), run('ignore')]);
    const severities = (stdout: string) =>
      (JSON.parse(stdout) as Payload).findings
        .filter((f) => f.code === 'NEXT_MD_WRONG_SLOT_COUNT')
        .map((f) => f.severity);

    expect(severities(raised.stdout)).toEqual(['P0']);
    expect(severities(lowered.stdout)).toEqual(['P1']);
    expect(severities(ignored.stdout)).toEqual(['P1']);
    expect([raised, lowered, ignored].map((r) => r.exitCode)).toEqual([1, 1, 1]);
  });

  it('keeps a duplicate ID failure and says overrides can only raise severity', async () => {
    const cwd = await makeFixture([
      ...orphanSprint,
      {
        path: 'sprints/S-001-copy.md',
        content: fm({
          id: 'S-001',
          title: 'copy',
          epic_id: 'E-999',
          status: 'planned',
          lane: 'main',
        }),
      },
    ]);
    const result = await runValidateCommand({
      cwd,
      json: false,
      failOn: 'P1',
      ruleOverrides: { DUPLICATE_SPRINT_ID: 'ignore' },
    });
    expect(result.stdout).toContain('sprint id "S-001" appears 2 times');
    expect(result.stdout).toContain('they can only raise severity');
    expect(result.exitCode).toBe(1);
  });

  it('sorts findings by their new severity', async () => {
    const cwd = await makeFixture(orphanSprint);
    const before = JSON.parse(
      (await runValidateCommand({ cwd, json: true, failOn: 'P1' })).stdout,
    ) as Payload;
    const last = before.findings.at(-1);
    if (last === undefined || last.code === 'SPRINT_WITHOUT_EPIC') {
      throw new Error('fixture needs a second finding after SPRINT_WITHOUT_EPIC');
    }
    const result = await runValidateCommand({
      cwd,
      json: true,
      failOn: 'P1',
      ruleOverrides: { [last.code]: 'P0', SPRINT_WITHOUT_EPIC: 'P3' },
    });
    const payload = JSON.parse(result.stdout) as Payload;
    expect(payload.findings[0]).toMatchObject({ code: last.code, severity: 'P0' });
    expect(payload.findings.at(-1)?.severity).toBe('P3');
  });

  it('fails on a promoted finding even when the warning baseline covers it', async () => {
    const cwd = await makeFixture(orphanSprint);
    const ruleOverrides = { SPRINT_WITHOUT_EPIC: 'ignore' } as const;
    const warnings = JSON.parse(
      (await runValidateCommand({ cwd, json: true, failOn: 'P0', ruleOverrides })).stdout,
    ) as Payload;
    const warning = warnings.findings.find((f) => f.severity === 'P2' || f.severity === 'P3');
    if (warning === undefined) throw new Error('fixture needs at least one warning');

    await runWarningsBaselineCommand({ cwd, write: true, owner: 'ops', json: true });
    const result = await runValidateCommand({
      cwd,
      json: true,
      failOn: 'P1',
      ruleOverrides: { ...ruleOverrides, [warning.code]: 'P0' },
    });
    expect(result.exitCode).toBe(1);
  });
});
