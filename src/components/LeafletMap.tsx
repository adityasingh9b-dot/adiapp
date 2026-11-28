import React, {useEffect, useRef} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {APP_CONFIG} from '../config/appConfig';
import type {Coordinates} from '../types';

interface LeafletMapProps {
  pickup?: Coordinates | null;
  pickupLabel?: string;
  drop?: Coordinates | null;
  dropLabel?: string;
  captain?: Coordinates | null;
  captainLabel?: string;
  heightClass?: string;
}

function createPinIcon(label: string, bgHex: string, pulse = false) {
  return L.divIcon({
    className: '',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
      ${
        pulse
          ? `<span style="position:absolute;inset:-4px;border-radius:9999px;background:${bgHex};opacity:0.25;"></span>`
          : ''
      }
      <span style="position:relative;width:28px;height:28px;border-radius:9999px;background:${bgHex};color:#ffffff;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;font-family:sans-serif;">${label}</span>
    </div>`,
  });
}

export const LeafletMap: React.FC<LeafletMapProps> = ({
  pickup,
  pickupLabel = 'Pickup',
  drop,
  dropLabel = 'Drop',
  captain,
  captainLabel = 'Captain',
  heightClass = 'h-64 sm:h-80',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [APP_CONFIG.defaultMapCenter.lat, APP_CONFIG.defaultMapCenter.lng],
      zoom: APP_CONFIG.defaultMapZoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    if (pickup) {
      const marker = L.marker([pickup.lat, pickup.lng], {
        icon: createPinIcon('P', '#1D4ED8'),
      }).bindPopup(pickupLabel);
      marker.addTo(group);
      boundsPoints.push([pickup.lat, pickup.lng]);
    }

    if (drop) {
      const marker = L.marker([drop.lat, drop.lng], {
        icon: createPinIcon('D', '#0F172A'),
      }).bindPopup(dropLabel);
      marker.addTo(group);
      boundsPoints.push([drop.lat, drop.lng]);
    }

    if (pickup && drop) {
      L.polyline(
        [
          [pickup.lat, pickup.lng],
          [drop.lat, drop.lng],
        ],
        {
          color: '#1D4ED8',
          weight: 3,
          dashArray: '6, 6',
          opacity: 0.75,
        }
      ).addTo(group);
    }

    if (captain) {
      const captainMarker = L.marker([captain.lat, captain.lng], {
        icon: createPinIcon('C', '#059669', true),
      }).bindPopup(captainLabel);
      captainMarker.addTo(group);
      boundsPoints.push([captain.lat, captain.lng]);
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), {padding: [36, 36], maxZoom: 15});
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 15);
    } else {
      map.setView(
        [APP_CONFIG.defaultMapCenter.lat, APP_CONFIG.defaultMapCenter.lng],
        APP_CONFIG.defaultMapZoom
      );
    }
  }, [pickup, pickupLabel, drop, dropLabel, captain, captainLabel]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${heightClass}`}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
};
