import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { SignaturePad } from "../components/SignaturePad";
import { useApp } from "../context/AppContext";
import { ApiError, apiFetch } from "../lib/api";

const EXPERIENCE_OPTIONS = [
  "New to working out",
  "I worked out in the past and want to get back into it",
  "I currently workout weekly",
  "I am a fitness enthusiast",
];

const MAIN_REASONS_OPTIONS = [
  "Lose weight",
  "Increase muscle mass",
  "Tone up / Reshape Body",
  "Improve health and longevity",
  "Improve flexibility",
  "Improve cardiovascular fitness",
  "Improve sports/competitive performance",
  "Enjoyment of exercise",
  "Other",
];

const SUCCESS_OPTIONS = [
  "Fit into old clothes",
  "Feel stronger",
  "Have more energy",
  "Improve mental health",
  "Feel ready for an event (vacation, wedding, etc)",
  "Making fitness a priority",
];

const TARGET_FOCUS_AREAS = [
  "Glutes",
  "Legs",
  "Back",
  "Chest",
  "Shoulders",
  "Arms",
  "Core",
  "Mobility & Posture",
  "Cardio & Conditioning",
];

const ENJOYED_ACTIVITIES = [
  "Walking",
  "Hiking",
  "Cycling",
  "Running",
  "Swimming",
  "Playing Sport",
  "Strength training",
  "Calisthenics",
  "Circuit training/group fitness",
  "Yoga",
  "Pilates",
];

const PAST_CHALLENGES = [
  "Injuries",
  "Lack of accountability",
  "Lack of motivation",
  "Not seeing results",
  "Too busy",
  "Not knowing what to do",
  "Other",
];

const EQUIPMENT_OPTIONS = [
  "Full Gym",
  "Limited Gym (Smaller boutique studio, apartment building gym, etc)",
  "Home Gym",
  "Limited Home Equipment (only 1 or 2 pieces, eg. Resistance bands and/or DB's only)",
  "No Equipment or Gym Membership",
];

const INJURY_AREAS = [
  "None",
  "Lower Back",
  "Knees",
  "Shoulders",
  "Neck",
  "Hips",
  "Wrists / Elbows",
  "Ankles / Feet",
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

interface OnboardingLookupResponse {
  request: {
    id: string;
    email: string;
    fullName: string | null;
    status: "pending" | "completed";
    waiverAccepted: boolean;
    signedName: string | null;
    signedDate: string | null;
    completedAt: string | null;
  };
}

export function OnboardingFormPage() {
  const { token } = useParams<{ token: string }>();
  const { tenant } = useApp();

  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");

  // Form state
  const [fullName, setFullName] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [mainReasons, setMainReasons] = useState<string[]>([]);
  const [mainReasonsOther, setMainReasonsOther] = useState("");
  const [successLooksLike, setSuccessLooksLike] = useState<string[]>([]);
  const [targetFocusAreas, setTargetFocusAreas] = useState<string[]>([]);
  const [enjoyedActivities, setEnjoyedActivities] = useState<string[]>([]);
  const [pastChallenges, setPastChallenges] = useState<string[]>([]);
  const [pastChallengesOther, setPastChallengesOther] = useState("");
  const [equipmentAccess, setEquipmentAccess] = useState("");
  const [daysPerWeek, setDaysPerWeek] = useState<number>(3);
  const [sessionMinutes, setSessionMinutes] = useState<number>(45);

  // Injuries & health
  const [injuriesAreas, setInjuriesAreas] = useState<string[]>(["None"]);
  const [injuriesDetails, setInjuriesDetails] = useState("");
  const [medicalConditions, setMedicalConditions] = useState("");
  const [exercisesToAvoid, setExercisesToAvoid] = useState("");

  // Optional body stats & nutrition
  const [age, setAge] = useState("");
  const [sex, setSex] = useState<"female" | "male" | "prefer_not_to_say" | "">("");
  const [heightCm, setHeightCm] = useState("");
  const [currentWeightKg, setCurrentWeightKg] = useState("");
  const [goalWeightKg, setGoalWeightKg] = useState("");
  const [nutritionNotes, setNutritionNotes] = useState("");
  const [additionalNotes, setAdditionalNotes] = useState("");

  // Waiver & signature
  const [waiverAccepted, setWaiverAccepted] = useState(false);
  const [signedName, setSignedName] = useState("");
  const [signedNameTouched, setSignedNameTouched] = useState(false);
  const [signedDate, setSignedDate] = useState(getTodayIso);
  const [signatureData, setSignatureData] = useState<string | null>(null);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isPlatform = tenant?.mode === "platform";
  const brandName = tenant?.brandName ?? "TrainEngine";
  const isLight = !isPlatform && tenant?.websiteTheme === "light";
  const activeLogoUrl = isLight
    ? (tenant?.logoLightUrl || tenant?.logoUrl || null)
    : (tenant?.logoUrl || tenant?.logoLightUrl || null);
  const activeIconUrl = isLight
    ? (tenant?.iconLightUrl || tenant?.iconUrl || null)
    : (tenant?.iconUrl || tenant?.iconLightUrl || null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setFatalError("Missing onboarding link token.");
      setLoading(false);
      return;
    }
    apiFetch<OnboardingLookupResponse>(`/api/public/onboarding/${token}`)
      .then((res) => {
        if (!active) return;
        setRecipientEmail(res.request.email);
        if (res.request.fullName) {
          setFullName(res.request.fullName);
          setSignedName(res.request.fullName);
        }
        if (res.request.status === "completed") {
          setCompleted(true);
        }
      })
      .catch((err) => {
        if (!active) return;
        setFatalError(
          err instanceof ApiError ? err.message : "This onboarding link is invalid or has expired."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  // Keep printed signature name synced with Full Name until user edits it directly
  useEffect(() => {
    if (!signedNameTouched) {
      setSignedName(fullName);
    }
  }, [fullName, signedNameTouched]);

  function toggleMulti(list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, value: string, max?: number) {
    setList((prev) => {
      if (prev.includes(value)) return prev.filter((item) => item !== value);
      if (max && prev.length >= max) return prev;
      return [...prev, value];
    });
  }

  function toggleInjuryArea(area: string) {
    setInjuriesAreas((prev) => {
      if (area === "None") return ["None"];
      const withoutNone = prev.filter((a) => a !== "None");
      if (withoutNone.includes(area)) {
        const next = withoutNone.filter((a) => a !== area);
        return next.length === 0 ? ["None"] : next;
      }
      return [...withoutNone, area];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    if (fullName.trim().length < 2) {
      setSubmitError("Please enter your full name.");
      return;
    }
    if (!experienceLevel) {
      setSubmitError("Please select your fitness experience level.");
      return;
    }
    if (mainReasons.length === 0) {
      setSubmitError("Please choose at least 1 main reason for exercising (up to 3).");
      return;
    }
    if (!equipmentAccess) {
      setSubmitError("Please select where you are working out / what equipment you have.");
      return;
    }
    if (!waiverAccepted) {
      setSubmitError("Please tick the checkbox to agree to the Liability Waiver & Training Agreement.");
      return;
    }
    if (!signatureData) {
      setSubmitError("Please draw your signature in the signature box.");
      return;
    }
    if (signedName.trim().length < 2) {
      setSubmitError("Please enter your full name below the signature box.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/api/public/onboarding/${token}`, {
        method: "POST",
        body: JSON.stringify({
          fullName: fullName.trim(),
          experienceLevel,
          mainReasons,
          mainReasonsOther: mainReasonsOther.trim(),
          successLooksLike,
          targetFocusAreas,
          enjoyedActivities,
          pastChallenges,
          pastChallengesOther: pastChallengesOther.trim(),
          equipmentAccess,
          daysPerWeek,
          sessionMinutes,
          injuriesAreas,
          injuriesDetails: injuriesDetails.trim(),
          medicalConditions: medicalConditions.trim(),
          exercisesToAvoid: exercisesToAvoid.trim(),
          age: age ? Number(age) : null,
          sex: sex || null,
          heightCm: heightCm ? Number(heightCm) : null,
          currentWeightKg: currentWeightKg ? Number(currentWeightKg) : null,
          goalWeightKg: goalWeightKg ? Number(goalWeightKg) : null,
          nutritionNotes: nutritionNotes.trim(),
          additionalNotes: additionalNotes.trim(),
          waiverAccepted: true,
          signedName: signedName.trim(),
          signedDate,
          signatureData,
        }),
      });
      setCompleted(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : "Could not submit form. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`${
        isLight ? "theme-light" : ""
      } min-h-dvh w-full max-w-full overflow-x-clip bg-surface text-on-surface pt-safe pb-safe`}
    >
      <main className="w-full max-w-2xl mx-auto px-4 py-8 sm:py-12 space-y-6">
        {/* Studio Header */}
        <header className="flex flex-col items-center text-center gap-3">
          {activeLogoUrl ? (
            <img src={activeLogoUrl} alt={brandName} className="max-h-20 w-auto max-w-[260px] object-contain" />
          ) : activeIconUrl ? (
            <div className="flex items-center gap-3">
              <img src={activeIconUrl} alt={brandName} className="w-12 h-12 object-contain rounded-2xl" />
              <h1 className="text-2xl font-bold tracking-tight">{brandName}</h1>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-primary-tint border border-primary-border flex items-center justify-center text-primary">
                <Icon name="bolt" size={24} filled />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">{brandName}</h1>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Client Onboarding &amp; Waiver
            </p>
            {recipientEmail && !fatalError && (
              <p className="text-xs text-on-surface-muted mt-1">Prepared for {recipientEmail}</p>
            )}
          </div>
        </header>

        {loading ? (
          <div className="rounded-3xl bg-surface-card border border-outline-subtle p-10 text-center text-sm text-on-surface-muted">
            Loading your onboarding questionnaire…
          </div>
        ) : fatalError ? (
          <div className="rounded-3xl bg-surface-card border border-destructive/40 p-8 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-destructive-tint text-destructive flex items-center justify-center">
              <Icon name="error" size={26} />
            </div>
            <h2 className="text-lg font-bold">Link Unavailable</h2>
            <p className="text-sm text-on-surface-muted">{fatalError}</p>
          </div>
        ) : completed ? (
          <div className="rounded-3xl bg-surface-card border border-primary-border p-8 sm:p-10 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-primary-tint text-primary flex items-center justify-center">
              <Icon name="check_circle" size={32} filled />
            </div>
            <h2 className="text-2xl font-bold tracking-tight">You&rsquo;re all set!</h2>
            <p className="text-sm text-on-surface-muted max-w-md mx-auto leading-relaxed">
              Your onboarding questionnaire and signed liability waiver have been sent directly to your coach at{" "}
              <strong className="text-on-surface">{brandName}</strong>. They&rsquo;ll review your goals, equipment, and
              any injury notes to build your tailored workout program.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Section 1: About You & Experience */}
            <section className="rounded-3xl bg-surface-card border border-outline-subtle p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-primary-tint text-primary text-xs font-bold flex items-center justify-center">
                  1
                </span>
                <h2 className="text-base font-bold">About You &amp; Fitness Experience</h2>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Morgan"
                  className="w-full h-11 px-4 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-semibold">
                  What is your experience with fitness? *
                </label>
                <div className="grid gap-2">
                  {EXPERIENCE_OPTIONS.map((opt) => {
                    const active = experienceLevel === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setExperienceLevel(opt)}
                        className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors flex items-center gap-3 cursor-pointer ${
                          active
                            ? "bg-primary-tint border-primary text-on-surface font-semibold"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                            active ? "border-primary" : "border-outline-strong"
                          }`}
                        >
                          {active && <span className="w-2 h-2 rounded-full bg-primary" />}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Section 2: Goals & Focus Areas */}
            <section className="rounded-3xl bg-surface-card border border-outline-subtle p-5 sm:p-6 space-y-6">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-primary-tint text-primary text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <h2 className="text-base font-bold">Your Goals &amp; Target Focus</h2>
              </div>

              {/* Main Reasons (up to 3) */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label className="text-sm font-semibold">
                    What are your main reasons for exercising? *
                  </label>
                  <span className="text-xs font-semibold text-primary shrink-0">
                    {mainReasons.length}/3 selected
                  </span>
                </div>
                <p className="text-xs text-on-surface-muted">Choose up to 3</p>
                <div className="flex flex-wrap gap-2">
                  {MAIN_REASONS_OPTIONS.map((opt) => {
                    const active = mainReasons.includes(opt);
                    const maxed = !active && mainReasons.length >= 3;
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={maxed}
                        onClick={() => toggleMulti(mainReasons, setMainReasons, opt, 3)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          active
                            ? "bg-primary text-on-primary border-primary"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {mainReasons.includes("Other") && (
                  <input
                    type="text"
                    value={mainReasonsOther}
                    onChange={(e) => setMainReasonsOther(e.target.value)}
                    placeholder="Tell us your other main reason..."
                    className="w-full h-10 px-3.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                )}
              </div>

              {/* What does success look like? */}
              <div className="space-y-2.5">
                <label className="block text-sm font-semibold">
                  What does success look like for you?
                </label>
                <div className="flex flex-wrap gap-2">
                  {SUCCESS_OPTIONS.map((opt) => {
                    const active = successLooksLike.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleMulti(successLooksLike, setSuccessLooksLike, opt)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? "bg-primary-tint border-primary text-primary"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Target Focus Areas */}
              <div className="space-y-2.5">
                <label className="block text-sm font-semibold">
                  Target Focus Areas <span className="text-xs font-normal text-on-surface-muted">(Select all that apply)</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {TARGET_FOCUS_AREAS.map((area) => {
                    const active = targetFocusAreas.includes(area);
                    return (
                      <button
                        key={area}
                        type="button"
                        onClick={() => toggleMulti(targetFocusAreas, setTargetFocusAreas, area)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? "bg-primary-tint border-primary text-primary"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        {area}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Section 3: Activities, Challenges, Equipment & Schedule */}
            <section className="rounded-3xl bg-surface-card border border-outline-subtle p-5 sm:p-6 space-y-6">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-primary-tint text-primary text-xs font-bold flex items-center justify-center">
                  3
                </span>
                <h2 className="text-base font-bold">Preferences, Challenges &amp; Equipment</h2>
              </div>

              {/* Enjoyed Activities */}
              <div className="space-y-2.5">
                <label className="block text-sm font-semibold">
                  What sort of physical activity do you enjoy?{" "}
                  <span className="text-xs font-normal text-on-surface-muted">(Select all that apply)</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {ENJOYED_ACTIVITIES.map((act) => {
                    const active = enjoyedActivities.includes(act);
                    return (
                      <button
                        key={act}
                        type="button"
                        onClick={() => toggleMulti(enjoyedActivities, setEnjoyedActivities, act)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? "bg-primary-tint border-primary text-primary"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        {act}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Past Challenges */}
              <div className="space-y-2.5">
                <label className="block text-sm font-semibold">
                  What challenges have stopped you from achieving your goals in the past?
                </label>
                <div className="flex flex-wrap gap-2">
                  {PAST_CHALLENGES.map((ch) => {
                    const active = pastChallenges.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleMulti(pastChallenges, setPastChallenges, ch)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? "bg-primary-tint border-primary text-primary"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        {ch}
                      </button>
                    );
                  })}
                </div>
                {pastChallenges.includes("Other") && (
                  <input
                    type="text"
                    value={pastChallengesOther}
                    onChange={(e) => setPastChallengesOther(e.target.value)}
                    placeholder="What else has gotten in the way?"
                    className="w-full h-10 px-3.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                )}
              </div>

              {/* Equipment Access */}
              <div className="space-y-2">
                <label className="block text-sm font-semibold">
                  Where are you working out / what equipment do you have? *
                </label>
                <div className="grid gap-2">
                  {EQUIPMENT_OPTIONS.map((opt) => {
                    const active = equipmentAccess === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setEquipmentAccess(opt)}
                        className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors flex items-center gap-3 cursor-pointer ${
                          active
                            ? "bg-primary-tint border-primary text-on-surface font-semibold"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                            active ? "border-primary" : "border-outline-strong"
                          }`}
                        >
                          {active && <span className="w-2 h-2 rounded-full bg-primary" />}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Schedule */}
              <div className="grid sm:grid-cols-2 gap-4 pt-1">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                    Days per week *
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[2, 3, 4, 5, 6].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDaysPerWeek(d)}
                        className={`h-10 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
                          daysPerWeek === d
                            ? "bg-primary text-on-primary border-primary"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                    Session Length *
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[30, 45, 60, 75].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSessionMinutes(m)}
                        className={`h-10 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          sessionMinutes === m
                            ? "bg-primary text-on-primary border-primary"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        {m === 75 ? "75m+" : `${m}m`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Section 4: Injuries & Limitations */}
            <section className="rounded-3xl bg-surface-card border border-warning/35 p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-warning/15 text-warning text-xs font-bold flex items-center justify-center">
                  4
                </span>
                <div>
                  <h2 className="text-base font-bold">Injuries, Pain &amp; Limitations</h2>
                  <p className="text-xs text-on-surface-muted">
                    Help us keep your training safe and pain-free.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-semibold">
                  Any current or recurring injury / pain areas?
                </label>
                <div className="flex flex-wrap gap-2">
                  {INJURY_AREAS.map((area) => {
                    const active = injuriesAreas.includes(area);
                    return (
                      <button
                        key={area}
                        type="button"
                        onClick={() => toggleInjuryArea(area)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? area === "None"
                              ? "bg-primary-tint border-primary text-primary"
                              : "bg-warning/15 border-warning text-warning"
                            : "bg-surface-card-elevated border-outline-subtle text-on-surface-muted hover:text-on-surface"
                        }`}
                      >
                        {area}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                  Injury Details &amp; Pain Triggers
                </label>
                <textarea
                  rows={3}
                  value={injuriesDetails}
                  onChange={(e) => setInjuriesDetails(e.target.value)}
                  placeholder="Describe any past surgeries, joint pain, movements that hurt, or physio advice..."
                  className="w-full p-3.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                    Medical Conditions / Medications
                  </label>
                  <input
                    type="text"
                    value={medicalConditions}
                    onChange={(e) => setMedicalConditions(e.target.value)}
                    placeholder="e.g. Asthma, high blood pressure, none"
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                    Exercises to Avoid or Dislikes
                  </label>
                  <input
                    type="text"
                    value={exercisesToAvoid}
                    onChange={(e) => setExercisesToAvoid(e.target.value)}
                    placeholder="e.g. Burpees, heavy barbell back squats"
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Section 5: Optional Body Stats & Nutrition */}
            <section className="rounded-3xl bg-surface-card border border-outline-subtle p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-primary-tint text-primary text-xs font-bold flex items-center justify-center">
                  5
                </span>
                <div>
                  <h2 className="text-base font-bold">Body Stats &amp; Nutrition</h2>
                  <p className="text-xs text-on-surface-muted">Optional — helps calibrate macro &amp; program recommendations</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1">
                    Age
                  </label>
                  <input
                    type="number"
                    min={13}
                    max={110}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="30"
                    className="w-full h-10 px-3 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1">
                    Sex
                  </label>
                  <select
                    value={sex}
                    onChange={(e) => setSex(e.target.value as "female" | "male" | "prefer_not_to_say" | "")}
                    className="w-full h-10 px-3 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  >
                    <option value="">Select…</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="prefer_not_to_say">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1">
                    Height (cm)
                  </label>
                  <input
                    type="number"
                    min={100}
                    max={250}
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    placeholder="175"
                    className="w-full h-10 px-3 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1">
                    Current Weight (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={25}
                    max={350}
                    value={currentWeightKg}
                    onChange={(e) => setCurrentWeightKg(e.target.value)}
                    placeholder="78.5"
                    className="w-full h-10 px-3 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1">
                    Goal Weight (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={25}
                    max={350}
                    value={goalWeightKg}
                    onChange={(e) => setGoalWeightKg(e.target.value)}
                    placeholder="72.0"
                    className="w-full h-10 px-3 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                    Dietary Preferences / Allergies
                  </label>
                  <input
                    type="text"
                    value={nutritionNotes}
                    onChange={(e) => setNutritionNotes(e.target.value)}
                    placeholder="e.g. Vegetarian, gluten-free, dairy allergy"
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                    Anything else for your coach?
                  </label>
                  <input
                    type="text"
                    value={additionalNotes}
                    onChange={(e) => setAdditionalNotes(e.target.value)}
                    placeholder="Upcoming holidays, work shift schedule, etc."
                    className="w-full h-11 px-3.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Section 6: Liability Waiver & Touch Signature */}
            <section className="rounded-3xl bg-surface-card border border-outline-subtle p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-primary-tint text-primary text-xs font-bold flex items-center justify-center">
                  6
                </span>
                <div>
                  <h2 className="text-base font-bold">Liability Waiver &amp; Training Agreement</h2>
                  <p className="text-xs text-on-surface-muted">Please review carefully and sign below</p>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-2xl bg-surface-card-elevated border border-outline-subtle p-4 text-xs leading-relaxed text-on-surface-muted space-y-3">
                <p className="font-semibold text-on-surface">
                  INFORMED CONSENT, ASSUMPTION OF RISK &amp; RELEASE OF LIABILITY — {brandName}
                </p>
                <p>
                  1. <strong>Voluntary Participation &amp; Assumption of Risk:</strong> I understand that personal
                  training, resistance training, cardiovascular conditioning, and physical exercise programs provided by{" "}
                  <strong>{brandName}</strong> involve inherent physical risks, including but not limited to muscle
                  strains, sprains, fatigue, cardiovascular stress, or accidental injury. I voluntarily choose to
                  participate in these activities and assume full responsibility for all risks associated with my
                  participation, whether in-person, remotely, or using digital training programs.
                </p>
                <p>
                  2. <strong>Health &amp; Medical Disclosure:</strong> I confirm that the health, injury, and medical
                  information I have disclosed in this onboarding form is complete and accurate to the best of my
                  knowledge. I understand that my coach is not a licensed medical doctor and does not diagnose or treat
                  medical conditions. I accept responsibility for consulting a qualified physician prior to beginning
                  or modifying any exercise or nutrition program, especially if I have pre-existing health conditions,
                  injuries, or feel pain, dizziness, or shortness of breath during training.
                </p>
                <p>
                  3. <strong>Release &amp; Indemnification:</strong> To the fullest extent permitted by applicable law,
                  I release, waive, and hold harmless <strong>{brandName}</strong>, its coaches, contractors, and
                  affiliated platform providers from any claims, liabilities, or damages arising out of my participation
                  in training sessions, workouts, or general nutrition guidance, except where prohibited by law.
                </p>
                <p>
                  4. <strong>Privacy &amp; Coaching Records:</strong> I consent to <strong>{brandName}</strong>{" "}
                  securely storing my onboarding answers, workout logs, progress check-ins, and signed agreement for the
                  purpose of delivering personalized coaching services.
                </p>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle cursor-pointer">
                <input
                  type="checkbox"
                  checked={waiverAccepted}
                  onChange={(e) => setWaiverAccepted(e.target.checked)}
                  className="mt-0.5 w-5 h-5 accent-primary rounded shrink-0 cursor-pointer"
                />
                <span className="text-sm leading-snug">
                  I have read, understood, and agree to the{" "}
                  <strong>Liability Waiver &amp; Training Agreement</strong> for {brandName}. *
                </span>
              </label>

              <SignaturePad value={signatureData} onChange={setSignatureData} disabled={submitting} />

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                    Full Name (Printed) *
                  </label>
                  <input
                    type="text"
                    required
                    value={signedName}
                    onChange={(e) => {
                      setSignedNameTouched(true);
                      setSignedName(e.target.value);
                    }}
                    placeholder="Type your full legal name"
                    className="w-full h-11 px-4 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={signedDate}
                    onChange={(e) => setSignedDate(e.target.value)}
                    className="w-full h-11 px-4 rounded-xl bg-surface-card-elevated border border-outline-subtle text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {submitError && (
              <div className="p-4 rounded-2xl bg-destructive-tint border border-destructive/40 text-destructive text-sm font-medium flex items-center gap-2.5">
                <Icon name="error" size={18} />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-13 rounded-full bg-primary text-on-primary font-bold text-base hover:bg-primary-hover active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer shadow-lg shadow-primary/20"
            >
              {submitting ? "Submitting Onboarding & Signed Waiver…" : "Submit Onboarding Form"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
