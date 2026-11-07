// Study link placeholders — fill in real URLs before the field study.
// W  = warm-up link (all participants, Social contact)
// L1–L3 = task links assigned by combination table below

export const STUDY_LINKS = {
  W:  'https://placeholder.example.com/warmup',
  L1: 'https://placeholder.example.com/link1',
  L2: 'https://placeholder.example.com/link2',
  L3: 'https://placeholder.example.com/link3',
} as const;

export type LinkId = keyof typeof STUDY_LINKS;

// 9 combinations (IRB Study Materials Part 2).
// Each entry: [task1, task2, task3] where each task is { contact, link }.
export type ContactId = 'family' | 'work' | 'social';
export type TaskSlot = { contact: ContactId; link: LinkId };

export const COMBINATIONS: Record<number, [TaskSlot, TaskSlot, TaskSlot]> = {
  1: [{ contact: 'family', link: 'L1' }, { contact: 'work',   link: 'L2' }, { contact: 'social', link: 'L3' }],
  2: [{ contact: 'family', link: 'L2' }, { contact: 'work',   link: 'L3' }, { contact: 'social', link: 'L1' }],
  3: [{ contact: 'family', link: 'L3' }, { contact: 'work',   link: 'L1' }, { contact: 'social', link: 'L2' }],
  4: [{ contact: 'work',   link: 'L2' }, { contact: 'social', link: 'L3' }, { contact: 'family', link: 'L1' }],
  5: [{ contact: 'work',   link: 'L3' }, { contact: 'social', link: 'L1' }, { contact: 'family', link: 'L2' }],
  6: [{ contact: 'work',   link: 'L1' }, { contact: 'social', link: 'L2' }, { contact: 'family', link: 'L3' }],
  7: [{ contact: 'social', link: 'L3' }, { contact: 'family', link: 'L1' }, { contact: 'work',   link: 'L2' }],
  8: [{ contact: 'social', link: 'L1' }, { contact: 'family', link: 'L2' }, { contact: 'work',   link: 'L3' }],
  9: [{ contact: 'social', link: 'L2' }, { contact: 'family', link: 'L3' }, { contact: 'work',   link: 'L1' }],
};

// Combination for a research session participant number.
// n = the numeric part of the PID (P01 → 1, P10 → 10, etc.)
export function comboForParticipant(n: number): number {
  return ((n - 1) % 9) + 1;
}

// Warmup task (always Social + W).
export const WARMUP_TASK: TaskSlot = { contact: 'social', link: 'W' };
