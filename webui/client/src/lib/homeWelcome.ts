/** Local-time welcome for the dashboard hero; ~10+ lines per day, varied by hour. */

export type HomeWelcomeParts = { lead: string; tail: string };

/** The greeting's two lines, for a page that sets the name on its own line:
 *  "What next," over "Preview?" — the comma closes the lead and the question
 *  (if the line is a question) closes the name. */
export type HomeWelcomeLines = { lead: string; name: string };

function whoName(name: string | undefined): string {
  return name?.trim() || "friend";
}

export function homeWelcomeLines(now: Date, name: string | undefined): HomeWelcomeLines {
  const line = pickLine(now);
  const who = whoName(name);
  return {
    lead: `${line.lead},`,
    name: line.question ? `${who}?` : who,
  };
}

type Line = { lead: string; question?: boolean };

function bucket(h: number): Line[] {
  if (h >= 0 && h < 5) {
    return [
      { lead: "It's late" },
      { lead: "Still up", question: true },
      { lead: "Quiet night" },
      { lead: "Night owl hour" },
      { lead: "Up with the stars" },
      { lead: "What next", question: true },
    ];
  }
  if (h < 9) {
    return [
      { lead: "Good morning" },
      { lead: "Rise and shine" },
      { lead: "Early bird" },
      { lead: "Fresh start" },
    ];
  }
  if (h < 12) {
    return [
      { lead: "Good morning" },
      { lead: "Morning" },
      { lead: "Mid-morning hello" },
    ];
  }
  if (h < 17) {
    return [
      { lead: "Good afternoon" },
      { lead: "Afternoon" },
      { lead: "Hope your day's going well" },
      { lead: "Back at it", question: true },
    ];
  }
  if (h < 21) {
    return [
      { lead: "Good evening" },
      { lead: "Evening" },
      { lead: "Winding down", question: true },
      { lead: "Golden hour" },
    ];
  }
  return [
    { lead: "Good evening" },
    { lead: "Still here", question: true },
    { lead: "One more round", question: true },
    { lead: "Night mode" },
  ];
}

function stablePickIndex(length: number, now: Date, hour: number): number {
  const mix =
    now.getFullYear() * 3 +
    (now.getMonth() + 1) * 29 +
    now.getDate() * 17 +
    hour * 13 +
    (now.getMinutes() >> 2);
  return Math.abs(mix) % length;
}

function pickLine(now: Date): Line {
  const h = now.getHours();
  const lines = bucket(h);
  return lines[stablePickIndex(lines.length, now, h)]!;
}

export function homeWelcomeParts(now: Date, addressName: string | undefined): HomeWelcomeParts {
  const line = pickLine(now);
  const name = whoName(addressName);

  if (line.question) {
    return { lead: line.lead, tail: `, ${name}?` };
  }
  return { lead: line.lead, tail: `, ${name}` };
}
