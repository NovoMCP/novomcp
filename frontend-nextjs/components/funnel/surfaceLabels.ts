// Surface + client lookup tables for the audit-row display.
//
// Two-tier taxonomy:
//   Tier 1 (surface) — small fixed set, drives the chip. Server emits the
//     value via the `X-Novo-Surface` header; persisted to
//     funnel_audit_log.system_metadata.surface. Unknown values render as
//     a neutral "Unknown surface" chip.
//   Tier 2 (client) — free-form string from `X-Novo-Client` /
//     MCP clientInfo.name. Persisted to system_metadata.client.
//     Display table normalizes known names; everything else falls back
//     to the raw string.
//
// Adding a new surface: add a row to SURFACE_TABLE. The chip render uses
// the values directly; no other code change required.
// Adding a new client: add a row to CLIENT_TABLE for nice display, OR do
// nothing — unknown clients render their raw value (e.g.
// "NovoMCP-WordAddin/1.2.3").

import { Bot, CircleHelp, FileText, FlaskConical, Globe, LayoutDashboard, Plug, type LucideIcon } from 'lucide-react';

export interface SurfaceMeta {
  label: string;          // Display name on the chip
  icon: LucideIcon;       // Outline icon before the label
}

/** Tier-1 surface tag → display metadata. Keys match the `X-Novo-Surface`
 *  value the client sends. Versioned tags (e.g. `-v1`) survive a major
 *  contract change without breaking the lookup. */
export const SURFACE_TABLE: Record<string, SurfaceMeta> = {
  'word-addin-v1':         { label: 'Word add-in',         icon: FileText },
  'chrome-ext-v1':         { label: 'Chrome extension',    icon: Globe },
  'mcp-v1':                { label: 'MCP',                 icon: Bot },
  'api-v1':                { label: 'API',                 icon: Plug },
  'dashboard-v1':          { label: 'Dashboard',           icon: LayoutDashboard },
  'workbench-cloud-v1':    { label: 'Workbench (cloud)',   icon: FlaskConical },
  'workbench-desktop-v1':  { label: 'Workbench (desktop)', icon: FlaskConical },
};

const SURFACE_UNKNOWN: SurfaceMeta = { label: 'Unknown surface', icon: CircleHelp };

export function resolveSurface(raw: unknown): { meta: SurfaceMeta; raw: string; known: boolean } {
  if (typeof raw !== 'string' || raw.length === 0) {
    return { meta: SURFACE_UNKNOWN, raw: '', known: false };
  }
  return { meta: SURFACE_TABLE[raw] ?? SURFACE_UNKNOWN, raw, known: raw in SURFACE_TABLE };
}

/** Tier-2 client → nice display name. Anything not in here renders raw. */
export const CLIENT_TABLE: Record<string, string> = {
  // MCP clients (MCP `clientInfo.name`)
  'claude-ai':        'Claude.ai',
  'claude-code':      'Claude Code',
  'cursor':           'Cursor',
  'chatgpt':          'ChatGPT',
  'gemini':           'Gemini',
  'windsurf':         'Windsurf',
  'cline':            'Cline',
  'continue':         'Continue',
  'novo-workbench':   'Novo Workbench',

  // API clients
  'curl':             'curl',
  'python-sdk':       'Python SDK',
  'node-sdk':         'Node SDK',
  'postman':          'Postman',
  'insomnia':         'Insomnia',
  'hex.tech-notebook':'Hex notebook',
  'hex.tech-mcp':     'Hex (MCP)',
};

export function resolveClient(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  return CLIENT_TABLE[raw] ?? raw;
}
