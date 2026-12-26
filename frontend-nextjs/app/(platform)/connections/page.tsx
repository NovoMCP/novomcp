'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { RefreshCw, Loader2, X, ArrowUpRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useCapabilities } from '@/core/api/useCapabilities';
import {
  CONNECTORS,
  CATEGORIES,
  CATEGORY_LABEL,
  type Connector,
  type Category,
} from '@/core/connectors/registry';
import { loadConnector, saveConnector } from '@/core/connectors/io';
import DataConnectionsPanel from '@/components/connections/DataConnectionsPanel';
import { buttonVariants } from '@/ui/components/Button';
import { Status, Tag, type StatusTone } from '@/ui/components/Status';

// Connections — a connector marketplace. Every service NovoMCP can talk to
// (ours or third-party) is a tile with live status; clicking one opens a detail
// panel with what it is, how the engine uses it, and a form that writes the
// right config to the local store. One registry drives the whole surface.

type Tone = 'ok' | 'warn' | 'off';
const TONE: Record<Tone, StatusTone> = { ok: 'success', warn: 'warning', off: 'neutral' };

export default function ConnectionsPage() {
  const { data: caps, isFetching, refetch } = useCapabilities();
  const [cfg, setCfg] = useState<{
    ai: Record<string, boolean>;
    obs: boolean;
    data: Set<string>;
    services: Set<string>;
    compliance: boolean;
    engineTools: Set<string> | null; // tools the running engine exposes; null if unknown
  } | null>(null);
  const [active, setActive] = useState<Category | 'all'>('all');
  const [selected, setSelected] = useState<Connector | null>(null);

  const loadCfg = useCallback(async () => {
    const get = (u: string) => fetch(u, { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    const [llm, obs, conn, svc, comp, health] = await Promise.all([
      get('/api/local/llm-config'),
      get('/api/local/observability-config'),
      get('/api/local/connections'),
      get('/api/local/service-config'),
      get('/api/local/compliance-config'),
      get('/api/local/health'),
    ]);
    const ai: Record<string, boolean> = {
      openai: !!llm?.providers?.openai?.keySet,
      anthropic: !!llm?.providers?.anthropic?.keySet,
      azure: !!llm?.providers?.azure?.keySet,
      ollama: !!llm?.providers?.ollama?.url,
    };
    setCfg({
      ai,
      obs: !!(obs?.enabled && obs?.endpoint),
      data: new Set<string>((conn?.connections || []).map((x: { type: string }) => x.type)),
      services: new Set<string>(svc?.configured || []),
      compliance: !!comp?.url,
      engineTools: health?.engine_reachable && Array.isArray(health?.tool_names) ? new Set<string>(health.tool_names) : null,
    });
  }, []);
  useEffect(() => {
    loadCfg();
  }, [loadCfg]);

  const statusOf = useCallback(
    (c: Connector): { tone: Tone; label: string } => {
      // Configured = a value is saved in the local store — what the engine will
      // actually load. This is the authoritative "did the user set it" signal.
      let configured = false;
      if (c.category === 'service') configured = !!(c.urlEnv && cfg?.services.has(c.urlEnv));
      else if (c.category === 'compliance') configured = !!cfg?.compliance;
      else if (c.category === 'ai') configured = !!cfg?.ai[c.id];
      else if (c.category === 'observability') configured = !!cfg?.obs;
      else if (c.category === 'data') configured = !!cfg?.data.has(c.id);

      // Reachability is only known when this server shares the engine's env
      // (docker-compose / hosted). In pure local self-host it stays unknown, so
      // we don't claim "unreachable" for something we simply can't ping.
      let reach: boolean | null = null;
      if (c.category === 'service') {
        const s = caps?.services?.[c.id];
        if (s?.wired) reach = s.reachable;
      } else if (c.category === 'compliance') {
        const s = caps?.compliance;
        if (s?.wired) reach = s.reachable;
        // Saved, but the running engine loaded its config before that: it only
        // reads credentials.env at startup, so check_compliance isn't live yet.
        if (cfg?.compliance && cfg.engineTools && !cfg.engineTools.has('check_compliance'))
          return { tone: 'warn', label: 'Restart engine' };
        // Reachable but the key was refused: every check would fail with 401.
        if (s?.reachable && s.keyAccepted === false) return { tone: 'warn', label: 'Key rejected' };
        if (s?.reachable && s.hosted && s.keyAccepted === null) return { tone: 'warn', label: 'Needs API key' };
      }

      if (reach === true) return { tone: 'ok', label: 'Connected' };
      if (reach === false) return { tone: 'warn', label: 'Unreachable' };
      if (configured) return { tone: 'ok', label: 'Configured' };
      return { tone: 'off', label: 'Not configured' };
    },
    [caps, cfg]
  );

  const connectedCount = useMemo(
    () => CONNECTORS.filter((c) => statusOf(c).tone === 'ok').length,
    [statusOf]
  );
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: CONNECTORS.length };
    for (const cat of CATEGORIES.slice(1)) m[cat.id] = CONNECTORS.filter((c) => c.category === cat.id).length;
    return m;
  }, []);

  const list = active === 'all' ? CONNECTORS : CONNECTORS.filter((c) => c.category === active);

  const recheck = () => {
    refetch();
    loadCfg();
  };

  return (
    <div className="max-w-6xl">
      {/* header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="heading-3 text-ink">
            Connections
          </h1>
          <p className="text-sm text-ink-subtle mt-1 max-w-xl">
            Plug in a service and NovoMCP starts using it. Set a value, save, and the tools it unlocks appear.
          </p>
          <p className="text-xs text-ink-subtle mt-2 max-w-2xl">
            Compute is open source: run those services on your own hardware or a DGX Spark and point NovoMCP at them.
            Compliance screening is closed source and comes from the paid API at api.novomcp.com, with an API key.
          </p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <div className="heading-3 text-ink tabular-nums">
              {connectedCount}
            </div>
            <div className="text-xs text-ink-subtle">
              of {CONNECTORS.length} connected
            </div>
          </div>
          <button
            onClick={recheck}
            disabled={isFetching}
            className={buttonVariants({ variant: 'secondary' })}
          >
            {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Recheck
          </button>
        </div>
      </div>

      {/* category tabs */}
      <div className="flex gap-1 mt-6 mb-5 border-b border-border overflow-x-auto" role="tablist">
        {CATEGORIES.map((cat) => {
          const on = active === cat.id;
          return (
            <button
              key={cat.id}
              role="tab"
              aria-selected={on}
              onClick={() => setActive(cat.id)}
              className={`flex items-center gap-2 whitespace-nowrap px-3.5 py-2.5 text-sm border-b-2 -mb-px transition-colors ${
                on
                  ? 'border-action text-ink font-medium'
                  : 'border-transparent text-ink-subtle hover:text-ink-muted'
              }`}
            >
              {cat.name}
              <span
                className="text-xs tabular-nums font-normal text-ink-subtle"
              >
                {counts[cat.id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* grid */}
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(268px,1fr))]">
        {list.map((c) => {
          const st = statusOf(c);
          return (
            <button
              key={c.id}
              onClick={() => setSelected(c)}
              className="group text-left bg-bg border border-border rounded-md p-4 flex flex-col gap-3 hover:border-border-strong hover:bg-surface transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Monogram text={c.monogram} />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-ink leading-tight">{c.name}</h3>
                  <p className="text-xs text-ink-subtle mt-0.5 leading-snug">{c.role}</p>
                </div>
              </div>
              <div className="flex items-center justify-between mt-auto">
                <span className="flex items-center gap-1.5">
                  <StatusPill tone={st.tone} label={st.label} />
                  {c.beta && <BetaTag />}
                  {c.billedBy && <BilledTag />}
                </span>
                <span className="text-xs text-link opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                  Configure →
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {selected && (
        <Detail
          connector={selected}
          status={statusOf(selected)}
          onClose={() => setSelected(null)}
          onSaved={() => {
            loadCfg();
            refetch();
          }}
        />
      )}
    </div>
  );
}

function Monogram({ text, size = 'sm' }: { text: string; size?: 'sm' | 'lg' }) {
  const dim = size === 'lg' ? 'w-13 h-13 text-xl' : 'w-10 h-10 text-base';
  return (
    <div
      className={`${dim} flex-none grid place-items-center rounded-sm bg-surface font-display font-semibold text-ink`}
      style={{ width: size === 'lg' ? '3.25rem' : undefined, height: size === 'lg' ? '3.25rem' : undefined }}
    >
      {text}
    </div>
  );
}

// Marks a connector that works but hasn't yet been verified against a live
// account.
function BetaTag() {
  return (
    <Tag accent title="Works, but not yet verified against a live account">
      Beta
    </Tag>
  );
}

// Marks a paid third-party API: the provider bills its usage to the user's own
// account. NovoMCP charges nothing for using it from a self-hosted install.
function BilledTag() {
  return (
    <Tag>Paid API</Tag>
  );
}

function StatusPill({ tone, label }: { tone: Tone; label: string }) {
  return <Status tone={TONE[tone]}>{label}</Status>;
}

function Detail({
  connector,
  status,
  onClose,
  onSaved,
}: {
  connector: Connector;
  status: { tone: Tone; label: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [keySet, setKeySet] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadConnector(connector).then(({ values, keySet }) => {
      if (!alive) return;
      setValues(values);
      setKeySet(keySet);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [connector]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = (name: string, v: string) => {
    setValues((p) => ({ ...p, [name]: v }));
    setSaved(false);
  };

  const submit = async () => {
    setSaving(true);
    setErr(null);
    const res = await saveConnector(connector, values);
    setSaving(false);
    if (res.ok) {
      setSaved(true);
      onSaved();
    } else {
      setErr(res.error || 'Could not save.');
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-forest-900/50 z-40" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-label={`${connector.name} configuration`}
        className="fixed top-0 right-0 h-full w-[min(460px,94vw)] bg-bg border-l border-border z-50 overflow-y-auto shadow-overlay"
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 p-1.5 text-ink-subtle hover:text-ink rounded-sm"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="p-7 pr-8">
          <div className="flex gap-4 items-start">
            <Monogram text={connector.monogram} size="lg" />
            <div className="min-w-0 pt-0.5">
              <div className="text-xs text-ink-subtle">
                {CATEGORY_LABEL[connector.category]}
              </div>
              <h2 className="heading-3 text-ink leading-tight mt-0.5">
                {connector.name}
              </h2>
              <div className="mt-2">
                <span className="flex items-center gap-1.5">
                  <StatusPill tone={status.tone} label={status.label} />
                  {connector.beta && <BetaTag />}
                  {connector.billedBy && <BilledTag />}
                </span>
              </div>
            </div>
          </div>

          <Section title="What it is">{connector.what}</Section>
          <Section title="When you'd use it">{connector.use}</Section>
          <div className="mt-6">
            <SectionLabel>How NovoMCP uses it</SectionLabel>
            <div className="mt-2 text-sm text-ink-muted bg-surface rounded-md px-3.5 py-3 leading-relaxed">
              {connector.uses}
            </div>
            {connector.billedBy && (
              <p className="mt-2 text-xs text-ink-subtle leading-relaxed">
                Paid API: {connector.billedBy} bills its usage to your own account with them. NovoMCP doesn&rsquo;t charge for
                using it from a self-hosted install.
              </p>
            )}
          </div>

          {connector.category === 'data' ? (
            <DataConnectionsPanel connector={connector} onChanged={onSaved} />
          ) : (
            <form
              className="mt-7 flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              {loading ? (
                <div className="h-24 bg-surface animate-pulse rounded-sm" />
              ) : (
                connector.fields.map((f) => (
                  <div key={f.name}>
                    <label htmlFor={f.name} className="block text-sm font-medium text-ink mb-1.5">
                      {f.label}{' '}
                      {f.required ? (
                        <span className="text-danger">*</span>
                      ) : (
                        <span className="font-normal text-ink-subtle">(optional)</span>
                      )}
                    </label>
                    <input
                      id={f.name}
                      type={f.secret ? 'password' : 'text'}
                      value={values[f.name] ?? ''}
                      onChange={(e) => set(f.name, e.target.value)}
                      placeholder={f.secret && keySet ? '•••• set — leave blank to keep' : f.placeholder}
                      autoComplete="off"
                      className="field w-full font-mono"
                    />
                    {f.hint && <p className="text-xs text-ink-subtle mt-1.5">{f.hint}</p>}
                  </div>
                ))
              )}

              {err && (
                <p className="flex items-start gap-1.5 text-xs text-danger">
                  <AlertTriangle className="h-4 w-4 mt-px shrink-0" />
                  {err}
                </p>
              )}

              <button
                type="submit"
                disabled={saving || loading}
                className={buttonVariants({ variant: 'primary', className: 'mt-1' })}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save &amp; connect
              </button>

              {saved && (
                <p className="flex items-center gap-2 text-xs text-success">
                  <CheckCircle2 className="h-4 w-4" />
                  Saved. NovoMCP picks it up on the next engine start; press Recheck to refresh status.
                </p>
              )}
            </form>
          )}

          <a
            href={`https://docs.novomcp.com/${connector.guide}`}
            target="_blank"
            rel="noreferrer"
            className="mt-5 inline-flex items-center gap-1.5 text-sm text-link hover:underline"
          >
            Open the setup guide <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </aside>
    </>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <h4 className="text-sm font-medium text-ink">{children}</h4>;
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <SectionLabel>{title}</SectionLabel>
      <p className="mt-2 text-sm text-ink-muted leading-relaxed">{children}</p>
    </div>
  );
}
