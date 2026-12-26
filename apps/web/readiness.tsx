import type { PullHistory } from "@spindle/api-contracts";
export function Readiness({
  result,
  online,
}: {
  result?: NonNullable<PullHistory["eligibility"]>[string];
  online: boolean;
}) {
  if (!result) return null;
  const blockers = online ? result.blockers : ["Reconnect to verify eligibility"];
  return (
    <small className="readiness" data-blocked={Boolean(blockers.length)}>
      {blockers.length ? `Blocked · ${blockers.join(" · ")}` : "Eligible"}
    </small>
  );
}
