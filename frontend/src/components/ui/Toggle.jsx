/**
 * On/off switch. `checked` is the current state; `onChange(next)` is called with the new value.
 * Shows a small label (e.g. Active / Inactive) next to the switch unless `hideLabel` is set.
 */
export default function Toggle({
  checked,
  onChange,
  disabled = false,
  loading = false,
  onLabel = 'Active',
  offLabel = 'Inactive',
  hideLabel = false,
  ariaLabel,
  size = 'md',
}) {
  const dims =
    size === 'sm'
      ? { track: 'h-5 w-9', knob: 'h-4 w-4', on: 'translate-x-4' }
      : { track: 'h-6 w-11', knob: 'h-5 w-5', on: 'translate-x-5' };
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel || (checked ? onLabel : offLabel)}
        disabled={disabled || loading}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
          dims.track
        } ${checked ? 'bg-emerald-500' : 'bg-gray-300'}`}
      >
        <span
          className={`inline-block transform rounded-full bg-white shadow transition-transform duration-200 ${dims.knob} ${
            checked ? dims.on : 'translate-x-0'
          } ${loading ? 'animate-pulse' : ''}`}
        />
      </button>
      {!hideLabel && (
        <span className={`text-xs font-medium ${checked ? 'text-emerald-700' : 'text-gray-500'}`}>
          {checked ? onLabel : offLabel}
        </span>
      )}
    </span>
  );
}
