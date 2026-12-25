// lucide-react ships no types for this path, which the icon override imports to reach the original set.
declare module "lucide-react/dist/esm/lucide-react.js" {
  export * from "lucide-react";
}

declare module "lucide-react/dist/esm/icons/*.js" {
  import type { IconNode } from "lucide-react";
  export const __iconNode: IconNode;
}
