import { Deterministic, type IDeterministic } from "./deterministic.ts";
import type { CustomRouteEntry, ParsedService } from "./specification.ts";

export const HEALTH_SERVICE_NAME = "HealthCheckService";
export const HEALTH_SERVICE_METHOD = "check";
export const HEALTH_ROUTE_NAME = "getHealth";
export const HEALTH_ROUTE_PATH = "/api/health";

const seedService = (): ParsedService => ({
  name: "health_check",
  tags: ["custom_service"],
  types: [],
  methods: [],
  class: HEALTH_SERVICE_NAME,
  module: "./services/custom/health-check-service",
  description: "Liveness probe",
});

const seedRoute = (): CustomRouteEntry => ({
  name: HEALTH_ROUTE_NAME,
  path: HEALTH_ROUTE_PATH,
  method: "GET",
  entity: null,
});

const prepend = <T>(
  list: T[],
  match: (item: T) => boolean,
  seed: T,
): T[] => {
  const idx = list.findIndex(match);
  if (idx === 0) return [...list];
  if (idx > 0) {
    return [list[idx]!, ...list.slice(0, idx), ...list.slice(idx + 1)];
  }
  return [seed, ...list];
};

/** Product default: HealthCheckService + GET /api/health first. */
export const ensureHealth = (deterministic: IDeterministic): IDeterministic =>
  new Deterministic({
    ...deterministic,
    services: {
      services: prepend(
        deterministic.services.services,
        (s) => s.class === HEALTH_SERVICE_NAME,
        seedService(),
      ),
    },
    routes: {
      ...deterministic.routes,
      customs: prepend(
        deterministic.routes.customs,
        (r) => r.path === HEALTH_ROUTE_PATH,
        seedRoute(),
      ),
    },
  });
