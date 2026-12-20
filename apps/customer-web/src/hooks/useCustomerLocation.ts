import { useCallback, useEffect, useState } from 'react';

export type GeolocationStatus =
  | 'idle'
  | 'loading'
  | 'granted'
  | 'denied'
  | 'unavailable';

export function useCustomerLocation(enabled: boolean) {
  const [status, setStatus] = useState<GeolocationStatus>('idle');
  const [coords, setCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const requestLocation = useCallback(() => {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setStatus('unavailable');
      setErrorMessage(
        'Mobile browsers block GPS over plain http:// on LAN IPs. Open this page over https:// (run npm run dev:customer:https) or localhost.',
      );
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      setErrorMessage('Location services are not supported on this browser.');
      return;
    }

    setStatus('loading');
    setErrorMessage(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        setStatus('granted');
        setErrorMessage(null);
      },
      (err) => {
        setCoords(null);
        setStatus('denied');
        const msg = err.message || '';
        setErrorMessage(
          /secure origin/i.test(msg)
            ? 'Mobile browsers block GPS over plain http:// on LAN IPs. Open this page over https:// (run npm run dev:customer:https) or localhost.'
            : msg || 'Location access denied. Allow location to order.',
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000,
      },
    );
  }, []);

  useEffect(() => {
    if (enabled && status === 'idle') {
      requestLocation();
    }
  }, [enabled, status, requestLocation]);

  return {
    status,
    coords,
    errorMessage,
    retry: requestLocation,
  };
}
