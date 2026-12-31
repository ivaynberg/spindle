import type { Experimental, Limits, Polling } from "@spindle/api-contracts";
import { policies } from "@spindle/assignments";
import { pollSeconds } from "@spindle/conversation";
import {
  availableModes,
  defaults,
  keys,
  modeOrder,
  options,
  type Preferences,
  shortcutConflict,
  validPreference,
} from "@spindle/settings";
import { Button } from "@spindle/ui-primitives";
import { onlineManager, useQuery } from "@tanstack/react-query";
import {
  Bell,
  Bot,
  Columns2,
  FlaskConical,
  GitBranch,
  History,
  Keyboard,
  Layers,
  Server,
  Settings,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { modes } from "./claude-mode";
import { api, queryClient } from "./client";
import { useEnvironment } from "./environment";
import { ExperimentalFields, type Flag, flags } from "./experimental";
import { AgentAvailability } from "./first-run";
import { NotificationSettings, requestAlerts } from "./notification-settings";
import { mac, savePrefs, usePrefs } from "./preferences";
import { ShortcutEditor } from "./shortcut";
import { ServerPanel, type Trust } from "./trust";
import "./settings.css";

const tabs = {
  General: SlidersHorizontal,
  Agents: Bot,
  "Parallel work": Layers,
  Review: Columns2,
  Notifications: Bell,
  Shortcuts: Keyboard,
  GitHub: GitBranch,
  History,
  Experimental: FlaskConical,
  Server,
};
type Tab = keyof typeof tabs;
type Key = keyof Preferences;
const groups: Record<Tab, Key[]> = {
  General: ["theme", "grouping", "sendKey", "recap", "recapMinutes"],
  Agents: ["agent", "ignoredClaudeModes"],
  "Parallel work": [],
  Review: ["layout", "comparison"],
  Notifications: ["inputApp", "inputMac", "ciApp", "ciMac", "commentApp", "commentMac"],
  Shortcuts: ["nextWaiting", "palette", "stopTurn"],
  GitHub: [],
  History: [],
  Experimental: [],
  Server: [],
};
const labels: Record<Key, [string, string]> = {
  inputApp: ["Input requests · In-app", ""],
  inputMac: ["Input requests · macOS", ""],
  ciApp: ["CI failures · In-app", ""],
  ciMac: ["CI failures · macOS", ""],
  commentApp: ["PR review comments · In-app", ""],
  commentMac: ["PR review comments · macOS", ""],
  recap: [
    "Recap on return",
    "Use recent messages in this browser. No model request. Manual recaps are always available.",
  ],
  recapMinutes: ["Idle minutes", "Enter 1–1,440 whole minutes."],
  theme: ["Theme", ""],
  grouping: ["Group sidebar by", "Choose how related conversations appear."],
  sendKey: ["Send message with", "Shift + Enter always adds a new line."],
  ignoredClaudeModes: [
    "Claude modes to ignore",
    "Hide checked modes in this browser. The current mode stays visible until you switch. New threads still start in Auto.",
  ],
  agent: ["Default agent", "Applies to new tasks. Existing threads keep their agent and model."],
  layout: ["Diff layout", "Choose how to display removed and added lines."],
  comparison: ["Compare changes", "Choose which changes to show when a review opens."],
  palette: ["Command palette", ""],
  stopTurn: ["Stop active turn", ""],
  nextWaiting: ["Next waiting thread", "Jump to the next conversation that needs your input."],
};
const providers = ["codex", "claude", "fixture"] as const;
const quantities = ["minutes", ...providers] as const;
const alt = mac ? "Option" : "Alt";
const mod = mac ? "⌘" : "Ctrl";
const choices = {
  ...options,
  sendKey: { enter: "Enter", modifier: `${mod} + Enter` },
  nextWaiting: { ArrowDown: `${alt} + ↓`, KeyJ: `${alt} + J`, off: "Off" },
};

export function useSettings(online: boolean) {
  const [open, setOpen] = useState<
    Tab | { flag: Flag } | "Modes" | "Environment" | "Idle" | "Recap"
  >();
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        (mac ? e.metaKey : e.ctrlKey) &&
        e.key === "," &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        setOpen("General");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return {
    openHistory: () => setOpen("History"),
    openNotifications: () => setOpen("Notifications"),
    openShortcuts: () => setOpen("Shortcuts"),
    openRecap: () => setOpen("Recap"),
    openIgnoredModes: () => setOpen("Modes"),
    openFlag: (flag: Flag) => setOpen({ flag }),
    openIdle: () => setOpen("Idle"),
    openEnvironment: () => setOpen("Environment"),
    openAgents: () => setOpen("Agents"),
    button: (
      <>
        <Button
          variant="ghost"
          size="icon"
          className="settings-trigger"
          title="Settings"
          aria-label="Settings"
          onClick={() => setOpen("General")}
        >
          <Settings />
        </Button>
        {open && (
          <SettingsDialog
            focusRecap={open === "Recap"}
            focusModes={open === "Modes"}
            focusFlag={typeof open === "object" ? open.flag : undefined}
            focusIdle={open === "Idle"}
            initialTab={
              open === "Recap"
                ? "General"
                : open === "Modes" || open === "Idle" || open === "Environment"
                  ? "Agents"
                  : typeof open === "object"
                    ? "Experimental"
                    : open
            }
            focusEnvironment={open === "Environment"}
            online={online}
            close={() => setOpen(undefined)}
          />
        )}
      </>
    ),
  };
}
function SettingsDialog({
  close,
  online,
  initialTab,
  focusRecap,
  focusModes,
  focusFlag,
  focusIdle,
  focusEnvironment,
}: {
  focusRecap: boolean;
  focusModes: boolean;
  focusFlag?: Flag;
  focusIdle: boolean;
  focusEnvironment: boolean;
  initialTab: Tab;
  online: boolean;
  close: () => void;
}) {
  const hasNetwork = useSyncExternalStore(onlineManager.subscribe, () => onlineManager.isOnline());
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [base, setBase] = useState(() => usePrefs.getState().values);
  const latest = usePrefs((state) => state.values);
  const [draft, setDraft] = useState(base);
  const [limits, setLimits] = useState<Limits>();
  const [poll, setPoll] = useState<Polling>();
  const [trust, setTrust] = useState<Trust>();
  const [busy, setBusy] = useState(false);
  const [shortcutError, setShortcutError] = useState("");
  const [error, setError] = useState("");
  const server = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.settings.query(),
    refetchOnMount: "always",
  });
  const remote = server.data;
  const [experimental, setExperimental] = useState<Experimental>();
  const experimentalStale =
    !!experimental && experimental.revision !== remote?.experimental.revision;
  function editExperimental(next: Experimental) {
    setExperimental(
      flags.some(({ key }) => next[key] !== remote?.experimental[key]) ? next : undefined,
    );
  }
  const [idle, setIdle] = useState<NonNullable<typeof remote>["idle"]>();
  const idleStale = !!idle && idle.revision !== remote?.idle.revision;
  const idleChanged = !!idle && idle.enabled !== remote?.idle.enabled;
  const environment = useEnvironment(remote?.environment);
  const [archive, setArchive] = useState<{ days: number | null; revision: number }>();
  const policy = archive ?? remote?.archive;
  const archiveChanged = archive && archive.days !== remote?.archive.days;
  const staleArchive = archive && remote && archive.revision !== remote.archive.revision;
  const invalidArchive =
    policy && policy.days !== null && (!Number.isSafeInteger(policy.days) || policy.days < 1);
  const [retention, setRetention] = useState<{
    days: number;
    revision: number;
    affected?: number;
  }>();
  const impact = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!busy && retention?.affected !== undefined) impact.current?.focus();
  }, [busy, retention?.affected]);
  const period = retention ?? remote?.retention;
  const stalePeriod = retention && retention.revision !== remote?.retention.revision;
  const invalidPeriod = period && (!Number.isSafeInteger(period.days) || period.days < 1);
  const periodChanged = retention && retention.days !== remote?.retention.days;
  const needsPreview =
    retention &&
    remote &&
    retention.days < remote.retention.days &&
    retention.affected === undefined;
  function editPeriod(days: number) {
    if (remote) setRetention({ days, revision: remote.retention.revision });
    setError("");
  }
  const slots = limits ?? remote?.limits;
  const outdated = limits && remote && limits.revision !== remote.limits.revision;
  const conflict = keys.find(
    (k) => draft[k] !== base[k] && latest[k] !== base[k] && latest[k] !== draft[k],
  );
  const invalid = slots && quantities.some((k) => !Number.isSafeInteger(slots[k]) || slots[k] < 1);
  useLayoutEffect(() => {
    if (invalid && tab === "Parallel work")
      ref.current
        ?.querySelector("input[aria-invalid=true]:focus")
        ?.scrollIntoView({ block: "nearest" });
  }, [invalid, tab]);
  const changed =
    limits &&
    (outdated ||
      limits.policy !== remote?.limits.policy ||
      quantities.some((k) => limits[k] !== remote?.limits[k]));
  const pollChanged = poll && poll.seconds !== remote?.polling.seconds;
  const stalePoll = poll && remote && poll.revision !== remote.polling.revision;
  const stale = trust && remote && trust.revision !== remote.revision;
  const trustChanged = trust && (stale || trust.orgs.join(",") !== remote?.orgs.join(","));
  const changes = Object.fromEntries(
    keys.filter((k) => draft[k] !== base[k]).map((k) => [k, draft[k]]),
  );
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector(".settings-tabs [aria-current]")?.scrollIntoView({ block: "nearest" });
    return () => {
      dialog?.close();
      // A successful installation can remove the button that opened Settings.
      queueMicrotask(() => {
        if (document.activeElement === document.body)
          document.querySelector<HTMLButtonElement>(".settings-trigger")?.focus();
      });
      usePrefs.setState({ preview: undefined });
    };
  }, []);
  const focusPending = useRef(
    !!focusFlag || focusModes || focusEnvironment || focusIdle || focusRecap,
  );
  useLayoutEffect(() => {
    if (focusPending.current && (remote || focusModes || focusRecap)) {
      focusPending.current = false;
      const target = ref.current?.querySelector<HTMLElement>(
        focusFlag
          ? `#${focusFlag}`
          : focusModes
            ? ".ignored-modes input"
            : focusRecap
              ? "#recap"
              : focusIdle
                ? "#idle-policy"
                : "#environment-patterns",
      );
      if (focusFlag === "coordination" && target?.matches(":disabled"))
        ref.current?.querySelector<HTMLElement>("#conflictPrediction")?.focus();
      else target?.focus();
      if (focusRecap) target?.scrollIntoView({ block: "center" });
    }
  }, [remote, focusFlag, focusModes, focusIdle, focusRecap]);
  function edit(values: Partial<Preferences>) {
    if (values.palette || values.stopTurn) setShortcutError("");
    setDraft({ ...draft, ...values });
    if (values.theme) usePrefs.setState({ preview: values.theme });
  }
  function reset() {
    if (tab === "Agents") {
      environment.reset();
      if (remote) setIdle({ ...remote.idle, enabled: false });
    }
    if (tab === "Experimental" && remote)
      editExperimental({
        revision: remote.experimental.revision,
        decisionInbox: false,
        conflictPrediction: false,
        coordination: false,
      });
    else if (tab === "History" && remote) {
      editPeriod(7);
      setArchive({ ...remote.archive, days: null });
    } else if (tab === "Parallel work" && remote)
      setLimits({
        revision: remote.limits.revision,
        policy: "Ask me first",
        minutes: 15,
        codex: 20,
        claude: 20,
        fixture: 20,
      });
    else if (tab === "GitHub" && remote) {
      setTrust({ ...remote, orgs: [] });
      setPoll({ ...remote.polling, seconds: -1 });
    } else edit(Object.fromEntries(groups[tab].map((k) => [k, defaults[k]])));
  }
  async function save() {
    setBusy(true);
    setError("");
    let savedSections = "";
    let failure = "";
    try {
      if (needsPreview && retention) {
        setTab("History");
        failure = "Couldn’t preview history settings. Check your connection and retry.";
        const affected = await api.previewRetention.query(retention.days);
        setRetention({ ...retention, affected });
        return;
      }
      if (changed && limits) {
        failure = "Could not save parallel work. Check your connection and retry.";
        const saved = await api.updateLimits.mutate(limits);
        savedSections += "Parallel work saved. ";
        setLimits(undefined);
        queryClient.setQueryData(["settings"], { ...remote, limits: saved });
      }
      if (trust && trustChanged) {
        failure = "Could not confirm changes to trusted owners. Check your connection and retry.";
        const result = await api.updateTrust.mutate({ revision: trust.revision, orgs: trust.orgs });
        savedSections += "Owners saved. ";
        setTrust(undefined);
        queryClient.setQueryData(["settings"], {
          ...queryClient.getQueryData<typeof remote>(["settings"]),
          ...result,
        });
      }
      if (pollChanged && poll) {
        failure = "Could not save polling. Reopen Settings and retry.";
        const polling = await api.updatePolling.mutate(poll);
        savedSections += "Polling saved. ";
        setPoll(undefined);
        queryClient.setQueryData(["settings"], {
          ...queryClient.getQueryData<typeof remote>(["settings"]),
          polling,
        });
      }
      if (periodChanged && retention) {
        failure = "Couldn’t confirm history settings. Check the saved period and try again.";
        setRetention({ ...retention, affected: undefined });
        const saved = await api.updateRetention.mutate(retention);
        savedSections += "History saved. ";
        setRetention(undefined);
        queryClient.setQueryData(["settings"], {
          ...queryClient.getQueryData<typeof remote>(["settings"]),
          retention: saved,
        });
      }
      if (archiveChanged && archive) {
        failure = "Couldn’t save archive settings. Reload History and retry.";
        const saved = await api.updateArchive.mutate(archive);
        setArchive(undefined);
        queryClient.setQueryData(["settings"], {
          ...queryClient.getQueryData<typeof remote>(["settings"]),
          archive: saved,
        });
      }
      if (environment.changed) {
        failure = "Could not save environment rules. Check the connection and retry.";
        await environment.save();
        savedSections += "Environment saved. ";
      }
      if (idle && idleChanged) {
        failure = "Couldn’t save idle compaction. Check the connection and retry.";
        const saved = await api.updateIdle.mutate(idle);
        queryClient.setQueryData<typeof remote>(
          ["settings"],
          (old) => old && { ...old, idle: saved },
        );
        setIdle(undefined);
        savedSections += "Idle compaction saved. ";
      }
      if (experimental) {
        failure = "Couldn’t save experimental settings. Check the connection and retry.";
        const saved = await api.updateExperimental.mutate(experimental);
        queryClient.setQueryData<typeof remote>(
          ["settings"],
          (old) => old && { ...old, experimental: saved },
        );
        setExperimental(undefined);
        savedSections += "Experimental settings saved. ";
      }
      failure = "";
      savePrefs(changes, base);
      if (changes.ciMac === "on" || changes.inputMac === "on" || changes.commentMac === "on")
        void requestAlerts();
      close();
    } catch (e) {
      if (failure) void server.refetch();
      setError(
        savedSections + (failure || (e instanceof Error ? e.message : "Could not save changes.")),
      );
    } finally {
      setBusy(false);
    }
  }
  const disconnected = !online || !hasNetwork || server.isPaused || server.isError;
  const unavailable = disconnected || !remote;
  const dirty =
    !!experimental ||
    idleChanged ||
    environment.changed ||
    archiveChanged ||
    pollChanged ||
    periodChanged ||
    changed ||
    trustChanged ||
    Object.keys(changes).length > 0;
  const modesValid = validPreference("ignoredClaudeModes", draft.ignoredClaudeModes);
  const canSave =
    modesValid &&
    validPreference("recapMinutes", draft.recapMinutes) &&
    dirty &&
    !experimentalStale &&
    !(experimental && unavailable) &&
    !idleStale &&
    !(idleChanged && unavailable) &&
    !environment.blocked &&
    !(environment.changed && unavailable) &&
    !busy &&
    !conflict &&
    !shortcutError &&
    !shortcutConflict(draft) &&
    !stale &&
    !invalid &&
    !outdated &&
    !stalePoll &&
    !(pollChanged && unavailable) &&
    !invalidArchive &&
    !staleArchive &&
    !(archiveChanged && unavailable) &&
    !invalidPeriod &&
    !stalePeriod &&
    !(periodChanged && unavailable) &&
    !((changed || trustChanged) && unavailable);
  return (
    <dialog
      className="settings-modal"
      ref={ref}
      aria-labelledby="settings-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="settings-heading">
        <h1 id="settings-title">Settings</h1>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close settings"
          disabled={busy}
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <div className="settings-body">
        <div className="settings-tabs">
          {Object.entries(tabs).map(([name, Icon]) => (
            <Button
              variant="ghost"
              key={name}
              aria-current={tab === name ? "page" : undefined}
              onClick={() => setTab(name as Tab)}
            >
              <Icon />
              {name}
            </Button>
          ))}
        </div>
        <fieldset disabled={busy} className="settings-content">
          <select
            className="settings-picker"
            aria-label="Settings section"
            value={tab}
            onChange={(e) => setTab(e.target.value as Tab)}
          >
            {Object.keys(tabs).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <div key={tab}>
            <h2>{tab}</h2>
            {tab === "Experimental" && (
              <>
                {disconnected && (
                  <div role="alert">
                    Experimental settings unavailable.{" "}
                    <Button variant="outline" onClick={() => void server.refetch()}>
                      Retry
                    </Button>
                  </div>
                )}
                {!remote && !disconnected && <p role="status">Loading experimental settings…</p>}
                {remote && (
                  <ExperimentalFields
                    value={experimental ?? remote.experimental}
                    disabled={unavailable || experimentalStale}
                    change={editExperimental}
                  />
                )}
              </>
            )}
            {tab === "Notifications" ? (
              <NotificationSettings draft={draft} edit={edit} />
            ) : (
              groups[tab].map((key) =>
                key === "palette" || key === "stopTurn" ? (
                  <ShortcutEditor
                    key={key}
                    setError={setShortcutError}
                    action={key}
                    label={key === "palette" ? "Command palette" : "Stop active turn"}
                    value={draft[key]}
                    change={(value) => edit({ [key]: value })}
                  />
                ) : key === "ignoredClaudeModes" ? (
                  <IgnoredModes
                    key={key}
                    value={draft[key]}
                    change={(ignoredClaudeModes) => edit({ ignoredClaudeModes })}
                  />
                ) : key === "recapMinutes" ? (
                  <div className="setting-row" key={key}>
                    <div>
                      <label htmlFor={key}>{labels[key][0]}</label>
                      <p id="delay-help">{labels[key][1]}</p>
                    </div>
                    <input
                      type="number"
                      id={key}
                      min={1}
                      max={1440}
                      aria-describedby="delay-help"
                      aria-invalid={!validPreference(key, draft[key])}
                      disabled={draft.recap === "off"}
                      value={draft[key]}
                      onChange={(e) => edit({ recapMinutes: e.target.value })}
                    />
                  </div>
                ) : key === "theme" ? (
                  <div key={key}>
                    <b>Theme</b>
                    <div className="themes">
                      {Object.entries(options.theme).map(([value, name]) => (
                        <button
                          type="button"
                          key={value}
                          aria-pressed={draft.theme === value}
                          onClick={() => edit({ theme: value as Preferences["theme"] })}
                        >
                          <span className={value === "dark" ? "night" : value}>
                            <i />
                          </span>
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="setting-row" key={key}>
                    <div>
                      <label htmlFor={key}>{labels[key][0]}</label>
                      <p>{labels[key][1]}</p>
                    </div>
                    <select
                      id={key}
                      value={draft[key]}
                      onChange={(e) =>
                        edit(
                          key === "recap" &&
                            e.target.value === "off" &&
                            !validPreference("recapMinutes", draft.recapMinutes)
                            ? { recap: "off", recapMinutes: defaults.recapMinutes }
                            : { [key]: e.target.value },
                        )
                      }
                    >
                      {Object.entries(choices[key]).map(([v, name]) => (
                        <option key={v} value={v}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                ),
              )
            )}
            {tab === "Parallel work" && (
              <>
                <p className="settings-note">
                  Each provider starts with 20 slots across all tasks. Each thread uses at most one.
                  Raising a limit starts waiting turns. Lowering it lets active turns finish.
                </p>
                {!slots && !disconnected && <p role="status">Loading limits…</p>}
                {disconnected && (
                  <p role="alert">
                    Reconnect to change provider limits.{" "}
                    <Button variant="outline" onClick={() => server.refetch()}>
                      Retry
                    </Button>
                  </p>
                )}
                {slots && (
                  <div className="setting-row">
                    <div>
                      <label htmlFor="sibling-default">Create sibling threads</label>
                      <p>
                        Default for new tasks on this server. Change an existing task in the thread
                        inspector under Sibling threads.
                      </p>
                      {slots.policy === "Automatically" && (
                        <p>Agents may start siblings without asking and consume quota.</p>
                      )}
                    </div>
                    <select
                      id="sibling-default"
                      disabled={unavailable}
                      value={slots.policy}
                      onChange={(e) =>
                        setLimits({ ...slots, policy: e.target.value as Limits["policy"] })
                      }
                    >
                      {policies.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                )}
                {slots &&
                  quantities.map((k) => (
                    <div key={k} className="setting-row">
                      <div>
                        <label htmlFor={`slots-${k}`}>
                          {k === "minutes"
                            ? "Question timeout (minutes)"
                            : `${options.agent[k]} slots`}
                        </label>
                        {k === "minutes" && (
                          <p>Applies to new questions. Existing deadlines stay the same.</p>
                        )}
                      </div>
                      <input
                        type="number"
                        id={`slots-${k}`}
                        aria-invalid={!Number.isSafeInteger(slots[k]) || slots[k] < 1}
                        aria-describedby={invalid ? "limit-error" : undefined}
                        min="1"
                        step="1"
                        disabled={unavailable}
                        style={{ maxWidth: "7rem" }}
                        value={Number.isNaN(slots[k]) ? "" : slots[k]}
                        onChange={(e) =>
                          setLimits({ ...slots, [k]: e.currentTarget.valueAsNumber })
                        }
                      />
                    </div>
                  ))}
              </>
            )}
            {tab === "History" && (
              <>
                <div className="setting-row">
                  <div>
                    <label htmlFor="retention-days">Keep tool results for</label>
                    <p>Applies to all conversations on this server.</p>
                  </div>
                  <div>
                    <input
                      id="retention-days"
                      type="number"
                      min="1"
                      step="1"
                      style={{ width: "6rem" }}
                      disabled={unavailable || !!stalePeriod}
                      aria-invalid={!!invalidPeriod}
                      aria-describedby="retention-info"
                      value={period && !Number.isNaN(period.days) ? period.days : ""}
                      onChange={(e) => editPeriod(e.currentTarget.valueAsNumber)}
                    />{" "}
                    days
                  </div>
                </div>
                <p id="retention-info">
                  The clock starts when each tool call finishes. All raw outputs expire, even a
                  single line. Tool calls and their status stay in history. Messages, summaries and
                  tool inputs may still contain sensitive text.
                </p>
                {disconnected && (
                  <p role="alert">
                    History settings unavailable.{" "}
                    <Button onClick={() => void server.refetch()}>Retry</Button>
                  </p>
                )}
                {invalidPeriod && <p role="alert">Enter a whole number of days, at least 1.</p>}
                {policy && (
                  <>
                    <div className="setting-row">
                      <label htmlFor="archive-mode">Archive completed tasks</label>
                      <select
                        id="archive-mode"
                        disabled={unavailable || !!staleArchive}
                        value={policy.days === null ? "manual" : "auto"}
                        onChange={(e) =>
                          setArchive({ ...policy, days: e.target.value === "auto" ? 7 : null })
                        }
                      >
                        <option value="manual">Manually</option>
                        <option value="auto">After a delay</option>
                      </select>
                    </div>
                    {policy.days !== null && (
                      <div className="setting-row">
                        <label htmlFor="archive-days">Days since completion</label>
                        <input
                          id="archive-days"
                          type="number"
                          min={1}
                          step={1}
                          style={{ width: "6rem" }}
                          disabled={unavailable || !!staleArchive}
                          aria-invalid={invalidArchive}
                          value={Number.isNaN(policy.days) ? "" : policy.days}
                          onChange={(e) =>
                            setArchive({ ...policy, days: e.currentTarget.valueAsNumber })
                          }
                        />
                      </div>
                    )}
                    {invalidArchive && <p role="alert">Enter a positive whole number of days.</p>}
                    <p>
                      Applies to all tasks on this server, including completed tasks. Archived tasks
                      leave both sidebar views. History stays searchable and local branches are
                      retained.
                    </p>
                    {staleArchive && (
                      <p role="alert">
                        Archive settings changed.{" "}
                        <Button onClick={() => setArchive(undefined)}>
                          Reload archive settings
                        </Button>
                      </p>
                    )}
                  </>
                )}
                {retention?.affected !== undefined && (
                  <div ref={impact} tabIndex={-1} className="settings-note" role="status">
                    <b>
                      {retention.affected === 0
                        ? "No results"
                        : retention.affected === 1
                          ? "1 result"
                          : `${retention.affected} results`}{" "}
                      will expire now
                    </b>
                    <p>
                      {retention.affected
                        ? "Saving permanently removes the affected outputs from Spindle."
                        : "Future cleanup will use the new period."}
                    </p>
                  </div>
                )}
              </>
            )}
            {tab === "Agents" && (
              <div className="setting-row">
                <div>
                  <label htmlFor="idle-policy">Idle context compaction</label>
                  <p id="idle-help">
                    For all threads on this server. Compact supported sessions after 15 idle minutes
                    at 80% context usage or more. May consume quota.
                  </p>
                </div>
                <select
                  id="idle-policy"
                  aria-describedby="idle-help"
                  disabled={unavailable || idleStale}
                  value={(idle ?? remote?.idle)?.enabled ? "on" : "off"}
                  onChange={(e) =>
                    remote && setIdle({ ...remote.idle, enabled: e.target.value === "on" })
                  }
                >
                  <option value="off">Off</option>
                  <option value="on">On</option>
                </select>
              </div>
            )}
            {tab === "Agents" && (
              <p className="settings-note" role="status">
                {draft.agent === "fixture"
                  ? "Simulated replies use sample text. No provider account or repository access is needed."
                  : options.agent[draft.agent] +
                    " uses your signed-in CLI account and may consume quota when you send a message. Manage permissions and instructions in the CLI."}
              </p>
            )}
            {tab === "Agents" && environment.editor(unavailable, () => void server.refetch())}
            {tab === "Agents" && <AgentAvailability />}
            {tab === "Review" && (
              <p className="settings-note">
                Changes apply the next time you open a review. Your current review and drafts stay
                as they are.
              </p>
            )}
            {tab === "Shortcuts" && (
              <>
                <div className="setting-row">
                  Open settings <kbd>{mod} + ,</kbd>
                </div>
                <div className="setting-row">
                  Discard unsaved changes <kbd>Esc</kbd>
                </div>
              </>
            )}
            {tab === "GitHub" && remote && (
              <PollControl
                value={poll ?? remote.polling}
                disabled={unavailable || !!stalePoll}
                change={setPoll}
              />
            )}
            {(tab === "GitHub" || tab === "Server") && (
              <ServerPanel
                tab={tab}
                disconnected={disconnected}
                retry={() => server.refetch()}
                remote={remote}
                trust={trust}
                onChange={setTrust}
              />
            )}
          </div>
        </fieldset>
      </div>
      {experimentalStale && (
        <div role="alert">
          Experimental settings changed elsewhere.{" "}
          <Button
            variant="outline"
            onClick={() => {
              setExperimental(undefined);
              setError("");
              setTab("Experimental");
            }}
          >
            Reload experimental settings
          </Button>
        </div>
      )}
      {idleStale && (
        <div role="alert">
          Idle compaction changed elsewhere.{" "}
          <Button variant="outline" onClick={() => setIdle(undefined)}>
            Reload idle policy
          </Button>
        </div>
      )}
      {environment.stale && (
        <div role="alert">
          Environment rules changed elsewhere.{" "}
          <Button
            onClick={() => {
              environment.reload();
              setError("");
              setTab("Agents");
            }}
          >
            Reload rules
          </Button>
        </div>
      )}
      {environment.blocked && !environment.stale && tab !== "Agents" && (
        <div role="alert">Review environment rules in Agents before saving.</div>
      )}
      {!modesValid && tab !== "Agents" && (
        <div role="alert">Leave at least one Claude mode available in Agents.</div>
      )}
      {stalePoll && (
        <div role="alert">
          Polling changed elsewhere.{" "}
          <Button onClick={() => setPoll(undefined)}>Reload polling</Button>
        </div>
      )}
      {invalid && (
        <div role="alert" id="limit-error">
          Parallel work requires a whole number of at least 1 for slots and minutes.
        </div>
      )}
      {shortcutError ? (
        <div role="alert">Shortcuts · {shortcutError} Choose another shortcut or reset it.</div>
      ) : (
        shortcutConflict(draft) && (
          <div role="alert">Shortcut already in use. Choose another key or clear a shortcut.</div>
        )
      )}
      {stalePeriod ? (
        <div role="alert">
          History settings changed.{" "}
          <Button
            disabled={busy}
            onClick={() => {
              setRetention(undefined);
              setError("");
              setTab("History");
            }}
          >
            Reload history settings
          </Button>
        </div>
      ) : conflict ? (
        <div role="alert">
          {labels[conflict][0]} changed in another tab. Saved value:{" "}
          {Object.entries(choices[conflict]).find(([value]) => value === latest[conflict])?.[1] ??
            latest[conflict]}{" "}
          <Button
            variant="outline"
            onClick={() => {
              setBase({ ...base, [conflict]: latest[conflict] });
              edit({ [conflict]: latest[conflict] });
              setError("");
            }}
          >
            Use saved {labels[conflict][0].toLowerCase()}
          </Button>
        </div>
      ) : outdated ? (
        <div role="alert">
          Parallel work changed elsewhere.{" "}
          <Button
            variant="outline"
            onClick={() => {
              setLimits(undefined);
              setError("");
              setTab("Parallel work");
            }}
          >
            Reload parallel work
          </Button>
        </div>
      ) : stale ? (
        <div role="alert">
          Owners changed elsewhere.{" "}
          <Button
            variant="outline"
            onClick={() => {
              setTrust(undefined);
              setError("");
              setTab("GitHub");
            }}
          >
            Reload list
          </Button>
        </div>
      ) : (
        error && <div role="alert">{error}</div>
      )}
      <div className="settings-actions">
        {tab !== "Server" && (
          <Button
            variant="ghost"
            disabled={
              busy ||
              (tab === "Agents" && (unavailable || environment.stale)) ||
              (tab === "History" && (unavailable || !!stalePeriod)) ||
              (tab === "Experimental" && (unavailable || experimentalStale)) ||
              (tab === "Parallel work" && (unavailable || !!outdated)) ||
              (tab === "GitHub" && (unavailable || !!stale))
            }
            onClick={reset}
          >
            Reset section
          </Button>
        )}
        <Button className="ml-auto" variant="outline" disabled={busy} onClick={close}>
          Cancel
        </Button>
        <Button onClick={save} disabled={!canSave}>
          {busy ? "Working…" : needsPreview ? "Preview changes" : "Save changes"}
        </Button>
      </div>
    </dialog>
  );
}

function IgnoredModes({ value, change }: { value: string; change: (value: string) => void }) {
  const available = availableModes(value);
  const [title, help] = labels.ignoredClaudeModes;
  return (
    <fieldset className="ignored-modes" aria-describedby="modes-help">
      <legend>{title}</legend>
      <p id="modes-help">{help}</p>
      <div>
        {modeOrder.map((mode) => (
          <label key={mode}>
            <input
              type="checkbox"
              checked={!available.includes(mode)}
              onChange={(e) =>
                change(
                  modeOrder
                    .filter((item) =>
                      item === mode ? e.target.checked : !available.includes(item),
                    )
                    .join(","),
                )
              }
            />
            {modes[mode][0]}
          </label>
        ))}
      </div>
      {available.length ? (
        <p role="status">Available · {available.map((mode) => modes[mode][0]).join(" · ")}</p>
      ) : (
        <p role="alert">Leave at least one mode available. Uncheck a mode to continue.</p>
      )}
    </fieldset>
  );
}

function PollControl({
  value,
  disabled,
  change,
}: {
  value: Polling;
  disabled: boolean;
  change: (next: Polling) => void;
}) {
  return (
    <>
      <div className="setting-row">
        <div>
          <label htmlFor="poll">Poll pull requests</label>
          <p>
            All open and queued PRs on this server, including active tasks and tasks in Delivery.
          </p>
        </div>
        <select
          id="poll"
          disabled={disabled}
          value={value.seconds}
          onChange={(e) =>
            change({ ...value, seconds: Number(e.target.value) as Polling["seconds"] })
          }
        >
          {pollSeconds.map((n) => (
            <option key={n} value={n}>
              {n === -1
                ? "Adaptive"
                : n === 0
                  ? "Manual only"
                  : n === 30
                    ? "30 seconds"
                    : n === 60
                      ? "1 minute"
                      : `${n / 60} minutes`}
            </option>
          ))}
        </select>
      </div>
      <p className="settings-note">
        {value.seconds === -1
          ? "Every 30 seconds while checks are pending or a PR is queued. Every 2 minutes otherwise."
          : value.seconds === 0
            ? "Background polling is off. Use Refresh in Pull requests to check GitHub."
            : "Checks GitHub in batches. You can still refresh manually."}
      </p>
    </>
  );
}
