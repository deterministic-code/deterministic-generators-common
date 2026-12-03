import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  ensureHealth,
  HEALTH_ROUTE_NAME,
  HEALTH_ROUTE_PATH,
  HEALTH_SERVICE_NAME,
} from "../ensure-health.ts";
import { Deterministic, type IDeterministic } from "../deterministic.ts";

const empty = (): IDeterministic =>
  new Deterministic({
    types: [],
    expandedTypes: [],
    datasource: [],
    datasourceSeeds: new Map(),
    services: { services: [] },
    routes: {
      candidates: [],
      customs: [],
      nested: [],
      childrenOnly: new Set(),
      datasource: [],
    },
  });

describe("ensureHealth", () => {
  it("seeds HealthCheckService and GET /api/health", () => {
    const seeded = ensureHealth(empty());
    assert.equal(seeded.services.services[0]?.class, HEALTH_SERVICE_NAME);
    assert.equal(
      seeded.services.services[0]?.module,
      "./services/custom/health-check-service",
    );
    assert.deepEqual(seeded.routes.customs, [
      {
        name: HEALTH_ROUTE_NAME,
        path: HEALTH_ROUTE_PATH,
        method: "GET",
        entity: null,
      },
    ]);
  });

  it("moves an authored health service and path to the front", () => {
    const base = empty();
    const authored = new Deterministic({
      ...base,
      services: {
        services: [
          {
            name: "report",
            tags: ["custom_service"],
            types: [],
            methods: [],
            class: "ReportService",
            module: "./services/custom/report",
            description: "Report",
          },
          {
            name: "health_check",
            tags: ["custom_service"],
            types: [],
            methods: [],
            class: HEALTH_SERVICE_NAME,
            module: "./services/custom/mine",
            description: "Mine",
          },
        ],
      },
      routes: {
        ...base.routes,
        customs: [
          {
            name: "getReport",
            path: "/api/report",
            method: "GET",
            entity: null,
          },
          {
            name: "ready",
            path: HEALTH_ROUTE_PATH,
            method: "GET",
            entity: null,
          },
        ],
      },
    });
    const seeded = ensureHealth(authored);
    assert.deepEqual(
      seeded.services.services.map((c) => c.class),
      [HEALTH_SERVICE_NAME, "ReportService"],
    );
    assert.equal(seeded.services.services[0]?.module, "./services/custom/mine");
    assert.equal(seeded.routes.customs[0]?.name, "ready");
    assert.equal(seeded.routes.customs[1]?.name, "getReport");
  });

  it("is idempotent when health is already first", () => {
    const once = ensureHealth(empty());
    const twice = ensureHealth(once);
    assert.deepEqual(twice.services.services, once.services.services);
    assert.deepEqual(twice.routes.customs, once.routes.customs);
  });
});
