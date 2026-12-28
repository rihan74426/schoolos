"use client";

import { useState } from "react";
import { Select } from "@/components/ui/select";
import { choosePaperScope, subjectsForLevel, type PaperChoices } from "@/lib/paper-choices";

export function PaperScopeFields({ choices, labels, initialLevel, initialSubject }: {
  choices: PaperChoices;
  labels: { className: string; subject: string; choose: string };
  initialLevel?: string;
  initialSubject?: string;
}) {
  const [scope, setScope] = useState(() => choosePaperScope(choices, initialLevel, initialSubject));
  const subjects = subjectsForLevel(choices, scope.level);
  return (
    <>
      <label className="grid min-w-0 gap-1 text-sm font-medium">{labels.className}
        <Select name="gradeLevelId" value={scope.level} required onChange={(e) => {
          const level = e.target.value;
          const available = subjectsForLevel(choices, level);
          setScope({ level, subject: available.length === 1 ? available[0].id : "" });
        }}>
          <option value="">{labels.choose}</option>
          {choices.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </Select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-medium">{labels.subject}
        <Select name="subjectId" value={scope.subject} required disabled={!scope.level || !subjects.length} onChange={(e) => setScope((s) => ({ ...s, subject: e.target.value }))}>
          <option value="">{labels.choose}</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </label>
    </>
  );
}
