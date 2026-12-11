import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { Spinner } from '../ui/Spinner';
import { smartCardsApi } from '../../api/visitors';

export const SLOT_LABELS = { student: 'Student', father: 'Father', mother: 'Mother', guardian: 'Guardian' };

/** A smart card photo, fetched through the API (it is never a public URL). */
export function CardPhoto({ personId, alt, className = 'h-32 w-28' }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let made;
    setUrl(null);
    setFailed(false);
    smartCardsApi
      .photo(personId)
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [personId]);

  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 ${className}`}>
      {url && <img src={url} alt={alt} className="h-full w-full object-cover" />}
      {!url && !failed && <Spinner size="sm" />}
      {failed && <ImageOff className="h-5 w-5 text-gray-400" aria-label="Photo unavailable" />}
    </div>
  );
}

/** Photo, name and contact number of each person on a card (or in a submission). */
export function CardPeople({ people }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {people.map((p) => (
        <figure key={p.id} className="flex min-w-0 flex-col items-center text-center">
          <CardPhoto personId={p.id} alt={`${SLOT_LABELS[p.slot]}: ${p.name}`} />
          <figcaption className="mt-2 w-full min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{SLOT_LABELS[p.slot]}</p>
            <p className="truncate text-sm font-medium text-gray-900" title={p.name}>
              {p.name}
            </p>
            <p className="text-xs text-gray-600">{p.phone}</p>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
