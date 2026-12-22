import { codingSpecs, codingTasks, grade, type CodingTask } from "./coding";

// Independently executable reference answers. Never copied into the trial directory.
export const references: Record<CodingTask, string> = {
  pagination: `
    const { rows, after, team, limit } = input;
    const items = rows.filter(r => team === r.team && (!after ||
      r.time < after[0] || (r.time === after[0] && r.id < after[1])));
    items.sort((a,b) => b.time - a.time || b.id - a.id);
    const edge = items[limit - 1];
    return {ids: items.slice(0,limit).map(r=>r.id),
      next: items.length > limit ? [edge.time,edge.id] : null};
  `,
  csv: String.raw`
    const rows = [];
    const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/y;
    let row = [];
    while (field.lastIndex < input.length) {
      const match = field.exec(input);
      if (!match) return false;
      row.push(match[2] ?? match[1].replace(/""/g,'"'));
      if (match[3] !== ",") {
        rows.push(row);
        row = [];
      }
    }
    if (row.length) rows.push([...row, ""]);
    return rows;
  `,
  deployments: `
    const rank = {running:0,success:1,failed:2,deleted:3};
    const names = [...new Set(input.map(e=>e.service))].sort();
    return names.flatMap(name=>{
      const events=input.filter(e=>e.service===name);
      const winner=events.sort((a,b)=>b.version-a.version || b.seq-a.seq || rank[b.status]-rank[a.status])[0];
      return winner.status==="deleted" ? [] : [[name,winner.status]];
    });
  `,
};

export function checkCoding(grader: string) {
  return codingTasks.map((task) => {
    const ref = grade(grader, task, { body: references[task] });
    const original = grade(grader, task, { body: codingSpecs[task].original });
    if (!ref.passed || original.passed) throw Error("Invalid coding fixture");
    return {
      task,
      checks: ref.checks,
      originalPassed: original.correct,
      referencePassed: ref.correct,
    };
  });
}
