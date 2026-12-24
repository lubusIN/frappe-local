type ParsedSemver = {
  major: number;
  minor: number;
  patch: number;
  prerelease: boolean;
};

const parseSemver = (value: string): ParsedSemver | null => {
  const match = value.trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?([^\s]*)/i);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2] ?? 0),
    patch: Number(match[3] ?? 0),
    prerelease: Boolean(match[4]),
  };
};

const compareSemver = (left: ParsedSemver, right: ParsedSemver): number => {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (left[key] !== right[key]) return left[key] - right[key];
  }
  if (left.prerelease === right.prerelease) return 0;
  return left.prerelease ? -1 : 1;
};

const satisfiesClause = (version: ParsedSemver, rawClause: string): boolean => {
  const clause = rawClause.trim();
  if (!clause || clause === '*') return true;

  const caretOrTilde = clause.match(/^(?:~=?|\^)\s*(.+)$/);
  if (caretOrTilde?.[1]) {
    const target = parseSemver(caretOrTilde[1]);
    return target ? version.major === target.major && compareSemver(version, target) >= 0 : true;
  }

  const wildcard = clause.match(/^(?:==?\s*)?v?(\d+)(?:\.\*)?$/);
  if (wildcard?.[1]) {
    return version.major === Number(wildcard[1]);
  }

  const comparison = clause.match(/^(>=|<=|>|<|==|=)\s*(.+)$/);
  if (!comparison?.[1] || !comparison[2]) return true;
  const target = parseSemver(comparison[2]);
  if (!target) return true;

  const diff = compareSemver(version, target);
  switch (comparison[1]) {
    case '>=': return diff >= 0;
    case '<=': return diff <= 0;
    case '>': return diff > 0;
    case '<': return diff < 0;
    default: return diff === 0;
  }
};

/**
 * Returns whether a concrete Frappe version (e.g. "16.64.0") satisfies a
 * PEP 440 / semver range constraint (e.g. ">=16.68.0,<17.0.0").
 * Returns `true` if the version string cannot be parsed (e.g. "develop").
 */
export const satisfiesFrappeCoreConstraint = (
  frappeVersion: string | undefined,
  constraint: string | undefined,
): boolean => {
  if (!frappeVersion || !constraint) return true;
  const trimmedVersion = frappeVersion.trim().toLowerCase();
  if (!trimmedVersion || trimmedVersion === 'develop') return true;

  const parsed = parseSemver(trimmedVersion);
  if (!parsed) return true;

  const alternatives = constraint.split(/\s*\|\|\s*/).filter(Boolean);
  if (alternatives.length === 0) return true;

  return alternatives.some((alt) => {
    const clauses = alt.replace(/[()]/g, '').split(',').map((c) => c.trim()).filter(Boolean);
    return clauses.every((clause) => satisfiesClause(parsed, clause));
  });
};

export type FrappeCompatibilityCheck = {
  compatible: boolean;
  constraint?: string;
  branch?: string;
  benchVersion?: string;
  reason?: string;
};

/**
 * Check whether an app (catalog or custom) is compatible with a bench's
 * concrete Frappe version using `frappeCoreByBranch`.
 */
export const checkAppFrappeCompatibility = (params: {
  benchFrappeVersion?: string;
  targetBranch?: string;
  frappeCoreByBranch?: Record<string, string>;
}): FrappeCompatibilityCheck => {
  const { benchFrappeVersion, targetBranch, frappeCoreByBranch } = params;
  if (!benchFrappeVersion || !targetBranch || !frappeCoreByBranch) {
    return { compatible: true, branch: targetBranch, benchVersion: benchFrappeVersion };
  }

  const constraint = frappeCoreByBranch[targetBranch];
  if (!constraint) {
    return { compatible: true, branch: targetBranch, benchVersion: benchFrappeVersion };
  }

  const compatible = satisfiesFrappeCoreConstraint(benchFrappeVersion, constraint);
  if (compatible) {
    return { compatible: true, constraint, branch: targetBranch, benchVersion: benchFrappeVersion };
  }

  return {
    compatible: false,
    constraint,
    branch: targetBranch,
    benchVersion: benchFrappeVersion,
    reason: `Requires Frappe ${constraint}`,
  };
};
