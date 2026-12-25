// The built-in catalog icons admins pick from. A name is stored on a catalog node; the websites draw
// it with lucide (packages/ui, typed so every name must have one) and the apps with the Ionicons
// glyph given here. A node can instead store "media:<id>" for an image from the media library.

export const CATALOG_ICONS = [
  // Buildings and places
  { name: "house", ionicon: "home-outline" },
  { name: "building", ionicon: "business-outline" },
  { name: "factory", ionicon: "business-outline" },
  { name: "warehouse", ionicon: "file-tray-stacked-outline" },
  { name: "store", ionicon: "storefront-outline" },
  { name: "door", ionicon: "enter-outline" },
  { name: "blinds", ionicon: "reorder-four-outline" },
  { name: "fence", ionicon: "barcode-outline" },
  { name: "tent", ionicon: "bonfire-outline" },
  // Materials and shapes
  { name: "brick-wall", ionicon: "grid-outline" },
  { name: "layers", ionicon: "layers-outline" },
  { name: "cube", ionicon: "cube-outline" },
  { name: "grid", ionicon: "grid-outline" },
  { name: "square", ionicon: "square-outline" },
  { name: "hexagon", ionicon: "prism-outline" },
  { name: "cylinder", ionicon: "ellipse-outline" },
  { name: "mountain", ionicon: "triangle-outline" },
  { name: "gem", ionicon: "diamond-outline" },
  { name: "toy-brick", ionicon: "extension-puzzle-outline" },
  { name: "frame", ionicon: "image-outline" },
  // Wood, garden and weather
  { name: "tree-pine", ionicon: "leaf-outline" },
  { name: "trees", ionicon: "leaf-outline" },
  { name: "leaf", ionicon: "leaf-outline" },
  { name: "sprout", ionicon: "leaf-outline" },
  { name: "flower", ionicon: "flower-outline" },
  { name: "umbrella", ionicon: "umbrella-outline" },
  { name: "sun", ionicon: "sunny-outline" },
  { name: "snowflake", ionicon: "snow-outline" },
  { name: "wind", ionicon: "cloudy-outline" },
  // Heating, cooling and water
  { name: "flame", ionicon: "flame-outline" },
  { name: "heater", ionicon: "flame-outline" },
  { name: "thermometer", ionicon: "thermometer-outline" },
  { name: "fan", ionicon: "aperture-outline" },
  { name: "air-vent", ionicon: "reorder-three-outline" },
  { name: "droplet", ionicon: "water-outline" },
  { name: "droplets", ionicon: "water-outline" },
  { name: "waves", ionicon: "water-outline" },
  { name: "shower", ionicon: "rainy-outline" },
  { name: "bath", ionicon: "water-outline" },
  { name: "toilet", ionicon: "water-outline" },
  { name: "gauge", ionicon: "speedometer-outline" },
  { name: "filter", ionicon: "funnel-outline" },
  { name: "pipette", ionicon: "eyedrop-outline" },
  { name: "fuel", ionicon: "flask-outline" },
  // Electrical and electronics
  { name: "zap", ionicon: "flash-outline" },
  { name: "plug", ionicon: "power-outline" },
  { name: "cable", ionicon: "git-network-outline" },
  { name: "lightbulb", ionicon: "bulb-outline" },
  { name: "lamp", ionicon: "bulb-outline" },
  { name: "lamp-ceiling", ionicon: "bulb-outline" },
  { name: "battery", ionicon: "battery-full-outline" },
  { name: "battery-charging", ionicon: "battery-charging-outline" },
  { name: "cpu", ionicon: "hardware-chip-outline" },
  { name: "wifi", ionicon: "wifi-outline" },
  { name: "router", ionicon: "radio-outline" },
  { name: "smartphone", ionicon: "phone-portrait-outline" },
  { name: "cctv", ionicon: "videocam-outline" },
  { name: "bell", ionicon: "notifications-outline" },
  { name: "siren", ionicon: "alarm-outline" },
  { name: "tv", ionicon: "tv-outline" },
  { name: "speaker", ionicon: "volume-high-outline" },
  // Tools and hardware
  { name: "hammer", ionicon: "hammer-outline" },
  { name: "wrench", ionicon: "build-outline" },
  { name: "drill", ionicon: "construct-outline" },
  { name: "scissors", ionicon: "cut-outline" },
  { name: "axe", ionicon: "hammer-outline" },
  { name: "pickaxe", ionicon: "hammer-outline" },
  { name: "shovel", ionicon: "construct-outline" },
  { name: "ruler", ionicon: "resize-outline" },
  { name: "cog", ionicon: "cog-outline" },
  { name: "settings", ionicon: "settings-outline" },
  { name: "bolt", ionicon: "cog-outline" },
  { name: "link", ionicon: "link-outline" },
  { name: "magnet", ionicon: "magnet-outline" },
  { name: "lock", ionicon: "lock-closed-outline" },
  { name: "key", ionicon: "key-outline" },
  { name: "anchor", ionicon: "boat-outline" },
  { name: "weight", ionicon: "barbell-outline" },
  { name: "scale", ionicon: "scale-outline" },
  { name: "timer", ionicon: "timer-outline" },
  { name: "clock", ionicon: "time-outline" },
  // Paint and cleaning
  { name: "paint-roller", ionicon: "brush-outline" },
  { name: "paintbrush", ionicon: "brush-outline" },
  { name: "paint-bucket", ionicon: "color-fill-outline" },
  { name: "palette", ionicon: "color-palette-outline" },
  { name: "spray-can", ionicon: "color-wand-outline" },
  { name: "sparkles", ionicon: "sparkles-outline" },
  { name: "trash", ionicon: "trash-outline" },
  { name: "recycle", ionicon: "sync-outline" },
  // Safety
  { name: "shield", ionicon: "shield-outline" },
  { name: "shield-check", ionicon: "shield-checkmark-outline" },
  { name: "hard-hat", ionicon: "shield-outline" },
  { name: "glasses", ionicon: "glasses-outline" },
  { name: "hand", ionicon: "hand-left-outline" },
  { name: "ear", ionicon: "ear-outline" },
  { name: "footprints", ionicon: "footsteps-outline" },
  { name: "shirt", ionicon: "shirt-outline" },
  { name: "traffic-cone", ionicon: "warning-outline" },
  { name: "construction", ionicon: "warning-outline" },
  { name: "first-aid", ionicon: "medkit-outline" },
  { name: "fire-extinguisher", ionicon: "flame-outline" },
  // Moving and storing
  { name: "truck", ionicon: "car-outline" },
  { name: "forklift", ionicon: "car-outline" },
  { name: "tractor", ionicon: "car-outline" },
  { name: "car", ionicon: "car-outline" },
  { name: "bicycle", ionicon: "bicycle-outline" },
  { name: "container", ionicon: "cube-outline" },
  { name: "package", ionicon: "cube-outline" },
  { name: "boxes", ionicon: "file-tray-stacked-outline" },
  // Home
  { name: "sofa", ionicon: "bed-outline" },
  { name: "armchair", ionicon: "bed-outline" },
  { name: "bed", ionicon: "bed-outline" },
  { name: "refrigerator", ionicon: "snow-outline" },
  { name: "washing-machine", ionicon: "water-outline" },
  { name: "microwave", ionicon: "tv-outline" },
  { name: "cooking-pot", ionicon: "restaurant-outline" },
  { name: "utensils", ionicon: "restaurant-outline" },
  { name: "gift", ionicon: "gift-outline" },
  { name: "star", ionicon: "star-outline" },
  // Office and signs
  { name: "printer", ionicon: "print-outline" },
  { name: "clipboard", ionicon: "clipboard-outline" },
  { name: "file", ionicon: "document-text-outline" },
  { name: "tag", ionicon: "pricetag-outline" },
  { name: "signpost", ionicon: "trail-sign-outline" },
  { name: "briefcase", ionicon: "briefcase-outline" },
] as const satisfies readonly { name: string; ionicon: string }[];

export type CatalogIconName = (typeof CATALOG_ICONS)[number]["name"];

const NAMES: ReadonlySet<string> = new Set(CATALOG_ICONS.map((icon) => icon.name));

export const isCatalogIconName = (name: string): name is CatalogIconName => NAMES.has(name);

/** A node's stored icon: a built-in name, "media:<MongoDB ObjectId>", or nothing usable. */
export function parseIcon(icon: string | null | undefined): { kind: "builtin"; name: CatalogIconName } | { kind: "media"; id: string } | null {
  if (!icon) return null;
  const media = /^media:([0-9a-f]{24})$/.exec(icon);
  if (media) return { kind: "media", id: media[1]! };
  return isCatalogIconName(icon) ? { kind: "builtin", name: icon } : null;
}
