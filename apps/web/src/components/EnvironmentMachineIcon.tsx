import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { msg, type Msg } from "gt-react";
import {
  CloudIcon,
  LaptopIcon,
  MonitorIcon,
  ServerIcon,
  createLucideIcon,
  type LucideProps,
} from "lucide-react";
import type { FunctionComponent } from "react";
import { LinuxIcon } from "./Icons";

const MacMiniIcon = createLucideIcon("mac-mini", [
  [
    "path",
    {
      d: "M5.5 6h13A2.5 2.5 0 0 1 21 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 15.5v-7A2.5 2.5 0 0 1 5.5 6zM7.5 10.6a1.4 1.4 0 1 0 0 2.8a1.4 1.4 0 0 0 0-2.8z",
      fill: "currentColor",
      fillRule: "evenodd",
      stroke: "none",
      key: "case",
    },
  ],
]);

const MacStudioIcon = createLucideIcon("mac-studio", [
  [
    "path",
    {
      d: "M5.5 4.5h13A2.5 2.5 0 0 1 21 7v10a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17V7a2.5 2.5 0 0 1 2.5-2.5zM6.5 14v2h2v-2zM10 14v2h2v-2zM13.5 14v2h4v-2z",
      fill: "currentColor",
      fillRule: "evenodd",
      stroke: "none",
      key: "case",
    },
  ],
]);

const ICON_BY_KIND: Record<EnvironmentMachineKind, FunctionComponent<LucideProps>> = {
  server: ServerIcon,
  cloud: CloudIcon,
  linux: LinuxIcon,
  desktop: MonitorIcon,
  laptop: LaptopIcon,
  "mac-mini": MacMiniIcon,
  "mac-studio": MacStudioIcon,
};

export const ENVIRONMENT_MACHINE_KIND_LABELS: Record<EnvironmentMachineKind, string | Msg> = {
  server: msg("Server"),
  cloud: msg("Cloud VM"),
  linux: msg("Linux/WSL"),
  desktop: msg({ context: "machine type" })`Desktop`,
  laptop: msg("Laptop"),
  "mac-mini": msg("Mini PC"),
  "mac-studio": msg("Workstation"),
};

export function environmentMachineIcon(
  kind: EnvironmentMachineKind,
): FunctionComponent<LucideProps> {
  return ICON_BY_KIND[kind];
}

export function EnvironmentMachineIcon({
  kind,
  ...props
}: LucideProps & { readonly kind: EnvironmentMachineKind }) {
  const Icon = ICON_BY_KIND[kind];
  return <Icon {...props} />;
}
