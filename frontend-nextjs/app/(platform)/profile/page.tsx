'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { FlaskConical, ShieldCheck, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { useCapabilities } from '@/core/api/useCapabilities';
import { buttonVariants } from '@/ui/components/Button';
import { Status, type StatusTone } from '@/ui/components/Status';

// Molecule profile — the first in-app science surface. Paste a SMILES, get the
// properties the engine computes locally (RDKit). The result leads with a
// summary strip of the headline numbers, then the full property grid, then
// ADMET and compliance panels that light up when those services are wired.
// Everything is capability-gated: no dead cards, no fabricated fields.

interface ProfileResult {
  smiles: string;
  source?: string;
  properties?: Record<string, number | boolean>;
  admet?: Record<string, unknown> | null;
  admet_available?: boolean;
}

const EXAMPLES = [
  { name: 'Aspirin', smiles: 'CC(=O)Oc1ccccc1C(=O)O' },
  { name: 'Caffeine', smiles: 'Cn1cnc2c1c(=O)n(C)c(=O)n2C' },
  { name: 'Ibuprofen', smiles: 'CC(C)Cc1ccc(C(C)C(=O)O)cc1' },
];

// Headline metrics (summary strip) + the rest of the property grid.
const SUMMARY: { key: string; label: string; unit?: string }[] = [
  { key: 'molecular_weight', label: 'Mol. weight', unit: 'g/mol' },
  { key: 'logp', label: 'LogP' },
  { key: 'qed', label: 'QED' },
];
const DETAIL: { key: string; label: string; unit?: string }[] = [
  { key: 'exact_mass', label: 'Exact mass', unit: 'g/mol' },
  { key: 'tpsa', label: 'TPSA', unit: 'Å²' },
  { key: 'hbd', label: 'H-bond donors' },
  { key: 'hba', label: 'H-bond acceptors' },
  { key: 'rotatable_bonds', label: 'Rotatable bonds' },
  { key: 'aromatic_rings', label: 'Aromatic rings' },
  { key: 'heavy_atoms', label: 'Heavy atoms' },
  { key: 'lipinski_violations', label: 'Lipinski violations' },
];

function fmt(v: number | boolean | undefined): string {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v !== 'number') return '—';
  return Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/\.?0+$/, '');
}

// herg_blocker_probability -> "hERG blocker probability"
const ACRONYMS: Record<string, string> = { herg: 'hERG', bbb: 'BBB', pgp: 'P-gp', ppbr: 'PPBR', vdss: 'VDss', caco2: 'Caco-2', ames: 'Ames', dili: 'DILI' };
function admetLabel(key: string): string {
  const words = key.split('_').map((w) => ACRONYMS[w.toLowerCase()] ?? (/^cyp\d/i.test(w) ? w.toUpperCase() : w));
  const text = words.join(' ');
  return words[0] === 'hERG' ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

export default function ProfilePage() {
  const [smiles, setSmiles] = useState('CC(=O)Oc1ccccc1C(=O)O');
  const [result, setResult] = useState<ProfileResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: caps } = useCapabilities();

  async function run(query: string) {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/local/tools/get_molecule_profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ arguments: { smiles: q } }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.result) {
        setError(data?.detail || data?.error || 'Could not profile that SMILES. Check the structure and try again.');
        setResult(null);
      } else {
        setResult(data.result as ProfileResult);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  const props = result?.properties;
  const admetWired = caps?.services?.admet?.wired ?? false;
  const complianceWired = caps?.compliance?.wired ?? false;
  const admet = result?.admet;
  const admetEntries = admet && typeof admet === 'object' ? Object.entries(admet) : [];
  const lipinskiPass = props?.lipinski_pass;

  return (
    <div className="max-w-4xl">
      {/* header */}
      <div>
        <h1 className="heading-3 text-ink">
          Molecule profile
        </h1>
        <p className="text-sm text-ink-subtle mt-1">
          Paste a SMILES to get computed properties in about a second — no account, no key.
        </p>
      </div>

      {/* input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(smiles);
        }}
        className="bg-bg border border-border rounded-md p-5 mt-6"
      >
        <label className="block text-sm font-medium text-ink mb-2">SMILES</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={smiles}
            onChange={(e) => setSmiles(e.target.value)}
            spellCheck={false}
            placeholder="e.g. CC(=O)Oc1ccccc1C(=O)O"
            className="field flex-1 font-mono"
          />
          <button
            type="submit"
            disabled={loading || !smiles.trim()}
            className={buttonVariants({ variant: 'primary' })}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FlaskConical className="h-4 w-4" />}
            {loading ? 'Profiling…' : 'Profile'}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-3">
          <span className="text-xs text-ink-subtle">Try:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.name}
              type="button"
              onClick={() => {
                setSmiles(ex.smiles);
                run(ex.smiles);
              }}
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              {ex.name}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="flex items-start gap-2 px-4 py-3 mt-5 bg-danger-bg rounded-md text-sm text-danger">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!result && !error && !loading && (
        <div className="border border-dashed border-border rounded-md px-6 py-12 mt-5 text-center text-sm text-ink-subtle">
          Enter a SMILES above and press Profile. Properties are computed locally by the engine; ADMET needs your
          ADMET service, and compliance checks need NovoMCP compliance or another compliance service, both set in Connections.
        </div>
      )}

      {result && props && (
        <div className="mt-6 space-y-5">
          {/* summary strip — headline numbers */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-border border border-border rounded-md overflow-hidden">
            {SUMMARY.map((s) => (
              <div key={s.key} className="bg-bg px-5 py-5">
                <p className="text-xs text-ink-subtle">{s.label}</p>
                <p className="heading-3 text-ink mt-1.5">
                  {fmt(props[s.key])}
                  {s.unit && props[s.key] !== undefined && (
                    <span className="text-xs text-ink-subtle ml-1">{s.unit}</span>
                  )}
                </p>
              </div>
            ))}
            <div className="bg-bg px-5 py-5">
              <p className="text-xs text-ink-subtle">Lipinski</p>
              <p className="mt-2">
                {lipinskiPass ? (
                  <Status tone="success">Pass</Status>
                ) : (
                  <Status tone="danger">Fail</Status>
                )}
              </p>
            </div>
          </div>

          {/* full property grid */}
          <Panel title="Properties" note={result.source ? `source: ${result.source}` : undefined}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-5">
              {DETAIL.map(({ key, label, unit }) => (
                <div key={key}>
                  <p className="text-xs text-ink-subtle mb-1">{label}</p>
                  <p className="text-sm text-ink tabular-nums">
                    {fmt(props[key])}
                    {unit && props[key] !== undefined && <span className="text-xs text-ink-subtle ml-1">{unit}</span>}
                  </p>
                </div>
              ))}
            </div>
          </Panel>

          {/* ADMET */}
          <Panel title="ADMET" icon={<FlaskConical className="h-3.5 w-3.5" />}>
            {result.admet_available && admetEntries.length > 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-5">
                {admetEntries.map(([k, v]) => (
                  <div key={k}>
                    <p className="text-xs text-ink-subtle mb-1">{admetLabel(k)}</p>
                    <p className="text-sm text-ink tabular-nums">{typeof v === 'number' ? fmt(v) : String(v)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <NotWired text="ADMET predictions need the ADMET service. It is open source: run it on your own hardware or a DGX Spark and connect it." wired={admetWired} />
            )}
          </Panel>

          {/* Compliance */}
          <Panel title="Compliance" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
            {complianceWired ? (
              <ComplianceCheck
                key={result.smiles}
                smiles={result.smiles}
                hosted={caps?.compliance?.hosted ?? false}
                keyRejected={caps?.compliance?.keyAccepted === false}
              />
            ) : (
              <NotWired
                text="Regulatory screening needs a compliance service: NovoMCP's at api.novomcp.com with an API key, or any compatible endpoint."
                wired={false}
              />
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}

function Panel({ title, note, icon, children }: { title: string; note?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="bg-bg border border-border rounded-md overflow-hidden">
      <div className="px-6 py-3.5 border-b border-border flex items-center justify-between">
        <h2 className="heading-4 text-ink flex items-center gap-2">
          {icon && <span className="text-ink-subtle">{icon}</span>}
          {title}
        </h2>
        {note && <span className="text-xs text-ink-subtle font-mono">{note}</span>}
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
  );
}

// check_compliance on demand, never on Profile: on api.novomcp.com each check
// is billed. Reads the hosted result shape (overall_status, base_compliance,
// recommendations) and shows any other service's response as JSON.
const JURISDICTIONS = ['US', 'EU', 'UK', 'JP', 'GLOBAL'];
const USES = ['research', 'pharmaceutical'];
// The hosted service reports PROCEED / CAUTION / STOP; its raw statuses
// (PASS, CONDITIONAL, REVIEW_REQUIRED, BLOCKED, ...) are listed for services
// that pass them through.
const STATUS_TONE: Record<string, StatusTone> = {
  PROCEED: 'success',
  CAUTION: 'warning',
  STOP: 'danger',
  PASS: 'success',
  PASS_WITH_WARNINGS: 'warning',
  CONDITIONAL: 'warning',
  REVIEW_REQUIRED: 'warning',
  BLOCKED: 'danger',
};

function ComplianceCheck({ smiles, hosted, keyRejected }: { smiles: string; hosted: boolean; keyRejected: boolean }) {
  const [jurisdiction, setJurisdiction] = useState('US');
  const [intendedUse, setIntendedUse] = useState('research');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);

  async function check() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/local/tools/check_compliance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ arguments: { smiles, context: { intended_use: intendedUse, jurisdiction } } }),
      });
      const data = await res.json().catch(() => null);
      const detail = data?.detail;
      if (!res.ok || !data?.result) {
        setError((typeof detail === 'string' ? detail : detail?.error) || data?.error || `Check failed (${res.status})`);
        setReport(null);
      } else {
        setReport((data.result.compliance ?? data.result) as Record<string, unknown>);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setRunning(false);
    }
  }

  if (keyRejected) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-warning">The compliance service refused the API key, so checks would fail.</p>
        <Link href="/connections" className="inline-flex items-center gap-1.5 text-sm text-link hover:underline">
          Update the key in Connections <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  const status = report ? String(report.overall_status ?? report.status ?? '') : '';
  const base = (report?.base_compliance ?? {}) as Record<string, unknown>;
  // The flag list is the one field whose name ends in _flags.
  const flagsOf = (o: Record<string, unknown> | null | undefined) =>
    o ? Object.entries(o).find(([k]) => k.endsWith('_flags'))?.[1] : undefined;
  const rawFlags = flagsOf(base) ?? flagsOf(report);
  const flags = Array.isArray(rawFlags) ? rawFlags.map(String) : rawFlags ? String(rawFlags).split(/[,;]\s*/).filter(Boolean) : [];
  const recs = Array.isArray(report?.recommendations) ? (report?.recommendations as unknown[]).map(String) : [];
  const select =
    'field';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-ink flex flex-col gap-1.5">
          Jurisdiction
          <select value={jurisdiction} onChange={(e) => setJurisdiction(e.target.value)} className={select}>
            {JURISDICTIONS.map((j) => <option key={j} value={j}>{j}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium text-ink flex flex-col gap-1.5">
          Intended use
          <select value={intendedUse} onChange={(e) => setIntendedUse(e.target.value)} className={select}>
            {USES.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <button
          type="button"
          onClick={check}
          disabled={running}
          className={buttonVariants({ variant: 'secondary' })}
        >
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          {running ? 'Checking…' : 'Run compliance check'}
        </button>
      </div>
      {hosted && (
        <p className="text-xs text-ink-subtle">NovoMCP compliance on api.novomcp.com: each check is billed to the account that owns your API key.</p>
      )}
      {error && (
        <p className="flex items-start gap-1.5 text-sm text-danger">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      {report && (
        <div className="flex flex-col gap-3">
          {status && (
            <div className="flex flex-wrap items-center gap-2">
              <Status tone={STATUS_TONE[status] ?? 'warning'}>{status.replace(/_/g, ' ')}</Status>
              {flags.map((f) => (
                <span key={f} className="text-xs font-mono px-2 py-0.5 rounded-sm border border-border text-ink-muted">{f}</span>
              ))}
            </div>
          )}
          {recs.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-ink-muted space-y-1">
              {recs.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          )}
          {!status && (
            <pre className="text-xs font-mono text-ink-muted bg-surface border border-border rounded-sm p-3 overflow-x-auto max-h-64">
              {JSON.stringify(report, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function NotWired({ text, wired }: { text: string; wired: boolean }) {
  if (wired) {
    return <p className="text-sm text-ink-subtle">Service connected, but it returned no data for this molecule.</p>;
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-ink-subtle">{text}</p>
      <Link href="/connections" className="inline-flex items-center gap-1.5 text-sm text-link hover:underline">
        Connect it in Connections <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
