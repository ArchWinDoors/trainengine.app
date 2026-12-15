import { pool, withRlsTx } from "./pool.js";

interface ExerciseSeedDef {
  name: string;
  aliases?: string[];
  category: "strength" | "mobility" | "cardio" | "rehab" | "core";
  equipment: string;
  primaryMuscles: string[];
  secondaryMuscles?: string[];
  defaultMetrics: Array<"reps" | "weight" | "time" | "rir" | "distance">;
  instructions: string;
}

interface SectionExerciseDef {
  exerciseName: string;
  prescribedSets: number;
  repRangeLabel?: string | null;
  timeTargetLabel?: string | null;
  rirTarget?: string | null;
  restSeconds?: number;
  trackingColumns: Array<"reps" | "weight" | "time" | "rir">;
  coachCue?: string | null;
}

interface PlanDef {
  title: string;
  workoutNotes: string;
  defaultScheduleDays?: number[]; // 1=Mon .. 7=Sun
  sections: Array<{
    title: string;
    sectionType: "regular" | "superset" | "circuit";
    sectionNotes?: string | null;
    exercises: SectionExerciseDef[];
  }>;
}

const EXERCISES: ExerciseSeedDef[] = [
  {
    name: "DB Standing Shoulder External Rotation at 90 degrees",
    aliases: ["Dumbbell Upright Shoulder External Rotation", "Shoulder External Rotation"],
    category: "mobility",
    equipment: "Dumbbells",
    primaryMuscles: ["Rotator Cuff", "Rear Deltoids"],
    defaultMetrics: ["reps", "weight"],
    instructions:
      "1. Stand tall holding light dumbbells with elbows bent to 90 degrees at shoulder height.\n2. Keep elbows pinned in position and slowly rotate forearms upward.\n3. Pause briefly at the top without shrugging.\n4. Lower back under control.",
  },
  {
    name: "Seated Shoulder 90 degree Internal Rotation",
    aliases: ["Shoulder Internal Rotation"],
    category: "mobility",
    equipment: "Dumbbells",
    primaryMuscles: ["Rotator Cuff", "Subscapularis"],
    defaultMetrics: ["reps", "weight"],
    instructions:
      "1. Sit tall with upper arm supported at 90 degrees.\n2. Slowly rotate forearm inward with a light weight or band.\n3. Keep shoulder blade stable and avoid rolling the shoulder forward.\n4. Return slowly to start.",
  },
  {
    name: "DB Upright Row",
    aliases: ["Dumbbell Upright Row"],
    category: "strength",
    equipment: "Dumbbells",
    primaryMuscles: ["Shoulders", "Upper Traps"],
    defaultMetrics: ["reps", "weight"],
    instructions:
      "1. Hold light dumbbells in front of thighs with palms facing body.\n2. Lead with the elbows to pull dumbbells upward toward chest height.\n3. Stop at a comfortable, pain-free shoulder height.\n4. Lower smoothly under control.",
  },
  {
    name: "DB Bench Press",
    aliases: ["Dumbbell Bench Press", "Bench Press"],
    category: "strength",
    equipment: "Dumbbells, Bench",
    primaryMuscles: ["Chest", "Triceps"],
    secondaryMuscles: ["Anterior Deltoids"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Lie flat on a bench with feet planted and shoulder blades gently retracted.\n2. Lower dumbbells with elbows at ~45 degrees to the torso until comfortable chest stretch.\n3. Press smoothly back up without banging weights together.\n4. Swaps: Floor Press or elevated Push-Up if shoulder pain or no bench.",
  },
  {
    name: "DB Shoulder Press",
    aliases: ["Dumbbell Shoulder Press", "Overhead Press"],
    category: "strength",
    equipment: "Dumbbells",
    primaryMuscles: ["Shoulders", "Triceps"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Sit or stand tall with core braced and ribs down.\n2. Press dumbbells overhead without arching the lower back.\n3. Lower with control back to shoulder level.\n4. Swaps: Landmine-style DB Press or lighter DB Lateral Raise if shoulder pain overhead.",
  },
  {
    name: "DB Lateral Raise",
    aliases: ["Dumbbell Lateral Raise", "Lateral Raise"],
    category: "strength",
    equipment: "Dumbbells",
    primaryMuscles: ["Side Deltoids"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Stand tall with dumbbells at your sides and a slight bend in the elbows.\n2. Raise arms out to the sides to shoulder height with control.\n3. Avoid swinging or shrugging traps.\n4. Lower slowly.",
  },
  {
    name: "DB Kickback",
    aliases: ["Dumbbell Kickback", "Tricep Kickback"],
    category: "strength",
    equipment: "Dumbbells",
    primaryMuscles: ["Triceps"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Hinge forward supporting one hand on a bench with a neutral spine.\n2. Lock the working elbow firmly at your side.\n3. Extend forearm straight back squeezing the tricep, without moving the shoulder.\n4. Swaps: Overhead DB Extension or Close-Grip Push-Up if elbow pain.",
  },
  {
    name: "Stationary Bike (cooldown)",
    aliases: ["Stationary Bike Run", "Stationary Bike"],
    category: "cardio",
    equipment: "Stationary Bike",
    primaryMuscles: ["Quads", "Cardiovascular"],
    defaultMetrics: ["time"],
    instructions:
      "1. Ride at an easy, conversational pace for 15 minutes to cool down.\n2. Focus on steady nasal breathing and letting heart rate settle.\n3. Swaps: 15 min walk or 15 min easy cardio of choice if bike is unavailable.",
  },
  {
    name: "DB Bent-Over Row on Bench",
    aliases: ["Dumbbell Bent-Over Row", "One-Arm DB Row", "Dumbbell Row"],
    category: "strength",
    equipment: "Dumbbells, Bench",
    primaryMuscles: ["Upper Back", "Lats"],
    secondaryMuscles: ["Biceps", "Rear Deltoids"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Support one hand and knee on a bench keeping your spine flat and braced.\n2. Pull the dumbbell toward your hip, driving the elbow back.\n3. Pause briefly at the top and lower smoothly.\n4. Swaps: Chest-Supported DB Row or One-Arm DB Row if back fatigues.",
  },
  {
    name: "DB Hip Thrust (bent knees, back on bench/sofa)",
    aliases: ["Dumbbell Hip Thrust", "Hip Thrust"],
    category: "strength",
    equipment: "Dumbbells, Bench",
    primaryMuscles: ["Glutes", "Hamstrings"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Rest upper back across a sturdy bench or sofa with knees bent and feet flat.\n2. Place dumbbell across hips, keep ribs down and chin gently tucked.\n3. Drive through heels to squeeze glutes at the top without hyperextending the lower back.\n4. Back/sciatica-friendly replacement for straight-leg hinges.",
  },
  {
    name: "Standing DB Alternate Biceps Curl",
    aliases: ["Dumbbell Biceps Curl", "Alternating Dumbbell Curl"],
    category: "strength",
    equipment: "Dumbbells",
    primaryMuscles: ["Biceps"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Stand tall with elbows tucked at your sides.\n2. Curl one dumbbell upward with control, rotating palm up.\n3. Lower slowly before alternating sides.\n4. Swaps: Hammer Curl or Band Curl if elbow or wrist pain.",
  },
  {
    name: "Rear-Delt / Face-Pull Style Work",
    aliases: ["Band Face Pull", "Rear Delt Fly", "Face Pull"],
    category: "strength",
    equipment: "Resistance Band or Dumbbells",
    primaryMuscles: ["Rear Deltoids", "Upper Back"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Anchor a resistance band at face height (or perform supported rear-delt raises).\n2. Pull hands toward your ears/temples while leading with elbows.\n3. Squeeze shoulder blades together without flaring ribs.\n4. Return under control.",
  },
  {
    name: "90/90 Breathing (feet on wall)",
    aliases: ["90/90 Wall Breathing"],
    category: "rehab",
    equipment: "Bodyweight, Wall",
    primaryMuscles: ["Deep Core", "Diaphragm"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Lie on your back with feet flat on a wall, hips and knees at 90 degrees.\n2. Gently press heels into wall to tuck pelvis slightly without lifting lower back.\n3. Inhale gently through nose, then perform a long slow exhale pulling ribs down.\n4. Resets pelvis before core or lower-body work.",
  },
  {
    name: "Cat-Cow (gentle)",
    aliases: ["Cat-Cow", "Cat Cow"],
    category: "mobility",
    equipment: "Bodyweight",
    primaryMuscles: ["Spine", "Core"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Start on hands and knees with neutral spine.\n2. Move gently through a small, pain-free flexion and extension range.\n3. Stop immediately before any back or leg pain.",
  },
  {
    name: "Open Book (thoracic rotation, side-lying)",
    aliases: ["Open Book"],
    category: "mobility",
    equipment: "Bodyweight",
    primaryMuscles: ["Thoracic Spine", "Shoulders"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Lie on your side with knees stacked and bent at 90 degrees.\n2. Extend both arms in front of you.\n3. Rotate top arm open across your body from the upper back while keeping knees and hips still.\n4. Return slowly.",
  },
  {
    name: "Hip 90/90 Switches",
    aliases: ["90/90 Hip Switches"],
    category: "mobility",
    equipment: "Bodyweight",
    primaryMuscles: ["Hips", "Glutes"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Sit tall with both knees bent at 90 degrees (hands behind for support if needed).\n2. Slowly rotate knees from one side to the other in a pain-free range.\n3. Stay tall through the torso.",
  },
  {
    name: "Ankle Rocks (knee to wall)",
    aliases: ["Ankle Rocks", "Knee to Wall Ankle Mobility"],
    category: "mobility",
    equipment: "Bodyweight, Wall",
    primaryMuscles: ["Ankles", "Calves"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Stand facing a wall in a half-kneeling or staggered stance.\n2. Drive front knee smoothly toward the wall tracking over toes.\n3. Keep the front heel glued flat to the floor.\n4. Return and repeat.",
  },
  {
    name: "Glute Bridge (bent knees)",
    aliases: ["Glute Bridge"],
    category: "core",
    equipment: "Bodyweight",
    primaryMuscles: ["Glutes", "Core"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Lie on your back with knees bent and feet flat hip-width apart.\n2. Keep ribs down and brace lightly.\n3. Press through heels to lift hips, holding a 2-second glute squeeze at the top with no lower-back arch.\n4. Lower slowly.",
  },
  {
    name: "Bodyweight Squat to Chair",
    aliases: ["Box Squat", "Sit-to-Stand"],
    category: "mobility",
    equipment: "Bodyweight, Chair",
    primaryMuscles: ["Quads", "Glutes"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Stand in front of a sturdy chair with feet shoulder-width apart.\n2. Sit hips back smoothly to lightly touch the chair, keeping knees tracking over toes.\n3. Stand tall smoothly.",
  },
  {
    name: "Goblet / DB Squat",
    aliases: ["Goblet Squat", "Dumbbell Squat"],
    category: "strength",
    equipment: "Dumbbells",
    primaryMuscles: ["Quads", "Glutes"],
    secondaryMuscles: ["Core"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Hold a dumbbell at chest height (or at sides) with torso tall.\n2. Sit down with knees tracking cleanly over toes to a comfortable, knee-friendly depth.\n3. Drive smoothly back up.\n4. Swaps: Sit-to-Stand / Box Squat or Supported Split Squat if knee pain (reduce depth first).",
  },
  {
    name: "Reverse Lunge",
    aliases: ["Dumbbell Reverse Lunge"],
    category: "strength",
    equipment: "Dumbbells or Bodyweight",
    primaryMuscles: ["Quads", "Glutes"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Step one foot backward under control and lower back knee gently toward the floor.\n2. Keep front knee aligned over toes and torso upright.\n3. Drive through the front foot to return.\n4. Swaps: Supported Reverse Lunge or low Step-Up if balance or knee pain.",
  },
  {
    name: "Calf Raise",
    aliases: ["Standing Calf Raise"],
    category: "strength",
    equipment: "Dumbbells or Bodyweight",
    primaryMuscles: ["Calves"],
    defaultMetrics: ["reps", "weight", "rir"],
    instructions:
      "1. Stand tall with knees aligned and controlled.\n2. Rise smoothly onto the balls of your feet, pause 1 second at the top.\n3. Lower slowly under control.\n4. Swaps: Seated Calf Raise or Supported Calf Raise if balance or ankle pain.",
  },
  {
    name: "Modified Curl-Up (McGill)",
    aliases: ["McGill Curl-Up", "Crunch Floor"],
    category: "core",
    equipment: "Bodyweight",
    primaryMuscles: ["Abs", "Deep Core"],
    defaultMetrics: ["reps", "time"],
    instructions:
      "1. Lie on your back with one knee bent, one leg straight, and hands placed under the natural arch of your lower back.\n2. Brace core lightly and lift head and shoulders slightly as one unit — no spinal crunching.\n3. Hold 8-10 seconds while breathing steadily, then lower.",
  },
  {
    name: "Side Plank (knees down to start)",
    aliases: ["Side Plank"],
    category: "core",
    equipment: "Bodyweight",
    primaryMuscles: ["Obliques", "Lateral Core"],
    defaultMetrics: ["time"],
    instructions:
      "1. Prop on forearm with knees bent in a straight line from head to knees.\n2. Lift hips to create a rigid lateral bridge for 20-40s per side.\n3. Progress to full straight-leg side plank when easy.",
  },
  {
    name: "Bird Dog",
    aliases: ["Bird-Dog"],
    category: "core",
    equipment: "Bodyweight",
    primaryMuscles: ["Core", "Lower Back Stabilizers", "Glutes"],
    defaultMetrics: ["reps", "time"],
    instructions:
      "1. Start on hands and knees with neutral spine.\n2. Reach opposite arm and leg long while keeping hips level and avoiding any lower-back arch.\n3. Hold 5 seconds with control, then switch sides.",
  },
  {
    name: "Dead Bug (heel taps)",
    aliases: ["Dead Bug"],
    category: "core",
    equipment: "Bodyweight",
    primaryMuscles: ["Deep Core", "Abs"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Lie on your back with knees stacked over hips and arms reaching up.\n2. Press lower back gently into the floor throughout the entire set.\n3. Exhale slowly as one heel lowers to tap the floor, then return and switch.",
  },
  {
    name: "Pallof Press (band)",
    aliases: ["Pallof Press"],
    category: "core",
    equipment: "Resistance Band",
    primaryMuscles: ["Core", "Obliques"],
    defaultMetrics: ["reps"],
    instructions:
      "1. Anchor a resistance band at chest height and stand sideways to the anchor.\n2. Press hands straight out in front of your chest, resisting rotation.\n3. Keep hips and ribs completely square; pause briefly and return.",
  },
];

const SHOULDER_WARMUP_SECTION = {
  title: "Warmup",
  sectionType: "regular" as const,
  sectionNotes: "Light weight, smooth shoulder control before pressing/pulling.",
  exercises: [
    {
      exerciseName: "DB Standing Shoulder External Rotation at 90 degrees",
      prescribedSets: 2,
      repRangeLabel: "10-15 reps",
      restSeconds: 120,
      trackingColumns: ["reps", "weight"] as Array<"reps" | "weight">,
      coachCue: "Warmup · Rest 2:00",
    },
    {
      exerciseName: "Seated Shoulder 90 degree Internal Rotation",
      prescribedSets: 2,
      repRangeLabel: "10-15 reps",
      restSeconds: 60,
      trackingColumns: ["reps", "weight"] as Array<"reps" | "weight">,
      coachCue: "Warmup",
    },
    {
      exerciseName: "DB Upright Row",
      prescribedSets: 2,
      repRangeLabel: "10-15 reps",
      restSeconds: 60,
      trackingColumns: ["reps", "weight"] as Array<"reps" | "weight">,
      coachCue: "Warmup",
    },
  ],
};

const BIKE_COOLDOWN_SECTION = {
  title: "Bike Cooldown",
  sectionType: "regular" as const,
  sectionNotes: "Easy conversational pace. Swap: 15 min walk or easy cardio if bike unavailable.",
  exercises: [
    {
      exerciseName: "Stationary Bike (cooldown)",
      prescribedSets: 1,
      timeTargetLabel: "15 min",
      restSeconds: 0,
      trackingColumns: ["time"] as Array<"time">,
      coachCue: "15 min easy cooldown (900s) · Swap: 15 min walk if bike unavailable.",
    },
  ],
};

const MOBILITY_WARMUP_SECTION = {
  title: "Mobility Warmup",
  sectionType: "regular" as const,
  sectionNotes:
    "Work through top to bottom (~8-10 min). Gentle, pain-free range only, especially with your back. No heavy weights needed.",
  exercises: [
    {
      exerciseName: "90/90 Breathing (feet on wall)",
      prescribedSets: 2,
      repRangeLabel: "5 slow breaths",
      restSeconds: 30,
      trackingColumns: ["reps"] as Array<"reps">,
      coachCue: "Ribs down, long exhale.",
    },
    {
      exerciseName: "Cat-Cow (gentle)",
      prescribedSets: 2,
      repRangeLabel: "6-8 slow",
      restSeconds: 30,
      trackingColumns: ["reps"] as Array<"reps">,
      coachCue: "Small range, stop before back or leg pain.",
    },
    {
      exerciseName: "Open Book (thoracic rotation, side-lying)",
      prescribedSets: 2,
      repRangeLabel: "6-8 /side",
      restSeconds: 30,
      trackingColumns: ["reps"] as Array<"reps">,
      coachCue: "Knees stacked, rotate from upper back, hips stay still.",
    },
    {
      exerciseName: "Hip 90/90 Switches",
      prescribedSets: 2,
      repRangeLabel: "6-8 total",
      restSeconds: 30,
      trackingColumns: ["reps"] as Array<"reps">,
      coachCue: "Sit tall, move slowly side to side. Hands behind for support if needed.",
    },
    {
      exerciseName: "Ankle Rocks (knee to wall)",
      prescribedSets: 2,
      repRangeLabel: "8-10 /side",
      restSeconds: 30,
      trackingColumns: ["reps"] as Array<"reps">,
      coachCue: "Heel stays down, knee tracks over toes.",
    },
    {
      exerciseName: "Glute Bridge (bent knees)",
      prescribedSets: 2,
      repRangeLabel: "10 reps",
      restSeconds: 30,
      trackingColumns: ["reps"] as Array<"reps">,
      coachCue: "2s squeeze. Wake glutes up before squats, no back arch.",
    },
    {
      exerciseName: "Bodyweight Squat to Chair",
      prescribedSets: 2,
      repRangeLabel: "6-8 reps",
      restSeconds: 30,
      trackingColumns: ["reps"] as Array<"reps">,
      coachCue: "Sit back to touch chair, stand tall. Knees track over toes.",
    },
  ],
};

const PLANS: PlanDef[] = [
  {
    title: "Session 1 — Push (Ivy At Home Program)",
    defaultScheduleDays: [1],
    workoutNotes:
      "RIR = Reps In Reserve: stop the set with the target number of good reps still left in you.\n8-Week Progression: Wk 1 (2 sets, RIR 2-3) · Wk 2 (2 sets, RIR 2) · Wk 3 (3 sets, RIR 2) · Wk 4 (3 sets, RIR 1-2) · Wk 5 DELOAD (2 sets, RIR 3-4) · Wk 6 (3 sets, RIR 1-2) · Wk 7-8 (3 sets, RIR 1).\nAdd 1-2.5 kg upper body once you hit the top of the rep range on all sets at/below target RIR.",
    sections: [
      SHOULDER_WARMUP_SECTION,
      {
        title: "Workout",
        sectionType: "regular",
        sectionNotes: "Rest 3:00 on main lifts. Stop immediately if any sharp or joint pain.",
        exercises: [
          {
            exerciseName: "DB Bench Press",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 180,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Rest 3:00 · Swaps: Floor Press or Push-Up (elevated) if shoulder pain/no bench.",
          },
          {
            exerciseName: "DB Shoulder Press",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 120,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Swaps: Landmine-style DB Press or lighter DB Lateral Raise if overhead shoulder pain.",
          },
          {
            exerciseName: "DB Lateral Raise",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 90,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Controlled tempo, no shrugging.",
          },
          {
            exerciseName: "DB Kickback",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 90,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Triceps · Keep elbow still! Swaps: Overhead DB Extension or Close-Grip Push-Up if elbow pain.",
          },
        ],
      },
      BIKE_COOLDOWN_SECTION,
    ],
  },
  {
    title: "Session 2 — Pull (Ivy At Home Program)",
    defaultScheduleDays: [2],
    workoutNotes:
      "RIR = Reps In Reserve. Lower back / sciatica note: NO straight-leg hinge movements — use DB Hip Thrust (bent knees) instead.\n8-Week Progression: Wk 1-2 (2 sets, RIR 2-3 → 2) · Wk 3-4 (3 sets, RIR 2 → 1-2) · Wk 5 DELOAD (2 sets, RIR 3-4) · Wk 6-8 (3 sets, RIR 1-2 → 1).",
    sections: [
      SHOULDER_WARMUP_SECTION,
      {
        title: "Workout",
        sectionType: "regular",
        sectionNotes: "Rest 3:00 on compound pulls. Keep lower back neutral and pain-free.",
        exercises: [
          {
            exerciseName: "DB Bent-Over Row on Bench",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 180,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Rest 3:00 · Swaps: Chest-Supported DB Row or One-Arm DB Row if back fatigues.",
          },
          {
            exerciseName: "DB Hip Thrust (bent knees, back on bench/sofa)",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 120,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "No straight-leg hinge (back/sciatica). Ribs down, squeeze glutes at top.",
          },
          {
            exerciseName: "Standing DB Alternate Biceps Curl",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 90,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Swaps: Hammer Curl or Band Curl if elbow/wrist pain.",
          },
          {
            exerciseName: "Rear-Delt / Face-Pull Style Work",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 90,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Smooth shoulder-blade squeeze, no lower-back arch.",
          },
        ],
      },
      BIKE_COOLDOWN_SECTION,
    ],
  },
  {
    title: "Session 3 — Lower Body (Ivy At Home Program)",
    defaultScheduleDays: [4],
    workoutNotes:
      "Knee tracking and control on calf raises and squats. Back/sciatica rule: NO straight-leg hinge movements.\nStart with the 8-10 minute Mobility Warmup (gentle, pain-free range only). Stop anything that sends pain down the leg or causes numbness/tingling.",
    sections: [
      MOBILITY_WARMUP_SECTION,
      {
        title: "Workout",
        sectionType: "regular",
        sectionNotes: "Knee-friendly lower body strength. Add 2.5-5 kg once hitting top reps at target RIR.",
        exercises: [
          {
            exerciseName: "Goblet / DB Squat",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 180,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Rest 3:00 · Swaps: Sit-to-Stand / Box Squat or Supported Split Squat if knee pain (reduce depth first).",
          },
          {
            exerciseName: "DB Hip Thrust (bent knees, back on bench/sofa)",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 120,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "No straight-leg hinge (back/sciatica).",
          },
          {
            exerciseName: "Reverse Lunge",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 120,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Swaps: Supported Reverse Lunge or low Step-Up if balance or knee pain.",
          },
          {
            exerciseName: "Calf Raise",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 90,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Knee tracking & control · Swaps: Seated or Supported Calf Raise if balance/ankle pain.",
          },
        ],
      },
      BIKE_COOLDOWN_SECTION,
    ],
  },
  {
    title: "Session 4 — Upper Body, Heavy Lifting Day (Ivy At Home Program)",
    defaultScheduleDays: [5],
    workoutNotes:
      "Heavy lifting day! RIR = Reps In Reserve.\n8-Week Progression: Wk 1-2 (2 sets, RIR 2-3 → 2) · Wk 3-4 (3 sets, RIR 2 → 1-2) · Wk 5 DELOAD (2 sets, RIR 3-4) · Wk 6-8 (3 sets, RIR 1-2 → 1, beat Week 7 on Week 8).",
    sections: [
      SHOULDER_WARMUP_SECTION,
      {
        title: "Workout",
        sectionType: "regular",
        sectionNotes: "Take full 3:00 rest between heavy working sets.",
        exercises: [
          {
            exerciseName: "DB Bench Press",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 180,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Rest 3:00 · Control the eccentric before pressing.",
          },
          {
            exerciseName: "DB Bent-Over Row on Bench",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 120,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Flat neutral spine, pull elbow to hip.",
          },
          {
            exerciseName: "DB Kickback",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 90,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Keep elbow locked in place.",
          },
          {
            exerciseName: "Standing DB Alternate Biceps Curl",
            prescribedSets: 2,
            repRangeLabel: "6-8 reps",
            rirTarget: "2-3",
            restSeconds: 90,
            trackingColumns: ["reps", "weight", "rir"],
            coachCue: "Strict form, no torso swing.",
          },
        ],
      },
      BIKE_COOLDOWN_SECTION,
    ],
  },
  {
    title: "Session 5 — Foundational Stability + Core (Back-Friendly)",
    defaultScheduleDays: [3],
    workoutNotes:
      "Lower back pain / possible sciatica: NO straight-leg hinge, NO loaded spinal flexion or twisting.\nPain rule: stop any exercise that sends pain down the leg, causes numbness/tingling, or leaves back worse next day. Tell coach immediately.",
    sections: [
      {
        title: "Back-Friendly Stability & McGill Core",
        sectionType: "regular",
        sectionNotes: "Focus on crisp bracing, steady breathing, and zero lower-back discomfort.",
        exercises: [
          {
            exerciseName: "90/90 Breathing (feet on wall)",
            prescribedSets: 2,
            repRangeLabel: "5 slow breaths",
            restSeconds: 30,
            trackingColumns: ["reps"],
            coachCue: "Ribs down, long exhale. Resets pelvis before core work.",
          },
          {
            exerciseName: "Cat-Cow (gentle)",
            prescribedSets: 2,
            repRangeLabel: "6-8 slow",
            restSeconds: 30,
            trackingColumns: ["reps"],
            coachCue: "Small range only. Stop before any back or leg pain.",
          },
          {
            exerciseName: "Modified Curl-Up (McGill)",
            prescribedSets: 3,
            repRangeLabel: "6-8 reps",
            timeTargetLabel: "10s",
            restSeconds: 45,
            trackingColumns: ["reps", "time"],
            coachCue: "One knee bent, hands under lower back. Lift head/shoulders only, 8-10s holds, no crunching.",
          },
          {
            exerciseName: "Side Plank (knees down to start)",
            prescribedSets: 3,
            timeTargetLabel: "30s",
            restSeconds: 45,
            trackingColumns: ["time"],
            coachCue: "20-40s /side. Straight line head to knees. Progress to full side plank when easy.",
          },
          {
            exerciseName: "Bird Dog",
            prescribedSets: 3,
            repRangeLabel: "6-8 /side",
            timeTargetLabel: "5s",
            restSeconds: 45,
            trackingColumns: ["reps", "time"],
            coachCue: "Hips level, reach long, no arching. Opposite arm and leg (5s holds).",
          },
          {
            exerciseName: "Dead Bug (heel taps)",
            prescribedSets: 2,
            repRangeLabel: "6-8 /side",
            restSeconds: 45,
            trackingColumns: ["reps"],
            coachCue: "Lower back gently into floor the whole set. Exhale as leg lowers.",
          },
          {
            exerciseName: "Glute Bridge (bent knees)",
            prescribedSets: 3,
            repRangeLabel: "10-15 reps",
            restSeconds: 45,
            trackingColumns: ["reps"],
            coachCue: "Hinge replacement. Ribs down, squeeze glutes 2s, no back arch at top.",
          },
          {
            exerciseName: "Pallof Press (band)",
            prescribedSets: 2,
            repRangeLabel: "8-10 /side",
            restSeconds: 45,
            trackingColumns: ["reps"],
            coachCue: "Anti-rotation. Press straight out, hips and ribs stay square.",
          },
        ],
      },
    ],
  },
  {
    title: "Mobility Warmup — Ivy (Lower Body Prep & Off-Days)",
    defaultScheduleDays: [6],
    workoutNotes:
      "Work through the list top to bottom, about 8-10 minutes. Gentle, pain-free range only, especially with your back. Great before Lower Body day or anytime on rest days.\nPain rule: Stop anything that sends pain down the leg or causes numbness/tingling. Tell your coach.",
    sections: [MOBILITY_WARMUP_SECTION],
  },
];

const WEEKLY_CHECKIN_TITLE = "Weekly Program Check-In (Sunday)";
const WEEKLY_CHECKIN_QUESTIONS = [
  { id: "bodyweight", order: 1, label: "Bodyweight this week (kg, morning average if you can)", type: "text", required: false },
  { id: "sleep", order: 2, label: "Average sleep per night (hours)", type: "text", required: true },
  {
    id: "energy",
    order: 3,
    label: "Energy this week (1 = flat, 10 = great)",
    type: "slider",
    required: true,
    flagAttentionOn: { lte: 4 },
  },
  {
    id: "soreness",
    order: 4,
    label: "Soreness / aches this week (1 = none, 10 = very sore)",
    type: "slider",
    required: true,
  },
  {
    id: "pain_flags",
    order: 5,
    label: "Any sharp pain, lower-back flare-up, or leg tingling/numbness?",
    type: "text",
    required: true,
    flagAttentionOn: { nonEmptyText: true },
  },
  {
    id: "nutrition",
    order: 6,
    label: "Nutrition notes (How healthy do you feel your nutrition was this week?)",
    type: "text",
    required: false,
  },
  { id: "steps", order: 7, label: "Average daily steps (if you track them)", type: "text", required: false },
  { id: "win", order: 8, label: "Biggest win this week", type: "text", required: false },
  { id: "hardest", order: 9, label: "Hardest part / anything that got in the way", type: "text", required: false },
  { id: "questions", order: 10, label: "Questions for your coach", type: "text", required: false },
];

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);
}

async function run() {
  const args = process.argv.slice(2);
  const trainerFlag =
    args.find((a) => a.startsWith("--trainer="))?.split("=")[1] || process.env.TRAINER_SLUG || undefined;
  const clientFlag =
    args.find((a) => a.startsWith("--client="))?.split("=")[1] || process.env.CLIENT_QUERY || undefined;

  await withRlsTx({ role: "platform_admin" }, async (db) => {
    // 1. Find target trainer (Knightfall Training by default)
    const trainerRes = trainerFlag
      ? await db.query<{ id: string; slug: string; business_name: string }>(
          `SELECT id, slug, business_name FROM trainers WHERE LOWER(slug) = LOWER($1) OR business_name ILIKE $2 LIMIT 1`,
          [trainerFlag, `%${trainerFlag}%`]
        )
      : await db.query<{ id: string; slug: string; business_name: string }>(
          `SELECT id, slug, business_name FROM trainers
           WHERE slug ILIKE '%knightfall%' OR business_name ILIKE '%knight%fall%'
           ORDER BY created_at ASC LIMIT 1`
        );

    const trainer = trainerRes.rows[0];
    if (!trainer) {
      const all = await db.query<{ slug: string; business_name: string }>(
        `SELECT slug, business_name FROM trainers ORDER BY created_at ASC`
      );
      console.error("[import-ivy] Could not find Knightfall Training portal.");
      console.error(
        "[import-ivy] Available trainers:",
        all.rows.map((r) => `${r.slug} (${r.business_name})`).join(", ") || "(none)"
      );
      console.error("[import-ivy] Pass --trainer=<slug> to target a specific trainer.");
      process.exitCode = 1;
      return;
    }

    console.log(`[import-ivy] Target portal: ${trainer.business_name} (${trainer.slug})`);

    // Find trainer owner user (for coach notes author_id)
    const ownerRes = await db.query<{ id: string }>(
      `SELECT id FROM users WHERE trainer_id = $1 AND role = 'trainer' ORDER BY created_at ASC LIMIT 1`,
      [trainer.id]
    );
    const trainerUserId = ownerRes.rows[0]?.id ?? null;

    // 2. Resolve or create every exercise (prefer matching existing global CDN exercises first!)
    const exerciseIdMap = new Map<string, string>();
    let reusedCount = 0;
    let createdExCount = 0;

    for (const def of EXERCISES) {
      const candidateNames = [def.name, ...(def.aliases ?? [])];
      const existing = await db.query<{ id: string; name: string; trainer_id: string | null }>(
        `SELECT id, name, trainer_id FROM exercises
         WHERE (trainer_id IS NULL OR trainer_id = $1)
           AND (LOWER(name) = ANY($2::text[]) OR slug = $3)
         ORDER BY (trainer_id IS NULL) DESC, (demo_video_key IS NOT NULL) DESC
         LIMIT 1`,
        [trainer.id, candidateNames.map((n) => n.toLowerCase()), slugify(def.name)]
      );

      if (existing.rows[0]) {
        exerciseIdMap.set(def.name, existing.rows[0].id);
        reusedCount++;
      } else {
        const slug = `${slugify(def.name)}-${trainer.slug.slice(0, 8)}`;
        const ins = await db.query<{ id: string }>(
          `INSERT INTO exercises (
             trainer_id, slug, name, category, primary_muscles, secondary_muscles,
             equipment, instructions, default_metrics, is_published
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
           ON CONFLICT (trainer_id, slug) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [
            trainer.id,
            slug,
            def.name,
            def.category,
            def.primaryMuscles,
            def.secondaryMuscles ?? [],
            def.equipment,
            def.instructions,
            def.defaultMetrics,
          ]
        );
        exerciseIdMap.set(def.name, ins.rows[0].id);
        createdExCount++;
      }
    }
    console.log(`[import-ivy] Exercises ready: ${reusedCount} matched existing library, ${createdExCount} created.`);

    // 3. Upsert all Workout Plans (idempotent by trainer_id + title)
    const importedPlans: Array<{ schemaId: string; scheduleDays: number[] | null }> = [];
    for (const plan of PLANS) {
      const existPlan = await db.query<{ id: string }>(
        `SELECT id FROM workout_schemas WHERE trainer_id = $1 AND title = $2 LIMIT 1`,
        [trainer.id, plan.title]
      );
      let schemaId: string;
      if (existPlan.rows[0]) {
        schemaId = existPlan.rows[0].id;
        await db.query(
          `UPDATE workout_schemas SET workout_notes = $2, updated_at = now() WHERE id = $1`,
          [schemaId, plan.workoutNotes]
        );
        await db.query(`DELETE FROM workout_schema_sections WHERE schema_id = $1`, [schemaId]);
      } else {
        const ins = await db.query<{ id: string }>(
          `INSERT INTO workout_schemas (trainer_id, title, workout_notes, is_template)
           VALUES ($1, $2, $3, TRUE)
           RETURNING id`,
          [trainer.id, plan.title, plan.workoutNotes]
        );
        schemaId = ins.rows[0].id;
      }

      for (const [sIdx, sec] of plan.sections.entries()) {
        const secRes = await db.query<{ id: string }>(
          `INSERT INTO workout_schema_sections (trainer_id, schema_id, title, section_type, section_notes, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [trainer.id, schemaId, sec.title, sec.sectionType, sec.sectionNotes ?? null, sIdx]
        );
        const sectionId = secRes.rows[0].id;

        for (const [eIdx, ex] of sec.exercises.entries()) {
          const exerciseId = exerciseIdMap.get(ex.exerciseName);
          if (!exerciseId) throw new Error(`Missing exerciseId for ${ex.exerciseName}`);
          await db.query(
            `INSERT INTO workout_schema_exercises (
               trainer_id, section_id, exercise_id, sort_order, prescribed_sets,
               rep_range_label, time_target_label, rir_target, rest_seconds,
               tracking_columns, coach_cue
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              trainer.id,
              sectionId,
              exerciseId,
              eIdx,
              ex.prescribedSets,
              ex.repRangeLabel ?? null,
              ex.timeTargetLabel ?? null,
              ex.rirTarget ?? null,
              ex.restSeconds ?? 60,
              ex.trackingColumns,
              ex.coachCue ?? null,
            ]
          );
        }
      }
      importedPlans.push({ schemaId, scheduleDays: plan.defaultScheduleDays ?? null });
      console.log(`[import-ivy] Loaded workout plan: ${plan.title}`);
    }

    // 4. Upsert Sunday Weekly Check-In Template
    const existingCheckin = await db.query<{ id: string }>(
      `SELECT id FROM checkin_templates WHERE trainer_id = $1 AND title = $2 LIMIT 1`,
      [trainer.id, WEEKLY_CHECKIN_TITLE]
    );
    let weeklyCheckinId: string;
    if (existingCheckin.rows[0]) {
      weeklyCheckinId = existingCheckin.rows[0].id;
      await db.query(`UPDATE checkin_templates SET questions = $2::jsonb WHERE id = $1`, [
        weeklyCheckinId,
        JSON.stringify(WEEKLY_CHECKIN_QUESTIONS),
      ]);
    } else {
      const ins = await db.query<{ id: string }>(
        `INSERT INTO checkin_templates (trainer_id, title, questions)
         VALUES ($1, $2, $3::jsonb)
         RETURNING id`,
        [trainer.id, WEEKLY_CHECKIN_TITLE, JSON.stringify(WEEKLY_CHECKIN_QUESTIONS)]
      );
      weeklyCheckinId = ins.rows[0].id;
    }
    console.log(`[import-ivy] Loaded check-in form: ${WEEKLY_CHECKIN_TITLE}`);

    // 5. If client "Ivy" (or --client=<email/name>) exists in Knightfall, assign all 5 plans + weekly check-in + coach note
    const clientRes = clientFlag
      ? await db.query<{ id: string; full_name: string; email: string }>(
          `SELECT id, full_name, email FROM users
           WHERE trainer_id = $1 AND role = 'client' AND (LOWER(email) = LOWER($2) OR full_name ILIKE $3)
           LIMIT 1`,
          [trainer.id, clientFlag, `%${clientFlag}%`]
        )
      : await db.query<{ id: string; full_name: string; email: string }>(
          `SELECT id, full_name, email FROM users
           WHERE trainer_id = $1 AND role = 'client' AND (full_name ILIKE '%ivy%' OR email ILIKE '%ivy%')
           ORDER BY created_at ASC LIMIT 1`,
          [trainer.id]
        );

    const client = clientRes.rows[0];
    if (client) {
      console.log(`[import-ivy] Found client ${client.full_name} (${client.email}) — assigning program…`);
      for (const [idx, item] of importedPlans.entries()) {
        const existsAssign = await db.query(
          `SELECT id FROM client_workout_assignments WHERE client_id = $1 AND schema_id = $2 LIMIT 1`,
          [client.id, item.schemaId]
        );
        if (existsAssign.rows[0]) {
          await db.query(
            `UPDATE client_workout_assignments
             SET is_active = TRUE, sort_order = $2, schedule_days = COALESCE(schedule_days, $3)
             WHERE id = $1`,
            [existsAssign.rows[0].id, idx, item.scheduleDays]
          );
        } else {
          await db.query(
            `INSERT INTO client_workout_assignments (trainer_id, client_id, schema_id, schedule_days, sort_order, is_active)
             VALUES ($1, $2, $3, $4, $5, TRUE)`,
            [trainer.id, client.id, item.schemaId, item.scheduleDays, idx]
          );
        }
      }

      // Assign weekly check-in
      const existsCi = await db.query(
        `SELECT id FROM client_checkin_assignments WHERE client_id = $1 AND template_id = $2 LIMIT 1`,
        [client.id, weeklyCheckinId]
      );
      if (!existsCi.rows[0]) {
        await db.query(
          `INSERT INTO client_checkin_assignments (trainer_id, client_id, template_id, cadence, is_active)
           VALUES ($1, $2, $3, 'weekly', TRUE)`,
          [trainer.id, client.id, weeklyCheckinId]
        );
      }

      // Update client goal summary with safety & program notes
      await db.query(
        `INSERT INTO client_profiles (user_id, trainer_id, goal_summary)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET goal_summary = EXCLUDED.goal_summary`,
        [
          client.id,
          trainer.id,
          "Get stronger & healthier, knee-friendly training · Back-friendly core only (NO straight-leg hinges; sciatica precaution).",
        ]
      );

      // Post pinned Coach Note if not already posted
      if (trainerUserId) {
        const noteTitle = "8-Week Program Guide & Pain Rules";
        const existsNote = await db.query(
          `SELECT id FROM coach_notes WHERE client_id = $1 AND title = $2 LIMIT 1`,
          [client.id, noteTitle]
        );
        if (!existsNote.rows[0]) {
          await db.query(
            `INSERT INTO coach_notes (trainer_id, client_id, author_id, title, body, is_pinned)
             VALUES ($1, $2, $3, $4, $5, TRUE)`,
            [
              trainer.id,
              client.id,
              trainerUserId,
              noteTitle,
              "• Equipment: At home — dumbbells, stationary bike, resistance band.\n• When to add weight: hit the top of the rep range on every set at/below target RIR → add 1–2.5 kg upper body, 2.5–5 kg lower body.\n• Pain rule: Muscle burn is normal. Sharp pain, joint pain, or leg tingling/numbness is NOT — stop that exercise, use a swap noted in the cue, and tell Tristian.\n• Sunday Check-In: Complete your Weekly Program Check-In every Sunday (Weeks 1, 4 & 8 include measurements).",
            ]
          );
        }
      }
      console.log(`[import-ivy] Assigned all 5 Workout Plans, Weekly Check-In, and Coach Guide to ${client.full_name}!`);
    } else {
      console.log(
        `[import-ivy] No client named "Ivy" found in ${trainer.business_name} yet — all 5 Workout Plans & Weekly Check-In are loaded in Workout Plans / Check-Ins ready to assign in Client 360° (or re-run with --client=<email> once invited).`
      );
    }
  });
}

run()
  .catch((err) => {
    console.error("[import-ivy] FAILED:", err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
