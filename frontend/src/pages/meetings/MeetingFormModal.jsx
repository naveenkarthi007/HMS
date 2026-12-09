import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { KeyRound, RefreshCw, Search, X } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Input, { Textarea } from '../../components/ui/Input';
import { Spinner } from '../../components/ui/Spinner';
import { useDebounce } from '../../hooks/useDebounce';
import {
  useCreateMeeting,
  useMeetingCodes,
  useMeetingInvitees,
  useMeetingOptions,
  useUpdateMeeting,
} from '../../hooks/useMeetings';
import { getFieldErrors } from '../../api/client';

const SIDE_LABELS = { male: 'Boys’ hostels', female: 'Girls’ hostels' };
const pad = (n) => String(n).padStart(2, '0');

/** Local date (YYYY-MM-DD) and time (HH:MM) of an ISO timestamp. */
function splitLocal(iso) {
  const d = new Date(iso);
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

/** The next whole hour from now, and one hour after it. */
function defaultTimes() {
  const start = new Date();
  start.setHours(start.getHours() + 1, 0, 0, 0);
  const end = new Date(start.getTime() + 3600 * 1000);
  return { ...splitLocal(start.toISOString()), endTime: splitLocal(end.toISOString()).time };
}

/** A random 6-digit OTP (crypto-strength); `not` keeps it different from the other code. */
function randomCode(not) {
  const buf = new Uint32Array(1);
  let code;
  do {
    crypto.getRandomValues(buf);
    code = String(buf[0] % 1000000).padStart(6, '0');
  } while (code === not);
  return code;
}

const toIso = (date, time) => {
  const d = new Date(`${date}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const keyOf = (...parts) => parts.join(':');

/** Audience state from a saved meeting: selected group keys + people. */
function audienceState(meeting, options) {
  const groups = new Set();
  const people = [];
  for (const a of meeting?.audience ?? []) {
    if (a.type === 'role') {
      const sides = options?.roles.find((r) => r.role === a.role)?.sides ?? [];
      const chosen = a.gender ? [a.gender] : sides;
      chosen.forEach((side) => groups.add(keyOf('role', a.role, side)));
    } else if (a.type === 'hostel') groups.add(keyOf('hostel', a.hostelId));
    else if (a.type === 'floor') groups.add(keyOf('floor', a.hostelId, a.floor));
    else if (a.type === 'year') groups.add(keyOf('year', a.hostelId, a.year));
    else if (a.type === 'user') people.push({ id: a.userId, name: a.userName, detail: a.label });
  }
  return { groups, people };
}

/** Selected keys + people → the API's audience entries. */
function audiencePayload(groups, people, options) {
  const entries = [];
  for (const role of options?.roles ?? []) {
    const chosen = role.sides.filter((side) => groups.has(keyOf('role', role.role, side)));
    if (!chosen.length) continue;
    // Every available side ticked → one entry for the role on all sides.
    if (chosen.length === role.sides.length && role.sides.length > 1) entries.push({ type: 'role', role: role.role });
    else chosen.forEach((side) => entries.push({ type: 'role', role: role.role, gender: side }));
  }
  for (const hostel of options?.hostels ?? []) {
    if (groups.has(keyOf('hostel', hostel.id))) {
      entries.push({ type: 'hostel', hostelId: hostel.id });
      continue;
    }
    for (const f of hostel.floors) {
      if (groups.has(keyOf('floor', hostel.id, f.value)))
        entries.push({ type: 'floor', hostelId: hostel.id, floor: f.value });
    }
    for (const year of options.years) {
      if (groups.has(keyOf('year', hostel.id, year))) entries.push({ type: 'year', hostelId: hostel.id, year });
    }
  }
  people.forEach((p) => entries.push({ type: 'user', userId: p.id }));
  return entries;
}

function Chip({ active, disabled, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? 'bg-primary-600 text-white ring-primary-600' : 'bg-white text-gray-700 ring-gray-300 hover:bg-gray-50'
      }`}
    >
      {children}
    </button>
  );
}

function PeoplePicker({ people, onAdd, onRemove, placeholder }) {
  const [text, setText] = useState('');
  const search = useDebounce(text.trim(), 300);
  const { data: results = [], isFetching } = useMeetingInvitees(search, { enabled: search.length >= 2 });
  const chosen = new Set(people.map((p) => p.id));

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label="Search people to invite"
          className="form-control pl-9"
        />
      </div>
      {search.length >= 2 && (
        <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-gray-200 bg-white text-sm">
          {isFetching && !results.length ? (
            <li className="flex justify-center p-3">
              <Spinner size="sm" />
            </li>
          ) : results.length === 0 ? (
            <li className="p-3 text-gray-500">No one found</li>
          ) : (
            results.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  disabled={chosen.has(r.id)}
                  onClick={() => onAdd({ id: r.id, name: r.name, detail: r.detail })}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-gray-50 disabled:opacity-50"
                >
                  <span>
                    <span className="font-medium text-gray-900">{r.name}</span>
                    <span className="block text-xs text-gray-500">{r.detail}</span>
                  </span>
                  <span className="text-xs text-primary-600">{chosen.has(r.id) ? 'Added' : 'Add'}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
      {people.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {people.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1 rounded-full bg-primary-50 py-1 pl-3 pr-1 text-xs font-medium text-primary-700"
            >
              {p.name}
              <button
                type="button"
                onClick={() => onRemove(p.id)}
                aria-label={`Remove ${p.name}`}
                className="rounded-full p-0.5 hover:bg-primary-100"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Schedule or edit a meeting. `meeting` is null for a new one. */
export default function MeetingFormModal({ open, meeting, onClose }) {
  const { data: options, isLoading } = useMeetingOptions({ enabled: open });
  // Editing: the meeting's current OTPs.
  const { data: codes, isLoading: codesLoading } = useMeetingCodes(meeting?.id, { enabled: open && Boolean(meeting) });
  const createMutation = useCreateMeeting();
  const updateMutation = useUpdateMeeting();
  const saving = createMutation.isPending || updateMutation.isPending;

  const [form, setForm] = useState({});
  const [groups, setGroups] = useState(new Set());
  const [people, setPeople] = useState([]);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (meeting) {
      const start = splitLocal(meeting.startsAt);
      setForm({
        title: meeting.title,
        location: meeting.location || '',
        agenda: meeting.agenda || '',
        date: start.date,
        startTime: start.time,
        endTime: splitLocal(meeting.endsAt).time,
      });
    } else {
      const t = defaultTimes();
      const startCode = randomCode();
      setForm({
        title: '',
        location: '',
        agenda: '',
        date: t.date,
        startTime: t.time,
        endTime: t.endTime,
        startCode,
        endCode: randomCode(startCode),
      });
    }
  }, [open, meeting]);

  useEffect(() => {
    if (open && meeting && codes) setForm((f) => ({ ...f, startCode: codes.startCode, endCode: codes.endCode }));
  }, [open, meeting, codes]);

  const regenerate = (field) =>
    setForm((f) => ({ ...f, [field]: randomCode(field === 'startCode' ? f.endCode : f.startCode) }));
  const setCode = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value.replace(/\D/g, '').slice(0, 6) }));

  useEffect(() => {
    if (!open || !options) return;
    const state = audienceState(meeting, options);
    setGroups(state.groups);
    setPeople(state.people);
  }, [open, meeting, options]);

  const toggle = (key) =>
    setGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const isWarden = options?.kind === 'warden';
  const audience = useMemo(() => audiencePayload(groups, people, options), [groups, people, options]);

  const submit = (e) => {
    e.preventDefault();
    const startsAt = toIso(form.date, form.startTime);
    let endsAt = toIso(form.date, form.endTime);
    // An end time before the start means the meeting runs past midnight.
    if (startsAt && endsAt && endsAt <= startsAt) endsAt = new Date(Date.parse(endsAt) + 86400000).toISOString();
    const local = {};
    if (!form.title?.trim()) local.title = 'Enter a title';
    if (!startsAt) local.startsAt = 'Pick a date and start time';
    if (!endsAt) local.endsAt = 'Pick an end time';
    if (!audience.length) local.audience = 'Choose who is invited';
    if (!/^\d{6}$/.test(form.startCode || '')) local.startCode = 'Enter a 6-digit Start OTP';
    if (!/^\d{6}$/.test(form.endCode || '')) local.endCode = 'Enter a 6-digit End OTP';
    else if (form.endCode === form.startCode) local.endCode = 'Use a different code from the Start OTP';
    setErrors(local);
    if (Object.keys(local).length) return;

    const body = {
      title: form.title,
      location: form.location,
      agenda: form.agenda,
      startsAt,
      endsAt,
      audience,
      startCode: form.startCode,
      endCode: form.endCode,
    };
    const done = {
      onSuccess: () => {
        toast.success(meeting ? 'Meeting updated' : 'Meeting scheduled');
        onClose();
      },
      onError: (err) => setErrors(getFieldErrors(err)),
    };
    if (meeting) updateMutation.mutate({ id: meeting.id, ...body }, done);
    else createMutation.mutate(body, done);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={meeting ? 'Edit meeting' : 'Schedule meeting'}
      description={isWarden ? 'Invite students of your hostels.' : 'Invite staff groups, or pick people one by one.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" form="meeting-form" loading={saving}>
            {meeting ? 'Save changes' : 'Schedule'}
          </Button>
        </>
      }
    >
      {isLoading || !options || (meeting && codesLoading) ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : (
        <form id="meeting-form" onSubmit={submit} className="space-y-4" noValidate>
          <Input
            label="Title"
            required
            value={form.title ?? ''}
            onChange={set('title')}
            error={errors.title}
            maxLength={150}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Date"
              type="date"
              required
              value={form.date ?? ''}
              onChange={set('date')}
              error={errors.startsAt}
            />
            <Input label="Starts" type="time" required value={form.startTime ?? ''} onChange={set('startTime')} />
            <Input
              label="Ends"
              type="time"
              required
              value={form.endTime ?? ''}
              onChange={set('endTime')}
              error={errors.endsAt}
            />
          </div>
          <Input
            label="Place"
            value={form.location ?? ''}
            onChange={set('location')}
            error={errors.location}
            placeholder="e.g. Conference room, Block A"
            maxLength={150}
          />
          <Textarea
            label="Agenda"
            rows={3}
            value={form.agenda ?? ''}
            onChange={set('agenda')}
            error={errors.agenda}
            maxLength={5000}
          />

          <fieldset className="rounded-lg border border-gray-200 p-4">
            <legend className="flex items-center gap-1 px-1 text-sm font-medium text-gray-900">
              <KeyRound className="h-4 w-4" /> Meeting OTPs<span className="ml-0.5 text-red-500">*</span>
            </legend>
            <p className="mb-3 text-xs text-gray-500">
              Read these out in the meeting: attendees enter the Start OTP at the start and the End OTP at the end to
              record their attendance. Keep the suggested codes or type your own.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                ['startCode', 'Start OTP'],
                ['endCode', 'End OTP'],
              ].map(([field, label]) => (
                <div key={field} className="flex items-start gap-2">
                  <Input
                    className="flex-1"
                    label={label}
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={form[field] ?? ''}
                    onChange={setCode(field)}
                    error={errors[field]}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={RefreshCw}
                    onClick={() => regenerate(field)}
                    aria-label={`New ${label}`}
                    title={`New ${label}`}
                    className="mt-6"
                  />
                </div>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-3 rounded-lg border border-gray-200 p-4">
            <legend className="px-1 text-sm font-medium text-gray-900">
              Invite<span className="ml-0.5 text-red-500">*</span>
            </legend>

            {options.roles.map((role) => (
              <div key={role.role} className="flex flex-wrap items-center gap-2">
                <span className="w-40 text-sm text-gray-700">{role.label}</span>
                {role.sides.map((side) => (
                  <Chip
                    key={side}
                    active={groups.has(keyOf('role', role.role, side))}
                    onClick={() => toggle(keyOf('role', role.role, side))}
                  >
                    {SIDE_LABELS[side]}
                  </Chip>
                ))}
              </div>
            ))}

            {options.hostels.map((hostel) => {
              const whole = groups.has(keyOf('hostel', hostel.id));
              return (
                <div key={hostel.id} className="space-y-2 rounded-md bg-gray-50 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-gray-900">{hostel.name}</span>
                    <Chip active={whole} onClick={() => toggle(keyOf('hostel', hostel.id))}>
                      All students
                    </Chip>
                  </div>
                  {hostel.floors.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-14 text-xs text-gray-500">Floors</span>
                      {hostel.floors.map((f) => (
                        <Chip
                          key={f.value}
                          disabled={whole}
                          active={groups.has(keyOf('floor', hostel.id, f.value))}
                          onClick={() => toggle(keyOf('floor', hostel.id, f.value))}
                        >
                          {f.label}
                        </Chip>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-14 text-xs text-gray-500">Years</span>
                    {options.years.map((year) => (
                      <Chip
                        key={year}
                        disabled={whole}
                        active={groups.has(keyOf('year', hostel.id, year))}
                        onClick={() => toggle(keyOf('year', hostel.id, year))}
                      >
                        Year {year}
                      </Chip>
                    ))}
                  </div>
                </div>
              );
            })}

            {isWarden && options.hostels.length === 0 && (
              <p className="text-sm text-gray-500">You are not assigned to a hostel yet.</p>
            )}

            <div>
              <p className="mb-1 text-xs font-medium text-gray-600">{isWarden ? 'Or add students' : 'Or add people'}</p>
              <PeoplePicker
                people={people}
                onAdd={(p) => setPeople((list) => [...list, p])}
                onRemove={(id) => setPeople((list) => list.filter((p) => p.id !== id))}
                placeholder={isWarden ? 'Name, email or register number' : 'Name or email'}
              />
            </div>

            {errors.audience && (
              <p className="text-xs text-red-600" role="alert">
                {errors.audience}
              </p>
            )}
          </fieldset>
        </form>
      )}
    </Modal>
  );
}
