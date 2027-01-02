"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { mapLink, tajikClock, type Place } from "@stroybazaar/shared";
import { Alert, buttonClass } from "@stroybazaar/ui";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useRef, useState, useTransition } from "react";
import { savePlace } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

type Position = Place & { at: string; old: boolean };
type Library = typeof import("maplibre-gl");

const TRUCK = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`;
const PIN_COLOR = "#dc2626";

/** The truck, and the place the buyer marked. The map's own code is loaded only when there is something to show. */
export function OrderMap({ orderId, styleUrl, city, truck, place }: { orderId: string; styleUrl: string; city: Place; truck: Position | null; place: Place | null }) {
  const { t, locale } = useI18n();
  const [marking, setMarking] = useState(false);
  const [picked, setPicked] = useState<Place | null>(null);
  const [error, setError] = useState<string>();
  const [saving, startSaving] = useTransition();
  const pin = marking ? (picked ?? place) : place;
  const save = (to: Place | null) =>
    startSaving(async () => {
      const { error } = await savePlace(orderId, to);
      setError(error);
      if (!error) setMarking(false);
    });
  const here = () =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setError(undefined);
        setPicked({ lat: coords.latitude, lng: coords.longitude });
      },
      () => setError(t("track.markNoHere")),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  const start = () => {
    setPicked(null);
    setError(undefined);
    setMarking(true);
  };
  return (
    <div className="space-y-3">
      {marking && <p className="text-sm text-stone-600">{t("track.markHint")}</p>}
      {(truck || place || marking) && <MapBox styleUrl={styleUrl} city={city} truck={truck} pin={pin} onPick={marking ? setPicked : null} />}
      {truck && (
        <p className="text-sm text-stone-600">
          {t("track.truckHere", { time: tajikClock(truck.at, locale) })}{" "}
          <a href={mapLink(truck)} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline">
            {t("track.openMap")}
          </a>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {marking ? (
          <>
            <button type="button" className={buttonClass("primary", "sm")} disabled={!picked || saving} onClick={() => save(picked)}>
              {t("track.markSave")}
            </button>
            <button type="button" className={buttonClass("secondary", "sm")} disabled={saving} onClick={here}>
              {t("track.markHere")}
            </button>
            {place && (
              <button type="button" className={buttonClass("secondary", "sm")} disabled={saving} onClick={() => save(null)}>
                {t("track.markRemove")}
              </button>
            )}
            <button type="button" className={buttonClass("ghost", "sm")} disabled={saving} onClick={() => setMarking(false)}>
              {t("track.markCancel")}
            </button>
          </>
        ) : (
          <button type="button" className={buttonClass("secondary", "sm")} onClick={start}>
            {t(place ? "track.markChange" : "track.mark")}
          </button>
        )}
      </div>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

function MapBox({ styleUrl, city, truck, pin, onPick }: { styleUrl: string; city: Place; truck: Position | null; pin: Place | null; onPick: ((place: Place) => void) | null }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ library: Library; map: MapLibreMap } | null>(null);
  const [failed, setFailed] = useState(false);
  const markers = useRef<{ truck?: Marker; pin?: Marker }>({});
  const pick = useRef(onPick);
  const words = useRef({
    "CooperativeGesturesHandler.WindowsHelpText": t("track.mapCtrl"),
    "CooperativeGesturesHandler.MacHelpText": t("track.mapCtrl").replace("Ctrl", "⌘"),
    "CooperativeGesturesHandler.MobileHelpText": t("track.mapFingers"),
    "NavigationControl.ZoomIn": t("track.mapIn"),
    "NavigationControl.ZoomOut": t("track.mapOut"),
  });
  // Where it opens. Kept: every refresh of the page brings new objects, and the map must not start over.
  const [first] = useState(() => ({ ...(truck ?? pin ?? city), zoom: truck || pin ? 13 : 11 }));

  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);

  useEffect(() => {
    let map: MapLibreMap | undefined;
    let gone = false;
    void (async () => {
      try {
        const library = await import("maplibre-gl");
        if (gone || !box.current) return;
        library.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
        map = new library.Map({ container: box.current, style: styleUrl, center: [first.lng, first.lat], zoom: first.zoom, attributionControl: { compact: false }, dragRotate: false, locale: words.current });
        map.touchZoomRotate.disableRotation();
        map.addControl(new library.NavigationControl({ showCompass: false }));
        map.on("click", ({ lngLat }) => pick.current?.({ lat: lngLat.lat, lng: lngLat.lng }));
        // Only when nothing came at all: one missing tile isn't a broken map.
        map.on("error", () => map && !map.isStyleLoaded() && !map.getStyle()?.layers?.length && setFailed(true));
        map.on("styledata", () => setFailed(false));
        markers.current = {};
        setView({ library, map });
      } catch {
        // An old phone without WebGL, or the map's code didn't come.
        setFailed(true);
      }
    })();
    return () => {
      gone = true;
      map?.remove();
    };
  }, [styleUrl, first]);

  // A finger or wheel going down the page shouldn't get stuck in the map, except while it is used to find a place.
  const picking = onPick !== null;
  useEffect(() => {
    if (picking) view?.map.cooperativeGestures.disable();
    else view?.map.cooperativeGestures.enable();
  }, [view, picking]);

  const [truckLat, truckLng, truckOld, pinLat, pinLng] = [truck?.lat, truck?.lng, truck?.old, pin?.lat, pin?.lng];
  useEffect(() => {
    if (!view) return;
    const { library, map } = view;
    const shown = markers.current;
    const put = (name: "truck" | "pin", at: [number, number] | null, make: () => Marker) => {
      if (!at) {
        shown[name]?.remove();
        delete shown[name];
      } else if (shown[name]) shown[name].setLngLat(at);
      else shown[name] = make().setLngLat(at).addTo(map);
    };
    const had = { truck: !!shown.truck, pin: !!shown.pin };
    put("truck", truckLat === undefined || truckLng === undefined ? null : [truckLng, truckLat], () => {
      const element = document.createElement("div");
      element.innerHTML = TRUCK;
      element.className = "grid h-10 w-10 place-items-center rounded-full border-2 border-white shadow-lg";
      element.setAttribute("aria-label", t("track.truck"));
      return new library.Marker({ element });
    });
    put("pin", pinLat === undefined || pinLng === undefined ? null : [pinLng, pinLat], () => {
      const marker = new library.Marker({ color: PIN_COLOR });
      marker.getElement().setAttribute("aria-label", t("track.place"));
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLngLat();
        pick.current?.({ lat, lng });
      });
      return marker;
    });
    shown.pin?.setDraggable(picking);
    if (shown.pin) shown.pin.getElement().style.touchAction = picking ? "none" : "";
    // Grey when it may no longer be there.
    if (shown.truck) shown.truck.getElement().style.backgroundColor = truckOld ? "#78716c" : "#059669";
    if (picking && pinLat !== undefined && pinLng !== undefined && !map.getBounds().contains([pinLng, pinLat])) map.easeTo({ center: [pinLng, pinLat], zoom: 16 });
    if (truckLat === undefined || truckLng === undefined) return;
    if (!had.truck && pinLat !== undefined && pinLng !== undefined) {
      map.fitBounds(new library.LngLatBounds([truckLng, truckLat], [truckLng, truckLat]).extend([pinLng, pinLat]), { padding: 60, maxZoom: 15, duration: 0 });
      // Kept in sight, without taking the map away from someone who looks at something else.
    } else if (!had.truck || (!map.getBounds().contains([truckLng, truckLat]) && !pick.current)) map.easeTo({ center: [truckLng, truckLat] });
  }, [view, t, picking, truckLat, truckLng, truckOld, pinLat, pinLng]);

  return (
    <div className="relative h-72 overflow-hidden rounded-lg border border-stone-200 bg-stone-100 sm:h-96">
      <div ref={box} className={onPick ? "h-full w-full [&_canvas]:cursor-crosshair" : "h-full w-full"} />
      {failed && <p className="absolute inset-0 grid place-items-center bg-stone-100 p-4 text-center text-sm text-stone-600">{t("track.noMap")}</p>}
    </div>
  );
}
