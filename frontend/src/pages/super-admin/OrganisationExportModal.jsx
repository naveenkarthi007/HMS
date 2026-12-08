import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FileSpreadsheet, FileText } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Select from '../../components/ui/Select';
import { EXPORT_FORMATS, downloadExport, getErrorMessage } from '../../api/client';

const FORMAT_ICONS = { xlsx: FileSpreadsheet, pdf: FileText };

/** What the report holds, in file order (Excel: one sheet each; PDF: one section each). */
const SECTIONS = [
  'Overview and role switches',
  'Org admins',
  'Hostel managers',
  'Wardens',
  'Mess managers',
  'Caretakers',
  'Hostels',
  'Rooms',
  'Students',
  'Hostel applications',
  'Allocations',
  'Outings',
  'Leaves',
  'Complaints',
  'Attendance',
  'Notices',
  'Mess menu',
];

/**
 * Super admin: downloads one organisation's complete report as Excel or PDF.
 * `organisations`: [{ id, name, code }] from the platform overview.
 */
export default function OrganisationExportModal({ open, onClose, organisations = [] }) {
  const [organisationId, setOrganisationId] = useState('');
  const [format, setFormat] = useState('xlsx');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setOrganisationId((current) => current || (organisations.length === 1 ? String(organisations[0].id) : ''));
  }, [open, organisations]);

  const onExport = async () => {
    if (!organisationId) {
      setError('Select an organisation');
      return;
    }
    setLoading(true);
    try {
      const count = await downloadExport('/dashboard/platform/export', { organisationId }, format);
      const org = organisations.find((o) => String(o.id) === organisationId);
      toast.success(`Exported ${org?.name ?? 'organisation'}: ${count} record${count === 1 ? '' : 's'}`);
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Export failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export organisation"
      description="Download every detail of one organisation in a single file."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onExport} loading={loading}>
            Export
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Select
          label="Organisation"
          required
          placeholder="Select organisation"
          options={organisations.map((o) => ({ value: String(o.id), label: `${o.name} (${o.code})` }))}
          value={organisationId}
          error={error}
          onChange={(e) => {
            setOrganisationId(e.target.value);
            setError('');
          }}
        />

        <fieldset>
          <legend className="form-label">File type</legend>
          <div className="grid grid-cols-2 gap-3">
            {EXPORT_FORMATS.map((f) => {
              const Icon = FORMAT_ICONS[f.value];
              const selected = format === f.value;
              return (
                <label
                  key={f.value}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
                    selected
                      ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-500'
                      : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="export-format"
                    value={f.value}
                    checked={selected}
                    onChange={() => setFormat(f.value)}
                    className="sr-only"
                  />
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${selected ? 'text-primary-600' : 'text-gray-400'}`} />
                  <span className="flex flex-col">
                    <span className="text-sm font-medium text-gray-900">{f.label}</span>
                    <span className="text-xs text-gray-500">
                      {f.value === 'xlsx' ? 'One sheet per section' : 'One section per heading, ready to print'}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div>
          <p className="form-label">Included</p>
          <p className="text-sm text-gray-600">{SECTIONS.join(' · ')}</p>
        </div>
      </div>
    </Modal>
  );
}
