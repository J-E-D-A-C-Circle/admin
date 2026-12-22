'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Car, User, MapPin, X, ArrowRight } from 'lucide-react';
import { useFleet } from '@/context/FleetContext';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const router = useRouter();
  const { vehicles, drivers, stations } = useFleet();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedVehicles = vehicles
      .filter((v) =>
        !q
          ? true
          : v.plateNumber.toLowerCase().includes(q) ||
            v.chassisNumber.toLowerCase().includes(q) ||
            v.make.toLowerCase().includes(q) ||
            v.model.toLowerCase().includes(q) ||
            v.currentDriver.toLowerCase().includes(q)
      )
      .slice(0, 6);

    const matchedDrivers = drivers
      .filter((d) =>
        !q
          ? true
          : d.name.toLowerCase().includes(q) ||
            d.licenseNumber.toLowerCase().includes(q) ||
            d.phone.toLowerCase().includes(q)
      )
      .slice(0, 5);

    const matchedStations = stations
      .filter((s) =>
        !q
          ? true
          : s.name.toLowerCase().includes(q) ||
            s.code.toLowerCase().includes(q) ||
            s.location.toLowerCase().includes(q)
      )
      .slice(0, 4);

    return { matchedVehicles, matchedDrivers, matchedStations };
  }, [query, vehicles, drivers, stations]);

  if (!isOpen) return null;

  const totalCount =
    results.matchedVehicles.length +
    results.matchedDrivers.length +
    results.matchedStations.length;

  const navigate = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <div className="modal-overlay no-print" onClick={onClose} role="dialog" aria-modal="true" aria-label="Global Fleet Search">
      <div
        className="modal-content global-search-modal"
        style={{ maxWidth: '620px', padding: '18px', gap: '14px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
          <Search style={{ width: '18px', height: '18px', color: 'var(--primary-gold)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Quick search plates, chassis numbers, drivers, or stations..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontSize: '0.92rem',
              color: 'var(--text-title)',
              fontFamily: 'inherit',
            }}
          />
          <kbd className="kbd-hint">ESC</kbd>
          <button type="button" onClick={onClose} className="modal-close-btn" aria-label="Close search">
            <X style={{ width: '17px', height: '17px' }} />
          </button>
        </div>

        <div style={{ maxHeight: '420px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {totalCount === 0 && (
            <p style={{ textAlign: 'center', padding: '28px 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              No matching vehicles, drivers, or depots found for &ldquo;{query}&rdquo;.
            </p>
          )}

          {results.matchedVehicles.length > 0 && (
            <div>
              <div className="global-search-group-label">Vehicles ({results.matchedVehicles.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {results.matchedVehicles.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className="global-search-item"
                    onClick={() => navigate(`/vehicles?q=${encodeURIComponent(v.plateNumber)}`)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <Car style={{ width: '15px', height: '15px', color: 'var(--primary-gold)' }} />
                      <div>
                        <strong style={{ color: 'var(--text-title)', fontSize: '0.83rem' }}>
                          {v.plateNumber}
                        </strong>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '8px' }}>
                          {v.make} {v.model} &bull; {v.chassisNumber}
                        </span>
                      </div>
                    </div>
                    <ArrowRight style={{ width: '14px', height: '14px', color: 'var(--text-muted)' }} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.matchedDrivers.length > 0 && (
            <div>
              <div className="global-search-group-label">Drivers ({results.matchedDrivers.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {results.matchedDrivers.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className="global-search-item"
                    onClick={() => navigate(`/drivers?q=${encodeURIComponent(d.name)}`)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <User style={{ width: '15px', height: '15px', color: 'var(--success)' }} />
                      <div>
                        <strong style={{ color: 'var(--text-title)', fontSize: '0.83rem' }}>
                          {d.name}
                        </strong>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '8px' }}>
                          {d.licenseNumber} &bull; {d.licenseClass} &bull; {d.phone}
                        </span>
                      </div>
                    </div>
                    <ArrowRight style={{ width: '14px', height: '14px', color: 'var(--text-muted)' }} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.matchedStations.length > 0 && (
            <div>
              <div className="global-search-group-label">Depot Stations ({results.matchedStations.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {results.matchedStations.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="global-search-item"
                    onClick={() => navigate(`/vehicles?station=${encodeURIComponent(s.id)}`)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <MapPin style={{ width: '15px', height: '15px', color: 'var(--warning)' }} />
                      <div>
                        <strong style={{ color: 'var(--text-title)', fontSize: '0.83rem' }}>
                          {s.name}
                        </strong>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '8px' }}>
                          {s.code} &bull; {s.location}
                        </span>
                      </div>
                    </div>
                    <ArrowRight style={{ width: '14px', height: '14px', color: 'var(--text-muted)' }} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
