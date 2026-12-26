"use client";

import { Authenticator } from "@aws-amplify/ui-react";
import "@aws-amplify/ui-react/styles.css";
import { fetchUserAttributes } from "aws-amplify/auth";
import { useEffect, useMemo, useState } from "react";
import { client } from "@/lib/data-client";
import { checkKle, readSpecCard } from "@/lib/kle/check";
import { STARTERS } from "@/lib/kle/starters";
import type { CheckResult, SpecCard, VerifyResult } from "@/lib/kle/types";

type SavedContract = {
  id: string;
  title: string;
  status?: string | null;
  specCard: string;
  approver?: string | null;
  approvedAt?: string | null;
};

function demoUrl() {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}/api/demo/shop`;
}

export default function StudioApp() {
  return (
    <Authenticator loginMechanisms={["email"]}>
      {({ signOut, user }) => <StudioDesk email={user?.signInDetails?.loginId ?? ""} onSignOut={signOut} />}
    </Authenticator>
  );
}

function StudioDesk({ email, onSignOut }: { email: string; onSignOut?: () => void }) {
  const [starterId, setStarterId] = useState(STARTERS[0].id);
  const [source, setSource] = useState(STARTERS[0].source);
  const [targetUrl, setTargetUrl] = useState("");
  const [busy, setBusy] = useState<"approve" | "verify" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [history, setHistory] = useState<SavedContract[]>([]);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);

  const check: CheckResult = useMemo(() => checkKle(source), [source]);
  const cardState = useMemo(() => readSpecCard(source), [source]);
  const card: SpecCard | null = cardState.card;

  useEffect(() => {
    setTargetUrl(demoUrl());
  }, []);

  useEffect(() => {
    const sub = client.models.SpecContract.observeQuery().subscribe({
      next: ({ items }) => {
        const rows = [...items]
          .sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")))
          .map((item) => ({
            id: item.id,
            title: item.title,
            status: item.status,
            specCard: item.specCard,
            approver: item.approver,
            approvedAt: item.approvedAt,
          }));
        setHistory(rows);
      },
    });
    return () => sub.unsubscribe();
  }, []);

  function pickStarter(id: string) {
    const starter = STARTERS.find((item) => item.id === id);
    if (!starter) return;
    setStarterId(id);
    setSource(starter.source);
    setSavedId(null);
    setVerifyResult(null);
    setNotice("");
    setError("");
  }

  async function approveSpec() {
    if (!check.ok || !card) {
      setError("The checker must print complete before a spec can be approved.");
      return;
    }
    setBusy("approve");
    setError("");
    setNotice("");
    try {
      const attrs = await fetchUserAttributes();
      const approver = attrs.email ?? email;
      const approvedAt = new Date().toISOString();
      const title = check.script?.header.name ?? "untitled";
      const payload = {
        title,
        kleSource: source,
        specCard: card.text,
        checkReport: check.report,
        status: "approved" as const,
        approver,
        approvedAt,
        starterId,
      };
      const result = savedId
        ? await client.models.SpecContract.update({ id: savedId, ...payload })
        : await client.models.SpecContract.create(payload);
      if (result.errors?.length) {
        throw new Error(result.errors.map((item) => item.message).join("; "));
      }
      setSavedId(result.data?.id ?? savedId);
      setNotice(`Approved by ${approver}. The Spec Card snapshot is stored.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approve Spec could not be saved.");
    } finally {
      setBusy(null);
    }
  }

  async function runVerify() {
    if (!check.ok) {
      setError("Fix the contract before running live HTTP checks.");
      return;
    }
    setBusy("verify");
    setError("");
    setNotice("");
    setVerifyResult(null);
    try {
      const response = await fetch("/api/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source, targetUrl }),
      });
      const payload = (await response.json()) as VerifyResult & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Verification failed.");
      }
      setVerifyResult(payload);
      if (savedId) {
        const saved = await client.models.VerificationRun.create({
          specContractId: savedId,
          targetUrl,
          passed: payload.passed,
          passedCount: payload.passedCount,
          failedCount: payload.failedCount,
          skippedCount: payload.skippedCount,
          summary: payload.summary,
          results: JSON.stringify(payload.checks),
          ranAt: new Date().toISOString(),
        });
        if (saved.errors?.length) {
          throw new Error(saved.errors.map((item) => item.message).join("; "));
        }
      }
      setNotice(payload.passed ? "Live checks passed." : "Live checks finished with failures.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live checks could not run.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="studio-shell">
      <header className="border-b border-rule px-5 py-5 md:px-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="kicker">Workplace efficiency · Kaylee</p>
            <h1 className="mt-2 font-serif text-4xl tracking-tight md:text-5xl">Kaylee Spec Studio</h1>
            <p className="mt-3 max-w-2xl text-ink-soft">
              A developer or PM writes the backend contract first. The checker names missing pieces, the Spec Card
              reads it back in plain English, and a human signs off before anyone writes code.
            </p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-ink-soft">{email}</span>
            <button
              type="button"
              onClick={onSignOut}
              className="border border-ink px-3 py-2 text-sm hover:bg-ink hover:text-paper"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 px-5 py-6 md:grid-cols-[240px_minmax(0,1fr)_320px] md:px-10">
        <aside className="space-y-4">
          <p className="kicker">Starters</p>
          <div className="space-y-2">
            {STARTERS.map((starter) => (
              <button
                key={starter.id}
                type="button"
                onClick={() => pickStarter(starter.id)}
                className={`block w-full border px-3 py-3 text-left ${
                  starterId === starter.id ? "border-ink bg-card" : "border-rule bg-transparent hover:border-ink"
                }`}
              >
                <span className="block font-medium">{starter.title}</span>
                <span className="mt-1 block text-sm text-ink-soft">{starter.blurb}</span>
              </button>
            ))}
          </div>
          <div>
            <p className="kicker">Saved sign-offs</p>
            <ul className="mt-3 space-y-2 text-sm">
              {history.length === 0 ? <li className="text-ink-soft">No approved specs yet.</li> : null}
              {history.map((item) => (
                <li key={item.id} className="border-b border-rule pb-2">
                  <span className="block font-medium">{item.title}</span>
                  <span className="text-ink-soft">
                    {item.status ?? "draft"}
                    {item.approver ? ` · ${item.approver}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="kicker">.kle contract</p>
            <span
              className={`text-sm font-medium ${check.ok ? "text-[var(--pass)]" : "text-[var(--fail)]"}`}
            >
              {check.ok ? "complete" : `${check.issues.length} missing piece${check.issues.length === 1 ? "" : "s"}`}
            </span>
          </div>
          <textarea
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setSavedId(null);
              setVerifyResult(null);
            }}
            spellCheck={false}
            className="min-h-[420px] w-full resize-y border border-rule bg-card p-4 font-mono text-sm leading-6 outline-none focus:border-ink"
          />
          <div className="border border-rule bg-card p-4">
            <p className="kicker">Checker</p>
            {check.ok ? (
              <p className="mt-2 text-[var(--pass)]">complete — every required piece is present.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm text-[var(--fail)]">
                {check.issues.map((issue) => (
                  <li key={issue.message}>{issue.message}</li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <aside className="space-y-4">
          <div className="border border-ink bg-card p-5">
            <p className="kicker">Spec Card</p>
            {card ? (
              <div className="mt-4 space-y-3 font-serif text-lg leading-7">
                <p>{card.app}</p>
                <p>{card.auth}</p>
                <p>{card.routes}</p>
                <p>{card.fields}</p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-ink-soft">The Spec Card appears when the checker prints complete.</p>
            )}
            <button
              type="button"
              onClick={approveSpec}
              disabled={!check.ok || busy !== null}
              className="mt-5 w-full bg-accent px-4 py-3 text-white disabled:opacity-40"
            >
              {busy === "approve" ? "Saving sign-off…" : "Approve Spec"}
            </button>
          </div>

          <div className="border border-rule bg-card p-5">
            <p className="kicker">Live HTTP checks</p>
            <label className="mt-3 block text-sm text-ink-soft" htmlFor="target-url">
              Target API URL
            </label>
            <input
              id="target-url"
              value={targetUrl}
              onChange={(event) => setTargetUrl(event.target.value)}
              className="mt-1 w-full border border-rule bg-paper px-3 py-2 font-mono text-sm outline-none focus:border-ink"
            />
            <button
              type="button"
              onClick={() => setTargetUrl(demoUrl())}
              className="mt-2 text-sm underline"
            >
              Use the built-in demo shop
            </button>
            <button
              type="button"
              onClick={runVerify}
              disabled={!check.ok || busy !== null}
              className="mt-4 w-full border border-ink px-4 py-3 disabled:opacity-40"
            >
              {busy === "verify" ? "Running checks…" : "Run contract checks"}
            </button>
            {verifyResult ? (
              <div className="mt-4 space-y-2">
                <p className={verifyResult.passed ? "text-[var(--pass)]" : "text-[var(--fail)]"}>{verifyResult.summary}</p>
                <ul className="space-y-2 text-sm">
                  {verifyResult.checks.map((item) => (
                    <li key={item.id} className="border-t border-rule pt-2">
                      <span className="font-medium">
                        {item.status.toUpperCase()} · {item.title}
                      </span>
                      <span className="mt-1 block text-ink-soft">{item.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {notice ? <p className="text-sm text-[var(--pass)]">{notice}</p> : null}
          {error ? <p className="text-sm text-[var(--fail)]">{error}</p> : null}
        </aside>
      </main>
    </div>
  );
}
