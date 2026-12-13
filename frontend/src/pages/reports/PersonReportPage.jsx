import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Download, FileSpreadsheet, FileText, UserX } from 'lucide-react';
import { usePersonReport } from '../../hooks/useReports';
import { EXPORT_FORMATS, downloadExport, getErrorMessage } from '../../api/client';
import Card, { CardHeader } from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import EmptyState from '../../components/ui/EmptyState';
import { Spinner } from '../../components/ui/Spinner';
import { formatDate, formatDateTime, labelize } from '../../lib/format';

const SHOWN_ROWS = 25;
const FORMAT_ICONS = { xlsx: FileSpreadsheet, pdf: FileText };

const CODE_FIELDS = ['status', 'category', 'attendance', 'Gender'];

/** The report's plain export values, written the way the rest of the app writes them. */
function display(value, field) {
  if (value === '' || value === null || value === undefined) return '—';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return formatDate(text);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(text)) return formatDateTime(text.replace(' ', 'T'));
  return CODE_FIELDS.includes(field) && /^[a-z_]+$/.test(text) ? labelize(text) : text;
}

function SummarySection({ section }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
      {section.rows.map((r) => (
        <div key={r.field}>
          <dt className="text-xs font-medium text-gray-500">{r.field}</dt>
          <dd className="text-sm text-gray-900">{display(r.value, r.field)}</dd>
        </div>
      ))}
    </dl>
  );
}

function TableSection({ section }) {
  const [all, setAll] = useState(false);
  if (!section.rows.length) return <p className="text-sm text-gray-500">Nothing recorded.</p>;
  const rows = all ? section.rows : section.rows.slice(0, SHOWN_ROWS);
  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
            <tr>
              {section.columns.map((c) => (
                <th key={c.key} className="whitespace-nowrap px-3 py-2">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r, i) => (
              <tr key={i}>
                {section.columns.map((c) => (
                  <td key={c.key} className="px-3 py-2 text-gray-700">
                    {display(r[c.key], c.key)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {section.rows.length > SHOWN_ROWS && (
        <button
          type="button"
          className="mt-2 text-xs font-medium text-primary-700 hover:underline"
          onClick={() => setAll((v) => !v)}
        >
          {all ? 'Show fewer' : `Show all ${section.rows.length}`}
        </button>
      )}
    </div>
  );
}

/** Asks which sections and which format, then downloads the report. */
function ReportExportModal({ report, onClose }) {
  const [picked, setPicked] = useState(() => new Set(report.sections.map((s) => s.key)));
  const [format, setFormat] = useState('pdf');
  const [busy, setBusy] = useState(false);
  const toggle = (key) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const run = async () => {
    setBusy(true);
    try {
      const sections = report.sections.filter((s) => picked.has(s.key)).map((s) => s.key);
      await downloadExport(`/reports/people/${report.person.id}/export`, { sections: sections.join(',') }, format);
      toast.success('Report downloaded');
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Export failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Export report"
      description={report.person.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon={Download} onClick={run} loading={busy} disabled={!picked.size}>
            Export
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <fieldset className="space-y-2">
          <div className="flex items-center justify-between">
            <legend className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Sections ({picked.size} of {report.sections.length})
            </legend>
            <span className="flex gap-3 text-xs font-medium">
              <button
                type="button"
                className="text-primary-700 hover:underline"
                onClick={() => setPicked(new Set(report.sections.map((s) => s.key)))}
              >
                Select all
              </button>
              <button type="button" className="text-gray-600 hover:underline" onClick={() => setPicked(new Set())}>
                Clear
              </button>
            </span>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {report.sections.map((s) => (
              <label key={s.key} className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                  checked={picked.has(s.key)}
                  onChange={() => toggle(s.key)}
                />
                {s.title}
                {!s.summary && <span className="text-xs text-gray-400">({s.rows.length})</span>}
              </label>
            ))}
          </div>
          {!picked.size && <p className="text-xs text-red-600">Choose at least one section.</p>}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold uppercase tracking-wide text-gray-500">Format</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {EXPORT_FORMATS.map((f) => {
              const Icon = FORMAT_ICONS[f.value];
              return (
                <label
                  key={f.value}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 ${
                    format === f.value ? 'border-primary-500 bg-primary-50/60' : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-format"
                    className="mt-0.5"
                    checked={format === f.value}
                    onChange={() => setFormat(f.value)}
                  />
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
                  <span className="flex flex-col">
                    <span className="text-sm font-medium text-gray-800">{f.label}</span>
                    <span className="text-xs text-gray-500">
                      {f.value === 'xlsx' ? 'One sheet per section' : 'Ready to print or share'}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <p className="text-xs text-gray-500">Report exports are recorded in the audit log.</p>
      </div>
    </Modal>
  );
}

/** One person's full record. */
export default function PersonReportPage() {
  const { id } = useParams();
  const { data, isLoading, error } = usePersonReport(id);
  const [exporting, setExporting] = useState(false);

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (error || !data) {
    return (
      <Card>
        <EmptyState icon={UserX} title="Report not available" description={getErrorMessage(error, '')} />
      </Card>
    );
  }
  const { person, sections } = data;

  return (
    <div className="space-y-6">
      <div className="px-4 pt-4 sm:px-6 sm:pt-6">
        <Link to="/admin/reports" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900">
          <ArrowLeft className="h-4 w-4" /> Reports
        </Link>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-gray-900">{person.name}</h1>
              <Badge tone="indigo">{person.roleLabel}</Badge>
            </div>
            <p className="text-sm text-gray-500">
              {person.email}
              {person.registerNo ? ` · ${person.registerNo}` : ''}
            </p>
          </div>
          <Button icon={Download} onClick={() => setExporting(true)}>
            Export report
          </Button>
        </div>
      </div>

      {sections.map((s) => (
        <Card key={s.key}>
          <CardHeader title={s.summary ? s.title : `${s.title} (${s.rows.length})`} />
          {s.summary ? <SummarySection section={s} /> : <TableSection section={s} />}
        </Card>
      ))}

      {exporting && <ReportExportModal report={data} onClose={() => setExporting(false)} />}
    </div>
  );
}
