import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { getFieldErrors } from '../../api/client';
import { useCreateVisit, useMySmartCard, useStudentSearch } from '../../hooks/useVisitors';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Input from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import { CardPhoto, SLOT_LABELS } from '../../components/smartcard/SmartCard';
import { labelize } from '../../lib/format';
import { RELATIONS } from './shared';

const blank = () => ({
  personId: '',
  visitorName: '',
  visitorPhone: '',
  relation: '',
});

/** Security picks whom the visitor has come to see. */
function StudentPicker({ student, onPick, error }) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const { data: results, isFetching } = useStudentSearch(search);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  if (student) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 p-3 text-sm sm:col-span-2">
        <p>
          <span className="font-medium text-gray-900">{student.name}</span>
          <span className="block text-xs text-gray-500">
            {student.registerNo} · {student.hostelName} · Room {student.roomNumber}
          </span>
        </p>
        <Button variant="secondary" size="sm" onClick={() => onPick(null)}>
          Change
        </Button>
      </div>
    );
  }
  return (
    <div className="sm:col-span-2">
      <Input
        label="Student being visited"
        required
        placeholder="Name or register number"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        error={error}
      />
      {search.trim().length >= 2 && (
        <ul className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200">
          {(results ?? []).map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onPick(s)}
                className="w-full px-3 py-2 text-left text-sm hover:bg-gray-50"
              >
                <span className="font-medium text-gray-900">{s.name}</span>
                <span className="ml-2 text-xs text-gray-500">
                  {s.registerNo} · {s.hostelName} · {s.roomNumber}
                </span>
              </button>
            </li>
          ))}
          {!isFetching && !results?.length && <li className="px-3 py-2 text-sm text-gray-500">No student found</li>}
        </ul>
      )}
    </div>
  );
}

/** Who may visit a girl: the people on her smart card, chosen by their photo. */
function CardPersonPicker({ people, value, onChange, error }) {
  return (
    <fieldset className="sm:col-span-2" aria-describedby={error ? 'person-error' : undefined}>
      <legend className="form-label">
        Who is visiting <span className="text-red-500">*</span>
      </legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {people.map((p) => (
          <label
            key={p.id}
            className="flex min-w-0 cursor-pointer flex-col items-center rounded-xl border border-gray-200 p-3 text-center hover:border-gray-300 focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 has-[:checked]:border-primary-600 has-[:checked]:bg-primary-50"
          >
            <input
              type="radio"
              name="personId"
              className="sr-only"
              value={String(p.id)}
              checked={value === String(p.id)}
              onChange={onChange}
            />
            <CardPhoto personId={p.id} alt={`${SLOT_LABELS[p.slot]}: ${p.name}`} className="h-36 w-28" />
            <span className="mt-2 text-sm font-semibold text-gray-900">{SLOT_LABELS[p.slot]}</span>
            <span className="w-full truncate text-sm text-gray-700" title={p.name}>
              {p.name}
            </span>
            <span className="text-xs text-gray-500">{p.phone}</span>
          </label>
        ))}
      </div>
      {error && (
        <p id="person-error" className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Raises a visitor request: a student for themself, or Security for a student at the gate. */
export default function VisitorRequestModal({ open, onClose, bySecurity = false, gender }) {
  const createMutation = useCreateVisit();
  const [values, setValues] = useState(blank);
  const [student, setStudent] = useState(null);
  const [errors, setErrors] = useState({});

  const side = bySecurity ? student?.gender : gender;
  const girl = side === 'female';
  const { data: card } = useMySmartCard({ enabled: open && !bySecurity && girl });
  const people = (bySecurity ? student?.people : card?.people?.filter((p) => p.slot !== 'student')) ?? [];
  const noCard = girl && (bySecurity ? !people.length : card && !people.length);

  useEffect(() => {
    if (!open) return;
    setValues(blank());
    setStudent(null);
    setErrors({});
  }, [open]);

  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const problems = {};
    if (bySecurity && !student) problems.studentId = 'Choose the student';
    if (girl && !values.personId) problems.personId = 'Choose who is visiting';
    if (side === 'male') {
      if (values.visitorName.trim().length < 2) problems.visitorName = 'Enter the visitor’s name';
      if (!/^[+0-9 ()-]{7,20}$/.test(values.visitorPhone.trim())) problems.visitorPhone = 'Enter a valid phone number';
      if (!values.relation) problems.relation = 'Choose the relation';
    }
    setErrors(problems);
    if (Object.keys(problems).length) return;
    try {
      await createMutation.mutateAsync({
        ...(bySecurity ? { studentId: student.id } : {}),
        ...(girl
          ? { personId: Number(values.personId) }
          : { visitorName: values.visitorName, visitorPhone: values.visitorPhone, relation: values.relation }),
      });
      toast.success(bySecurity ? 'Request created. You can check the visitor in now.' : 'Request sent to the warden');
      onClose();
    } catch (err) {
      setErrors(getFieldErrors(err));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="New visitor request"
      description={
        bySecurity
          ? 'No approval is needed. Check the visitor in once the request is created.'
          : 'The warden approves it before the visitor can be checked in.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="visit-form" loading={createMutation.isPending} disabled={Boolean(noCard)}>
            {bySecurity ? 'Create request' : 'Send request'}
          </Button>
        </>
      }
    >
      <form id="visit-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        {bySecurity && (
          <StudentPicker
            student={student}
            error={errors.studentId}
            onPick={(s) => {
              setStudent(s);
              setValues((v) => ({ ...v, personId: '' }));
              setErrors({});
            }}
          />
        )}
        {noCard && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 sm:col-span-2">
            An approved smart card is needed before a visitor can be requested.{' '}
            {!bySecurity && (
              <Link to="/student/visitors/smart-card" className="font-medium underline">
                Create your smart card
              </Link>
            )}
          </p>
        )}
        {girl && !noCard && (
          <CardPersonPicker
            people={people}
            value={values.personId}
            onChange={(e) => {
              set('personId')(e);
              setErrors({});
            }}
            error={errors.personId}
          />
        )}
        {side === 'male' && (
          <>
            <Input
              label="Visitor name"
              required
              value={values.visitorName}
              onChange={set('visitorName')}
              error={errors.visitorName}
            />
            <Input
              label="Visitor phone"
              required
              value={values.visitorPhone}
              onChange={set('visitorPhone')}
              error={errors.visitorPhone}
            />
            <Select
              label="Relation"
              required
              placeholder="Choose"
              options={RELATIONS.map((r) => ({ value: r, label: labelize(r) }))}
              value={values.relation}
              onChange={set('relation')}
              error={errors.relation}
            />
          </>
        )}
      </form>
    </Modal>
  );
}
