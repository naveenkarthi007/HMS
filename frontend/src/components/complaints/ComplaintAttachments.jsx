import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Camera, ExternalLink, FileText, Image as ImageIcon, Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { API_BASE } from '../../api/client';
import { complaintsApi } from '../../api/complaints';

export const MAX_COMPLAINT_ATTACHMENTS = 5;
export const MAX_COMPLAINT_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|pdf)$/i;

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isAllowedFile(file) {
  const mime = String(file.type || '').toLowerCase();
  if (mime && ALLOWED_MIME_TYPES.has(mime)) return true;
  return ALLOWED_EXTENSIONS.test(file.name || '');
}

function isPdfFile(file) {
  const mime = String(file.type || file.mimeType || '').toLowerCase();
  if (mime === 'application/pdf') return true;
  return /\.pdf$/i.test(file.name || file.fileName || '');
}

export function ComplaintAttachmentPicker({
  files = [],
  onChange,
  error,
  onError,
  disabled = false,
  uploadProgress = null,
}) {
  const inputId = useId();
  const cameraInputId = useId();
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const [localError, setLocalError] = useState('');

  // Create object URLs for image previews and clean them up when files change or unmount.
  const previews = useMemo(
    () =>
      files.map((file) => ({
        file,
        isPdf: isPdfFile(file),
        url: isPdfFile(file) ? null : URL.createObjectURL(file),
      })),
    [files],
  );

  useEffect(
    () => () => {
      for (const item of previews) {
        if (item.url) URL.revokeObjectURL(item.url);
      }
    },
    [previews],
  );

  const setValidationError = (msg) => {
    setLocalError(msg);
    if (onError) onError(msg);
  };

  const handleFilesSelected = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    const remainingSlots = MAX_COMPLAINT_ATTACHMENTS - files.length;
    if (remainingSlots <= 0 || incoming.length > remainingSlots) {
      setValidationError(
        `You can upload a maximum of ${MAX_COMPLAINT_ATTACHMENTS} files. Please select ${Math.max(remainingSlots, 0)} or fewer.`,
      );
      return;
    }

    const accepted = [];
    for (const file of incoming) {
      if (!isAllowedFile(file)) {
        setValidationError(`"${file.name}" is not a supported format. Allowed formats: JPG, JPEG, PNG, WEBP, and PDF.`);
        return;
      }
      if (file.size === 0) {
        setValidationError(`"${file.name}" is empty and cannot be uploaded.`);
        return;
      }
      if (file.size > MAX_COMPLAINT_ATTACHMENT_BYTES) {
        setValidationError(`"${file.name}" exceeds the 25 MB file size limit.`);
        return;
      }
      accepted.push(file);
    }

    setValidationError('');
    onChange([...files, ...accepted]);
  };

  const handleInputChange = (event) => {
    handleFilesSelected(event.target.files);
    // Reset input value so selecting the same file again after removing works.
    event.target.value = '';
  };

  const removeAt = (index) => {
    if (disabled) return;
    setValidationError('');
    onChange(files.filter((_, i) => i !== index));
  };

  const displayError = error || localError;
  const canAddMore = files.length < MAX_COMPLAINT_ATTACHMENTS;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="form-label mb-0">
          Attach Images <span className="font-normal text-gray-400">(optional)</span>
        </label>
        <span
          className={`text-xs font-medium ${files.length > 0 ? 'text-primary-600' : 'text-gray-500'}`}
          aria-live="polite"
        >
          {files.length}/{MAX_COMPLAINT_ATTACHMENTS} images uploaded
        </span>
      </div>

      <p className="text-xs text-gray-500">JPG, JPEG, PNG, WEBP or PDF · Max 25 MB each · Up to 5 files</p>

      <input
        ref={galleryInputRef}
        id={inputId}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
        onChange={handleInputChange}
        disabled={disabled || !canAddMore}
        className="sr-only"
      />
      <input
        ref={cameraInputRef}
        id={cameraInputId}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Take a photo"
        tabIndex={-1}
        onChange={handleInputChange}
        disabled={disabled || !canAddMore}
        className="sr-only"
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {previews.map(({ file, isPdf, url }, index) => (
          <div
            key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
            className="group relative aspect-square overflow-hidden rounded-xl border border-gray-200 bg-gray-50 shadow-sm"
          >
            {isPdf ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-primary-50/50 p-3 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 text-primary-600">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="rounded bg-primary-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-700">
                  PDF
                </span>
              </div>
            ) : (
              <img src={url} alt={file.name} className="h-full w-full object-cover" />
            )}

            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-gray-900/75 via-gray-900/40 to-transparent px-2 pb-1.5 pt-5 text-white">
              <p className="truncate text-[11px] font-medium leading-tight">{file.name}</p>
              <p className="text-[10px] text-gray-200">{formatFileSize(file.size)}</p>
            </div>

            <button
              type="button"
              onClick={() => removeAt(index)}
              disabled={disabled}
              aria-label={`Remove ${file.name}`}
              className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-gray-900/70 text-white shadow-sm transition hover:bg-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}

        {canAddMore && (
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            disabled={disabled}
            className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-primary-200 bg-primary-50/30 p-3 text-center text-primary-700 transition hover:border-primary-400 hover:bg-primary-50/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-100 text-primary-600">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-xs font-semibold">Add Image</span>
          </button>
        )}
      </div>

      {canAddMore && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5 sm:hidden">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            disabled={disabled}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-white px-3 py-1.5 text-xs font-medium text-primary-700 shadow-sm transition hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            Take Photo
          </button>
        </div>
      )}

      {uploadProgress !== null && (
        <div className="space-y-1 rounded-lg border border-primary-100 bg-primary-50/60 p-2.5">
          <div className="flex items-center justify-between text-xs font-medium text-primary-700">
            <span>{uploadProgress < 100 ? 'Uploading attachments...' : 'Finalizing complaint...'}</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-primary-100">
            <div
              className="h-full rounded-full bg-primary-600 transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {displayError && (
        <p className="text-xs font-medium text-red-600" role="alert">
          {displayError}
        </p>
      )}
    </div>
  );
}

function AttachmentCard({ attachment }) {
  const isPdf = isPdfFile(attachment);
  const [imgSrc, setImgSrc] = useState(`${API_BASE}${attachment.url}`);
  const [imgFailed, setImgFailed] = useState(false);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    setImgSrc(`${API_BASE}${attachment.url}`);
    setImgFailed(false);
  }, [attachment.url]);

  // Fallback to authenticated axios blob fetch (e.g., for super admin platform view headers).
  const handleImageError = async () => {
    if (imgSrc.startsWith('blob:')) {
      setImgFailed(true);
      return;
    }
    try {
      const blob = await complaintsApi.getAttachmentBlob(attachment.url);
      setImgSrc(URL.createObjectURL(blob));
    } catch {
      setImgFailed(true);
    }
  };

  useEffect(
    () => () => {
      if (imgSrc.startsWith('blob:')) URL.revokeObjectURL(imgSrc);
    },
    [imgSrc],
  );

  const openAttachment = async () => {
    if (opening) return;
    setOpening(true);
    try {
      const blob = await complaintsApi.getAttachmentBlob(attachment.url);
      const blobUrl = URL.createObjectURL(blob);
      const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
      if (!win) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = attachment.fileName || 'attachment';
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch {
      toast.error('Unable to open attachment');
    } finally {
      setOpening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={openAttachment}
      disabled={opening}
      title={`Open ${attachment.fileName}`}
      className="group relative aspect-square overflow-hidden rounded-xl border border-gray-200 bg-gray-50 text-left shadow-sm transition hover:border-primary-300 hover:shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
    >
      {isPdf || imgFailed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-primary-50/50 p-3 text-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-100 text-primary-600">
            {isPdf ? <FileText className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
          </div>
          <span className="rounded bg-primary-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-700">
            {isPdf ? 'PDF' : 'File'}
          </span>
        </div>
      ) : (
        <img
          src={imgSrc}
          alt={attachment.fileName}
          onError={handleImageError}
          className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
        />
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1 bg-gradient-to-t from-gray-900/75 via-gray-900/40 to-transparent px-2 pb-1.5 pt-5 text-white">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium leading-tight">{attachment.fileName}</p>
          <p className="text-[10px] text-gray-200">{formatFileSize(attachment.fileSize)}</p>
        </div>
        <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80 group-hover:opacity-100" aria-hidden="true" />
      </div>
    </button>
  );
}

export function ComplaintAttachmentGallery({ attachments = [] }) {
  if (!attachments || attachments.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-gray-500">Attachments ({attachments.length})</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {attachments.map((att) => (
          <AttachmentCard key={att.id} attachment={att} />
        ))}
      </div>
    </div>
  );
}
