/** The two readers that decide what a screen says when data is odd or missing. */
import assert from "node:assert/strict";
import test from "node:test";

import { readAlerts } from "../structural-alerts.ts";
import { readToolError } from "../tool-error.tsx";

test("a molecule flagged by the RDKit screen is not reported as clean", () => {
  // get_molecule_profile's shape for aspirin.
  const alerts = readAlerts({ alert_count: 1, alerts: [{ name: "phenol_ester", catalog: "Brenk" }] });
  assert.deepEqual(alerts, { clean: false, count: 1, catalogs: ["Brenk"] });
});

test("the service-backed shape still reads", () => {
  assert.deepEqual(readAlerts({ has_pains: true, pains_count: 2, has_reactive_groups: false }),
    { clean: false, count: 2, catalogs: ["PAINS"] });
  assert.deepEqual(readAlerts({ has_pains: false, has_reactive_groups: false, has_structural_alerts: false }),
    { clean: true, count: 0, catalogs: [] });
});

test("a screen that ran and found nothing is clean; one that never ran says nothing", () => {
  assert.deepEqual(readAlerts({ alert_count: 0, alerts: [] }), { clean: true, count: 0, catalogs: [] });
  assert.equal(readAlerts({}), null);
  assert.equal(readAlerts(undefined), null);
});

test("a failed screen is neither clean nor flagged", () => {
  assert.deepEqual(readAlerts({ error: "Invalid SMILES: x" }),
    { clean: false, count: 0, catalogs: [], error: "Invalid SMILES: x" });
});

test("a failed tool call is reported with its message and code", () => {
  const error = readToolError({
    isError: true,
    content: [
      { type: "text", text: "The get_credit_usage tool needs a service that isn't configured on this engine." },
      { type: "text", text: JSON.stringify({ error: { code: "SERVICE_NOT_CONFIGURED", tool: "get_credit_usage" } }) },
    ],
  });
  assert.equal(error?.code, "SERVICE_NOT_CONFIGURED");
  assert.match(error?.message ?? "", /isn't configured/);
});

test("a successful call is not an error", () => {
  assert.equal(readToolError({ structuredContent: { smiles: "CCO" } }), null);
  assert.equal(readToolError(null), null);
});
