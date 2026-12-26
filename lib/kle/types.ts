export type FieldKind = "text" | "number" | "money" | "date" | "bool" | "email" | "state";

export type KleField = {
  name: string;
  kind: FieldKind;
  optional: boolean;
  unique: boolean;
  lineno: number;
};

export type KleWork = {
  name: string;
  words: string[];
  args: string[];
  lineno: number;
};

export type KleSection = {
  name: string;
  startLine: number;
  stopLine: number | null;
  instra: string[] | null;
  open: boolean;
  needsAuth: boolean;
  scope: string | null;
  method: string | null;
  fields: KleField[];
  works: KleWork[];
};

export type KleScript = {
  header: Record<string, string>;
  headerLines: Record<string, number>;
  apiPrefix: string;
  sections: KleSection[];
  auth: KleSection | null;
  dataSections: KleSection[];
};

export type CheckIssue = {
  line: number;
  message: string;
};

export type CheckResult = {
  ok: boolean;
  report: string;
  issues: CheckIssue[];
  script: KleScript | null;
};

export type SpecCard = {
  app: string;
  auth: string;
  routes: string;
  fields: string;
  text: string;
};

export type VerifyCheck = {
  id: string;
  title: string;
  status: "pass" | "fail" | "skip";
  detail: string;
  request?: string;
  expected?: string;
  actual?: string;
};

export type VerifyResult = {
  passed: boolean;
  passedCount: number;
  failedCount: number;
  skippedCount: number;
  summary: string;
  checks: VerifyCheck[];
};
