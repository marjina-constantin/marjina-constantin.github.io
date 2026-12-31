import React, { useEffect, useRef, useState } from 'react';
import maplibregl, { Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { STREET_STYLE, basemapColors, tintBasemap } from '../../location/basemap';

/** Street map for one GPS point. Same OpenFreeMap tint as the Charts heat map. */
const PlaceMap = ({ lat, lng }: { lat: number; lng: number }) => {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;

    const start = () => {
      if (cancelled) return;
      map = new maplibregl.Map({
        container: node,
        style: STREET_STYLE,
        center: [lng, lat],
        zoom: 16,
        fadeDuration: 0,
        attributionControl: false,
        canvasContextAttributes: { antialias: false },
        pixelRatio: Math.min(window.devicePixelRatio || 1, 1.75),
        maxPitch: 0,
      });
      map.on('load', () => {
        if (cancelled || !map) return;
        tintBasemap(map, true);
        const colors = basemapColors();
        new maplibregl.Marker({ color: colors.accent }).setLngLat([lng, lat]).addTo(map);
        map.resize();
        setReady(true);
        window.setTimeout(() => {
          if (!cancelled) map?.resize();
        }, 400);
      });
      map.on('error', () => {
        if (!cancelled && map && !map.isStyleLoaded()) {
          setError("Couldn't load the street map. Check your connection.");
        }
      });
    };

    const view = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      view.disconnect();
      requestAnimationFrame(() => requestAnimationFrame(start));
    });
    view.observe(node);

    return () => {
      cancelled = true;
      view.disconnect();
      map?.remove();
    };
  }, [lat, lng]);

  return (
    <div className={`trip-map trip-map--heat trip-map--place${ready ? ' is-ready' : ''}`}>
      <div className="trip-map__stage">
        <div ref={host} className="trip-map__canvas" />
        <div className="trip-map__veil" aria-hidden />
      </div>
      {error && <p className="trip-map__error">{error}</p>}
    </div>
  );
};

export default PlaceMap;
