import { useState, type FormEvent } from 'react';
import { Check, ClipboardList, Clock3, Pause, Play, Square, StickyNote, X } from 'lucide-react';
import { formatTime, id, type Workspace, type Update } from './model';
import { Empty, IconButton, Modal } from './ui';

export type Timer = { started: number; duration: number; elapsed: number; docId: string; paused: boolean };
export const secondsRemaining = (timer: Timer, now: number) =>
  Math.max(0, timer.duration - timer.elapsed - (timer.paused ? 0 : Math.floor((now - timer.started) / 1000)));
export const clockLabel = (seconds: number) =>
  String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');

export function StudyTools({
  workspace,
  update,
  timer,
  now,
  stop,
  changeTimer,
  onClose,
  notify,
}: {
  workspace: Workspace;
  update: Update;
  timer?: Timer;
  now: number;
  stop: () => void;
  changeTimer: (timer: Timer) => void;
  onClose: () => void;
  notify: (message: string) => void;
}) {
  const tools = (
    [
      ['Timer', Clock3],
      ['Scratchpad', StickyNote],
      ['Checklist', ClipboardList],
    ] as const
  ).filter(([name]) => !workspace.prefs.hiddenTools.includes(name));
  const [tab, setTab] = useState<string>(tools[0]?.[0] ?? '');
  const [minutes, setMinutes] = useState(workspace.prefs.timer);
  const [goal, setGoal] = useState(workspace.prefs.goal);
  const [item, setItem] = useState('');
  const seconds = timer ? secondsRemaining(timer, now) : minutes * 60;
  function add(event: FormEvent) {
    event.preventDefault();
    if (!item.trim()) return;
    const task = { id: id(), text: item.trim(), done: false };
    update((previous) => ({ ...previous, checklist: [...previous.checklist, task] }));
    setItem('');
  }
  return (
    <Modal title="Study tools" onClose={onClose}>
      <div className="dialog-tabs">
        {tools.map(([name, Icon]) => (
          <button key={name} className={tab === name ? 'active' : ''} onClick={() => setTab(name)}>
            <Icon size={16} /> {name}
          </button>
        ))}
      </div>
      {!tools.length && <Empty title="Study tools are hidden">Turn them on in Workspace settings.</Empty>}
      {tab === 'Timer' && (
        <div className="dialog-form">
          <div className="timer-display">{clockLabel(seconds)}</div>
          <div className="flat-actions timer-controls">
            {timer ? (
              <>
                <button
                  className="button primary"
                  onClick={() => {
                    const time = Date.now();
                    changeTimer(
                      timer.paused
                        ? { ...timer, paused: false, started: time }
                        : {
                            ...timer,
                            paused: true,
                            elapsed: Math.min(timer.duration, timer.duration - secondsRemaining(timer, time)),
                          },
                    );
                  }}
                >
                  {timer.paused ? (
                    <>
                      <Play size={16} /> Resume
                    </>
                  ) : (
                    <>
                      <Pause size={16} /> Pause
                    </>
                  )}
                </button>
                <button className="button" onClick={stop}>
                  <Square size={15} /> Finish session
                </button>
              </>
            ) : (
              <button
                className="button primary"
                disabled={!workspace.selected || !Number.isFinite(minutes) || minutes < 1 || minutes > 180}
                onClick={() => {
                  const duration = Math.floor(minutes);
                  update((previous) => ({ ...previous, prefs: { ...previous.prefs, timer: duration } }));
                  changeTimer({
                    started: Date.now(),
                    duration: duration * 60,
                    elapsed: 0,
                    docId: workspace.selected,
                    paused: false,
                  });
                }}
              >
                <Play size={16} /> Start session
              </button>
            )}
          </div>
          {!workspace.selected && <p className="screen-description">Open a document to start a session.</p>}
          <div className="field-pair">
            <label className="field">
              Session length (minutes)
              <input
                type="number"
                min={1}
                max={180}
                value={minutes}
                disabled={!!timer}
                onChange={(e) => setMinutes(Number(e.target.value))}
              />
            </label>
            <form
              className="goal-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (goal >= 5 && goal <= 480) {
                  update((previous) => ({ ...previous, prefs: { ...previous.prefs, goal } }));
                  notify('Daily goal saved');
                }
              }}
            >
              <label className="field">
                Daily goal (minutes)
                <input
                  type="number"
                  min={5}
                  max={480}
                  required
                  value={goal}
                  onChange={(e) => setGoal(Number(e.target.value))}
                />
              </label>
              <button className="button" type="submit">
                <Check size={15} /> Save goal
              </button>
            </form>
          </div>
          {workspace.sessions.length > 0 && (
            <p className="screen-description">Last session · {formatTime(workspace.sessions.at(-1)!.seconds)}</p>
          )}
        </div>
      )}
      {tab === 'Scratchpad' && (
        <div className="dialog-form">
          <label className="field">
            Quick scratchpad
            <textarea
              rows={9}
              dir="auto"
              value={workspace.scratchpad}
              onChange={(e) => {
                const scratchpad = e.target.value;
                update((previous) => ({ ...previous, scratchpad }), { group: 'scratchpad' });
              }}
              placeholder="Keep a thought for later…"
            />
          </label>
        </div>
      )}
      {tab === 'Checklist' && (
        <div className="dialog-form">
          <form className="checklist-add" onSubmit={add}>
            <input
              aria-label="New checklist task"
              placeholder="Add a study task"
              value={item}
              onChange={(e) => setItem(e.target.value)}
            />
            <button className="button primary" disabled={!item.trim()}>
              Add
            </button>
          </form>
          {workspace.checklist.map((task) => (
            <div className="checklist-row" key={task.id}>
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={(e) => {
                    const done = e.target.checked;
                    update((previous) => ({
                      ...previous,
                      checklist: previous.checklist.map((item) =>
                        item.id === task.id ? { ...item, done } : item,
                      ),
                    }));
                  }}
                />
                <span className={task.done ? 'completed' : ''}>{task.text}</span>
              </label>
              <IconButton
                label={'Remove ' + task.text}
                onClick={() =>
                  update((previous) => ({
                    ...previous,
                    checklist: previous.checklist.filter((item) => item.id !== task.id),
                  }))
                }
              >
                <X size={16} />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
