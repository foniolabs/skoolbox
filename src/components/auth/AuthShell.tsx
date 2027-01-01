import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import logo from '../../assets/logo.svg'
import { Link } from '../../lib/router'
import teacher from '../../assets/auth-teacher.webp'

interface AuthShellProps {
  title: string
  subtitle: string
  children: ReactNode
  switchText: string
  switchLabel: string
  switchTo: string
}

/**
 * The one frame for sign in and sign up, on desktop and web: the picture fills the left
 * half of the window edge to edge, the form sits on plain white on the right.
 */
export default function AuthShell({ title, subtitle, children, switchText, switchLabel, switchTo }: AuthShellProps) {
  return (
    <div className="flex min-h-screen bg-white">
        {/* Decorative. Hidden on narrow screens, where the form fills the page. */}
        <div className="sticky top-0 hidden h-screen w-1/2 overflow-hidden bg-primary-dark lg:block">
          <img src={teacher.src} alt="" className="h-full w-full object-cover object-[center_40%]" />
          <div className="absolute bottom-6 right-6 max-w-[210px] rounded-xl bg-white p-3">
            <p className="text-[13px] font-semibold leading-snug text-text-primary">Plan your lessons. Keep your evenings.</p>
            <p className="mt-1 text-xs text-text-secondary">Notes, plans, tests and exams.</p>
          </div>
        </div>

        <div className="flex min-h-screen flex-1 flex-col">
          <main className="flex flex-1 items-center justify-center px-6 py-6">
            <div className="w-full max-w-[290px]">
              <div className="flex flex-col items-center">
                <img src={logo.src} alt="" className="h-9 w-auto" />
                <span className="mt-1 text-[13px] font-semibold text-text-primary">SkoolBox</span>
              </div>
              <h1 className="mt-4 text-center text-xl font-semibold tracking-tight text-text-primary">{title}</h1>
              <p className="mt-1 text-center text-[13px] text-text-secondary">{subtitle}</p>
              <div className="mt-6">{children}</div>
              <p className="mt-4 text-center text-[13px] text-text-secondary">
                {switchText}{' '}
                <Link to={switchTo} className="font-medium text-primary hover:underline">
                  {switchLabel}
                </Link>
              </p>
            </div>
          </main>
          <footer className="pb-4 text-center text-xs text-text-muted">A Fonio Labs product</footer>
        </div>
    </div>
  )
}

interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'type'> {
  label: string
  value: string
  onChange: (value: string) => void
  password?: boolean
}

/** An input whose label sits inside, then moves onto the border once there is text or focus. */
export function AuthField({ label, value, onChange, password, ...rest }: AuthFieldProps) {
  const id = useId()
  const [show, setShow] = useState(false)

  return (
    <div className="relative">
      <input
        {...rest}
        id={id}
        type={password && !show ? 'password' : 'text'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder=" "
        required
        className={`peer h-9 w-full rounded-lg border border-[#D3D7DE] bg-white px-3 text-[13px] text-text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary ${password ? 'pr-10' : ''}`}
      />
      <label
        htmlFor={id}
        className="pointer-events-none absolute left-2 top-0 -translate-y-1/2 bg-white px-1 text-xs text-text-muted transition-all peer-placeholder-shown:top-1/2 peer-placeholder-shown:text-[13px] peer-focus:top-0 peer-focus:text-xs peer-focus:text-primary"
      >
        {label}
      </label>
      {password && (
        <button
          type="button"
          onClick={() => setShow(!show)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      )}
    </div>
  )
}

export function AuthError({ message }: { message: string }) {
  if (!message) return null
  return (
    <p role="alert" className="text-center text-sm text-error">
      {message}
    </p>
  )
}

export function AuthSubmit({ loading, children }: { loading: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className="mt-1 h-9 w-full rounded-lg bg-primary text-[13px] font-medium text-white transition-colors hover:bg-primary-dark disabled:opacity-50"
    >
      {children}
    </button>
  )
}
