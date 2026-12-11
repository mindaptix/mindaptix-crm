"use client";

import Link from "next/link";
import { EmployeeAiBreakStatus } from "@/features/ai-attendance/components";
import Image from "next/image";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adminManualAttendance, cancelCheckout, checkInAttendance, checkOutAttendance, getCheckoutPendingTasks } from "@/features/dashboard/actions/attendance";
import { reviewRegularizationRequest } from "@/features/dashboard/actions/regularization";
import { TaskCommitmentPopup } from "@/features/tasks/task-commitment-popup";
import { DashboardTable, DashboardTableCell } from "@/shared/ui/dashboard-table";
import type { AttendancePageData, RegularizationEntry } from "@/features/dashboard/types";

type AttendancePanelProps = {
  data: AttendancePageData;
};

const WORK_MODES = [
  { value: "OFFICE", label: "Office", icon: "🏢" },
  { value: "WFH",    label: "WFH",    icon: "🏠" },
  { value: "FIELD",  label: "Field",  icon: "🚗" },
] as const;

type WorkMode = "OFFICE" | "WFH" | "FIELD";

type OfficeLocation = AttendancePageData["officeLocation"];

const OFFICE_LOCATION = {
  label: "Vista Business Tower",
  address: "D270 Phase, 8B, Phase 8B, Industrial Area, Sector 74, Sahibzada Ajit Singh Nagar, Punjab 140307",
  lat: 30.71033,
  lng: 76.690894,
  radiusMeters: 1000,
  geoFenceEnabled: true,
};

const MODE_BADGE: Record<WorkMode, string> = {
  OFFICE: "bg-emerald-100 text-emerald-700 border-emerald-200",
  WFH:    "bg-violet-100  text-violet-700  border-violet-200",
  FIELD:  "bg-amber-100   text-amber-700   border-amber-200",
};

type GeoStatus = "idle" | "loading" | "error";

type BrowserLocation = {
  accuracy: number;
  lat: number;
  lng: number;
};

function haversineDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function validateOfficeLocation(location: BrowserLocation, office: OfficeLocation, action: "check-in" | "check-out") {
  const distance = Math.round(
    haversineDistanceMeters(location.lat, location.lng, office.lat, office.lng),
  );

  if (distance <= office.radiusMeters) {
    return null;
  }

  const actionText = action === "check-in" ? "Attendance" : "Check-out";
  return `${actionText} is allowed only within ${office.radiusMeters} meters of ${office.label}. You are currently ${distance} meters away from the office location.`;
}

async function getBrowserLocation(): Promise<BrowserLocation> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    throw new Error("This browser does not support location access.");
  }

  // Try network-based location first (fast on mobile), then GPS fallback
  const tryGet = (highAccuracy: boolean, timeout: number) =>
    new Promise<GeolocationPosition>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: highAccuracy,
        timeout,
        maximumAge: highAccuracy ? 0 : 30000,
      }),
    );

  let position: GeolocationPosition;
  try {
    // Fast attempt: network/cell tower (works indoors, quick on mobile)
    position = await tryGet(false, 8000);
  } catch {
    // Fallback: GPS (more accurate but slower, mainly for outdoor)
    position = await tryGet(true, 20000);
  }

  return {
    accuracy: position.coords.accuracy,
    lat: position.coords.latitude,
    lng: position.coords.longitude,
  };
}

function getLocationErrorMessage(error: unknown, action: "check-in" | "check-out") {
  const actionText = action === "check-in" ? "attendance" : "check-out";
  const helpText = `Location access is required for office ${actionText}. Turn on GPS/location, allow browser location permission, and try again from your phone or laptop.`;

  if (typeof GeolocationPositionError !== "undefined" && error instanceof GeolocationPositionError) {
    if (error.code === error.PERMISSION_DENIED) {
      return `${helpText} Your browser denied location access.`;
    }
    if (error.code === error.POSITION_UNAVAILABLE) {
      return `${helpText} Your current location could not be detected.`;
    }
    if (error.code === error.TIMEOUT) {
      return `${helpText} Location detection timed out.`;
    }
  }

  if (error instanceof Error && error.message) {
    return `${helpText} (${error.message})`;
  }

  return helpText;
}

function formatWorkedHours(minutes: number): string {
  if (!minutes || minutes <= 0) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function WorkedHoursStrip({ minutes }: { minutes: number }) {
  const REQUIRED = 9 * 60; // 9 hours in minutes
  const completed = minutes >= REQUIRED;
  const pct = Math.min(100, Math.round((minutes / REQUIRED) * 100));
  const label = formatWorkedHours(minutes);
  const remaining = REQUIRED - minutes;

  return (
    <div className="mx-6 mt-3 rounded-xl px-4 py-3"
      style={{
        background: completed ? "rgba(16,185,129,0.12)" : "rgba(245,158,11,0.12)",
        border: completed ? "1px solid rgba(16,185,129,0.25)" : "1px solid rgba(245,158,11,0.25)",
      }}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm">{completed ? "✅" : "⏳"}</span>
          <p className="text-[0.7rem] font-bold" style={{ color: completed ? "#6ee7b7" : "#fcd34d" }}>
            {completed
              ? `${label} worked — Full day complete!`
              : `${label} worked — ${formatWorkedHours(remaining)} remaining`}
          </p>
        </div>
        <span className="text-[0.65rem] font-bold" style={{ color: completed ? "#6ee7b7" : "#fcd34d" }}>
          {pct}%
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.1)" }}>
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${pct}%`,
            background: completed
              ? "linear-gradient(90deg,#10b981,#34d399)"
              : "linear-gradient(90deg,#f59e0b,#fbbf24)",
          }}
        />
      </div>
    </div>
  );
}

function HoursCell({ minutes, status }: { minutes: number; status: string }) {
  if (status === "NOT_MARKED" || status === "PRESENT") {
    if (status === "PRESENT") {
      return (
        <span className="text-[0.65rem] font-semibold text-slate-400">In progress…</span>
      );
    }
    return <span className="text-slate-300 text-sm">—</span>;
  }
  const REQUIRED = 9 * 60;
  const completed = minutes >= REQUIRED;
  const label = formatWorkedHours(minutes);
  return (
    <div>
      <span
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.62rem] font-bold"
        style={
          completed
            ? { background: "rgba(16,185,129,0.1)", color: "#059669", border: "1px solid rgba(16,185,129,0.2)" }
            : { background: "rgba(245,158,11,0.1)", color: "#d97706", border: "1px solid rgba(245,158,11,0.2)" }
        }
      >
        {completed ? "✓" : "⏱"} {label}
      </span>
      {!completed && (
        <p className="mt-0.5 text-[0.6rem] text-slate-400">
          {formatWorkedHours(REQUIRED - minutes)} short
        </p>
      )}
    </div>
  );
}

function AttendanceTimeCell({ datetime, dimmed = false }: { datetime: string; dimmed?: boolean }) {
  if (!datetime || datetime === "Not marked") {
    return <span className="text-sm text-slate-300">—</span>;
  }
  const parts = datetime.split(" · ");
  const datePart = parts[0] ?? datetime;
  const timePart = parts[1] ?? "";

  return (
    <div>
      <p className={`text-sm font-semibold ${dimmed ? "text-slate-500" : "text-slate-800"}`}>
        {timePart || datePart}
      </p>
      {timePart && (
        <p className="mt-0.5 text-[0.68rem] text-slate-400">{datePart}</p>
      )}
    </div>
  );
}

function LocationCell({
  location,
  status,
}: {
  location: { lat: number; lng: number; accuracy: number | null } | null;
  status: string;
}) {
  if (status === "NOT_MARKED") {
    return <span className="text-sm text-slate-300">—</span>;
  }
  if (!location) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6rem] font-semibold"
        style={{ background: "rgba(148,163,184,0.08)", color: "#94a3b8", border: "1px solid rgba(148,163,184,0.18)" }}>
        <svg fill="none" height="10" viewBox="0 0 24 24" width="10">
          <path d="M12 2a7 7 0 0 1 7 7c0 5.25-7 13-7 13S5 14.25 5 9a7 7 0 0 1 7-7Z" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="9" r="2.5" stroke="currentColor" strokeWidth="2" />
        </svg>
        Not captured
      </span>
    );
  }
  const mapsUrl = `https://www.google.com/maps?q=${location.lat},${location.lng}`;
  const accuracyText = location.accuracy !== null ? `±${Math.round(location.accuracy)}m` : "";
  return (
    <a
      href={mapsUrl}
      rel="noopener noreferrer"
      target="_blank"
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6rem] font-semibold transition-opacity hover:opacity-75"
      style={{ background: "rgba(16,185,129,0.1)", color: "#059669", border: "1px solid rgba(16,185,129,0.22)" }}
      title={`Lat: ${location.lat.toFixed(5)}, Lng: ${location.lng.toFixed(5)}${accuracyText ? ` (${accuracyText})` : ""}`}
    >
      <svg fill="none" height="10" viewBox="0 0 24 24" width="10">
        <path d="M12 2a7 7 0 0 1 7 7c0 5.25-7 13-7 13S5 14.25 5 9a7 7 0 0 1 7-7Z" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="9" r="2.5" fill="currentColor" />
      </svg>
      View on Map
      {accuracyText && <span className="opacity-60 ml-0.5">{accuracyText}</span>}
    </a>
  );
}

const UNDO_WINDOW_MS = 15 * 60 * 1000; // 15 minutes in ms


export function AttendancePanel({ data }: AttendancePanelProps) {
  const router = useRouter();
  const officeLocation = data.officeLocation ?? OFFICE_LOCATION;
  const [workMode, setWorkMode] = useState<WorkMode>("OFFICE");
  const [geoStatus, setGeoStatus] = useState<GeoStatus>("idle");
  const [geoError, setGeoError] = useState<string | null>(null);
  const [attendanceMessage, setAttendanceMessage] = useState<string | null>(null);
  const [checkInPending, startCheckIn] = useTransition();
  // Checkout confirmation state: false = default, true = waiting for confirm
  const [confirmingCheckout, setConfirmingCheckout] = useState(false);
  const [checkoutPendingTasks, setCheckoutPendingTasks] = useState<{ id: string; title: string; priority: string; dueDate: string }[]>([]);
  const [pendingTaskReason, setPendingTaskReason] = useState("");
  const [checkOutPending, startCheckOut] = useTransition();
  const [checkOutError, setCheckOutError] = useState<string | null>(null);
  // Undo state
  const [undoPending, startUndo] = useTransition();
  const [undoError, setUndoError] = useState<string | null>(null);
  const [undoVisible, setUndoVisible] = useState(false);
  const [editingAttendance, setEditingAttendance] = useState<AttendancePageData["todayRecords"][number] | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const checkedIn  = !!data.todayRecord?.checkInAt  && data.todayRecord.checkInAt  !== "Not marked";
  const checkedOut = !!data.todayRecord?.checkOutAt && data.todayRecord.checkOutAt !== "Not marked";
  const autoCheckoutApplied = (data.todayRecord?.autoCheckoutPenaltyMinutes ?? 0) > 0;
  const locating = geoStatus === "loading";
  const checkInDisabled = checkInPending || locating || checkedIn || checkedOut;
  const checkOutDisabled = checkOutPending || locating || !checkedIn || checkedOut;
  const officeLocationRequired = true;

  async function handleCheckIn() {
    setGeoError(null);
    setAttendanceMessage(null);

    const fd = new FormData();
    fd.set("workMode", workMode);

    if (workMode === "OFFICE") {
      setGeoStatus("loading");

      let location: Awaited<ReturnType<typeof getBrowserLocation>> | null = null;

      try {
        location = await getBrowserLocation();
      } catch (error) {
        setGeoStatus("error");
        if (officeLocationRequired) {
          // Office check-in always requires location.
          setGeoError(getLocationErrorMessage(error, "check-in"));
          return;
        }
        // Non-office modes skip this location block before reaching here.
        setGeoStatus("idle");
      }

      if (location) {
        setGeoStatus("idle");
        if (officeLocationRequired) {
          const locationError = validateOfficeLocation(location, officeLocation, "check-in");
          if (locationError) {
            setGeoStatus("error");
            setGeoError(locationError);
            return;
          }
        }
        // Always save location for OFFICE mode so admin can see it
        fd.set("lat", String(location.lat));
        fd.set("lng", String(location.lng));
        fd.set("accuracy", String(location.accuracy));
      }
    }

    startCheckIn(async () => {
      try {
        const result = await checkInAttendance(fd);
        if (result?.error) {
          setGeoError(result.error);
          return;
        }
        setAttendanceMessage("Check-in recorded successfully.");
        router.refresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Check-in failed. Please try again.";
        setGeoError(msg);
      }
    });
  }

  async function handleCheckOutConfirm() {
    setCheckOutError(null);
    setAttendanceMessage(null);
    setConfirmingCheckout(false);

    const fd = new FormData();
    fd.set("pendingTaskReason", pendingTaskReason.trim());
    const checkoutWorkMode = (data.todayRecord?.workMode ?? workMode) as WorkMode;

    if (checkoutWorkMode === "OFFICE") {
      setGeoStatus("loading");

      let location: Awaited<ReturnType<typeof getBrowserLocation>> | null = null;
      try {
        location = await getBrowserLocation();
      } catch (error) {
        setGeoStatus("error");
        if (officeLocationRequired) {
          setCheckOutError(getLocationErrorMessage(error, "check-out"));
          return;
        }
        setGeoStatus("idle");
      }

      if (location) {
        setGeoStatus("idle");
        if (officeLocationRequired) {
          const locationError = validateOfficeLocation(location, officeLocation, "check-out");
          if (locationError) {
            setGeoStatus("error");
            setCheckOutError(locationError);
            return;
          }
        }
        fd.set("lat", String(location.lat));
        fd.set("lng", String(location.lng));
        fd.set("accuracy", String(location.accuracy));
      }
    }

    startCheckOut(async () => {
      try {
        const result = await checkOutAttendance(fd);
        if (result?.error) {
          setCheckOutError(result.error);
          return;
        }
        setAttendanceMessage("Check-out recorded successfully.");
        router.refresh();
        // Show undo button for 15 minutes
        setUndoVisible(true);
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        undoTimerRef.current = setTimeout(() => setUndoVisible(false), UNDO_WINDOW_MS);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Check-out failed. Please try again.";
        setCheckOutError(msg);
      }
    });
  }

  function handleUndoCheckout() {
    setUndoError(null);
    startUndo(async () => {
      try {
        const result = await cancelCheckout();
        if (result?.error) {
          setUndoError(result.error);
          return;
        }
        setUndoVisible(false);
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Undo failed.";
        setUndoError(msg);
      }
    });
  }

  const presentToday = data.todayRecords.filter((r) => r.status !== "NOT_MARKED").length;
  const absentToday  = data.todayRecords.filter((r) => r.status === "NOT_MARKED").length;
  const lateToday    = data.todayRecords.filter((r) => r.isLate).length;
  const wfhToday     = data.todayRecords.filter((r) => r.workMode === "WFH").length;

  return (
    <div className="space-y-5 px-3 py-3 sm:px-7 sm:py-6">
      {data.canMarkAttendance && checkedIn ? <TaskCommitmentPopup /> : null}
      {data.canMarkAttendance && checkedIn ? <EmployeeAiBreakStatus /> : null}

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          tone="emerald"
          icon="✓"
          label="Present"
          value={presentToday}
        />
        <StatCard
          tone="slate"
          icon="✕"
          label="Not marked"
          value={absentToday}
        />
        <StatCard
          tone="amber"
          icon="⏱"
          label="Late"
          value={lateToday}
        />
        <StatCard
          tone="indigo"
          icon="🏠"
          label="WFH"
          value={wfhToday}
        />
      </div>

      {/* ── Main grid: widget + roster ── */}
      <div className={`grid gap-5 ${data.canMarkAttendance ? "xl:grid-cols-[400px_minmax(0,1fr)]" : ""}`}>

        {/* Check-in widget */}
        {data.canMarkAttendance && (
          <div
            className="overflow-hidden rounded-[1.8rem] text-white shadow-[0_24px_60px_rgba(15,23,42,0.28)]"
            style={{ background: "linear-gradient(160deg,#0f172a 0%,#1e3a5f 45%,#0f4c81 100%)" }}
          >
            {/* Clock strip */}
            <div
              className="flex items-center justify-between px-6 py-4"
              style={{ borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(0,0,0,0.15)" }}
            >
              <div>
                <p className="text-[0.58rem] font-bold uppercase tracking-[0.32em] text-white/40">Today</p>
                <p className="mt-0.5 text-sm font-semibold text-white/75">
                  {data.todayRecord?.dateKey ?? new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", year: "numeric" })}
                </p>
              </div>
              <LiveClock />
            </div>

            <div className="px-6 pt-5">
              {/* Status pill */}
              <div className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[0.68rem] font-bold uppercase tracking-widest ${
                checkedOut ? "bg-slate-500/30 text-slate-300" :
                checkedIn  ? "bg-emerald-500/25 text-emerald-300" :
                             "bg-rose-500/25 text-rose-300"
              }`}
                style={{ border: checkedIn && !checkedOut ? "1px solid rgba(52,211,153,0.3)" : checkedOut ? "1px solid rgba(148,163,184,0.2)" : "1px solid rgba(251,113,133,0.3)" }}
              >
                <span className={`h-2 w-2 rounded-full ${checkedOut ? "bg-slate-400" : checkedIn ? "bg-emerald-400 animate-pulse" : "bg-rose-400"}`} />
                {checkedOut ? autoCheckoutApplied ? "Auto Closed" : "Checked Out" : checkedIn ? "Checked In" : "Not Checked In"}
              </div>
            </div>

            {/* Time boxes */}
            <div className="mt-4 grid grid-cols-2 gap-3 px-6">
              <TimeBox label="Check In"  time={data.todayRecord?.checkInAt  ?? null} accent="emerald" />
              <TimeBox label="Check Out" time={data.todayRecord?.checkOutAt ?? null} accent="sky" />
            </div>

            {/* Worked hours strip — shows after checkout */}
            {data.todayRecord?.status === "COMPLETED" && data.todayRecord.workedMinutes > 0 && (
              <WorkedHoursStrip minutes={data.todayRecord.workedMinutes} />
            )}

            {autoCheckoutApplied ? (
              <div className="mx-6 mt-3 rounded-xl px-4 py-3" style={{ background: "rgba(245,158,11,0.14)", border: "1px solid rgba(245,158,11,0.3)" }}>
                <p className="text-[0.68rem] font-bold text-amber-200">Checkout was missed</p>
                <p className="mt-1 text-[0.64rem] leading-relaxed text-amber-100/80">Attendance was auto-closed at 10:00 PM. 2 hours were deducted from today&apos;s recorded work time. Request regularization if this needs correction.</p>
              </div>
            ) : null}

            {/* Work mode */}
            <div className="mt-5 px-6">
              <p className="mb-3 text-[0.6rem] font-bold uppercase tracking-[0.28em] text-white/40">Work Mode</p>
              <div className="grid grid-cols-3 gap-2">
                {WORK_MODES.map((mode) => {
                  const active = workMode === mode.value;
                  return (
                    <button
                      key={mode.value}
                      className={`relative overflow-hidden rounded-xl py-3 text-center transition-all duration-200 ${
                        active
                          ? "shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
                          : "opacity-50 hover:opacity-75"
                      }`}
                      style={active
                        ? { background: "linear-gradient(135deg,rgba(255,255,255,0.18),rgba(255,255,255,0.08))", border: "1px solid rgba(255,255,255,0.28)" }
                        : { background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }
                      }
                      onClick={() => setWorkMode(mode.value)}
                      type="button"
                    >
                      <span className="block text-xl">{mode.icon}</span>
                      <span className="mt-1 block text-[0.58rem] font-bold uppercase tracking-wider text-white/80">{mode.label}</span>
                      {active && (
                        <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 h-0.5 w-5 rounded-full bg-teal-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Geo error */}
            {geoError && (
              <div className="mx-6 mt-3 flex items-start gap-2.5 rounded-xl px-4 py-2.5"
                style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.25)" }}>
                <span className="mt-0.5 shrink-0 text-base">📍</span>
                <p className="text-[0.68rem] font-semibold leading-relaxed text-rose-300">{geoError}</p>
              </div>
            )}

            {attendanceMessage && (
              <div className="mx-6 mt-3 flex items-center gap-2.5 rounded-xl px-4 py-2.5"
                style={{ background: "rgba(16,185,129,0.14)", border: "1px solid rgba(52,211,153,0.3)" }}>
                <span className="text-base">✓</span>
                <p className="text-[0.68rem] font-semibold leading-relaxed text-emerald-200">{attendanceMessage}</p>
              </div>
            )}

            {/* GPS acquiring indicator */}
            {geoStatus === "loading" && (
              <div className="mx-6 mt-3 flex items-center gap-2.5 rounded-xl px-4 py-2.5"
                style={{ background: "rgba(14,165,233,0.12)", border: "1px solid rgba(14,165,233,0.25)" }}>
                <span className="h-2 w-2 animate-ping rounded-full bg-sky-400" />
                <p className="text-[0.68rem] font-semibold text-sky-300">Detecting location...</p>
              </div>
            )}

            {/* Check-out error */}
            {checkOutError && (
              <div className="mx-6 mt-3 flex items-start gap-2.5 rounded-xl px-4 py-2.5"
                style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.25)" }}>
                <span className="mt-0.5 shrink-0 text-base">⚠️</span>
                <p className="text-[0.68rem] font-semibold leading-relaxed text-rose-300">{checkOutError}</p>
              </div>
            )}

            {/* Undo checkout banner — visible 15 min after checkout */}
            {undoVisible && (
              <div className="mx-6 mt-3 rounded-xl px-4 py-3"
                style={{ background: "rgba(245,158,11,0.14)", border: "1px solid rgba(245,158,11,0.3)" }}>
                <p className="text-[0.68rem] font-bold text-amber-300">Checked out by mistake?</p>
                {undoError && <p className="mt-1 text-[0.65rem] text-rose-300">{undoError}</p>}
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={undoPending}
                    onClick={handleUndoCheckout}
                    className="rounded-lg px-3 py-1.5 text-[0.68rem] font-bold transition-all disabled:opacity-50"
                    style={{ background: "rgba(245,158,11,0.3)", color: "#fcd34d", border: "1px solid rgba(245,158,11,0.4)" }}
                  >
                    {undoPending ? "Undoing..." : "Undo Check-out"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setUndoVisible(false)}
                    className="rounded-lg px-3 py-1.5 text-[0.68rem] font-semibold text-white/40 hover:text-white/60"
                  >
                    Dismiss
                  </button>
                </div>
                <p className="mt-1.5 text-[0.6rem] text-white/30">This option is available for 15 minutes.</p>
              </div>
            )}

            {/* Action buttons */}
            <div className="mt-5 space-y-3 px-6 pb-6">
              {/* Check-in button — full width */}
              <button
                type="button"
                disabled={checkInDisabled}
                onClick={handleCheckIn}
                className="w-full rounded-xl py-3.5 text-sm font-bold shadow-[0_8px_24px_rgba(0,0,0,0.4)] transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                style={{ background: "linear-gradient(135deg,#10b981,#0d9488)", color: "#fff", border: "none" }}
              >
                {locating ? "Locating..." : checkedOut ? "Checked Out" : checkedIn ? "Checked In" : "Check In"}
              </button>

              {/* Check-out: 2-step confirmation */}
              {!confirmingCheckout ? (
                <button
                  type="button"
                  disabled={checkOutDisabled}
                  onClick={() => {
                    if (checkOutDisabled) return;
                    setCheckOutError(null);
                    startCheckOut(async () => {
                      try {
                        const result = await getCheckoutPendingTasks();
                        if (result.error) {
                          setCheckOutError(result.error);
                          return;
                        }
                        setCheckoutPendingTasks(result.tasks);
                        setPendingTaskReason("");
                        setConfirmingCheckout(true);
                      } catch {
                        setCheckOutError("Could not verify today’s tasks. Please try again.");
                      }
                    });
                  }}
                  className="w-full rounded-xl py-3.5 text-sm font-bold transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ background: "linear-gradient(135deg,#3b82f6,#0ea5e9)", color: "#fff", border: "none", boxShadow: "0 8px 24px rgba(59,130,246,0.35)" }}
                >
                  {checkedOut ? "Checked Out" : !checkedIn ? "Check in first" : "Check Out"}
                </button>
              ) : (
                <div className="overflow-hidden rounded-xl" style={{ border: "1px solid rgba(245,158,11,0.35)", background: "rgba(245,158,11,0.1)" }}>
                  <p className="px-4 pt-3 text-[0.7rem] font-bold text-amber-300">
                    Are you sure you want to check out?
                  </p>
                  {checkoutPendingTasks.length > 0 ? (
                    <div className="mx-3 mt-3 rounded-lg p-3" style={{ background: "rgba(239,68,68,0.13)", border: "1px solid rgba(251,113,133,0.35)" }}>
                      <p className="text-[0.68rem] font-bold text-rose-200">{checkoutPendingTasks.length} task{checkoutPendingTasks.length === 1 ? "" : "s"} still incomplete today</p>
                      <ul className="mt-1.5 space-y-1 text-[0.64rem] text-rose-100/85">
                        {checkoutPendingTasks.map((task) => <li key={task.id}>• {task.title}</li>)}
                      </ul>
                      <p className="mt-2 text-[0.62rem] leading-relaxed text-amber-200">Please give a reason before checkout. Without a valid reason, ₹200 may be deducted.</p>
                      <label className="mt-2 block text-[0.6rem] font-bold uppercase tracking-wider text-rose-100">Reason is required
                        <textarea
                          value={pendingTaskReason}
                          onChange={(event) => setPendingTaskReason(event.target.value)}
                          maxLength={600}
                          placeholder="Explain why the task could not be completed today…"
                          className="mt-1.5 min-h-20 w-full resize-y rounded-lg border border-rose-200/30 bg-slate-950/20 px-3 py-2 text-xs text-white outline-none placeholder:text-white/40 focus:border-rose-200/70"
                        />
                      </label>
                    </div>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2 p-3">
                    <button
                      type="button"
                      disabled={checkOutDisabled || (checkoutPendingTasks.length > 0 && pendingTaskReason.trim().length < 10)}
                      onClick={handleCheckOutConfirm}
                      className="rounded-lg py-2.5 text-xs font-bold transition-all disabled:opacity-50"
                      style={{ background: "linear-gradient(135deg,#3b82f6,#0ea5e9)", color: "#fff" }}
                    >
                      {checkOutPending ? "Checking out..." : "Yes, Check Out"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingCheckout(false);
                        setCheckoutPendingTasks([]);
                        setPendingTaskReason("");
                      }}
                      className="rounded-lg py-2.5 text-xs font-bold text-white/60 hover:text-white/80 transition-colors"
                      style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          {/* Regularization nudge */}
          <div className="mx-6 mb-5 mt-1">
            <Link
              href="/dashboard/regularize"
              className="flex items-center justify-between rounded-xl px-4 py-3 transition-colors"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
            >
              <div className="flex items-center gap-2.5">
                <span className="text-lg">📋</span>
                <div>
                  <p className="text-[0.75rem] font-semibold text-white/80">Missed attendance on a previous day?</p>
                  <p className="text-[0.65rem] text-white/45">Submit a regularization request for admin review.</p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-bold text-blue-300">Request →</span>
            </Link>
          </div>
        </div>
        )}

        {/* Today's roster */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {/* Header */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6"
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600">Live attendance</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">Today&apos;s team roster</h2>
            </div>
            <div className="flex items-center gap-2 rounded-full px-3 py-1.5"
              style={{ background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.2)" }}>
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              <span className="text-[0.65rem] font-bold text-emerald-600">Live</span>
            </div>
          </div>

          {data.todayRecords.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-3xl"
                style={{ background: "linear-gradient(135deg,#f1f5f9,#e2e8f0)" }}>
                📋
              </div>
              <p className="text-sm font-semibold text-slate-600">No attendance marked yet</p>
              <p className="mt-1 text-xs text-slate-400">Team members will appear here once they check in.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-slate-500">Employee</th>
                    <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-slate-500">Check in</th>
                    <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-slate-500">Check out</th>
                    <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-slate-500">Hours</th>
                    <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-slate-500">Mode</th>
                    <th className="px-4 py-3 text-left text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-slate-500">Status</th>
                    {data.canViewLocation && (
                      <th className="px-4 py-3.5 text-left text-[0.62rem] font-bold uppercase tracking-[0.22em] text-slate-400">Location</th>
                    )}
                    {data.canManageOthers ? <th className="px-4 py-3 text-right text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-slate-500">Action</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {data.todayRecords.map((record, i) => (
                    <tr
                      key={record.id}
                      className="transition-colors hover:bg-indigo-50/40"
                      style={{ borderBottom: "1px solid rgba(241,245,249,1)", background: i % 2 === 0 ? "#fff" : "rgba(248,250,255,0.6)" }}
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          {record.profilePhotoUrl ? (
                            <Image
                              alt={record.employeeName}
                              className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm"
                              height={36}
                              src={record.profilePhotoUrl}
                              width={36}
                            />
                          ) : (
                            <div
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-sm"
                              style={{ background: `linear-gradient(135deg,${avatarGrad(record.employeeName)})` }}
                            >
                              {record.employeeName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{record.employeeName}</p>
                            <p className="text-[0.7rem] text-slate-400">{record.employeeEmail}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <AttendanceTimeCell datetime={record.checkInAt} />
                        {record.isLate && (
                          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6rem] font-bold"
                            style={{ background: "rgba(239,68,68,0.1)", color: "#dc2626", border: "1px solid rgba(239,68,68,0.2)" }}>
                            ⏱ Late +{record.lateByMinutes}m
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <AttendanceTimeCell datetime={record.checkOutAt} dimmed />
                        {record.autoCheckoutPenaltyMinutes ? <span className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[0.6rem] font-bold text-amber-800">Auto closed · 2h adjusted</span> : null}
                      </td>
                      <td className="px-4 py-4">
                        <HoursCell minutes={record.workedMinutes} status={record.status} />
                      </td>
                      <td className="px-4 py-4">
                        {record.workMode ? (
                          <span className={`rounded-full border px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-wider ${MODE_BADGE[record.workMode as WorkMode] ?? "border-slate-100 bg-slate-50 text-slate-500"}`}>
                            {record.workMode}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <StatusChip status={record.status} />
                      </td>
                      {data.canViewLocation && (
                        <td className="px-4 py-4">
                          <LocationCell location={record.checkInLocation ?? null} status={record.status} />
                        </td>
                      )}
                      {data.canManageOthers ? (
                        <td className="px-4 py-4 text-right">
                          <button className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100" onClick={() => setEditingAttendance(record)} type="button">
                            Edit time
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {editingAttendance ? <AdminAttendanceEditModal record={editingAttendance} onClose={() => setEditingAttendance(null)} /> : null}

      {/* ── Pending Regularization Requests (admin only) ── */}
      {!data.canMarkAttendance && data.pendingRegularizations.length > 0 && (
        <PendingRegularizationsCard requests={data.pendingRegularizations} />
      )}

      {/* ── Monthly report ── */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div
          className="border-b border-slate-200 px-5 py-4 sm:px-6"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600">Monthly summary</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Attendance report</h2>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-600">{data.monthlyCalendar.workingDays} working days</span>
            <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-violet-700">{data.monthlyCalendar.weekendDays} weekend offs</span>
            <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-amber-700">{data.monthlyCalendar.holidayDays} holidays</span>
          </div>
        </div>

        <DashboardTable
          columns={[
            { label: "Employee" },
            { label: "Days Present" },
            { label: "Completed Checkouts" },
            { label: "Attendance %" },
          ]}
          emptyMessage="Monthly attendance data will appear here once team members start checking in."
          hasRows={data.monthlyRows.length > 0}
        >
          {data.monthlyRows.map((row, i) => {
            const totalWorkingDays = Math.max(data.monthlyWorkingDays, 1);
            const pct = Math.round((row.completedDays / totalWorkingDays) * 100);
            const barColor = pct >= 90 ? "#10b981" : pct >= 70 ? "#f59e0b" : "#ef4444";
            return (
              <tr key={row.id} style={{ background: i % 2 === 0 ? "#fff" : "rgba(248,250,255,0.5)", borderBottom: "1px solid #f1f5f9" }}>
                <DashboardTableCell>
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-sm"
                      style={{ background: `linear-gradient(135deg,${avatarGrad(row.employeeName)})` }}
                    >
                      {row.employeeName.charAt(0).toUpperCase()}
                    </div>
                    <span className="font-semibold text-slate-800">{row.employeeName}</span>
                  </div>
                </DashboardTableCell>
                <DashboardTableCell>
                  <span className="text-base font-bold text-slate-800">{row.daysMarked}</span>
                  <span className="ml-1 text-xs text-slate-400">/ {totalWorkingDays} working days</span>
                </DashboardTableCell>
                <DashboardTableCell>
                  <span className="text-base font-bold text-slate-800">{row.completedDays}</span>
                  <span className="ml-1 text-xs text-slate-400">checkouts</span>
                </DashboardTableCell>
                <DashboardTableCell>
                  <div className="flex items-center gap-3">
                    <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{ width: `${Math.min(pct, 100)}%`, background: `linear-gradient(90deg,${barColor},${barColor}cc)` }}
                      />
                    </div>
                    <span className="min-w-10 text-sm font-bold" style={{ color: barColor }}>
                      {pct}%
                    </span>
                  </div>
                </DashboardTableCell>
              </tr>
            );
          })}
        </DashboardTable>
      </div>
    </div>
  );
}

function AdminAttendanceEditModal({ onClose, record }: { onClose: () => void; record: AttendancePageData["todayRecords"][number] }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(adminManualAttendance, {});

  useEffect(() => {
    if (!state.success) return;
    router.refresh();
    onClose();
  }, [onClose, router, state.success]);

  return (
    <div aria-modal="true" className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/45 p-4 backdrop-blur-sm" role="dialog">
      <form action={action} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600">Super Admin</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-950">Edit attendance time</h2>
            <p className="mt-1 text-sm text-slate-500">Correct a missed checkout or attendance time. Saving clears any automatic 2-hour adjustment.</p>
          </div>
          <button aria-label="Close" className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={onClose} type="button">✕</button>
        </div>
        <input name="email" type="hidden" value={record.employeeEmail} />
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <p className="text-sm font-semibold text-slate-900">{record.employeeName}</p>
          <p className="text-xs text-slate-500">{record.employeeEmail}</p>
        </div>
        {state.error ? <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</p> : null}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">Date<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 [color-scheme:light]" defaultValue={record.dateKey} name="dateKey" required type="date" /></label>
          <label className="text-sm font-medium text-slate-700">Work mode<select className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900" defaultValue={record.workMode || "OFFICE"} name="workMode"><option value="OFFICE">Office</option><option value="WFH">WFH</option><option value="FIELD">Field</option></select></label>
          <label className="text-sm font-medium text-slate-700">Check-in<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 [color-scheme:light]" defaultValue={record.checkInTime ?? ""} name="checkInTime" required type="time" /></label>
          <label className="text-sm font-medium text-slate-700">Check-out<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 [color-scheme:light]" defaultValue={record.checkOutTime ?? ""} name="checkOutTime" type="time" /></label>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={onClose} type="button">Cancel</button>
          <button className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60" disabled={pending} type="submit">{pending ? "Saving..." : "Save attendance"}</button>
        </div>
      </form>
    </div>
  );
}

/* ─── Pending Regularizations Card (admin) ─── */

function PendingRegularizationsCard({ requests }: { requests: RegularizationEntry[] }) {
  const [state, action, pending] = useActionState(reviewRegularizationRequest, {});
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  return (
    <div
      className="overflow-hidden rounded-[1.8rem]"
      style={{ border: "1px solid rgba(245,158,11,0.3)", background: "#fff", boxShadow: "0 8px 40px rgba(245,158,11,0.08)" }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-6 py-5"
        style={{ background: "linear-gradient(135deg,#fffbeb,#fef3c7)", borderBottom: "1px solid rgba(245,158,11,0.15)" }}
      >
        <div>
          <p className="text-[0.62rem] font-bold uppercase tracking-[0.28em]" style={{ color: "#d97706" }}>Action Required</p>
          <h2 className="mt-0.5 text-lg font-bold text-slate-800">Pending Regularization Requests</h2>
          <p className="text-sm text-slate-500">Employees have requested attendance corrections for previous days.</p>
        </div>
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black text-white"
          style={{ background: "linear-gradient(135deg,#f59e0b,#d97706)" }}
        >
          {requests.length}
        </span>
      </div>

      {state.error   && <div className="mx-6 mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{state.error}</div>}
      {state.success && <div className="mx-6 mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{state.success}</div>}

      <div className="divide-y divide-slate-50">
        {requests.map((req) => (
          <div key={req.id}>
            <div className="flex flex-wrap items-start gap-4 px-6 py-4 transition-colors hover:bg-amber-50/30">
              {/* Avatar */}
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[0.65rem] font-bold text-white"
                style={{ background: "linear-gradient(135deg,#f59e0b,#f97316)" }}
              >
                {req.employeeName.split(" ").slice(0, 2).map((n) => n[0]).join("").toUpperCase()}
              </div>

              {/* Info */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-slate-800">{req.employeeName}</p>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[0.6rem] font-bold text-amber-700">PENDING</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-3 text-[0.73rem] text-slate-500">
                  <span>📅 {req.dateKey}</span>
                  <span>🕐 {req.requestedCheckIn}{req.requestedCheckOut ? ` — ${req.requestedCheckOut}` : ""}</span>
                  <span>{req.workMode === "WFH" ? "🏠 WFH" : req.workMode === "FIELD" ? "🚗 Field" : "🏢 Office"}</span>
                </div>
                <p className="mt-1.5 text-[0.8rem] text-slate-600">{req.reason}</p>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-2">
                <button
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[0.72rem] font-semibold text-slate-600 transition hover:bg-slate-100"
                  onClick={() => setReviewingId(reviewingId === req.id ? null : req.id)}
                  type="button"
                >
                  {reviewingId === req.id ? "Cancel" : "Review"}
                </button>
              </div>
            </div>

            {/* Inline review form */}
            {reviewingId === req.id && (
              <div className="border-t border-amber-50 bg-amber-50/50 px-6 py-4">
                <form action={action} className="space-y-3">
                  <input type="hidden" name="requestId" value={req.id} />
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-600">Note for employee (optional)</span>
                    <input
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                      name="reviewNote"
                      placeholder="e.g. Internet issue accepted, attendance marked."
                    />
                  </label>
                  <div className="flex gap-2">
                    <button
                      className="flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-bold text-white transition disabled:opacity-50"
                      disabled={pending}
                      name="action"
                      style={{ background: "linear-gradient(135deg,#10b981,#059669)", boxShadow: "0 4px 12px rgba(16,185,129,0.3)" }}
                      type="submit"
                      value="APPROVED"
                    >
                      ✓ Approve
                    </button>
                    <button
                      className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-5 py-2.5 text-sm font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                      disabled={pending}
                      name="action"
                      type="submit"
                      value="REJECTED"
                    >
                      ✕ Reject
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-slate-50 px-6 py-3">
        <Link href="/dashboard/regularize" className="text-[0.72rem] font-semibold text-indigo-600 hover:text-indigo-800">
          View all regularization history →
        </Link>
      </div>
    </div>
  );
}

/* ─── Helpers ─── */

function avatarGrad(name: string): string {
  const gradients = [
    "#6366f1,#8b5cf6",
    "#0ea5e9,#6366f1",
    "#10b981,#0d9488",
    "#f59e0b,#ef4444",
    "#ec4899,#8b5cf6",
    "#14b8a6,#3b82f6",
    "#f97316,#ec4899",
  ];
  const idx = name.charCodeAt(0) % gradients.length;
  return gradients[idx];
}

/* ─── Sub-components ─── */

function LiveClock() {
  const [time, setTime] = useState("");
  useEffect(() => {
    const tick = () => setTime(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="text-right">
      <p className="font-mono text-2xl font-bold tracking-tight text-white">{time}</p>
      <p className="mt-0.5 text-[0.58rem] font-semibold uppercase tracking-[0.22em] text-white/35">Current Time</p>
    </div>
  );
}

function TimeBox({ label, time, accent }: { label: string; time: string | null; accent: "emerald" | "sky" }) {
  const accentColor = accent === "emerald" ? "rgba(52,211,153,0.5)" : "rgba(56,189,248,0.5)";
  const textColor   = accent === "emerald" ? "#6ee7b7" : "#7dd3fc";

  const parts = time ? time.split(" · ") : [];
  const datePart = parts[0] ?? null;
  const timePart = parts[1] ?? null;

  return (
    <div className="rounded-xl px-4 py-3"
      style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.08)" }}>
      <p className="text-[0.58rem] font-bold uppercase tracking-[0.24em]" style={{ color: accentColor }}>{label}</p>
      {time && timePart ? (
        <>
          <p className="mt-1.5 text-base font-bold uppercase" style={{ color: textColor }}>
            {timePart}
          </p>
          <p className="mt-0.5 text-[0.62rem] font-medium" style={{ color: "rgba(255,255,255,0.4)" }}>
            {datePart}
          </p>
        </>
      ) : (
        <p className="mt-1.5 text-base font-bold" style={{ color: "rgba(255,255,255,0.2)" }}>
          Not marked
        </p>
      )}
    </div>
  );
}

function StatCard({ icon, label, tone, value }: {
  icon: string; label: string; tone: "emerald" | "slate" | "amber" | "indigo"; value: number;
}) {
  const tones = {
    emerald: "border-emerald-100 bg-emerald-50 text-emerald-700",
    slate: "border-slate-200 bg-slate-50 text-slate-700",
    amber: "border-amber-100 bg-amber-50 text-amber-700",
    indigo: "border-indigo-100 bg-indigo-50 text-indigo-700",
  };
  return (
    <div className={`rounded-xl border p-4 ${tones[tone]}`}>
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/80 text-base shadow-sm">
          {icon}
        </div>
        <div>
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.12em] opacity-70">{label}</p>
          <p className="mt-1 text-2xl font-semibold leading-none">{value}</p>
        </div>
      </div>
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  const styles: Record<string, { bg: string; color: string; border: string }> = {
    PRESENT:    { bg: "rgba(16,185,129,0.1)",  color: "#059669", border: "rgba(16,185,129,0.25)" },
    NOT_MARKED: { bg: "rgba(239,68,68,0.08)",  color: "#dc2626", border: "rgba(239,68,68,0.2)"  },
    ON_LEAVE:   { bg: "rgba(245,158,11,0.1)",  color: "#d97706", border: "rgba(245,158,11,0.25)" },
    HALF_DAY:   { bg: "rgba(59,130,246,0.1)",  color: "#2563eb", border: "rgba(59,130,246,0.25)" },
  };
  const s = styles[status] ?? { bg: "rgba(148,163,184,0.1)", color: "#64748b", border: "rgba(148,163,184,0.2)" };
  const label = status.split("_").map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(" ");
  return (
    <span
      className="rounded-full px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-wider"
      style={{ background: s.bg, color: s.color, border: `1px solid ${s.border}` }}
    >
      {label}
    </span>
  );
}
