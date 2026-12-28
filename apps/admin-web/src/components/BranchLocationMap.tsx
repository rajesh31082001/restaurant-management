import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, MapPin, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface BranchLocationMapProps {
  latitude: string;
  longitude: string;
  dineInMeters: string;
  deliveryKm: string;
  allowDelivery: boolean;
  onChangeLatitude: (val: string) => void;
  onChangeLongitude: (val: string) => void;
  onChangeDineInMeters: (val: string) => void;
  onChangeDeliveryKm: (val: string) => void;
  onChangeAllowDelivery: (val: boolean) => void;
}

const DEFAULT_CENTER: [number, number] = [22.5726, 88.3639]; // Kolkata default center

export function BranchLocationMap({
  latitude,
  longitude,
  dineInMeters,
  deliveryKm,
  allowDelivery,
  onChangeLatitude,
  onChangeLongitude,
  onChangeDineInMeters,
  onChangeDeliveryKm,
  onChangeAllowDelivery,
}: BranchLocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.CircleMarker | null>(null);
  const dineInCircleRef = useRef<L.Circle | null>(null);
  const deliveryCircleRef = useRef<L.Circle | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  const parsedLat = Number.parseFloat(latitude);
  const parsedLng = Number.parseFloat(longitude);
  const hasValidCoords =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const parsedDineIn = Math.max(
    20,
    Number.parseInt(dineInMeters || '150', 10) || 150,
  );
  const parsedDeliveryKm = Math.max(
    0.2,
    Number.parseFloat(deliveryKm || '5') || 5,
  );

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    try {
      const initialCenter: [number, number] = hasValidCoords
        ? [parsedLat, parsedLng]
        : DEFAULT_CENTER;

      const map = L.map(el, {
        center: initialCenter,
        zoom: hasValidCoords ? 14 : 12,
        scrollWheelZoom: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      map.on('click', (evt: L.LeafletMouseEvent) => {
        onChangeLatitude(evt.latlng.lat.toFixed(6));
        onChangeLongitude(evt.latlng.lng.toFixed(6));
        setGeoStatus(
          `Pinned ${evt.latlng.lat.toFixed(6)}, ${evt.latlng.lng.toFixed(6)}`,
        );
      });

      mapRef.current = map;

      return () => {
        map.remove();
        mapRef.current = null;
        pinRef.current = null;
        dineInCircleRef.current = null;
        deliveryCircleRef.current = null;
      };
    } catch {
      // Headless / jsdom test environments without canvas layout skip map rendering cleanly
      return undefined;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync pin and geofence circles when coordinates or radii update
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!hasValidCoords) {
      pinRef.current?.remove();
      pinRef.current = null;
      dineInCircleRef.current?.remove();
      dineInCircleRef.current = null;
      deliveryCircleRef.current?.remove();
      deliveryCircleRef.current = null;
      return;
    }

    const pos: [number, number] = [parsedLat, parsedLng];

    if (!pinRef.current) {
      pinRef.current = L.circleMarker(pos, {
        radius: 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#ea580c',
        fillOpacity: 1,
      }).addTo(map);
    } else {
      pinRef.current.setLatLng(pos);
    }

    if (!dineInCircleRef.current) {
      dineInCircleRef.current = L.circle(pos, {
        radius: parsedDineIn,
        color: '#16a34a',
        weight: 2,
        fillColor: '#22c55e',
        fillOpacity: 0.16,
      }).addTo(map);
    } else {
      dineInCircleRef.current.setLatLng(pos);
      dineInCircleRef.current.setRadius(parsedDineIn);
    }

    if (allowDelivery) {
      const deliveryMeters = parsedDeliveryKm * 1000;
      if (!deliveryCircleRef.current) {
        deliveryCircleRef.current = L.circle(pos, {
          radius: deliveryMeters,
          color: '#ea580c',
          weight: 2,
          dashArray: '6 6',
          fillColor: '#f97316',
          fillOpacity: 0.08,
        }).addTo(map);
      } else {
        deliveryCircleRef.current.setLatLng(pos);
        deliveryCircleRef.current.setRadius(deliveryMeters);
      }
    } else {
      deliveryCircleRef.current?.remove();
      deliveryCircleRef.current = null;
    }

    map.setView(pos, map.getZoom(), { animate: true });
  }, [
    hasValidCoords,
    parsedLat,
    parsedLng,
    parsedDineIn,
    parsedDeliveryKm,
    allowDelivery,
  ]);

  const handleUseCurrentGps = () => {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setGeoStatus(
        'Browser GPS requires HTTPS on LAN IPs. Run npm run dev:admin:https (or pin your location directly by clicking the map).',
      );
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('Browser GPS geolocation is unavailable in this environment.');
      return;
    }
    setGeoStatus('Detecting restaurant location...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        onChangeLatitude(lat);
        onChangeLongitude(lng);
        setGeoStatus(`Centered on GPS location (${lat}, ${lng})`);
        mapRef.current?.setView([Number(lat), Number(lng)], 15);
      },
      (error) => {
        setGeoStatus(
          /secure origin/i.test(error.message || '')
            ? 'Browser GPS requires HTTPS on LAN IPs. Click the map to drop the pin or run npm run dev:admin:https.'
            : `Location error: ${error.message}`,
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="min-w-0 space-y-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
            <MapPin className="h-3.5 w-3.5 text-orange-600" />
            Branch Location &amp; Delivery Geofence Map
          </p>
          <p className="text-xs text-slate-500">
            Click anywhere on the map to pin your restaurant. Green circle =
            Dine-In range; Orange dashed circle = Delivery radius.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleUseCurrentGps}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Use My Location
          </Button>
          {hasValidCoords && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                onChangeLatitude('');
                onChangeLongitude('');
                setGeoStatus('Location pin cleared (geofencing disabled until set).');
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Pin
            </Button>
          )}
        </div>
      </div>

      <div
        ref={containerRef}
        aria-label="Restaurant and branch location map"
        className="h-64 w-full overflow-hidden rounded-lg border border-slate-300 bg-slate-200"
      />

      {geoStatus && (
        <p className="text-xs font-medium text-slate-600">{geoStatus}</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Latitude
          </label>
          <Input
            type="number"
            step="any"
            min="-90"
            max="90"
            value={latitude}
            onChange={(e) => onChangeLatitude(e.target.value)}
            placeholder="e.g. 22.572600"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Longitude
          </label>
          <Input
            type="number"
            step="any"
            min="-180"
            max="180"
            value={longitude}
            onChange={(e) => onChangeLongitude(e.target.value)}
            placeholder="e.g. 88.363900"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Dine-In Fence (meters)
          </label>
          <Input
            type="number"
            min="20"
            max="5000"
            step="1"
            value={dineInMeters}
            onChange={(e) => onChangeDineInMeters(e.target.value)}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Delivery Radius (km)
          </label>
          <Input
            type="number"
            min="0.2"
            max="200"
            step="any"
            value={deliveryKm}
            onChange={(e) => onChangeDeliveryKm(e.target.value)}
            disabled={!allowDelivery}
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
        <input
          type="checkbox"
          checked={allowDelivery}
          onChange={(e) => onChangeAllowDelivery(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 text-orange-600"
        />
        Allow customers outside the dine-in fence (within {parsedDeliveryKm} km)
        to place Delivery orders instead
      </label>
    </div>
  );
}
