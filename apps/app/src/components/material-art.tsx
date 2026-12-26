const artwork = [
  ["cement", "cements"], ["rebar", "rebar-steel"], ["building-materials", "bricks"],
  ["tiles", "ceramic-porcelain", "floors"], ["paint", "paints"], ["plumbing"],
  ["electrical", "wire-cable"], ["timber", "sawn-timber"], ["tools", "power-tools"],
];

// The nine illustrations are cells of one WebP. Moderator uploads take priority.
export function materialArt(id: string, className: string) {
  const cell = artwork.findIndex((ids) => ids.includes(id));
  if (cell < 0) return null;
  return <span aria-hidden className={"block aspect-square bg-[url('/store/materials.webp')] bg-size-[300%_300%] mix-blend-multiply " + className}
    style={{ backgroundPosition: (cell % 3) * 50 + "% " + Math.floor(cell / 3) * 50 + "%" }} />;
}
