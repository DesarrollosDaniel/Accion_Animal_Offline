import { FormEvent, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  ClipboardPlus,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Menu,
  PawPrint,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react'
import { localFileUrl } from './lib/localFiles'
import { clearLocalSession, getLocalSession, localLogin, type LocalUser } from './lib/localAuth'
import { vaccineOptions } from './lib/vaccines'
import type { DetailedPet } from './components/PetDetails'
import { localData, localWrite } from './lib/localApi'
import { discardPendingFile, flushPendingWrites, pendingWrites, queueWrites } from './lib/pendingWrites'
import { randomUuid } from './lib/uuid'
const PetDetails = lazy(() => import('./components/PetDetails').then((module) => ({ default: module.PetDetails })))
const environmentLabel = import.meta.env.MODE === 'production' ? null : 'PRUEBAS'
const supportWhatsAppUrl = 'https://wa.me/529842852815?text=Necesito%20servicio%20tecnico%20con%20Accion%20Animal'

type Role = 'owner' | 'veterinarian' | 'reception'
type View = 'dashboard' | 'pets' | 'inactive-pets' | 'users'

interface Profile {
  id: string
  display_name: string
  role: Role
  is_active: boolean
  created_at: string
}

type Pet = DetailedPet
type LocalPet = Pet & { row_version: string }

async function localPets(): Promise<LocalPet[]> {
  const pages = await Promise.all(['active', 'inactive', 'deceased'].map((status) =>
    localData<LocalPet[]>(`pets?status=${status}&limit=200`)))
  return pages.flat().sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
}

const roleLabels: Record<Role, string> = {
  owner: 'Dueño',
  veterinarian: 'Veterinario',
  reception: 'Recepción',
}

const navItems: Array<{ id: View; label: string; icon: typeof LayoutDashboard; ownerOnly?: boolean }> = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
  { id: 'pets', label: 'Mascotas', icon: PawPrint },
  { id: 'inactive-pets', label: 'Mascotas inactivas', icon: PawPrint },
  { id: 'users', label: 'Usuarios', icon: ShieldCheck, ownerOnly: true },
]

function formatDate(value: string, withTime = false) {
  const date = new Date(value)
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date)
}

function todayDateValue() {
  const today = new Date()
  const offset = today.getTimezoneOffset() * 60_000
  return new Date(today.getTime() - offset).toISOString().slice(0, 10)
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

function Login({ onLogin }: { onLogin: (user: LocalUser) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      onLogin(await localLogin(email, password))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible iniciar sesión.')
    } finally {
      setPassword('')
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand" aria-label="Acción Animal">
        <div className="login-brand-inner">
          <img src="./logo.jpg" alt="Logotipo de Acción Animal" className="login-logo" />
          <h1>Acción Animal</h1>
          {environmentLabel && <p className="environment-badge">ENTORNO DE {environmentLabel}</p>}
          <p className="login-copy">Sistema de gestión</p>
        </div>
      </section>
      <section className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <div className="mobile-logo"><img src="./logo.jpg" alt="Acción Animal" /></div>
          {environmentLabel && <p className="environment-badge environment-badge-dark">ENTORNO DE {environmentLabel}</p>}
          <p className="eyebrow">Bienvenido</p>
          <h2>Inicia sesión</h2>
          <p className="muted">Usa la cuenta proporcionada por el administrador.</p>
          <label>
            Correo electrónico
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="nombre@correo.com"
              required
            />
          </label>
          <label>
            Contraseña
            <span className="password-field">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="••••••••••"
                required
              />
              <button
                className="password-toggle"
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button primary full" type="submit" disabled={loading}>
            {loading ? 'Ingresando…' : 'Ingresar'}
            {!loading && <ChevronRight size={18} />}
          </button>
          <p className="login-help">Puedes ingresar sin conexión a internet con la cuenta proporcionada por el administrador.</p>
          <a className="button secondary full help-button" href={supportWhatsAppUrl} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Solicitar ayuda</a>
        </form>
      </section>
      <svg className="login-dog" viewBox="0 0 220 210" aria-hidden="true" focusable="false">
        <path d="M42 210c3-43 24-69 68-69s65 26 68 69" fill="#c9854f" />
        <path d="M70 210c3-30 16-48 40-48s37 18 40 48" fill="#f5d8ae" />
        <path d="M45 67c-8-22-24-31-30-14-7 20 1 65 26 73l23-28z" fill="#96552e" />
        <path d="M175 67c8-22 24-31 30-14 7 20-1 65-26 73l-23-28z" fill="#96552e" />
        <path d="M43 90c0-43 27-73 67-73s67 30 67 73v28c0 39-29 66-67 66s-67-27-67-66z" fill="#d99961" />
        <path d="M88 21c-20 9-34 31-36 55 12-13 24-17 36-19zM132 21c20 9 34 31 36 55-12-13-24-17-36-19z" fill="#e9b582" />
        <ellipse cx="78" cy="105" rx="7" ry="9" fill="#282d2b" />
        <ellipse cx="142" cy="105" rx="7" ry="9" fill="#282d2b" />
        <circle cx="80" cy="102" r="2" fill="white" />
        <circle cx="144" cy="102" r="2" fill="white" />
        <path d="M77 130c0-15 14-25 33-25s33 10 33 25v20c0 20-15 35-33 35s-33-15-33-35z" fill="#f8e5c7" />
        <path d="M96 128c0-5 6-8 14-8s14 3 14 8-7 12-14 12-14-7-14-12z" fill="#4d342d" />
        <path d="M110 140v10m0 0c-6 8-15 9-22 3m22-3c6 8 15 9 22 3" fill="none" stroke="#6b4435" strokeWidth="3" strokeLinecap="round" />
        <path d="M100 158c0 13 5 20 10 20s10-7 10-20z" fill="#ed8391" />
        <path d="M27 201c3-14 15-23 29-21 13 2 21 13 19 26l-48 4z" fill="#e5aa73" />
        <g className="login-dog-wave">
          <path d="M165 178c-2-14 4-22 16-27l12-17c4-6 13-2 11 5l-4 10c10-8 18 1 13 9l-16 29c-9 16-21 22-33 14z" fill="#e5aa73" />
          <path d="M181 159l8 4m1-15 7 5" stroke="#c9854f" strokeWidth="3" strokeLinecap="round" />
        </g>
      </svg>
    </main>
  )
}

function EmptyState({ icon: Icon, title, text }: { icon: typeof PawPrint; title: string; text: string }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon size={25} /></span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  )
}

function ReceptionCalendar() {
  const today = new Date()
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const firstWeekday = (month.getDay() + 6) % 7
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const monthLabel = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(month)

  return (
    <article className="panel calendar-panel">
      <div className="panel-header calendar-header">
        <div><p className="eyebrow">Calendario</p><h2 className="calendar-month">{monthLabel}</h2></div>
        <div className="calendar-controls">
          <button className="icon-button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Mes anterior"><ChevronLeft size={19} /></button>
          <button className="text-button" onClick={() => setMonth(new Date(today.getFullYear(), today.getMonth(), 1))}>Hoy</button>
          <button className="icon-button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Mes siguiente"><ChevronRight size={19} /></button>
        </div>
      </div>
      <div className="calendar-grid" aria-label={monthLabel}>
        {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => <span className="calendar-weekday" key={day}>{day}</span>)}
        {Array.from({ length: firstWeekday }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1
          const isToday = day === today.getDate() && month.getMonth() === today.getMonth() && month.getFullYear() === today.getFullYear()
          return <time className={isToday ? 'calendar-day today' : 'calendar-day'} key={day} dateTime={`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`}>{day}</time>
        })}
      </div>
    </article>
  )
}

function PetAvatar({ pet, size = 18 }: { pet: Pet; size?: number }) {
  const [failed, setFailed] = useState(false)
  const source = localFileUrl(pet.photo_path)
  return (
    <span className={`pet-avatar ${source && !failed ? 'has-photo' : ''}`}>
      {source && !failed
        ? <img src={source} alt="" loading="lazy" onError={() => setFailed(true)} />
        : <PawPrint size={size} />}
    </span>
  )
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
        </header>
        {children}
      </section>
    </div>
  )
}

function PetForm({ userId, guardian, onClose, onQueued }: { userId: string; guardian?: Pet; onClose: () => void; onQueued: (petId: string) => void }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [species, setSpecies] = useState<keyof typeof vaccineOptions | ''>('')
  const [vaccinations, setVaccinations] = useState([{ vaccine_name: '', administered_on: todayDateValue() }])

  function changeVaccine(index: number, vaccineName: string) {
    setVaccinations((current) => {
      const next = current.map((entry, entryIndex) => entryIndex === index ? { ...entry, vaccine_name: vaccineName } : entry)
      if (vaccineName && index === current.length - 1) next.push({ vaccine_name: '', administered_on: todayDateValue() })
      return next
    })
  }

  function removeVaccine(index: number) {
    setVaccinations((current) => {
      const next = current.filter((_, entryIndex) => entryIndex !== index)
      if (next.every((entry) => entry.vaccine_name)) next.push({ vaccine_name: '', administered_on: todayDateValue() })
      return next
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const data = new FormData(event.currentTarget)
    const sterilizedValue = String(data.get('is_sterilized') || '')
    const sterilizationDate = String(data.get('sterilization_date') || '')
    const observation = String(data.get('observation') || '').trim()
    if (!species) {
      setError('Selecciona la especie de la mascota.')
      setSaving(false)
      return
    }
    if (sterilizationDate && sterilizedValue !== 'true') {
      setError('Para guardar una fecha de esterilización, selecciona “Sí” en esterilización.')
      setSaving(false)
      return
    }
    const payload = {
      name: String(data.get('name') || '').trim(),
      guardian_name: String(data.get('guardian_name') || '').trim(),
      guardian_phone: String(data.get('guardian_phone') || '').trim() || null,
      species,
      breed: String(data.get('breed') || '').trim() || null,
      sex: String(data.get('sex') || 'unknown'),
      color_markings: String(data.get('color_markings') || '').trim() || null,
      birth_date: String(data.get('birth_date') || '') || todayDateValue(),
      usual_food: String(data.get('usual_food') || '').trim() || null,
      is_sterilized: sterilizedValue === '' ? null : sterilizedValue === 'true',
      sterilization_date: sterilizationDate || null,
      guardian_address: String(data.get('guardian_address') || '').trim() || null,
      guardian_street: String(data.get('guardian_street') || '').trim() || null,
      guardian_number: String(data.get('guardian_number') || '').trim() || null,
      referral_source: String(data.get('referral_source') || '').trim() || null,
    }
    const selectedVaccinations = vaccinations.filter((entry) => entry.vaccine_name)
    if (selectedVaccinations.some((entry) => !(vaccineOptions[species] as readonly string[]).includes(entry.vaccine_name))) {
      setError('La vacuna seleccionada no corresponde a la especie de la mascota.')
      setSaving(false)
      return
    }
    try {
      const id = randomUuid()
      await queueWrites([{ id, userId, createdAt: Date.now(), kind: 'pet', path: 'pets', body: {
        client_id: id, pet: payload,
        vaccinations: selectedVaccinations.map((entry) => ({ ...entry, administered_on: entry.administered_on || todayDateValue() })),
        note: observation || null,
      } }])
      onQueued(id)
      onClose()
      void flushPendingWrites(userId).catch(() => {})
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible guardar la mascota local.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="form-grid" onSubmit={submit}>
      <label>Nombre de la mascota<input name="name" required maxLength={200} autoFocus /></label>
      <label>Especie<select name="species" required value={species} onChange={(event) => { setSpecies(event.target.value as keyof typeof vaccineOptions); setVaccinations([{ vaccine_name: '', administered_on: todayDateValue() }]) }}><option value="" disabled>Selecciona una especie</option><option value="perro">Perro</option><option value="gato">Gato</option></select></label>
      <label>Raza<input name="breed" maxLength={120} /></label>
      <label>Sexo
        <select name="sex" defaultValue="unknown">
          <option value="unknown">Sin especificar</option>
          <option value="female">Hembra</option>
          <option value="male">Macho</option>
        </select>
      </label>
      <label>Fecha de nacimiento<input name="birth_date" type="date" defaultValue={todayDateValue()} /></label>
      <label>Color y señas<input name="color_markings" /></label>
      <label>Alimento habitual<input name="usual_food" maxLength={200} /></label>
      <label>Esterilización<select name="is_sterilized" defaultValue=""><option value="">Sin especificar</option><option value="true">Sí</option><option value="false">No</option></select></label>
      <label>Fecha de esterilización<input name="sterilization_date" type="date" /></label>
      <label className="span-2">Observaciones de mascota o propietario<textarea name="observation" rows={3} maxLength={2000} placeholder="Ej. Cliente de trato difícil o mascota con parvovirus" /></label>
      <div className="form-section-title span-2"><span>Vacunas</span><small>Opcional</small></div>
      {vaccinations.map((vaccination, index) => <div className="vaccine-entry span-2" key={index}>
        <label>Tipo de vacuna<select value={vaccination.vaccine_name} disabled={!species} onChange={(event) => changeVaccine(index, event.target.value)}><option value="">{species ? 'Selecciona una vacuna' : 'Selecciona primero la especie'}</option>{species && vaccineOptions[species].map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        <label>Fecha de aplicación<input type="date" value={vaccination.administered_on} onChange={(event) => setVaccinations((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, administered_on: event.target.value } : entry))} /></label>
        {vaccination.vaccine_name && <button type="button" className="icon-button danger-icon" aria-label={`Quitar vacuna ${vaccination.vaccine_name}`} title="Quitar vacuna" onClick={() => removeVaccine(index)}><X size={17} /></button>}
      </div>)}
      <div className="form-section-title span-2"><span>Tutor de esta mascota</span><small>Los datos pueden repetirse en otras mascotas.</small></div>
      <label>Nombre del tutor<input name="guardian_name" defaultValue={guardian?.guardian_name || ''} required maxLength={200} /></label>
      <label>Teléfono del tutor<input name="guardian_phone" type="tel" defaultValue={guardian?.guardian_phone || ''} maxLength={40} /></label>
      <label>Colonia<input name="guardian_address" defaultValue={guardian?.guardian_address || ''} maxLength={200} /></label>
      <label>Calle<input name="guardian_street" defaultValue={guardian?.guardian_street || ''} maxLength={200} /></label>
      <label>Número<input name="guardian_number" defaultValue={guardian?.guardian_number || ''} maxLength={40} /></label>
      <label className="span-2">¿Cómo conoció la clínica?<input name="referral_source" defaultValue={guardian?.referral_source || ''} maxLength={200} /></label>
      {error && <p className="form-error span-2">{error}</p>}
      <div className="form-actions span-2">
        <button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
        <button type="submit" className="button primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar mascota'}</button>
      </div>
    </form>
  )
}

function CreateUserForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => Promise<void> }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password') || '')
    const confirmation = String(data.get('confirmation') || '')
    if (password !== confirmation) {
      setError('Las contraseñas no coinciden.')
      setSaving(false)
      return
    }
    if (password.length < 10 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
      setError('Usa al menos 10 caracteres, una mayúscula, una minúscula y un número.')
      setSaving(false)
      return
    }
    try {
      await localWrite('users', 'POST', {
        displayName: String(data.get('display_name') || '').trim(),
        email: String(data.get('email') || '').trim(),
        role: String(data.get('role') || ''),
        password,
      })
      await onCreated()
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible crear el acceso.')
      setSaving(false)
    }
  }

  return (
    <form className="form-grid" onSubmit={submit}>
      <p className="form-intro span-2">Define las credenciales. La cuenta quedará activa inmediatamente y no se enviará una invitación.</p>
      <label className="span-2">Nombre completo<input name="display_name" required minLength={2} maxLength={120} autoFocus /></label>
      <label className="span-2">Correo electrónico<input name="email" type="email" required maxLength={254} autoComplete="off" placeholder="nombre@correo.com" /></label>
      <label className="span-2">Rol
        <select name="role" defaultValue="reception" required>
          <option value="reception">Recepción</option>
          <option value="veterinarian">Veterinario</option>
        </select>
      </label>
      <label>Contraseña<input name="password" type="password" minLength={10} autoComplete="new-password" required /></label>
      <label>Confirmar contraseña<input name="confirmation" type="password" minLength={10} autoComplete="new-password" required /></label>
      <p className="form-note span-2"><ShieldCheck size={17} /> Mínimo 10 caracteres, con mayúscula, minúscula y número. Solo se guarda una huella segura en PostgreSQL local.</p>
      <p className="form-note span-2"><ShieldCheck size={17} /> Por seguridad, desde aquí no se puede crear otro usuario dueño.</p>
      {error && <p className="form-error span-2" role="alert">{error}</p>}
      <div className="form-actions span-2">
        <button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
        <button type="submit" className="button primary" disabled={saving}>{saving ? 'Validando…' : 'Crear acceso'}</button>
      </div>
    </form>
  )
}

function DeleteUserForm({ user, onClose, onDeleted }: { user: Profile; onClose: () => void; onDeleted: () => Promise<void> }) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setDeleting(true)
    setError('')

    try {
      await localWrite(`users/${user.id}`, 'DELETE', {})
      await onDeleted()
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible desactivar el usuario.')
      setDeleting(false)
    }
  }

  return (
    <form className="delete-confirm" onSubmit={submit}>
      <span className="delete-confirm-icon"><Trash2 size={26} /></span>
      <div>
        <h3>¿Desactivar a {user.display_name}?</h3>
        <p>Se desactivará su acceso local. No podrá iniciar sesión.</p>
      </div>
      <div className="retention-note">
        <ShieldCheck size={19} />
        <p><strong>El historial se conservará.</strong> No se borrarán mascotas, expedientes, notas, auditorías ni archivos creados por esta persona.</p>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
        <button type="submit" className="button danger" disabled={deleting}>{deleting ? 'Desactivando…' : 'Desactivar usuario'}</button>
      </div>
    </form>
  )
}

function ReactivateUserForm({ user, onClose, onReactivated }: { user: Profile; onClose: () => void; onReactivated: () => Promise<void> }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password') || '')
    const confirmation = String(data.get('confirmation') || '')
    if (password !== confirmation) {
      setError('Las contraseñas no coinciden.')
      setSaving(false)
      return
    }
    try {
      await localWrite(`users/${user.id}`, 'PATCH', { email: String(data.get('email') || '').trim(), password })
      await onReactivated()
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible reactivar el usuario.')
      setSaving(false)
    }
  }

  return (
    <form className="form-grid" onSubmit={submit}>
      <p className="form-intro span-2">Asigna las credenciales para que {user.display_name} pueda volver a iniciar sesión.</p>
      <label className="span-2">Correo electrónico<input name="email" type="email" required maxLength={254} autoComplete="off" placeholder="nombre@correo.com" /></label>
      <label>Contraseña<input name="password" type="password" minLength={10} autoComplete="new-password" required /></label>
      <label>Confirmar contraseña<input name="confirmation" type="password" minLength={10} autoComplete="new-password" required /></label>
      <p className="form-note span-2"><ShieldCheck size={17} /> Mínimo 10 caracteres, con mayúscula, minúscula y número.</p>
      {error && <p className="form-error span-2" role="alert">{error}</p>}
      <div className="form-actions span-2">
        <button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
        <button type="submit" className="button primary" disabled={saving}>{saving ? 'Reactivando…' : 'Reactivar acceso'}</button>
      </div>
    </form>
  )
}

function Workspace({ session, connectionEpoch, connectionError, signOutError, onSignOut }: {
  session: { user: LocalUser }; connectionEpoch: number; connectionError: string; signOutError: string; onSignOut: () => Promise<void>
}) {
  const workspaceStorageKey = `accion-animal:workspace:${session.user.id}`
  const pendingDismissKey = `accion-animal:pending-dismissed:${session.user.id}`
  const restoredWorkspace = useMemo(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(workspaceStorageKey) || '{}') as { view?: unknown; search?: unknown; selectedPetId?: unknown; expandedPetId?: unknown }
      return {
        view: saved.view === 'pets' || saved.view === 'inactive-pets' || saved.view === 'users' ? saved.view : 'dashboard' as View,
        search: typeof saved.search === 'string' ? saved.search : '',
        selectedPetId: typeof saved.selectedPetId === 'string' ? saved.selectedPetId : typeof saved.expandedPetId === 'string' ? saved.expandedPetId : null,
      }
    } catch {
      return { view: 'dashboard' as View, search: '', selectedPetId: null }
    }
  }, [workspaceStorageKey])
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [usersError, setUsersError] = useState('')
  const [pets, setPets] = useState<LocalPet[]>([])
  const [dashboardCounts, setDashboardCounts] = useState({ activePets: 0, clinicalRecords: 0, inactivePets: 0 })
  const [searchResults, setSearchResults] = useState<LocalPet[] | null>(null)
  const [view, setView] = useState<View>(restoredWorkspace.view)
  const [search, setSearch] = useState(restoredWorkspace.search)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [mobileNav, setMobileNav] = useState(false)
  const [modal, setModal] = useState<'pet' | 'pet-copy' | 'create-user' | null>(null)
  const [userToDelete, setUserToDelete] = useState<Profile | null>(null)
  const [userToReactivate, setUserToReactivate] = useState<Profile | null>(null)
  const [selectedPetId, setSelectedPetId] = useState<string | null>(restoredWorkspace.selectedPetId)
  const pendingCreatedPetId = useRef<string | null>(null)
  const [pendingCount, setPendingCount] = useState(0)
  const [pendingError, setPendingError] = useState('')
  const [pendingRecoveryError, setPendingRecoveryError] = useState('')
  const [pendingFile, setPendingFile] = useState<{ id: string; name: string } | null>(null)
  const [pendingSignature, setPendingSignature] = useState('')
  const [dismissedPendingSignature, setDismissedPendingSignature] = useState(() => {
    try { return localStorage.getItem(pendingDismissKey) || '' } catch { return '' }
  })
  const [syncEpoch, setSyncEpoch] = useState(0)
  const dataLoad = useRef(0)

  const loadData = useCallback(async () => {
    const load = ++dataLoad.current
    setLoading(true)
    setError('')
    try {
      const [localProfile, petList, counts] = await Promise.all([
        localData<Profile>('profile'),
        localPets(),
        localData<{ activePets: number; inactivePets: number; clinicalRecords: number }>('summary'),
      ])
      if (load !== dataLoad.current) return
      setProfile(localProfile)
      setPets(petList)
      setDashboardCounts(counts)
    } catch (cause) {
      if (load !== dataLoad.current) return
      setError(cause instanceof Error ? cause.message : 'No fue posible cargar los datos locales.')
    }
    setLoading(false)
  }, [session.user.id])

  useEffect(() => {
    let active = true
    let syncing = false
    const refresh = () => { void pendingWrites(session.user.id).then((writes) => {
      if (!active) return
      setPendingCount(writes.length)
      setPendingSignature(writes.map((write) => write.id).join(','))
      const first = writes[0]
      setPendingFile(first && (first.kind === 'file' || first.kind === 'petPhoto')
        ? { id: first.id, name: first.file?.name || String((first.body?.metadata as { original_name?: string } | undefined)?.original_name || 'archivo') }
        : null)
    }).catch(() => {}) }
    const sync = async () => {
      if (syncing) return
      syncing = true
      try {
        const before = await pendingWrites(session.user.id)
        if (before.length) {
          const result = await flushPendingWrites(session.user.id)
          if (active) {
            setPendingCount(result.remaining)
            setPendingError(result.error)
          }
        }
      } catch (cause) {
        if (active) setPendingError(cause instanceof Error ? cause.message : 'No se pudo leer el almacenamiento de este dispositivo.')
      } finally { syncing = false }
    }
    refresh()
    void sync()
    const timer = window.setInterval(() => void sync(), 15000)
    const online = () => void sync()
    const visible = () => { if (document.visibilityState === 'visible') void sync() }
    const synced = () => {
      setSyncEpoch((value) => value + 1)
      void loadData()
      const petId = pendingCreatedPetId.current
      if (petId) void pendingWrites(session.user.id).then((writes) => {
        if (!active || pendingCreatedPetId.current !== petId || writes.some((write) => write.id === petId)) return
        pendingCreatedPetId.current = null
        setView('pets')
        setSearch('')
        setSearchResults(null)
        setSelectedPetId(petId)
        setNotice('Mascota, tutor y vacunas registrados.')
      }).catch(() => {})
    }
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('pending-writes-changed', refresh)
    window.addEventListener('pending-writes-synced', synced)
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('online', online); document.removeEventListener('visibilitychange', visible); window.removeEventListener('pending-writes-changed', refresh); window.removeEventListener('pending-writes-synced', synced) }
  }, [session.user.id, loadData, connectionEpoch])

  useEffect(() => { void loadData() }, [loadData, connectionEpoch])

  useEffect(() => {
    if (loading || !selectedPetId || pets.some((pet) => pet.id === selectedPetId) || searchResults?.some((pet) => pet.id === selectedPetId)) return
    const controller = new AbortController()
    void localData<LocalPet>(`pets/${encodeURIComponent(selectedPetId)}`, { signal: controller.signal }).then((pet) => {
      if (!controller.signal.aborted) setPets((current) => [...current, pet])
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No fue posible cargar la ficha guardada.')
    })
    return () => controller.abort()
  }, [loading, selectedPetId, pets, searchResults])

  useEffect(() => {
    if (view !== 'users' || profile?.role !== 'owner') return
    setUsersError('')
    let cancelled = false
    void localData<Profile[]>('profiles').then((data) => {
        if (cancelled) return
        setProfiles(data)
      }, () => {
        if (!cancelled) {
          setProfiles([])
          setUsersError('No fue posible cargar los usuarios locales.')
        }
      })
    return () => { cancelled = true }
  }, [view, profile?.role, loading])

  useEffect(() => {
    try {
      localStorage.setItem(workspaceStorageKey, JSON.stringify({ view, search, selectedPetId }))
    } catch {
      // La app sigue funcionando aunque el navegador bloquee el almacenamiento local.
    }
  }, [workspaceStorageKey, view, search, selectedPetId])

  useEffect(() => {
    if (profile && profile.role !== 'owner' && view === 'users') setView('dashboard')
  }, [profile, view])

  useEffect(() => {
    const term = search.trim().slice(0, 100)
    if (!term) {
      setSearchResults(null)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const statuses = view === 'inactive-pets' ? ['inactive', 'deceased'] : ['active']
        const results = await Promise.all(statuses.map((status) => localData<LocalPet[]>(`pets?status=${status}&limit=200&search=${encodeURIComponent(term)}`, { signal: controller.signal })))
        setSearchResults(results.flat().sort((a, b) => b.created_at.localeCompare(a.created_at)))
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No fue posible buscar mascotas.')
      }
    }, 250)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [search, view, connectionEpoch])

  const filteredPets = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('es')
    if (term && searchResults) return searchResults
    const petsInView = pets.filter((pet) => view === 'inactive-pets' ? pet.status !== 'active' : pet.status === 'active')
    if (!term) return petsInView.slice(0, 200)
    return petsInView.filter((pet) => [pet.name, pet.species, pet.breed, pet.guardian_name, pet.guardian_phone].some((value) => value?.toLocaleLowerCase('es').includes(term))).slice(0, 200)
  }, [pets, search, searchResults, view])

  const selectedPet = selectedPetId
    ? searchResults?.find((pet) => pet.id === selectedPetId) || pets.find((pet) => pet.id === selectedPetId) || null
    : null

  const openView = (nextView: View) => {
    pendingCreatedPetId.current = null
    setView(nextView)
    setSearch('')
    setSelectedPetId(null)
    setMobileNav(false)
  }

  const todayLabel = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

  function hidePendingNotice() {
    setDismissedPendingSignature(pendingSignature)
    try { localStorage.setItem(pendingDismissKey, pendingSignature) } catch {}
  }

  function showPendingNotice() {
    setDismissedPendingSignature('')
    try { localStorage.removeItem(pendingDismissKey) } catch {}
  }

  async function downloadPendingCopy() {
    if (!pendingFile) return
    const write = (await pendingWrites(session.user.id)).find((entry) => entry.id === pendingFile.id)
    if (!write?.file) return
    const url = URL.createObjectURL(write.file)
    const link = document.createElement('a')
    link.href = url
    link.download = pendingFile.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function removeRejectedFile() {
    if (!pendingFile || !window.confirm(`¿Quitar ${pendingFile.name} de los pendientes de esta iPad? El expediente y los demás archivos se conservarán. Guarda una copia antes si este es el único ejemplar.`)) return
    try {
      await discardPendingFile(session.user.id, pendingFile.id)
      setPendingError('')
      setPendingRecoveryError('')
      void flushPendingWrites(session.user.id).catch(() => {})
    } catch (cause) {
      setPendingRecoveryError(cause instanceof Error ? cause.message : 'No se pudo quitar el archivo pendiente.')
    }
  }

  if (loading && !profile) return <div className="app-loader"><span className="loader" /><p>Cargando espacio de trabajo…</p></div>

  if (!profile || !profile.is_active) {
    return <div className="app-loader"><p className="form-error">{connectionError || error || 'Tu perfil no está disponible o se encuentra desactivado.'}</p>{signOutError && <p className="form-error" role="alert">{signOutError}</p>}{pendingCount > 0 && <p>{pendingCount} cambio{pendingCount === 1 ? '' : 's'} pendiente{pendingCount === 1 ? '' : 's'} permanece{pendingCount === 1 ? '' : 'n'} guardado{pendingCount === 1 ? '' : 's'} en este dispositivo.</p>}<button className="button primary" onClick={() => void loadData()}>Reintentar</button><button className="button secondary" onClick={() => void onSignOut()}>Cerrar sesión</button></div>
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <img src="./logo.jpg" alt="Acción Animal" />
          <div><strong>Acción Animal</strong>{environmentLabel && <span>ENTORNO DE {environmentLabel}</span>}</div>
        </div>
        <nav aria-label="Navegación principal">
          <p className="nav-caption">MENÚ</p>
          {navItems.filter((item) => !item.ownerOnly || profile.role === 'owner').map((item) => {
            const Icon = item.icon
            return (
              <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => openView(item.id)}>
                <Icon size={19} /><span>{item.label}</span>
              </button>
            )
          })}
          <a className="menu-support" href={supportWhatsAppUrl} target="_blank" rel="noreferrer" onClick={() => setMobileNav(false)}><MessageCircle size={19} /><span>Solicitar ayuda</span></a>
        </nav>
        <div className="sidebar-profile">
          <span className="avatar">{initials(profile.display_name)}</span>
          <div><strong>{profile.display_name}</strong><span>{roleLabels[profile.role]}</span></div>
          <button className="icon-button dark" onClick={() => void onSignOut()} aria-label="Cerrar sesión"><LogOut size={18} /></button>
        </div>
      </aside>
      {mobileNav && <button className="nav-scrim" aria-label="Cerrar menú" onClick={() => setMobileNav(false)} />}

      <main className="workspace">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setMobileNav(true)} aria-label="Abrir menú"><Menu /></button>
          <div>
            <p className="eyebrow">{todayLabel}</p>
            <h1>{navItems.find((item) => item.id === view)?.label}</h1>
          </div>
          <div className="topbar-user"><CircleUserRound size={20} /><span>{roleLabels[profile.role]}</span></div>
        </header>

        <div className="content">
          {connectionError && <p className="form-error" role="status">{connectionError}</p>}
          {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
          {error && <div className="alert error"><strong>No se pudo cargar toda la información.</strong><span>{error}</span></div>}
          {notice && <div className="alert success" role="status"><ShieldCheck size={18} /><span>{notice}</span></div>}
          {pendingCount > 0 && pendingSignature !== '' && pendingSignature === dismissedPendingSignature && <button className="button secondary pending-summary" onClick={showPendingNotice}>{pendingCount} pendiente{pendingCount === 1 ? '' : 's'} · Ver detalles</button>}
          {pendingCount > 0 && (pendingSignature === '' || pendingSignature !== dismissedPendingSignature) && <div className="alert pending-alert" role="status">
            <span>{pendingCount} cambio{pendingCount === 1 ? '' : 's'} guardado{pendingCount === 1 ? '' : 's'} en este dispositivo, pendiente{pendingCount === 1 ? '' : 's'} de enviar al PC servidor. Mantén la aplicación abierta cuando vuelva la conexión. {pendingError && `Último intento: ${pendingError}`} {pendingRecoveryError}</span>
            <div className="pending-actions">
              <button className="button secondary" onClick={() => void flushPendingWrites(session.user.id).then((result) => { setPendingCount(result.remaining); setPendingError(result.error) })}>Reintentar ahora</button>
              {pendingError && pendingFile && <>
                <button className="button secondary" onClick={() => void downloadPendingCopy().catch((cause) => setPendingRecoveryError(cause instanceof Error ? cause.message : 'No se pudo descargar la copia.'))}>Descargar {pendingFile.name}</button>
                <button className="button secondary" onClick={() => void removeRejectedFile()}>Quitar archivo pendiente</button>
              </>}
              <button className="button secondary" onClick={hidePendingNotice}>Ocultar aviso</button>
            </div>
          </div>}


          {view === 'dashboard' && (
            <>
              <section className="stat-grid">
                <article className="stat-card"><span className="stat-icon green"><PawPrint /></span><div><strong>{dashboardCounts.activePets}</strong><span>Mascotas activas</span></div></article>
                <article className="stat-card"><span className="stat-icon blue"><ClipboardPlus /></span><div><strong>{dashboardCounts.clinicalRecords}</strong><span>Total de expedientes</span></div></article>
                <article className="stat-card"><span className="stat-icon amber"><PawPrint /></span><div><strong>{dashboardCounts.inactivePets}</strong><span>Mascotas inactivas</span></div></article>
              </section>
              <section className="dashboard-grid">
                <ReceptionCalendar />
                <article className="panel tools-panel">
                  <div className="panel-header"><div><p className="eyebrow">Herramientas</p><h2>Accesos rápidos</h2></div><CalendarDays size={22} aria-hidden="true" /></div>
                  <div className="quick-actions">
                    <button className="quick-action" onClick={() => openView('pets')}><span className="stat-icon green"><Search size={20} /></span><span><strong>Buscar mascota</strong><small>Consulta datos y expedientes clínicos</small></span><ChevronRight size={18} /></button>
                    <button className="quick-action" onClick={() => openView('inactive-pets')}><span className="stat-icon amber"><PawPrint size={20} /></span><span><strong>Decesos</strong><small>Consulta mascotas enviadas a decesos</small></span><ChevronRight size={18} /></button>
                    {profile.role !== 'reception' && <button className="quick-action" onClick={() => setModal('pet')}><span className="stat-icon blue"><Plus size={20} /></span><span><strong>Registrar mascota</strong><small>Crea un expediente nuevo</small></span><ChevronRight size={18} /></button>}
                    {profile.role === 'owner' && <button className="quick-action" onClick={() => openView('users')}><span className="stat-icon amber"><ShieldCheck size={20} /></span><span><strong>Administrar usuarios</strong><small>Gestiona accesos y roles</small></span><ChevronRight size={18} /></button>}
                  </div>
                </article>
              </section>
            </>
          )}

          {(view === 'pets' || view === 'inactive-pets') && (
            <section className="panel page-panel">
              <div className="page-actions"><div><p className="eyebrow">Expedientes</p><h2>{view === 'inactive-pets' ? 'Decesos' : 'Mascotas'}</h2><p className="muted">{view === 'inactive-pets' ? 'Mascotas enviadas a decesos. El estado se puede revertir.' : 'La búsqueda muestra únicamente mascotas activas.'}</p></div>{view === 'pets' && profile.role !== 'reception' && <button className="button primary" onClick={() => setModal('pet')}><Plus size={18} /> Nueva mascota</button>}</div>
              <div className="search-box"><input value={search} maxLength={100} onChange={(event) => { pendingCreatedPetId.current = null; setSearch(event.target.value); setSelectedPetId(null) }} placeholder="Buscar por ID, mascota, especie, raza, tutor o teléfono" /><Search size={19} /></div>
              {selectedPet ? (
                <section className="pet-detail-section" aria-labelledby="selected-pet-title">
                  <header className="pet-detail-header">
                    <button className="button primary" onClick={() => { pendingCreatedPetId.current = null; setSelectedPetId(null) }}><ArrowLeft size={18} /> Volver a resultados</button>
                    <div><p className="eyebrow">Detalle de mascota</p><h3 id="selected-pet-title">{selectedPet.name}</h3></div>
                  </header>
                  <Suspense fallback={<p>Cargando ficha…</p>}><PetDetails key={selectedPet.id} pet={selectedPet} userId={session.user.id} refreshSignal={syncEpoch + connectionEpoch} role={profile.role} professionalName={profile.display_name} onCopyGuardian={() => setModal('pet-copy')} onPetChanged={(updatedPet, movedList = false) => { setPets((current) => current.map((item) => item.id === updatedPet.id ? updatedPet : item)); setSearchResults((current) => current?.map((item) => item.id === updatedPet.id ? updatedPet : item) || null); if (movedList) { setSelectedPetId(null); void loadData() } }} onPetDeleted={() => { setSelectedPetId(null); setSearchResults(null); void loadData() }} onRecordsChanged={() => void localData<{ activePets: number; inactivePets: number; clinicalRecords: number }>('summary').then(setDashboardCounts).catch((cause) => setError(String(cause)))} /></Suspense>
                </section>
              ) : filteredPets.length === 0 ? <EmptyState icon={PawPrint} title="Sin resultados" text={search ? 'Prueba con otro término de búsqueda.' : 'Todavía no hay mascotas registradas.'} /> : (
                <div className="table-wrap responsive-table pet-table-wrap"><table><thead><tr><th>Mascota</th><th>Tutor</th><th>Teléfono</th><th>Especie / raza</th><th>Estado</th><th>Registro</th><th className="actions-column">Acción</th></tr></thead><tbody>{filteredPets.map((pet) => <tr className="clickable-row" key={pet.id} tabIndex={0} onClick={() => { pendingCreatedPetId.current = null; setSelectedPetId(pet.id) }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pendingCreatedPetId.current = null; setSelectedPetId(pet.id) } }}><td data-label="Mascota"><div className="name-cell"><PetAvatar pet={pet} size={17} /><strong>{pet.name}</strong></div></td><td data-label="Tutor">{pet.guardian_name}</td><td data-label="Teléfono">{pet.guardian_phone || '—'}</td><td data-label="Especie / raza">{[pet.species, pet.breed].filter(Boolean).join(' · ') || '—'}</td><td data-label="Estado"><span className={`status ${pet.status}`}>{pet.status === 'active' ? 'Activo' : 'Deceso'}</span></td><td data-label="Registro">{formatDate(pet.created_at)}</td><td className="actions-column"><button className="text-button detail-button" onClick={() => { pendingCreatedPetId.current = null; setSelectedPetId(pet.id) }} aria-label={`Ver detalle de ${pet.name}`}>Abrir ficha</button></td></tr>)}</tbody></table></div>
              )}
            </section>
          )}

          {view === 'users' && profile.role === 'owner' && (
            <section className="panel page-panel">
              <div className="page-actions"><div><p className="eyebrow">Administración</p><h2>Usuarios y roles</h2><p className="muted">Solo el dueño puede crear, desactivar o reactivar accesos.</p></div><button className="button primary" onClick={() => { setNotice(''); setModal('create-user') }}><Plus size={18} /> Crear acceso</button></div>
              {usersError && <div className="alert error" role="alert"><span>{usersError}</span></div>}
              <div className="alert"><ShieldCheck size={18} /><span>Las cuentas pueden tener el rol Veterinario o Recepción. Al desactivarlas, su historial permanece.</span></div>
              <div className="table-wrap responsive-table"><table><thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th>Registro</th><th className="actions-column">Acciones</th></tr></thead><tbody>{profiles.map((user) => <tr key={user.id}><td data-label="Usuario"><div className="name-cell"><span className="avatar table-avatar">{initials(user.display_name)}</span><strong>{user.display_name}</strong></div></td><td data-label="Rol">{roleLabels[user.role]}</td><td data-label="Estado"><span className={`status ${user.is_active ? 'active' : 'inactive'}`}>{user.is_active ? 'Activo' : 'Inactivo'}</span></td><td data-label="Registro">{formatDate(user.created_at)}</td><td className="actions-column" data-label="Acciones">{user.role === 'owner' ? <span className="muted">Protegido</span> : user.is_active ? <button className="icon-button danger-icon" onClick={() => { setNotice(''); setUserToDelete(user) }} aria-label={`Desactivar a ${user.display_name}`} title="Desactivar usuario"><Trash2 size={17} /></button> : <button className="text-button" onClick={() => { setNotice(''); setUserToReactivate(user) }}>Reactivar acceso</button>}</td></tr>)}</tbody></table></div>
            </section>
          )}
        </div>
      </main>

      {(modal === 'pet' || (modal === 'pet-copy' && selectedPet)) && <Modal title="Registrar mascota" onClose={() => setModal(null)}><PetForm userId={session.user.id} guardian={modal === 'pet-copy' ? selectedPet || undefined : undefined} onClose={() => setModal(null)} onQueued={(petId) => { pendingCreatedPetId.current = petId }} /></Modal>}
      {modal === 'create-user' && <Modal title="Crear acceso" onClose={() => setModal(null)}><CreateUserForm onClose={() => setModal(null)} onCreated={async () => { await loadData(); setNotice('Acceso creado y validado. La persona ya puede iniciar sesión con el correo y la contraseña definidos.') }} /></Modal>}
      {userToDelete && <Modal title="Desactivar usuario" onClose={() => setUserToDelete(null)}><DeleteUserForm user={userToDelete} onClose={() => setUserToDelete(null)} onDeleted={async () => { await loadData(); setProfiles(await localData<Profile[]>('profiles')); setNotice('Usuario desactivado. Sus acciones, expedientes y archivos se conservaron.') }} /></Modal>}
      {userToReactivate && <Modal title="Reactivar usuario" onClose={() => setUserToReactivate(null)}><ReactivateUserForm user={userToReactivate} onClose={() => setUserToReactivate(null)} onReactivated={async () => { await loadData(); setProfiles(await localData<Profile[]>('profiles')); setNotice('Usuario reactivado. Ya puede iniciar sesión con las nuevas credenciales.') }} /></Modal>}
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState<LocalUser | null>(null)
  const [ready, setReady] = useState(false)
  const [localError, setLocalError] = useState('')
  const [signOutError, setSignOutError] = useState('')
  const [connectionEpoch, setConnectionEpoch] = useState(0)
  const lastCheck = useRef<{ serverInstance?: string; failed: boolean }>({ failed: false })
  const sessionRequest = useRef<AbortController | null>(null)
  const signingOut = useRef(false)
  const shouldCheck = !ready || Boolean(user || localError)

  const checkSession = useCallback(async () => {
    if (sessionRequest.current || signingOut.current) return
    const request = new AbortController()
    sessionRequest.current = request
    const timer = window.setTimeout(() => request.abort(), 5000)
    try {
      const { user: sessionUser, serverInstance } = await getLocalSession(request.signal)
      if (sessionRequest.current !== request) return
      const previous = lastCheck.current
      lastCheck.current = { serverInstance, failed: false }
      if (sessionUser && (previous.failed || (previous.serverInstance && previous.serverInstance !== serverInstance))) {
        setConnectionEpoch((current) => current + 1)
      }
      setUser((current) => current?.id === sessionUser?.id && current?.email === sessionUser?.email ? current : sessionUser)
      setLocalError('')
    } catch {
      if (sessionRequest.current !== request) return
      lastCheck.current.failed = true
      setLocalError('Sin conexión con el servidor local. Se reintentará automáticamente.')
    } finally {
      window.clearTimeout(timer)
      if (sessionRequest.current === request) {
        sessionRequest.current = null
        setReady(true)
      }
    }
  }, [])

  useEffect(() => {
    if (!shouldCheck) return
    const check = () => { void checkSession() }
    const visible = () => { if (document.visibilityState === 'visible') check() }
    check()
    const timer = window.setInterval(check, 15000)
    window.addEventListener('online', check)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', check)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', visible)
      sessionRequest.current?.abort()
      sessionRequest.current = null
    }
  }, [checkSession, shouldCheck])

  const signOut = useCallback(async () => {
    if (signingOut.current) return
    signingOut.current = true
    sessionRequest.current?.abort()
    sessionRequest.current = null
    setSignOutError('')
    const request = new AbortController()
    const timer = window.setTimeout(() => request.abort(), 5000)
    try {
      await clearLocalSession(request.signal)
      setUser(null)
      setLocalError('')
    } catch {
      setSignOutError('No se pudo confirmar el cierre de sesión. Inténtalo de nuevo cuando el servidor responda.')
    } finally {
      window.clearTimeout(timer)
      signingOut.current = false
    }
  }, [])

  if (!ready) return <div className="app-loader"><span className="loader" /><p>Preparando acceso seguro…</p></div>
  if (user) return <Workspace key={user.id} session={{ user }} connectionEpoch={connectionEpoch} connectionError={localError} signOutError={signOutError} onSignOut={signOut} />
  if (localError) {
    return (
      <div className="app-loader local-error">
        <p className="form-error"><strong>El almacenamiento local no está disponible.</strong><br />{localError}</p>
        <p>Comprueba que abriste la aplicación desde la PC servidor o desde su dirección de red.</p>
        <div className="local-error-actions">
          <button className="button primary" onClick={() => void checkSession()}>Reintentar</button>
          <button className="button secondary" onClick={() => void signOut()}>Cerrar sesión</button>
        </div>
        {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
      </div>
    )
  }
  return <Login onLogin={setUser} />
}
