'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { Download, Search, Loader2, ChevronDown, ChevronRight, Copy, Check, X } from 'lucide-react';
import RunsView from '@/components/activity/RunsView';
import SendToWarehouse from '@/components/activity/SendToWarehouse';
import { describeDataEvent } from '@/components/activity/dataEvents';
import { buttonVariants } from '@/ui/components/Button';
import { CallMark } from '@/ui/components/Status';

// Activity — every tool call this install has run, read from the engine's
// local audit log (~/.novo/audit.jsonl). Filter it, open a call to see exactly
// what was run and what came back, copy that call to repeat it, or download
// the whole history as a spreadsheet (CSV) or the raw log (JSON lines). The
// Runs tab groups calls by run and adds the stages a funnel saved: molecules
// in and out, what was filtered and why, and the human decisions.

interface Entry {
  ts?: string;
  event?: string;
  payload?: {
    tool?: string;
    funnel_id?: string | null;
    success?: boolean;
    execution_time_ms?: number;
    error?: string | null;
    arguments?: Record<string, unknown>;
    outcome?: Record<string, unknown> | null;
    [key: string]: unknown;
  };
}

interface AuditResp {
  audit_path: string;
  error: string | null;
  total: number;
  tools: string[];
  entries: Entry[];
}

const PAGE = 50;

const select =
  'field';

function query(f: { tool: string; status: string; run: string; q: string }, extra: Record<string, string>) {
  const p = new URLSearchParams(extra);
  if (f.tool) p.set('tool', f.tool);
  if (f.status) p.set('status', f.status);
  if (f.run) p.set('run', f.run);
  if (f.q.trim()) p.set('q', f.q.trim());
  return `/api/local/audit?${p.toString()}`;
}

// The input people recognise a call by: its SMILES, else its first short argument.
function inputOf(args?: Record<string, unknown>): string {
  if (!args) return '';
  if (typeof args.smiles === 'string') return args.smiles;
  for (const [k, v] of Object.entries(args)) {
    if (k === 'funnel_id') continue;
    if (typeof v === 'string' || typeof v === 'number') return `${k}: ${v}`;
  }
  return '';
}

// One line for the result: a compliance verdict and its flags, else a few key=value pairs.
function outcomeOf(o?: Record<string, unknown> | null): string {
  if (!o) return '';
  const flags = Array.isArray(o.flags) ? (o.flags as unknown[]).map(String) : [];
  if (typeof o.status === 'string') return [o.status, ...flags].join(' · ');
  const parts = Object.entries(o)
    .filter(([k]) => k !== 'flags')
    .slice(0, 3)
    .map(([k, v]) => `${k} ${typeof v === 'number' ? Number(v.toFixed(3)) : String(v)}`);
  return [...parts, ...flags].join(' · ');
}

export default function ActivityPage() {
  const [filters, setFilters] = useState({ tool: '', status: '', run: '', q: '' });
  const [search, setSearch] = useState('');
  const [data, setData] = useState<AuditResp | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const [view, setView] = useState<'calls' | 'runs'>('calls');

  const load = useCallback(
    async (offset: number) => {
      setLoading(true);
      const res = await fetch(query(filters, { limit: String(PAGE), offset: String(offset) }), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      setData(res);
      setEntries((prev) => (offset === 0 ? res?.entries ?? [] : [...prev, ...(res?.entries ?? [])]));
      setLoading(false);
    },
    [filters]
  );

  useEffect(() => {
    setOpen(null);
    load(0);
  }, [load]);

  // Search as you type, after a short pause.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === search ? f : { ...f, q: search })), 300);
    return () => clearTimeout(t);
  }, [search]);

  const total = data?.total ?? 0;
  const set = (k: 'tool' | 'status' | 'run', v: string) => setFilters((f) => ({ ...f, [k]: v }));

  return (
    <div className="max-w-6xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="heading-3 text-ink">
            Activity
          </h1>
          <p className="text-sm text-ink-subtle mt-1 max-w-2xl">
            Every tool call this install has run: what went in, what came back. Open a call to copy it and run it
            again, or download the history for a spreadsheet or your own analysis. Runs shows each run as a
            timeline, with the stages it saved and the decisions behind them.
          </p>
        </div>
        <div className={`flex flex-wrap gap-2 shrink-0 ${view === 'calls' ? '' : 'invisible'}`}>
          <a
            href={query(filters, { format: 'csv' })}
            className={buttonVariants({ variant: 'primary' })}
          >
            <Download className="h-4 w-4" /> Download CSV
          </a>
          <a
            href={query(filters, { format: 'jsonl' })}
            className={buttonVariants({ variant: 'secondary' })}
            title="The raw log lines (JSON lines), for scripts and notebooks"
          >
            <Download className="h-4 w-4" /> Raw log
          </a>
          <SendToWarehouse payload={{ kind: 'calls', filters }} defaultTable="novomcp_activity" />
        </div>
      </div>

      {/* view tabs */}
      <div className="flex gap-1 mt-6 border-b border-border" role="tablist">
        {(['calls', 'runs'] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={`px-3.5 py-2.5 text-sm border-b-2 -mb-px transition-colors ${
              view === v ? 'border-action text-ink font-medium' : 'border-transparent text-ink-subtle hover:text-ink-muted'
            }`}
          >
            {v === 'calls' ? 'Calls' : 'Runs'}
          </button>
        ))}
      </div>

      {view === 'runs' ? (
        <div className="mt-4 bg-bg border border-border rounded-md overflow-hidden">
          <RunsView
            onShowCalls={(runId) => {
              setFilters((f) => ({ ...f, run: runId }));
              setView('calls');
            }}
          />
        </div>
      ) : (
        <>
          {/* filters */}
          <div className="flex flex-wrap items-center gap-2 mt-4">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SMILES, tools, results…"
                spellCheck={false}
                className="field w-full pl-9!"
              />
            </div>
            <select value={filters.tool} onChange={(e) => set('tool', e.target.value)} className={select} aria-label="Tool">
              <option value="">All tools</option>
              {(data?.tools ?? []).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select value={filters.status} onChange={(e) => set('status', e.target.value)} className={select} aria-label="Status">
              <option value="">Any result</option>
              <option value="ok">Succeeded</option>
              <option value="error">Failed</option>
            </select>
            {filters.run && (
              <button
                onClick={() => set('run', '')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono bg-accent-bg text-accent rounded-full cursor-pointer"
                title="Showing one run; click to show all"
              >
                run {filters.run.slice(-8)} <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <p className="text-xs text-ink-subtle mt-3">
            {loading && entries.length === 0 ? 'Loading…' : `${total} ${total === 1 ? 'call' : 'calls'}`}
            {data?.audit_path && (
              <span className="font-mono"> · {data.audit_path.replace(/^.*\/\.novo/, '~/.novo')}</span>
            )}
          </p>

          {/* table */}
          <div className="mt-3 bg-bg border border-border rounded-md overflow-x-auto">
            {!loading && entries.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-ink-subtle">
                {data?.error === 'no_audit_yet' || total === 0
                  ? 'No tool calls yet. Profile a molecule or connect an MCP client, and each call shows up here.'
                  : 'No calls match these filters.'}
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-ink bg-surface border-b border-border whitespace-nowrap">
                    <th className="w-6" />
                    <th className="px-3 py-2.5 font-medium">Time</th>
                    <th className="px-3 py-2.5 font-medium">Tool</th>
                    <th className="px-3 py-2.5 font-medium">Input</th>
                    <th className="px-3 py-2.5 font-medium">Result</th>
                    <th className="px-3 py-2.5 font-medium">Run</th>
                    <th className="px-3 py-2.5 font-medium text-right">Time taken</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e, i) => {
                    const p = e.payload ?? {};
                    const dv = describeDataEvent(e.event, p);
                    const failed = dv ? dv.failed : p.success === false;
                    const isOpen = open === i;
                    return (
                      <Fragment key={`${e.ts}-${i}`}>
                        <tr
                          onClick={() => setOpen(isOpen ? null : i)}
                          className="border-b border-border last:border-0 hover:bg-surface cursor-pointer align-top"
                        >
                          <td className="pl-3 py-2.5 text-ink-subtle">
                            {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-ink-muted">
                            {e.ts ? new Date(e.ts).toLocaleString() : ''}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs text-ink whitespace-nowrap">
                            <span className="mr-2"><CallMark failed={failed} /></span>
                            {dv ? dv.label : p.tool ?? e.event}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs text-ink-muted max-w-[260px] truncate">
                            {dv ? dv.input : inputOf(p.arguments)}
                          </td>
                          <td className="px-3 py-2.5 text-ink-muted max-w-[280px] truncate">
                            {failed ? (
                              <span className="text-danger">{dv ? dv.result : p.error || 'failed'}</span>
                            ) : dv ? (
                              dv.result
                            ) : (
                              outcomeOf(p.outcome)
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {p.funnel_id && (
                              <button
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  set('run', p.funnel_id as string);
                                }}
                                className="font-mono text-xs text-link hover:underline"
                                title="Show only this run"
                              >
                                {p.funnel_id.slice(-8)}
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-ink-subtle whitespace-nowrap">
                            {typeof p.execution_time_ms === 'number' ? `${(p.execution_time_ms / 1000).toFixed(1)} s` : ''}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b border-border bg-surface">
                            <td />
                            <td colSpan={6} className="px-3 py-4">
                              <Details entry={e} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {entries.length < total && (
            <div className="flex justify-center mt-4">
              <button
                onClick={() => load(entries.length)}
                disabled={loading}
                className={buttonVariants({ variant: 'secondary' })}
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Show more ({total - entries.length} older)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Details({ entry }: { entry: Entry }) {
  const dv = describeDataEvent(entry.event, entry.payload ?? {});
  if (dv) return <DataEventDetails fields={dv.fields} />;
  return <CallDetails entry={entry} />;
}

// An export or pipeline: what moved where, and the export id that matches the
// _export_id column on the rows it wrote.
function DataEventDetails({ fields }: { fields: [string, string][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 text-sm">
      {fields.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-ink-subtle">{k}</dt>
          <dd className={`break-words ${k === 'Error' ? 'text-danger' : 'text-ink'} ${/id$|Connection|Table/.test(k) ? 'font-mono text-xs' : ''}`}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function CallDetails({ entry }: { entry: Entry }) {
  const p = entry.payload ?? {};
  const [copied, setCopied] = useState(false);
  const args = p.arguments ? Object.fromEntries(Object.entries(p.arguments).filter(([k]) => k !== 'funnel_id')) : null;
  const call = args ? JSON.stringify({ tool: p.tool, arguments: args }, null, 2) : null;

  async function copy() {
    if (!call) return;
    try {
      await navigator.clipboard.writeText(call);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked; the call is still visible to select by hand
    }
  }

  if (!args) {
    return (
      <p className="text-sm text-ink-subtle">
        This call was recorded before inputs and results were logged, so only the tool, time and status are known.
      </p>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-xs text-ink-subtle">What was run</p>
          <button
            onClick={copy}
            className="inline-flex items-center gap-1 text-xs text-link hover:underline"
            title="Copy the tool and its arguments, to run it again from any MCP client or the REST API"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy call'}
          </button>
        </div>
        <pre className="text-xs font-mono text-ink-muted bg-bg border border-border rounded-sm p-3 overflow-x-auto max-h-72">
          {call}
        </pre>
      </div>
      <div>
        <p className="text-xs text-ink-subtle mb-1.5">What came back</p>
        <pre className="text-xs font-mono text-ink-muted bg-bg border border-border rounded-sm p-3 overflow-x-auto max-h-72">
          {p.success === false
            ? p.error || 'failed'
            : p.outcome
              ? JSON.stringify(p.outcome, null, 2)
              : 'Succeeded; no summary recorded for this tool.'}
        </pre>
        {p.funnel_id && <p className="text-xs text-ink-subtle mt-2 font-mono">run {p.funnel_id}</p>}
      </div>
    </div>
  );
}
