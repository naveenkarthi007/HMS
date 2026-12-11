import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { getFieldErrors } from '../../api/client';
import { useCreateVisit, useMySmartCard, useStudentSearch } from '../../hooks/useVisitors';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Input, { Textarea } from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import { CardPhoto, SLOT_LABELS } from '../../components/smartcard/SmartCard';
import { labelize, localInputFromNow, localInputToIso } from '../../lib/format';
import { RELATIONS } from './shared';

const blank = () => ({
  personId: '',
  visitorName: '',
  visitorPhone: '',
  relation: '',
  purpose: '',
  expectedArrival: localInputFromNow(0.25),
  expectedDeparture: localInputFromNow(2.25),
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
  const person = people.find((p) => String(p.id) === values.personId);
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
    if (values.purpose.trim().length < 3) problems.purpose = 'Give the purpose of the visit';
    setErrors(problems);
    if (Object.keys(problems).length) return;
    try {
      await createMutation.mutateAsync({
        ...(bySecurity ? { studentId: student.id } : {}),
        ...(girl
          ? { personId: Number(values.personId) }
          : { visitorName: values.visitorName, visitorPhone: values.visitorPhone, relation: values.relation }),
        purpose: values.purpose,
        expectedArrival: localInputToIso(values.expectedArrival),
        expectedDeparture: localInputToIso(values.expectedDeparture),
      });
      toast.success('Request sent to the warden');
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
      description="The warden approves it before the visitor can be checked in."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="visit-form" loading={createMutation.isPending} disabled={Boolean(noCard)}>
            Send request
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
          <>
            <Select
              label="Who is visiting"
              required
              placeholder="Choose from the smart card"
              className="sm:col-span-2"
              options={people.map((p) => ({ value: String(p.id), label: `${SLOT_LABELS[p.slot]} – ${p.name}` }))}
              value={values.personId}
              onChange={set('personId')}
              error={errors.personId}
            />
            {person && (
              <div className="flex items-center gap-3 rounded-lg bg-gray-50 p-3 sm:col-span-2">
                <CardPhoto personId={person.id} alt={person.name} className="h-20 w-16" />
                <div className="text-sm">
                  <p className="font-medium text-gray-900">{person.name}</p>
                  <p className="text-gray-600">{person.phone}</p>
                </div>
              </div>
            )}
          </>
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
        <Input
          label="Arriving at"
          type="datetime-local"
          required
          value={values.expectedArrival}
          onChange={set('expectedArrival')}
          error={errors.expectedArrival}
        />
        <Input
          label="Leaving by"
          type="datetime-local"
          required
          value={values.expectedDeparture}
          onChange={set('expectedDeparture')}
          error={errors.expectedDeparture}
        />
        <Textarea
          label="Purpose"
          required
          rows={2}
          maxLength={500}
          className="sm:col-span-2"
          value={values.purpose}
          onChange={set('purpose')}
          error={errors.purpose}
        />
      </form>
    </Modal>
  );
}
