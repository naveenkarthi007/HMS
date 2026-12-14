import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { useCreateDisciplinaryIssue, useDisciplineStudents } from '../../hooks/useDiscipline';
import { useDebounce } from '../../hooks/useDebounce';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import Input, { Textarea } from '../ui/Input';
import Select from '../ui/Select';
import { ComplaintAttachmentPicker } from '../complaints/ComplaintAttachments';
import { DISCIPLINE_CATEGORIES } from '../../lib/constants';
import { todayIso } from '../../lib/format';
import { applyServerErrors } from '../../lib/forms';

const schema = z.object({
  registerNo: z.string().trim().min(1, 'Enter the roll number').max(30, 'This roll number is too long'),
  category: z.string().min(1, 'Choose the type'),
  incidentDate: z
    .string()
    .min(1, 'Choose the date')
    .refine((v) => v <= todayIso(), 'The date cannot be in the future'),
  description: z.string().trim().min(10, 'Please describe what happened (at least 10 characters)').max(2000),
});

/** Names of the students whose roll number matches what is typed. Choosing one fills in the number. */
function StudentMatches({ typed, onPick }) {
  const term = useDebounce(typed, 250);
  const { data: students, isFetching, isError } = useDisciplineStudents(term);
  const searching = isFetching || term !== typed;

  if (!students?.length) {
    return (
      <p className="mt-2 text-xs text-slate-500" role="status">
        {searching ? 'Searching…' : isError ? 'Could not load the names.' : 'No student has this roll number.'}
      </p>
    );
  }
  return (
    <ul className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-slate-200" aria-label="Matching students">
      {students.map((s) => (
        <li key={s.id} className="border-b border-slate-100 last:border-0">
          <button
            type="button"
            onClick={() => onPick(s)}
            className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition hover:bg-slate-50 focus:bg-slate-100 focus:outline-none"
          >
            <span className="min-w-0 truncate font-medium text-slate-900">{s.name}</span>
            <span className="shrink-0 text-xs text-slate-500">{s.registerNo}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function NewIssueForm({ onClose }) {
  const createMutation = useCreateDisciplinaryIssue();
  const [picked, setPicked] = useState(null);
  const [files, setFiles] = useState([]);
  const [attachmentError, setAttachmentError] = useState('');
  const [uploadProgress, setUploadProgress] = useState(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { registerNo: '', category: '', incidentDate: todayIso(), description: '' },
  });

  const typed = watch('registerNo').trim();
  const isPicked = Boolean(picked) && picked.registerNo === typed;

  const pick = (student) => {
    setPicked(student);
    setValue('registerNo', student.registerNo, { shouldValidate: true });
    setFocus('category');
  };

  const save = async (values) => {
    const formData = new FormData();
    for (const [key, value] of Object.entries(values)) formData.append(key, value);
    for (const file of files) formData.append('attachments', file);
    if (files.length) setUploadProgress(0);
    try {
      await createMutation.mutateAsync({
        formData,
        onUploadProgress: files.length
          ? (event) => event.total && setUploadProgress(Math.min(100, Math.round((event.loaded * 100) / event.total)))
          : undefined,
      });
      toast.success('Issue added');
      onClose();
    } catch (err) {
      // The general message is shown by the global error toast.
      applyServerErrors(err, (field, error) => {
        if (field === 'attachments') setAttachmentError(error.message);
        else setError(field, error, { shouldFocus: true });
      });
    } finally {
      setUploadProgress(null);
    }
  };

  return (
    <Modal
      open
      onClose={isSubmitting ? () => {} : onClose}
      title="New disciplinary issue"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="discipline-form" loading={isSubmitting}>
            Add issue
          </Button>
        </>
      }
    >
      <form id="discipline-form" onSubmit={handleSubmit(save)} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <div className="min-w-0 sm:col-span-2">
          <Input
            label="Student roll number"
            required
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            error={errors.registerNo?.message}
            {...register('registerNo')}
          />
          {isPicked && <p className="mt-1.5 text-sm font-medium text-slate-900">{picked.name}</p>}
          {typed && !isPicked && <StudentMatches typed={typed} onPick={pick} />}
        </div>
        <Select
          label="Type"
          required
          placeholder="Select type"
          options={DISCIPLINE_CATEGORIES}
          error={errors.category?.message}
          {...register('category')}
        />
        <Input
          label="Date it happened"
          type="date"
          required
          max={todayIso()}
          error={errors.incidentDate?.message}
          {...register('incidentDate')}
        />
        <Textarea
          label="What happened"
          required
          rows={4}
          className="sm:col-span-2"
          error={errors.description?.message}
          {...register('description')}
        />
        <div className="sm:col-span-2">
          <ComplaintAttachmentPicker
            files={files}
            onChange={setFiles}
            error={attachmentError}
            onError={setAttachmentError}
            disabled={isSubmitting}
            uploadProgress={uploadProgress}
          />
        </div>
      </form>
    </Modal>
  );
}

/** Mounted only while open, so every new issue starts with an empty form. */
export default function NewIssueModal({ open, onClose }) {
  return open ? <NewIssueForm onClose={onClose} /> : null;
}
