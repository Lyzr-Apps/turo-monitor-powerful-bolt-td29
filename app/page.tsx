'use client'

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import type { AIAgentResponse } from '@/lib/aiAgent'
import { listSchedules, getSchedule, getScheduleLogs, pauseSchedule, resumeSchedule, cronToHuman, useScheduler } from '@/lib/scheduler'
import type { Schedule, ExecutionLog } from '@/lib/scheduler'
import { FiHome, FiClock, FiSettings, FiBell, FiMail, FiMessageSquare, FiCalendar, FiCheckCircle, FiXCircle, FiAlertTriangle, FiSearch, FiFilter, FiRefreshCw, FiChevronDown, FiChevronRight, FiStar, FiDollarSign, FiTruck, FiPlay, FiPause, FiActivity } from 'react-icons/fi'

// ─── Agent IDs ────────────────────────────────────────────────────────────────
const MANAGER_AGENT_ID = '6997d2b482553f2b07a0dc5c'
const EVENT_MONITOR_AGENT_ID = '6997d283d5fa166f31128674'
const EMAIL_AGENT_ID = '6997d29eec13e822226889b3'
const SLACK_AGENT_ID = '6997d29fd5fa166f31128676'
const SCHEDULE_ID = '6997d2b9399dfadeac37c255'

// ─── Theme ────────────────────────────────────────────────────────────────────
const THEME_VARS: React.CSSProperties = {
  '--background': '0 0% 100%',
  '--foreground': '222 47% 11%',
  '--card': '0 0% 98%',
  '--primary': '222 47% 11%',
  '--primary-foreground': '210 40% 98%',
  '--secondary': '210 40% 96%',
  '--accent': '210 40% 92%',
  '--muted': '210 40% 94%',
  '--muted-foreground': '215 16% 47%',
  '--border': '214 32% 91%',
  '--destructive': '0 84% 60%',
  '--sidebar-bg': '210 40% 97%',
  '--radius': '0.875rem',
} as React.CSSProperties

// ─── TypeScript interfaces ────────────────────────────────────────────────────
interface SweepSummary {
  total_events: number
  events_by_type: {
    booking_request: number
    booking_confirmed: number
    booking_cancelled: number
    guest_message: number
    check_in: number
    check_out: number
    review: number
    trip_modification: number
    payment_update: number
  }
  notifications_sent: {
    email_count: number
    slack_count: number
  }
  sweep_timestamp: string
  status: string
}

interface EventDetail {
  guest_name: string
  vehicle: string
  amount: string
  action_required: string
}

interface TuroEvent {
  event_type: string
  priority: string
  summary: string
  timestamp: string
  details: EventDetail
}

interface NotificationRecord {
  id: string
  event_type: string
  priority: string
  summary: string
  timestamp: string
  details: EventDetail
  channels: { email: boolean; slack: boolean }
  sweep_id: string
}

interface AppSettings {
  email: string
  slackChannel: string
  notifications: {
    booking_request: boolean
    booking_confirmed: boolean
    booking_cancelled: boolean
    guest_message: boolean
    check_in: boolean
    check_out: boolean
    review: boolean
    trip_modification: boolean
    payment_update: boolean
  }
}

// ─── Sample Data ──────────────────────────────────────────────────────────────
const SAMPLE_NOTIFICATIONS: NotificationRecord[] = [
  {
    id: 'sample-1',
    event_type: 'booking_request',
    priority: 'urgent',
    summary: 'New booking request from John Doe for Tesla Model 3',
    timestamp: '2026-02-20T03:15:00Z',
    details: { guest_name: 'John Doe', vehicle: 'Tesla Model 3 - 2024', amount: '$245.00', action_required: 'Review and approve booking within 4 hours' },
    channels: { email: true, slack: true },
    sweep_id: 'sample-sweep-1',
  },
  {
    id: 'sample-2',
    event_type: 'booking_confirmed',
    priority: 'standard',
    summary: 'Booking confirmed: Sarah Lee - BMW X5 (Feb 22-25)',
    timestamp: '2026-02-20T02:30:00Z',
    details: { guest_name: 'Sarah Lee', vehicle: 'BMW X5 - 2025', amount: '$420.00', action_required: 'Prepare vehicle for pickup on Feb 22' },
    channels: { email: true, slack: true },
    sweep_id: 'sample-sweep-1',
  },
  {
    id: 'sample-3',
    event_type: 'guest_message',
    priority: 'urgent',
    summary: 'New message from Mike Chen regarding pickup location',
    timestamp: '2026-02-20T01:45:00Z',
    details: { guest_name: 'Mike Chen', vehicle: 'Honda Civic - 2023', amount: '$180.00', action_required: 'Reply to guest message' },
    channels: { email: true, slack: true },
    sweep_id: 'sample-sweep-1',
  },
  {
    id: 'sample-4',
    event_type: 'review',
    priority: 'informational',
    summary: 'New 5-star review from Emily Watson for Toyota Camry',
    timestamp: '2026-02-19T22:10:00Z',
    details: { guest_name: 'Emily Watson', vehicle: 'Toyota Camry - 2024', amount: '$310.00', action_required: 'Consider responding to review' },
    channels: { email: true, slack: false },
    sweep_id: 'sample-sweep-2',
  },
  {
    id: 'sample-5',
    event_type: 'payment_update',
    priority: 'standard',
    summary: 'Payment of $245.00 received for trip #TR-4829',
    timestamp: '2026-02-19T20:05:00Z',
    details: { guest_name: 'John Doe', vehicle: 'Tesla Model 3 - 2024', amount: '$245.00', action_required: 'None' },
    channels: { email: true, slack: true },
    sweep_id: 'sample-sweep-2',
  },
]

const SAMPLE_SWEEP: SweepSummary = {
  total_events: 5,
  events_by_type: {
    booking_request: 1, booking_confirmed: 1, booking_cancelled: 0,
    guest_message: 1, check_in: 0, check_out: 0,
    review: 1, trip_modification: 0, payment_update: 1,
  },
  notifications_sent: { email_count: 5, slack_count: 4 },
  sweep_timestamp: '2026-02-20T03:19:21Z',
  status: 'completed',
}

// ─── Utility helpers ──────────────────────────────────────────────────────────
function safeParseResult(raw: unknown): Record<string, unknown> {
  if (!raw) return {}
  if (typeof raw === 'string') {
    try { return JSON.parse(raw) } catch { return {} }
  }
  if (typeof raw === 'object') return raw as Record<string, unknown>
  return {}
}

function formatTimestamp(ts: string | undefined | null): string {
  if (!ts) return '--'
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
  } catch {
    return ts
  }
}

function formatDateFull(ts: string | undefined | null): string {
  if (!ts) return '--'
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return d.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })
  } catch {
    return ts
  }
}

function generateId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15)
}

const EVENT_TYPE_LABELS: Record<string, string> = {
  booking_request: 'Booking Request',
  booking_confirmed: 'Booking Confirmed',
  booking_cancelled: 'Booking Cancelled',
  guest_message: 'Guest Message',
  check_in: 'Check-in',
  check_out: 'Check-out',
  review: 'Review',
  trip_modification: 'Trip Modification',
  payment_update: 'Payment Update',
}

const EVENT_TYPE_ICONS: Record<string, React.ReactNode> = {
  booking_request: <FiCalendar className="w-4 h-4" />,
  booking_confirmed: <FiCheckCircle className="w-4 h-4" />,
  booking_cancelled: <FiXCircle className="w-4 h-4" />,
  guest_message: <FiMessageSquare className="w-4 h-4" />,
  check_in: <FiTruck className="w-4 h-4" />,
  check_out: <FiTruck className="w-4 h-4" />,
  review: <FiStar className="w-4 h-4" />,
  trip_modification: <FiAlertTriangle className="w-4 h-4" />,
  payment_update: <FiDollarSign className="w-4 h-4" />,
}

function priorityColor(priority: string | undefined): string {
  switch (priority) {
    case 'urgent': return 'bg-red-100 text-red-700 border-red-200'
    case 'standard': return 'bg-amber-100 text-amber-700 border-amber-200'
    case 'informational': return 'bg-blue-100 text-blue-700 border-blue-200'
    default: return 'bg-gray-100 text-gray-600 border-gray-200'
  }
}

function priorityDot(priority: string | undefined): string {
  switch (priority) {
    case 'urgent': return 'bg-red-500'
    case 'standard': return 'bg-amber-500'
    case 'informational': return 'bg-blue-500'
    default: return 'bg-gray-400'
  }
}

// ─── Markdown renderer ───────────────────────────────────────────────────────
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">{part}</strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ─── localStorage helpers ─────────────────────────────────────────────────────
const STORAGE_KEY_NOTIFICATIONS = 'turo_notifications'
const STORAGE_KEY_SETTINGS = 'turo_settings'
const STORAGE_KEY_STATS = 'turo_stats'

function loadFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const val = localStorage.getItem(key)
    if (!val) return fallback
    return JSON.parse(val) as T
  } catch {
    return fallback
  }
}

function saveToStorage(key: string, data: unknown): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(data))
  } catch { /* ignore quota errors */ }
}

const DEFAULT_SETTINGS: AppSettings = {
  email: 'owner@example.com',
  slackChannel: '#turo-notifications',
  notifications: {
    booking_request: true,
    booking_confirmed: true,
    booking_cancelled: true,
    guest_message: true,
    check_in: true,
    check_out: true,
    review: true,
    trip_modification: true,
    payment_update: true,
  },
}

// ─── ErrorBoundary ────────────────────────────────────────────────────────────
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(0 0% 100%)', color: 'hsl(222 47% 11%)' }}>
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-sm mb-4" style={{ color: 'hsl(215 16% 47%)' }}>{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 rounded-lg text-sm font-medium"
              style={{ background: 'hsl(222 47% 11%)', color: 'hsl(210 40% 98%)' }}
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatusDot({ active }: { active: boolean }) {
  return (
    <span className={`inline-block w-2 h-2 rounded-full ${active ? 'bg-emerald-500' : 'bg-gray-300'}`} />
  )
}

function StatCard({ label, value, icon, accent }: { label: string; value: string | number; icon: React.ReactNode; accent?: string }) {
  return (
    <div className="rounded-xl border p-4 flex items-start gap-3" style={{ background: 'hsla(0,0%,98%,0.75)', backdropFilter: 'blur(16px)', borderColor: 'hsl(214 32% 91%)' }}>
      <div className={`p-2 rounded-lg ${accent ?? 'bg-slate-100'}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-semibold tracking-tight" style={{ color: 'hsl(222 47% 11%)', letterSpacing: '-0.01em' }}>{value}</p>
        <p className="text-xs font-medium" style={{ color: 'hsl(215 16% 47%)' }}>{label}</p>
      </div>
    </div>
  )
}

function EventTypeChip({ type, active, onClick }: { type: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all duration-200 ${active ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'}`}
    >
      {EVENT_TYPE_ICONS[type] ?? <FiBell className="w-3.5 h-3.5" />}
      {EVENT_TYPE_LABELS[type] ?? type}
    </button>
  )
}

function NotificationCard({ notification, expanded, onToggle }: { notification: NotificationRecord; expanded: boolean; onToggle: () => void }) {
  return (
    <div className="rounded-xl border transition-all duration-200 hover:shadow-md" style={{ background: 'hsla(0,0%,98%,0.75)', backdropFilter: 'blur(16px)', borderColor: 'hsl(214 32% 91%)' }}>
      <button onClick={onToggle} className="w-full text-left p-4 flex items-start gap-3">
        <div className="mt-1 flex-shrink-0">
          <span className={`inline-block w-2.5 h-2.5 rounded-full ${priorityDot(notification.priority)}`} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${priorityColor(notification.priority)}`}>
              {EVENT_TYPE_ICONS[notification.event_type] ?? <FiBell className="w-3 h-3" />}
              {EVENT_TYPE_LABELS[notification.event_type] ?? notification.event_type}
            </span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${priorityColor(notification.priority)}`}>
              {notification.priority ?? 'unknown'}
            </span>
          </div>
          <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)', lineHeight: '1.55' }}>{notification.summary ?? ''}</p>
          <div className="flex items-center gap-3 mt-1.5">
            <span className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>{formatTimestamp(notification.timestamp)}</span>
            <span className="flex items-center gap-1">
              {notification.channels?.email && <FiMail className="w-3.5 h-3.5 text-slate-400" />}
              {notification.channels?.slack && <FiMessageSquare className="w-3.5 h-3.5 text-slate-400" />}
            </span>
          </div>
        </div>
        <div className="flex-shrink-0 mt-1">
          {expanded ? <FiChevronDown className="w-4 h-4 text-slate-400" /> : <FiChevronRight className="w-4 h-4 text-slate-400" />}
        </div>
      </button>
      {expanded && (
        <div className="px-4 pb-4 pl-10 border-t" style={{ borderColor: 'hsl(214 32% 91%)' }}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <div>
              <p className="text-xs font-medium mb-0.5" style={{ color: 'hsl(215 16% 47%)' }}>Guest</p>
              <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{notification.details?.guest_name || '--'}</p>
            </div>
            <div>
              <p className="text-xs font-medium mb-0.5" style={{ color: 'hsl(215 16% 47%)' }}>Vehicle</p>
              <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{notification.details?.vehicle || '--'}</p>
            </div>
            <div>
              <p className="text-xs font-medium mb-0.5" style={{ color: 'hsl(215 16% 47%)' }}>Amount</p>
              <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{notification.details?.amount || '--'}</p>
            </div>
            <div>
              <p className="text-xs font-medium mb-0.5" style={{ color: 'hsl(215 16% 47%)' }}>Action Required</p>
              <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{notification.details?.action_required || 'None'}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Dashboard Screen ─────────────────────────────────────────────────────────
function DashboardScreen({
  notifications,
  sweep,
  loading,
  onCheckNow,
  sampleMode,
}: {
  notifications: NotificationRecord[]
  sweep: SweepSummary | null
  loading: boolean
  onCheckNow: () => void
  sampleMode: boolean
}) {
  const [activeFilters, setActiveFilters] = useState<string[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const displayNotifications = sampleMode && notifications.length === 0 ? SAMPLE_NOTIFICATIONS : notifications
  const displaySweep = sampleMode && !sweep ? SAMPLE_SWEEP : sweep

  const filteredNotifications = useMemo(() => {
    if (activeFilters.length === 0) return displayNotifications
    return displayNotifications.filter((n) => activeFilters.includes(n.event_type))
  }, [displayNotifications, activeFilters])

  const toggleFilter = (type: string) => {
    setActiveFilters((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    )
  }

  const totalEvents = displaySweep?.total_events ?? 0
  const bookingRequests = (displaySweep?.events_by_type?.booking_request ?? 0) + (displaySweep?.events_by_type?.booking_confirmed ?? 0)
  const messages = displaySweep?.events_by_type?.guest_message ?? 0
  const pendingActions = displayNotifications.filter((n) => n.priority === 'urgent').length
  const emailsSent = displaySweep?.notifications_sent?.email_count ?? 0
  const slackPosts = displaySweep?.notifications_sent?.slack_count ?? 0

  const eventTypes = Object.keys(EVENT_TYPE_LABELS)

  return (
    <div className="space-y-6">
      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Total Events" value={totalEvents} icon={<FiActivity className="w-5 h-5 text-indigo-600" />} accent="bg-indigo-50" />
        <StatCard label="Bookings" value={bookingRequests} icon={<FiCalendar className="w-5 h-5 text-emerald-600" />} accent="bg-emerald-50" />
        <StatCard label="Messages" value={messages} icon={<FiMessageSquare className="w-5 h-5 text-blue-600" />} accent="bg-blue-50" />
        <StatCard label="Pending Actions" value={pendingActions} icon={<FiAlertTriangle className="w-5 h-5 text-red-600" />} accent="bg-red-50" />
        <StatCard label="Emails Sent" value={emailsSent} icon={<FiMail className="w-5 h-5 text-amber-600" />} accent="bg-amber-50" />
        <StatCard label="Slack Posts" value={slackPosts} icon={<FiMessageSquare className="w-5 h-5 text-purple-600" />} accent="bg-purple-50" />
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <FiFilter className="w-4 h-4 text-slate-400 flex-shrink-0" />
        {eventTypes.map((type) => (
          <EventTypeChip key={type} type={type} active={activeFilters.includes(type)} onClick={() => toggleFilter(type)} />
        ))}
        {activeFilters.length > 0 && (
          <button onClick={() => setActiveFilters([])} className="text-xs text-slate-500 hover:text-slate-700 underline ml-1">
            Clear
          </button>
        )}
      </div>

      {/* Notification feed */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold" style={{ color: 'hsl(222 47% 11%)', letterSpacing: '-0.01em' }}>
            Recent Notifications
          </h2>
          <button
            onClick={onCheckNow}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 disabled:opacity-60"
            style={{ background: 'hsl(222 47% 11%)', color: 'hsl(210 40% 98%)' }}
          >
            {loading ? (
              <FiRefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <FiRefreshCw className="w-4 h-4" />
            )}
            {loading ? 'Checking...' : 'Check Now'}
          </button>
        </div>
        {filteredNotifications.length === 0 ? (
          <div className="rounded-xl border p-12 text-center" style={{ background: 'hsla(0,0%,98%,0.75)', borderColor: 'hsl(214 32% 91%)' }}>
            <FiBell className="w-10 h-10 mx-auto mb-3 text-slate-300" />
            <p className="text-sm font-medium" style={{ color: 'hsl(215 16% 47%)' }}>
              {loading ? 'Fetching new events...' : 'No notifications yet. Click "Check Now" to fetch events from Turo.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredNotifications.map((n) => (
              <NotificationCard
                key={n.id}
                notification={n}
                expanded={expandedId === n.id}
                onToggle={() => setExpandedId(expandedId === n.id ? null : n.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── History Screen ───────────────────────────────────────────────────────────
function HistoryScreen({
  notifications,
  sampleMode,
}: {
  notifications: NotificationRecord[]
  sampleMode: boolean
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<string[]>([])
  const [priorityFilter, setPriorityFilter] = useState<string>('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [showTypeDropdown, setShowTypeDropdown] = useState(false)
  const [page, setPage] = useState(0)
  const pageSize = 10

  const displayNotifications = sampleMode && notifications.length === 0 ? SAMPLE_NOTIFICATIONS : notifications

  const filtered = useMemo(() => {
    let items = [...displayNotifications]
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      items = items.filter(
        (n) =>
          (n.summary ?? '').toLowerCase().includes(q) ||
          (n.details?.guest_name ?? '').toLowerCase().includes(q) ||
          (n.details?.vehicle ?? '').toLowerCase().includes(q)
      )
    }
    if (typeFilter.length > 0) {
      items = items.filter((n) => typeFilter.includes(n.event_type))
    }
    if (priorityFilter) {
      items = items.filter((n) => n.priority === priorityFilter)
    }
    return items
  }, [displayNotifications, searchQuery, typeFilter, priorityFilter])

  const paginated = filtered.slice(page * pageSize, (page + 1) * pageSize)
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))

  const eventTypes = Object.keys(EVENT_TYPE_LABELS)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowTypeDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold mb-1" style={{ color: 'hsl(222 47% 11%)', letterSpacing: '-0.01em' }}>Notification History</h2>
        <p className="text-sm" style={{ color: 'hsl(215 16% 47%)' }}>Full searchable archive of all past notifications</p>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search notifications..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setPage(0) }}
            className="w-full pl-9 pr-4 py-2 rounded-lg border text-sm outline-none transition-colors focus:ring-2 focus:ring-slate-300"
            style={{ borderColor: 'hsl(214 32% 91%)', background: 'white', color: 'hsl(222 47% 11%)' }}
          />
        </div>

        {/* Event type multi-select */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setShowTypeDropdown(!showTypeDropdown)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm font-medium"
            style={{ borderColor: 'hsl(214 32% 91%)', color: 'hsl(222 47% 11%)', background: 'white' }}
          >
            <FiFilter className="w-3.5 h-3.5" />
            Event Type {typeFilter.length > 0 && `(${typeFilter.length})`}
            <FiChevronDown className="w-3.5 h-3.5" />
          </button>
          {showTypeDropdown && (
            <div className="absolute top-full left-0 mt-1 z-30 w-56 rounded-lg border shadow-lg py-1" style={{ background: 'white', borderColor: 'hsl(214 32% 91%)' }}>
              {eventTypes.map((type) => (
                <label key={type} className="flex items-center gap-2 px-3 py-1.5 hover:bg-slate-50 cursor-pointer text-sm" style={{ color: 'hsl(222 47% 11%)' }}>
                  <input
                    type="checkbox"
                    checked={typeFilter.includes(type)}
                    onChange={() => {
                      setTypeFilter((prev) =>
                        prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
                      )
                      setPage(0)
                    }}
                    className="rounded"
                  />
                  {EVENT_TYPE_LABELS[type]}
                </label>
              ))}
              <div className="border-t mt-1 pt-1" style={{ borderColor: 'hsl(214 32% 91%)' }}>
                <button onClick={() => { setTypeFilter([]); setPage(0) }} className="w-full text-left px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-50">
                  Clear all
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Priority filter */}
        <select
          value={priorityFilter}
          onChange={(e) => { setPriorityFilter(e.target.value); setPage(0) }}
          className="px-3 py-2 rounded-lg border text-sm outline-none"
          style={{ borderColor: 'hsl(214 32% 91%)', background: 'white', color: 'hsl(222 47% 11%)' }}
        >
          <option value="">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="standard">Standard</option>
          <option value="informational">Informational</option>
        </select>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border p-12 text-center" style={{ background: 'hsla(0,0%,98%,0.75)', borderColor: 'hsl(214 32% 91%)' }}>
          <FiSearch className="w-10 h-10 mx-auto mb-3 text-slate-300" />
          <p className="text-sm font-medium" style={{ color: 'hsl(215 16% 47%)' }}>No notifications match your filters</p>
        </div>
      ) : (
        <div className="space-y-2">
          {paginated.map((n) => (
            <div key={n.id} className="rounded-xl border transition-all duration-200 hover:shadow-sm" style={{ background: 'hsla(0,0%,98%,0.75)', borderColor: 'hsl(214 32% 91%)' }}>
              <button onClick={() => setExpandedId(expandedId === n.id ? null : n.id)} className="w-full text-left p-3 flex items-center gap-3">
                <span className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${priorityDot(n.priority)}`} />
                <span className="text-xs flex-shrink-0 w-40" style={{ color: 'hsl(215 16% 47%)' }}>{formatDateFull(n.timestamp)}</span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border flex-shrink-0 ${priorityColor(n.priority)}`}>
                  {EVENT_TYPE_ICONS[n.event_type] ?? <FiBell className="w-3 h-3" />}
                  <span className="hidden sm:inline">{EVENT_TYPE_LABELS[n.event_type] ?? n.event_type}</span>
                </span>
                <span className="flex-1 text-sm truncate" style={{ color: 'hsl(222 47% 11%)' }}>{n.summary}</span>
                <span className="flex items-center gap-1 flex-shrink-0">
                  {n.channels?.email && <FiMail className="w-3.5 h-3.5 text-slate-400" />}
                  {n.channels?.slack && <FiMessageSquare className="w-3.5 h-3.5 text-slate-400" />}
                </span>
                {expandedId === n.id ? <FiChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0" /> : <FiChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />}
              </button>
              {expandedId === n.id && (
                <div className="px-4 pb-3 border-t" style={{ borderColor: 'hsl(214 32% 91%)' }}>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
                    <div>
                      <p className="text-xs font-medium" style={{ color: 'hsl(215 16% 47%)' }}>Guest</p>
                      <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{n.details?.guest_name || '--'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium" style={{ color: 'hsl(215 16% 47%)' }}>Vehicle</p>
                      <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{n.details?.vehicle || '--'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium" style={{ color: 'hsl(215 16% 47%)' }}>Amount</p>
                      <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{n.details?.amount || '--'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium" style={{ color: 'hsl(215 16% 47%)' }}>Action Required</p>
                      <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{n.details?.action_required || 'None'}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-4">
                    <p className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>Priority: <span className="font-medium capitalize">{n.priority}</span></p>
                    <p className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>Channels: {n.channels?.email ? 'Email' : ''}{n.channels?.email && n.channels?.slack ? ', ' : ''}{n.channels?.slack ? 'Slack' : ''}</p>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>
            Showing {page * pageSize + 1}-{Math.min((page + 1) * pageSize, filtered.length)} of {filtered.length}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(Math.max(0, page - 1))}
              disabled={page === 0}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium disabled:opacity-40"
              style={{ borderColor: 'hsl(214 32% 91%)', color: 'hsl(222 47% 11%)' }}
            >
              Previous
            </button>
            <span className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>{page + 1} / {totalPages}</span>
            <button
              onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
              disabled={page >= totalPages - 1}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium disabled:opacity-40"
              style={{ borderColor: 'hsl(214 32% 91%)', color: 'hsl(222 47% 11%)' }}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Settings Screen ──────────────────────────────────────────────────────────
function SettingsScreen({
  settings,
  setSettings,
  onSave,
}: {
  settings: AppSettings
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>
  onSave: () => void
}) {
  const [scheduleData, setScheduleData] = useState<Schedule | null>(null)
  const [scheduleLoading, setScheduleLoading] = useState(false)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [logs, setLogs] = useState<ExecutionLog[]>([])
  const [logsLoading, setLogsLoading] = useState(false)
  const [toggleLoading, setToggleLoading] = useState(false)
  const [saved, setSaved] = useState(false)

  const loadScheduleData = useCallback(async () => {
    setScheduleLoading(true)
    setScheduleError(null)
    try {
      const result = await listSchedules({ agentId: MANAGER_AGENT_ID })
      if (result.success && Array.isArray(result.schedules) && result.schedules.length > 0) {
        const found = result.schedules.find((s) => s.id === SCHEDULE_ID) ?? result.schedules[0]
        setScheduleData(found ?? null)
      } else {
        setScheduleError(result.error ?? 'No schedules found')
      }
    } catch {
      setScheduleError('Failed to load schedule')
    }
    setScheduleLoading(false)
  }, [])

  const loadLogs = useCallback(async () => {
    setLogsLoading(true)
    try {
      const result = await getScheduleLogs(SCHEDULE_ID, { limit: 10 })
      if (result.success) {
        setLogs(Array.isArray(result.executions) ? result.executions : [])
      }
    } catch { /* ignore */ }
    setLogsLoading(false)
  }, [])

  useEffect(() => {
    loadScheduleData()
    loadLogs()
  }, [loadScheduleData, loadLogs])

  const handleToggleSchedule = async () => {
    if (!scheduleData) return
    setToggleLoading(true)
    try {
      if (scheduleData.is_active) {
        await pauseSchedule(scheduleData.id)
      } else {
        await resumeSchedule(scheduleData.id)
      }
      await loadScheduleData()
    } catch { /* ignore */ }
    setToggleLoading(false)
  }

  const handleSave = () => {
    onSave()
    setSaved(true)
    const timer = setTimeout(() => setSaved(false), 2000)
    return () => clearTimeout(timer)
  }

  const eventTypeKeys = Object.keys(EVENT_TYPE_LABELS) as (keyof AppSettings['notifications'])[]

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold mb-1" style={{ color: 'hsl(222 47% 11%)', letterSpacing: '-0.01em' }}>Settings</h2>
        <p className="text-sm" style={{ color: 'hsl(215 16% 47%)' }}>Configure notification preferences, channels, and schedules</p>
      </div>

      {/* Connection status */}
      <div className="rounded-xl border p-5" style={{ background: 'hsla(0,0%,98%,0.75)', backdropFilter: 'blur(16px)', borderColor: 'hsl(214 32% 91%)' }}>
        <h3 className="text-sm font-semibold mb-3" style={{ color: 'hsl(222 47% 11%)' }}>Connection Status</h3>
        <div className="flex flex-wrap gap-6">
          <div className="flex items-center gap-2">
            <StatusDot active={true} />
            <FiTruck className="w-4 h-4 text-slate-500" />
            <span className="text-sm" style={{ color: 'hsl(222 47% 11%)' }}>Turo API</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Connected</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusDot active={true} />
            <FiMail className="w-4 h-4 text-slate-500" />
            <span className="text-sm" style={{ color: 'hsl(222 47% 11%)' }}>Gmail</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Connected</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusDot active={true} />
            <FiMessageSquare className="w-4 h-4 text-slate-500" />
            <span className="text-sm" style={{ color: 'hsl(222 47% 11%)' }}>Slack</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Connected</span>
          </div>
        </div>
      </div>

      {/* Notification Preferences */}
      <div className="rounded-xl border p-5" style={{ background: 'hsla(0,0%,98%,0.75)', backdropFilter: 'blur(16px)', borderColor: 'hsl(214 32% 91%)' }}>
        <h3 className="text-sm font-semibold mb-1" style={{ color: 'hsl(222 47% 11%)' }}>Notification Preferences</h3>
        <p className="text-xs mb-4" style={{ color: 'hsl(215 16% 47%)' }}>Choose which event types trigger notifications</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {eventTypeKeys.map((key) => (
            <div key={key} className="flex items-center justify-between p-3 rounded-lg border hover:bg-slate-50 transition-colors" style={{ borderColor: 'hsl(214 32% 91%)' }}>
              <span className="flex items-center gap-2 text-sm" style={{ color: 'hsl(222 47% 11%)' }}>
                {EVENT_TYPE_ICONS[key] ?? <FiBell className="w-4 h-4" />}
                {EVENT_TYPE_LABELS[key] ?? key}
              </span>
              <button
                onClick={() => setSettings((prev) => ({ ...prev, notifications: { ...prev.notifications, [key]: !prev.notifications[key] } }))}
                className={`relative w-10 h-6 rounded-full transition-colors duration-200 cursor-pointer ${settings.notifications[key] ? 'bg-slate-800' : 'bg-slate-300'}`}
                type="button"
                aria-label={`Toggle ${EVENT_TYPE_LABELS[key]}`}
              >
                <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform duration-200 ${settings.notifications[key] ? 'translate-x-5' : 'translate-x-1'}`} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Channel Configuration */}
      <div className="rounded-xl border p-5" style={{ background: 'hsla(0,0%,98%,0.75)', backdropFilter: 'blur(16px)', borderColor: 'hsl(214 32% 91%)' }}>
        <h3 className="text-sm font-semibold mb-3" style={{ color: 'hsl(222 47% 11%)' }}>Channel Configuration</h3>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'hsl(215 16% 47%)' }}>Email Address</label>
            <div className="flex items-center gap-2">
              <FiMail className="w-4 h-4 text-slate-400 flex-shrink-0" />
              <input
                type="email"
                value={settings.email}
                onChange={(e) => setSettings((prev) => ({ ...prev, email: e.target.value }))}
                className="flex-1 px-3 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-slate-300"
                style={{ borderColor: 'hsl(214 32% 91%)', color: 'hsl(222 47% 11%)' }}
                placeholder="owner@example.com"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'hsl(215 16% 47%)' }}>Slack Channel</label>
            <div className="flex items-center gap-2">
              <FiMessageSquare className="w-4 h-4 text-slate-400 flex-shrink-0" />
              <input
                type="text"
                value={settings.slackChannel}
                onChange={(e) => setSettings((prev) => ({ ...prev, slackChannel: e.target.value }))}
                className="flex-1 px-3 py-2 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-slate-300"
                style={{ borderColor: 'hsl(214 32% 91%)', color: 'hsl(222 47% 11%)' }}
                placeholder="#turo-notifications"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Schedule Management */}
      <div className="rounded-xl border p-5" style={{ background: 'hsla(0,0%,98%,0.75)', backdropFilter: 'blur(16px)', borderColor: 'hsl(214 32% 91%)' }}>
        <h3 className="text-sm font-semibold mb-3" style={{ color: 'hsl(222 47% 11%)' }}>Schedule Management</h3>
        {scheduleLoading ? (
          <div className="flex items-center gap-2 py-4">
            <FiRefreshCw className="w-4 h-4 animate-spin text-slate-400" />
            <span className="text-sm" style={{ color: 'hsl(215 16% 47%)' }}>Loading schedule...</span>
          </div>
        ) : scheduleError ? (
          <div className="py-4">
            <p className="text-sm text-red-500 mb-2">{scheduleError}</p>
            <button onClick={loadScheduleData} className="text-xs text-slate-500 underline hover:text-slate-700">Retry</button>
          </div>
        ) : scheduleData ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <p className="text-xs font-medium mb-1" style={{ color: 'hsl(215 16% 47%)' }}>Status</p>
                <div className="flex items-center gap-2">
                  <StatusDot active={scheduleData.is_active} />
                  <span className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{scheduleData.is_active ? 'Active' : 'Paused'}</span>
                </div>
              </div>
              <div>
                <p className="text-xs font-medium mb-1" style={{ color: 'hsl(215 16% 47%)' }}>Frequency</p>
                <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>
                  {scheduleData.cron_expression ? cronToHuman(scheduleData.cron_expression) : '--'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium mb-1" style={{ color: 'hsl(215 16% 47%)' }}>Next Run</p>
                <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>
                  {scheduleData.next_run_time ? formatDateFull(scheduleData.next_run_time) : '--'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <p className="text-xs font-medium mb-1" style={{ color: 'hsl(215 16% 47%)' }}>Last Run</p>
                <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>
                  {scheduleData.last_run_at ? formatDateFull(scheduleData.last_run_at) : 'Never'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium mb-1" style={{ color: 'hsl(215 16% 47%)' }}>Last Run Status</p>
                <div className="flex items-center gap-1.5">
                  {scheduleData.last_run_success === null ? (
                    <span className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>--</span>
                  ) : scheduleData.last_run_success ? (
                    <>
                      <FiCheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="text-sm font-medium text-emerald-600">Success</span>
                    </>
                  ) : (
                    <>
                      <FiXCircle className="w-3.5 h-3.5 text-red-500" />
                      <span className="text-sm font-medium text-red-600">Failed</span>
                    </>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium mb-1" style={{ color: 'hsl(215 16% 47%)' }}>Timezone</p>
                <p className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{scheduleData.timezone ?? 'America/New_York'}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={handleToggleSchedule}
                disabled={toggleLoading}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 disabled:opacity-60 ${scheduleData.is_active ? 'bg-amber-100 text-amber-700 hover:bg-amber-200' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'}`}
                type="button"
              >
                {toggleLoading ? (
                  <FiRefreshCw className="w-4 h-4 animate-spin" />
                ) : scheduleData.is_active ? (
                  <FiPause className="w-4 h-4" />
                ) : (
                  <FiPlay className="w-4 h-4" />
                )}
                {scheduleData.is_active ? 'Pause Schedule' : 'Resume Schedule'}
              </button>
              <button
                onClick={() => { loadScheduleData(); loadLogs() }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm font-medium hover:bg-slate-50 transition-colors"
                style={{ borderColor: 'hsl(214 32% 91%)', color: 'hsl(222 47% 11%)' }}
                type="button"
              >
                <FiRefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm py-4" style={{ color: 'hsl(215 16% 47%)' }}>No schedule data available</p>
        )}

        {/* Run History */}
        <div className="mt-5 pt-4 border-t" style={{ borderColor: 'hsl(214 32% 91%)' }}>
          <h4 className="text-sm font-semibold mb-3" style={{ color: 'hsl(222 47% 11%)' }}>Run History</h4>
          {logsLoading ? (
            <div className="flex items-center gap-2 py-3">
              <FiRefreshCw className="w-4 h-4 animate-spin text-slate-400" />
              <span className="text-sm" style={{ color: 'hsl(215 16% 47%)' }}>Loading logs...</span>
            </div>
          ) : logs.length === 0 ? (
            <p className="text-sm py-3" style={{ color: 'hsl(215 16% 47%)' }}>No execution history yet</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {logs.map((log) => (
                <div key={log.id} className="flex items-center gap-3 p-2.5 rounded-lg border" style={{ borderColor: 'hsl(214 32% 91%)' }}>
                  {log.success ? (
                    <FiCheckCircle className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                  ) : (
                    <FiXCircle className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />
                  )}
                  <span className="text-xs flex-shrink-0 w-44" style={{ color: 'hsl(215 16% 47%)' }}>{formatDateFull(log.executed_at)}</span>
                  <span className={`text-xs font-medium flex-shrink-0 ${log.success ? 'text-emerald-600' : 'text-red-600'}`}>
                    {log.success ? 'Success' : 'Failed'}
                  </span>
                  <span className="text-xs flex-1 truncate" style={{ color: 'hsl(215 16% 47%)' }}>
                    Attempt {log.attempt}/{log.max_attempts}
                    {log.error_message ? ` - ${log.error_message}` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Save button */}
      <div className="flex items-center gap-3">
        <button
          onClick={handleSave}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 hover:opacity-90"
          style={{ background: 'hsl(222 47% 11%)', color: 'hsl(210 40% 98%)' }}
          type="button"
        >
          <FiCheckCircle className="w-4 h-4" />
          Save Settings
        </button>
        {saved && (
          <span className="text-sm font-medium text-emerald-600">Settings saved</span>
        )}
      </div>
    </div>
  )
}

// ─── Agent Info Panel ─────────────────────────────────────────────────────────
function AgentInfoPanel({ activeAgentId }: { activeAgentId: string | null }) {
  const agents = [
    { id: MANAGER_AGENT_ID, name: 'Notification Manager', role: 'Orchestrates sweeps' },
    { id: EVENT_MONITOR_AGENT_ID, name: 'Event Monitor', role: 'Fetches Turo events' },
    { id: EMAIL_AGENT_ID, name: 'Email Agent', role: 'Sends Gmail alerts' },
    { id: SLACK_AGENT_ID, name: 'Slack Agent', role: 'Posts to Slack' },
  ]

  return (
    <div className="rounded-xl border p-4" style={{ background: 'hsla(0,0%,98%,0.75)', backdropFilter: 'blur(16px)', borderColor: 'hsl(214 32% 91%)' }}>
      <h3 className="text-xs font-semibold mb-2.5 uppercase tracking-wide" style={{ color: 'hsl(215 16% 47%)' }}>Agents</h3>
      <div className="space-y-2.5">
        {agents.map((agent) => (
          <div key={agent.id} className="flex items-center gap-2">
            <span className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${activeAgentId === agent.id ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
            <div className="min-w-0">
              <p className="text-xs font-medium truncate" style={{ color: 'hsl(222 47% 11%)' }}>{agent.name}</p>
              <p className="text-[11px] truncate" style={{ color: 'hsl(215 16% 47%)' }}>{agent.role}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function Page() {
  const [activeScreen, setActiveScreen] = useState<'dashboard' | 'history' | 'settings'>('dashboard')
  const [sampleMode, setSampleMode] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [lastSweep, setLastSweep] = useState<SweepSummary | null>(null)
  const [notifications, setNotifications] = useState<NotificationRecord[]>([])
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [mounted, setMounted] = useState(false)

  // Load persisted data on mount
  useEffect(() => {
    setMounted(true)
    const storedNotifications = loadFromStorage<NotificationRecord[]>(STORAGE_KEY_NOTIFICATIONS, [])
    const storedSettings = loadFromStorage<AppSettings>(STORAGE_KEY_SETTINGS, DEFAULT_SETTINGS)
    const storedStats = loadFromStorage<SweepSummary | null>(STORAGE_KEY_STATS, null)
    setNotifications(storedNotifications)
    setSettings(storedSettings)
    setLastSweep(storedStats)
  }, [])

  // Persist notifications
  useEffect(() => {
    if (mounted) saveToStorage(STORAGE_KEY_NOTIFICATIONS, notifications)
  }, [notifications, mounted])

  // Persist stats
  useEffect(() => {
    if (mounted && lastSweep) saveToStorage(STORAGE_KEY_STATS, lastSweep)
  }, [lastSweep, mounted])

  const handleSaveSettings = useCallback(() => {
    saveToStorage(STORAGE_KEY_SETTINGS, settings)
  }, [settings])

  const handleCheckNow = useCallback(async () => {
    setLoading(true)
    setError(null)
    setActiveAgentId(MANAGER_AGENT_ID)

    try {
      const result = await callAIAgent(
        'Run the full monitoring sweep — fetch new Turo events from all sources and dispatch email and Slack notifications for any new activity detected.',
        MANAGER_AGENT_ID
      )

      setActiveAgentId(null)

      if (result?.success) {
        const rawResult = result?.response?.result
        const parsedResult = safeParseResult(rawResult)

        // Try to extract sweep_summary
        let sweepRaw = parsedResult?.sweep_summary
        if (typeof sweepRaw === 'string') {
          try { sweepRaw = JSON.parse(sweepRaw) } catch { /* keep as-is */ }
        }

        const sweep = sweepRaw as SweepSummary | undefined

        if (sweep && typeof sweep === 'object' && sweep.total_events !== undefined) {
          setLastSweep(sweep)

          // Generate notification records from sweep_summary events_by_type
          const sweepId = generateId()
          const sweepTs = sweep.sweep_timestamp ?? new Date().toISOString()
          const eventsByType = sweep.events_by_type
          if (eventsByType && typeof eventsByType === 'object') {
            const newNotifications: NotificationRecord[] = []
            const typeEntries = Object.entries(eventsByType)
            for (const [eventType, count] of typeEntries) {
              const eventCount = typeof count === 'number' ? count : 0
              if (eventCount > 0) {
                for (let i = 0; i < eventCount; i++) {
                  newNotifications.push({
                    id: generateId(),
                    event_type: eventType,
                    priority: (eventType === 'booking_request' || eventType === 'guest_message' || eventType === 'booking_cancelled') ? 'urgent' : (eventType === 'review' || eventType === 'payment_update') ? 'informational' : 'standard',
                    summary: `${EVENT_TYPE_LABELS[eventType] ?? eventType} event detected`,
                    timestamp: sweepTs,
                    details: { guest_name: '', vehicle: '', amount: '', action_required: '' },
                    channels: {
                      email: (sweep.notifications_sent?.email_count ?? 0) > 0,
                      slack: (sweep.notifications_sent?.slack_count ?? 0) > 0,
                    },
                    sweep_id: sweepId,
                  })
                }
              }
            }

            if (newNotifications.length > 0) {
              setNotifications((prev) => [...newNotifications, ...prev])
            }
          }
        } else {
          // Fallback: try to extract text or full result as sweep
          const fullResult = parsedResult as unknown as SweepSummary
          if (fullResult && typeof fullResult === 'object' && fullResult.total_events !== undefined) {
            setLastSweep(fullResult)
          }

          // Also try message/text fallback
          const msg = result?.response?.message ?? (parsedResult as Record<string, unknown>)?.text ?? (parsedResult as Record<string, unknown>)?.message
          if (typeof msg === 'string' && msg.length > 0) {
            const fallbackNotification: NotificationRecord = {
              id: generateId(),
              event_type: 'check_in',
              priority: 'informational',
              summary: msg.length > 200 ? msg.substring(0, 200) + '...' : msg,
              timestamp: new Date().toISOString(),
              details: { guest_name: '', vehicle: '', amount: '', action_required: '' },
              channels: { email: false, slack: false },
              sweep_id: generateId(),
            }
            setNotifications((prev) => [fallbackNotification, ...prev])
          }
        }
      } else {
        setError(result?.error ?? result?.response?.message ?? 'Failed to run monitoring sweep')
      }
    } catch {
      setError('Network error. Please try again.')
      setActiveAgentId(null)
    }

    setLoading(false)
  }, [])

  const navItems = [
    { key: 'dashboard' as const, label: 'Dashboard', icon: <FiHome className="w-5 h-5" /> },
    { key: 'history' as const, label: 'History', icon: <FiClock className="w-5 h-5" /> },
    { key: 'settings' as const, label: 'Settings', icon: <FiSettings className="w-5 h-5" /> },
  ]

  return (
    <ErrorBoundary>
      <div style={THEME_VARS} className="min-h-screen font-sans">
        <div className="flex min-h-screen" style={{ background: 'linear-gradient(135deg, hsl(210 20% 97%) 0%, hsl(220 25% 95%) 35%, hsl(200 20% 96%) 70%, hsl(230 15% 97%) 100%)' }}>

          {/* ── Left Sidebar ── */}
          <aside className="w-60 flex-shrink-0 border-r flex flex-col fixed top-0 left-0 h-screen z-20" style={{ background: 'hsl(210 40% 97%)', borderColor: 'hsl(214 32% 91%)' }}>
            <div className="p-5 border-b" style={{ borderColor: 'hsl(214 32% 91%)' }}>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'hsl(222 47% 11%)' }}>
                  <FiBell className="w-4 h-4" style={{ color: 'hsl(210 40% 98%)' }} />
                </div>
                <div>
                  <h1 className="text-sm font-semibold" style={{ color: 'hsl(222 47% 11%)', letterSpacing: '-0.01em' }}>Turo Notifications</h1>
                  <p className="text-[11px]" style={{ color: 'hsl(215 16% 47%)' }}>Vehicle Owner Alerts</p>
                </div>
              </div>
            </div>

            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.key}
                  onClick={() => setActiveScreen(item.key)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${activeScreen === item.key ? 'shadow-sm' : 'hover:bg-white/60'}`}
                  style={activeScreen === item.key ? { background: 'white', color: 'hsl(222 47% 11%)' } : { color: 'hsl(215 16% 47%)' }}
                  type="button"
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </nav>

            {/* Agent Info at bottom */}
            <div className="p-3">
              <AgentInfoPanel activeAgentId={activeAgentId} />
            </div>
          </aside>

          {/* ── Main Content ── */}
          <main className="flex-1 flex flex-col min-w-0 ml-60">
            {/* Top Header */}
            <header className="h-16 flex-shrink-0 border-b flex items-center justify-between px-6 sticky top-0 z-10" style={{ background: 'hsla(0,0%,100%,0.7)', backdropFilter: 'blur(16px)', borderColor: 'hsl(214 32% 91%)' }}>
              <div className="flex items-center gap-4">
                <h2 className="text-base font-semibold" style={{ color: 'hsl(222 47% 11%)', letterSpacing: '-0.01em' }}>
                  {activeScreen === 'dashboard' ? 'Dashboard' : activeScreen === 'history' ? 'Notification History' : 'Settings'}
                </h2>
              </div>
              <div className="flex items-center gap-4">
                {/* Connection indicators */}
                <div className="hidden md:flex items-center gap-3">
                  <div className="flex items-center gap-1.5" title="Turo API">
                    <StatusDot active={true} />
                    <span className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>Turo</span>
                  </div>
                  <div className="flex items-center gap-1.5" title="Gmail">
                    <StatusDot active={true} />
                    <span className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>Gmail</span>
                  </div>
                  <div className="flex items-center gap-1.5" title="Slack">
                    <StatusDot active={true} />
                    <span className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>Slack</span>
                  </div>
                </div>

                {/* Separator */}
                <div className="hidden md:block w-px h-6" style={{ background: 'hsl(214 32% 91%)' }} />

                {/* Sample toggle */}
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium" style={{ color: 'hsl(215 16% 47%)' }}>Sample Data</span>
                  <button
                    onClick={() => setSampleMode(!sampleMode)}
                    className={`relative w-10 h-6 rounded-full transition-colors duration-200 cursor-pointer ${sampleMode ? 'bg-slate-800' : 'bg-slate-300'}`}
                    type="button"
                    aria-label="Toggle sample data"
                  >
                    <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform duration-200 ${sampleMode ? 'translate-x-5' : 'translate-x-1'}`} />
                  </button>
                </div>

                {/* Check Now */}
                <button
                  onClick={handleCheckNow}
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 disabled:opacity-60 hover:opacity-90"
                  style={{ background: 'hsl(222 47% 11%)', color: 'hsl(210 40% 98%)' }}
                  type="button"
                >
                  {loading ? (
                    <FiRefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <FiRefreshCw className="w-4 h-4" />
                  )}
                  Check Now
                </button>
              </div>
            </header>

            {/* Page content */}
            <div className="flex-1 overflow-y-auto p-6">
              {/* Error display */}
              {error && (
                <div className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 flex items-start gap-2">
                  <FiAlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm text-red-700">{error}</p>
                    <button onClick={() => setError(null)} className="text-xs text-red-500 underline mt-1 hover:text-red-700" type="button">Dismiss</button>
                  </div>
                </div>
              )}

              {activeScreen === 'dashboard' && (
                <DashboardScreen
                  notifications={notifications}
                  sweep={lastSweep}
                  loading={loading}
                  onCheckNow={handleCheckNow}
                  sampleMode={sampleMode}
                />
              )}

              {activeScreen === 'history' && (
                <HistoryScreen
                  notifications={notifications}
                  sampleMode={sampleMode}
                />
              )}

              {activeScreen === 'settings' && (
                <SettingsScreen
                  settings={settings}
                  setSettings={setSettings}
                  onSave={handleSaveSettings}
                />
              )}
            </div>
          </main>
        </div>
      </div>
    </ErrorBoundary>
  )
}
