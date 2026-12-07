import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ImagePlus, Trash2 } from 'lucide-react';
import { getErrorMessage } from '../../api/client';
import { useRemoveOrganisationLogo, useSetOrganisationLogo } from '../../hooks/useOrganisations';
import { usePlatformView } from '../../context/PlatformViewContext';
import OrgLogo from '../../components/ui/OrgLogo';
import Button from '../../components/ui/Button';

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Upload / replace / remove an organisation's logo. Saved immediately (separate from the form). */
export default function OrganisationLogoField({ organisation }) {
  const input = useRef(null);
  const setMutation = useSetOrganisationLogo();
  const removeMutation = useRemoveOrganisationLogo();
  const { org: viewing, restore } = usePlatformView();
  const busy = setMutation.isPending || removeMutation.isPending;
  // The modal keeps the row it was opened with, so track the current logo here.
  const [logoVersion, setLogoVersion] = useState(organisation.logoVersion ?? null);
  const shown = { ...organisation, logoVersion };

  // Keep the sidebar in step when the super admin is currently working inside this organisation.
  const applied = (version) => {
    setLogoVersion(version);
    if (viewing?.id === organisation.id) restore({ ...viewing, logoVersion: version });
  };

  const onFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) {
      toast.error('Choose a PNG, JPEG or WebP image');
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error('The logo must be 10 MB or smaller');
      return;
    }
    try {
      const image = await readAsDataUrl(file);
      const result = await setMutation.mutateAsync({ id: organisation.id, image });
      applied(result.logoVersion);
      toast.success('Logo updated');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not upload the logo'));
    }
  };

  const onRemove = async () => {
    try {
      await removeMutation.mutateAsync(organisation.id);
      applied(null);
      toast.success('Logo removed');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not remove the logo'));
    }
  };

  return (
    <div className="flex items-center gap-4 rounded-xl border border-gray-200 p-3 sm:col-span-2">
      <OrgLogo org={shown} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-gray-900">Logo</p>
        <p className="text-xs text-gray-500">
          Shown to this organisation&apos;s members next to its name. PNG, JPEG or WebP, up to 10 MB.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input ref={input} type="file" accept={TYPES.join(',')} className="hidden" onChange={onFile} />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={ImagePlus}
            loading={setMutation.isPending}
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {logoVersion ? 'Replace logo' : 'Upload logo'}
          </Button>
          {logoVersion && (
            <Button type="button" size="sm" variant="ghost" icon={Trash2} disabled={busy} onClick={onRemove}>
              Remove
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
