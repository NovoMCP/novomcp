'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, Minus } from 'lucide-react';
import { buttonVariants } from '@/ui/components/Button';
import { CallMark, Status } from '@/ui/components/Status';

// OSS Control Panel dashboard. Reads local /api/local/health and
// /api/local/audit (which read the engine + ~/.novo/audit.jsonl directly, no
// managed backend needed). Leads with a status hero — engine health and how
// much of the 69-tool catalog is unlocked — then capability tiles, recent
// activity, and first-run actions. Every surface uses the marketplace's visual
// language so the app reads as one product.

interface HealthResp {
  engine_url: string;
  engine_reachable: boolean;
  version: string | null;
  tools_visible: number | null;
  tools_total: number | null;
  rest_paths: number | null;
  providers: Record<string, boolean>;
}

interface AuditResp {
  audit_path: string;
  error: string | null;
  entries: Array<{ event: string; ts?: string; payload?: { tool?: string; success?: boolean; ts?: string } }>;
}

// Capabilities shown as tiles: a monogram, a short name, and status.
const CAPABILITIES: Record<string, { short: string; mono: string }> = {
  admet: { short: 'ADMET', mono: 'AD' },
  docking: { short: 'Docking', mono: 'AG' },
  md: { short: 'Dynamics', mono: 'MD' },
  structure: { short: 'Structure', mono: 'OF' },
  qm: { short: 'Quantum', mono: 'QM' },
  nnp: { short: 'NN potentials', mono: 'NN' },
  compliance: { short: 'Compliance', mono: 'CO' },
  molecule_index: { short: 'Molecule index', mono: 'IX' },
  omics: { short: 'Omics', mono: 'OM' },
  literature: { short: 'Literature', mono: 'LI' },
  materials: { short: 'Materials', mono: 'MP' },
  snowflake: { short: 'Snowflake', mono: 'SF' },
  databricks: { short: 'Databricks', mono: 'DB' },
};

export default function DashboardPage() {
  const [health, setHealth] = useState<HealthResp | null>(null);
  const [audit, setAudit] = useState<AuditResp | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/local/health').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/local/audit?limit=6').then((r) => (r.ok ? r.json() : null)),
    ]).then(([h, a]) => {
      setHealth(h);
      setAudit(a);
      setLoading(false);
    });
  }, []);

  const engineOk = !!health?.engine_reachable;
  const providers = Object.entries(health?.providers ?? {}).filter(([key]) => CAPABILITIES[key]);
  const onCount = providers.filter(([, on]) => on).length;
  const ordered = [...providers].sort((a, b) => Number(b[1]) - Number(a[1]));
  const visible = health?.tools_visible ?? null;
  const total = health?.tools_total ?? 69;
  const pct = visible != null ? Math.round((visible / total) * 100) : 0;
  // First run: engine is up but the user hasn't done anything yet (no audit
  // history). Surface a welcome with the two things worth doing first.
  const firstRun = !loading && engineOk && (audit?.entries?.length ?? 0) === 0;

  return (
    <div className="max-w-5xl">
      {/* header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs text-ink-subtle">
            NovoMCP · Local single-user
          </div>
          <h1 className="heading-3 text-ink mt-0.5">
            Control panel
          </h1>
        </div>
        {health?.version && (
          <span className="text-xs text-ink-subtle font-mono border border-border px-2.5 py-1 rounded-sm">
            v{health.version}
          </span>
        )}
      </div>

      {/* status hero */}
      <div className="mt-7 grid md:grid-cols-[1.4fr_1fr] gap-px bg-border border border-border rounded-md overflow-hidden">
        <div className="bg-bg px-6 py-6">
          <p className="text-xs text-ink-subtle">Engine</p>
          {loading ? (
            <div className="h-6 w-24 bg-surface animate-pulse rounded-full mt-1.5" />
          ) : engineOk ? (
            <div className="mt-1.5">
              <Status tone="success">Healthy</Status>
            </div>
          ) : (
            <div className="mt-1.5">
              <Status tone="danger">Unreachable</Status>
            </div>
          )}
          <div className="flex flex-wrap gap-x-8 gap-y-4 mt-6">
            <HeroMeta k="Version" v={health?.version ?? '—'} />
            <HeroMeta k="REST endpoints" v={health?.rest_paths ?? '—'} />
            <HeroMeta k="Engine URL" v={health?.engine_url?.replace(/^https?:\/\//, '') ?? '—'} mono />
          </div>
          {!loading && !engineOk && (
            <p className="text-xs text-ink-subtle mt-5">
              Run <code className="font-mono">python main_https.py</code> from{' '}
              <code className="font-mono">orchestrator/</code>, then reload.
            </p>
          )}
        </div>
        <div className="bg-bg px-6 py-6 flex items-center gap-5">
          <div
            className="relative h-[104px] w-[104px] flex-none rounded-full grid place-items-center"
            style={{ background: `conic-gradient(var(--data-1) ${pct}%, var(--border) 0)` }}
            role="img"
            aria-label={`${visible ?? 0} of ${total} tools unlocked`}
          >
            <div className="absolute inset-[11px] rounded-full bg-bg" />
            <div className="relative text-center">
              <span className="heading-3 text-ink tabular-nums">{visible ?? '—'}</span>
              <span className="text-sm text-ink-subtle tabular-nums">/{total}</span>
            </div>
          </div>
          <div>
            <p className="text-xs text-ink-subtle">Tools unlocked</p>
            <p className="text-xs text-ink-muted mt-1.5 max-w-[20ch]">
              Wire a service to unlock more of the catalog.
            </p>
          </div>
        </div>
      </div>

      {/* first-run welcome — brand-new user, engine up, nothing done yet */}
      {firstRun && (
        <div className="mt-6 rounded-md bg-accent-bg px-6 py-5">
          <p className="heading-4 text-ink">
            Welcome — you&apos;re running NovoMCP locally.
          </p>
          <p className="text-sm text-ink-muted mt-1">
            Nothing to provision. Two good ways to start:
          </p>
          <div className="flex flex-wrap gap-3 mt-4">
            <Link
              href="/profile"
              className={buttonVariants({ variant: 'primary' })}
            >
              Profile a molecule →
            </Link>
            <Link
              href="/connections"
              className={buttonVariants({ variant: 'secondary' })}
            >
              Connect a service →
            </Link>
          </div>
        </div>
      )}

      {/* capabilities */}
      <div className="mt-9">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="heading-4 text-ink">
            Capabilities{!loading && providers.length > 0 && ` · ${onCount} on`}
          </h2>
          <Link href="/connections" className="text-xs text-link hover:underline">
            Configure in Connections →
          </Link>
        </div>
        <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(232px,1fr))]">
          {loading
            ? Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-[58px] bg-bg border border-border rounded-md animate-pulse" />
              ))
            : ordered.map(([key, on]) => {
                const c = CAPABILITIES[key];
                return (
                  <div
                    key={key}
                    className="flex items-center gap-3 bg-bg border border-border rounded-md px-3 py-3"
                  >
                    <div
                      className="h-8 w-8 flex-none grid place-items-center rounded-sm bg-surface font-display text-xs font-semibold text-ink"
                     
                    >
                      {c.mono}
                    </div>
                    <span className={`text-sm font-medium truncate ${on ? 'text-ink' : 'text-ink-muted'}`}>
                      {c.short}
                    </span>
                    <span className={`ml-auto inline-flex flex-none items-center gap-1 text-xs font-medium ${on ? 'text-success' : 'text-ink-subtle'}`}>
                      {on ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Minus className="h-3.5 w-3.5" aria-hidden />}
                      {on ? 'On' : 'Off'}
                    </span>
                  </div>
                );
              })}
        </div>
      </div>

      {/* activity + get started */}
      <div className="mt-9 grid lg:grid-cols-[1.3fr_1fr] gap-4">
        <div className="bg-bg border border-border rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
            <h2 className="heading-4 text-ink">Recent activity</h2>
            <Link href="/activity" className="text-xs text-link hover:underline">
              View all and download →
            </Link>
          </div>
          <div className="px-5 py-1">
            {loading ? (
              <div className="py-8 text-sm text-ink-subtle">Loading…</div>
            ) : (audit?.entries?.length ?? 0) === 0 ? (
              <div className="py-8 text-sm text-ink-subtle">
                No tool calls yet — profile a molecule or connect an MCP client to see activity here.
              </div>
            ) : (
              audit?.entries.map((e, i) => {
                const tool = e.payload?.tool || e.event || 'unknown';
                const ts = e.ts || e.payload?.ts;
                const ok = e.payload?.success;
                return (
                  <div key={i} className="flex items-center gap-3 py-2.5 border-b border-border last:border-0">
                    <CallMark failed={ok === false} />
                    <span className="font-mono text-xs text-ink truncate">{tool}</span>
                    {ts && <span className="ml-auto text-xs text-ink-subtle shrink-0">{new Date(ts).toLocaleString()}</span>}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-bg border border-border rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border">
            <h2 className="heading-4 text-ink">Get started</h2>
          </div>
          <div className="p-3">
            <ActionCard href="/profile" internal title="Profile a molecule" body="Paste a SMILES, get computed properties in about a second." />
            <ActionCard href="/connections" internal title="Connect a service" body="Plug in ADMET, docking, MD, QM from the marketplace." />
            <ActionCard
              href="https://docs.novomcp.com/connecting-mcp-clients/"
              title="Connect an MCP client"
              body="Claude, Cursor, Zed, and any MCP-compatible assistant."
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function HeroMeta({ k, v, mono }: { k: string; v: ReactNode; mono?: boolean }) {
  return (
    <div>
      <p className="text-xs text-ink-subtle">{k}</p>
      <p className={`mt-1 text-ink-muted tabular-nums ${mono ? 'font-mono text-xs' : 'text-sm'}`}>{v}</p>
    </div>
  );
}

function ActionCard({ href, title, body, internal }: { href: string; title: string; body: string; internal?: boolean }) {
  const cls =
    'block border border-border rounded-md px-3.5 py-3 my-1.5 hover:border-border-strong hover:bg-surface transition-colors group';
  const inner = (
    <>
      <div className="flex items-center justify-between text-sm font-semibold text-ink">
        {title}
        <span className="text-link">→</span>
      </div>
      <p className="text-xs text-ink-subtle mt-1 leading-snug">{body}</p>
    </>
  );
  return internal ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {inner}
    </a>
  );
}
