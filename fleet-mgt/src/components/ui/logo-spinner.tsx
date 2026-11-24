'use client';

import React from 'react';

interface LogoSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  fullScreen?: boolean;
  className?: string;
}

export function LogoSpinner({
  size = 'md',
  label,
  fullScreen = false,
  className = '',
}: LogoSpinnerProps) {
  const spinner = (
    <div className={`ui-logo-spinner ui-logo-spinner--${size} ${className}`.trim()}>
      <div className="ui-logo-spinner-ring-wrap">
        <span aria-hidden="true" className="ui-logo-spinner-halo" />
        <span aria-hidden="true" className="ui-logo-spinner-track" />
        <span aria-hidden="true" className="ui-logo-spinner-orbit" />
        <span aria-hidden="true" className="ui-logo-spinner-counter" />
        <div className="ui-logo-spinner-crest">
          <img src="/logo.png" alt="DVLA" className="ui-logo-spinner-img" />
        </div>
      </div>
      {label && <span className="ui-logo-spinner-label">{label}</span>}
    </div>
  );

  if (fullScreen) {
    return <div className="ui-logo-spinner-fullscreen">{spinner}</div>;
  }

  return spinner;
}

export default LogoSpinner;
