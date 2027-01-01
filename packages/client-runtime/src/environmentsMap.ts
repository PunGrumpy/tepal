import type { ConnectionRouteKind, EnvironmentConnectionPhase } from "./connection/index.ts";
import { linkBackOffer } from "./linkBatch.ts";
import { peerLinkHealth, type PeerLinkHealth } from "./state/peerLinks.ts";
import { AuthMcpClientAccess } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import type { PeerLinkSummary } from "@t3tools/contracts/peerLink";
import { normalizeSearchText } from "@t3tools/shared/searchRanking";
import type * as DateTime from "effect/DateTime";

export const FLEET_CLIENT_NODE_ID = "client";

/** What this client knows of the links an environment holds to others. */
export type FleetOutgoingLinks =
  | { readonly state: "loaded"; readonly links: ReadonlyArray<PeerLinkSummary> }
  | { readonly state: "loading" }
  | { readonly state: "error"; readonly message: string }
  /** Connected, but linked environments is off or unsupported there. */
  | { readonly state: "off" }
  /** Not connected, or not allowed to read: it may hold links this client cannot see. */
  | { readonly state: "unknown" };

export interface FleetRouteInput {
  readonly id: string;
  readonly kind: ConnectionRouteKind;
  /** The route's own label when it says more than its kind, such as "Tailscale HTTPS". */
  readonly label?: string;
}

export interface FleetEnvironmentInput {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly machine: EnvironmentMachineKind | null;
  readonly phase: EnvironmentConnectionPhase;
  /** Switched on in this client. A switched-off environment is saved but never dialled. */
  readonly enabled: boolean;
  /** Saved routes, preferred first. */
  readonly routes: ReadonlyArray<FleetRouteInput>;
  /** The route carrying the connection, when the client is connected and knows it. */
  readonly activeRouteId: string | null;
  readonly refusedRouteIds: ReadonlyArray<string>;
  readonly outgoing: FleetOutgoingLinks;
  /** Linked environments is supported and switched on there. */
  readonly offersLinks: boolean;
  /** This client's session there may create links from it and pairing codes on it. */
  readonly canWriteAccess: boolean;
  /** An address another machine can reach it at, so a link to it needs no typed address. */
  readonly hasLinkAddress: boolean;
}

/** A machine on the user's T3 Connect account that this client has not saved. */
export interface FleetConnectMachineInput {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly machine: EnvironmentMachineKind | null;
  readonly availability: "checking" | "online" | "offline" | "error";
}

/**
 * How a route is doing, from what the client knows: which one carries the connection, which the
 * host refused, and the environment's phase. It never probes a route to find out.
 */
export type FleetRouteState =
  | "in-use"
  | "standby"
  | "trying"
  /** The environment cannot be reached right now, over any route. */
  | "down"
  /** Not dialled: the environment is switched off, or needs an update first. */
  | "idle"
  | "refused"
  /** A T3 Connect machine this client could add; no route is saved yet. */
  | "offered";

/** Why an environment can or cannot be the source of a new link. */
export type FleetLinking = "ready" | "disconnected" | "off" | "forbidden";

export type FleetNode =
  | { readonly id: string; readonly kind: "client"; readonly label: string }
  | {
      readonly id: string;
      readonly kind: "environment";
      readonly environmentId: EnvironmentId;
      readonly label: string;
      readonly machine: EnvironmentMachineKind | null;
      readonly phase: EnvironmentConnectionPhase;
      readonly enabled: boolean;
      readonly routeCount: number;
      readonly outgoing: FleetOutgoingLinks["state"];
      readonly outgoingError: string | null;
      readonly linking: FleetLinking;
      /** The client can mint a pairing code there itself, so linking to it asks for none. */
      readonly mintable: boolean;
      readonly canWriteAccess: boolean;
      readonly hasLinkAddress: boolean;
    }
  | {
      readonly id: string;
      readonly kind: "connect";
      readonly environmentId: EnvironmentId;
      readonly label: string;
      readonly machine: EnvironmentMachineKind | null;
      readonly availability: FleetConnectMachineInput["availability"];
    }
  /** Seen only as another environment's link target; the client is not connected to it. */
  | {
      readonly id: string;
      readonly kind: "target";
      readonly environmentId: EnvironmentId;
      readonly label: string;
      /** Where the first environment linking to it reaches it. */
      readonly address: string | null;
    };

export type FleetEnvironmentNode = Extract<FleetNode, { kind: "environment" }>;

export type FleetEdge =
  | {
      readonly id: string;
      readonly kind: "route";
      readonly from: string;
      readonly to: string;
      readonly routeId: string;
      readonly routeKind: ConnectionRouteKind;
      readonly routeLabel?: string;
      readonly state: FleetRouteState;
    }
  | {
      readonly id: string;
      readonly kind: "link";
      readonly from: string;
      readonly to: string;
      readonly sourceEnvironmentId: EnvironmentId;
      readonly link: PeerLinkSummary;
      readonly health: PeerLinkHealth;
    };

export type FleetRouteEdge = Extract<FleetEdge, { kind: "route" }>;
export type FleetLinkEdge = Extract<FleetEdge, { kind: "link" }>;

export interface FleetGraph {
  readonly nodes: ReadonlyArray<FleetNode>;
  readonly edges: ReadonlyArray<FleetEdge>;
}

export const fleetEnvironmentNodeId = (environmentId: EnvironmentId) => `env:${environmentId}`;

function routeState(environment: FleetEnvironmentInput, routeId: string): FleetRouteState {
  if (environment.refusedRouteIds.includes(routeId)) return "refused";
  if (!environment.enabled) return "idle";
  switch (environment.phase) {
    case "connected":
      return routeId === environment.activeRouteId ? "in-use" : "standby";
    case "connecting":
      return "trying";
    case "unsupported":
    case "available":
      return "idle";
    case "reconnecting":
    case "error":
    case "offline":
      return "down";
  }
}

function linking(environment: FleetEnvironmentInput): FleetLinking {
  if (environment.phase !== "connected") return "disconnected";
  if (!environment.offersLinks) return "off";
  return environment.canWriteAccess ? "ready" : "forbidden";
}

/**
 * One node per machine however often it is named: an environment listed twice, a link repeated
 * in a list, a T3 Connect machine the client also saved, and a link to a machine the client
 * knows all land on the same node. Each saved route is its own edge from the client.
 */
export function buildFleetGraph(input: {
  readonly clientLabel: string;
  readonly environments: ReadonlyArray<FleetEnvironmentInput>;
  readonly connectMachines?: ReadonlyArray<FleetConnectMachineInput>;
  readonly now: DateTime.Utc;
}): FleetGraph {
  const nodes = new Map<string, FleetNode>([
    [FLEET_CLIENT_NODE_ID, { id: FLEET_CLIENT_NODE_ID, kind: "client", label: input.clientLabel }],
  ]);
  const edges = new Map<string, FleetEdge>();
  const environments = input.environments.filter(
    (environment, index, all) =>
      all.findIndex((other) => other.environmentId === environment.environmentId) === index,
  );
  for (const environment of environments) {
    const id = fleetEnvironmentNodeId(environment.environmentId);
    nodes.set(id, {
      id,
      kind: "environment",
      environmentId: environment.environmentId,
      label: environment.label,
      machine: environment.machine,
      phase: environment.phase,
      enabled: environment.enabled,
      routeCount: environment.routes.length,
      outgoing: environment.outgoing.state,
      outgoingError: environment.outgoing.state === "error" ? environment.outgoing.message : null,
      linking: linking(environment),
      mintable:
        environment.phase === "connected" &&
        environment.canWriteAccess &&
        environment.hasLinkAddress,
      canWriteAccess: environment.canWriteAccess,
      hasLinkAddress: environment.hasLinkAddress,
    });
    for (const route of environment.routes) {
      const edgeId = `route:${id}:${route.id}`;
      if (edges.has(edgeId)) continue;
      edges.set(edgeId, {
        id: edgeId,
        kind: "route",
        from: FLEET_CLIENT_NODE_ID,
        to: id,
        routeId: route.id,
        routeKind: route.kind,
        ...(route.label === undefined ? {} : { routeLabel: route.label }),
        state: routeState(environment, route.id),
      });
    }
  }
  for (const machine of input.connectMachines ?? []) {
    const id = fleetEnvironmentNodeId(machine.environmentId);
    if (nodes.has(id)) continue;
    nodes.set(id, {
      id,
      kind: "connect",
      environmentId: machine.environmentId,
      label: machine.label,
      machine: machine.machine,
      availability: machine.availability,
    });
    edges.set(`route:${id}:offer`, {
      id: `route:${id}:offer`,
      kind: "route",
      from: FLEET_CLIENT_NODE_ID,
      to: id,
      routeId: "offer",
      routeKind: "relay",
      state: "offered",
    });
  }
  for (const environment of environments) {
    if (environment.outgoing.state !== "loaded") continue;
    const from = fleetEnvironmentNodeId(environment.environmentId);
    for (const link of environment.outgoing.links) {
      const to = fleetEnvironmentNodeId(link.environmentId);
      const id = `link:${from}>${to}`;
      if (to === from || edges.has(id)) continue;
      if (!nodes.has(to)) {
        nodes.set(to, {
          id: to,
          kind: "target",
          environmentId: link.environmentId,
          label: link.label,
          address: link.urls[0] ?? null,
        });
      }
      edges.set(id, {
        id,
        kind: "link",
        from,
        to,
        sourceEnvironmentId: environment.environmentId,
        link,
        health: peerLinkHealth(link, input.now),
      });
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

export const isLinkEdge = (edge: FleetEdge): edge is FleetLinkEdge => edge.kind === "link";
export const isRouteEdge = (edge: FleetEdge): edge is FleetRouteEdge => edge.kind === "route";

/**
 * By machine, the one route that stands for how this client reaches it: the route in use, else
 * the first one saved that the host has not refused.
 */
export function fleetMainRoutes(graph: FleetGraph): ReadonlyMap<string, FleetRouteEdge> {
  const rank = (edge: FleetRouteEdge) =>
    edge.state === "in-use" ? 0 : edge.state === "refused" ? 2 : 1;
  const mains = new Map<string, FleetRouteEdge>();
  for (const edge of graph.edges.filter(isRouteEdge)) {
    const held = mains.get(edge.to);
    if (held === undefined || rank(edge) < rank(held)) mains.set(edge.to, edge);
  }
  return mains;
}

/** The access most links grant; of two as common, the wider one. */
export function fleetUsualAccess(graph: FleetGraph): AuthMcpClientAccess | null {
  const counts = new Map<AuthMcpClientAccess, number>();
  for (const { link } of graph.edges.filter(isLinkEdge)) {
    counts.set(link.access, (counts.get(link.access) ?? 0) + 1);
  }
  let usual: AuthMcpClientAccess | null = null;
  for (const access of ACCESS_ORDER) {
    if ((counts.get(access) ?? 0) >= Math.max(1, counts.get(usual ?? access) ?? 0)) usual = access;
  }
  return usual;
}

/** Two machines linked to each other at the same access: the details show the two together. */
export interface FleetTwoWayLink {
  /** The link from the machine listed first. */
  readonly forward: FleetLinkEdge;
  readonly back: FleetLinkEdge;
}

/**
 * Every two-way link, under the id of each of its two links. Links at different access levels
 * say different things, so they stay apart.
 */
export function fleetTwoWayLinks(graph: FleetGraph): ReadonlyMap<string, FleetTwoWayLink> {
  const links = new Map(graph.edges.filter(isLinkEdge).map((edge) => [edge.id, edge]));
  const pairs = new Map<string, FleetTwoWayLink>();
  for (const forward of links.values()) {
    const back = links.get(`link:${forward.to}>${forward.from}`);
    if (back === undefined || back.link.access !== forward.link.access || pairs.has(forward.id)) {
      continue;
    }
    const pair = { forward, back };
    pairs.set(forward.id, pair).set(back.id, pair);
  }
  return pairs;
}

/** Worst first: expired, failing, not answering, expiring soon, fine. */
export const linkTroubleRank = (health: PeerLinkHealth) =>
  health.kind === "expired"
    ? 0
    : health.kind === "failing"
      ? 1
      : health.kind === "unreachable"
        ? 2
        : health.expiresInDays === null
          ? 4
          : 3;

/**
 * Whether the map offers to link a one-way link's target back to its source: the same rule
 * the link dialogs use, read from what the map knows of the two machines.
 */
export function fleetLinkBackOffered(graph: FleetGraph, edge: FleetLinkEdge): boolean {
  const source = graph.nodes.find((node) => node.id === edge.from);
  const target = graph.nodes.find((node) => node.id === edge.to);
  if (source?.kind !== "environment" || target?.kind !== "environment") return false;
  const offer = linkBackOffer({
    source: {
      environmentId: source.environmentId,
      connected: source.phase === "connected",
      writable: source.canWriteAccess,
      urls: source.hasLinkAddress ? [""] : [],
    },
    target: {
      connected: target.phase === "connected",
      offersLinks: target.linking !== "off",
      writable: target.canWriteAccess,
      links:
        target.outgoing === "loaded"
          ? graph.edges
              .filter(isLinkEdge)
              .filter((other) => other.from === target.id)
              .map((other) => other.link)
          : null,
    },
  });
  return offer.kind === "offered";
}

/**
 * The setup in two numbers. `links` is null when the total is not known: a list still loading,
 * none read, or one failed among several. A failed or unread list is not "no links".
 */
export function fleetSummary(graph: FleetGraph): {
  readonly machines: number;
  readonly links: number | null;
  readonly loading: boolean;
} {
  const connected = graph.nodes.filter(
    (node) => node.kind === "environment" && node.phase === "connected",
  ) as FleetEnvironmentNode[];
  const loading = connected.some((node) => node.outgoing === "loading");
  const known =
    !loading &&
    connected.some((node) => node.outgoing === "loaded") &&
    !connected.some((node) => node.outgoing === "error");
  return {
    machines: graph.nodes.length - 1,
    links: known ? graph.edges.filter(isLinkEdge).length : null,
    loading,
  };
}

/** Whether a link wants the user's attention: anything but reachable with time left. */
export const linkNeedsAttention = (health: PeerLinkHealth) =>
  health.kind !== "reachable" || health.expiresInDays !== null;

const ACCESS_ORDER = AuthMcpClientAccess.literals;
const labelOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Why an environment with no links is folded away: what the client knows of it, never a probe. */
export type FleetFoldGroup = "offline" | "off" | "update" | "not-added";

/**
 * Machines drawn as a single node, each still listed in the details. `targets` are machines
 * known only through links, all linked from the same environments at the same access levels:
 * a thousand VMs under two hosts cost one node and two lines. `environments` are ones this app
 * is not connected to and that take part in no link, grouped by why.
 */
export interface FleetStack {
  readonly id: string;
  readonly kind: "targets" | "environments";
  /** The environments linking to every member, uppermost first. Empty for `environments`. */
  readonly sources: ReadonlyArray<{
    readonly sourceId: string;
    readonly access: AuthMcpClientAccess;
  }>;
  readonly group: FleetFoldGroup | null;
  /** In name order, so the first and last name the range. */
  readonly memberIds: ReadonlyArray<string>;
  readonly edgeIds: ReadonlyArray<string>;
  /** Members every one of whose links answers. */
  readonly reachable: number;
  readonly firstLabel: string;
  readonly lastLabel: string;
  readonly expanded: boolean;
  /** The members an open stack draws on the map; the rest are in the details only. */
  readonly shownIds: ReadonlyArray<string>;
}

/** Below this many machines a group of link targets is clearer drawn one by one. */
const FLEET_STACK_MIN = 5;
/** Environments fold only once the client knows more than this many. */
const FLEET_FOLD_ENVIRONMENTS_OVER = 12;
/** A folded group of environments needs at least this many; fewer stay as cards. */
const FLEET_FOLD_MIN = 3;
/** An open stack draws this many machines at most, then one card for the rest. */
export const FLEET_STACK_SHOWN_MAX = 24;

export const fleetMoreNodeId = (stackId: string) => `more:${stackId}`;

function foldGroup(node: FleetNode): FleetFoldGroup | null {
  if (node.kind === "connect") return "not-added";
  if (node.kind !== "environment") return null;
  if (node.phase === "unsupported") return "update";
  if (!node.enabled) return "off";
  // One still dialling stays a card: it is about to change, and the user is watching it.
  return node.phase === "offline" || node.phase === "error" || node.phase === "available"
    ? "offline"
    : null;
}

const FOLD_ORDER: ReadonlyArray<FleetFoldGroup> = ["offline", "off", "update", "not-added"];

export function fleetStacks(graph: FleetGraph, expanded: ReadonlySet<string>): FleetStack[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const order = new Map(graph.nodes.map((node, index) => [node.id, index]));
  const label = (id: string) => byId.get(id)?.label ?? "";
  const byLabel = (left: string, right: string) =>
    labelOrder.compare(label(left), label(right)) || (left < right ? -1 : 1);
  const links = graph.edges.filter(isLinkEdge);
  const incoming = new Map<string, FleetLinkEdge[]>();
  for (const link of links) {
    if (byId.get(link.to)?.kind !== "target") continue;
    const into = incoming.get(link.to);
    if (into === undefined) incoming.set(link.to, [link]);
    else into.push(link);
  }
  // Keyed by the exact set of (host, access) links in, so every member is drawn by the same lines.
  const groups = new Map<string, Array<{ id: string; links: FleetLinkEdge[] }>>();
  for (const [id, unsorted] of incoming) {
    const into = unsorted.slice().sort((a, b) => order.get(a.from)! - order.get(b.from)!);
    const key = `stack:${into.map((link) => `${link.from}:${link.link.access}`).join("|")}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [{ id, links: into }]);
    else group.push({ id, links: into });
  }
  const make = (
    id: string,
    kind: FleetStack["kind"],
    memberIds: ReadonlyArray<string>,
    rest: Pick<FleetStack, "sources" | "group" | "edgeIds" | "reachable">,
  ): FleetStack => ({
    id,
    kind,
    ...rest,
    memberIds,
    firstLabel: label(memberIds[0]!),
    lastLabel: label(memberIds.at(-1)!),
    expanded: expanded.has(id),
    shownIds:
      memberIds.length > FLEET_STACK_SHOWN_MAX
        ? memberIds.slice(0, FLEET_STACK_SHOWN_MAX)
        : memberIds,
  });
  const stacks: FleetStack[] = [];
  for (const [id, unsorted] of groups) {
    if (unsorted.length < FLEET_STACK_MIN) continue;
    const members = unsorted.slice().sort((left, right) => byLabel(left.id, right.id));
    stacks.push(
      make(
        id,
        "targets",
        members.map((member) => member.id),
        {
          sources: members[0]!.links.map((link) => ({
            sourceId: link.from,
            access: link.link.access,
          })),
          group: null,
          edgeIds: members.flatMap((member) => member.links.map((link) => link.id)),
          reachable: members.filter((member) =>
            member.links.every((link) => link.health.kind === "reachable"),
          ).length,
        },
      ),
    );
  }
  const hosts = graph.nodes.filter(
    (node) => node.kind === "environment" || node.kind === "connect",
  );
  if (hosts.length <= FLEET_FOLD_ENVIRONMENTS_OVER) return stacks;
  const linked = new Set(links.flatMap((link) => [link.from, link.to]));
  const routesOf = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.kind !== "route") continue;
    const routes = routesOf.get(edge.to);
    if (routes === undefined) routesOf.set(edge.to, [edge.id]);
    else routes.push(edge.id);
  }
  for (const group of FOLD_ORDER) {
    const memberIds = hosts
      .filter((host) => !linked.has(host.id) && foldGroup(host) === group)
      .map((host) => host.id)
      .slice()
      .sort(byLabel);
    if (memberIds.length < FLEET_FOLD_MIN) continue;
    stacks.push(
      make(`fold:${group}`, "environments", memberIds, {
        sources: [],
        group,
        edgeIds: memberIds.flatMap((id) => routesOf.get(id) ?? []),
        reachable: 0,
      }),
    );
  }
  return stacks;
}

export type FleetFocus =
  | { readonly kind: "node"; readonly id: string }
  | { readonly kind: "edge"; readonly id: string }
  | { readonly kind: "stack"; readonly id: string };

/** What linking `sourceId` to `targetId` would take, or why the map does not offer it. */
export type FleetLinkOffer =
  | {
      readonly kind: "unavailable";
      readonly reason:
        | "not-an-environment"
        | "same-machine"
        | "source-disconnected"
        | "source-off"
        | "source-forbidden";
    }
  | {
      readonly kind: "link";
      readonly sourceEnvironmentId: EnvironmentId;
      /**
       * `code-less`: the client mints the pairing code on the target with its own session there.
       * `pairing-code`: the user brings one from the target.
       * `through-link`: a machine that links to the target at full access gets the code there.
       */
      readonly path: "code-less" | "pairing-code" | "through-link";
      /** The pair is already linked, so linking again renews it. */
      readonly renews: boolean;
      readonly target:
        | { readonly kind: "machine"; readonly environmentId: EnvironmentId }
        /** A machine the client has no entry for: only an address another host uses. */
        | {
            readonly kind: "address";
            /** The source's own saved addresses when it links there already, else another host's. */
            readonly addresses: ReadonlyArray<string>;
            /** The addresses are the source's own, so a code from any path links at them. */
            readonly saved: boolean;
            /**
             * The machine the addresses must answer as. Only set when the source's links are
             * known, so naming it never lets a link the source already has move elsewhere.
             */
            readonly expected?: { readonly environmentId: EnvironmentId; readonly label: string };
            /** The linked machine itself, and the one that can get a pairing code from it. */
            readonly through?: {
              readonly viaEnvironmentId: EnvironmentId;
              readonly environmentId: EnvironmentId;
              readonly label: string;
            };
          };
    };

export function fleetLinkOffer(
  graph: FleetGraph,
  sourceId: string,
  targetId: string,
): FleetLinkOffer {
  const source = graph.nodes.find((node) => node.id === sourceId);
  const target = graph.nodes.find((node) => node.id === targetId);
  if (source?.kind !== "environment" || target === undefined || target.kind === "client") {
    return { kind: "unavailable", reason: "not-an-environment" };
  }
  if (source.id === target.id) return { kind: "unavailable", reason: "same-machine" };
  if (source.linking !== "ready") {
    return { kind: "unavailable", reason: `source-${source.linking}` as const };
  }
  const own = graph.edges.find(
    (edge): edge is FleetLinkEdge =>
      edge.kind === "link" && edge.from === source.id && edge.to === target.id,
  );
  const base = {
    kind: "link",
    sourceEnvironmentId: source.environmentId,
    renews: own !== undefined && own.health.kind !== "expired",
  } as const;
  if (target.kind === "target") {
    const known = source.outgoing === "loaded";
    // Only a full-access link may mint a code there, and only a session that manages access on
    // the machine holding that link may ask it to.
    // A code got through a link always names the machine, so it too needs the source's links.
    const via = graph.edges.find(
      (edge): edge is FleetLinkEdge =>
        known &&
        edge.kind === "link" &&
        edge.to === target.id &&
        edge.from !== source.id &&
        edge.link.access === "full-access" &&
        edge.health.kind === "reachable" &&
        graph.nodes.some(
          (node) =>
            node.id === edge.from &&
            node.kind === "environment" &&
            node.phase === "connected" &&
            node.canWriteAccess,
        ),
    );
    // A link the source has keeps its own addresses, even if the client thinks it expired.
    const ownUrls = own?.link.urls.filter((url) => url.trim() !== "") ?? [];
    return {
      ...base,
      path: via === undefined ? "pairing-code" : "through-link",
      target: {
        kind: "address",
        addresses: own !== undefined ? ownUrls : target.address === null ? [] : [target.address],
        saved: ownUrls.length > 0,
        // A link the source has without an address of its own names no machine at another's.
        ...(known && (own === undefined || ownUrls.length > 0)
          ? { expected: { environmentId: target.environmentId, label: target.label } }
          : {}),
        ...(via === undefined
          ? {}
          : {
              through: {
                viaEnvironmentId: via.sourceEnvironmentId,
                environmentId: target.environmentId,
                label: target.label,
              },
            }),
      },
    };
  }
  return {
    ...base,
    path: target.kind === "environment" && target.mintable ? "code-less" : "pairing-code",
    target: { kind: "machine", environmentId: target.environmentId },
  };
}

/** Some of a stack's linked machines do not answer: its label says how many do. */
export const fleetStackPartial = (stack: FleetStack) =>
  stack.kind === "targets" && stack.reachable < stack.memberIds.length;

export interface FleetRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface FleetPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * The machine whose links the map shows while nothing else is in focus: the one this app runs
 * on, else the first one with a link.
 */
export function fleetHomeId(graph: FleetGraph): string | null {
  const links = graph.edges.filter(isLinkEdge);
  const linked = new Set(links.flatMap((link) => [link.from, link.to]));
  const here = graph.edges.find(
    (edge) =>
      edge.kind === "route" &&
      edge.routeKind === "loopback" &&
      edge.state === "in-use" &&
      linked.has(edge.to),
  );
  return (
    here?.to ??
    graph.nodes.find((node) => node.kind === "environment" && linked.has(node.id))?.id ??
    null
  );
}

/** What pressing or dropping an environment's link handle starts. */
export type FleetLinkAction =
  /** The batch flow, opened on these machines. Which of them it can link is its own to say. */
  | {
      readonly kind: "batch";
      readonly sourceEnvironmentId: EnvironmentId;
      readonly environmentIds: ReadonlyArray<EnvironmentId>;
    }
  /**
   * None of the machines dropped on can be linked from here in one go: this client has no
   * session on any of them, so each needs a pairing code. `machineIds` are the map's nodes.
   */
  | {
      readonly kind: "code-only";
      readonly sourceId: string;
      readonly sourceEnvironmentId: EnvironmentId;
      readonly machineIds: ReadonlyArray<string>;
    }
  /** The single link flow; `offer` is null when no machine was named. */
  | {
      readonly kind: "single";
      readonly sourceEnvironmentId: EnvironmentId;
      readonly offer: Extract<FleetLinkOffer, { kind: "link" }> | null;
    };

/**
 * A drop on a stack links to its machines; a drop on a selected machine, or a press of the
 * handle while others are selected, links to the selection. Anything else is one link.
 */
export function fleetLinkAction(
  graph: FleetGraph,
  stacks: ReadonlyArray<FleetStack>,
  selected: ReadonlySet<string>,
  sourceId: string,
  targetId: string | null,
): FleetLinkAction | null {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const source = byId.get(sourceId);
  if (source?.kind !== "environment" || source.linking !== "ready") return null;
  const sourceEnvironmentId = source.environmentId;
  const batch = (picked: Iterable<string>): FleetLinkAction | null => {
    const environmentIds = new Set<EnvironmentId>();
    const machineIds: string[] = [];
    let known = false;
    for (const id of picked) {
      const node = byId.get(id);
      if (node === undefined || node.kind === "client" || node.id === source.id) continue;
      if (!environmentIds.has(node.environmentId)) machineIds.push(node.id);
      environmentIds.add(node.environmentId);
      known ||= node.kind !== "target";
    }
    if (environmentIds.size === 0) return null;
    if (known) return { kind: "batch", sourceEnvironmentId, environmentIds: [...environmentIds] };
    const [only, ...rest] = machineIds;
    if (rest.length > 0 || only === undefined) {
      return { kind: "code-only", sourceId: source.id, sourceEnvironmentId, machineIds };
    }
    // One such machine is the single flow's, which asks for its code.
    const offer = fleetLinkOffer(graph, sourceId, only);
    return offer.kind === "link" ? { kind: "single", sourceEnvironmentId, offer } : null;
  };
  const stack = targetId === null ? undefined : stacks.find((entry) => entry.id === targetId);
  if (stack !== undefined) return batch(stack.memberIds);
  if (targetId === null || selected.has(targetId)) {
    const picked = batch(selected);
    if (picked !== null) return picked;
  }
  if (targetId === null) return { kind: "single", sourceEnvironmentId, offer: null };
  const offer = fleetLinkOffer(graph, sourceId, targetId);
  return offer.kind === "link" ? { kind: "single", sourceEnvironmentId, offer } : null;
}

export function fleetNameMatches(label: string, query: string): boolean {
  const needle = normalizeSearchText(query);
  return needle !== "" && normalizeSearchText(label).includes(needle);
}

/** Machines whose name holds the query, drawn or folded, in name order. */
export function fleetSearch(graph: FleetGraph, query: string): string[] {
  return graph.nodes
    .filter((node) => node.kind !== "client" && fleetNameMatches(node.label, query))
    .slice()
    .sort((left, right) => labelOrder.compare(left.label, right.label))
    .map((node) => node.id);
}

export type FleetDirection = "up" | "down" | "left" | "right";

/** The nearest item in that direction, for arrow keys. Sideways distance counts double. */
export function nextFleetNode(
  rects: ReadonlyMap<string, FleetRect>,
  fromId: string,
  direction: FleetDirection,
): string | null {
  const from = rects.get(fromId);
  if (!from) return null;
  const horizontal = direction === "left" || direction === "right";
  const sign = direction === "left" || direction === "up" ? -1 : 1;
  const center = (rect: FleetRect) => ({
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  });
  const origin = center(from);
  let best: { readonly id: string; readonly score: number } | null = null;
  for (const [id, rect] of rects) {
    if (id === fromId) continue;
    const point = center(rect);
    const along = sign * (horizontal ? point.x - origin.x : point.y - origin.y);
    const across = Math.abs(horizontal ? point.y - origin.y : point.x - origin.x);
    if (along < 1) continue;
    const score = along + across * 2;
    if (best === null || score < best.score) best = { id, score };
  }
  return best?.id ?? null;
}
