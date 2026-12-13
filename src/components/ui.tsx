import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react';
import { X } from 'lucide-react';
import { useBackHandler } from '../hooks/useBackHandler';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

export function Card({ title, action, children, className, id }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx('rounded-card bg-card p-[14px] border border-line', className)}>
      {(title || action) && (
        <div className="mb-2 flex items-center justify-between gap-2">
          {title ? <h2 className="text-[15px] font-semibold">{title}</h2> : <span />}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-3 gap-[10px]">{children}</div>;
}

export function Tile({ label, value, sub, tone = 'default' }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'default' | 'accent' | 'warn' | 'bad' }) {
  return (
    <div className={cx('min-w-0 rounded-tile p-[10px]', tone === 'warn' || tone === 'bad' ? 'bg-warn-soft' : 'bg-accent-soft')}>
      <div className="truncate text-xs text-muted">{label}</div>
      <div className={cx('text-lg font-semibold leading-tight tabular-nums', tone === 'bad' && 'text-bad', tone === 'warn' && 'text-warn')}>{value}</div>
      {sub && <div className="truncate text-xs text-muted">{sub}</div>}
    </div>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: ReactNode;
  small?: boolean;
}

export function Button({ variant = 'secondary', icon, small, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-btn font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50',
        small ? 'min-h-11 px-3 text-sm' : 'min-h-12 px-4',
        variant === 'primary' && 'bg-accent text-white',
        variant === 'secondary' && 'border border-line bg-card text-ink',
        variant === 'ghost' && 'text-accent',
        variant === 'danger' && 'border border-bad text-bad bg-card',
        className
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({ label, icon, className, ...rest }: { label: string; icon: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('inline-flex min-h-11 min-w-11 items-center justify-center rounded-btn text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40', className)}
      {...rest}
    >
      {icon}
    </button>
  );
}

const inputCls = 'w-full min-h-12 rounded-input border border-line bg-card px-3 text-ink placeholder:text-muted focus:outline focus:outline-2 focus:outline-accent';

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function TextInput({ label, value, onChange, type = 'text', placeholder, autoComplete, hint, maxLength = 200 }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; autoComplete?: string; hint?: ReactNode; maxLength?: number }) {
  return (
    <Field label={label} hint={hint}>
      <input className={inputCls} type={type} value={value} placeholder={placeholder} autoComplete={autoComplete} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function TextArea({ label, value, onChange, placeholder, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <Field label={label}>
      <textarea className={cx(inputCls, 'py-2')} rows={rows} value={value} placeholder={placeholder} maxLength={2000} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function parseNum(s: string): number | null {
  const t = s.trim().replace(',', '.');
  if (t === '' || t === '-' || t === '.') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function NumberInput({ label, value, onChange, inputMode = 'decimal', min, max, suffix, hint, placeholder }: { label: string; value: number | null | undefined; onChange: (n: number | null) => void; inputMode?: 'decimal' | 'numeric'; min?: number; max?: number; suffix?: string; hint?: ReactNode; placeholder?: string }) {
  const [text, setText] = useState(value == null || !Number.isFinite(value) ? '' : String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value == null || !Number.isFinite(value) ? '' : String(value));
  }, [value]);
  const n = parseNum(text);
  const out = n !== null && ((min !== undefined && n < min) || (max !== undefined && n > max));
  return (
    <Field label={label} hint={out ? <span className="text-bad">{'Enter a value between ' + (min ?? '') + ' and ' + (max ?? '')}</span> : hint}>
      <div className="relative">
        <input
          className={cx(inputCls, suffix && 'pr-14', out && 'border-bad')}
          inputMode={inputMode}
          type="text"
          value={text}
          placeholder={placeholder}
          aria-invalid={out || undefined}
          onFocus={() => (focused.current = true)}
          onBlur={() => {
            focused.current = false;
            const v = parseNum(text);
            setText(v === null ? '' : String(v));
          }}
          onChange={(e) => {
            const raw = e.target.value.replace(/[^0-9.,-]/g, '');
            setText(raw);
            const v = parseNum(raw);
            if (v === null) onChange(null);
            else if ((min === undefined || v >= min) && (max === undefined || v <= max)) onChange(v);
          }}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{suffix}</span>}
      </div>
    </Field>
  );
}

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Field label={label}>
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode }) {
  const hid = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={hint ? hid : undefined}
      onClick={() => onChange(!checked)}
      className="flex min-h-12 w-full items-center justify-between gap-3 rounded-btn text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint && (
          <span id={hid} className="block text-xs text-muted">
            {hint}
          </span>
        )}
      </span>
      <span aria-hidden="true" className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-line')}>
        <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-[left]', checked ? 'left-6' : 'left-1')} />
      </span>
    </button>
  );
}

export function Chip({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cx('min-h-11 rounded-full border px-3 text-sm font-medium', pressed ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink')}
    >
      {label}
    </button>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-btn bg-line p-1" style={{ gridTemplateColumns: 'repeat(' + options.length + ', minmax(0, 1fr))' }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('min-h-11 rounded-[9px] px-2 text-sm font-medium', value === o.value ? 'bg-card text-ink shadow-sm' : 'text-muted')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, max, size = 'lg', tone, label }: { value: number; max: number; size?: 'lg' | 'sm'; tone?: 'accent' | 'warn' | 'bad'; label: string }) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  const auto = tone ?? (value > safeMax * 1.05 ? 'bad' : value > safeMax ? 'warn' : 'accent');
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(safeMax)}
      aria-valuenow={Math.round(value)}
      className={cx('w-full overflow-hidden rounded-full bg-line', size === 'lg' ? 'h-[10px]' : 'h-[7px]')}
    >
      <div className={cx('h-full rounded-full', auto === 'accent' ? 'bg-accent' : auto === 'warn' ? 'bg-warn' : 'bg-bad')} style={{ width: pct + '%' }} />
    </div>
  );
}

function useFocusTrap(open: boolean, ref: RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close]), [href], [tabindex]:not([tabindex="-1"])');
    (first ?? el)?.focus();
    // keep Tab / Shift+Tab inside the dialog
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>('input, select, textarea, button, [href], [tabindex]:not([tabindex="-1"])')).filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null);
      if (items.length === 0) return;
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === firstEl || !el.contains(document.activeElement))) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && (document.activeElement === lastEl || !el.contains(document.activeElement))) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, ref]);
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useBackHandler(open, onClose);
  useFocusTrap(open, ref);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className="safe-bottom relative max-h-[90vh] w-full max-w-app overflow-y-auto rounded-t-card bg-card px-[14px] pt-3 shadow-xl outline-none"
      >
        <div className="sticky top-0 z-10 -mx-[14px] mb-2 flex items-center justify-between bg-card px-[14px] py-1">
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
          <IconButton label="Close" icon={<X size={20} />} onClick={onClose} data-close="" />
        </div>
        <div className="space-y-[10px] pb-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel, destructive, typedConfirmation, onConfirm, onCancel }: { open: boolean; title: string; message: ReactNode; confirmLabel: string; destructive?: boolean; typedConfirmation?: string; onConfirm: () => void; onCancel: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useBackHandler(open, onCancel);
  useFocusTrap(open, ref);
  useEffect(() => {
    if (open) {
      setTyped('');
      setBusy(false);
    }
  }, [open]);
  if (!open) return null;
  const ok = !typedConfirmation || typed.trim() === typedConfirmation;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-[14px]">
      <div className="absolute inset-0 bg-black/50" aria-hidden="true" onClick={onCancel} />
      <div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className="relative w-full max-w-[420px] space-y-3 rounded-card bg-card p-[14px] shadow-xl outline-none">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <div className="text-sm text-muted">{message}</div>
        {typedConfirmation && <TextInput label={'Type ' + typedConfirmation + ' to confirm'} value={typed} onChange={setTyped} autoComplete="off" />}
        <div className="grid grid-cols-2 gap-[10px]">
          <Button onClick={onCancel}>Cancel</Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            disabled={!ok || busy}
            onClick={() => {
              if (busy) return;
              setBusy(true);
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Banner({ tone = 'info', children, action, onDismiss }: { tone?: 'info' | 'warn' | 'bad'; children: ReactNode; action?: ReactNode; onDismiss?: () => void }) {
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('flex items-center gap-2 rounded-tile px-3 py-2 text-sm', tone === 'info' ? 'bg-accent-soft' : 'bg-warn-soft', tone === 'bad' && 'text-bad')}>
      <div className="min-w-0 flex-1">{children}</div>
      {action}
      {onDismiss && <IconButton label="Dismiss" icon={<X size={18} />} onClick={onDismiss} />}
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="py-2 text-sm text-muted">{text}</p>;
}

export function Spinner({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-accent" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm text-bad">
      {children}
    </p>
  );
}

type ToastAction = { label: string; onClick: () => void };
type ToastMsg = { id: number; message: string; action?: ToastAction };
const ToastCtx = createContext<{ show: (message: string, action?: ToastAction) => void }>({ show: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastMsg[]>([]);
  const show = useCallback((message: string, action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-2), { id, message, action }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 5000);
  }, []);
  return (
    <ToastCtx.Provider value={{ show }}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-[14px]" style={{ bottom: 'calc(84px + env(safe-area-inset-bottom))' }}>
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto flex w-full max-w-app items-center justify-between gap-3 rounded-tile bg-ink px-3 py-2 text-sm text-bg shadow-lg">
            <span>{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="min-h-11 px-2 font-semibold text-accent-soft underline"
                onClick={() => {
                  t.action?.onClick();
                  setItems((xs) => xs.filter((x) => x.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

export function fmt(n: number | null | undefined, dp = 0): string {
  if (n == null || !Number.isFinite(n)) return '–';
  return n.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}
