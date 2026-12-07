import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { API_BASE } from '../../api/client';

const SIZES = {
  sm: 'h-8 w-8 rounded-lg text-[11px]',
  md: 'h-10 w-10 rounded-xl text-xs',
  lg: 'h-16 w-16 rounded-2xl text-base',
};

const IMG_SIZES = {
  sm: 'h-8 max-w-[7rem]',
  md: 'h-10 max-w-[9rem]',
  lg: 'h-16 max-w-[14rem]',
};

/** URL of an organisation's logo, or null when it has none. `v` makes a new upload show at once. */
export function orgLogoUrl(org) {
  return org?.id && org?.logoVersion ? `${API_BASE}/branding/organisations/${org.id}/logo?v=${org.logoVersion}` : null;
}

/**
 * Organisation logo (served only to its members and super admins), with a neutral fallback:
 * the organisation code, or a building icon when there is no organisation.
 */
export default function OrgLogo({ org, size = 'md', className = '' }) {
  const url = orgLogoUrl(org);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);

  if (url && !failed) {
    return (
      <img
        src={url}
        alt={`${org.name} logo`}
        className={`${IMG_SIZES[size] || IMG_SIZES.md} w-auto shrink-0 object-contain ${className}`}
        onError={() => setFailed(true)}
      />
    );
  }
  const box = `${SIZES[size] || SIZES.md} shrink-0 overflow-hidden ${className}`;
  return (
    <div className={`${box} flex items-center justify-center bg-primary-600 font-semibold text-white shadow-sm`}>
      {org?.code ? org.code.slice(0, 3) : <Building2 className="h-1/2 w-1/2" aria-hidden="true" />}
    </div>
  );
}
