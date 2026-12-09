import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { CheckCircle2, ImagePlus, Play, Square, X, XCircle } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Input, { Textarea } from '../../components/ui/Input';
import { Spinner } from '../../components/ui/Spinner';
import { getErrorMessage, getFieldErrors } from '../../api/client';
import { meetingsApi } from '../../api/meetings';
import AttendanceReport from './AttendanceReport';
import {
  useAttendMeeting,
  useMeetingCodes,
  useMeetingPhotos,
  useMeetingSettings,
  useReviewMeeting,
  useSaveMeetingSettings,
  useUploadMeetingPhotos,
} from '../../hooks/useMeetings';

/** Must match the server: 1–5 photos, JPG / PNG / WEBP, 10 MB each. */
export const MIN_PHOTOS = 1;
export const MAX_PHOTOS = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EXTENSIONS = /\.(jpe?g|png|webp)$/i;

const timeOf = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function ErrorText({ children }) {
  if (!children) return null;
  return (
    <p className="text-sm text-red-600" role="alert">
      {children}
    </p>
  );
}

/* ---------------------------------------------------------------- photos */

/** Picks 3–5 photos with previews; checks type, size and count before upload. */
function PhotoPicker({ files, onChange, error }) {
  const input = useRef(null);
  const [problem, setProblem] = useState('');
  const [previews, setPreviews] = useState([]);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const add = (list) => {
    setProblem('');
    const next = [...files];
    for (const file of list) {
      if (!TYPES.includes(file.type) || !EXTENSIONS.test(file.name)) {
        setProblem(`“${file.name}” is not a JPG, PNG or WEBP photo`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        setProblem(`“${file.name}” is larger than 10 MB`);
        continue;
      }
      if (next.length >= MAX_PHOTOS) {
        setProblem(`You can add up to ${MAX_PHOTOS} photos`);
        break;
      }
      next.push(file);
    }
    onChange(next);
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium text-gray-900">
          Photos<span className="ml-0.5 text-red-500">*</span>
        </p>
        <span className={`text-xs ${files.length >= MIN_PHOTOS ? 'text-emerald-600' : 'text-gray-500'}`}>
          {files.length} of {MIN_PHOTOS}–{MAX_PHOTOS}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {previews.map((url, i) => (
          <div key={url} className="relative aspect-square overflow-hidden rounded-lg border border-gray-200">
            <img src={url} alt={files[i]?.name} className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(files.filter((_, j) => j !== i))}
              aria-label={`Remove ${files[i]?.name}`}
              className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-gray-700 shadow hover:bg-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {files.length < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-gray-300 text-xs text-gray-500 hover:border-primary-400 hover:text-primary-600"
          >
            <ImagePlus className="h-5 w-5" />
            Add photo
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onChange={(e) => {
          add([...e.target.files]);
          e.target.value = '';
        }}
      />
      <p className="mt-1 text-xs text-gray-500">JPG, PNG or WEBP, up to 10 MB each.</p>
      <ErrorText>{problem || error}</ErrorText>
    </div>
  );
}

/** The meeting's photos, fetched through the API (works in platform view too). */
export function PhotoGallery({ meetingId }) {
  const { data: photos, isLoading } = useMeetingPhotos(meetingId);
  const [urls, setUrls] = useState({});
  const [open, setOpen] = useState(null);

  useEffect(() => {
    if (!photos?.length) return undefined;
    let alive = true;
    const made = [];
    Promise.all(
      photos.map(async (p) => {
        const blob = await meetingsApi.photo(meetingId, p.id);
        const url = URL.createObjectURL(blob);
        made.push(url);
        return [p.id, url];
      }),
    )
      .then((pairs) => alive && setUrls(Object.fromEntries(pairs)))
      .catch(() => alive && toast.error('Could not load the photos'));
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photos, meetingId]);

  if (isLoading) return <Spinner />;
  if (!photos?.length) return <p className="text-sm text-gray-500">No photos uploaded.</p>;
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {photos.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOpen(p.id)}
            className="aspect-square overflow-hidden rounded-lg border border-gray-200 bg-gray-50"
            aria-label={`Open ${p.fileName}`}
          >
            {urls[p.id] ? (
              <img src={urls[p.id]} alt={p.fileName} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center">
                <Spinner size="sm" />
              </span>
            )}
          </button>
        ))}
      </div>
      {open && urls[open] && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setOpen(null)}
          role="presentation"
        >
          <img src={urls[open]} alt="" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- codes (organiser) */

const fmtTime = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const windowText = (w) => `${fmtTime(w.from)} – ${timeOf(w.until)}`;

function CodeBox({ label, code, window }) {
  return (
    <div className="rounded-lg border border-gray-200 p-4 text-center">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 font-mono text-3xl font-semibold tracking-[0.3em] text-gray-900">{code ?? '——————'}</p>
      {window && <p className="mt-1 text-xs text-gray-500">Accepted {windowText(window)}</p>}
    </div>
  );
}

/** The organiser's Start / End OTPs, to read out in the meeting. */
export function CodesModal({ meeting, onClose }) {
  const { data, isLoading, error } = useMeetingCodes(meeting.id);
  return (
    <Modal
      open
      onClose={onClose}
      title="Meeting OTPs"
      description={meeting.title}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorText>{getErrorMessage(error)}</ErrorText>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Read these out in the meeting. Each attendee enters the Start OTP at the start and the End OTP at the end to
            record their attendance.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CodeBox label="Start OTP" code={data.startCode} window={data.startWindow} />
            <CodeBox label="End OTP" code={data.endCode} window={data.endWindow} />
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- attendance (invitee) */

/** An invitee enters the Start or End OTP given by the organiser. */
export function AttendModal({ meeting, purpose, onClose }) {
  const mutation = useAttendMeeting();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const label = purpose === 'start' ? 'Start' : 'End';

  const submit = (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError('Enter the 6-digit code');
    setError('');
    mutation.mutate(
      { id: meeting.id, purpose, code },
      {
        onSuccess: () => {
          toast.success(
            purpose === 'start' ? 'Meeting started — attendance recorded' : 'Meeting ended — attendance complete',
          );
          onClose();
        },
        onError: (err) => setError(getFieldErrors(err).code || getErrorMessage(err)),
      },
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`${label} meeting`}
      description={meeting.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" form="attend-form" loading={mutation.isPending}>
            {label} meeting
          </Button>
        </>
      }
    >
      <form id="attend-form" onSubmit={submit} className="space-y-3" noValidate>
        <p className="text-sm text-gray-600">
          Enter the {label} OTP given by {meeting.organiserName || 'the organiser'}.
        </p>
        <Input
          label={`${label} OTP`}
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="6-digit code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          error={error}
        />
      </form>
    </Modal>
  );
}

/** Buttons an invitee sees on a meeting: Start meeting / End meeting, or where they stand. */
export function AttendActions({ meeting, onAttend }) {
  if (!meeting.isInvitee || meeting.isCancelled) return null;
  const me = meeting.myAttendance || {};
  if (me.endedAt) {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700">
        <CheckCircle2 className="h-4 w-4" /> Attended
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {me.startedAt ? (
        <>
          <span className="text-xs text-emerald-700">Started ✓</span>
          <Button
            size="sm"
            icon={Square}
            disabled={!meeting.canAttendEnd}
            title={meeting.canAttendEnd ? undefined : `Opens ${windowText(meeting.endWindow)}`}
            onClick={() => onAttend(meeting, 'end')}
          >
            End meeting
          </Button>
        </>
      ) : (
        <Button
          size="sm"
          icon={Play}
          disabled={!meeting.canAttendStart}
          title={meeting.canAttendStart ? undefined : `Opens ${windowText(meeting.startWindow)}`}
          onClick={() => onAttend(meeting, 'start')}
        >
          Start meeting
        </Button>
      )}
    </div>
  );
}

export function AttendanceModal({ meeting, onClose }) {
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title="Attendance"
      description={meeting.title}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <AttendanceReport meetingId={meeting.id} />
    </Modal>
  );
}

/* ---------------------------------------------------------------- photos (organiser) */

export function PhotosUploadModal({ meeting, onClose }) {
  const mutation = useUploadMeetingPhotos();
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState('');
  const replacing = meeting.photoCount > 0;

  const submit = () => {
    if (photos.length < MIN_PHOTOS) return setError(`Add at least ${MIN_PHOTOS} photo`);
    setError('');
    mutation.mutate(
      { id: meeting.id, photos },
      {
        onSuccess: () => {
          toast.success(meeting.requiresProof ? 'Photos sent for review' : 'Photos saved');
          onClose();
        },
        onError: (err) => setError(getFieldErrors(err).photos || getErrorMessage(err)),
      },
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={replacing ? 'Replace meeting photos' : 'Upload meeting photos'}
      description={meeting.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button onClick={submit} loading={mutation.isPending}>
            {meeting.requiresProof ? 'Send for review' : 'Save photos'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {meeting.reviewStatus === 'rejected' && meeting.rejectionReason && (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
            <p className="font-medium">Rejected{meeting.reviewedByName ? ` by ${meeting.reviewedByName}` : ''}</p>
            <p className="mt-0.5">{meeting.rejectionReason}</p>
          </div>
        )}
        {replacing && (
          <p className="text-sm text-gray-600">The new photos replace the {meeting.photoCount} already uploaded.</p>
        )}
        <PhotoPicker files={photos} onChange={setPhotos} error={error} />
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- review */

/** Photos of a meeting; reviewers also get Approve / Reject (with a reason). */
export function ReviewModal({ meeting, onClose }) {
  const mutation = useReviewMeeting();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const decide = (decision) => {
    if (decision === 'reject' && reason.trim().length < 3) return setError('Give a reason for rejecting');
    setError('');
    mutation.mutate(
      { id: meeting.id, decision, reason: decision === 'reject' ? reason.trim() : undefined },
      {
        onSuccess: () => {
          toast.success(decision === 'approve' ? 'Meeting approved' : 'Meeting rejected');
          onClose();
        },
        onError: (err) => setError(getFieldErrors(err).reason || getErrorMessage(err)),
      },
    );
  };

  const reviewing = meeting.canReview;
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={reviewing ? 'Review meeting photos' : 'Meeting photos'}
      description={`${meeting.title} · ${meeting.organiserName} (${meeting.organiserRoleLabel})`}
      footer={
        reviewing ? (
          rejecting ? (
            <>
              <Button variant="secondary" onClick={() => setRejecting(false)}>
                Back
              </Button>
              <Button variant="danger" icon={XCircle} loading={mutation.isPending} onClick={() => decide('reject')}>
                Reject
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" icon={XCircle} onClick={() => setRejecting(true)}>
                Reject…
              </Button>
              <Button icon={CheckCircle2} loading={mutation.isPending} onClick={() => decide('approve')}>
                Approve
              </Button>
            </>
          )
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {meeting.canSeeAttendance && <AttendanceReport meetingId={meeting.id} />}
        {meeting.reviewStatus === 'rejected' && meeting.rejectionReason && (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">Rejected: {meeting.rejectionReason}</p>
        )}
        <PhotoGallery meetingId={meeting.id} />
        {reviewing && rejecting && (
          <Textarea
            label="Reason for rejecting"
            required
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
          />
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- settings */

export function MeetingSettingsModal({ onClose }) {
  const { data, isLoading } = useMeetingSettings();
  const mutation = useSaveMeetingSettings();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const save = () => {
    setErrors({});
    mutation.mutate(form, {
      onSuccess: () => {
        toast.success('Meeting settings saved');
        onClose();
      },
      onError: (err) => setErrors(getFieldErrors(err)),
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Meeting settings"
      description="When attendees may enter a meeting's Start and End OTPs."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button onClick={save} loading={mutation.isPending} disabled={!form}>
            Save
          </Button>
        </>
      }
    >
      {isLoading || !form ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          <Input
            label="Start OTP accepted until (minutes after start)"
            type="number"
            min={1}
            max={60}
            value={form.startCodeMinutes}
            onChange={set('startCodeMinutes')}
            error={errors.startCodeMinutes}
            hint="Attendees can also enter it from 15 minutes before the start. 1–60."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="End OTP opens (minutes before end)"
              type="number"
              min={0}
              max={60}
              value={form.endBeforeMinutes}
              onChange={set('endBeforeMinutes')}
              error={errors.endBeforeMinutes}
              hint="0–60"
            />
            <Input
              label="End OTP closes (minutes after end)"
              type="number"
              min={1}
              max={120}
              value={form.endAfterMinutes}
              onChange={set('endAfterMinutes')}
              error={errors.endAfterMinutes}
              hint="1–120"
            />
          </div>
        </div>
      )}
    </Modal>
  );
}
