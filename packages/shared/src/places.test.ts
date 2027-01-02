import { expect, it } from "vitest";
import { CITIES } from "./cities";
import { CITY_PLACES, inTajikistan, mapLink } from "./places";

it("knows the country, and every city is in it", () => {
  for (const city of CITIES) expect(inTajikistan(CITY_PLACES[city])).toBe(true);
  for (const [lat, lng] of [[41.31, 69.28], [34.5, 69.2], [68.787, 38.5598], [0, 0]] as const) expect(inTajikistan({ lat, lng })).toBe(false);
});

it("links to a place", () => {
  expect(mapLink({ lat: 38.5598, lng: 68.787 })).toBe("https://www.google.com/maps/search/?api=1&query=38.559800,68.787000");
});
