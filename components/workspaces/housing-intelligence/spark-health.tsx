type ObjectValue = Record<string, unknown>;
function object(value: unknown): ObjectValue {
  return value && typeof value === "object" && !Array.isArray(value) ? value as ObjectValue : {};
}
function field(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value) : "unknown";
}

export default function SparkHealth({ snapshot }: { snapshot: unknown }) {
  const data = object(snapshot);
  const replica = object(data.replica);
  const daily = object(data.daily);
  const receipts = Array.isArray(data.areaBriefReceipts) ? data.areaBriefReceipts.map(object) : [];
  const failures = Array.isArray(data.latestFailedCityAttempts) ? data.latestFailedCityAttempts.map(object) : [];
  const units = Object.entries(object(data.services));
  const timers = Object.entries(object(data.publishingTimers));
  return <div className="space-y-3">
    <p>Private MLS replica · {field(replica.state)} · {field(replica.listings)} rows · last completed {field(replica.finishedAt)}</p>
    <p>Daily market briefing for {field(daily.day)} · YouTube {daily.youtubeReceipt === true ? "receipt saved" : "awaiting receipt"} · website {daily.hubReceipt === true ? "receipt saved" : "awaiting receipt"}</p>
    {timers.length > 0 && <div><h3 className="font-medium">Publishing schedules</h3><ul>{timers.map(([name,item]) => <li key={name}>{name} · {object(item).UnitFileState === "disabled" ? "Paused" : field(object(item).ActiveState)}</li>)}</ul></div>}
    {units.length > 0 && <table><caption className="text-left font-medium">Latest scheduled service runs</caption><thead><tr><th>Service</th><th>Result</th><th>Finished</th></tr></thead>
      <tbody>{units.map(([name,item])=><tr key={name}><td className="pr-3">{name}</td><td className="pr-3">{field(object(item).Result)}</td><td>{field(object(item).ExecMainExitTimestamp)}</td></tr>)}</tbody></table>}
    {failures.length > 0 && <div><h3 className="font-medium">Latest failed city attempts</h3><ul>{failures.map(r=><li key={field(r.city)}>{field(r.city)} · {field(r.day)} · {field(r.reason)}</li>)}</ul></div>}
    <div><h3 className="font-medium">Annual area brief delivery</h3>
      {receipts.length ? <ul>{receipts.map(r=><li key={field(r.edition)+field(r.channel)}>{field(r.channel)} · {field(r.status)} · {field(r.observed)} · {field(r.evidence)}</li>)}</ul> : <p>Awaiting delivery receipts.</p>}</div>
  </div>;
}
